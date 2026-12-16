// The page each lesson was last on, so a restart, a reload or reopening the
// lesson comes back to it instead of page 1. Per device (localStorage), keyed
// by the lesson's Library path, or "autosave" for the board's own copy.

import { APP_SLUG } from "./brand";

let key = "autosave";
let last = -1;

/** The lesson now open (call before loading it). */
export function pageKey(k: string) {
  key = k;
  last = -1;
}

/** The page on screen (0-based); cheap to call on every sync. */
export function rememberPage(i: number) {
  if (i === last) return;
  last = i;
  try { localStorage.setItem(`${APP_SLUG}.page.${key}`, String(i)); } catch { /* storage unavailable */ }
}

/** The page to reopen this lesson on, inside its `pages`. */
export function recallPage(pages: number, k = key): number {
  try {
    const i = Number(localStorage.getItem(`${APP_SLUG}.page.${k}`));
    return Number.isInteger(i) && i > 0 ? Math.min(i, Math.max(0, pages - 1)) : 0;
  } catch {
    return 0;
  }
}
