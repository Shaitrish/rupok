// Classroom touch gestures. A layer that sees touch pointers before the board
// engine does, classifies them, and either lets them through or consumes them:
//
//   duster       a fist, bunched fingers or a palm wiping the board erases like
//                a board duster (a thumb too, once it rubs); the eraser follows
//                the contact size
//   swipe        2 or 3 fingers flicked left / right: next / previous slide or step
//   flick        one finger, in Teach and the student view, when fingers don't draw
//   taps         two-finger tap undo, three-finger tap redo, two-finger double-tap fit
//   long-press   two fingers held still: the Smart Dock comes to that spot
//
// Detection works with and without contact size. Boards that report it
// (PointerEvent width/height, CSS px) get a fist or a palm from one large
// contact (palmSize × dusterNow), which erases as soon as it moves, and a
// thumb from a single contact clearly wider than the board's fingers, which
// erases once it rubs back and forth (also while fingers draw: a written
// letter is finger-sized). Boards that don't (most IR frames, Linux
// WebKitGTK; they report 0 or 1) get the hand from 4+ touches bunched
// together that move as one, from 2 or 3 touches close together (or a looser
// group: a flat palm) rubbing there and back, or from one touch scrubbing
// fast back and forth while fingers don't draw. Fingers that close or open
// (a grab, a pinch) are never the duster: they pan, zoom and move.
//
// Some boards (IR frames on Windows) send a fist not as a touch but as a pen:
// with the eraser end flagged, or like any pen. The eraser end is always the
// duster; a plain pen only once the calibration has learned how the hand
// differs from the teacher's own pen (PenHand). A pen is never guessed at.
//
// Touches the engine already has (a finger that started drawing or panning)
// are taken back with a cancel, and the camera returns to where the gesture
// began, so a recognised gesture leaves no stray ink or pan behind.
//
// No framework, state or wasm imports here: the recogniser is unit-tested with
// synthetic touch streams (apps/board/test/gestures.test.ts). GestureLayer.tsx
// wires it to the controller and draws the feedback.

// ------------------------------------------------------------------ config

/** One wiping pose measured by "Calibrate my board" (the side of a fist, a
 * flat hand), over the whole wipe. */
export interface WipeReading {
  /** Most touches at once. */
  contacts: number;
  /** Largest contact diameter, CSS px (0: not reported). */
  size: number;
  /** Largest distance of a touch from their centre, CSS px. */
  spread: number;
  /** The touches moved as one (true for a single touch). */
  together: boolean;
  /** The board sent (part of) the hand as a pen: its eraser end, or plain. */
  pen?: "eraser" | "pen";
}

/** How a hand the board sends as a plain pen is told from a real pen:
 * `any`, the teacher's own pen arrives as touch (or there is none), so every
 * pen is a hand; `size`, a pen contact at least `min` CSS px wide is. */
export type PenHand = { by: "any" } | { by: "size"; min: number };

/**
 * Work out PenHand from the calibration. `hand`: the contact sizes of the
 * wiping poses that came as a plain pen; `pen`: the teacher's own pen as the
 * board sends it, null when they use none, undefined when not measured.
 * Null when the two look alike: the hand then writes, like the pen.
 */
export function learnPenHand(hand: number[], pen: { type: "pen" | "touch"; size: number } | null | undefined): PenHand | null {
  if (!hand.length || pen === undefined) return null;
  if (pen === null || pen.type === "touch") return { by: "any" };
  const h = Math.min(...hand), p = Math.max(1, pen.size);
  return h >= p * 1.6 && h - p >= 8 ? { by: "size", min: Math.round(Math.sqrt(h * p)) } : null;
}

export interface GestureCalibration {
  /** Median contact diameter of one finger, CSS px (0: not reported). */
  finger: number;
  /** Largest contact diameter of a palm (the widest wiping pose), CSS px (0: not reported). */
  palm: number;
  /** Median contact diameter of a thumb pressed flat, CSS px (0 or absent: not measured). */
  thumb?: number;
  /** Most touches a wiping pose produced at once. */
  contacts: number;
  /** Largest distance of a wiping touch from their centre, CSS px. */
  spread: number;
  reportsSize: boolean;
  /** When it was measured (ms since the epoch). */
  at: number;
  /** The side of a closed fist wiped across (absent: an older calibration). */
  fist?: WipeReading;
  /** A flat open hand wiped across. */
  hand?: WipeReading;
  /** Which pens are really a hand (absent: only the eraser end). */
  penHand?: PenHand;
}

/** What a tap can do, with the words Settings shows. */
export const GESTURE_ACTIONS = [
  ["undo", "Undo"], ["redo", "Redo"], ["next", "Next slide"], ["prev", "Previous slide"], ["fit", "Fit the slide"],
  ["eraser", "Pen / eraser"], ["newPage", "New page"], ["dock", "Bring the dock"],
] as const;
export type GestureAction = (typeof GESTURE_ACTIONS)[number][0];
/** These change the lesson: never in the student view or a replay. */
const EDITS: readonly GestureAction[] = ["undo", "redo", "eraser", "newPage"];

export interface GestureConfig {
  /** Erase with a fist or palm (the duster). */
  palmErase: boolean;
  /** Contact diameter (CSS px) from which one touch counts as a thumb or a
   * palm. It must also be clearly wider than this board's fingers (learned,
   * or calibrated); a thumb-sized touch erases once it rubs, a touch twice
   * this wide (a palm) at once. */
  palmSize: number;
  /** Eraser radius relative to the contact (0.5–2). */
  eraserScale: number;
  /** Bunched fingers, a fist or a palm seen as several touches erase (boards
   * without contact size). */
  handCluster: boolean;
  /** One touch scrubbing fast back and forth erases, when fingers don't draw. */
  thumbScrub: boolean;
  /** Multi-finger swipe left / right: next / previous. */
  swipe: boolean;
  swipeFingers: 2 | 3;
  /** One-finger flick in Teach and the student view, when fingers don't draw. */
  flick: boolean;
  /** 0 (strict: long fast swipes only) … 1 (eager). */
  swipeSensitivity: number;
  /** A multi-finger swipe changes slides, or undoes (left) and redoes (right). */
  swipeDoes: "slides" | "undo";
  /** Two-finger tap on / off (the key predates `tap2`), and what it does. */
  tapUndo: boolean;
  tap2: GestureAction;
  /** Three-finger tap on / off, and what it does. */
  tapRedo: boolean;
  tap3: GestureAction;
  doubleTapFit: boolean;
  longPressDock: boolean;
  /** Bigger buttons, handles and switches everywhere. */
  largeTargets: boolean;
  /** A short hint the first time each gesture fires. */
  hints: boolean;
  calibration: GestureCalibration | null;
}

/** The palmSize default up to v0.2.6: wider than most thumbs on a big board. */
const OLD_PALM_SIZE = 40;

