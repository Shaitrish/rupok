// The native ink layer (Windows desktop app; Settings → About → Performance
// lab → Native ink).
//
// The browser shows a pen sample only in its next frame, after the GPU and
// the compositor have taken the previous one; filmed on an 86-inch board that
// was about 50 ms behind a native app, and the ink trailed the hand. With this
// layer on, the Windows app draws the stroke being written itself
// (apps/desktop/src/native_ink.rs): it reads the digitiser directly, on its
// own thread, and shows the ink in a transparent, click-through window over
// the board.
//
// The board stays in charge. It gets every sample as always, decides what a
// press is and builds the stroke; it only does not draw it wet. What this
// module does is announce a press that writes, pass on the browser's samples
// (they check the digitiser's, and stand in for them where the digitiser
// cannot be read: a mouse, an unknown board), and at pen-up have the native
// copy removed once the board's own stroke is on screen.
//
// A plain solid line: the pen and ballpoint styles in an opaque colour. Other
// styles, and a second hand writing at the same time, are drawn by the board.
// It fails safe: after any error the board draws wet ink itself again, and
// the layer is tried again a few times (a graphics driver that restarted, a
// computer that slept).

import { createSignal } from "solid-js";
import { isDesktop } from "./platform";
import { camera, color, pageIndex, pages, prefs, sizes, tool, width } from "./state";
import { brushOf } from "./brushes";
import { blockTrail } from "./wetInk";
import { clipOutPanel } from "./partner/rect";

export type NativeInkState = "unsupported" | "off" | "starting" | "ready" | "drawing" | "failed";

const windows = typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);
/** The Windows desktop app is the only place the layer exists. */
export const nativeInkAvailable = isDesktop && windows;

const [state, setState] = createSignal<NativeInkState>(nativeInkAvailable ? "off" : "unsupported");
export const nativeInkState = state;
const [failure, setFailure] = createSignal("");
/** Why the layer switched itself off, for Settings and the speed test. */
export const nativeInkFailure = failure;
const [source, setSource] = createSignal<"" | "digitiser" | "browser">("");
/** Where the last stroke's samples came from (the performance overlay). */
export const nativeInkSource = source;

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
let invoke: Invoke | null = null;
/** The pointer whose stroke the native layer is drawing. */
let active: { id: number; touch: boolean } | null = null;
let hideWet: (hidden: boolean) => void = () => {};
let strokeSeq = 0;
/** Settles when the layer has the stroke. */
let begun: Promise<unknown> = Promise.resolve();
/** Changes with every start and stop: a slow start that was overtaken ends quietly. */
let run = 0;
let retries = 0;
const MAX_RETRIES = 3;
const RETRY_MS = 3000;

const on = () => state() === "ready" || state() === "drawing";

/** The board draws its own wet ink again. */
function handBack() {
  active = null;
  hideWet(false);
  blockTrail(false);
}

function fail(e: unknown, of = run) {
  // A late answer from a layer that was switched off or replaced is no news.
  if (of !== run || (!on() && state() !== "starting")) return;
  const msg = String((e as any)?.message ?? e);
  console.warn("native ink switched off:", msg);
  run++;
  setFailure(msg);
  setState("failed");
  handBack();
  void invoke?.("native_ink_stop").catch(() => {});
  if (++retries > MAX_RETRIES) return;
  const now = run;
  setTimeout(() => {
    if (now === run && prefs().nativeWetInk) void start();
  }, RETRY_MS * retries);
}

async function start() {
  const me = ++run;
  setState("starting");
  try {
    invoke ??= (await import("@tauri-apps/api/core")).invoke as Invoke;
    // Switched off while waiting: another start call would make the layer anew.
    if (me !== run) return;
    // The layer's thread makes its graphics device: ready when it says so.
    for (let i = 0; !(await invoke("native_ink_start")); i++) {
      if (me !== run) return;
      if (i > 100) throw new Error("the ink layer did not get ready");
      await new Promise((r) => setTimeout(r, 50));
      if (me !== run) return;
    }
    if (me !== run) return;
    setFailure("");
    setState("ready");
  } catch (e) {
    fail(e, me);
  }
}

/** Start or stop the layer to match the setting. `setWetHidden` hides the
 * board's own wet stroke while the native layer shows it. */
export async function applyNativeInk(setWetHidden: (hidden: boolean) => void) {
  hideWet = setWetHidden;
  if (!nativeInkAvailable) return;
  if (prefs().nativeWetInk) {
    if (on() || state() === "starting") return;
    retries = 0;
    return start();
  }
  if (state() === "off") return;
  run++;
  handBack();
  setFailure("");
  setState("off");
  void invoke?.("native_ink_stop").catch(() => {});
}

