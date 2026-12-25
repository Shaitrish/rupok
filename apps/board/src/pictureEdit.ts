// The sums behind a picture's edits: which part shows and where it lies on the
// page, the recipe after a change, and the pixels. No DOM here, so node can
// test it (test/picture-edit.test.ts); pictures.ts draws and writes.
//
// A picture item shows `asset`, the finished picture. `edit` is the recipe it
// was made with, `edit.src` the picture as it was put in, so nothing is lost
// and every edit can be changed later (spec/rupok-format.md "Edited pictures").

/** The part of a picture that shows, `[x, y, w, h]` as fractions of it. */
export type Crop = [number, number, number, number];
export interface PictureEdit {
  src: string;
  crop?: Crop;
  flip?: "h" | "v" | "hv";
  invert?: boolean;
  /** White is see-through; how far from white still counts, 0 to 1. */
  white?: number;
  brightness?: number;
  contrast?: number;
  opacity?: number;
  /** Corner radius as a fraction of the shorter side, 0 to 0.5. */
  radius?: number;
}
export interface Box { x: number; y: number; w: number; h: number; rot?: number }

/** What an `edit_image` operation asks for (rupok-live `EditImageArgs`). */
export interface EditArgs {
  invert?: boolean;
  remove_white?: boolean;
  white_tolerance?: number;
  flip?: string;
  brightness?: number;
  contrast?: number;
  opacity?: number;
  corners?: number;
  reset?: boolean;
}

export const FULL: Crop = [0, 0, 1, 1];
export const WHITE_TOLERANCE = 0.15;
/** Smallest part a crop keeps, as a fraction of the picture. */
const MIN_CROP = 0.005;

/** A crop as it lies in the flipped picture, and back. */
export function mirrored([x, y, w, h]: Crop, flip?: string): Crop {
  return [flip?.includes("h") ? 1 - x - w : x, flip?.includes("v") ? 1 - y - h : y, w, h];
}

/** `(x, y)` turned by `rot` radians. */
export function turn(x: number, y: number, rot = 0): [number, number] {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [x * c - y * s, x * s + y * c];
}

/** The item's box when it shows `to` instead of `from`, so that the picture
 * itself stays where it is on the page. */
export function cropBox(g: Box, from: Crop, to: Crop, flip?: string): Box {
  const a = mirrored(from, flip), b = mirrored(to, flip);
  const fw = g.w / a[2], fh = g.h / a[3];
  const [dx, dy] = turn((b[0] + b[2] / 2 - a[0] - a[2] / 2) * fw, (b[1] + b[3] / 2 - a[1] - a[3] / 2) * fh, g.rot);
  const w = b[2] * fw, h = b[3] * fh;
  return { x: g.x + g.w / 2 + dx - w / 2, y: g.y + g.h / 2 + dy - h / 2, w, h, rot: g.rot ?? 0 };
}

/** The part of the picture under a rectangle of the page, within what shows
 * now; null when the rectangle misses it. */
export function cropUnder(g: Box, cur: Crop, flip: string | undefined, r: Box): Crop | null {
  const cx = g.x + g.w / 2, cy = g.y + g.h / 2;
  const a = mirrored(cur, flip);
  const pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([x, y]) => {
    const [u, v] = turn(x - cx, y - cy, -(g.rot ?? 0));
    return [a[0] + (u / g.w + 0.5) * a[2], a[1] + (v / g.h + 0.5) * a[3]];
  });
  const within = (v: number, k: 0 | 1) => Math.min(a[k] + a[k + 2], Math.max(a[k], v));
  const xs = pts.map((p) => within(p[0], 0)), ys = pts.map((p) => within(p[1], 1));
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  return w < MIN_CROP || h < MIN_CROP ? null : mirrored([x, y, w, h], flip);
}

/** The largest middle part of a `w` × `h` picture that fills a box. */
export function fillCrop(w: number, h: number, boxW: number, boxH: number): Crop {
  const k = (w / h) / (boxW / boxH);
  return k > 1 ? [(1 - 1 / k) / 2, 0, 1 / k, 1] : [0, (1 - k) / 2, 1, k];
}

