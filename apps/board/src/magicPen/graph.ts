// Graphs for the magic pen. A model is bad at working out forty points of a
// curve, so it only says what to plot and the board does the arithmetic:
//
//   axes x y w h  x0 x1  y0 y1      the plot's box on the canvas, then the ranges
//   plot "x^2 - 3" [from to]        a curve on the last axes
//   mark px py ["label"]            a point on the last axes, in their units
//
// Pure: no DOM, no board (test/magic-pen.test.ts).

import type { Cmd, Opts, Pt } from "./parse";

export interface Axes { x: number; y: number; w: number; h: number; x0: number; x1: number; y0: number; y1: number }

const FN: Record<string, (v: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10,
};

/** `expr` in x as a function ("x^2 - 3", "2sin(x)", "-x/2"), or null when it
 * isn't one. A small parser, never eval: the text comes from a model. */
export function compile(expr: string): ((x: number) => number) | null {
  const src = expr.replace(/^\s*(y|f\s*\(\s*x\s*\))\s*=/i, "").replace(/\*\*/g, "^").replace(/[−–]/g, "-").replace(/[×·]/g, "*").replace(/÷/g, "/")
    .replace(/π/g, "pi").replace(/√/g, "sqrt").replace(/²/g, "^2").replace(/³/g, "^3").toLowerCase();
  const t = src.match(/\d+\.?\d*|\.\d+|[a-z]+|[-+*/^()]|\S/g) ?? [];
  type F = (x: number) => number;
  let i = 0, depth = 0;
  const bad = (): never => { throw new Error("not a formula"); };
  const sum = (): F => {
    let a = product();
    while (t[i] === "+" || t[i] === "-") {
      const op = t[i++], l = a, r = product();
      a = op === "+" ? (x) => l(x) + r(x) : (x) => l(x) - r(x);
    }
    return a;
  };
  const product = (): F => {
    let a = signed();
    for (;;) {
      const op = t[i];
      if (op === "*" || op === "/") i++;
      // "2x", "3(x+1)", "x sin(x)": no sign means times.
      else if (op === undefined || !/^[\d.a-z(]/.test(op)) return a;
      const l = a, r = signed();
      a = op === "/" ? (x) => l(x) / r(x) : (x) => l(x) * r(x);
    }
  };
  const signed = (): F => {
    if (t[i] === "-") { i++; const a = signed(); return (x) => -a(x); }
    if (t[i] === "+") i++;
    return power();
  };
  const power = (): F => {
    const a = atom();
    if (t[i] !== "^") return a;
    i++;
    const b = signed();
    return (x) => a(x) ** b(x);
  };
  const atom = (): F => {
    const k = t[i++];
    if (k === undefined || ++depth > 200) return bad();
    if (k === "(") { const a = sum(); if (t[i++] !== ")") bad(); return a; }
    if (/^[\d.]/.test(k)) { const v = Number(k); return () => v; }
    if (k === "x") return (x) => x;
    if (k === "pi") return () => Math.PI;
    if (k === "e") return () => Math.E;
    if (Object.hasOwn(FN, k)) {
      const f = FN[k];
      if (t[i] === "(") { i++; const a = sum(); if (t[i++] !== ")") bad(); return (x) => f(a(x)); }
      const a = power();
      return (x) => f(a(x));
    }
    return bad();
  };
  try {
    const f = sum();
    return i === t.length && t.length ? f : null;
  } catch {
    return null;
  }
}

/** The smallest round step with at most about `most` ticks over `span`. */
export function niceStep(span: number, most: number): number {
  const raw = span / Math.max(1, most), p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return p * (m <= 1.1 ? 1 : m <= 2.2 ? 2 : m <= 5.5 ? 5 : 10);
}

const at = (a: Axes, x: number, y: number): Pt => [a.x + ((x - a.x0) / (a.x1 - a.x0)) * a.w, a.y + ((a.y1 - y) / (a.y1 - a.y0)) * a.h];
const num = (v: number) => String(Number(v.toFixed(6)));

/** `axes …` as pen commands: both axes through 0 (or the nearest edge), ticks
 * and their numbers, as many as fit at a size no smaller than `min`. */
export function drawAxes(a: Axes, o: Opts, min = 0): Cmd[] {
  const out: Cmd[] = [];
  const cy = Math.min(a.y1, Math.max(a.y0, 0)), cx = Math.min(a.x1, Math.max(a.x0, 0));
  const pad = 22, size = Math.max(o.size ?? 18, min), line: Opts = { color: o.color, width: o.width };
  const [ox, oy] = at(a, cx, cy);
  out.push({ k: "arrow", a: [a.x - pad, oy], b: [a.x + a.w + pad, oy], o: line }, { k: "arrow", a: [ox, a.y + a.h + pad], b: [ox, a.y - pad], o: line });
  const tick: Opts = { color: o.color, width: 2 }, text: Opts = { color: o.color, size }, drop = 8 + size * 0.65, side = 10 + size * 0.2;
  const each = (lo: number, hi: number, want: number, f: (v: number) => void) => {
    const s = niceStep(hi - lo, want);
    for (let k = Math.ceil(lo / s - 1e-9); k * s <= hi + s * 1e-9; k++) f(k * s);
  };
  const chars = Math.max(num(a.x0).length, num(a.x1).length);
  each(a.x0, a.x1, Math.min(12, a.w / (size * (0.55 * chars + 1.2))), (v) => {
    if (Math.abs(v - cx) < 1e-9) return;
    const [x] = at(a, v, cy);
    out.push({ k: "line", a: [x, oy - 6], b: [x, oy + 6], o: tick }, { k: "text", at: [x, oy + drop], text: num(v), o: { ...text, align: "center" }, must: false, spots: [{ at: [x, oy - drop], align: "center" }] });
  });
  each(a.y0, a.y1, Math.min(10, a.h / (size * 2.2)), (v) => {
    if (Math.abs(v - cy) < 1e-9) return;
    const [, y] = at(a, cx, v);
    out.push({ k: "line", a: [ox - 6, y], b: [ox + 6, y], o: tick }, { k: "text", at: [ox - side, y], text: num(v), o: { ...text, align: "right" }, must: false, spots: [{ at: [ox + side, y] }] });
  });
  if (cx === 0 && cy === 0) out.push({ k: "text", at: [ox - side * 0.8, oy + drop], text: "0", o: { ...text, align: "right" }, must: false, spots: [{ at: [ox + side * 0.8, oy + drop] }, { at: [ox - side * 0.8, oy - drop], align: "right" }] });
  return out;
}

/** The curve of `expr` on axes `a`, cut where it leaves them. */
export function drawPlot(a: Axes, expr: string, o: Opts, from = a.x0, to = a.x1): Cmd[] {
  const f = compile(expr);
  if (!f) return [];
  const lo = Math.max(a.x0, Math.min(from, to)), hi = Math.min(a.x1, Math.max(from, to));
  const n = Math.max(2, Math.ceil(((hi - lo) / (a.x1 - a.x0)) * a.w / 4));
  const runs: Pt[][] = [[]];
  let last: number | null = null;
  for (let i = 0; i <= n && hi > lo; i++) {
    const x = lo + ((hi - lo) * i) / n, y = f(x);
    const inside = Number.isFinite(y) && y >= a.y0 && y <= a.y1;
    // Reach the edge where it leaves or enters (and never join an asymptote's two sides).
    if (Number.isFinite(y) && last !== null && Math.abs(y - last) < a.y1 - a.y0 && (last < a.y0 || last > a.y1) !== !inside) {
      const px = x - (hi - lo) / n, edge = (inside ? last : y) > a.y1 ? a.y1 : a.y0;
      runs.at(-1)!.push(at(a, px + ((x - px) * (edge - last)) / (y - last), edge));
    }
    if (inside) runs.at(-1)!.push(at(a, x, y));
    else if (runs.at(-1)!.length) runs.push([]);
    last = Number.isFinite(y) ? y : null;
  }
  return runs.filter((r) => r.length > 1).map((pts) => ({ k: "poly", pts, closed: false, o: { width: 4, ...o } }));
}

/** A point in the axes' own units, with its name beside it. */
export function drawMark(a: Axes, x: number, y: number, text: string, o: Opts, min = 0): Cmd[] {
  if (!(x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1)) return [];
  const p = at(a, x, y);
  const out: Cmd[] = [{ k: "dots", pts: [p], o: { color: o.color, size: 10 } }];
  if (!text) return out;
  // Beside the point, on whichever side the curve and the axes leave free.
  const size = Math.max(o.size ?? 22, min), spots: { at: Pt; align?: "center" | "right" }[] = [];
  for (const k of [1, 1.6, 2.4]) {
    const dx = 10 + size * 0.25 * k, dy = size * 0.75 * k;
    for (const y of [-dy, dy, 0]) spots.push({ at: [p[0] + dx, p[1] + y] }, { at: [p[0] - dx, p[1] + y], align: "right" });
    spots.push({ at: [p[0], p[1] - dy - 8], align: "center" }, { at: [p[0], p[1] + dy + 8], align: "center" });
  }
  out.push({ k: "text", at: spots[0].at, text, o: { ...o, size }, spots: spots.slice(1) });
  return out;
}