export const DEFAULT_GESTURES: GestureConfig = {
  palmErase: true,
  // A thumb pressed flat on a 65–86" board at usual scaling is 24–44 CSS px,
  // a fingertip 13–24 (1.3–1.8 CSS px per mm).
  palmSize: 28,
  eraserScale: 1,
  handCluster: true,
  thumbScrub: true,
  swipe: true,
  swipeFingers: 2,
  flick: true,
  swipeSensitivity: 0.5,
  swipeDoes: "slides",
  tapUndo: true,
  tap2: "undo",
  tapRedo: true,
  tap3: "redo",
  doubleTapFit: true,
  longPressDock: true,
  largeTargets: false,
  hints: true,
  calibration: null,
};

const BOOL_KEYS = [
  "palmErase", "handCluster", "thumbScrub", "swipe", "flick", "tapUndo", "tapRedo", "doubleTapFit",
  "longPressDock", "largeTargets", "hints",
] as const;
const NUM_KEYS: Record<"palmSize" | "eraserScale" | "swipeSensitivity", [number, number]> = {
  palmSize: [12, 200],
  eraserScale: [0.5, 2],
  swipeSensitivity: [0, 1],
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Keep what is valid of a stored or imported config; unknown keys and bad
 * values are dropped, numbers are clamped. Never throws. */
export function sanitizeGestures(raw: unknown): Partial<GestureConfig> {
  const out: Partial<GestureConfig> = {};
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  for (const k of BOOL_KEYS) if (typeof r[k] === "boolean") out[k] = r[k] as boolean;
  for (const [k, [lo, hi]] of Object.entries(NUM_KEYS) as [keyof typeof NUM_KEYS, [number, number]][]) {
    if (num(r[k])) out[k] = clamp(r[k] as number, lo, hi);
  }
  if (r.swipeFingers === 2 || r.swipeFingers === 3) out.swipeFingers = r.swipeFingers;
  if (r.swipeDoes === "slides" || r.swipeDoes === "undo") out.swipeDoes = r.swipeDoes;
  for (const k of ["tap2", "tap3"] as const) {
    const a = GESTURE_ACTIONS.find(([id]) => id === r[k]);
    if (a) out[k] = a[0];
  }
  const c = r.calibration as Record<string, unknown> | null | undefined;
  if (c === null) out.calibration = null;
  else if (c && typeof c === "object" && num(c.finger) && num(c.palm)) {
    const cal: GestureCalibration = {
      finger: clamp(c.finger as number, 0, 400),
      palm: clamp(c.palm as number, 0, 800),
      ...(num(c.thumb) ? { thumb: clamp(c.thumb as number, 0, 400) } : {}),
      contacts: num(c.contacts) ? clamp(Math.round(c.contacts as number), 0, 20) : 0,
      spread: num(c.spread) ? clamp(c.spread as number, 0, 800) : 0,
      reportsSize: c.reportsSize === true,
      at: num(c.at) ? (c.at as number) : 0,
    };
    for (const k of ["fist", "hand"] as const) {
      const w = sanitizeWipe(c[k]);
      if (w) cal[k] = w;
    }
    const ph = c.penHand as Record<string, unknown> | undefined;
    if (ph?.by === "any") cal.penHand = { by: "any" };
    else if (ph?.by === "size" && num(ph.min)) cal.penHand = { by: "size", min: clamp(ph.min, 4, 800) };
    out.calibration = cal;
  }
  return out;
}

/** A stored wiping pose, or undefined when it isn't one. */
function sanitizeWipe(raw: unknown): WipeReading | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const w = raw as Record<string, unknown>;
  if (!num(w.contacts)) return undefined;
  return {
    contacts: clamp(Math.round(w.contacts), 0, 20),
    size: num(w.size) ? clamp(w.size, 0, 800) : 0,
    spread: num(w.spread) ? clamp(w.spread, 0, 800) : 0,
    together: w.together === true,
    ...(w.pen === "eraser" || w.pen === "pen" ? { pen: w.pen } : {}),
  };
}

/** Stored with the config (`v`) since the thumb duster; older ones are migrated. */
export const GESTURES_VERSION = 2;

/**
 * Bring a config stored by an older version up to date (before sanitizing).
 * Up to v0.2.6 the whole config was stored, so the old palmSize default (40
 * px, wider than most thumbs) was saved as if chosen: a stored 40 without a
 * calibration is that default and goes. A calibration from before the thumb
 * step set the threshold halfway to the palm; it is worked out again from the
 * same finger and palm, nearer the finger, so a thumb erases.
 */
export function migrateGestures(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const r = { ...(raw as Record<string, unknown>) };
  if (num(r.v) && r.v >= GESTURES_VERSION) return r;
  const c = r.calibration as Record<string, unknown> | null | undefined;
  if (!c || typeof c !== "object") {
    if (r.palmSize === OLD_PALM_SIZE) delete r.palmSize;
    return r;
  }
  if (!("thumb" in c) && c.reportsSize === true && num(c.finger) && num(c.palm)) {
    const again = calibrate(
      { size: c.finger as number },
      { size: c.palm as number, contacts: num(c.contacts) ? c.contacts : 0, spread: num(c.spread) ? c.spread : 0 },
      num(c.at) ? c.at : 0,
    );
    const thr = again.patch.palmSize;
    if (thr !== undefined) r.palmSize = num(r.palmSize) ? Math.min(r.palmSize, thr) : thr;
    r.calibration = { ...c, thumb: 0 };
  }
  return r;
}

export function resolveGestures(raw: unknown): GestureConfig {
  return { ...DEFAULT_GESTURES, ...sanitizeGestures(raw) };
}

