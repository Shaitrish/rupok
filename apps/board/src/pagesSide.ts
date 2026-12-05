// The pages panel's screen edge and its edge tab (components/PagesTab.tsx),
// as on classroom whiteboard software: the thumbnails sit on the left or the
// right edge (the teacher's choice, Settings → Appearance → Pages, the
// agent's `set_setting appearance.pagesSide` or `show_pages_panel`); hidden,
// a small arrow tab stays on that edge and brings them back.
//
// Pure, for the unit tests (test/pagesSide.test.ts); the signals live in
// pagesPanel.ts.

export type PagesSide = "left" | "right";
export const PAGES_SIDES: readonly PagesSide[] = ["left", "right"];

/** Width of the docked pages column, CSS px (styles.css `.pages`). The board
 * keeps this much room beside it (controller.ts → updateInsets, dock.ts). */
export const PAGES_W = 192;
/** The edge tab rides on the column's inner edge (PagesTab.css, 28px; 32px
 * on touch screens): the slide and the dock keep clear of it too. */
export const PAGES_TAB_W = 32;
/** Room the docked column and its tab take from the screen edge, CSS px. */
export const pagesRoom = (inset: number, gap: number) => inset + PAGES_W + PAGES_TAB_W + gap;

export const sanitizePagesSide = (v: unknown): PagesSide => (v === "right" ? "right" : "left");

/**
 * How the pages panel shows:
 * - `docked`: the thumbnail column beside the slide (the Modern layout, in a
 *   mode whose chrome has the pages panel, not on a phone); the board keeps
 *   room for it;
 * - `edge`: the slide panel over the board from the screen edge (Classic,
 *   Teach, and any mode without the docked column).
 */
export type PagesForm = "docked" | "edge";

export function pagesForm(o: { classic: boolean; chromePages: boolean; phone: boolean }): PagesForm {
  return !o.classic && o.chromePages && !o.phone ? "docked" : "edge";
}

/** What the tab (or `show_pages_panel`) does: `want` open or closed, or
 * toggle when left out. "none" when it already is. */
export function tabAction(open: boolean, want?: boolean): "show" | "hide" | "none" {
  const to = want ?? !open;
  if (to === open) return "none";
  return to ? "show" : "hide";
}

/** The arrow on the tab points where the panel will go: in from the edge to
 * show it, back to the edge to hide it. */
export function tabArrow(side: PagesSide, open: boolean): "prev" | "next" {
  return (side === "left") === open ? "prev" : "next";
}
