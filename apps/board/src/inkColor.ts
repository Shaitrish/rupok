// The default ("auto") ink colour for a page: white on a dark page, graphite
// on a light one. Decided by the page colour's luminance, not the app theme.
// Colours are 0xRRGGBBAA. Pure, so it runs without the board
// (test/ink-color.test.ts).

export const INK_ON_LIGHT = 0x1c2024ff; // graphite
export const INK_ON_DARK = 0xffffffff;

export function isDarkColor(rgba: number): boolean {
  const r = (rgba >>> 24) & 255, g = (rgba >>> 16) & 255, b = (rgba >>> 8) & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

/** The ink a teacher can read on this page colour. */
export const inkFor = (page: number) => (isDarkColor(page) ? INK_ON_DARK : INK_ON_LIGHT);

/** The pen colour after the page colour changes from `from` to `to`. Only the
 * auto ink follows the page: a colour picked by hand stays as it is. */
export const inkAfterPageChange = (ink: number, from: number, to: number) => (ink === inkFor(from) ? inkFor(to) : ink);