/** Thresholds derived from the config. Distances in CSS px, times in ms. */
export function thresholds(c: GestureConfig) {
  const s = clamp(c.swipeSensitivity, 0, 1);
  // Geometric interpolation: strict at 0, eager at 1.
  const ease = (strict: number, eager: number) => strict * Math.pow(eager / strict, s);
  // An arm on a big board is slower than a thumb on a phone.
  const swipeVelocity = ease(1.2, 0.2); // px/ms over the motion (≈0.5 at 0.5)
  const swipeDistance = ease(200, 50); // px (100 at 0.5)
  const spread = c.calibration?.spread ?? 0;
  return {
    swipeVelocity,
    swipeDistance,
    flickVelocity: swipeVelocity * 1.15,
    flickDistance: swipeDistance * 1.2,
    /** tan of the largest angle from horizontal a swipe may have (30°). */
    swipeSlope: Math.tan((30 * Math.PI) / 180),
    swipeMaxMs: 900,
    /** A touch that never gets this far from where it landed is "still"
     * (taps, long-press). Sized for a smartboard: a tap there is a whole arm,
     * and the frame's jitter moves a resting finger a few px each report. */
    slop: 28,
    tapMaxMs: 500,
    /** Fingers of a multi-finger tap land within this of each other. */
    tapStagger: 250,
    doubleTapMs: 450,
    longPressMs: 650,
    /** Hand cluster: touches within this distance of their centre. */
    clusterRadius: spread > 0 ? clamp(spread * 1.5, 90, 320) : 170,
    clusterMin: 3,
    /** Two touches this close (CSS px) rubbing back and forth are a palm. */
    pairGap: 110,
    pairReversals: 2,
    pairTravel: 60,
    /** How far a bunched cluster moves, as one, before it erases. */
    clusterTravel: 18,
    /** Writing tools: how far a hand (or a thumb-wide touch) wipes before it
     * erases, with no rub needed. A swipe needs swipeDistance, so this wins. */
    wipeTravel: 30,
    /** A contact at least this many times palmSize wide is a fist or a palm:
     * the duster at touch-down. A narrower one (a thumb) must rub first. */
    dusterNow: 2,
    /** 4+ touches all within this of their centre are bunched fingers, or a
     * fist the board sees as several touches: the duster as soon as they
     * move. Fingers of a grab are further apart on a big board. */
    dusterSpread: 60,
    /** Touches that stray this far from how the others move are closing or
     * opening (a grab, a pinch): no duster until every touch has lifted. */
    grabSlack: 24,
    scrubAmplitude: 22,
    scrubReversals: 3,
    scrubWindow: 900,
    scrubTravel: 120,
    /** A thumb-sized touch erases once it rubs: this many reversals within
     * scrubWindow and this much travel (a written line never reverses). */
    thumbReversals: 2,
    thumbTravel: 60,
    /** A palm erases once it has moved this far (a resting hand doesn't). */
    armTravel: 10,
    /** Smallest eraser radius: even a thumb rubs out a duster's width. */
    minRadius: 22,
    maxRadius: 200,
    /** Widths at or below this mean "the board does not report size". */
    sizeFloor: 3,
    /** After the pen lifts, palm-sized contacts are the writing hand. */
    penGraceMs: 500,
    /** A pen with no event for this long has lifted (its pointerup went
     * elsewhere, e.g. to a menu off the board). */
    penStaleMs: 4000,
  };
}

// ------------------------------------------------------------------ calibration

/** Turn the "Calibrate my board" measurements (a finger, the wiping poses,
 * a thumb) into settings. `thumb` is optional: 0 or absent, not measured.
 * `wipes` (the side of a fist, a flat hand) are stored too; the palm the
 * thresholds use is the widest and busiest of them and `held`. */
export function calibrate(
  finger: { size: number },
  held: { size: number; contacts: number; spread: number },
  now = Date.now(),
  thumb: { size: number } = { size: 0 },
  wipes: { fist?: WipeReading; hand?: WipeReading; penHand?: PenHand | null } = {},
): { patch: Partial<GestureConfig>; reportsSize: boolean; message: string } {
  const poses = [wipes.fist, wipes.hand].filter((w): w is WipeReading => !!w);
  const palm = {
    size: Math.max(held.size, ...poses.map((w) => w.size)),
    contacts: Math.max(held.contacts, ...poses.map((w) => w.contacts)),
    spread: Math.max(held.spread, ...poses.map((w) => w.spread)),
  };
  const f = finger.size > 3 ? Math.round(finger.size) : 0;
  const p = palm.size > 3 ? Math.round(palm.size) : 0;
  const t = thumb.size > 3 ? Math.round(thumb.size) : 0;
  const reportsSize = f > 0 && p > 0 && p >= f * 1.5 && p - f >= 12;
  const wipe = (w: WipeReading): WipeReading => ({
    contacts: w.contacts, size: w.size > 3 ? Math.round(w.size) : 0, spread: Math.round(w.spread), together: w.together,
    ...(w.pen ? { pen: w.pen } : {}),
  });
  const calibration: GestureCalibration = {
    finger: f, palm: p, thumb: t, contacts: palm.contacts, spread: Math.round(palm.spread), reportsSize, at: now,
    ...(wipes.fist ? { fist: wipe(wipes.fist) } : {}),
    ...(wipes.hand ? { hand: wipe(wipes.hand) } : {}),
    ...(wipes.penHand ? { penHand: wipes.penHand } : {}),
  };
  if (reportsSize) {
    // A thumb the board sees clearly wider than a finger: between the two.
    if (t >= f * 1.3 && t - f >= 6) {
      const thr = Math.round(clamp(Math.sqrt(f * t), f * 1.2, t * 0.85));
      return {
        reportsSize,
        patch: { palmErase: true, palmSize: thr, calibration },
        message: `Your board reports touch size: a finger is about ${f} px, your thumb ${t} px and your palm ${p} px. Wipe with your fist or palm to erase; your thumb erases once it rubs back and forth (touches wider than ${thr} px).`,
      };
    }
    // No thumb reading (or one like a finger): just above the finger, so a
    // thumb or the side of a hand still counts; a rub is what makes a
    // thumb-sized touch erase.
    const thr = Math.round(clamp(f * 1.5, f + 6, p * 0.6));
    const thumbNote = t
      ? ` Your thumb (${t} px) looks like a finger to this board, so rub with your palm or the side of your hand.`
      : "";
    return {
      reportsSize,
      patch: { palmErase: true, palmSize: thr, calibration },
      message: `Your board reports touch size: a finger is about ${f} px and your palm about ${p} px. Wipe with your fist or palm to erase; touches wider than ${thr} px erase when they rub.${thumbNote}`,
    };
  }
  if (palm.contacts >= 3) {
    return {
      reportsSize,
      patch: { palmErase: true, handCluster: true, calibration },
      message: `Your board does not report touch size, using hand-cluster detection: your palm showed as ${palm.contacts} touches, so bunched fingers or a fist wiped across the board, or 3 or more touches close together that rub, will erase.`,
    };
  }
  return {
    reportsSize,
    patch: { palmErase: true, handCluster: true, thumbScrub: true, calibration },
    message: `Your board does not report touch size, using hand-cluster detection. Your palm showed as ${palm.contacts === 2 ? "2 touches" : "one touch"}, so it can't tell a thumb or palm from a finger: rub quickly back and forth to erase when fingers don't draw (Finger touches: Pan & zoom), or use the Eraser tool (E).`,
  };
}

// ------------------------------------------------------------------ recogniser

export type GestureId = "palm" | "swipe" | "flick" | "tapUndo" | "tapRedo" | "doubleTapFit" | "longPressDock";

/** What one finger does on the board right now. */
export type FingerRole = "draw" | "select" | "pan";

export type Feedback =
  | { kind: "palm"; x: number; y: number; r: number }
  | { kind: "palm-end"; erased: number }
  | { kind: "swipe"; dir: 1 | -1; progress: number; valid: boolean }
  | { kind: "swipe-end"; dir: 1 | -1; committed: boolean }
  | { kind: "fired"; gesture: GestureId; x: number; y: number };

export interface GestureHost {
  oneFinger(): FingerRole;
  /** A writing tool is on (pen, highlighter, shapes, text, magic pen, eraser):
   * two fingers neither pan nor zoom there, so a hand moving as one wipes. */
  writing?(): boolean;
  /** "prepare" | "teach" | "view" */
  mode(): string;
  /** The document can be edited (not the student view, not replaying). */
  canEdit(): boolean;
  /** Take a pointer the engine already has back from it. */
  cancel(id: number): void;
  camera(): number[];
  setCamera(c: number[]): void;
  /** Erase strokes under a circle swept from (x0, y0) to (x1, y1), board px. */
  erase(x0: number, y0: number, x1: number, y1: number, r: number): number;
  /** Commit the palm erase as one undo step; returns strokes erased. */
  eraseEnd(): number;
  /** Do what a gesture is set to; (x, y) is where the fingers were, board px. */
  act(action: GestureAction, x: number, y: number): void;
  feedback(f: Feedback): void;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(id: unknown): void;
}

