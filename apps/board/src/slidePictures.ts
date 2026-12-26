// The pictures of Smart Objects in slide thumbnails (components/PageThumb.tsx)
// and on the lesson's cover (library/thumbs.ts).
//
// Taking one runs the object in a hidden frame, so it happens once: the
// picture is kept in the lesson file (`pictures/`, library/zip.ts) and shown
// from there the next time. Ink, text and moved pages do not change it; the
// object's HTML, state, size and page colour do.
//
// The class comes first (thumbPictures.ts): none is taken while presenting,
// or until the board has been left alone for a moment. In Prepare the ones no
// thumbnail shows yet are taken too, so that a lesson made by an agent has
// them all before the class.

import { createEffect, createRoot, on } from "solid-js";
import { controller } from "./controller";
import { type ObjectPicture, pictureMark, readPictures } from "./library/zip";
import { type SnapObject, thumbSnapshot } from "./objectSnapshot";
import { mode, pages, studentEntry } from "./state";
import { ThumbPictures } from "./thumbPictures";
import { boardBusy } from "./wetInk";

/** Picture width: a drawer thumbnail (about 220 px) at 2.5 device pixels. */
const PICTURE_WIDTH = 560;
/** After the last picture, before the lesson file gets them. */
const SAVE_MS = 8000;
/** A page is looked through for objects this long after it changed. */
const SCAN_MS = 2000;

interface What { o: SnapObject; bg: string }

// ------------------------------------------------------ the lesson's own

let items = new Map<string, ObjectPicture>();
/** What each bundle in the file is made of (`bundleFiles`). */
let files = new Map<string, string>();
let taken = 0;
let saved = 0;
/** The file's pictures are being read: a save that did not wait would drop them. */
let reading: Promise<void> = Promise.resolve();

const lookOf = ({ o, bg }: What) => JSON.stringify([o.state ?? "", Math.round(o.rect[2]), Math.round(o.rect[3]), bg]);

function inFile(what: What): { pic: ObjectPicture; fresh: boolean } | null {
  const { o } = what;
  const look = lookOf(what);
  // A bundle's HTML never changes under its id while the lesson is open, but
  // an agent may have changed it in the file: `mark` covers its files.
  const mark = pictureMark(files.get(o.bundle) ?? "", look);
  const same = (p: ObjectPicture) => p.bundle === o.bundle && (p.look === undefined ? p.mark === mark : p.look === look);
  const own = items.get(o.id);
  if (own && same(own)) return { pic: own, fresh: true };
  for (const pic of items.values()) if (same(pic)) return { pic, fresh: true }; // a duplicated page
  return own ? { pic: own, fresh: false } : null;
}

async function decode(pic: ObjectPicture): Promise<ImageBitmap | null> {
  try {
    return await createImageBitmap(new Blob([pic.bytes as BlobPart], { type: `image/${pic.type}` }));
  } catch {
    for (const [id, p] of items) if (p === pic) items.delete(id);
    return null;
  }
}

/** Keep a picture just taken: WebP where the browser can write it, else PNG. */
async function remember(what: What, pic: ImageBitmap) {
  const lesson = items;
  const c = document.createElement("canvas");
  c.width = pic.width;
  c.height = pic.height;
  c.getContext("2d")?.drawImage(pic, 0, 0);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.85));
  if (!blob) return;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (lesson !== items) return; // another lesson by now
  items.set(what.o.id, { bundle: what.o.bundle, mark: "", look: lookOf(what), type: blob.type === "image/webp" ? "webp" : "png", bytes });
  taken++;
  saveSoon();
}

/** A lesson was loaded on the board from these bytes. */
export const lessonLoaded = (bytes: Uint8Array) => (reading = read(bytes));

async function read(bytes: Uint8Array) {
  const mine = (items = new Map());
  files = new Map();
  saved = taken;
  pictures.clear();
  scanned.clear();
  const got = await readPictures(bytes).catch(() => null);
  if (mine !== items) return;
  if (got) ({ items, files } = got);
  pictures.again();
  scanSoon();
}

/** For the save: every picture (none: leave the file's), and what to tell `picturesSaved` afterwards. */
export async function lessonPictures() {
  await reading;
  return { items: items.size ? (items as ReadonlyMap<string, ObjectPicture>) : undefined, taken };
}
export const picturesSaved = (n: number) => void (saved = n);
export const picturesToSave = () => taken !== saved;

let onTaken: (() => void) | undefined;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!picturesToSave()) return;
    if (busy(1200)) saveSoon();
    else onTaken?.();
  }, SAVE_MS);
}

