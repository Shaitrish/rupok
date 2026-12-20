// The pen size slider's scale: equal travel is an equal *ratio* of size, so
// the thin sizes teachers write with get as much room as the thick ones.

/** Slider position (0–1) → size, in steps of 0.5 below 10 and 1 above. */
export function sizeAt(t: number, min: number, max: number): number {
  const w = min * (max / min) ** Math.max(0, Math.min(1, t));
  const r = w < 10 ? Math.round(w * 2) / 2 : Math.round(w);
  return Math.max(min, Math.min(max, r));
}

/** Size → slider position (0–1). */
export function sizePos(w: number, min: number, max: number): number {
  return Math.log(Math.max(min, Math.min(max, w)) / min) / Math.log(max / min);
}

/** One arrow-key press up (1) or down (-1). */
export function sizeStep(w: number, dir: 1 | -1, min: number, max: number): number {
  return Math.max(min, Math.min(max, w + dir * (w + dir * 0.25 < 10 ? 0.5 : 1)));
}