export interface GPointer {
  id: number;
  type: string; // "touch" | "pen" | "mouse"
  /** Board-local CSS px. */
  x: number;
  y: number;
  /** Event time, ms. */
  t: number;
  /** Contact size, CSS px (PointerEvent.width / height). */
  w: number;
  h: number;
  /** The engine sees this event unless it is consumed. */
  board: boolean;
  /** A pen's eraser end (how some boards send a fist). */
  eraser?: boolean;
}

export type Verdict = "pass" | "consume";
type Phase = "idle" | "pending" | "palm" | "swipe" | "done" | "blocked";

interface Axis {
  ext: number;
  dir: number;
}

interface Track {
  id: number;
  x0: number; y0: number; t0: number;
  x: number; y: number; t: number;
  /** Where it was when the last touch landed (`drift`). */
  gx: number; gy: number;
  /** Its last move. */
  sx: number; sy: number;
  /** Last position used for erasing. */
  ex: number; ey: number;
  size: number;
  maxSize: number;
  /** A hand the board sends as a pen: the duster, whatever its size. */
  hand: boolean;
  /** The engine has seen its pointerdown. */
  passed: boolean;
  /** Ours: the engine never sees (or no longer sees) this pointer. */
  claimed: boolean;
  travel: number;
  /** The furthest it got from where it landed. Unlike `travel`, jitter does not add up. */
  reach: number;
  /** Time it first moved beyond the slop (start of motion). */
  tm: number;
  path: number[]; // x, y pairs, capped
  ax: Axis; ay: Axis;
  reversals: number[];
}

interface PalmState {
  how: "size" | "cluster" | "scrub";
  armed: boolean;
  erased: number;
  /** Cluster: last centre and how many touches it was made of. */
  cx: number; cy: number; n: number;
  r: number;
}

const PATH_CAP = 96;

export class GestureRecognizer {
  private tracks = new Map<number, Track>();
  private phase: Phase = "idle";
  private sessionCam: number[] | null = null;
  private sessionT0 = 0;
  private maxTouches = 0;
  /** The touches closed or opened (a grab, a pinch): no duster this session. */
  private grab = false;
  private downTimes: number[] = [];
  private lifted: Track[] = [];
  private pens = new Set<number>();
  private lastPenUp = -Infinity;
  private lastPenEvent = -Infinity;
  private palm: PalmState | null = null;
  private swipe: { dir: 1 | -1; flick: boolean; valid: boolean } | null = null;
  private longPress: unknown = null;
  private tapTimer: unknown = null;
  private lastTapEnd = -Infinity;
  /** Contact sizes of ordinary fingers (at touch-down), for "palm = much bigger than a finger". */
  private fingerSizes: number[] = [];
  private host: GestureHost;
  private config: () => GestureConfig;

  constructor(host: GestureHost, config: () => GestureConfig) {
    this.host = host;
    this.config = config;
  }

  /** A pointer this recogniser is tracking (it wants all of its events). */
  tracking(id: number): boolean {
    return this.tracks.has(id) || this.pens.has(id);
  }

  /** True while a gesture owns the touches (palm erase, swipe…). */
  get active(): boolean {
    return this.phase === "palm" || this.phase === "swipe" || this.phase === "done";
  }

  get state(): Phase {
    return this.phase;
  }

  handle(kind: "down" | "move" | "up" | "cancel", p: GPointer): Verdict {
    if (p.type === "pen" && !this.tracks.has(p.id)) {
      // Frames may settle on "eraser" (or the hand's size) a moment after it lands.
      const late = kind === "move" && this.pens.has(p.id);
      if (!(kind === "down" || late) || !this.penIsHand(p)) return this.pen(kind, p);
      if (late) {
        this.pens.delete(p.id);
        this.host.cancel(p.id); // the ink it began
      }
      return this.down(p, true);
    }
    if (p.type === "pen") p = { ...p, type: "touch" };
    if (p.type !== "touch") return "pass";
    if (kind === "down") return this.down(p);
    if (kind === "move") return this.move(p);
    return this.up(p, kind === "cancel");
  }

  /** Forget everything (e.g. calibration took over the screen). */
  reset() {
    if (this.phase === "palm") this.endPalm();
    this.clearLongPress();
    this.tracks.clear();
    this.endSession();
  }

  // ----------------------------------------------------------- pen

  private pen(kind: string, p: GPointer): Verdict {
    this.lastPenEvent = p.t;
    if (kind === "down") {
      this.pens.add(p.id);
      // The pen wins: it ends a palm erase, a swipe or a pending gesture.
      if (this.phase === "palm") {
        this.endPalm();
        this.phase = "done";
      } else if (this.phase === "swipe") {
        this.endSwipe(false);
        this.phase = "done";
      } else if (this.phase === "pending") {
        this.phase = "blocked";
      }
      this.clearLongPress();
    } else if (kind === "up" || kind === "cancel") {
      if (this.pens.delete(p.id)) this.lastPenUp = p.t;
    }
    return "pass";
  }

  /** A pen that is really a hand: the eraser end, or what the calibration learned. */
  private penIsHand(p: GPointer): boolean {
    if (!this.host.canEdit()) return false;
    if (p.eraser) return true;
    const cfg = this.config();
    const h = cfg.palmErase ? cfg.calibration?.penHand : undefined;
    return !!h && (h.by === "any" || this.sizeOf(p) >= h.min);
  }

  private penBusy(t: number): boolean {
    const th = thresholds(this.config());
    if (this.pens.size && t - this.lastPenEvent > th.penStaleMs) {
      // Its pointerup never reached the board: it lifted long ago.
      this.pens.clear();
      this.lastPenUp = this.lastPenEvent;
    }
    return this.pens.size > 0 || t - this.lastPenUp < th.penGraceMs;
  }

  // ----------------------------------------------------------- touch

