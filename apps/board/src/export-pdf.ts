// Export as PDF. Loaded (with pdf-lib) the first time someone exports, so
// the board's first load does not grow.
//
// Every board page becomes one PDF form XObject drawn in world units, in the
// board's layer order: page colour and pattern, then images, text and Smart
// Objects in stacking order (the DOM layer), then ink and shapes in stacking
// order (the ink canvas sits above the DOM layer). "Slides" puts one form on
// a page at the frame's aspect ratio; "Handout" scales 2 or 3 forms onto A4
// portrait pages next to ruled note lines.
//
// How each element is exported:
// - Ink and shapes: filled vector outlines from `Board.page_export_json`
//   (the renderer's capsule chains, filled with the non-zero rule), each
//   stroke painted once at its opacity, so the highlighter stays translucent.
// - Images: JPEG bytes are embedded as they are (no re-encoding), PNG goes
//   through pdf-lib, other formats are drawn to a canvas first. Imported PDF
//   slides are stored as JPEG images (pdf.ts keeps no copy of the PDF), so
//   they embed losslessly at the resolution they were imported at.
// - Text: laid out by the browser with the board's own CSS and drawn to a
//   canvas at 3×, so Bangla (and any script) is shaped correctly; embedded
//   as a soft mask painted in the text colour.
// - Smart Objects: a `snapshot` (spec/smart-object.md) from a hidden copy of
//   the object with its saved state, else a placeholder card. A slide with
//   build steps is one page with everything shown, or one page per step in
//   the order Next shows them, with the rest of the page on each of them.
//
// Exporting only reads the document: it never changes the lesson or its
// undo history.

import { type TextStyle, lineHeight, textCss } from "./handFont";
import { renderTex } from "./katex";
import { PDFDocument, PDFHexString, type PDFRef, StandardFonts, rgb } from "pdf-lib";
import type { Controller } from "./controller";
import { snapshotObject, snapshotSteps } from "./objectSnapshot";
import { type ExportMedia, mediaCaption } from "./media/pdf";
import { BOARD_COLORS } from "./state";
import { APP_NAME, FILE_EXT, SITE_URL } from "./brand";
import {
  type Branding, type PageBackground, DIM_ALPHA, bgPlacements, brandInkRgba, brandLine, brandTextBox, frameOf, hasBranding, imageSize, logoRect,
} from "./design";
import { stampCanvas } from "./stamps";
import { type InkSteps, inkShows } from "./inkSteps";
import { stepStates } from "./stepDots";

export type Layout = "slides" | "handout3" | "handout2";
/** Slides with build steps: once with everything shown, or a page per step. */
export type Steps = "finished" | "each";

export interface ExportOptions {
  /** Board page indexes (0-based), in output order. */
  pages: number[];
  layout: Layout;
  steps: Steps;
  /** Dark pages become white paper and light ink turns dark. */
  printFriendly: boolean;
  /** Pen and highlighter strokes (shapes are always kept). */
  includeInk: boolean;
  title: string;
}

export interface ExportProgress {
  done: number;
  total: number;
  label: string;
}

export class ExportCancelled extends Error {
  constructor() {
    super("Export cancelled");
  }
}

// ------------------------------------------------------------------- data

type Rect = [number, number, number, number];
/** A pen style's vector layers (`fills`, painted instead of `outline`). */
interface Fill { outline: number[][]; color: number; opacity: number }
interface StrokeItem { kind: "stroke"; color: number; opacity: number; tool: string; shape: string | null; outline: number[][]; brush?: string; fills?: Fill[]; steps?: InkSteps }
interface TextItem { kind: "text"; rect: Rect; text: string; size: number; color: number; latex?: boolean; hand?: boolean; stamp?: string; style?: TextStyle; rot?: number }
interface ImageItem { kind: "image"; rect: Rect; rot?: number; asset: string; media?: ExportMedia }
interface ObjectItem { kind: "object"; id: string; rect: Rect; title: string; bundle: string; step: number; steps: number; state: string | null }
/** A shape's fill (export.rs `Fill`), drawn under the ink like on the board. */
interface FillItem { kind: "fill"; color: number; poly: number[]; steps?: InkSteps }
type Item = StrokeItem | TextItem | ImageItem | ObjectItem | FillItem;
interface PageData {
  title: string;
  frame: { w: number; h: number } | null;
  bg: number;
  pattern: "plain" | "grid" | "dots" | "lines";
  /** Page design (design.ts): drawn like the board. */
  background?: PageBackground;
  branding?: Branding;
  bounds: Rect | null;
  items: Item[];
}

/** World units per PDF point on slide pages: a 1920 × 1080 slide is 960 × 540 pt. */
const SLIDE_PT_PER_UNIT = 0.5;
/** PDF viewers refuse pages larger than this (points). */
const MAX_PAGE_PT = 14400;
const A4: [number, number] = [595.28, 841.89];
/** Text is rasterised at this many pixels per world unit (≈ 430 dpi on a slide page). */
const TEXT_SCALE = 3;
const OBJECT_RADIUS = 8;

const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));

// ----------------------------------------------------------------- colour

const red = (c: number) => (c >>> 24) & 255;
const green = (c: number) => (c >>> 16) & 255;
const blue = (c: number) => (c >>> 8) & 255;
const alphaOf = (c: number) => (c & 255) / 255;
const hex6 = (c: number) => (c >>> 8).toString(16).padStart(6, "0");
const css = (c: number) => `#${hex6(c)}`;

function luminance(c: number): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(red(c)) + 0.7152 * lin(green(c)) + 0.0722 * lin(blue(c));
}

/** Same threshold as Smart Object theming (objects.ts). */
const isDark = (c: number) => luminance(c) < 0.25;

/** Light ink on paper: keep the hue, make it dark enough to read on white. */
function darkInk(c: number): number {
  if (luminance(c) <= 0.45) return c;
  const [r, g, b] = [red(c) / 255, green(c) / 255, blue(c) / 255];
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  const l2 = Math.max(0.12, Math.min(1 - l, 0.32));
  const c2 = (1 - Math.abs(2 * l2 - 1)) * s;
  const x = c2 * (1 - Math.abs((h % 2) - 1));
  const m = l2 - c2 / 2;
  const [r1, g1, b1] = h < 1 ? [c2, x, 0] : h < 2 ? [x, c2, 0] : h < 3 ? [0, c2, x] : h < 4 ? [0, x, c2] : h < 5 ? [x, 0, c2] : [c2, 0, x];
  const to = (v: number) => Math.round((v + m) * 255) & 255;
  return ((to(r1) << 24) | (to(g1) << 16) | (to(b1) << 8) | (c & 255)) >>> 0;
}

