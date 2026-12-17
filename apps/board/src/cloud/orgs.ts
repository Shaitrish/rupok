// Rupok Cloud organisations (schools, coaching centres, companies) in the
// app: the API (/api/v1/orgs), the panel's state, the ?org_invite= link,
// and the actions the teacher's AI agent may take (apiTools.ts org_*).
//
// The server enforces every rule (roles, seats, prices). Members and
// invites are the open server (/orgs, self-hostable); plan status, pools,
// seat purchases and AI credit caps are Rupok Cloud's (/billing/orgs), and
// simply absent on a self-hosted server. Seat changes are two steps: a
// preview returns a quote, and only that quote confirms. Agents may
// preview; a person confirms in the panel.

import { createSignal } from "solid-js";
import { cloud, cloudUser } from "./account";
import { explain } from "./api";

export type OrgRole = "owner" | "admin" | "teacher";
export interface OrgSummary { id: string; name: string; plan_id: string; seats: number; role: OrgRole; members: number; invites: number }
export interface Seats { limited: boolean; over: boolean; paid: number; base: number; extra: number; extra_until: number | null; members: number; invites: number; used: number; free: number }
export interface OrgBilling {
  status: "active" | "trial" | "past_due" | "lapsed" | "none";
  until: number | null;
  provider: string | null;
  subscription: { id: string; status: string; quantity: number; price_key: string; period_end: number | null; cancel_at: number | null } | null;
  seats_via: "paddle" | "sslcommerz" | "invoice" | "buy_plan";
}
export interface OrgPools {
  storage: { used_bytes: number; quota_bytes: number; per_seat_bytes: number; members_pooled: number };
  credits: { month: string; monthly_per_seat: number; granted: number; remaining: number; used: number; members: { email: string; cap: number | null; used: number }[] };
}
export interface OrgDomain { domain: string; txt: string; verified_at: number | null; verified_by: string | null; created_at: number }
export interface OrgDetail {
  org: { id: string; name: string; plan_id: string };
  domains?: OrgDomain[];
  role: OrgRole;
  seats: Seats;
  billing?: OrgBilling;
  pools?: OrgPools;
  email_invites?: boolean;
}
export interface Member { email: string; role: OrgRole; added_at: number; credit_cap: number | null; storage_cap: number | null; storage_bytes: number; user_id: string | null; name: string | null; signed_up: number }
export interface Invite { email: string; role: "admin" | "teacher"; created_at: number; sent_at: number | null; expires_at: number; expired: number }
export interface InviteResult { email: string; status: "invited" | "already_member" | "already_invited" | "invalid" | "no_seat"; link?: string; emailed?: boolean; email_failed?: boolean }
export interface AuditEntry { id: string; actor: string; action: string; target: string | null; meta: Record<string, unknown> | null; created_at: number }
export interface SeatQuote {
  provider: "paddle" | "sslcommerz";
  seats_from: number;
  seats_to: number;
  currency: string;
  amount: string;
  action: "charge" | "credit" | "none";
  next_total: string | null;
  until: number | null;
  quote: string;
}

const base = (id: string) => `/orgs/${encodeURIComponent(id)}`;
const paid = (id: string) => `/billing/orgs/${encodeURIComponent(id)}`;
const em = (e: string) => encodeURIComponent(e);

export const orgsApi = {
  list: async () => (await cloud.json<{ orgs: OrgSummary[] }>("GET", "/orgs")).orgs,
  create: (name: string) => cloud.json<{ org: { id: string }; trial: boolean }>("POST", "/orgs", { name }),
  /** The org, plus Rupok Cloud's billing and pools for admins (none for teachers, or on a self-hosted server). */
  get: async (id: string): Promise<OrgDetail> => {
    const [d, b] = await Promise.all([
      cloud.json<OrgDetail>("GET", base(id)),
      cloud.json<Pick<OrgDetail, "billing" | "pools">>("GET", paid(id)).catch(() => null),
    ]);
    return { ...d, ...(b ?? {}) };
  },
  update: (id: string, patch: { name?: string }) => cloud.json<Record<string, unknown>>("PATCH", base(id), patch),
  addDomain: (id: string, domain: string) => cloud.json<OrgDomain>("POST", `${base(id)}/domains`, { domain }),
  verifyDomain: (id: string, domain: string) => cloud.json<OrgDomain>("POST", `${base(id)}/domains/${encodeURIComponent(domain)}/verify`, {}),
  removeDomain: (id: string, domain: string) => cloud.json("DELETE", `${base(id)}/domains/${encodeURIComponent(domain)}`),
  setStorageCap: (id: string, email: string, storage_cap: number | null) => cloud.json("PATCH", `${base(id)}/members/${em(email)}`, { storage_cap }),
  members: (id: string) => cloud.json<{ members: Member[]; invites: Invite[]; seats: Seats }>("GET", `${base(id)}/members`),
  invite: (id: string, text: string, role: "teacher" | "admin" = "teacher") => cloud.json<{ results: InviteResult[]; seats: Seats }>("POST", `${base(id)}/invites`, { text, role }),
  resend: (id: string, email: string) => cloud.json<InviteResult>("POST", `${base(id)}/invites/${em(email)}/resend`, {}),
  revoke: (id: string, email: string) => cloud.json("DELETE", `${base(id)}/invites/${em(email)}`),
  setRole: (id: string, email: string, role: "admin" | "teacher") => cloud.json("PATCH", `${base(id)}/members/${em(email)}`, { role }),
  setCap: (id: string, email: string, credit_cap: number | null) => cloud.json("PUT", `${paid(id)}/credit-caps/${em(email)}`, { credit_cap }),
  remove: (id: string, email: string) => cloud.json("DELETE", `${base(id)}/members/${em(email)}`),
  leave: (id: string) => cloud.json("POST", `${base(id)}/leave`, {}),
  transfer: (id: string, email: string) => cloud.json("POST", `${base(id)}/transfer`, { email }),
  audit: async (id: string, before?: number) => (await cloud.json<{ entries: AuditEntry[] }>("GET", `${base(id)}/audit${before ? `?before=${before}` : ""}`)).entries,
  previewSeats: (id: string, seats: number) => cloud.json<SeatQuote>("POST", `${paid(id)}/seats/preview`, { seats }),
  changeSeats: (id: string, seats: number, quote: string, phone?: string) =>
    cloud.json<{ done: boolean; seats?: number; gateway_url?: string; quote: SeatQuote }>("POST", `${paid(id)}/seats`, { seats, quote, phone }),
  accept: (token: string) => cloud.json<{ org: { id: string; name: string }; role: OrgRole }>("POST", "/orgs/invites/accept", { token }),
};

