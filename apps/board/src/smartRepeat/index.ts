// Smart repeat (Settings → Pen & ink → Smart repeat): draw the same thing two
// or three times and a faint continuation appears (Ghost.tsx); a tap on it,
// or its Fill chip, draws it as one undo step. It only suggests: the ink is
// never changed by itself, and writing on fades it.
//
// Pen path cost: the controller hands over each pointer sample (a push onto
// an array); the strokes are read only after the pen lifts and has stayed up
// for DELAY_MS, so writing never waits on detection (detect.ts).

import { createSignal } from "solid-js";
import type { Board } from "../wasm/rupok.js";
import { camera, color, isView, pageIndex, pages, prefs, revision, sizes, tool, width } from "../state";
import { currentShape } from "../shapes";
import { type Mark, type Pt, type Suggestion, nearSuggestion, suggest } from "./detect";

/** How long the pen stays up before we look for a pattern. */
const DELAY_MS = 400;
/** How long a suggestion waits for a tap. */
const SHOW_MS = 12_000;
/** A tap: shorter and stiller than this. */
const TAP_MS = 350;
const TAP_PX = 8;
/** Strokes remembered, and samples kept per stroke. */
const HISTORY = 12;
const MAX_SAMPLES = 4000;

interface Style { color: number; width: number; brush: string }
type Styled = Mark & Style;
/** `rev` and `count`: the board's revision and the page's item count it continues. */
export type Ghost = Suggestion & Style & { page: number; rev: number; count: number };
/** Tools whose strokes are followed, and whose taps can accept. */
const DRAWING = ["pen", "rect", "line", "shape"];

/** The faint continuation on show, if any. */
export const [ghost, setGhost] = createSignal<Ghost | null>(null);
/** The pen went down again: the ghost is fading out. */
export const [fading, setFading] = createSignal(false);

/** The press being followed: screen samples (board px) and the camera they map through. */
let press: (Style & { id: number; kind: Mark["kind"] | null; x: number; y: number; t: number; moved: boolean; xs: number[]; cam: [number, number, number] }) | null = null;
let history: Styled[] = [];
/** Strokes since the last look, and how many items they made. */
let pending: Styled[] = [];
let made = 0;
let lastPage = -1;
let lastCount = -1;
let timer = 0;
let hideTimer = 0;

function clear() {
  clearTimeout(hideTimer);
  setGhost(null);
  setFading(false);
}
/** Hide the faint copy (a tool change). */
export const repeatClear = clear;

/** The ghost still continues the page as it is: nothing was undone, erased or edited since. */
function current(g: Ghost): boolean {
  return g.page === pageIndex() && g.rev === revision() && pages()[g.page]?.item_count === g.count && prefs().smartRepeat && !isView();
}

/** The board's revision changed (Undo, Redo, an agent's edit, a page change): drop a stale ghost. */
export function repeatRevision() {
  const g = ghost();
  if (g && !current(g)) clear();
}

/** What a stroke with the current tool is to us: pen ink, a box, a line, or nothing. */
function kindNow(ink: boolean, touch: boolean): Mark["kind"] | null {
  const k = tool();
  if (k === "pen") return ink ? "ink" : null;
  if (touch) return null;
  const s = k === "shape" ? currentShape() : k;
  return s === "rect" || s === "rrect" || s === "square" ? "rect" : s === "line" || s === "dashed-line" || s === "numberline" ? "line" : null;
}

export function repeatDown(id: number, x: number, y: number, t: number, ink: boolean, touch: boolean) {
  // A second finger (pinch, palm): not a stroke to follow, and the look still runs.
  if (press) {
    press = null;
    return;
  }
  clearTimeout(timer);
  if (ghost()) setFading(true);
  const kind = kindNow(ink, touch);
  const on = !!kind && prefs().smartRepeat && !isView();
  press = {
    id, x, y, t, moved: false, kind: on ? kind : null, xs: on ? [x, y] : [], cam: camera(),
    // Shapes draw in the pen's size too (shapes.ts); an agent's set_tool changes sizes().
    color: color(), width: sizes().pen ?? width(), brush: kind === "ink" ? prefs().penBrush : prefs().shapeBrush,
  };
}