/** `r g b` operands in 0..1. */
const rgbOps = (c: number) => `${(red(c) / 255).toFixed(3)} ${(green(c) / 255).toFixed(3)} ${(blue(c) / 255).toFixed(3)}`;

/** A number for a content stream (no exponents, at most `d` decimals). */
function num(v: number, d = 2): string {
  if (!Number.isFinite(v)) return "0";
  const s = v.toFixed(d);
  return s.includes(".") ? s.replace(/\.?0+$/, "") || "0" : s;
}

function parseRgba(s: string): [number, number, number, number] {
  const m = s.match(/rgba?\(([^)]+)\)/);
  const p = m ? m[1].split(",").map((x) => Number(x.trim())) : [30, 60, 120, 0.1];
  return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 1];
}

// ------------------------------------------------------------ PNG predictor

/** PNG Paeth prediction per row (PDF `Predictor 15`), for flate image streams. */
function paeth(src: Uint8Array, w: number, h: number, colors: number): Uint8Array {
  const row = w * colors;
  const out = new Uint8Array((row + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (row + 1);
    const s = y * row;
    out[o] = 4;
    for (let i = 0; i < row; i++) {
      const a = i >= colors ? src[s + i - colors] : 0;
      const b = y > 0 ? src[s - row + i] : 0;
      const c = y > 0 && i >= colors ? src[s - row + i - colors] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      out[o + 1 + i] = (src[s + i] - pred) & 255;
    }
  }
  return out;
}

// ------------------------------------------------------------ compression

const encoder = new TextEncoder();

/** zlib-deflate with the browser's native CompressionStream (fast, off the
 * main thread), or null where it is missing (pdf-lib's pako then). */
async function nativeDeflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === "undefined") return null;
  try {
    const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

// --------------------------------------------------------------- exporter

interface Resources {
  gs: Map<string, PDFRef>;
  xo: Map<string, PDFRef>;
}

/** Part of a page's content with what it uses. */
interface Layer {
  ops: string[];
  res: Resources;
}
const layer = (): Layer => ({ ops: [], res: { gs: new Map(), xo: new Map() } });

interface PageForm {
  ref: PDFRef;
  /** Size in world units. */
  w: number;
  h: number;
}

class Exporter {
  private assets = new Map<string, Promise<{ ref: PDFRef } | null>>();
  private alphaStates = new Map<number, PDFRef>();
  /** Each object's pictures in the PDF: its finished look, or one per step. */
  private pictures = new Map<string, Promise<PDFRef>[]>();
  private seq = 0;

  constructor(
    readonly pdf: PDFDocument,
    readonly c: Controller,
    readonly o: ExportOptions,
    readonly signal?: AbortSignal,
  ) {}

  check() {
    if (this.signal?.aborted) throw new ExportCancelled();
  }

  page(index: number, strokes: boolean): PageData | null {
    try {
      return JSON.parse(this.c.board.page_export_json(index, strokes)) as PageData | null;
    } catch {
      return null;
    }
  }

  /** True when this page prints as white paper. */
  paper(p: PageData) {
    return this.o.printFriendly && isDark(p.bg);
  }

  private alpha(a: number, res: Resources): string {
    const key = Math.round(a * 100);
    let ref = this.alphaStates.get(key);
    if (!ref) {
      ref = this.pdf.context.register(this.pdf.context.obj({ Type: "ExtGState", ca: key / 100, CA: key / 100 }));
      this.alphaStates.set(key, ref);
    }
    const name = `G${key}`;
    res.gs.set(name, ref);
    return `/${name} gs`;
  }

  /** A FlateDecode stream object (content streams are ASCII). */
  private async flate(data: string | Uint8Array, dict: Record<string, unknown> = {}): Promise<PDFRef> {
    const ctx = this.pdf.context;
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    const z = await nativeDeflate(bytes);
    return ctx.register(z ? ctx.stream(z, { ...dict, Filter: "FlateDecode" } as any) : ctx.flateStream(bytes, dict as any));
  }

  private xobject(ref: PDFRef, res: Resources): string {
    const name = `X${ref.objectNumber}`;
    res.xo.set(name, ref);
    return name;
  }

  // ------------------------------------------------------------ images

  /** Image XObject from canvas pixels: RGB, plus a soft mask when not opaque. */
  private async embedPixels(canvas: HTMLCanvasElement, opaque: boolean): Promise<PDFRef> {
    const { width: w, height: h } = canvas;
    const data = canvas.getContext("2d")!.getImageData(0, 0, w, h).data;
    const rgbBytes = new Uint8Array(w * h * 3);
    const alpha = opaque ? null : new Uint8Array(w * h);
    for (let i = 0, j = 0, k = 0; i < data.length; i += 4, j += 3, k++) {
      rgbBytes[j] = data[i];
      rgbBytes[j + 1] = data[i + 1];
      rgbBytes[j + 2] = data[i + 2];
      if (alpha) alpha[k] = data[i + 3];
    }
    const parms = (colors: number) => ({ Predictor: 15, Colors: colors, BitsPerComponent: 8, Columns: w });
    const dict: Record<string, unknown> = {
      Type: "XObject", Subtype: "Image", Width: w, Height: h, ColorSpace: "DeviceRGB", BitsPerComponent: 8, DecodeParms: parms(3),
    };
    if (alpha) {
      dict.SMask = await this.flate(paeth(alpha, w, h, 1), {
        Type: "XObject", Subtype: "Image", Width: w, Height: h, ColorSpace: "DeviceGray", BitsPerComponent: 8, DecodeParms: parms(1),
      });
    }
    return this.flate(paeth(rgbBytes, w, h, 3), dict);
  }

  /** A one-colour image: the canvas alpha as soft mask over a 1-bit image of `color`. */
  private async embedMask(canvas: HTMLCanvasElement, color: number): Promise<PDFRef> {
    const { width: w, height: h } = canvas;
    const data = canvas.getContext("2d")!.getImageData(0, 0, w, h).data;
    const alpha = new Uint8Array(w * h);
    for (let i = 3, k = 0; i < data.length; i += 4, k++) alpha[k] = data[i];
    const smask = await this.flate(paeth(alpha, w, h, 1), {
      Type: "XObject", Subtype: "Image", Width: w, Height: h, ColorSpace: "DeviceGray", BitsPerComponent: 8,
      DecodeParms: { Predictor: 15, Colors: 1, BitsPerComponent: 8, Columns: w },
    });
    const base = new Uint8Array(Math.ceil(w / 8) * h); // every pixel is palette entry 0
    return this.flate(base, {
      Type: "XObject", Subtype: "Image", Width: w, Height: h, BitsPerComponent: 1,
      ColorSpace: ["Indexed", "DeviceRGB", 0, PDFHexString.of(hex6(color))], SMask: smask,
    });
  }

  private asset(name: string): Promise<{ ref: PDFRef } | null> {
    let p = this.assets.get(name);
    if (!p) {
      p = this.loadAsset(name).catch((e) => {
        console.warn("export: image skipped", name, e);
        return null;
      });
      this.assets.set(name, p);
    }
    return p;
  }

  private async loadAsset(name: string): Promise<{ ref: PDFRef } | null> {
    const bytes = this.c.board.asset(name);
    if (!bytes) return null;
    const ext = name.split(".").pop()?.toLowerCase() ?? "";
    if (ext === "jpg" || ext === "jpeg") {
      try {
        const img = await this.pdf.embedJpg(bytes);
        await img.embed();
        return { ref: img.ref };
      } catch { /* odd JPEG: draw it instead */ }
    } else if (ext === "png") {
      try {
        const img = await this.pdf.embedPng(bytes);
        await img.embed();
        return { ref: img.ref };
      } catch { /* interlaced or odd PNG: draw it instead */ }
    }
    // GIF, WebP, SVG, …: draw to a canvas (SVG at a generous size).
    const url = this.c.assetUrl(name);
    if (!url) return null;
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    let w = img.naturalWidth || 1024, h = img.naturalHeight || 768;
    if (ext === "svg") {
      const k = 2400 / Math.max(w, h);
      w *= k;
      h *= k;
    }
    const k = Math.min(1, 4096 / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const g = canvas.getContext("2d")!;
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    const corners = g.getImageData(0, 0, canvas.width, canvas.height).data;
    let opaque = true;
    for (let i = 3; i < corners.length; i += 4 * 61) if (corners[i] < 255) { opaque = false; break; }
    if (opaque) {
      const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.92));
      if (blob) {
        const jpg = await this.pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()));
        await jpg.embed();
        return { ref: jpg.ref };
      }
    }
    return { ref: await this.embedPixels(canvas, false) };
  }

  /** `q … cm /X Do Q` placing an image over the world rect (y down). */
  private placeImage(ops: string[], name: string, x: number, y: number, w: number, h: number) {
    ops.push(`q ${num(w)} 0 0 ${num(-h)} ${num(x)} ${num(y + h)} cm /${name} Do Q`);
  }

  /** Turn what follows about the middle of `rect` (inside `q … Q`). */
  private turn(ops: string[], [x, y, w, h]: Rect, rot?: number) {
    if (!rot) return;
    const [c, s] = [Math.cos(rot), Math.sin(rot)];
    const [cx, cy] = [x + w / 2, y + h / 2];
    ops.push(`${num(c)} ${num(s)} ${num(-s)} ${num(c)} ${num(cx - c * cx + s * cy)} ${num(cy - s * cx - c * cy)} cm`);
  }

  // -------------------------------------------------------------- text

  private async drawText(ops: string[], res: Resources, t: TextItem, paper: boolean) {
    if (t.stamp) return this.drawStamp(ops, res, t);
    const color = paper ? darkInk(t.color) : t.color;
    const r = t.latex ? await rasterLatex(t) : await rasterText(t);
    if (!r) return;
    const ref = await this.embedMask(r.canvas, color);
    ops.push("q");
    if (alphaOf(color) < 0.995) ops.push(this.alpha(alphaOf(color), res));
    this.turn(ops, t.rect, t.rot);
    this.placeImage(ops, this.xobject(ref, res), ...r.rect);
    ops.push("Q");
  }

  /** A classroom stamp (stamps.ts), rasterised in its own colours and
   * turned about its centre. */
  private async drawStamp(ops: string[], res: Resources, t: TextItem) {
    const [x, y, w, h] = t.rect;
    const canvas = await stampCanvas(t.stamp!, t.text, t.color, w, h, TEXT_SCALE);
    if (!canvas) return;
    const ref = await this.embedPixels(canvas, false);
    ops.push("q");
    this.turn(ops, t.rect, t.rot);
    this.placeImage(ops, this.xobject(ref, res), x, y, w, h);
    ops.push("Q");
  }

  // ------------------------------------------------------ Smart Objects

  /**
   * Snapshot the objects of every exported page before any page is drawn.
   * One object at a time: their frames may share the board's main thread, so
   * a heavy one loading would starve another one's snapshot.
   * Returns how many slides the PDF gets.
   */
  async snapshotObjects(onDone: (done: number, pictures: number, slides: number) => void): Promise<number> {
    const each = this.o.steps === "each";
    const jobs: { key: string; o: ObjectItem; bg: number; paper: boolean; n: number }[] = [];
    let slides = 0;
    for (const [k, index] of this.o.pages.entries()) {
      if (k % 10 === 9) await yieldToUi();
      const p = this.page(index, false);
      if (!p) continue;
      slides++;
      const paper = this.paper(p);
      const bg = paper ? 0xffffffff : p.bg;
      for (const it of p.items) if (it.kind === "object") jobs.push({ key: `${index}:${it.id}`, o: it, bg, paper, n: each ? this.c.objects.stepsOf(it) + 1 : 1 });
    }
    const pictures = jobs.reduce((n, j) => n + j.n, 0);
    slides += pictures - jobs.length;
    let done = 0;
    if (jobs.length) onDone(0, pictures, slides);
    let packing: Promise<unknown> | undefined;
    for (const { key, o, bg, paper, n } of jobs) {
      const id = `export-${++this.seq}`;
      const pics: Promise<PDFRef>[] = [];
      this.pictures.set(key, pics);
      // A picture goes into the PDF while the next one is taken, two at once at most.
      const keep = (img: HTMLImageElement | null) => {
        const before = packing;
        pics.push((packing = this.embedObject(o, img, bg, paper)) as Promise<PDFRef>);
        onDone(done + Math.min(pics.length, n), pictures, slides);
        return before;
      };
      if (each) await snapshotSteps(this.c, o, css(bg), id, this.signal, keep);
      else await keep(await snapshotObject(this.c, o, css(bg), id, this.signal, { lastStep: true, patient: true }));
      this.check();
      if (!pics.length) keep(null);
      // What the object really had: it may count its steps only while it runs.
      slides += pics.length - n;
      onDone((done += n), pictures, slides);
    }
    await packing;
    return slides;
  }

  /** An object's picture (or a card in its place) on the page colour. */
  private embedObject(o: ObjectItem, img: HTMLImageElement | null, bg: number, paper: boolean): Promise<PDFRef> {
    if (!img) return this.embedPixels(placeholderCard(o, bg, paper), true);
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const g = canvas.getContext("2d")!;
    g.fillStyle = css(bg); // objects sit on the page colour on the board
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0);
    return this.embedPixels(canvas, true);
  }

  private async drawObject({ ops, res }: Layer, picture: Promise<PDFRef> | undefined, o: ObjectItem) {
    const [x, y, w, h] = o.rect;
    const ref = await picture;
    if (!ref || !(w > 0 && h > 0)) return;
    const r = Math.min(OBJECT_RADIUS, w / 2, h / 2);
    ops.push(`q ${roundRect(x, y, w, h, r)} W n`);
    this.placeImage(ops, this.xobject(ref, res), x, y, w, h);
    ops.push("Q");
  }

  // ------------------------------------------------------------- strokes

  /** A shape's soft fill: one polygon, its own alpha, even-odd. */
  private drawFill(ops: string[], res: Resources, it: FillItem) {
    const a = Math.round(Math.max(0, Math.min(1, alphaOf(it.color))) * 100) / 100;
    if (a <= 0 || it.poly.length < 6) return;
    const p = it.poly;
    const path = [`${p[0]} ${p[1]} m`];
    for (let i = 2; i < p.length; i += 2) path.push(`${p[i]} ${p[i + 1]} l`);
    ops.push("q", this.alpha(a, res), `${rgbOps(it.color)} rg`, path.join("\n"), "h f*", "Q");
  }

  private drawStrokes(ops: string[], res: Resources, items: Item[], paper: boolean) {
    let lastColor = -1;
    let lastAlpha = -1;
    for (const it of items) {
      if (it.kind !== "stroke" || !it.outline.length) continue;
      if (!this.o.includeInk && !it.shape) continue;
      // A pen style paints its own layers (glow, dashes, rainbow pieces); on
      // paper a neon line loses its white core.
      let layers: Fill[] = it.fills ?? [{ outline: it.outline, color: it.color, opacity: it.opacity }];
      if (paper && it.brush === "neon") layers = layers.filter((f) => f.color !== 0xffffffff);
      for (const f of layers) {
        const translucent = f.opacity < 0.6 || it.tool === "highlighter";
        const color = paper && !translucent ? darkInk(f.color) : f.color;
        const a = Math.round(Math.max(0, Math.min(1, alphaOf(color) * f.opacity)) * 100) / 100;
        if (a <= 0) continue;
        if (a !== lastAlpha) {
          ops.push(this.alpha(a, res));
          lastAlpha = a;
        }
        if (color >>> 8 !== lastColor) {
          ops.push(`${rgbOps(color)} rg`);
          lastColor = color >>> 8;
        }
        // One fill per stroke: its polygons wind the same way, so the non-zero
        // rule paints their union once (a highlighter is not darker where the
        // stroke crosses itself, as on the board).
        const parts: string[] = [];
        for (const poly of f.outline) {
          if (poly.length < 6) continue;
          parts.push(`${poly[0]} ${poly[1]} m`);
          for (let i = 2; i < poly.length; i += 2) parts.push(`${poly[i]} ${poly[i + 1]} l`);
          parts.push("h");
        }
        if (parts.length) ops.push(parts.join("\n"), "f");
      }
    }
  }

  // ------------------------------------------------------------- a page

  private form({ ops, res }: Layer, box: [number, number, number, number]): Promise<PDFRef> {
    const ctx = this.pdf.context;
    const resources = ctx.obj({ ExtGState: ctx.obj(Object.fromEntries(res.gs)), XObject: ctx.obj(Object.fromEntries(res.xo)) });
    return this.flate(ops.join("\n"), { Type: "XObject", Subtype: "Form", BBox: box, Resources: resources });
  }

  /** The page as one form, or one per build step in the order Next shows them. */
  async *pageForms(index: number): AsyncGenerator<PageForm> {
    const p = this.page(index, true);
    if (!p) return;
    const paper = this.paper(p);
    const bg = paper ? 0xffffffff : p.bg;
    // The slide frame, or the content of an infinite board.
    let area: Rect = [0, 0, 1920, 1080];
    if (p.frame && p.frame.w > 0 && p.frame.h > 0) area = [0, 0, p.frame.w, p.frame.h];
    else if (p.bounds && p.bounds.every(Number.isFinite)) {
      const [x0, y0, x1, y1] = p.bounds;
      const pad = Math.max(x1 - x0, y1 - y0) * 0.04 + 24;
      area = [x0 - pad, y0 - pad, Math.max(1, x1 - x0 + 2 * pad), Math.max(1, y1 - y0 + 2 * pad)];
    }
    const [ax, ay, aw, ah] = area;
    // The page from back to front: its objects, and all that is drawn between them.
    const parts: (Layer | ObjectItem | FillItem)[] = [];
    let { ops, res } = layer();
    ops.push(`${rgbOps(bg)} rg ${num(ax)} ${num(ay)} ${num(aw)} ${num(ah)} re f`);
    // A dark page printed as paper leaves out its background image (a chalkboard texture).
    if (p.background && !paper) await this.drawBackground(ops, res, p.background, frameOf(p), bg);
    this.drawPattern(ops, res, p.pattern, area, paper ? BOARD_COLORS[0].pattern : BOARD_COLORS.find((b) => b.rgba === p.bg)?.pattern);
    for (const it of p.items) {
      if (it.kind === "image") {
        const img = await this.asset(it.asset);
        if (img) {
          ops.push("q");
          this.turn(ops, it.rect, it.rot);
          this.placeImage(ops, this.xobject(img.ref, res), ...it.rect);
          ops.push("Q");
        }
        // A video or embed: its poster plus what it is, the link and a QR code.
        const cap = it.media && mediaCaption(it.media, it.rect);
        if (cap) this.placeImage(ops, this.xobject(await this.embedPixels(cap.canvas, false), res), ...cap.rect);
      } else if (it.kind === "text") {
        await this.drawText(ops, res, it, paper);
      } else if (it.kind === "object") {
        parts.push({ ops, res }, it);
        ({ ops, res } = layer());
      } else if (it.kind === "fill") {
        // It goes with its outline, which may be ink of some steps only.
        if (it.steps === "keep" || !p.items.some((o) => o.kind === "object")) this.drawFill(ops, res, it);
        else {
          parts.push({ ops, res }, it);
          ({ ops, res } = layer());
        }
      }
    }
    // Branding sits above the items and under the ink, as on the board.
    if (hasBranding(p.branding)) await this.drawBranding(ops, res, p.branding, frameOf(p), bg, index);
    parts.push({ ops, res });
    const pics = (o: ObjectItem) => this.pictures.get(`${index}:${o.id}`) ?? [];
    const objects = parts.filter((x): x is ObjectItem => "kind" in x && x.kind === "object");
    const states = stepStates(objects.map((o) => pics(o).length - 1));
    // Several steps: what stays the same goes into the PDF once.
    const once = async (x: Layer) => {
      if (states.length < 2 || !x.ops.length) return x;
      const use = layer();
      use.ops.push(`/${this.xobject(await this.form(x, [ax, ay, ax + aw, ay + ah]), use.res)} Do`);
      return use;
    };
    for (const [i, x] of parts.entries()) if (!("kind" in x)) parts[i] = await once(x);
    const inks = new Map<string, Layer>();
    for (const state of states) {
      this.check();
      await yieldToUi();
      const all = layer();
      // World coordinates (y down) inside the form (y up).
      all.ops.push(`1 0 0 -1 ${num(-ax)} ${num(ah + ay)} cm`);
      // The ink of this step (objectInk.ts); one picture is the finished slide.
      const stepOf = (id: string) => {
        const i = objects.findIndex((o) => o.id === id);
        return pics(objects[i]).length > 1 ? state[i] : Infinity;
      };
      const strokes = p.items.filter((it): it is StrokeItem => it.kind === "stroke" && inkShows(it.steps, objects, stepOf));
      const key = strokes.map((it) => p.items.indexOf(it)).join();
      let ink = inks.get(key);
      if (!ink) {
        ink = layer();
        this.drawStrokes(ink.ops, ink.res, strokes, paper);
        inks.set(key, (ink = await once(ink)));
      }
      for (const x of [...parts, ink]) {
        if ("kind" in x) {
          if (x.kind === "object") await this.drawObject(all, pics(x)[state[objects.indexOf(x)]], x);
          else if (inkShows(x.steps, objects, stepOf)) this.drawFill(all.ops, all.res, x);
          continue;
        }
        if (x.ops.length) all.ops.push(x.ops.join("\n"));
        for (const [name, ref] of x.res.gs) all.res.gs.set(name, ref);
        for (const [name, ref] of x.res.xo) all.res.xo.set(name, ref);
      }
      yield { ref: await this.form(all, [0, 0, aw, ah]), w: aw, h: ah };
    }
  }

  /** The background image (each asset embedded once per PDF), clipped to the page, and the dim wash. */
  private async drawBackground(ops: string[], res: Resources, b: PageBackground, f: { w: number; h: number }, bg: number) {
    const img = await this.asset(b.image);
    const url = this.c.assetUrl(b.image);
    if (!img || !url) return;
    const size = await imageSize(url);
    const name = this.xobject(img.ref, res);
    ops.push(`q 0 0 ${num(f.w)} ${num(f.h)} re W n`);
    if (b.opacity < 0.995) ops.push(this.alpha(Math.max(0, b.opacity), res));
    for (const [x, y, w, h] of bgPlacements(b.fit, f.w, f.h, size.w, size.h)) this.placeImage(ops, name, x, y, w, h);
    ops.push("Q");
    if (b.dim) ops.push(`q ${this.alpha(DIM_ALPHA, res)} ${rgbOps(bg)} rg 0 0 ${num(f.w)} ${num(f.h)} re f Q`);
  }

  /** The branding logo and text line (the text drawn as an image, so any script works). */
  private pageCount = 0;

  private async drawBranding(ops: string[], res: Resources, b: Branding, f: { w: number; h: number }, bg: number, index: number) {
    if (b.logo) {
      const img = await this.asset(b.logo);
      const url = this.c.assetUrl(b.logo);
      if (img && url) {
        const size = await imageSize(url);
        ops.push("q");
        if (b.logo_opacity < 0.995) ops.push(this.alpha(Math.max(0, b.logo_opacity), res));
        this.placeImage(ops, this.xobject(img.ref, res), ...logoRect(b, f.w, f.h, size.h ? size.w / size.h : 1));
        ops.push("Q");
      }
    }
    // `{page}` is the page's number in the lesson, as on the board.
    this.pageCount ||= (JSON.parse(this.c.board.pages_json()) as unknown[]).length;
    const line = brandLine(b, { page: index + 1, pages: this.pageCount });
    if (!line) return;
    const { rect, size } = brandTextBox(b, f.w, f.h);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(rect[2] * TEXT_SCALE));
    canvas.height = Math.max(1, Math.ceil(rect[3] * TEXT_SCALE));
    const g = canvas.getContext("2d")!;
    g.scale(TEXT_SCALE, TEXT_SCALE);
    g.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
    g.textBaseline = "middle";
    g.textAlign = b.text_align;
    const x = b.text_align === "left" ? 0 : b.text_align === "right" ? rect[2] : rect[2] / 2;
    g.fillText(line, x, rect[3] / 2, rect[2]);
    const [color, a] = brandInkRgba(bg);
    const ref = await this.embedMask(canvas, color);
    ops.push(`q ${this.alpha(a, res)}`);
    this.placeImage(ops, this.xobject(ref, res), ...rect);
    ops.push("Q");
  }

  private drawPattern(ops: string[], res: Resources, pattern: string, area: Rect, color: string | undefined) {
    if (pattern !== "grid" && pattern !== "lines" && pattern !== "dots") return;
    const [r, g, b, a] = parseRgba(color ?? "rgba(30, 60, 120, 0.10)");
    const [ax, ay, aw, ah] = area;
    const c = (((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | 255) >>> 0;
    const out: string[] = ["q", this.alpha(a, res)];
    const from = (v: number, step: number) => Math.floor(v / step) * step;
    // Mirrors the CSS backgrounds of .page-frame (styles.css).
    if (pattern === "grid") {
      out.push(`${rgbOps(c)} rg`);
      for (let y = from(ay, 48); y < ay + ah; y += 48) out.push(`${num(ax)} ${num(y)} ${num(aw)} 1.5 re`);
      for (let x = from(ax, 48); x < ax + aw; x += 48) out.push(`${num(x)} ${num(ay)} 1.5 ${num(ah)} re`);
      out.push("f");
    } else if (pattern === "lines") {
      out.push(`${rgbOps(c)} rg`);
      for (let y = from(ay, 48) + 46; y < ay + ah; y += 48) out.push(`${num(ax)} ${num(y)} ${num(aw)} 2 re`);
      out.push("f");
    } else {
      out.push(`${rgbOps(c)} RG 1 J 4.4 w`);
      for (let y = from(ay, 40); y <= ay + ah; y += 40) {
        for (let x = from(ax, 40); x <= ax + aw; x += 40) out.push(`${x} ${y} m ${x} ${y} l`);
      }
      out.push("S");
    }
    out.push("Q");
    ops.push(out.join("\n"));
  }

  // ------------------------------------------------------------ layouts

  async slidePage(form: PageForm) {
    const k = Math.min(SLIDE_PT_PER_UNIT, MAX_PAGE_PT / Math.max(form.w, form.h));
    const [pw, ph] = [form.w * k, form.h * k];
    const page = this.pdf.addPage([pw, ph]);
    const name = page.node.newXObject("Pg", form.ref).asString();
    page.node.addContentStream(await this.flate(`q ${num(k, 5)} 0 0 ${num(k, 5)} 0 0 cm ${name} Do Q`));
  }

  private handoutFont?: Awaited<ReturnType<PDFDocument["embedFont"]>>;
  private titleMask?: { ref: PDFRef; w: number; h: number } | null;

  async handoutPage(forms: { form: PageForm; label: string }[], sheet: number, sheets: number, perPage: 2 | 3) {
    const [W, H] = A4;
    const page = this.pdf.addPage([W, H]);
    const font = (this.handoutFont ??= await this.pdf.embedFont(StandardFonts.Helvetica));
    const mx = 40, top = 44, bottom = 40, header = 26;
    const cw = W - 2 * mx;
    const y0 = H - top - header; // top of the first slot (PDF y up)
    const gap = perPage === 3 ? 18 : 24;
    const slotH = (y0 - bottom - gap * (perPage - 1)) / perPage;
    const maxW = cw * (perPage === 3 ? 0.56 : 0.62);
    const lineGap = 22;
    const ops: string[] = [];
    // Header: the lesson title (drawn as an image so any script works).
    if (this.titleMask === undefined) this.titleMask = await this.embedTitle();
    if (this.titleMask) {
      const th = 11;
      const tw = Math.min(cw * 0.75, (this.titleMask.w / this.titleMask.h) * th);
      const name = page.node.newXObject("Tt", this.titleMask.ref).asString();
      ops.push(`q ${num(tw)} 0 0 ${num(tw * (this.titleMask.h / this.titleMask.w))} ${mx} ${num(H - top - 4)} cm ${name} Do Q`);
    }
    ops.push(`0.79 0.8 0.82 RG 0.6 w ${mx} ${num(H - top - header + 8)} m ${num(W - mx)} ${num(H - top - header + 8)} l S`);
    forms.forEach(({ form }, i) => {
      const slotTop = y0 - i * (slotH + gap);
      const k = Math.min(maxW / form.w, (slotH - 4) / form.h);
      const [sw, sh] = [form.w * k, form.h * k];
      const sx = mx, sy = slotTop - sh;
      const name = page.node.newXObject("Pg", form.ref).asString();
      ops.push(`q ${num(k, 5)} 0 0 ${num(k, 5)} ${num(sx)} ${num(sy)} cm ${name} Do Q`);
      ops.push(`0.82 0.83 0.86 RG 0.6 w ${num(sx)} ${num(sy)} ${num(sw)} ${num(sh)} re S`);
      // Ruled note lines: beside the slide, then across below it.
      const lines: string[] = [];
      const lx = sx + sw + 16;
      for (let y = slotTop - lineGap + 4; y > slotTop - slotH + 2; y -= lineGap) {
        const besideSlide = y > sy - 2;
        if (besideSlide && lx < W - mx - 40) lines.push(`${num(lx)} ${num(y)} m ${num(W - mx)} ${num(y)} l`);
        else if (!besideSlide && y < sy - 12) lines.push(`${mx} ${num(y)} m ${num(W - mx)} ${num(y)} l`);
      }
      if (lines.length) ops.push(`0.78 0.8 0.83 RG 0.5 w ${lines.join(" ")} S`);
    });
    page.node.addContentStream(await this.flate(ops.join("\n")));
    const grey = rgb(0.45, 0.47, 0.5);
    const count = `${sheet} / ${sheets}`;
    page.drawText(count, { x: W - mx - font.widthOfTextAtSize(count, 8.5), y: H - top - 2, size: 8.5, font, color: grey });
    forms.forEach(({ label }, i) => {
      const slotTop = y0 - i * (slotH + gap);
      page.drawText(label, { x: mx - 8 - font.widthOfTextAtSize(label, 8), y: slotTop - 8, size: 8, font, color: grey });
    });
  }

  private async embedTitle(): Promise<{ ref: PDFRef; w: number; h: number } | null> {
    const title = this.o.title.trim();
    if (!title) return null;
    const px = 44;
    const probe = document.createElement("canvas").getContext("2d")!;
    const family = getComputedStyle(document.body).fontFamily;
    probe.font = `600 ${px}px ${family}`;
    const w = Math.ceil(probe.measureText(title).width) + 8;
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(8000, w);
    canvas.height = Math.ceil(px * 1.5);
    const g = canvas.getContext("2d")!;
    g.font = probe.font;
    g.textBaseline = "alphabetic";
    g.fillText(title, 2, px * 1.1);
    return { ref: await this.embedMask(canvas, 0x1c2024ff), w: canvas.width, h: canvas.height };
  }
}

// ---------------------------------------------------------------- helpers

/** A closed rounded-rectangle path (world units). */
function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  const k = 0.5523 * r;
  const [x1, y1] = [x + w, y + h];
  return [
    `${num(x + r)} ${num(y)} m`,
    `${num(x1 - r)} ${num(y)} l`,
    `${num(x1 - r + k)} ${num(y)} ${num(x1)} ${num(y + r - k)} ${num(x1)} ${num(y + r)} c`,
    `${num(x1)} ${num(y1 - r)} l`,
    `${num(x1)} ${num(y1 - r + k)} ${num(x1 - r + k)} ${num(y1)} ${num(x1 - r)} ${num(y1)} c`,
    `${num(x + r)} ${num(y1)} l`,
    `${num(x + r - k)} ${num(y1)} ${num(x)} ${num(y1 - r + k)} ${num(x)} ${num(y1 - r)} c`,
    `${num(x)} ${num(y + r)} l`,
    `${num(x)} ${num(y + r - k)} ${num(x + r - k)} ${num(y)} ${num(x + r)} ${num(y)} c h`,
  ].join(" ");
}