/** The recipe without what changes nothing. */
export function tidy(e: PictureEdit): PictureEdit {
  const out: PictureEdit = { src: e.src };
  if (e.crop && e.crop.some((v, i) => Math.abs(v - FULL[i]) > 1e-4)) out.crop = e.crop;
  if (e.flip) out.flip = e.flip;
  if (e.invert) out.invert = true;
  if (e.white !== undefined) out.white = e.white;
  if (e.brightness !== undefined && e.brightness !== 1) out.brightness = e.brightness;
  if (e.contrast !== undefined && e.contrast !== 1) out.contrast = e.contrast;
  if (e.opacity !== undefined && e.opacity !== 1) out.opacity = e.opacity;
  if (e.radius) out.radius = e.radius;
  return out;
}

export const isPlain = (e: PictureEdit) => Object.keys(tidy(e)).length === 1;

function within(name: string, v: unknown, lo: number, hi: number): number | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "number" || !(v >= lo && v <= hi)) throw new Error(`${name} must be a number from ${lo} to ${hi}`);
  return v;
}

/** The recipe after `a`. What it does not name stays. */
export function changed(e: PictureEdit, a: EditArgs): PictureEdit {
  const out: PictureEdit = a.reset ? { src: e.src } : { ...e };
  if (typeof a.invert === "boolean") out.invert = a.invert;
  const tol = within("white_tolerance", a.white_tolerance, 0, 1);
  if (a.remove_white === false) delete out.white;
  else if (a.remove_white || (tol !== undefined && out.white !== undefined)) out.white = tol ?? out.white ?? WHITE_TOLERANCE;
  if (a.flip !== undefined && a.flip !== null) {
    if (!["none", "h", "v", "hv"].includes(a.flip)) throw new Error("flip must be none, h (left to right), v (upside down) or hv");
    out.flip = a.flip === "none" ? undefined : (a.flip as PictureEdit["flip"]);
  }
  out.brightness = within("brightness", a.brightness, 0, 3) ?? out.brightness;
  out.contrast = within("contrast", a.contrast, 0, 3) ?? out.contrast;
  out.opacity = within("opacity", a.opacity, 0, 1) ?? out.opacity;
  out.radius = within("corners", a.corners, 0, 0.5) ?? out.radius;
  return tidy(out);
}

export const touchesPixels = (e: PictureEdit) =>
  !!e.invert || e.white !== undefined || (e.brightness ?? 1) !== 1 || (e.contrast ?? 1) !== 1;

/** How much further from white than the tolerance a pixel is solid again. */
const SOFT = 0.12;

/** White out, light and dark swapped, brightness, contrast: RGBA in place. */
export function applyPixels(d: Uint8ClampedArray, e: PictureEdit) {
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = (Math.min(255, i * (e.brightness ?? 1)) - 127.5) * (e.contrast ?? 1) + 127.5;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2];
    if (e.white !== undefined) {
      const off = (255 - Math.min(r, g, b)) / 255;
      if (off <= e.white) {
        d[i + 3] = 0;
        continue;
      }
      // An edge pixel is part white: take the white back out of its colour.
      const a = (off - e.white) / SOFT;
      if (a < 1) {
        r = 255 - Math.min(255, (255 - r) / a);
        g = 255 - Math.min(255, (255 - g) / a);
        b = 255 - Math.min(255, (255 - b) / a);
        d[i + 3] *= a;
      }
    }
    if (e.invert) {
      // Lightness turned over, hue and strength kept: red stays red.
      const s = 255 - Math.max(r, g, b) - Math.min(r, g, b);
      r += s;
      g += s;
      b += s;
    }
    d[i] = lut[Math.round(r)];
    d[i + 1] = lut[Math.round(g)];
    d[i + 2] = lut[Math.round(b)];
  }
}
