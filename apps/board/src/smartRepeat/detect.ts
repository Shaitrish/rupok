// Smart repeat: notice the teacher drawing the same thing again and again,
// and work out the faint continuation a tap fills in. Pure geometry on world
// points (slide px), run once after the pen lifts on the last few strokes,
// never while the pen moves; smartRepeat/index.ts holds the state.
//
// Three readings, tried in order:
// - columns / rows: 2+ straight lines across a box → evenly spaced
//   dividers that fill the box;
// - wave: one stroke with 3+ even humps riding on a line → more humps to
//   the line's end;
// - repeat: the last three strokes alike and evenly stepped → more copies:
//   ticks crossing a line and rungs between two rails, on to the line's end;
//   circles, atoms and boxes on a line or in a box, on to its end or edge.
//
// Writing must never fill: there is always a drawn line or box to repeat
// along (never free copies), hand-drawn marks must be straight or one simple
// loop (letters and digits are neither) and stand well apart, and a wave
// must be wider than tall. Marks from the shape tools are never writing.

export type Pt = [number, number];
/** A finished stroke: pen ink, or a box or line from the shape tools. */
export interface Mark { kind: "ink" | "rect" | "line"; pts: Pt[] }
/** The continuation: strokes (world points) a tap draws. */
export interface Suggestion { kind: "columns" | "rows" | "wave" | "repeat"; strokes: Pt[][] }
type Box = [number, number, number, number];
interface Line { a: Pt; b: Pt; u: Pt }

/** Most copies or dividers one suggestion adds. */
const MAX_COPIES = 40;
/** Hand-drawn loops smaller than this are letters ("o", "0"), not circles. */
const MIN_LOOP_SIZE = 40;
/** Points per copied stroke at most (draw_stroke takes 50 000 in all). */
const MAX_PTS = 128;

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const shift = (pts: Pt[], d: Pt): Pt[] => pts.map(([x, y]) => [x + d[0], y + d[1]]);
const inside = (b: Box, o: Box, tol: number) => b[0] >= o[0] - tol && b[1] >= o[1] - tol && b[2] <= o[2] + tol && b[3] <= o[3] + tol;

