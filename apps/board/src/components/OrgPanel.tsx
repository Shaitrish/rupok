// Settings → Rupok Cloud → Organisation: a school or coaching centre's
// admin screen. Members and invites, seats used of paid (and buying more,
// always behind a price the owner confirms), the shared storage and AI
// credit pools, the allowed email domain, ownership, and the audit log.
// Teachers just see where they belong and can leave. Every rule is the
// server's; this only shows it and asks.

import { For, Show, createEffect, createResource, createSignal, on } from "solid-js";
import "./Billing.css";
import "./OrgPanel.css";
import { LibDialog } from "./LibraryDialogs";
import { Meter } from "./Billing";
import { bytes } from "./LibraryIcon";
import { showToast } from "../state";
import { explain, CloudError } from "../cloud/api";
import { day, money, openUpgrade, refreshBilling } from "../cloud/billing";
import { type InviteResult, type Member, type OrgDomain, type OrgRole, type SeatQuote, orgChanged, orgVersion, orgsApi, seatRequest, setSeatRequest } from "../cloud/orgs";

const ROLE: Record<OrgRole, string> = { owner: "Owner", admin: "Admin", teacher: "Teacher" };
const STATUS: Record<string, string> = { active: "Paid", trial: "Free trial", past_due: "Payment due", lapsed: "Ended", none: "Not paid yet" };
const RESULT: Record<InviteResult["status"], string> = {
  invited: "Invited",
  already_member: "Already a member",
  already_invited: "Already invited",
  invalid: "Not an email address",
  no_seat: "No free seat",
};
const AUDIT: Record<string, string> = {
  "org.create": "made the organisation",
  "org.rename": "renamed it",
  "domain.add": "added the domain",
  "domain.verify": "verified the domain",
  "domain.remove": "removed the domain",
  "member.storage_cap": "set the storage cap for",
  "billing.over_seats": "more people than paid seats",
  "billing.duplicate_subscription": "a second subscription arrived (Rupok support will sort it out)",
  invite: "invited",
  "invite.resend": "re-sent the invite to",
  "invite.revoke": "cancelled the invite for",
  "member.join": "joined:",
  "member.remove": "removed",
  "member.leave": "left:",
  "member.role": "changed the role of",
  "member.cap": "set the AI credit cap for",
  "owner.transfer": "handed ownership to",
  "seats.change": "changed seats",
  "seats.extra_ended": "extra seats ended",
  "billing.subscription": "subscription updated",
  "billing.seats_bought": "bought extra seats",
};

const err = (e: unknown) => showToast(explain(e), 6000);

/** A destructive button that asks once more on the button itself (no browser dialog, so it works in the desktop app). */
function SureButton(props: { label: string; sure: string; onSure: () => void | Promise<void>; disabled?: boolean }) {
  const [armed, setArmed] = createSignal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (
    <button
      class="btn"
      classList={{ "og-danger": armed() }}
      disabled={props.disabled}
      onClick={() => {
        if (!armed()) {
          setArmed(true);
          timer = setTimeout(() => setArmed(false), 4000);
          return;
        }
        clearTimeout(timer);
        setArmed(false);
        void props.onSure();
      }}
    >
      {armed() ? props.sure : props.label}
    </button>
  );
}

async function copy(text: string, what = "Link copied") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(what, 2000);
  } catch {
    showToast(text, 8000);
  }
}