  private down(p: GPointer, hand = false): Verdict {
    const cfg = this.config();
    if (this.tracks.size === 0) this.startSession(p);
    const size = this.sizeOf(p);
    const tr: Track = {
      id: p.id, x0: p.x, y0: p.y, t0: p.t, x: p.x, y: p.y, t: p.t, gx: p.x, gy: p.y, sx: 0, sy: 0, ex: p.x, ey: p.y,
      size, maxSize: size, hand, passed: false, claimed: false, travel: 0, reach: 0, tm: Infinity, path: [p.x, p.y],
      ax: { ext: p.x, dir: 0 }, ay: { ext: p.y, dir: 0 }, reversals: [],
    };
    this.tracks.set(p.id, tr);
    for (const o of this.tracks.values()) { o.gx = o.x; o.gy = o.y; }
    this.downTimes.push(p.t);
    this.maxTouches = Math.max(this.maxTouches, this.tracks.size);

    // While writing, a palm-sized contact is the writing hand: ignore it.
    if (this.penBusy(p.t)) {
      if (this.phase === "pending") this.phase = "blocked";
      if (this.palmSized(tr)) {
        tr.claimed = true;
        return "consume";
      }
    }
    // The rest of a flat hand whose first contact looked like a pen.
    if (hand && this.phase === "blocked") this.phase = "pending";
    switch (this.phase) {
      case "palm": {
        tr.claimed = true;
        if (this.palm) this.palm.n = -1; // the cluster changed: no jump
        return "consume";
      }
      case "swipe":
      case "done":
        tr.claimed = true;
        return "consume";
      case "blocked":
        tr.passed = p.board;
        return "pass";
      default:
        break;
    }
    // A fist or a palm: the duster shows at touch-down, under the hand.
    if (this.palmAllowed(p.t, tr) && this.sizeClass(tr) === "now") {
      this.enterPalm("size");
      return "consume";
    }
    tr.passed = p.board;
    this.clearLongPress();
    if (this.tracks.size === 2 && this.maxTouches === 2 && cfg.longPressDock) {
      const th = thresholds(cfg);
      this.longPress = this.host.setTimer(() => this.fireLongPress(), th.longPressMs);
    }
    return "pass";
  }

  private move(p: GPointer): Verdict {
    const tr = this.tracks.get(p.id);
    if (!tr) return "pass";
    this.update(tr, p);
    switch (this.phase) {
      case "palm":
        this.palmMove(tr);
        return "consume";
      case "swipe":
        this.swipeMove();
        return "consume";
      case "done":
        return "consume";
      case "blocked":
        if (this.rescued(tr, p.t)) {
          this.enterPalm("size");
          return "consume";
        }
        return tr.claimed ? "consume" : "pass";
      default:
        break;
    }
    if (tr.claimed) return "consume";
    const cfg = this.config();
    const th = thresholds(cfg);
    if (tr.reach > th.slop) this.clearLongPress();
    if (this.penBusy(p.t)) {
      this.phase = "blocked";
      return "pass";
    }
    if (!this.grab && this.tracks.size > 1) {
      const { dev, step } = this.drift();
      if (dev > th.grabSlack + step) this.grab = true;
    }
    const palmOk = this.palmAllowed(p.t);
    const size = palmOk ? this.sizeClass(tr) : null;
    if (size === "now") {
      this.enterPalm("size");
      return "consume";
    }
    const sw = this.swipeCandidate(p.t);
    if (sw) {
      this.enterSwipe(sw.dir, sw.flick);
      return "consume";
    }
    // A thumb (wider than a finger, not a palm) that rubs back and forth,
    // alone: the thumb of a grab or a pinch moves in and out too.
    // Also while fingers draw: a written line or letter is finger-sized.
    if (size === "rub" && this.maxTouches === 1 && (this.rubs(tr, p.t, th.thumbReversals, th.thumbTravel) || (this.host.writing?.() && tr.reach >= th.wipeTravel))) {
      this.enterPalm("size");
      return "consume";
    }
    if (palmOk && cfg.handCluster && this.clusterHit(p.t)) {
      this.enterPalm("cluster");
      return "consume";
    }
    if (palmOk && cfg.thumbScrub && this.tracks.size === 1 && this.maxTouches === 1 && this.host.oneFinger() === "pan" && this.scrubHit(tr, p.t)) {
      this.enterPalm("scrub");
      return "consume";
    }
    return "pass";
  }

  private up(p: GPointer, cancelled: boolean): Verdict {
    const tr = this.tracks.get(p.id);
    if (!tr) return "pass";
    this.tracks.delete(p.id);
    this.lifted.push(tr);
    this.clearLongPress();
    const verdict: Verdict = tr.claimed ? "consume" : "pass";
    if (this.phase === "palm") {
      if (this.palm) this.palm.n = -1;
      if (this.tracks.size === 0) {
        this.endPalm();
        this.phase = "done";
      }
    } else if (this.phase === "swipe") {
      if (this.tracks.size === 0) this.endSwipe(!cancelled && !!this.swipe?.valid);
    } else if (this.phase === "pending" && this.tracks.size === 0 && !cancelled) {
      this.maybeTap(p.t);
    }
    if (this.tracks.size === 0) {
      this.learnFingerSizes();
      this.endSession();
    }
    return verdict;
  }

  // ----------------------------------------------------------- session

  private startSession(p: GPointer) {
    this.phase = "pending";
    this.sessionCam = this.host.camera();
    this.sessionT0 = p.t;
    this.maxTouches = 0;
    this.grab = false;
    this.downTimes = [];
    this.lifted = [];
    this.palm = null;
    this.swipe = null;
  }

  private endSession() {
    this.phase = "idle";
    this.sessionCam = null;
    this.palm = null;
    this.swipe = null;
  }

  private sizeOf(p: GPointer): number {
    const s = Math.max(p.w || 0, p.h || 0);
    return s > thresholds(this.config()).sizeFloor ? s : 0;
  }

  private update(tr: Track, p: GPointer) {
    const th = thresholds(this.config());
    const d = Math.hypot(p.x - tr.x, p.y - tr.y);
    tr.travel += d;
    tr.reach = Math.max(tr.reach, Math.hypot(p.x - tr.x0, p.y - tr.y0));
    tr.sx = p.x - tr.x;
    tr.sy = p.y - tr.y;
    if (tr.tm === Infinity && Math.hypot(p.x - tr.x0, p.y - tr.y0) > 8) tr.tm = tr.t;
    tr.x = p.x;
    tr.y = p.y;
    tr.t = p.t;
    const size = this.sizeOf(p);
    if (size) {
      // Light smoothing: contact sizes jitter frame to frame.
      tr.size = tr.size ? tr.size * 0.5 + size * 0.5 : size;
      tr.maxSize = Math.max(tr.maxSize, size);
    }
    tr.path.push(p.x, p.y);
    if (tr.path.length > PATH_CAP * 2) tr.path.splice(0, tr.path.length - PATH_CAP * 2);
    for (const [ax, v] of [[tr.ax, p.x], [tr.ay, p.y]] as [Axis, number][]) {
      const delta = v - ax.ext;
      if (ax.dir === 0) {
        if (Math.abs(delta) >= th.scrubAmplitude) {
          ax.dir = Math.sign(delta);
          ax.ext = v;
        }
      } else if (delta * ax.dir > 0) {
        ax.ext = v;
      } else if (Math.abs(delta) >= th.scrubAmplitude) {
        ax.dir = -ax.dir;
        ax.ext = v;
        tr.reversals.push(p.t);
      }
    }
  }

  // ----------------------------------------------------------- palm

  private palmAllowed(t: number, tr?: Track): boolean {
    const cfg = this.config();
    return (cfg.palmErase || !!tr?.hand) && this.host.canEdit() && !this.penBusy(t);
  }

