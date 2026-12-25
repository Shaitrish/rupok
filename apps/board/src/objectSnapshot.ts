// A picture of a Smart Object: its bundle in a hidden sandboxed iframe (same
// CSP and SDK as on the board), with its saved step and state, asked for a
// `snapshot` (spec/smart-object.md). Used by the PDF export (export-pdf.ts)
// and the page pictures (snapshot.ts: partner slide images, agent views).
// The Pages panel's thumbnails take smaller ones (components/PageThumb.tsx).
// Kept out of export-pdf.ts so page pictures do not load pdf-lib.

import type { Controller } from "./controller";
import { theme as objectTheme } from "./objects";

type Rect = [number, number, number, number];
/** What a snapshot needs to know about the object. */
export interface SnapObject { id: string; rect: Rect; title: string; bundle: string; step: number; steps: number; state: string | null }

const SNAPSHOT_SETTLE_MS = 1000;
const SNAPSHOT_REPLY_MS = 1500;
const SNAPSHOT_IDLE_MS = 3000;
const SNAPSHOT_LOAD_MS = 8000;
/** Snapshot size: 1.5× (≈ 220 dpi for an object filling half a slide page),
 * capped at 2.2 MP so the object can encode its PNG within the reply time. */
const SNAPSHOT_SCALE = 1.5;
const SNAPSHOT_MAX_PIXELS = 2_200_000;
const SNAPSHOT_MAX_CHARS = 16 * 1024 * 1024;

/** Resolve in the next idle period of the main thread (at most `max` ms). */
const whenIdle = (max: number) =>
  new Promise<void>((r) => {
    const ric = (window as any).requestIdleCallback as ((cb: () => void, o: { timeout: number }) => number) | undefined;
    if (ric) ric(() => r(), { timeout: max });
    else setTimeout(r, 50);
  });

/** How to picture it, when not as it stands at the default size. */
export interface SnapOptions {
  /** Device pixels per CSS pixel. */
  scale?: number;
  /** Show the last step, also when the object only declares its count while it runs. */
  lastStep?: boolean;
  /** Wait while the window is hidden (another tab, minimised), instead of failing. */
  patient?: boolean;
}

/** The window's next frame: none come while it is hidden. */
export const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/** What can still be moving after a step. The SDK finishes CSS transitions and
 * entrances before it takes the picture, so an object without any of these is
 * ready at once.
 * ponytail: a look at its source; an object that hides a timer some other way
 * is pictured early. An "I am still" message would need a spec change. */