/** Bumped after any change (by the panel or an agent), so the panel reloads. */
export const [orgVersion, setOrgVersion] = createSignal(0);
export const orgChanged = () => setOrgVersion((v) => v + 1);

/** A seat change waiting for a person to confirm in the panel (an agent can ask; only a click pays). */
export const [seatRequest, setSeatRequest] = createSignal<{ orgId: string; seats: number } | null>(null);

/** The org this account manages first (owner, then admin), else the first it belongs to. */
export async function primaryOrg(): Promise<OrgSummary | null> {
  return (await orgsApi.list())[0] ?? null;
}

/**
 * ?org_invite=<token> from an invite email or a copied link: accept it once
 * signed in. Signing in with the invited email already joins, so this
 * mostly confirms; with another account it says which to use.
 */
export async function takeInviteParam(toast: (m: string, ms?: number) => void): Promise<void> {
  const q = new URLSearchParams(location.search);
  const token = q.get("org_invite");
  if (!token || !cloudUser()) return;
  q.delete("org_invite");
  const rest = q.toString();
  history.replaceState(history.state, "", location.pathname + (rest ? `?${rest}` : "") + location.hash);
  try {
    const r = await orgsApi.accept(token);
    toast(`You've joined ${r.org.name}. Its plan is on your account now.`, 6000);
    orgChanged();
  } catch (e) {
    toast(explain(e), 7000);
  }
}

// ------------------------------------------------------------ agent tools
// What apiTools.ts's org_* tools run. Each picks the account's main org
// unless given org_id. Billing never happens here: org_change_seats only
// opens the panel with the price on screen.

async function orgId(input: { org_id?: string }): Promise<string> {
  if (input.org_id) return input.org_id;
  const o = await primaryOrg();
  if (!o) throw new Error("This account has no organisation. Make one in Settings › Rupok Cloud › Organisation.");
  return o.id;
}

export async function runOrgTool(name: string, input: any): Promise<unknown> {
  if (!cloudUser()) throw new Error("Sign in to Rupok Cloud first (Settings › Rupok Cloud).");
  switch (name) {
    case "org_status": {
      const id = await orgId(input);
      return orgsApi.get(id);
    }
    case "org_list_members":
      return orgsApi.members(await orgId(input));
    case "org_audit":
      return { entries: (await orgsApi.audit(await orgId(input))).slice(0, 30) };
    case "org_invite": {
      const r = await orgsApi.invite(await orgId(input), (input.emails ?? []).join("\n"), input.role === "admin" ? "admin" : "teacher");
      orgChanged();
      // The links are for the admin to share; the agent only reports what happened.
      return { results: r.results.map(({ link, ...x }) => ({ ...x, link_ready: !!link })), seats: r.seats };
    }
    case "org_revoke_invite": {
      await orgsApi.revoke(await orgId(input), String(input.email));
      orgChanged();
      return { ok: true };
    }
    case "org_set_role": {
      await orgsApi.setRole(await orgId(input), String(input.email), input.role);
      orgChanged();
      return { ok: true };
    }
    case "org_set_credit_cap": {
      await orgsApi.setCap(await orgId(input), String(input.email), input.credit_cap ?? null);
      orgChanged();
      return { ok: true };
    }
    case "org_remove_member": {
      await orgsApi.remove(await orgId(input), String(input.email));
      orgChanged();
      return { ok: true };
    }
    case "org_change_seats": {
      const id = await orgId(input);
      const q = await orgsApi.previewSeats(id, Number(input.seats));
      setSeatRequest({ orgId: id, seats: Number(input.seats) });
      const { openSettings } = await import("../settings/open");
      openSettings("general.cloudOrg");
      return { needs_human: true, message: "The price is on screen in Settings › Organisation. Only the teacher can confirm a payment; tell them the price and wait.", quote: { ...q, quote: undefined } };
    }
  }
  throw new Error(`Unknown organisation tool ${name}`);
}