function bbox(pts: Pt[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

function pathLen(pts: Pt[]) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  return s;
}

/** `n` (≥ 2) points evenly spaced along the path. */
export function resample(pts: Pt[], n: number): Pt[] {
  const last = pts[pts.length - 1];
  const step = pathLen(pts) / (n - 1);
  const out: Pt[] = [pts[0]];
  let walked = 0, want = step;
  for (let i = 1; i < pts.length && step > 0; i++) {
    const a = pts[i - 1], d = dist(a, pts[i]);
    while (d > 0 && walked + d >= want && out.length < n - 1) {
      const t = (want - walked) / d;
      out.push([a[0] + (pts[i][0] - a[0]) * t, a[1] + (pts[i][1] - a[1]) * t]);
      want += step;
    }
    walked += d;
  }
  while (out.length < n) out.push(last);
  return out;
}

/** A straight stroke at least `min` long (or a Line-tool line), else null. */
function asLine(m: Mark, min = 30): Line | null {
  const a = m.pts[0], b = m.pts[m.pts.length - 1], len = dist(a, b);
  if (m.kind === "rect" || len < min) return null;
  const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  if (m.kind === "ink") {
    if (pathLen(m.pts) > len * 1.15) return null;
    const tol = Math.max(4, len * 0.05);
    for (const p of m.pts) if (Math.abs(dot(sub(p, a), [-u[1], u[0]])) > tol) return null;
  }
  return { a, b, u };
}

/** A box (a Rectangle-tool box, or a closed stroke hugging its bounds), else null. */
function asBox(m: Mark): Box | null {
  const b = bbox(m.pts), w = b[2] - b[0], h = b[3] - b[1];
  if (w < 40 || h < 40 || m.kind === "line") return null;
  if (m.kind === "rect") return b;
  if (dist(m.pts[0], m.pts[m.pts.length - 1]) > 0.25 * Math.min(w, h)) return null;
  // A circle's sides bow 15% away from its bounds; a box's stay within 10%.
  const tol = 0.1 * Math.min(w, h), p = resample(m.pts, 64);
  const near = p.filter(([x, y]) => Math.min(x - b[0], b[2] - x, y - b[1], b[3] - y) <= tol).length;
  return near >= 0.9 * p.length ? b : null;
}

/** 2+ straight lines across a box, all one way: the rest of the dividers. */
function dividers(h: Mark[]): Suggestion | null {
  const run: Line[] = [];
  let vertical = false;
  for (let i = h.length - 1; i >= 0 && run.length < MAX_COPIES; i--) {
    const l = asLine(h[i]);
    const v = !!l && Math.abs(l.u[0]) < 0.2, flat = !!l && Math.abs(l.u[1]) < 0.2;
    if (!l || (!v && !flat) || (run.length && v !== vertical)) break;
    vertical = v;
    run.push(l);
  }
  if (run.length < 2) return null;
  const ax = vertical ? 0 : 1; // the axis the dividers are spaced along
  for (let i = h.length - run.length - 1; i >= 0; i--) {
    const b = asBox(h[i]);
    if (!b) continue;
    const lo = b[ax], hi = b[ax + 2], from = b[1 - ax], to = b[3 - ax], tol = 0.12 * (to - from) + 6;
    // A divider runs edge to edge of the box (a letter in it does not).
    const fits = (l: Line) => {
      const at = (l.a[ax] + l.b[ax]) / 2;
      return (vertical ? Math.abs(l.u[0]) < 0.2 : Math.abs(l.u[1]) < 0.2) && at > lo + 0.02 * (hi - lo) && at < hi - 0.02 * (hi - lo) &&
        Math.min(l.a[1 - ax], l.b[1 - ax]) <= from + tol && Math.max(l.a[1 - ax], l.b[1 - ax]) >= to - tol;
    };
    if (!run.every(fits)) continue;
    // Every divider in the box so far, not only the newest, so none is drawn twice.
    const at = h.slice(i + 1).map((m) => asLine(m)).filter((l): l is Line => !!l && fits(l))
      .map((l) => (l.a[ax] + l.b[ax]) / 2).sort((p, q) => p - q);
    // The column width the teacher is making: the commonest gap, edges included.
    const edges = [lo, ...at, hi];
    const gaps = edges.slice(1).map((p, k) => p - edges[k]).sort((p, q) => p - q);
    const d = gaps[(gaps.length - 1) >> 1];
    const n = Math.round((hi - lo) / Math.max(d, 1));
    if (d < 30 || n - 1 <= at.length || n - 1 > MAX_COPIES) return null;
    const w = (hi - lo) / n;
    // Lines far off an even grid are not columns.
    if (at.some((p) => Math.abs((p - lo) / w - Math.round((p - lo) / w)) > 0.25)) return null;
    const taken = new Set(at.map((p) => Math.round((p - lo) / w)));
    const strokes: Pt[][] = [];
    for (let k = 1; k < n; k++) {
      if (taken.has(k)) continue;
      const p = lo + k * w;
      strokes.push(vertical ? [[p, from], [p, to]] : [[from, p], [to, p]]);
    }
    return strokes.length ? { kind: vertical ? "columns" : "rows", strokes } : null;
  }
  return null;
}

/** Indices of the tops of the excursions above `mid` (with hysteresis `band`). */
function tops(y: number[], mid: number, band: number): number[] {
  const out: number[] = [];
  let best = -1;
  for (let i = 0; i < y.length; i++) {
    if (best < 0) {
      if (y[i] > mid + band) best = i;
    } else if (y[i] > y[best]) best = i;
    else if (y[i] < mid - band) {
      out.push(best);
      best = -1;
    }
  }
  return out;
}

/** The step between 3+ evenly spaced positions, else 0. */
function evenStep(at: number[]): number {
  if (at.length < 3) return 0;
  const gaps = at.slice(1).map((p, i) => p - at[i]);
  const g = gaps.reduce((s, x) => s + x, 0) / gaps.length;
  return g > 0 && gaps.every((x) => Math.abs(x - g) <= 0.3 * g) ? g : 0;
}

/** One stroke of 3+ even humps along a longer line: humps on to its end. */
function wave(h: Mark[]): Suggestion | null {
  const m = h[h.length - 1];
  if (m.kind !== "ink" || h.length < 2) return null;
  const p = resample(m.pts, 160);
  const a = p[0], e = p[p.length - 1], len = dist(a, e);
  if (len < 80) return null;
  const u: Pt = [(e[0] - a[0]) / len, (e[1] - a[1]) / len], n: Pt = [-u[1], u[0]];
  const s = p.map((q) => dot(sub(q, a), u)), y = p.map((q) => dot(sub(q, a), n));
  let back = 0;
  for (let i = 1; i < s.length; i++) back += Math.max(0, s[i - 1] - s[i]);
  const lo = Math.min(...y), hi = Math.max(...y), amp = hi - lo, mid = (lo + hi) / 2;
  if (back > 0.15 * len || amp < 8 || amp > len) return null;
  // Humps on either side of the middle: whichever side reads as even ones.
  let top = tops(y, mid, amp * 0.2), step = evenStep(top.map((i) => s[i]));
  if (!step) {
    top = tops(y.map((v) => -v), -mid, amp * 0.2);
    step = evenStep(top.map((i) => s[i]));
  }
  if (step < 30 || amp < 16) return null;
  // The line it rides on, running on past the wave's end: crossing it (a
  // sine on its axis), or humps standing on it that are wider than tall
  // (cursive m, n, w and u above an underline are about as tall as wide).
  let end = 0;
  for (const g of h.slice(0, -1)) {
    const l = asLine(g);
    if (!l || Math.abs(dot(l.u, u)) < 0.97) continue;
    const off = dot(sub(l.a, a), n);
    const crossing = off > lo + 0.25 * amp && off < hi - 0.25 * amp;
    const standing = Math.min(Math.abs(off - lo), Math.abs(off - hi)) <= 0.15 * amp + 6 && step >= 1.5 * amp;
    if (!crossing && !standing) continue;
    end = Math.max(end, dot(sub(l.a, a), u), dot(sub(l.b, a), u));
  }
  if (end < len + step * 0.5) return null;
  // The last hump, copied on along the line from where the pen stopped.
  const i0 = top[top.length - 2], i1 = top[top.length - 1], out: Pt[] = [];
  for (let k = 1; k <= MAX_COPIES && s[i0] + k * step <= end; k++) {
    for (let i = i0; i <= i1; i++) {
      const at = s[i] + k * step;
      if (at > len && at <= end) out.push([p[i][0] + u[0] * k * step, p[i][1] + u[1] * k * step]);
    }
  }
  return out.length > 1 ? { kind: "wave", strokes: [out] } : null;
}

function centroid(p: Pt[]): Pt {
  let x = 0, y = 0;
  for (const q of p) {
    x += q[0];
    y += q[1];
  }
  return [x / p.length, y / p.length];
}

/** How far apart two shapes are: mean distance to the nearest point of the other, both ways. */
function chamfer(a: Pt[], b: Pt[]): number {
  const one = (p: Pt[], q: Pt[]) => p.reduce((t, x) => t + Math.min(...q.map((z) => dist(x, z))), 0) / p.length;
  return (one(a, b) + one(b, a)) / 2;
}

/** One simple loop: a hand-drawn circle or box closing on itself (a Rectangle-tool box too). */
function loop(m: Mark): boolean {
  if (m.kind === "rect") return true;
  const b = bbox(m.pts), size = Math.max(b[2] - b[0], b[3] - b[1]);
  if (m.kind !== "ink" || dist(m.pts[0], m.pts[m.pts.length - 1]) > 0.2 * size) return false;
  // Turns once around (an 8 turns both ways), without wiggles.
  const p = resample(m.pts, 32);
  let turn = 0, total = 0;
  for (let i = 2; i < p.length; i++) {
    const a = Math.atan2(p[i - 1][1] - p[i - 2][1], p[i - 1][0] - p[i - 2][0]);
    let d = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]) - a;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    turn += d;
    total += Math.abs(d);
  }
  return Math.abs(turn) > 1.5 * Math.PI && Math.abs(turn) < 2.6 * Math.PI && total < 3 * Math.PI;
}