let measureRoot: HTMLDivElement | null = null;

function segments(text: string): { index: number; segment: string }[] {
  const Seg = (Intl as any).Segmenter;
  if (Seg) return Array.from(new Seg(undefined, { granularity: "word" }).segment(text) as Iterable<{ index: number; segment: string }>);
  const out: { index: number; segment: string }[] = [];
  const re = /\s+|\S+/g;
  for (let m = re.exec(text); m; m = re.exec(text)) out.push({ index: m.index, segment: m[0] });
  return out;
}

/**
 * Draw a text item the way the board shows it: the browser lays it out with
 * the board's CSS (`.item.text`, so wrapping matches exactly) and the canvas
 * draws each line with full text shaping (Bangla conjuncts, vowel signs).
 */
async function rasterText(t: TextItem): Promise<{ canvas: HTMLCanvasElement; rect: Rect } | null> {
  if (!t.text.trim()) return null;
  const [x, y, w] = t.rect;
  const size = t.size > 0 ? t.size : 40;
  if (!measureRoot) {
    // Like `.world`: an absolutely placed box with no size, so text items
    // wrap here exactly as they do on the board.
    measureRoot = document.createElement("div");
    measureRoot.setAttribute("aria-hidden", "true");
    measureRoot.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none";
    document.body.appendChild(measureRoot);
  }
  const el = document.createElement("div");
  el.className = t.hand ? "item text hand" : "item text";
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style[t.style?.align ? "width" : "minWidth"] = `${w}px`;
  el.style.fontSize = `${size}px`;
  for (const [k, v] of Object.entries(textCss({ size, hand: t.hand, style: t.style }))) if (v) el.style.setProperty(k, v);
  el.textContent = t.text;
  measureRoot.appendChild(el);
  try {
    const family = getComputedStyle(el).fontFamily;
    const font = `${getComputedStyle(el).fontWeight} ${size}px ${family}`;
    await document.fonts.load(font, t.text).catch(() => []);
    const box = el.getBoundingClientRect();
    const lh = lineHeight({ size, style: t.style });
    const lines: string[] = [];
    /** Where each line starts (centred and right-aligned text). */
    const starts: number[] = [];
    const node = el.firstChild as Text;
    const range = document.createRange();
    for (const { index, segment } of segments(t.text)) {
      const clean = segment.replace(/[\r\n]/g, "");
      if (!clean) continue;
      range.setStart(node, index);
      range.setEnd(node, index + segment.length);
      const r = range.getClientRects()[0] ?? range.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) continue;
      const li = Math.max(0, Math.floor(((r.top + r.bottom) / 2 - box.top) / lh));
      lines[li] = (lines[li] ?? "") + clean;
      starts[li] = Math.min(starts[li] ?? Infinity, r.left - box.left);
    }
    const pad = Math.ceil(size * 0.6);
    const W = box.width + 2 * pad, H = Math.max(box.height, lines.length * lh) + 2 * pad;
    let s = TEXT_SCALE;
    while (W * H * s * s > 48e6 && s > 1) s -= 0.5;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(W * s));
    canvas.height = Math.max(1, Math.ceil(H * s));
    const g = canvas.getContext("2d")!;
    g.scale(s, s);
    g.translate(pad, pad);
    g.font = font;
    g.fillStyle = "#000";
    g.textBaseline = "alphabetic";
    if ("letterSpacing" in g) g.letterSpacing = `${(t.style?.spacing ?? 0) * size}px`;
    // The board centres the font's ascent + descent in each line box.
    const m = g.measureText("Hg");
    const asc = m.fontBoundingBoxAscent || size * 0.97;
    const desc = m.fontBoundingBoxDescent || size * 0.24;
    const base = (lh - (asc + desc)) / 2 + asc;
    lines.forEach((line, i) => line && g.fillText(line, t.style?.align ? starts[i] : 0, i * lh + base));
    return { canvas, rect: [x - pad, y - pad, W, H] };
  } finally {
    el.remove();
  }
}

