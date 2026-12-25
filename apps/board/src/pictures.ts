// Editing a picture on the page: draw the finished picture from its recipe
// (pictureEdit.ts) and write both with one `edit_image` operation, so the
// teacher's buttons and the AI's tool do exactly the same and one Ctrl+Z takes
// either back.

import type { Controller } from "./controller";
import { type Box, type Crop, type EditArgs, FULL, type PictureEdit, applyPixels, changed, cropBox, cropUnder, fillCrop, isPlain, tidy, touchesPixels } from "./pictureEdit";
import { unb64 } from "./live";

/** The longest side of a finished picture, px. */
const MAX_SIDE = 3000;
/** The longest side while a slider moves. */
const PREVIEW_SIDE = 900;
/** The most a replacement picture may weigh. */
const MAX_BYTES = 25 * 1024 * 1024;

export interface PictureItem { id: string; asset: string; edit?: PictureEdit; box: Box; locked?: boolean }

export interface EditImageOp extends EditArgs {
  page?: number;
  item_id: string;
  crop?: { x: number; y: number; w: number; h: number };
  uncrop?: boolean;
  replace_with_item?: string;
  replace_with_image?: string;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";
/** How a picture was made. An older Rupok drops the original when it saves:
 * then the finished picture is the one to start from. */
export const recipeOf = (c: Controller, i: { asset: string; edit?: PictureEdit }): PictureEdit =>
  i.edit && c.assetUrl(i.edit.src) ? i.edit : { src: i.asset };

async function load(c: Controller, name: string): Promise<{ img: HTMLImageElement; w: number; h: number }> {
  const img = new Image();
  img.src = c.assetUrl(name);
  await img.decode().catch(() => {
    throw new Error("This picture could not be opened.");
  });
  // An SVG may have no size of its own.
  return { img, w: img.naturalWidth || 1024, h: img.naturalHeight || 768 };
}

function canvas(w: number, h: number) {
  const el = document.createElement("canvas");
  el.width = Math.max(1, Math.round(w));
  el.height = Math.max(1, Math.round(h));
  return { el, g: el.getContext("2d", { willReadFrequently: true })! };
}

/** Draw the finished picture. */
// ponytail: pixels are changed on the main thread, about 50 ms for a scan of
// 1.4 megapixels; move it to a worker if a slow board stutters.
export async function drawPicture(c: Controller, e: PictureEdit, maxSide = MAX_SIDE): Promise<HTMLCanvasElement> {
  const { img, w, h } = await load(c, e.src);
  const [x, y, cw, ch] = e.crop ?? FULL;
  const sw = cw * w, sh = ch * h;
  // Vector art is drawn large; photos never larger than they are.
  const k = Math.min(extOf(e.src) === "svg" ? 2048 / Math.max(sw, sh) : 1, maxSide / Math.max(sw, sh));
  const a = canvas(sw * k, sh * k);
  a.g.drawImage(img, x * w, y * h, sw, sh, 0, 0, a.el.width, a.el.height);
  if (touchesPixels(e)) {
    const px = a.g.getImageData(0, 0, a.el.width, a.el.height);
    applyPixels(px.data, e);
    a.g.putImageData(px, 0, 0);
  }
  if (!e.flip && !e.radius && e.opacity === undefined) return a.el;
  const b = canvas(a.el.width, a.el.height);
  const [W, H] = [b.el.width, b.el.height];
  if (e.radius) {
    b.g.beginPath();
    b.g.roundRect(0, 0, W, H, e.radius * Math.min(W, H));
    b.g.clip();
  }
  b.g.globalAlpha = e.opacity ?? 1;
  if (e.flip?.includes("h")) b.g.transform(-1, 0, 0, 1, W, 0);
  if (e.flip?.includes("v")) b.g.transform(1, 0, 0, -1, 0, H);
  b.g.drawImage(a.el, 0, 0);
  return b.el;
}

/** The finished picture as a file: JPEG for a photo, else with see-through
 * parts as WebP (small) or PNG (sharp line art, or a browser without WebP). */
async function encode(el: HTMLCanvasElement, e: PictureEdit): Promise<{ bytes: Uint8Array; ext: string }> {
  const photo = ["jpg", "jpeg", "webp"].includes(extOf(e.src));
  const clear = e.white !== undefined || !!e.radius || e.opacity !== undefined || extOf(e.src) === "webp";
  const type = !photo ? "image/png" : clear ? "image/webp" : "image/jpeg";
  const blob = await new Promise<Blob | null>((r) => el.toBlob(r, type, 0.92));
  if (!blob) throw new Error("This picture is too large to edit here.");
  const ext = blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png";
  return { bytes: new Uint8Array(await blob.arrayBuffer()), ext };
}

const apply = (c: Controller, op: object, agent: string) => JSON.parse(c.board.live_apply(JSON.stringify(op), agent));

/** The error text of a refused operation (they arrive as JSON). */
export function opError(e: unknown): string {
  try {
    return JSON.parse(String(e)).error ?? String(e);
  } catch {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Write a picture with a new recipe (and box) as one undo step. */
export async function writePicture(c: Controller, page: number, it: PictureItem, recipe: PictureEdit, box: Box | undefined, agent = "") {
  const e = tidy(recipe);
  let asset: string | undefined = e.src;
  if (!isPlain(e)) {
    const f = await encode(await drawPicture(c, e), e);
    asset = c.board.add_asset(f.bytes, f.ext);
    if (!asset) throw new Error("The lesson is read-only.");
  }
  const geom = box && { x: r1(box.x), y: r1(box.y), w: r1(box.w), h: r1(box.h), rot: box.rot ?? 0 };
  try {
    const out = apply(c, { op: "edit_image", page, item_id: it.id, baked: { asset, edit: isPlain(e) ? null : e, ...(geom ? { geom } : {}) } }, agent);
    c.sync(true);
    return out;
  } catch (err) {
    throw new Error(opError(err));
  }
}

/** The pictures of a page (default the one on screen). */
export function pictureOn(c: Controller, page: number | undefined, id: string): { page: number; item: PictureItem } {
  const p = apply(c, { op: "get_page", ...(page ? { page } : {}) }, "");
  const i = p.items.find((x: any) => x.id === id);
  if (!i) throw new Error(`There is no item ${id} on page ${p.page}. Read the page again (get_current_page).`);
  if (i.kind !== "image" || i.media) throw new Error(`Item ${id} is ${i.media ? "the picture of a video, clip or web page" : `a ${i.kind}`}, not a picture that can be edited.`);
  if (i.locked) throw new Error("This picture is locked. Unlock it first (lock_items with locked false) if the teacher wants it changed.");
  return { page: p.page, item: { id, asset: i.asset, edit: i.edit, box: i.geometry } };
}

/** Bytes of a PNG, JPEG or WebP picture as an asset of the lesson. */
export async function addPicture(c: Controller, bytes: Uint8Array): Promise<string> {
  const ext = bytes[0] === 0x89 && bytes[1] === 0x50 ? "png"
    : bytes[0] === 0xff && bytes[1] === 0xd8 ? "jpg"
    : String.fromCharCode(...bytes.slice(8, 12)) === "WEBP" ? "webp" : "";
  if (!ext) throw new Error("The new picture must be a PNG, JPEG or WebP file.");
  if (bytes.length > MAX_BYTES) throw new Error("The new picture is larger than 25 MB.");
  const name = c.board.add_asset(bytes, ext);
  if (!name) throw new Error("The lesson is read-only.");
  await load(c, name); // refuse what cannot be shown
  return name;
}

/** The recipe of another picture put in this one's place: its middle fills
 * the same box, with the same corners and opacity. */
export async function replaced(c: Controller, it: PictureItem, src: string): Promise<PictureEdit> {
  const { w, h } = await load(c, src);
  const old = recipeOf(c, it);
  return tidy({ src, crop: fillCrop(w, h, it.box.w, it.box.h), radius: old.radius, opacity: old.opacity });
}

let last: Promise<unknown> = Promise.resolve();

/** Run an `edit_image` operation (the AI's tool and the toolbar's buttons).
 * One at a time: drawing takes a moment, and a second tap must start from
 * what the first one made. Pass a function to read the picture then. */
export function editImage(c: Controller, op: EditImageOp | (() => EditImageOp), agent: string) {
  const run = last.then(() => editNow(c, typeof op === "function" ? op() : op, agent));
  last = run.catch(() => {});
  return run;
}

async function editNow(c: Controller, op: EditImageOp, agent: string) {
  const { page, item } = pictureOn(c, op.page, String(op.item_id));
  let from = recipeOf(c, item);
  if (op.replace_with_item) from = await replaced(c, item, pictureOn(c, page, op.replace_with_item).item.asset);
  else if (op.replace_with_image) from = await replaced(c, item, await addPicture(c, unb64(op.replace_with_image)));
  const was: Crop = from.crop ?? FULL;
  const next = changed(from, op);
  if (op.uncrop) next.crop = undefined;
  if (op.crop) {
    const r = op.crop;
    if (![r.x, r.y, r.w, r.h].every(Number.isFinite) || r.w <= 0 || r.h <= 0) throw new Error("crop needs x, y, w and h in slide pixels");
    const cut = cropUnder(item.box, was, from.flip, r);
    if (!cut) throw new Error("That crop misses the picture. Give the part to keep in slide pixels, inside the picture's box on the page.");
    next.crop = cut;
  }
  const now: Crop = next.crop ?? FULL;
  const moved = now.some((v, i) => Math.abs(v - was[i]) > 1e-4);
  // The crop is worked out before a new flip, so it cuts what is seen now.
  const box = moved ? cropBox(item.box, was, now, from.flip) : undefined;
  return writePicture(c, page, item, next, box, agent);
}

// ---------------------------------------------------------------- preview

let ticket = 0;
const frameOf = (id: string) => document.querySelector<HTMLElement>(`.world .item.image[data-item="${CSS.escape(id)}"]`);

/** Show a recipe on the page while a slider moves, writing nothing. */
export async function previewPicture(c: Controller, id: string, e: PictureEdit) {
  const n = ++ticket;
  const el = await drawPicture(c, e, PREVIEW_SIDE);
  if (n !== ticket) return;
  const box = frameOf(id);
  box?.querySelector("canvas")?.remove();
  box?.append(el);
}

/** Back to the picture itself, once it can be shown. */
export async function endPreview(id: string) {
  const n = ++ticket;
  const box = frameOf(id);
  await box?.querySelector("img")?.decode().catch(() => {});
  if (n === ticket) box?.querySelector("canvas")?.remove();
}