// ------------------------------------------------------------- the queue

let touchedAt = -Infinity;

/** Presenting, or the board was used within the last `ms`.
 * ponytail: presses inside a Smart Object on the slide are not seen here (its
 * frame keeps them); its steps are. */
const busy = (ms: number) => mode() === "teach" || boardBusy(ms) || performance.now() - touchedAt < ms;

const pictures = new ThumbPictures<What, ImageBitmap, HTMLCanvasElement>({
  busy,
  take: async ({ o, bg }, signal) => {
    const img = await thumbSnapshot(controller, o, bg, PICTURE_WIDTH, signal);
    return img && createImageBitmap(img);
  },
  // A covered or minimised window gets a few frames a second, or none.
  frames: () => {
    const from = performance.now();
    let n = 0;
    let id = requestAnimationFrame(function next() {
      n++;
      id = requestAnimationFrame(next);
    });
    return () => {
      cancelAnimationFrame(id);
      return n >= (performance.now() - from) / 100;
    };
  },
  saved: (what) => {
    const hit = inFile(what);
    return hit && { fresh: hit.fresh, load: () => decode(hit.pic) };
  },
  taken: (what, pic) => void remember(what, pic),
});

/** A thumbnail came on screen or left it. */
export const showPictures = (canvas: HTMLCanvasElement, on: boolean) => pictures.show(canvas, on);
/** A thumbnail is about to ask for everything it shows again. */
export const forgetPictures = (canvas: HTMLCanvasElement) => pictures.forget(canvas);

/** The page's objects, in the order of the preview's (both are in stacking order). */
export function objectsOn(index: number): SnapObject[] {
  const page = JSON.parse(controller.board.page_export_json(index, false)) as { items: ({ kind: string } & SnapObject)[] } | null;
  return page?.items.filter((it) => it.kind === "object") ?? [];
}

const whatOf = (o: SnapObject, bg: number): What => ({ o, bg: `#${(bg >>> 8).toString(16).padStart(6, "0")}` });
/** A new bundle id comes with every edit of the object's HTML. */
const keyOf = (what: What) => [what.o.bundle, lookOf(what), document.documentElement.dataset.accent].join("|");

/** The object's picture, or null until it is there (`redraw` then runs). */
export function pictureFor(o: SnapObject, bg: number, canvas: HTMLCanvasElement, redraw: () => void): ImageBitmap | null {
  const what = whatOf(o, bg);
  return pictures.get(o.id, keyOf(what), what, canvas, redraw);
}

/** The pictures page 1's objects have now (the cover never waits for one), and a key that changes with them. */
export async function coverPictures(preview: string): Promise<{ key: string; load(): Promise<(ImageBitmap | null)[]> }> {
  await reading;
  if (!preview.includes('"kind":"object"')) return { key: "", load: async () => [] };
  const bg = (JSON.parse(preview) as { bg: number }).bg;
  const have = objectsOn(0).map((o) => inFile(whatOf(o, bg))?.pic ?? null);
  return {
    key: have.map((p) => (p ? `${p.bundle}|${p.look ?? p.mark}` : "-")).join("\n"),
    load: () => Promise.all(have.map((p) => p && decode(p))),
  };
}

// ----------------------------------------------------- ahead of the class

/** Pages looked through, by id: how many items they had. */
const scanned = new Map<string, number>();
let scanTimer: ReturnType<typeof setTimeout> | undefined;

function scanSoon() {
  clearTimeout(scanTimer);
  if (mode() === "prepare") scanTimer = setTimeout(scan, SCAN_MS);
}

/** Look through one changed page, then come back for the next. */
function scan() {
  if (mode() !== "prepare") return;
  const index = pages().findIndex((p) => scanned.get(p.id) !== p.item_count);
  if (index < 0) return;
  if (!busy(400)) {
    const p = pages()[index];
    scanned.set(p.id, p.item_count);
    if (p.item_count) {
      for (const o of objectsOn(index)) {
        const what = whatOf(o, p.bg_color);
        pictures.ahead(o.id, keyOf(what), what);
      }
    }
  }
  scanTimer = setTimeout(scan, busy(400) ? 400 : 50);
}

/** Once, when the board is ready. `save` puts new pictures into the lesson file. */
export function startSlidePictures(save: () => void) {
  onTaken = save;
  const touched = () => (touchedAt = performance.now());
  for (const type of ["pointerdown", "wheel", "keydown"]) window.addEventListener(type, touched, { capture: true, passive: true });
  if (studentEntry) return;
  createRoot(() => createEffect(on([pages, mode], scanSoon)));
}
