// "Float over other apps" (desktop app): Rupok hides and a mini toolbar stays
// on top of every app, even full-screen ones. The windows are the overlay's
// (apps/desktop/src/overlay.rs, "Float mode"); the toolbar is
// overlay/OverlayToolbar.tsx in its float layout. This is the board's side:
// going in and out (the Float button, Ctrl+Shift+M, the agent's
// `set_float_mode`), the toolbar's items (Settings → Teaching modes), opening
// what the toolbar asks for, and the class panel's count, status and notices
// passed to the toolbar while the board is hidden.

import { batch, createEffect, createRoot, createSignal, on } from "solid-js";
import type { Controller } from "../controller";
import { desktopEmitTo, desktopInvoke, desktopListen, isDesktop } from "../platform";
import { isView, showToast, toast } from "../state";
import {
  enabledPartners, openPartner, openPartnerPanel, panelHidden, partnerBadge, partnerMenuLabel, partnerStatus, setPanelHidden,
} from "../partner";
import { openObjectDialog } from "../components/classic/requests";
import { APP_SLUG } from "../brand";
import {
  DEFAULT_FLOAT_ITEMS, FLOAT_EVENT, FLOAT_HELLO_EVENT, FLOAT_OPEN_EVENT, FLOAT_STATE_EVENT, FLOAT_TOAST_EVENT,
  type FloatItem, type FloatItems, type FloatToolbarState, cleanFloatItems, pillItems,
} from "./items";

const TOOLBAR_WINDOW = "overlay-toolbar";
const INK_WINDOW = "overlay";

// ------------------------------------------------------------------ items

const KEY = `${APP_SLUG}.float`;
function load(): FloatItems {
  try {
    return cleanFloatItems(JSON.parse(localStorage.getItem(KEY) || "{}"));
  } catch {
    return { ...DEFAULT_FLOAT_ITEMS };
  }
}
export const [floatItems, setFloatItemsSignal] = createSignal<FloatItems>(typeof localStorage === "undefined" ? { ...DEFAULT_FLOAT_ITEMS } : load());

export function setFloatItem(id: FloatItem, on: boolean) {
  const next = { ...floatItems(), [id]: on };
  setFloatItemsSignal(next);
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* storage unavailable: lasts for this session */ }
}

// ------------------------------------------------------------ in and out

/** Rupok is floating: the board window is hidden (or peeking). */
export const [floating, setFloating] = createSignal(false);
/** The board window is up on top for the class panel; it hides again when the panel closes. */
export const [floatPeek, setFloatPeek] = createSignal(false);

/** Hide Rupok behind the mini toolbar. Throws a teacher-facing Error when it can't. */
export async function enterFloat(): Promise<void> {
  if (!isDesktop) throw new Error("Float over other apps works in the Rupok desktop app.");
  if (isView()) throw new Error("Float over other apps is off in Student view.");
  // The class panel stays connected, tucked away; the toolbar shows its count.
  if (openPartner()) setPanelHidden(true);
  await desktopInvoke("float_enter");
  setFloating(true);
}

/** Bring the board back (the overlay's ink is kept). */
export async function exitFloat(): Promise<void> {
  if (!isDesktop) return;
  await desktopInvoke("float_exit");
  setFloating(false);
  setFloatPeek(false);
}

/** The Float button and Ctrl+Shift+M. */
export async function toggleFloat() {
  try {
    await (floating() ? exitFloat() : enterFloat());
  } catch (e) {
    showToast(String((e as Error)?.message ?? e), 4000);
  }
}

/** A toolbar item that needs the board (the desktop already showed the window). */
async function openItem(c: Controller, what: string) {
  if (what === "objects") {
    openObjectDialog();
    return;
  }
  if (what !== "partner") return;
  if (!enabledPartners().length) {
    // Nothing to show yet: Settings → Partners, where the teacher turns one on.
    await exitFloat();
    const { openSettings } = await import("../settings/open");
    openSettings("general.partners");
    return;
  }
  try {
    // Together: the peek must not see the panel still hidden and end at once.
    batch(() => {
      openPartnerPanel(c);
      setFloatPeek(true);
    });
  } catch (e) {
    await exitFloat();
    showToast(String((e as Error)?.message ?? e), 4000);
  }
}

/** Desktop only, once at start-up (App.tsx). */
export function startFloat(c: Controller) {
  if (!isDesktop) return;
  window.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.repeat || e.key.toLowerCase() !== "m") return;
    e.preventDefault();
    void toggleFloat();
  });
  void desktopListen<boolean>(FLOAT_EVENT, (on) => {
    setFloating(on === true);
    if (on !== true) setFloatPeek(false);
  });
  void desktopListen<string>(FLOAT_OPEN_EVENT, (what) => void openItem(c, what));
  // A reload while floating (development) finds the mode still on.
  void desktopInvoke<{ on: boolean }>("float_state").then((s) => setFloating(s?.on === true), () => {});

  createRoot(() => {
    const state = (): FloatToolbarState => ({
      items: pillItems(floatItems()),
      partner: partnerMenuLabel(),
      badge: openPartner() ? partnerBadge().count : 0,
      tone: partnerBadge().tone,
      status: partnerStatus()?.text ?? null,
    });
    const send = () => void desktopEmitTo(TOOLBAR_WINDOW, FLOAT_STATE_EVENT, state()).catch(() => {});
    void desktopListen(FLOAT_HELLO_EVENT, send);
    createEffect(() => {
      const s = state();
      if (floating()) void desktopEmitTo(TOOLBAR_WINDOW, FLOAT_STATE_EVENT, s).catch(() => {});
    });
    // The board's notices (the class panel's "Rahim raised a hand", a saved
    // snapshot) show over the screen while the board is hidden.
    createEffect(on(toast, (t) => {
      if (t && floating() && !floatPeek()) void desktopEmitTo(INK_WINDOW, FLOAT_TOAST_EVENT, t).catch(() => {});
    }, { defer: true }));
    // The panel shown for a peek was hidden or closed: hide the board again.
    createEffect(() => {
      if (floatPeek() && (!openPartner() || panelHidden())) {
        setFloatPeek(false);
        void desktopInvoke("float_peek_end").catch(() => {});
      }
    });
  });
}
