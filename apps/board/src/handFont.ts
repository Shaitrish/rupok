// The handwritten face of a text item with the `hand` key: Atma Light (SIL OFL),
// Bangla and Latin. The board writes English and maths as pen strokes; it has
// no stroke letters for Bangla, so what the AI writes in Bangla is text in
// this face, beside them. The DOM half is `.item.text.hand` in styles.css.

/** The canvas font of a text item: `family` is the board's own face. */
export const textFont = (t: { size: number; hand?: boolean }, family: string) =>
  t.hand ? `300 ${t.size}px Atma, ${family}` : `500 ${t.size}px ${family}`;