  /** At least palmSize wide (palm rejection while writing: no finger comparison). */
  private palmSized(tr: Track): boolean {
    if (tr.hand) return true;
    const cfg = this.config();
    const size = Math.max(tr.size, tr.maxSize * 0.85);
    if (!size || size < cfg.palmSize) return false;
    return !(cfg.calibration && !cfg.calibration.reportsSize);
  }

  /** What a touch is by its contact size: "now" (a fist or a palm) erases as
   * soon as it moves; "rub" (a thumb-sized touch) erases once it rubs back
   * and forth; null is a finger (or the board reports no size). */
  private sizeClass(tr: Track): "now" | "rub" | null {
    if (tr.hand) return "now";
    if (!this.palmSized(tr)) return null;
    const cfg = this.config();
    const size = Math.max(tr.size, tr.maxSize * 0.85);
    // Never asks for more than the palm this board measured.
    let duster = cfg.palmSize * thresholds(cfg).dusterNow;
    const cal = cfg.calibration;
    if (cal?.reportsSize && cal.palm) duster = Math.min(duster, cal.palm * 0.8);
    const typical = this.typicalFinger();
    if (size >= Math.max(duster, typical * 1.6)) return "now";
    // No finger seen yet (nor calibrated): the board may report one size for
    // every touch, so anything palmSize wide may still be the duster.
    return !typical || size >= typical * 1.3 ? "rub" : null;
  }

  /** The touch rubs back and forth: `reversals` within scrubWindow, after
   * `since`, and `travel` px in all. */
  private rubs(tr: Track, t: number, reversals: number, travel: number, since = -Infinity): boolean {
    const th = thresholds(this.config());
    const recent = tr.reversals.filter((r) => t - r <= th.scrubWindow && r > since).length;
    return recent >= reversals && tr.travel >= travel;
  }

  /** Palm rejection held back a thumb or palm that landed just after the pen
   * lifted (the writing hand, maybe). Once the writing pause is over and it
   * rubs on purpose, it is the duster after all. */
  private rescued(tr: Track, t: number): boolean {
    if (this.tracks.size !== 1 || !this.palmAllowed(t, tr) || !this.palmSized(tr)) return false;
    const th = thresholds(this.config());
    if (!this.rubs(tr, t, th.scrubReversals, th.thumbTravel, this.lastPenUp + th.penGraceMs)) return false;
    // Erase from here on, not where the hand rested while writing.
    tr.path = [tr.x, tr.y];
    tr.ex = tr.x;
    tr.ey = tr.y;
    return true;
  }

  private typicalFinger(): number {
    if (this.fingerSizes.length < 3) return this.config().calibration?.finger ?? 0;
    const s = [...this.fingerSizes].sort((a, b) => a - b);
    return s[s.length >> 1];
  }

  private learnFingerSizes() {
    if (this.phase === "palm" || this.phase === "done" || this.phase === "blocked") return;
    for (const tr of this.lifted) {
      const s = tr.size || tr.maxSize;
      if (s && !tr.claimed) this.fingerSizes.push(s);
    }
    if (this.fingerSizes.length > 24) this.fingerSizes.splice(0, this.fingerSizes.length - 24);
  }

  private centre(): { x: number; y: number; spread: number } {
    let x = 0, y = 0;
    const n = this.tracks.size || 1;
    for (const t of this.tracks.values()) { x += t.x; y += t.y; }
    x /= n; y /= n;
    let spread = 0;
    for (const t of this.tracks.values()) spread = Math.max(spread, Math.hypot(t.x - x, t.y - y));
    return { x, y, spread };
  }

  /** How the touches moved since the last one landed: `mean`, how far as
   * one; `dev`, how far the one that strayed most is from that; `step`, the
   * longest last move (touches report one after another, so `dev` is off by
   * up to this while they all move). */
  // ponytail: a touch that stopped keeps its last `step`, so a grab after a
  // fast move latches a little late; time-stamp the steps if that shows.
  private drift(): { mean: number; dev: number; step: number } {
    const ts = [...this.tracks.values()];
    const n = ts.length || 1;
    let mx = 0, my = 0, step = 0, dev = 0;
    for (const t of ts) { mx += t.x - t.gx; my += t.y - t.gy; step = Math.max(step, Math.hypot(t.sx, t.sy)); }
    mx /= n; my /= n;
    for (const t of ts) dev = Math.max(dev, Math.hypot(t.x - t.gx - mx, t.y - t.gy - my));
    return { mean: Math.hypot(mx, my), dev, step };
  }

  /** No two touches going opposite ways: a hand rubs as one, a pinch closes
   * and opens. */
  private together(): boolean {
    const ts = [...this.tracks.values()];
    for (const a of ts) {
      for (const b of ts) {
        if (a.ax.dir * b.ax.dir < 0 || a.ay.dir * b.ay.dir < 0) return false;
        // Their last moves too: the direction above trails a turn by
        // scrubAmplitude, and touches report one after another.
        if (a.sx * b.sx + a.sy * b.sy < -4) return false;
      }
    }
    return true;
  }

  /** The hand as several touches: bunched fingers, a fist, a palm. */
  // ponytail: a board with no touch size can't tell a flat palm from spread
  // fingers that pan, so a loose group erases only once it rubs there and
  // back; a noisy frame whose palm contacts jump apart reads as a grab until
  // the hand lifts. Per-board tuning (calibration) if either bites.
  private clusterHit(t: number): boolean {
    const th = thresholds(this.config());
    const n = this.tracks.size;
    if (this.grab) return false;
    if (n >= 2 && this.host.writing?.() && this.wipeHit()) return true;
    if (n === 2 && this.maxTouches === 2) return this.pairRub(t);
    if (n < th.clusterMin) return false;
    const { spread } = this.centre();
    if (spread > th.clusterRadius) return false;
    if (n >= 4 && spread <= th.dusterSpread) return this.drift().mean >= th.clusterTravel;
    // Three touches, or fingers apart: a swipe, a pan, or a hand that wipes.
    let reversed = 0;
    for (const tr of this.tracks.values()) if (tr.reversals.some((r) => t - r <= th.scrubWindow)) reversed++;
    return reversed * 2 >= n && this.together();
  }

  /** Writing tools: the side of a fist or a flat hand wiping across once, seen
   * as 2+ touches close together moving the same way. A writing finger with
   * a resting knuckle is a grab (one moves, one doesn't), never this. */
  private wipeHit(): boolean {
    const th = thresholds(this.config());
    if (this.centre().spread > th.clusterRadius || !this.together()) return false;
    // Every touch moves: a resting knuckle beside a writing finger doesn't.
    for (const t of this.tracks.values()) if (Math.hypot(t.x - t.gx, t.y - t.gy) < th.wipeTravel * 0.6) return false;
    return this.drift().mean >= th.wipeTravel;
  }

  /** Two touches close together rubbing back and forth: a palm the board
   * reports as two contacts. A pinch or a two-finger swipe never does. */
  private pairRub(t: number): boolean {
    const th = thresholds(this.config());
    const [a, b] = [...this.tracks.values()];
    if (Math.hypot(a.x - b.x, a.y - b.y) > th.pairGap) return false;
    const recent = (tr: Track) => tr.reversals.filter((r) => t - r <= th.scrubWindow).length;
    if (recent(a) + recent(b) < th.pairReversals || !recent(a) || !recent(b)) return false;
    return (a.travel + b.travel) / 2 >= th.pairTravel && this.together();
  }

