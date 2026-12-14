// What the teacher decided about partner panels (Settings → General →
// Partners), kept on this device. Teacher-only: these are permissions, so
// they live here and NOT in Prefs / agentSettings.ts (an agent can't turn a
// partner on or let it write to the board; docs/agent-capabilities.md).

import { createSignal } from "solid-js";

export interface PartnerChoice {
  /** Turned on (the teacher read and accepted what it can do). */
  enabled: boolean;
  /** "Can add to the board": notes and student ink (the `write` grant). */
  write: boolean;
  /** When the teacher turned it on (ms since the epoch). */
  since?: number;
  /** "Load in the background": the panel loads hidden at start-up, so it can
   * show Up next and badges (default on). */
  background?: boolean;
  /** "Don't ask again" for sharing lessons with it (`lesson.share`). */
  shareNoAsk?: boolean;
}

export interface PartnerPrefs {
  partners: Record<string, PartnerChoice>;
  side: "left" | "right";
  /** Panel width, CSS px. */
  width: number;
  /** Teach: keep the slide beside the panel instead of under it. */
  keepBeside: boolean;
  /** Slide in over a black backdrop that covers the board (default), or
   * dock beside the slide so the teacher can keep writing. */
  drawer: boolean;
}

export const MIN_WIDTH = 320;
export const MAX_WIDTH = 720;
const KEY = "rupok.partners.v1";
const DEFAULTS: PartnerPrefs = { partners: {}, side: "right", width: 400, keepBeside: true, drawer: true };

export const clampWidth = (w: number) => Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Number.isFinite(w) ? w : DEFAULTS.width)));

function load(): PartnerPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!raw || typeof raw !== "object") return { ...DEFAULTS };
    const partners: Record<string, PartnerChoice> = {};
    for (const [id, v] of Object.entries(raw.partners ?? {})) {
      const c = v as Partial<PartnerChoice>;
      partners[id] = {
        enabled: c.enabled === true,
        write: c.enabled === true && c.write === true,
        since: typeof c.since === "number" ? c.since : undefined,
        background: c.background !== false,
        shareNoAsk: c.enabled === true && c.shareNoAsk === true,
      };
    }
    return {
      partners,
      side: raw.side === "left" ? "left" : "right",
      width: clampWidth(raw.width),
      keepBeside: raw.keepBeside !== false,
      drawer: raw.drawer !== false,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

const [prefs, setPrefsSignal] = createSignal<PartnerPrefs>(typeof localStorage === "undefined" ? { ...DEFAULTS } : load());
export const partnerPrefs = prefs;

export function setPartnerPrefs(p: Partial<PartnerPrefs>) {
  const next = { ...prefs(), ...p };
  next.width = clampWidth(next.width);
  setPrefsSignal(next);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* storage unavailable: lasts for this page */ }
}

export function choiceOf(id: string): PartnerChoice {
  return prefs().partners[id] ?? { enabled: false, write: false };
}

/** Teacher only (Settings): turn a partner on or off. Off also takes back "Can add to the board". */
export function setPartnerEnabled(id: string, enabled: boolean) {
  const cur = choiceOf(id);
  setPartnerPrefs({
    partners: {
      ...prefs().partners,
      [id]: {
        enabled,
        write: enabled ? cur.write : false,
        since: enabled ? (cur.since ?? Date.now()) : undefined,
        background: cur.background !== false,
        // Turning a partner off forgets "Don't ask again" for sharing.
        shareNoAsk: enabled ? cur.shareNoAsk === true : false,
      },
    },
  });
}

/** Teacher only (Settings): load the panel hidden at start-up. On unless turned off. */
export function setPartnerBackground(id: string, background: boolean) {
  const cur = choiceOf(id);
  setPartnerPrefs({ partners: { ...prefs().partners, [id]: { ...cur, background } } });
}

/** Load this partner's panel in the background at start-up? */
export const backgroundOn = (id: string) => {
  const c = choiceOf(id);
  return c.enabled && c.background !== false;
};

/** Teacher only (the share confirmation, Settings): "Don't ask again for <Partner>". */
export function setShareNoAsk(id: string, noAsk: boolean) {
  const cur = choiceOf(id);
  if (!cur.enabled) return;
  setPartnerPrefs({ partners: { ...prefs().partners, [id]: { ...cur, shareNoAsk: noAsk } } });
}

/** Teacher only (Settings): "Can add to the board". */
export function setPartnerWrite(id: string, write: boolean) {
  const cur = choiceOf(id);
  if (!cur.enabled) return;
  setPartnerPrefs({ partners: { ...prefs().partners, [id]: { ...cur, write } } });
}