const MOVES =
  /\b(?:requestAnimationFrame|setTimeout|setInterval|Promise|async|await|Worker|onfinish|transitionend|animationend)\b|\.then\(|\.src\s*=|<animate|rupoklib:\/\/(?!katex)/;
const STEP_STILL_MS = 80;
const settleAfterStep = (html: string) => (MOVES.test(html.replaceAll("ready.then(", "")) ? SNAPSHOT_SETTLE_MS : STEP_STILL_MS);

/**
 * Picture a Smart Object (for the PDF, the pictures of slides sent to
 * students, and the pictures agents look at): load its bundle in a hidden sandboxed
 * iframe (same CSP and SDK as on the board), give it the saved step and
 * state, let it settle, then ask for a `snapshot`. Messages that would
 * change the lesson (state, goto, resize) are ignored. Resolves to null when
 * the object does not answer in time.
 */
export const snapshotObject = (c: Controller, o: SnapObject, bg: string, requestId: string, signal?: AbortSignal, opts: SnapOptions = {}): Promise<HTMLImageElement | null> =>
  pictures(c, o, bg, requestId, signal, opts).then((p) => p[0] ?? null);

/**
 * A picture of every build step, 0 first, from one frame that is loaded once
 * and stepped. A step the object gives no picture of is null; when it gives
 * none at all, that is the only one. `onPicture` gets each as it is taken; the
 * next one waits for it.
 */
export const snapshotSteps = (c: Controller, o: SnapObject, bg: string, requestId: string, signal: AbortSignal | undefined, onPicture: OnPicture): Promise<unknown> =>
  pictures(c, o, bg, requestId, signal, { patient: true }, onPicture);

type OnPicture = (img: HTMLImageElement | null, step: number) => Promise<unknown> | void;

function pictures(
  c: Controller,
  o: SnapObject,
  bg: string,
  requestId: string,
  signal: AbortSignal | undefined,
  opts: SnapOptions,
  /** Set: every step, else one picture. */
  each?: OnPicture,
): Promise<(HTMLImageElement | null)[]> {
  return new Promise((resolve) => {
    const [, , w, h] = o.rect;
    let step = each ? 0 : opts.lastStep ? Math.max(o.step, o.steps) : o.step;
    let count = o.steps;
    const out: (HTMLImageElement | null)[] = [];
    let any = false;
    const settle = each ? settleAfterStep(c.board.object_html(o.bundle) ?? "") : 0;
    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", "allow-scripts");
    iframe.setAttribute("referrerpolicy", "no-referrer");
    iframe.setAttribute("aria-hidden", "true");
    iframe.title = o.title;
    iframe.tabIndex = -1;
    // Behind the opaque board: laid out and painted (so animation frames
    // run), but never seen. Shrunk to fit the window (its own layout keeps
    // the full size), or parts past the window's edge would count as off
    // screen and never start an entrance animation that waits to be seen.
    const fit = Math.min(1, window.innerWidth / w, window.innerHeight / h);
    iframe.style.cssText =
      `position:fixed;left:0;top:0;width:${Math.round(w)}px;height:${Math.round(h)}px;border:0;` +
      `transform:scale(${fit});transform-origin:0 0;` +
      `z-index:-1;pointer-events:none;background:${bg};color-scheme:normal`;
    let done = false;
    let timer = 0;
    let loaded = false;
    let ready = false;
    let asked = false;
    /** The request whose reply is awaited. */
    let waiting = "";
    const post = (m: Record<string, unknown>) => iframe.contentWindow?.postMessage({ rupok: 1, ...m }, "*");
    // Ask once the frame has loaded (scripts, modules) and is initialised,
    // after a moment for first paint and intro animations, and once the main
    // thread (shared with a srcdoc frame) is idle, so a heavy object has
    // finished starting up and the reply time measures only the snapshot.
    const schedule = () => {
      if (!loaded || !ready || asked || done) return;
      asked = true;
      clearTimeout(timer);
      timer = window.setTimeout(ask, SNAPSHOT_SETTLE_MS);
    };
    const ask = async () => {
      // While the window is hidden, frames get no size and nothing in them moves.
      if (opts.patient) await nextFrame();
      await whenIdle(SNAPSHOT_IDLE_MS);
      if (done) return;
      const scale = opts.scale ?? Math.max(0.5, Math.min(SNAPSHOT_SCALE, Math.sqrt(SNAPSHOT_MAX_PIXELS / (w * h))));
      const id = (waiting = `${requestId}.${step}`);
      post({ type: "snapshot", id, scale });
      // About 1.5 s for the reply. A first snapshot in a fresh frame pays a
      // one-off warm-up (its first SVG picture and PNG encode), so a slow
      // but working object gets one more 1.5 s (a late reply to either
      // request counts) before the placeholder.
      timer = window.setTimeout(() => {
        post({ type: "snapshot", id, scale });
        timer = window.setTimeout(() => got(null), SNAPSHOT_REPLY_MS);
      }, SNAPSHOT_REPLY_MS);
    };
    const got = async (img: HTMLImageElement | null) => {
      if (done) return;
      waiting = "";
      any ||= !!img;
      if (!each) out.push(img);
      const taken = each?.(img, step);
      if (!each || step >= count || !any) return finish();
      post({ type: "step", step: ++step });
      await Promise.allSettled([taken, new Promise((r) => setTimeout(r, settle))]);
      if (!done) void ask();
    };
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      signal?.removeEventListener("abort", finish);
      iframe.remove();
      resolve(out);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframe.contentWindow) return;
      const m = e.data;
      if (!m || m.rupok !== 1 || typeof m.type !== "string") return;
      if (m.type === "hello") {
        let state: unknown = null;
        try {
          state = o.state ? JSON.parse(o.state) : null;
        } catch { state = null; }
        post({
          type: "init", id: o.id, step, steps: Math.max(o.steps, step), state, theme: objectTheme(bg), mode: "present",
        });
        ready = true;
        schedule();
      } else if (m.type === "steps" && ready) {
        // Declared while running (rupok.steps.setCount), before the settle time.
        const n = typeof m.count === "number" ? Math.max(0, Math.min(500, m.count | 0)) : 0;
        count = n;
        if (opts.lastStep && !asked && n > step) post({ type: "step", step: (step = n) });
      } else if (m.type === "snapshot" && waiting && m.id === waiting) {
        clearTimeout(timer);
        waiting = "";
        const url = m.dataUrl;
        if (typeof url !== "string" || url.length > SNAPSHOT_MAX_CHARS || !/^data:image\/png;base64,/.test(url)) return got(null);
        const img = new Image();
        // Next to nothing: the frame had no size (see `patient`).
        img.onload = () => got(img.naturalWidth > w / 40 ? img : null);
        img.onerror = () => got(null);
        img.src = url;
      }
    };
    if (signal?.aborted) return resolve(out);
    signal?.addEventListener("abort", finish);
    window.addEventListener("message", onMessage);
    iframe.addEventListener("load", () => {
      loaded = true;
      schedule();
    });
    const load = () => {
      if (done) return;
      timer = window.setTimeout(finish, SNAPSHOT_LOAD_MS);
      iframe.srcdoc = c.objects.srcdoc(o.bundle);
      document.body.appendChild(iframe);
    };
    if (opts.patient) void nextFrame().then(load);
    else load();
  });
}