export function OrgPanel() {
  const [orgs, { refetch: refetchList }] = createResource(orgVersion, () => orgsApi.list().catch(() => []));
  const [picked, setPicked] = createSignal<string | null>(null);
  const current = () => orgs()?.find((o) => o.id === picked()) ?? orgs()?.[0] ?? null;
  // An agent asked for a seat change: show that organisation.
  createEffect(on(seatRequest, (r) => r && setPicked(r.orgId)));

  const [name, setName] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const create = async () => {
    setBusy(true);
    try {
      const r = await orgsApi.create(name());
      setPicked(r.org.id);
      setName("");
      showToast(r.trial ? "Your organisation is ready, free for 14 days. Invite your teachers." : "Your organisation is ready. Buy seats to switch its plan on.", 5000);
      orgChanged();
      void refreshBilling();
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="bl-panel og">
      <Show when={(orgs() ?? []).length > 1}>
        <div class="bl-seg" role="radiogroup" aria-label="Organisation">
          <For each={orgs()}>{(o) => <button role="radio" aria-checked={current()?.id === o.id} onClick={() => setPicked(o.id)}>{o.name}</button>}</For>
        </div>
      </Show>
      <Show
        when={current()}
        fallback={
          <Show when={!orgs.loading}>
            <p class="bl-muted">For schools and coaching centres: invite your teachers, share one plan and one pool of storage and AI credits, and pay per teacher. 14 days free, no card.</p>
            <form class="og-row" onSubmit={(e) => (e.preventDefault(), void create())}>
              <input class="input" placeholder="School or centre name" aria-label="Organisation name" value={name()} onInput={(e) => setName(e.currentTarget.value)} maxLength={120} />
              <button class="btn solid" disabled={busy() || !name().trim()}>Make an organisation</button>
            </form>
          </Show>
        }
      >
        {(o) => <OrgView id={o().id} onLeft={() => (setPicked(null), void refetchList(), void refreshBilling())} />}
      </Show>
    </div>
  );
}

function OrgView(props: { id: string; onLeft: () => void }) {
  const [d] = createResource(() => [props.id, orgVersion()] as const, ([id]) => orgsApi.get(id));
  const admin = () => d()?.role === "owner" || d()?.role === "admin";
  const owner = () => d()?.role === "owner";
  const [people, { refetch: refetchPeople }] = createResource(() => (admin() ? [props.id, orgVersion()] : null), ([id]) => orgsApi.members(id as string));
  const reload = () => orgChanged();
  const act = async (f: () => Promise<unknown>, ok?: string) => {
    try {
      await f();
      if (ok) showToast(ok, 2500);
      reload();
    } catch (e) {
      err(e);
    }
  };

  return (
    <Show when={d()} fallback={<p class="bl-muted">{d.error ? explain(d.error) : "Loading…"}</p>}>
      {(o) => (
        <>
          <div class="bl-plan">
            <span class="bl-plan-name">{o().org.name}</span>
            <span class="og-chip">{ROLE[o().role]}</span>
            <Show when={o().billing}>
              {(b) => (
                <span class="bl-plan-sub">
                  {STATUS[b().status]}
                  {b().until && b().status !== "none" ? `${b().status === "lapsed" ? " on " : " until "}${day(b().until!)}` : ""}
                </span>
              )}
            </Show>
          </div>

          <Show when={admin() && o().seats.over}>
            <div class="bl-notice warn" role="status">
              {o().seats.used} people are in or invited, but only {o().seats.paid} seats are paid. Everyone keeps working; nobody new can join until you add seats or remove someone.
            </div>
          </Show>
          <Show when={o().billing?.status === "lapsed" || o().billing?.status === "none"}>
            <div class="bl-notice warn" role="status">
              {o().billing!.status === "lapsed" ? "The plan has ended. Teachers keep every lesson, but can't add more than their free space until you renew." : "Buy seats to switch the plan on for your teachers."}
              <Show when={owner()}><button class="btn solid" onClick={() => openUpgrade(o().org.plan_id)}>{o().billing!.status === "lapsed" ? "Renew" : "Buy seats"}</button></Show>
            </div>
          </Show>
          <Show when={o().billing?.status === "trial" && owner()}>
            <div class="bl-notice" role="status">
              Free trial for {o().seats.paid} teachers. Buy before it ends to keep the plan; nothing is lost if you don't.
              <button class="btn solid" onClick={() => openUpgrade(o().org.plan_id)}>Buy seats</button>
            </div>
          </Show>

          <Show when={!admin()}>
            <p class="bl-muted">You're a teacher at <b>{o().org.name}</b>. Its plan covers your account. Leaving keeps all your lessons; they go back to your own plan.</p>
            <div class="bl-actions">
              <SureButton label="Leave organisation" sure="Click again to leave" onSure={() => act(() => orgsApi.leave(props.id), "You left the organisation.").then(props.onLeft)} />
            </div>
          </Show>

          <Show when={admin()}>
            <div class="bl-meters">
              <Meter
                label="Teacher seats"
                used={o().seats.used}
                limit={o().seats.limited ? o().seats.paid : 0}
                text={o().seats.limited ? `${o().seats.used} of ${o().seats.paid} used${o().seats.invites ? ` · ${o().seats.invites} invited` : ""}` : `${o().seats.members} teachers${o().seats.invites ? ` · ${o().seats.invites} invited` : ""}`}
              />
              <Show when={o().pools}>
                {(p) => (
                  <>
                    <Meter label="Shared cloud storage" used={p().storage.used_bytes} limit={p().storage.quota_bytes} text={`${bytes(p().storage.used_bytes)} of ${bytes(p().storage.quota_bytes)}`} />
                    <Meter
                      label="Shared Rupok AI credits this month"
                      used={p().credits.used}
                      limit={p().credits.granted}
                      warn={p().credits.granted > 0 && p().credits.remaining === 0}
                      text={p().credits.granted ? `${p().credits.remaining} left of ${p().credits.granted}` : "Switch the plan on to share credits"}
                    />
                  </>
                )}
              </Show>
            </div>
            <Show when={owner() && o().billing}>
              <Seats id={props.id} paid={o().seats.paid} used={o().seats.used} via={o().billing?.seats_via ?? "buy_plan"} onDone={reload} />
            </Show>

            <InviteBox id={props.id} canInviteAdmins={owner()} emails={!!o().email_invites} onDone={() => (reload(), void refetchPeople())} />

            <Show when={people()}>
              {(p) => (
                <div class="og-table" role="table" aria-label="Members and invites">
                  <For each={p().members}>{(m) => <MemberRow orgId={props.id} m={m} me={o().role} pools={o().pools} act={act} />}</For>
                  <For each={p().invites}>
                    {(i) => (
                      <div class="og-tr" role="row">
                        <span class="og-who" role="cell">
                          <b>{i.email}</b>
                          <small>{i.expired ? "Invite expired" : `Invited ${day(i.created_at)} · ${i.sent_at ? "emailed" : "link only"} · ${ROLE[i.role]}`}</small>
                        </span>
                        <span class="og-acts" role="cell">
                          <button class="btn" onClick={() => act(async () => { const r = await orgsApi.resend(props.id, i.email); if (r.link) await copy(r.link, r.emailed ? "Sent again. The new link is copied too." : "New link copied. Send it to them."); })}>
                            {i.expired ? "Renew" : "Resend"}
                          </button>
                          <button class="btn" onClick={() => act(() => orgsApi.revoke(props.id, i.email), "Invite cancelled.")}>Cancel</button>
                        </span>
                      </div>
                    )}
                  </For>
                </div>
              )}
            </Show>

            <Settings id={props.id} domains={o().domains ?? []} name={o().org.name} owner={owner()} members={people()?.members ?? []} act={act} />
            <AuditList id={props.id} />
          </Show>
        </>
      )}
    </Show>
  );
}

function MemberRow(props: { orgId: string; m: Member; me: OrgRole; pools?: { credits: { members: { email: string; used: number }[] } }; act: (f: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const used = () => props.pools?.credits.members.find((x) => x.email === props.m.email)?.used ?? 0;
  const canRemove = () => props.m.role === "teacher" || (props.m.role === "admin" && props.me === "owner");
  const [cap, setCap] = createSignal(props.m.credit_cap === null ? "" : String(props.m.credit_cap));
  const GB = 1024 ** 3;
  const [space, setSpace] = createSignal(props.m.storage_cap === null ? "" : String(+(props.m.storage_cap / GB).toFixed(2)));
  const saveSpace = () => {
    const v = space().trim();
    const n = v === "" ? null : Math.round(Number(v) * GB);
    if (n !== null && !(n >= 0)) return;
    if (n === props.m.storage_cap) return;
    void props.act(() => orgsApi.setStorageCap(props.orgId, props.m.email, n), n === null ? "No space cap." : `Capped at ${bytes(n)} of the shared space.`);
  };
  const saveCap = () => {
    const v = cap().trim();
    const n = v === "" ? null : Math.max(0, Math.floor(Number(v)));
    if (n !== null && !Number.isFinite(n)) return;
    if (n === props.m.credit_cap) return;
    void props.act(() => orgsApi.setCap(props.orgId, props.m.email, n), n === null ? "No cap." : `Capped at ${n} credits a month.`);
  };
  return (
    <div class="og-tr" role="row">
      <span class="og-who" role="cell">
        <b>{props.m.name || props.m.email}</b>
        <small>{props.m.name ? `${props.m.email} · ` : ""}{props.m.signed_up ? `${bytes(props.m.storage_bytes)} stored${props.pools ? ` · ${used()} AI credits this month` : ""}` : "Hasn't signed in yet"}</small>
      </span>
      <span class="og-acts" role="cell">
        <Show when={props.me === "owner" && props.m.role !== "owner"} fallback={<span class="og-chip">{ROLE[props.m.role]}</span>}>
          <span class="st-select">
            <select aria-label={`Role of ${props.m.email}`} value={props.m.role} onChange={(e) => props.act(() => orgsApi.setRole(props.orgId, props.m.email, e.currentTarget.value as "admin" | "teacher"), "Role changed.")}>
              <option value="teacher">Teacher</option>
              <option value="admin">Admin</option>
            </select>
          </span>
        </Show>
        <Show when={props.pools}><input class="input og-cap" inputmode="numeric" placeholder="No cap" title="Most AI credits a month from the shared pool" aria-label={`Monthly AI credit cap for ${props.m.email}`} value={cap()} onInput={(e) => setCap(e.currentTarget.value)} onBlur={saveCap} onKeyDown={(e) => e.key === "Enter" && saveCap()} /></Show>
        <input class="input og-cap" inputmode="decimal" placeholder="No space cap" title="Most of the shared storage this person may use, in GB" aria-label={`Storage cap in GB for ${props.m.email}`} value={space()} onInput={(e) => setSpace(e.currentTarget.value)} onBlur={saveSpace} onKeyDown={(e) => e.key === "Enter" && saveSpace()} />
        <Show when={canRemove()}>
          <SureButton label="Remove" sure="Remove? Click again" onSure={() => props.act(() => orgsApi.remove(props.orgId, props.m.email), "Removed. Their lessons stay theirs.")} />
        </Show>
      </span>
    </div>
  );
}

function InviteBox(props: { id: string; canInviteAdmins: boolean; emails: boolean; onDone: () => void }) {
  const [text, setText] = createSignal("");
  const [role, setRole] = createSignal<"teacher" | "admin">("teacher");
  const [results, setResults] = createSignal<InviteResult[]>([]);
  const [busy, setBusy] = createSignal(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await orgsApi.invite(props.id, text(), role());
      setResults(r.results);
      if (r.results.some((x) => x.status === "invited")) setText("");
      props.onDone();
    } catch (e) {
      if (e instanceof CloudError && e.code === "plan_limit") showToast("All seats are taken. Add seats, or cancel an invite.", 5000);
      else err(e);
    } finally {
      setBusy(false);
    }
  };
  const links = () => results().filter((r) => r.link);
  return (
    <div class="og-invite">
      <label class="og-label" for="og-invite-text">Invite teachers · শিক্ষক আমন্ত্রণ</label>
      <textarea id="og-invite-text" class="input" rows={3} placeholder={"rina@school.edu.bd\nkarim@school.edu.bd\n(or paste a list or a CSV)"} value={text()} onInput={(e) => setText(e.currentTarget.value)} />
      <div class="og-row">
        <Show when={props.canInviteAdmins}>
          <div class="bl-seg" role="radiogroup" aria-label="Role">
            <button role="radio" aria-checked={role() === "teacher"} onClick={() => setRole("teacher")}>Teacher</button>
            <button role="radio" aria-checked={role() === "admin"} onClick={() => setRole("admin")}>Admin</button>
          </div>
        </Show>
        <button class="btn solid" disabled={busy() || !text().trim()} onClick={() => void send()}>{busy() ? "Inviting…" : "Invite"}</button>
        <span class="bl-muted">{props.emails ? "We email each person a link. " : ""}Each invite holds a seat for 14 days.</span>
      </div>
      <Show when={results().length}>
        <ul class="og-results">
          <For each={results()}>
            {(r) => (
              <li classList={{ bad: r.status !== "invited" }}>
                <span>{r.email}</span>
                <small>{RESULT[r.status]}{r.status === "invited" ? (r.emailed ? " · emailed" : r.email_failed ? " · the email didn't go, copy the link" : " · copy the link") : ""}</small>
                <Show when={r.link}><button class="btn" onClick={() => void copy(r.link!)}>Copy link</button></Show>
              </li>
            )}
          </For>
        </ul>
        <Show when={links().length > 1}>
          <button class="btn" onClick={() => void copy(links().map((r) => `${r.email}\t${r.link}`).join("\n"), "All links copied")}>Copy all links</button>
        </Show>
      </Show>
    </div>
  );
}

/** Owner: change the number of seats, always behind a price shown first. */
function Seats(props: { id: string; paid: number; used: number; via: string; onDone: () => void }) {
  const [want, setWant] = createSignal(props.paid);
  const [quote, setQuote] = createSignal<SeatQuote | null>(null);
  const [phone, setPhone] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  createEffect(on(() => props.paid, (p) => setWant(p)));
  const preview = async (n = want()) => {
    setBusy(true);
    try {
      setQuote(await orgsApi.previewSeats(props.id, n));
    } catch (e) {
      if (e instanceof CloudError && e.code === "plan_limit") openUpgrade(undefined, e.message);
      else err(e);
    } finally {
      setBusy(false);
    }
  };
  // An agent asked: show the price straight away (a person still confirms).
  createEffect(on(seatRequest, (r) => {
    if (r && r.orgId === props.id) {
      setWant(r.seats);
      setSeatRequest(null);
      void preview(r.seats);
    }
  }));
  const confirm = async () => {
    const q = quote()!;
    setBusy(true);
    try {
      const r = await orgsApi.changeSeats(props.id, q.seats_to, q.quote, phone());
      if (r.gateway_url) {
        location.href = r.gateway_url;
        return;
      }
      setQuote(null);
      showToast(`Done: ${r.seats} seats.`, 4000);
      props.onDone();
    } catch (e) {
      if (e instanceof CloudError && e.code === "price_changed" && e.details?.quote) {
        setQuote(e.details.quote as SeatQuote);
        showToast("The price changed. Check it and confirm again.", 5000);
      } else err(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Show when={props.via !== "invoice"} fallback={<p class="bl-muted">Seats are billed by invoice. Email rupok@shaitrish.com to change them.</p>}>
      <div class="og-row">
        <label class="og-label" for="og-seats">Seats</label>
        <input id="og-seats" class="input og-num" type="number" min={Math.max(1, props.used)} max={10000} value={want()} onInput={(e) => setWant(Math.floor(Number(e.currentTarget.value)))} />
        <button class="btn" disabled={busy() || !(want() >= 1) || want() === props.paid} onClick={() => void preview()}>See the price</button>
        <span class="bl-muted">{props.via === "sslcommerz" ? "Extra seats run to the end of your paid period." : props.via === "paddle" ? "Charged or credited now, for the rest of the year." : ""}</span>
      </div>
      <Show when={quote()}>
        {(q) => (
          <LibDialog icon="cloud" title={`${q().seats_from} → ${q().seats_to} seats`} sub="Nothing is charged until you confirm." width={460} onClose={() => setQuote(null)}>
            <div class="bl-up">
              <p class="og-price">
                {q().action === "credit" ? "Credit now: " : q().action === "none" ? "No charge" : "Pay now: "}
                <Show when={q().action !== "none"}><b>{money(q().amount, q().currency)}</b></Show>
              </p>
              <Show when={q().next_total}><p class="bl-muted">Then {money(q().next_total!, q().currency)} at each renewal.</p></Show>
              <Show when={q().until}><p class="bl-muted">The extra seats last until {day(q().until!)}.</p></Show>
              <Show when={q().provider === "sslcommerz"}>
                <label class="bl-phone">Mobile number for the receipt
                  <input class="input" type="tel" inputmode="tel" autocomplete="tel" placeholder="01XXXXXXXXX" value={phone()} onInput={(e) => setPhone(e.currentTarget.value)} />
                  <small>bKash, Nagad, Rocket, cards or banking on the next page.</small>
                </label>
              </Show>
              <div class="bl-actions">
                <button class="btn solid" disabled={busy() || (q().provider === "sslcommerz" && !phone().trim())} onClick={() => void confirm()}>
                  {busy() ? "Working…" : q().provider === "sslcommerz" ? `Pay ${money(q().amount, q().currency)}` : "Confirm"}
                </button>
                <button class="btn" onClick={() => setQuote(null)}>Cancel</button>
              </div>
            </div>
          </LibDialog>
        )}
      </Show>
    </Show>
  );
}

function Settings(props: { id: string; domains: OrgDomain[]; name: string; owner: boolean; members: Member[]; act: (f: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const [domain, setDomain] = createSignal("");
  const [rename, setRename] = createSignal(props.name);
  const [to, setTo] = createSignal("");
  const heirs = () => props.members.filter((m) => m.role !== "owner" && m.signed_up);
  return (
    <details class="og-more">
      <summary>Organisation settings</summary>
      <div class="og-row">
        <label class="og-label" for="og-name">Name</label>
        <input id="og-name" class="input" value={rename()} maxLength={120} onInput={(e) => setRename(e.currentTarget.value)} />
        <button class="btn" disabled={!rename().trim() || rename() === props.name} onClick={() => props.act(() => orgsApi.update(props.id, { name: rename() }), "Renamed.")}>Save</button>
      </div>
      <div class="og-label">Teachers join by their school email</div>
      <p class="bl-muted">
        Add your school's own email domain (like school.edu.bd). We'll give you one line of text to add to that domain's DNS settings, where your website or email
        is set up (your IT person or domain provider can do it in two minutes). That line proves the domain is yours. After that, a teacher who signs in with an
        address on it, and says they're a teacher, joins here and takes a free seat. Students never take a seat, and people you remove don't come back unless you
        invite them.
      </p>
      <For each={props.domains}>
        {(d) => (
          <div class="og-tr">
            <span class="og-who">
              <b>@{d.domain}</b>
              <small>{d.verified_at ? `Verified ${day(d.verified_at)}${d.verified_by?.startsWith("support") ? " by Rupok support" : ""}` : "Waiting for the DNS record"}</small>
            </span>
            <span class="og-acts">
              <Show when={!d.verified_at}>
                <button class="btn" onClick={() => void copy(d.txt, "DNS text copied")} title="Add this as a TXT record on the domain">Copy TXT record</button>
                <button class="btn solid" onClick={() => props.act(() => orgsApi.verifyDomain(props.id, d.domain), "Domain verified. Teachers on it can join.")}>Check now</button>
              </Show>
              <SureButton label="Remove" sure="Remove? Click again" onSure={() => props.act(() => orgsApi.removeDomain(props.id, d.domain), "Domain removed.")} />
            </span>
            <Show when={!d.verified_at}>
              <code class="og-txt">TXT  {d.domain}  "{d.txt}"</code>
            </Show>
          </div>
        )}
      </For>
      <form class="og-row" onSubmit={(e) => (e.preventDefault(), void props.act(() => orgsApi.addDomain(props.id, domain().trim()), "Now add the TXT record, then press Check now.").then(() => setDomain("")))}>
        <input id="og-domain" class="input" placeholder="school.edu.bd" aria-label="School email domain" value={domain()} onInput={(e) => setDomain(e.currentTarget.value)} />
        <button class="btn" disabled={!domain().trim()}>Add domain</button>
      </form>
      <Show when={props.owner}>
        <div class="og-row">
          <label class="og-label" for="og-heir">Hand over to</label>
          <span class="st-select">
            <select id="og-heir" value={to()} onChange={(e) => setTo(e.currentTarget.value)}>
              <option value="">Choose a member</option>
              <For each={heirs()}>{(m) => <option value={m.email}>{m.name ? `${m.name} (${m.email})` : m.email}</option>}</For>
            </select>
          </span>
          <SureButton label="Transfer ownership" sure="Click again: you become an admin" disabled={!to()} onSure={() => props.act(() => orgsApi.transfer(props.id, to()), "Ownership transferred.")} />
        </div>
        <p class="bl-muted">A card subscription keeps billing the card it was bought with until the new owner changes it.</p>
      </Show>
    </details>
  );
}

function AuditList(props: { id: string }) {
  const [open, setOpen] = createSignal(false);
  const [entries] = createResource(() => (open() ? [props.id, orgVersion()] : null), ([id]) => orgsApi.audit(id as string));
  return (
    <details class="og-more" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Activity · কার্যকলাপ</summary>
      <ul class="bl-receipts">
        <For each={entries() ?? []} fallback={<li class="bl-muted">{entries.loading ? "Loading…" : "Nothing yet."}</li>}>
          {(a) => (
            <li>
              <span class="bl-r-main">
                <b>{a.actor} {AUDIT[a.action] ?? a.action} {a.target ?? ""}</b>
                <span>
                  {new Date(a.created_at).toLocaleString()}
                  {a.meta && "to" in a.meta ? ` · ${String(a.meta.from ?? "")} → ${String(a.meta.to)}` : ""}
                  {a.meta && "amount" in a.meta ? ` · ${money(String(a.meta.amount), String(a.meta.currency ?? "USD"))}` : ""}
                </span>
              </span>
            </li>
          )}
        </For>
      </ul>
    </details>
  );
}
