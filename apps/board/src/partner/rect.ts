// Where the partner panel covers the board, in CSS px of the window, or null.
// A plain variable, no imports: the native wet-ink layer (nativeInk.ts) reads
// it on pen-down to keep a stroke's wet ink off the panel, which on desktop is
// a separate webview the layer would otherwise draw over.

export interface PanelRect { left: number; top: number; right: number; bottom: number }

export let panelRect: PanelRect | null = null;

export function setPanelRect(r: PanelRect | null) {
  panelRect = r;
}

/** `clip` (left, top, right, bottom) with the panel's side cut away. */
export function clipOutPanel(clip: number[], r: PanelRect | null = panelRect): number[] {
  if (!r) return clip;
  const [l, t, rt, b] = clip;
  // The panel is docked at a side and spans the board's height: cut that side.
  if (r.bottom <= t || r.top >= b || r.right <= l || r.left >= rt) return clip;
  const mid = (l + rt) / 2;
  return r.left >= mid ? [l, t, Math.min(rt, r.left), b] : [Math.max(l, r.right), t, rt, b];
}
