// Partner panels (spec/partner-panel.md): a trusted learning platform's page
// docked beside the board. This module holds the panel's app-wide state and
// the entry points for menus, the dock and the agent ops
// `open_partner_panel` / `close_partner_panel` (agentControl.ts). The panel
// itself is components/PartnerPanel.tsx; the bridge is bridge.ts.
//
// An agent may open or close a panel the teacher has turned on. Turning a
// partner on, signing in, "Can add to the board" and giving a student the
// pen stay with the teacher (docs/agent-capabilities.md).

import { createSignal } from "solid-js";
import type { Controller } from "../controller";
import { embedEntry, isView, studentEntry } from "../state";
import { PARTNERS, type PartnerEntry, partnerById } from "./registry";
import { backgroundOn, choiceOf, clampWidth, partnerPrefs, setPartnerPrefs } from "./prefs";
import type { UpNextItem } from "./protocol";

export { PARTNERS, partnerById } from "./registry";

export interface OpenPartnerOptions {
  /** Registry id ("course37"); default: the first partner the teacher turned on. */
  partner?: string;
  side?: "left" | "right";
  /** Panel width in CSS px (clamped 320..720). */
  width?: number;
}

export interface OpenedPartner {
  partner: string;
  name: string;
  side: "left" | "right";
  width: number;
}

/** The partner whose panel is open (mounted and connected), or null. */
export const [openPartner, setOpenPartner] = createSignal<string | null>(null);
/** Open but tucked away (Rupok's hide button): still connected, badge and toasts still work. */
export const [panelHidden, setPanelHidden] = createSignal(false);
/** `panel.badge`: a count on Rupok's own panel buttons (☰ entry, dock button). */
export const [partnerBadge, setPartnerBadge] = createSignal<{ count: number; tone: "accent" | "alert" }>({ count: 0, tone: "accent" });
/** `panel.status`: one quiet chip on the board edge. */
export const [partnerStatus, setPartnerStatus] = createSignal<{ text: string; icon: "speaking" | "quiz" | "live" | null } | null>(null);
/** Connection: loading the page, talking (after hello), or a problem. */
export const [partnerConn, setPartnerConn] = createSignal<"loading" | "connected" | "blocked" | "error" | "closed">("closed");
/** Loaded hidden at start-up and not opened yet (spec "Background panel"):
 * no peek pill unless it has something to show (a badge, Up next). */
export const [panelBackground, setPanelBackground] = createSignal(false);
/** `panel.upNext`: the partner's next classes; the chip shows the first. */
export const [upNext, setUpNext] = createSignal<{ partner: string; items: UpNextItem[] } | null>(null);
/** `board.pickAnimation`: the name spinner to play (PickSpinner.tsx). */
export const [pickRequest, setPickRequest] = createSignal<{ names: string[]; chosen: string; n: number } | null>(null);
/** The teacher tapped an Up next item: the bridge tells its panel. */
export const upNextTaps = new Set<(partner: string, id: string) => void>();

/** Partners the teacher turned on, in registry order. */
export function enabledPartners(): PartnerEntry[] {
  return PARTNERS.filter((p) => choiceOf(p.id).enabled);
}

/** Open (or show) a partner panel. Throws an Error whose message is a
 * teacher-facing reason when it can't (partner off, Student view, unknown id). */
export function openPartnerPanel(_c: Controller, opts: OpenPartnerOptions = {}): OpenedPartner {
  if (isView()) throw new Error("Class panels are off in Student view.");
  const p = opts.partner ? partnerById(opts.partner) : enabledPartners()[0];
  if (!p) {
    if (opts.partner) throw new Error(`There is no partner "${opts.partner}". Known: ${PARTNERS.map((x) => x.id).join(", ")}.`);
    throw new Error("No class platform is turned on. The teacher turns one on in Settings → General → Partners.");
  }
  if (!choiceOf(p.id).enabled) throw new Error(`${p.name} is off. Only the teacher can turn it on, in Settings → General → Partners.`);
  const patch: { side?: "left" | "right"; width?: number } = {};
  if (opts.side === "left" || opts.side === "right") patch.side = opts.side;
  if (typeof opts.width === "number" && Number.isFinite(opts.width)) patch.width = clampWidth(opts.width);
  if (Object.keys(patch).length) setPartnerPrefs(patch);
  if (openPartner() !== p.id) {
    setPartnerBadge({ count: 0, tone: "accent" });
    setPartnerStatus(null);
    setUpNext(null);
  }
  setOpenPartner(p.id);
  setPanelHidden(false);
  setPanelBackground(false);
  const pp = partnerPrefs();
  return { partner: p.id, name: p.name, side: pp.side, width: pp.width };
}

/** Close the partner panel (disconnects it). `closed` is false when none was open. */
export function closePartnerPanel(_c?: Controller): { closed: boolean } {
  const was = openPartner() !== null;
  setOpenPartner(null);
  setPanelHidden(false);
  setPanelBackground(false);
  setPartnerBadge({ count: 0, tone: "accent" });
  setPartnerStatus(null);
  setUpNext(null);
  setPickRequest(null);
  return { closed: was };
}

/**
 * Start-up: load the first partner the teacher turned on (with "Load in the
 * background" on) hidden, so it can show Up next and badges. Later, in idle
 * time, and never in the student viewer, the embed or Student view.
 */
export function startPartnerBackground() {
  if (studentEntry || embedEntry) return;
  const go = () => {
    if (openPartner() || isView()) return;
    const p = enabledPartners().find((x) => backgroundOn(x.id));
    if (!p) return;
    setPartnerBadge({ count: 0, tone: "accent" });
    setPartnerStatus(null);
    setPanelBackground(true);
    setPanelHidden(true);
    setOpenPartner(p.id);
  };
  const ric = (globalThis as any).requestIdleCallback as ((cb: () => void, o: { timeout: number }) => number) | undefined;
  // After the board has settled: the panel's page load never competes with the first strokes.
  setTimeout(() => (ric ? ric(go, { timeout: 5000 }) : go()), 4000);
}

/** The teacher tapped an Up next item: show the panel and tell it. */
export function chooseUpNext(id: string) {
  const u = upNext();
  if (!u) return;
  setPanelHidden(false);
  setPanelBackground(false);
  for (const fn of upNextTaps) {
    try { fn(u.partner, id); } catch { /* a listener failed */ }
  }
}

/** The ☰ entry, the header menu and the dock button: show, hide, or (none
 * turned on) open Settings → Partners. */
export async function togglePartnerPanel(c: Controller) {
  if (openPartner() && !panelHidden()) {
    setPanelHidden(true);
    return;
  }
  if (openPartner()) {
    setPanelHidden(false);
    setPanelBackground(false);
    return;
  }
  if (!enabledPartners().length) {
    const { openSettings } = await import("../settings/open");
    openSettings("general.partners");
    return;
  }
  try {
    openPartnerPanel(c);
  } catch (e) {
    const { showToast } = await import("../state");
    showToast(String((e as Error).message ?? e));
  }
}

/** The label for menus: the open or first enabled partner's name. */
export function partnerMenuLabel(): string {
  const p = partnerById(openPartner()) ?? enabledPartners()[0];
  return p ? p.name : "Class panel";
}