export function repeatMove(id: number, x: number, y: number) {
  const p = press;
  if (p?.id !== id) return;
  if (!p.moved && Math.hypot(x - p.x, y - p.y) > TAP_PX) p.moved = true;
  if (p.kind && p.xs.length < MAX_SAMPLES * 2) p.xs.push(x, y);
}

export function repeatCancel(id: number) {
  if (press?.id === id) press = null;
}

/** A tap on the faint copy: the controller drops the dot it started and calls repeatAccept. */
export function repeatTap(id: number, x: number, y: number, t: number): boolean {
  const p = press, g = ghost();
  if (!g || p?.id !== id || p.moved || t - p.t > TAP_MS || !DRAWING.includes(tool()) || !current(g)) return false;
  const [cx, cy, z] = camera();
  if (!nearSuggestion(g, [cx + x / z, cy + y / z], 16 / z + g.width / 2)) return false;
  press = null; // this press is used up: repeatUp is not called for it
  return true;
}

/** The pen lifted after a stroke (already committed by the engine). */
export function repeatUp(id: number) {
  const p = press;
  if (p?.id !== id) return;
  press = null;
  if (ghost()) clear(); // writing on: the faint copy goes
  if (!p.kind) return;
  made++;
  const m = toMark(p);
  if (m) pending.push({ ...m, color: p.color, width: p.width, brush: p.brush });
  if (pending.length > HISTORY) pending.shift();
  clearTimeout(timer);
  timer = window.setTimeout(look, DELAY_MS);
}

function toMark(p: NonNullable<typeof press>): Mark | null {
  const [cx, cy, z] = p.cam, pts: Pt[] = [];
  for (let i = 0; i < p.xs.length; i += 2) pts.push([cx + p.xs[i] / z, cy + p.xs[i + 1] / z]);
  if (pts.length < 2) return null; // a dot
  const a = pts[0], b = pts[pts.length - 1];
  if (p.kind === "rect") return { kind: "rect", pts: [a, [b[0], a[1]], b, [a[0], b[1]], a] };
  if (p.kind === "line") return { kind: "line", pts: [a, b] };
  return { kind: "ink", pts };
}

/** The pen has stayed up: take in the new strokes and look for a pattern. */
function look() {
  timer = 0;
  const pg = pageIndex(), info = pages()[pg], count = info?.item_count ?? -1;
  // Anything else changed the page since (Undo, the eraser, an agent, Smart
  // shapes joining strokes): the strokes we hold may be gone, so start over.
  if (pg !== lastPage || count !== lastCount + made) history = [];
  lastPage = pg;
  lastCount = count;
  made = 0;
  history = [...history, ...pending].slice(-HISTORY);
  pending = [];
  if (!prefs().smartRepeat || isView() || !history.length) return;
  const s = suggest(history);
  if (!s) return;
  const st = history[history.length - 1];
  setFading(false);
  setGhost({ ...s, color: st.color, width: st.width, brush: st.brush, page: pg, rev: revision(), count });
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(clear, SHOW_MS);
}

/** Draw the faint copy for real: one draw_stroke, one undo step, untagged (the teacher's own). */
export function repeatAccept(board: Board): boolean {
  const g = ghost();
  clear();
  // Never continue strokes that were undone or changed since it was shown.
  if (!g || !DRAWING.includes(tool()) || !current(g)) return false;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const op: Record<string, unknown> = {
    op: "draw_stroke", page: g.page + 1, width: g.width,
    color: "#" + (g.color >>> 0).toString(16).padStart(8, "0"),
    strokes: g.strokes.map((s) => ({ points: s.map(([x, y]) => [r1(x), r1(y)]) })),
  };
  if (g.brush !== "pen") op.brush = g.brush;
  try {
    board.live_apply(JSON.stringify(op), "");
  } catch (e) {
    console.warn("rupok: smart repeat could not draw", e);
    return false;
  }
  history = [];
  return true;
}
