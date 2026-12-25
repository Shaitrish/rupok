// How a text item looks: its face, weight, alignment and spacing (the
// optional style keys of spec/rupok-format.md "text"). The board sets them as
// CSS (`textCss`), every canvas draws with the same values (`drawTextItem`).
//
// The handwritten face (the `hand` key) is Atma (SIL OFL), Bangla and Latin.
// The board writes English and maths as pen strokes; it has no stroke letters
// for Bangla, so what the AI writes in Bangla is text in this face.

import { wrapLines } from "./voice/wrap.ts";

export type TextFace = "serif" | "geometric" | "mono";
export type TextAlign = "left" | "center" | "right";
export interface TextStyle {
  font?: TextFace;
  /** 100 to 900; the board's own is 500 (300 for the handwritten face). */
  weight?: number;
  /** Set (even to "left"): the text wraps at the item's width. Absent: it
   * starts at the left and may run on to the page's edge. */
  align?: TextAlign;
  /** Line height as a multiple of the size (1.25). */
  line?: number;
  /** Extra space between letters as a fraction of the size (0). */
  spacing?: number;
}
export interface TextLook { size: number; hand?: boolean; style?: TextStyle }

export const LINE = 1.25;
/** Every face falls back to Hind Siliguri, so Bangla is always shaped with
 * the same letters whatever the Latin face is. */
// ponytail: serif and mono are the machine's own faces (nothing to download);
// bundle one of each if lessons must look the same letter for letter.
export const FACES: Record<TextFace, string> = {
  serif: 'Georgia, "Noto Serif", "Times New Roman", "Hind Siliguri", serif',
  geometric: '"Jost Variable", "Hind Siliguri", sans-serif',
  mono: 'ui-monospace, "Cascadia Mono", Menlo, Consolas, "Noto Sans Mono", "Hind Siliguri", monospace',
};

/** Its font family; `family` is the board's own face. */
export const textFamily = (t: TextLook, family: string) =>
  t.hand ? `Atma, ${family}` : (t.style?.font && FACES[t.style.font]) || family;

/** The canvas font of a text item: `family` is the board's own face. */
export const textFont = (t: TextLook, family: string) =>
  `${t.style?.weight ?? (t.hand ? 300 : 500)} ${t.size}px ${textFamily(t, family)}`;

export const lineHeight = (t: TextLook) => t.size * (t.style?.line ?? LINE);

/** The same as CSS, for the text element on the board. */
export function textCss(t: TextLook): Record<string, string | undefined> {
  const s = t.style;
  return {
    "font-family": s?.font && !t.hand ? FACES[s.font] : undefined,
    "font-weight": s?.weight ? String(s.weight) : undefined,
    "text-align": s?.align,
    "line-height": s?.line ? String(s.line) : undefined,
    "letter-spacing": s?.spacing ? `${s.spacing}em` : undefined,
  };
}

/** Turn a canvas about the middle of a box while `draw` runs. */
export function turned(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, [x, y, w, h]: readonly number[], rot: number | undefined, draw: () => void) {
  if (!rot) return draw();
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(rot);
  ctx.translate(-x - w / 2, -y - h / 2);
  draw();
  ctx.restore();
}

/** Draw a text item as the board shows it. `right` is the page's right edge,
 * where text without a set width wraps. */
export function drawTextItem(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  t: TextLook & { text: string; rect: readonly number[]; rot?: number },
  family: string,
  right = Infinity,
) {
  const [x, y, w] = t.rect;
  ctx.font = textFont(t, family);
  ctx.textBaseline = "top";
  // Not every browser spaces canvas letters; there they sit closer.
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${(t.style?.spacing ?? 0) * t.size}px`;
  const align = t.style?.align;
  const width = align ? w : Math.max(w, right - x);
  const lh = lineHeight(t);
  const top = (lh - t.size * LINE) / 2;
  const at = align === "center" ? x + w / 2 : align === "right" ? x + w : x;
  ctx.textAlign = align ?? "left";
  const measure = (s: string) => ctx.measureText(s).width;
  const lines = t.text.split("\n").flatMap((l) => (measure(l) <= width ? [l] : wrapLines(l, width, measure)));
  turned(ctx, t.rect, t.rot, () => lines.forEach((line, i) => ctx.fillText(line, at, y + top + i * lh)));
  ctx.textAlign = "left";
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
}