/** What the layer can stand in for: a solid line, and no shape that snaps
 * into place under a pen held still. */
const fits = () =>
  tool() === "pen" && ["pen", "ballpoint"].includes(brushOf("pen")) && (color() & 0xff) === 0xff && prefs().smartShapes !== "hold";

/** A sample in pixels of the app's window. */
function sample(e: PointerEvent): number[] {
  const dpr = window.devicePixelRatio || 1;
  return [e.clientX * dpr, e.clientY * dpr, e.pressure, e.timeStamp];
}

/** A press went down at the board (`rect`: the board's client rect; `inks`:
 * its tool writes; `alone`: and the engine makes it ink, with no other hand
 * writing). When the native layer takes the stroke, the board hides its
 * own wet copy until `nativeInkUp`. */
export function nativeInkDown(e: PointerEvent, rect: DOMRect, inks: boolean, alone: boolean) {
  if (active) {
    // A second finger makes the first one's stroke a pinch, and a second
    // hand's ink needs the board's own wet layer: the board takes over. A
    // pen after its own hand is alone, and goes on below.
    if (!active.touch && !inks) return;
    nativeInkUp(active.id);
  }
  if (state() !== "ready" || !invoke || !alone || !fits()) return;
  const dpr = window.devicePixelRatio || 1;
  const [cx, cy, z] = camera();
  // Ink is kept on the page (engine/clip.rs): the native layer clips to it too.
  let clip = [rect.left, rect.top, rect.right, rect.bottom];
  const f = prefs().keepInkOnPage ? pages()[pageIndex()]?.frame : null;
  if (f) {
    clip = [
      Math.max(clip[0], rect.left + (0 - cx) * z), Math.max(clip[1], rect.top + (0 - cy) * z),
      Math.min(clip[2], rect.left + (f.w - cx) * z), Math.min(clip[3], rect.top + (f.h - cy) * z),
    ];
  }
  // Never over the partner panel's webview (partner/rect.ts).
  clip = clipOutPanel(clip);
  const c = color();
  const me = run;
  active = { id: e.pointerId, touch: e.pointerType === "touch" };
  hideWet(true);
  // The layer leads the pen itself: no OS trail on top of it.
  blockTrail(true);
  setState("drawing");
  begun = invoke("native_ink_begin", {
    stroke: {
      seq: ++strokeSeq,
      rgb: [(c >>> 24) & 255, (c >>> 16) & 255, (c >>> 8) & 255],
      clip: clip.map((v) => v * dpr),
      point: sample(e),
      view: [(rect.left - cx * z) * dpr, (rect.top - cy * z) * dpr, z * dpr],
      zoom: z,
      width: sizes().pen ?? width(),
      brush: brushOf("pen"),
      smoothing: prefs().smoothing,
      gamma: prefs().pressure,
      pen: e.pointerType === "pen",
    },
  }).catch((err) => fail(err, me));
}

/** Pen samples as the browser receives them (`pointerrawupdate`), not
 * waiting for a frame. */
export function nativeInkRaw(e: PointerEvent) {
  if (active?.id !== e.pointerId || !invoke) return;
  const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  const me = run;
  invoke("native_ink_points", { seq: strokeSeq, pts: (list.length ? list : [e]).flatMap(sample) }).catch((err) => fail(err, me));
}

/** The page moved under the pen (another hand pans, a wheel zooms): the
 * native ink stays where it was drawn, so the board takes the stroke. */
export function nativeInkMoved() {
  if (active) nativeInkUp(active.id);
}

/** The pen lifted (or the press was cancelled). The board draws the dry
 * stroke in its next frame; the native copy goes once that is on screen. */
export function nativeInkUp(pointerId: number) {
  if (active?.id !== pointerId) return;
  handBack();
  if (state() === "drawing") setState("ready");
  const seq = strokeSeq;
  const me = run;
  const taken = begun;
  // Two frames for the board's frame to be drawn and composited, and a
  // little more for a slow compositor: opaque ink over the same ink shows
  // nothing in between.
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => {
    // After its begin: each call is a request of its own, and an end that
    // overtook it would leave the ink on screen.
    void taken.then(() => (me === run ? invoke?.("native_ink_end", { seq }) : undefined)).then(
      (direct) => {
        if (me !== run) return;
        // A stroke went well: the next trouble gets all its retries.
        retries = 0;
        setSource(direct ? "digitiser" : "browser");
      },
      (err) => fail(err, me),
    );
  }, 40)));
}