/** How far the points reach along direction `u`. */
function extent(pts: Pt[], u: Pt): number {
  let lo = Infinity, hi = -Infinity;
  for (const p of pts) {
    const t = dot(p, u);
    if (t < lo) lo = t;
    if (t > hi) hi = t;
  }
  return hi - lo;
}

/** The last three strokes alike and evenly stepped, along a drawn line or in a drawn box: more copies. */
function repeat(h: Mark[]): Suggestion | null {
  if (h.length < 4) return null; // the line or box comes first
  const last = h.slice(-3);
  if (last.some((m) => m.kind !== last[0].kind)) return null;
  const tool = last[0].kind !== "ink"; // shape-tool marks are never writing
  const shapes = last.map((m) => resample(m.pts, 24));
  const cs = shapes.map(centroid);
  const sizes = shapes.map((p) => {
    const b = bbox(p);
    return Math.hypot(b[2] - b[0], b[3] - b[1]);
  });
  const size = Math.max(...sizes);
  if (size < 6 || Math.min(...sizes) < size / 1.5) return null;
  // Alike in shape, wherever and whichever way round they were drawn.
  const local = shapes.map((p, i) => shift(p, [-cs[i][0], -cs[i][1]]));
  if (chamfer(local[0], local[2]) > 0.15 * size || chamfer(local[1], local[2]) > 0.15 * size) return null;
  const d1 = sub(cs[1], cs[0]), d2 = sub(cs[2], cs[1]), gap = Math.hypot(d2[0], d2[1]);
  if (Math.hypot(d1[0], d1[1]) < size * 0.35 || gap < size * 0.35 || dist(d1, d2) > 0.2 * gap + 2) return null;
  const step: Pt = [(d1[0] + d2[0]) / 2, (d1[1] + d2[1]) / 2];
  const len = Math.hypot(step[0], step[1]), u: Pt = [step[0] / len, step[1] / len], n: Pt = [-u[1], u[0]];
  // Well apart: the space between two marks at least 1.5× a mark's own width (writing is packed tighter).
  const along = Math.max(...last.map((m) => extent(m.pts, u)));
  if (!tool && len - along < 1.5 * along) return null;
  const ticks = last.map((m) => asLine(m, 8));
  const straight = ticks.every((t) => t !== null);
  if (!straight && !(last.every(loop) && (tool || size >= MIN_LOOP_SIZE))) return null;
  const earlier = h.slice(0, -3);
  const guides = earlier.map((g) => asLine(g)).filter((l): l is Line => !!l && Math.abs(dot(l.u, u)) >= 0.97);
  /** Copies whose middles stay before the line's far end. */
  const toEnd = (l: Line) => Math.floor(Math.max(dot(sub(l.a, cs[2]), u), dot(sub(l.b, cs[2]), u)) / len + 0.1);
  const side = (p: Pt, l: Line) => dot(sub(p, l.a), n);
  let copies = -1; // -1: no line or box says where the pattern runs
  if (straight) {
    for (const l of guides) {
      // Ticks: each crosses the line, reaching well to both sides (a letter stands on it).
      const crossed = ticks.every((t) => {
        const sa = side(t!.a, l), sb = side(t!.b, l), tl = dist(t!.a, t!.b);
        return sa * sb < 0 && Math.min(Math.abs(sa), Math.abs(sb)) >= 0.2 * tl;
      });
      if (crossed) copies = Math.max(copies, toEnd(l));
    }
    // Rungs: each runs from one rail to the other.
    const t0 = ticks[0]!, tol = Math.max(6, 0.1 * dist(t0.a, t0.b));
    const on = (p: Pt) => guides.find((l) => Math.abs(side(p, l)) <= tol);
    const ra = on(t0.a), rb = on(t0.b);
    if (copies < 0 && ra && rb && ra !== rb && ticks.every((t) => {
      const x = on(t!.a), y = on(t!.b);
      return (x === ra && y === rb) || (x === rb && y === ra);
    })) copies = Math.min(toEnd(ra), toEnd(rb));
  } else {
    // Loops: on a line they sit along, on to its end…
    for (const l of guides) if (cs.every((c) => Math.abs(side(c, l)) <= size * 0.75 + 12)) copies = Math.max(copies, toEnd(l));
    // …or in a box, on to its edge.
    const tb = bbox(last[2].pts), moved = (k: number): Box => [tb[0] + step[0] * k, tb[1] + step[1] * k, tb[2] + step[0] * k, tb[3] + step[1] * k];
    for (let i = earlier.length - 1; copies < 0 && i >= 0; i--) {
      const b = asBox(earlier[i]);
      if (!b || !last.every((m) => inside(bbox(m.pts), b, 2))) continue;
      copies = 0;
      while (copies < MAX_COPIES && inside(moved(copies + 1), b, size * 0.15)) copies++;
    }
  }
  copies = Math.min(copies, MAX_COPIES);
  if (copies <= 0) return null;
  const unit = last[2].pts.length > MAX_PTS ? resample(last[2].pts, MAX_PTS) : last[2].pts;
  return { kind: "repeat", strokes: Array.from({ length: copies }, (_, k) => shift(unit, [step[0] * (k + 1), step[1] * (k + 1)])) };
}

/** The continuation of the pattern ending with the newest mark, if any. */
export function suggest(h: Mark[]): Suggestion | null {
  if (!h.length) return null;
  return dividers(h) ?? wave(h) ?? repeat(h);
}

function segDist(p: Pt, a: Pt, b: Pt): number {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  return dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t]);
}

/** Whether `p` is within `tol` of the suggestion's strokes (a tap on it). */
export function nearSuggestion(s: Suggestion, p: Pt, tol: number): boolean {
  return s.strokes.some((st) => (st.length === 1 ? dist(p, st[0]) <= tol : st.some((q, i) => i > 0 && segDist(p, st[i - 1], q) <= tol)));
}