// ------------------------------------------------- cached, one at a time

/** Recent pictures, by object, step, state, size, page colour and bundle. */
const cache = new Map<string, Promise<HTMLImageElement | null>>();
const CACHE_MAX = 24;
let queue: Promise<unknown> = Promise.resolve();
let seq = 0;

/** A short fingerprint of a string (FNV-1a), so an edited bundle re-renders. */
function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${s.length}.${(h >>> 0).toString(36)}`;
}

/**
 * A picture of the object as it stands (saved step and state), for page
 * pictures that are asked for again and again (each slide sent to students,
 * agents looking at the page). One hidden frame at a time, since frames share
 * the board's main thread; a failed picture is not kept, so it is tried
 * again next time. `bg` is the page colour, `#rrggbb`.
 */
export function cachedObjectSnapshot(c: Controller, o: SnapObject, bg: string): Promise<HTMLImageElement | null> {
  const [, , w, h] = o.rect;
  const key = [o.id, o.step, o.state ?? "", Math.round(w), Math.round(h), bg, fingerprint(o.bundle)].join("|");
  const hit = cache.get(key);
  if (hit) return hit;
  const p = queue.then(() => snapshotObject(c, o, bg, `picture-${++seq}`));
  queue = p.catch(() => null);
  cache.set(key, p);
  p.then((img) => { if (!img) cache.delete(key); }, () => cache.delete(key));
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return p;
}

/**
 * A small picture for a page thumbnail, at its last step: the full slide, not
 * the empty start a build opens on. Takes its turn among the pictures above;
 * the caller keeps it (thumbPictures.ts) and queues one at a time, so a
 * long lesson never holds up a picture someone waits for.
 */
export function thumbSnapshot(c: Controller, o: SnapObject, bg: string, width: number, signal: AbortSignal): Promise<HTMLImageElement | null> {
  const p = queue.then(() => snapshotObject(c, o, bg, `thumb-${++seq}`, signal, { lastStep: true, scale: Math.max(0.25, Math.min(1, width / o.rect[2])) }));
  queue = p.catch(() => null);
  return p;
}