/**
 * Draw a typeset maths item: KaTeX lays it out with the board's CSS, then
 * each glyph run is drawn with its own font at its own place, rules (a
 * fraction bar) as rectangles and KaTeX's SVG parts (a root sign) as
 * images. Returns a black-on-transparent mask like `rasterText`.
 */
async function rasterLatex(t: TextItem): Promise<{ canvas: HTMLCanvasElement; rect: Rect } | null> {
  if (!t.text.trim()) return null;
  const [x, y, w] = t.rect;
  const size = t.size > 0 ? t.size : 40;
  if (!measureRoot) {
    measureRoot = document.createElement("div");
    measureRoot.setAttribute("aria-hidden", "true");
    measureRoot.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none";
    document.body.appendChild(measureRoot);
  }
  const el = document.createElement("div");
  el.className = "item text math";
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.minWidth = `${w}px`;
  el.style.fontSize = `${size}px`;
  el.style.color = "#000";
  measureRoot.appendChild(el);
  try {
    await renderTex(el, t.text);
    await document.fonts.ready;
    const box = el.getBoundingClientRect();
    const pad = Math.ceil(size * 0.4);
    const W = box.width + 2 * pad, H = box.height + 2 * pad;
    let s = TEXT_SCALE;
    while (W * H * s * s > 48e6 && s > 1) s -= 0.5;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(W * s));
    canvas.height = Math.max(1, Math.ceil(H * s));
    const g = canvas.getContext("2d")!;
    g.scale(s, s);
    g.translate(pad - box.left, pad - box.top);
    g.fillStyle = "#000";
    g.textBaseline = "alphabetic";
    const range = document.createRange();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    const svgs: Promise<void>[] = [];
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) {
        const text = n.textContent ?? "";
        const parent = n.parentElement;
        if (!text.trim() || !parent || parent.closest(".katex-mathml")) continue;
        const cs = getComputedStyle(parent);
        g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (!r.width) continue;
        const m = g.measureText(text);
        const asc = m.fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.8;
        const desc = m.fontBoundingBoxDescent || parseFloat(cs.fontSize) * 0.2;
        // The glyph run's box is its font's ascent + descent, centred.
        const base = r.top + (r.height - (asc + desc)) / 2 + asc;
        g.fillText(text, r.left, base);
      } else {
        const e = n as Element;
        if (e.closest(".katex-mathml")) continue;
        if (e instanceof SVGSVGElement) {
          const r = e.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          const copy = e.cloneNode(true) as SVGSVGElement;
          copy.setAttribute("width", `${r.width}`);
          copy.setAttribute("height", `${r.height}`);
          copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
          copy.setAttribute("fill", "#000");
          const img = new Image();
          svgs.push(new Promise<void>((done) => {
            img.onload = () => {
              g.drawImage(img, r.left, r.top, r.width, r.height);
              done();
            };
            img.onerror = () => done();
          }));
          img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(copy.outerHTML)}`;
          continue;
        }
        const cs = getComputedStyle(e);
        const bw = parseFloat(cs.borderBottomWidth);
        if (bw > 0 && cs.borderBottomStyle !== "none") {
          const r = e.getBoundingClientRect();
          g.fillRect(r.left, r.bottom - bw, r.width, Math.max(bw, 0.04 * size));
        }
      }
    }
    await Promise.all(svgs);
    return { canvas, rect: [x - pad, y - pad, W, H] };
  } finally {
    el.remove();
  }
}

/** Card drawn for a Smart Object that gave no snapshot. */
function placeholderCard(o: ObjectItem, bg: number, paper: boolean): HTMLCanvasElement {
  const [, , w, h] = o.rect;
  const s = Math.min(2, Math.sqrt(3_000_000 / (w * h)));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * s));
  canvas.height = Math.max(1, Math.round(h * s));
  const g = canvas.getContext("2d")!;
  g.scale(s, s);
  const dark = !paper && isDark(bg);
  g.fillStyle = css(bg);
  g.fillRect(0, 0, w, h);
  const inset = Math.min(w, h) * 0.02 + 2;
  g.beginPath();
  g.roundRect(inset, inset, w - 2 * inset, h - 2 * inset, Math.min(24, Math.min(w, h) * 0.06));
  g.fillStyle = dark ? "rgba(255, 255, 255, 0.06)" : "rgba(17, 20, 24, 0.035)";
  g.fill();
  g.lineWidth = Math.max(1.5, Math.min(w, h) * 0.004);
  g.setLineDash([g.lineWidth * 5, g.lineWidth * 4]);
  g.strokeStyle = dark ? "rgba(255, 255, 255, 0.28)" : "rgba(17, 20, 24, 0.22)";
  g.stroke();
  g.setLineDash([]);
  const family = getComputedStyle(document.body).fontFamily;
  const unit = Math.min(w / 16, h / 9);
  const titleSize = Math.max(14, Math.min(56, unit * 0.62));
  const subSize = Math.max(10, titleSize * 0.5);
  // The live-object spark, in the accent.
  const cx = w / 2, cy = h / 2 - titleSize * 1.4, d = titleSize * 0.85;
  g.beginPath();
  g.moveTo(cx, cy - d);
  g.quadraticCurveTo(cx, cy, cx + d, cy);
  g.quadraticCurveTo(cx, cy, cx, cy + d);
  g.quadraticCurveTo(cx, cy, cx - d, cy);
  g.quadraticCurveTo(cx, cy, cx, cy - d);
  g.fillStyle = dark ? "#3ee6b0" : "#12b886";
  g.fill();
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.fillStyle = dark ? "#eef0f2" : "#1c2024";
  g.font = `650 ${titleSize}px ${family}`;
  let title = o.title.trim() || "Smart Object";
  const maxW = w - 2 * inset - titleSize * 2;
  while (title.length > 1 && g.measureText(title).width > maxW) title = title.slice(0, -2) + "…";
  g.fillText(title, cx, cy + d + titleSize * 1.5);
  g.font = `500 ${subSize}px ${family}`;
  g.fillStyle = dark ? "#a6adb7" : "#5f6670";
  const host = SITE_URL.replace(/^https?:\/\//, "");
  g.fillText(`Interactive — open the .${FILE_EXT} file in ${host}`, cx, cy + d + titleSize * 1.5 + subSize * 1.9, maxW);
  return canvas;
}

// --------------------------------------------------------------- entry

/** Build the PDF. Yields to the UI between pages; throws ExportCancelled on abort.
 * `pages` is how many pages it got. */
export async function exportPdf(
  c: Controller,
  o: ExportOptions,
  onProgress: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; pages: number }> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(o.title || "Lesson", { showInWindowTitleBar: true });
  pdf.setCreator(APP_NAME);
  pdf.setProducer(`${APP_NAME} · pdf-lib`);
  pdf.setCreationDate(new Date());
  pdf.setModificationDate(new Date());
  const ex = new Exporter(pdf, c, o, signal);
  onProgress({ done: 0, total: 1, label: "Preparing…" });
  await document.fonts.ready;
  // The bar: a picture of a Smart Object takes far longer than drawing a slide.
  const PICTURE = 20;
  let pictures = 0;
  const slides = await ex.snapshotObjects((done, n, all) => {
    pictures = n * PICTURE;
    onProgress({ done: done * PICTURE, total: pictures + all, label: `Picturing Smart Objects: ${Math.min(done + 1, n)} of ${n}` });
  });
  const total = pictures + slides;
  const perPage = o.layout === "handout2" ? 2 : o.layout === "handout3" ? 3 : 0;
  const sheets = perPage ? Math.ceil(slides / perPage) : slides;
  let pending: { form: PageForm; label: string }[] = [];
  let slide = 0;
  for (const index of o.pages) {
    let step = 0;
    ex.check();
    onProgress({ done: pictures + slide, total, label: `Page ${slide + 1} of ${slides}` });
    await yieldToUi();
    for await (const form of ex.pageForms(index)) {
      slide++;
      if (!perPage) await ex.slidePage(form);
      else {
        // Handouts number a slide's steps 3, 3.1, 3.2 …
        pending.push({ form, label: step ? `${index + 1}.${step}` : `${index + 1}` });
        if (pending.length === perPage) await ex.handoutPage(pending.splice(0), Math.ceil(slide / perPage), sheets, perPage as 2 | 3);
      }
      step++;
      onProgress({ done: pictures + slide, total, label: `Page ${Math.min(slide + 1, slides)} of ${slides}` });
    }
  }
  if (pending.length) await ex.handoutPage(pending, sheets, sheets, perPage as 2 | 3);
  ex.check();
  onProgress({ done: total, total, label: "Finishing…" });
  await yieldToUi();
  const pages = pdf.getPageCount();
  return { bytes: await pdf.save({ useObjectStreams: true, objectsPerTick: 40 }), pages };
}
