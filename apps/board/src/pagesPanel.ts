// Showing and hiding the pages panel on its screen edge: the edge tab
// (components/PagesTab.tsx), the arrow on the panel, and the agent's
// `show_pages_panel` (agentControl.ts). The rules are in pagesSide.ts.
//
// Two forms (pagesSide.ts → pagesForm): the docked column beside the slide
// (Modern, `prefs.showPages`) and the slide panel over the board from the
// edge (Classic, Teach: the pages drawer with a side, classic/edge.ts).

import { createSignal } from "solid-js";
import { modeConfig, prefs, setPrefs } from "./state";
import { isPhone, pagesDrawer, setPagesDrawer } from "./viewport";
import { isClassic } from "./layout";
import { openPagesPanel, pagesSide as openedSide } from "./components/classic/edge";
import { type PagesForm, type PagesSide, pagesForm, tabAction } from "./pagesSide";

/** The form the panel takes in the mode on screen. */
export const pagesFormNow = (): PagesForm =>
  pagesForm({ classic: isClassic(), chromePages: modeConfig().chrome.pages, phone: isPhone() });

/** The slide panel is open over the board from an edge (not the grid drawer). */
export const edgePanelOpen = () => pagesDrawer() && (isClassic() || openedSide() !== null);
/** The big grid drawer ("Show pages", G) is open. */
export const gridDrawerOpen = () => pagesDrawer() && !edgePanelOpen();

/** The edge the panel is on: where a swipe opened it, else the teacher's side. */
export const panelSide = (): PagesSide => (edgePanelOpen() ? openedSide() : null) ?? prefs().pagesSide;

/** Is the panel showing on its edge? */
export const pagesPanelOpen = () => (pagesFormNow() === "docked" ? prefs().showPages && !pagesDrawer() : edgePanelOpen());

/** The panel slides out (to the edge) before it goes. */
const [leaving, setLeaving] = createSignal(false);
export const pagesLeaving = leaving;
/** How long the panel takes to slide, ms (PagesTab.css). */
export const SLIDE_MS = 220;
let timer = 0;

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Show (`want` true), hide (false) or toggle (left out) the pages panel; a
 * `side` also moves it there and is remembered (the setting
 * `appearance.pagesSide`). Returns whether it is open afterwards.
 */
export function setPagesPanel(want?: boolean, side?: PagesSide): boolean {
  if (side && side !== prefs().pagesSide) setPrefs({ pagesSide: side });
  const form = pagesFormNow();
  if (leaving()) {
    // A tap while it slides away: finish hiding first, then decide.
    clearTimeout(timer);
    finishHide(form);
  }
  const open = pagesPanelOpen();
  // An open slide panel asked for the other side reopens there.
  if (side && open && form === "edge" && panelSide() !== side && want !== false) {
    openPagesPanel(side);
    return true;
  }
  const act = tabAction(open, want);
  if (act === "show") {
    if (form === "docked") {
      if (pagesDrawer()) setPagesDrawer(false);
      setPrefs({ showPages: true });
    } else openPagesPanel(side ?? prefs().pagesSide);
  } else if (act === "hide") {
    if (reducedMotion()) finishHide(form);
    else {
      setLeaving(true);
      timer = window.setTimeout(() => finishHide(form), SLIDE_MS);
    }
  }
  return act === "none" ? open : act === "show";
}

function finishHide(form: PagesForm) {
  setLeaving(false);
  if (form === "docked") setPrefs({ showPages: false });
  else setPagesDrawer(false);
}