  private scrubHit(tr: Track, t: number): boolean {
    const th = thresholds(this.config());
    return this.rubs(tr, t, th.scrubReversals, th.scrubTravel);
  }

  private claimAll() {
    for (const tr of this.tracks.values()) {
      if (tr.passed && !tr.claimed) this.host.cancel(tr.id);
      tr.claimed = true;
    }
    this.restoreCamera();
  }

  /** Undo any pan or pinch the engine did before we knew what the touch was. */
  private restoreCamera() {
    if (!this.sessionCam) return;
    const now = this.host.camera();
    if (now.some((v, i) => Math.abs(v - this.sessionCam![i]) > 1e-4)) this.host.setCamera(this.sessionCam);
  }

  private enterPalm(how: PalmState["how"]) {
    this.clearLongPress();
    this.claimAll();
    this.phase = "palm";
    const c = this.centre();
    this.palm = { how, armed: false, erased: 0, cx: c.x, cy: c.y, n: this.tracks.size, r: this.radius(how) };
    this.maybeArm();
    this.showPalm();
  }

  /** Eraser radius, board px. */
  private radius(how: PalmState["how"], tr?: Track): number {
    const cfg = this.config();
    const th = thresholds(cfg);
    let r: number;
    if (how === "cluster") {
      r = this.centre().spread + 28;
      r = Math.max(r, 44);
    } else if (how === "scrub") {
      r = Math.max(30, ((tr?.size || 0) / 2) * 1.4);
    } else {
      const s = tr ? tr.size || tr.maxSize : Math.max(0, ...[...this.tracks.values()].map((t) => t.size || t.maxSize));
      r = s / 2;
      // A hand sent as a pen rarely has a size: a duster's width.
      if (tr ? tr.hand : [...this.tracks.values()].some((t) => t.hand)) r = Math.max(r, 44);
    }
    return clamp(r * cfg.eraserScale, th.minRadius, th.maxRadius);
  }

  private maybeArm() {
    const p = this.palm;
    if (!p || p.armed) return;
    const th = thresholds(this.config());
    let moved = false;
    for (const tr of this.tracks.values()) if (tr.travel >= th.armTravel) moved = true;
    if (!moved) return;
    p.armed = true;
    // Erase the ground the hand already covered before it was recognised.
    for (const tr of this.tracks.values()) {
      const r = p.how === "cluster" ? p.r * 0.7 : this.radius(p.how, tr);
      const path = tr.path;
      for (let i = 2; i < path.length; i += 2) p.erased += this.host.erase(path[i - 2], path[i - 1], path[i], path[i + 1], r);
      if (path.length === 2) p.erased += this.host.erase(path[0], path[1], path[0], path[1], r);
      tr.ex = tr.x;
      tr.ey = tr.y;
    }
    const c = this.centre();
    p.cx = c.x;
    p.cy = c.y;
    p.n = this.tracks.size;
  }

  private palmMove(tr: Track) {
    const p = this.palm;
    if (!p) return;
    if (!p.armed) {
      this.maybeArm();
      this.showPalm();
      return;
    }
    if (p.how === "cluster") {
      const c = this.centre();
      p.r = this.radius("cluster");
      if (p.n === this.tracks.size) p.erased += this.host.erase(p.cx, p.cy, c.x, c.y, p.r);
      p.cx = c.x;
      p.cy = c.y;
      p.n = this.tracks.size;
    } else {
      p.r = this.radius(p.how, tr);
      p.erased += this.host.erase(tr.ex, tr.ey, tr.x, tr.y, p.r);
    }
    tr.ex = tr.x;
    tr.ey = tr.y;
    this.showPalm();
  }

  private showPalm() {
    const p = this.palm;
    if (!p) return;
    if (p.how === "cluster") {
      const c = this.centre();
      this.host.feedback({ kind: "palm", x: c.x, y: c.y, r: this.radius("cluster") });
      return;
    }
    // The biggest contact carries the cursor.
    let best: Track | null = null;
    for (const t of this.tracks.values()) if (!best || (t.size || t.maxSize) > (best.size || best.maxSize)) best = t;
    if (best) this.host.feedback({ kind: "palm", x: best.x, y: best.y, r: this.radius(p.how, best) });
  }

  private endPalm() {
    const p = this.palm;
    const erased = this.host.eraseEnd();
    this.host.feedback({ kind: "palm-end", erased });
    this.palm = null;
    // After the rub, not under the hand; a resting palm is not "the gesture".
    if (p?.armed) this.host.feedback({ kind: "fired", gesture: "palm", x: p.cx, y: p.cy });
  }

  // ----------------------------------------------------------- swipe

  private swipeCandidate(t: number): { dir: 1 | -1; flick: boolean } | null {
    const cfg = this.config();
    const th = thresholds(cfg);
    const n = this.tracks.size;
    if (n !== this.maxTouches) return null;
    let flick = false;
    if (n === 1) {
      if (!cfg.flick) return null;
      const m = this.host.mode();
      if (m !== "teach" && m !== "view") return null;
      if (this.host.oneFinger() !== "pan") return null;
      flick = true;
    } else if (!cfg.swipe || n !== cfg.swipeFingers) return null;
    // Fingers of a swipe land together.
    if (Math.max(...this.downTimes) - Math.min(...this.downTimes) > th.tapStagger) return null;
    let dx = 0, dy = 0, tm = Infinity;
    const tracks = [...this.tracks.values()];
    for (const tr of tracks) {
      dx += tr.x - tr.x0;
      dy += tr.y - tr.y0;
      tm = Math.min(tm, tr.tm);
    }
    dx /= n;
    dy /= n;
    if (tm === Infinity) return null;
    const dist = flick ? th.flickDistance : th.swipeDistance;
    const vmin = flick ? th.flickVelocity : th.swipeVelocity;
    const elapsed = Math.max(16, t - tm);
    if (Math.abs(dx) < dist || Math.abs(dy) > Math.abs(dx) * th.swipeSlope) return null;
    if (elapsed > th.swipeMaxMs || Math.abs(dx) / elapsed < vmin) return null;
    // Every finger goes the same way (not a pinch).
    for (const tr of tracks) {
      const ddx = tr.x - tr.x0;
      if (Math.sign(ddx) !== Math.sign(dx) || Math.abs(ddx) < Math.abs(dx) * 0.5) return null;
    }
    if (n >= 2) {
      const d0 = Math.hypot(tracks[0].x0 - tracks[1].x0, tracks[0].y0 - tracks[1].y0);
      const d1 = Math.hypot(tracks[0].x - tracks[1].x, tracks[0].y - tracks[1].y);
      if (Math.abs(d1 - d0) > Math.max(48, d0 * 0.35)) return null;
    }
    // Fingers moving left bring the next slide in from the right.
    return { dir: dx < 0 ? 1 : -1, flick };
  }

  private enterSwipe(dir: 1 | -1, flick: boolean) {
    this.clearLongPress();
    this.claimAll();
    this.phase = "swipe";
    this.swipe = { dir, flick, valid: true };
    this.swipeMove();
  }

  private swipeMove() {
    const s = this.swipe;
    if (!s) return;
    const th = thresholds(this.config());
    let dx = 0;
    const n = this.tracks.size || 1;
    for (const tr of this.tracks.values()) dx += tr.x - tr.x0;
    dx /= n;
    const dist = s.flick ? th.flickDistance : th.swipeDistance;
    const along = -dx * s.dir; // positive in the swipe direction
    s.valid = along >= dist * 0.6;
    this.host.feedback({ kind: "swipe", dir: s.dir, progress: clamp(along / (dist * 2), 0, 1), valid: s.valid });
  }

  private endSwipe(commit: boolean) {
    const s = this.swipe;
    if (!s) return;
    this.swipe = null;
    this.host.feedback({ kind: "swipe-end", dir: s.dir, committed: commit });
    if (!commit) return;
    const c = this.lifted[this.lifted.length - 1];
    const x = c?.x ?? 0, y = c?.y ?? 0;
    // Fingers moving left (dir 1): the next slide, or undo.
    const undo = !s.flick && this.config().swipeDoes === "undo";
    const a: GestureAction = undo ? (s.dir === 1 ? "undo" : "redo") : s.dir === 1 ? "next" : "prev";
    if (this.act(a, x, y)) this.host.feedback({ kind: "fired", gesture: s.flick ? "flick" : "swipe", x, y });
  }

  /** Run a gesture's action; false when it would edit and the board can't. */
  private act(a: GestureAction, x: number, y: number): boolean {
    if (EDITS.includes(a) && !this.host.canEdit()) return false;
    this.host.act(a, x, y);
    return true;
  }

  // ----------------------------------------------------------- taps, long-press

  private maybeTap(t: number) {
    const cfg = this.config();
    const th = thresholds(cfg);
    const n = this.maxTouches;
    if (n < 2 || n > 3 || this.lifted.length !== n) return;
    if (t - this.sessionT0 > th.tapMaxMs) return;
    if (Math.max(...this.downTimes) - Math.min(...this.downTimes) > th.tapStagger) return;
    if (this.lifted.some((tr) => tr.reach > th.slop)) return;
    const x = this.lifted.reduce((s, tr) => s + tr.x, 0) / n;
    const y = this.lifted.reduce((s, tr) => s + tr.y, 0) / n;
    // The engine moved or zoomed the page a little under the tap: put it back.
    this.restoreCamera();
    if (n === 3) {
      if (cfg.tapRedo && this.act(cfg.tap3, x, y)) this.host.feedback({ kind: "fired", gesture: "tapRedo", x, y });
      return;
    }
    if (cfg.doubleTapFit && t - this.lastTapEnd <= th.doubleTapMs) {
      // The second tap of a double-tap: fit instead of undoing twice.
      if (this.tapTimer !== null) this.host.clearTimer(this.tapTimer);
      this.tapTimer = null;
      this.lastTapEnd = -Infinity;
      this.act("fit", x, y);
      this.host.feedback({ kind: "fired", gesture: "doubleTapFit", x, y });
      return;
    }
    this.lastTapEnd = t;
    if (!cfg.tapUndo) return;
    const fire = () => {
      this.tapTimer = null;
      if (this.act(cfg.tap2, x, y)) this.host.feedback({ kind: "fired", gesture: "tapUndo", x, y });
    };
    if (cfg.doubleTapFit) this.tapTimer = this.host.setTimer(fire, th.doubleTapMs);
    else fire();
  }

  private fireLongPress() {
    this.longPress = null;
    const cfg = this.config();
    const th = thresholds(cfg);
    if (this.phase !== "pending" || this.tracks.size !== 2 || !cfg.longPressDock) return;
    for (const tr of this.tracks.values()) if (tr.reach > th.slop) return;
    if (this.pens.size) return;
    this.claimAll();
    this.phase = "done";
    const c = this.centre();
    this.act("dock", c.x, c.y);
    this.host.feedback({ kind: "fired", gesture: "longPressDock", x: c.x, y: c.y });
  }

  private clearLongPress() {
    if (this.longPress !== null) this.host.clearTimer(this.longPress);
    this.longPress = null;
  }
}

// ------------------------------------------------------------------ DOM

/**
 * Listen to the board's pointers in the capture phase on `root` (an ancestor
 * of the engine's input layer), so the recogniser decides before the
 * controller sees an event. `input` is the controller's input layer.
 * Returns a function that detaches the listeners.
 */
export function attachGestures(root: HTMLElement, input: HTMLElement, rec: GestureRecognizer): () => void {
  const onSurface = (t: EventTarget | null) => {
    if (t === input) return true;
    // "Use objects": the input layer lets the pointer through; the empty
    // board still takes gestures, Smart Objects and edited text never do.
    const el = t as Element | null;
    return !!el && input.classList.contains("interact") && root.contains(el) && !el.closest(".item.object, [contenteditable='true']");
  };
  const handler = (kind: "down" | "move" | "up" | "cancel") => (e: PointerEvent) => {
    if (synthetic) return;
    if (e.pointerType === "mouse") return;
    if (kind === "down" ? !onSurface(e.target) : !rec.tracking(e.pointerId)) return;
    const r = root.getBoundingClientRect();
    const v = rec.handle(kind, {
      id: e.pointerId, type: e.pointerType, x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp,
      w: e.width, h: e.height, board: e.target === input,
      eraser: e.pointerType === "pen" && (e.button === 5 || (e.buttons & 32) !== 0),
    });
    if (v === "consume") {
      // A touch is captured by the browser; a hand sent as a pen is not.
      if (kind === "down" && e.pointerType === "pen") {
        try { (e.target as Element).setPointerCapture(e.pointerId); } catch { /* gone */ }
      }
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  };
  const map: [string, (e: PointerEvent) => void][] = [
    ["pointerdown", handler("down")],
    ["pointermove", handler("move")],
    ["pointerup", handler("up")],
    ["pointercancel", handler("cancel")],
  ];
  for (const [type, fn] of map) root.addEventListener(type, fn as EventListener, true);
  const menu = (e: Event) => rec.active && e.preventDefault();
  root.addEventListener("contextmenu", menu, true);
  return () => {
    for (const [type, fn] of map) root.removeEventListener(type, fn as EventListener, true);
    root.removeEventListener("contextmenu", menu, true);
  };
}

let synthetic = false;

/** Tell the controller (and so the engine) that a pointer it has was
 * cancelled: an unfinished stroke is dropped, a pan stops, its pointer
 * bookkeeping stays right. The recogniser ignores this synthetic event. */
export function cancelPointer(input: HTMLElement, id: number) {
  synthetic = true;
  try {
    input.dispatchEvent(new PointerEvent("pointercancel", { pointerId: id, pointerType: "touch", bubbles: true }));
  } finally {
    synthetic = false;
  }
}
