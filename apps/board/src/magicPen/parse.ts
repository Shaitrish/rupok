// The magic pen's drawing language: one command per line, streamed by the
// model and drawn the moment its line is complete (magicPen/index.ts).
// Coordinates are a grid 1000 wide with (0, 0) top-left; the board maps it
// onto the box the teacher picked. Pure: no DOM, no board (test/magic-pen.test.ts).
//
//   ellipse cx cy rx ry      circle cx cy r       rect x y w h [round]
//   line x1 y1 x2 y2         arrow x1 y1 x2 y2
//   curve x,y x,y … [closed]  (a smooth line through the points)
//   poly x,y x,y … [closed]   (straight edges, sharp corners)
//   arc cx cy r from to        (part of a circle, degrees: 0 right, 90 down)
//   dots x,y x,y …            label x y "text" [-> tx ty]
//   text x y "a line of writing"  (left edge, middle of the line)
//   axes, plot, mark          (graphs the board works out itself: graph.ts)
//
// Options anywhere after the command: #rrggbb (colour), fill=#rrggbb[aa],
// w=N (line width), size=N (label or dot size), dash, and for text and
// labels fit=N (the most width it may take: it is shrunk to fit) and
// center or right (x is then its middle or its right end). brush=X picks the
// pen style of a line or shape (an illustrator's choice per part); hand=X
// the handwriting of a text or label (print, joined, cursive). Lines starting with #
// are comments; anything that does not parse is skipped, never thrown.

import { type Axes, drawAxes, drawMark, drawPlot } from "./graph.ts";

export type Pt = [number, number];
export interface Opts {
  color?: string; fill?: string; width?: number; size?: number; dash?: boolean; fit?: number; align?: "center" | "right";
  brush?: Brush; hand?: Hand;
}

/** Pen styles the pen may pick per part (the board's own brushes). */
export const BRUSHES = ["pen", "ballpoint", "fountain", "marker", "pencil", "chalk", "brush", "neon"] as const;
export type Brush = (typeof BRUSHES)[number];
/** Handwritings for text, mapped to write_handwriting's styles. */
export const HANDS = { print: "neat", joined: "joined", cursive: "cursive" } as const;
export type Hand = keyof typeof HANDS;
export type Cmd =
  | { k: "ellipse"; cx: number; cy: number; rx: number; ry: number; o: Opts }
  | { k: "rect"; x: number; y: number; w: number; h: number; round: boolean; o: Opts }
  | { k: "line" | "arrow"; a: Pt; b: Pt; o: Opts }
  | { k: "curve" | "poly"; pts: Pt[]; closed: boolean; o: Opts }
  | { k: "arc"; cx: number; cy: number; r: number; from: number; to: number; o: Opts }
  | { k: "dots"; pts: Pt[]; o: Opts }
  | { k: "label"; at: Pt; text: string; to?: Pt; o: Opts }
  /** `spots`: other places it may go (a graph's number, a point's name), best
   * first, each with its own align. `must` false: left out when none is clear. */
  | { k: "text"; at: Pt; text: string; o: Opts; spots?: { at: Pt; align?: "center" | "right" }[]; must?: boolean };

const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
/** Most points in one curve or dots line (a runaway line costs pen time). */
const MAX_PTS = 64;

const n = (s: string | undefined) => {
  const v = Number(s);
  return s !== undefined && s !== "" && Number.isFinite(v) && Math.abs(v) < 1e5 ? v : undefined;
};

/** Words, keeping "quoted text" as one word (without its quotes). */
function words(line: string): string[] {
  return [...line.matchAll(/"([^"]*)"?|(\S+)/g)].map((m) => (m[1] !== undefined ? `\u0000${m[1]}` : m[2]));
}

export function parseLine(raw: string): Cmd | null {
  const line = raw.trim().replace(/^[-*]\s+/, "");
  if (!line || line.startsWith("#") || line.startsWith("```")) return null;
  const o: Opts = {};
  const args: string[] = [];
  let closed = false, round = false;
  for (const w of words(line)) {
    if (w.startsWith("\u0000")) { args.push(w); continue; }
    const lw = w.toLowerCase();
    if (HEX.test(w) && w.length === 7) o.color = lw;
    else if (lw.startsWith("fill=") && HEX.test(w.slice(5))) o.fill = lw.slice(5);
    else if (lw.startsWith("w=") && n(w.slice(2)) !== undefined) o.width = Math.min(40, Math.max(1, n(w.slice(2))!));
    else if (lw.startsWith("size=") && n(w.slice(5)) !== undefined) o.size = Math.min(120, Math.max(4, n(w.slice(5))!));
    else if (lw === "dash" || lw === "dashed") o.dash = true;
    else if (lw.startsWith("fit=") && n(w.slice(4)) !== undefined) o.fit = Math.max(10, n(w.slice(4))!);
    else if (lw.startsWith("brush=") && (BRUSHES as readonly string[]).includes(lw.slice(6))) o.brush = lw.slice(6) as Brush;
    else if (lw.startsWith("hand=") && lw.slice(5) in HANDS) o.hand = lw.slice(5) as Hand;
    else if (lw === "center" || lw === "centre") o.align = "center";
    else if (lw === "right") o.align = "right";
    else if (lw === "closed") closed = true;
    else if (lw === "round") round = true;
    else args.push(w);
  }
  const [cmd, ...a] = args;
  const nums = a.map(n);
  const all = (k: number) => nums.length >= k && nums.slice(0, k).every((v) => v !== undefined);
  const pts = () => a.map((w) => w.split(",").map(n)).filter((p): p is Pt => p.length === 2 && p.every((v) => v !== undefined)).slice(0, MAX_PTS);
  switch (cmd?.toLowerCase()) {
    case "ellipse":
      return all(4) && nums[2]! > 0 && nums[3]! > 0 ? { k: "ellipse", cx: nums[0]!, cy: nums[1]!, rx: nums[2]!, ry: nums[3]!, o } : null;
    case "circle":
      return all(3) && nums[2]! > 0 ? { k: "ellipse", cx: nums[0]!, cy: nums[1]!, rx: nums[2]!, ry: nums[2]!, o } : null;
    case "rect":
      return all(4) && nums[2]! > 0 && nums[3]! > 0 ? { k: "rect", x: nums[0]!, y: nums[1]!, w: nums[2]!, h: nums[3]!, round, o } : null;
    case "line": case "arrow":
      return all(4) ? { k: cmd.toLowerCase() as "line" | "arrow", a: [nums[0]!, nums[1]!], b: [nums[2]!, nums[3]!], o } : null;
    case "curve": case "poly": {
      const p = pts();
      return p.length >= 2 ? { k: cmd.toLowerCase() as "curve" | "poly", pts: p, closed, o } : null;
    }
    case "arc":
      return all(5) && nums[2]! > 0 ? { k: "arc", cx: nums[0]!, cy: nums[1]!, r: nums[2]!, from: nums[3]!, to: nums[4]!, o } : null;
    case "dots": {
      const p = pts();
      return p.length ? { k: "dots", pts: p, o } : null;
    }
    case "label": case "text": {
      const ti = a.findIndex((w) => w.startsWith("\u0000"));
      if (!all(2) || ti < 0) return null;
      const text = a[ti].slice(1).trim().slice(0, cmd.toLowerCase() === "text" ? 120 : 80);
      if (!text) return null;
      if (cmd.toLowerCase() === "text") return { k: "text", at: [nums[0]!, nums[1]!], text, o };
      const arrow = a.indexOf("->");
      const to = arrow >= 0 && n(a[arrow + 1]) !== undefined && n(a[arrow + 2]) !== undefined ? [n(a[arrow + 1])!, n(a[arrow + 2])!] as Pt : undefined;
      return { k: "label", at: [nums[0]!, nums[1]!], text, to, o };
    }
    default:
      return null;
  }
}

/** Feed streamed text; complete lines come back as commands. */
export class LineParser {
  private buf = "";
  private axes: Axes | null = null;
  private min: number;
  /** The axes' numbers, kept until their curves are drawn, so they can keep off them. */
  private held: Cmd[] = [];
  /** `min`: the smallest writing the class can read, on the canvas grid. */
  constructor(min = 0) {
    this.min = min;
  }
  /** One line as commands: a graph line becomes the strokes and numbers it stands for. */
  private line(raw: string): Cmd[] {
    const m = /^\s*(?:[-*]\s+)?(axes|plot|mark)\b(.*)$/i.exec(raw);
    if (!m) {
      const c = parseLine(raw);
      return c ? [...this.numbers(), c] : [];
    }
    const q = /"([^"]*)"/.exec(m[2])?.[1] ?? "";
    // The numbers and options, read by the same rules as any other line.
    const rest = m[2].replace(/"[^"]*"/, " ");
    const o = parseLine(`text 0 0 "x" ${rest}`)?.o ?? {};
    const v = rest.split(/[\s,]+/).filter(Boolean).map(Number).filter(Number.isFinite);
    switch (m[1].toLowerCase()) {
      case "axes": {
        const [x, y, w, h, x0, x1, y0, y1] = v;
        if (v.length < 8 || !(w > 40 && h > 40 && x1 > x0 && y1 > y0)) return [];
        this.axes = { x, y, w, h, x0, x1, y0, y1 };
        const before = this.numbers(), all = drawAxes(this.axes, o, this.min);
        this.held = all.filter((c) => c.k === "text");
        return [...before, ...all.filter((c) => c.k !== "text")];
      }
      case "plot": return this.axes ? drawPlot(this.axes, q, o, v[0], v[1]) : [];
      default: return this.axes && v.length >= 2 ? [...this.numbers(), ...drawMark(this.axes, v[0], v[1], q.trim().slice(0, 60), o, this.min)] : [];
    }
  }
  private numbers(): Cmd[] {
    return this.held.splice(0);
  }
  feed(chunk: string): Cmd[] {
    this.buf += chunk;
    const out: Cmd[] = [];
    for (let nl = this.buf.indexOf("\n"); nl >= 0; nl = this.buf.indexOf("\n")) {
      out.push(...this.line(this.buf.slice(0, nl)));
      this.buf = this.buf.slice(nl + 1);
    }
    return out;
  }
  /** The last line, which has no newline after it. */
  end(): Cmd[] {
    const out = [...this.line(this.buf), ...this.numbers()];
    this.buf = "";
    return out;
  }
}

/** A smooth line through `pts` (Catmull-Rom), one point about every `step`
 * units, so the pen draws it at an even pace. */
export function smooth(pts: Pt[], closed: boolean, step = 6): Pt[] {
  const m = pts.length;
  if (m < 2) return pts;
  if (m === 2 && !closed) return sample(pts[0], pts[1], step);
  const at = (i: number): Pt => (closed ? pts[((i % m) + m) % m] : pts[Math.max(0, Math.min(m - 1, i))]);
  const out: Pt[] = [pts[0]];
  for (let i = 0; i < (closed ? m : m - 1); i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const k = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 1; j <= k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

/** Straight segments through `pts` (sharp corners), evenly sampled. */
export function polyline(pts: Pt[], closed: boolean, step = 6): Pt[] {
  const p = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
  return p.flatMap((a, i) => (i ? sample(p[i - 1], a, step).slice(1) : [a]));
}

/** Points along an arc, degrees (0 right, 90 down, the board's y), evenly sampled. */
export function arcPoints(cx: number, cy: number, r: number, from: number, to: number, step = 6): Pt[] {
  const sweep = ((to - from) * Math.PI) / 180;
  const k = Math.max(2, Math.ceil((Math.abs(sweep) * r) / step));
  return Array.from({ length: k + 1 }, (_, i) => {
    const a = (from * Math.PI) / 180 + (sweep * i) / k;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt;
  });
}

function sample(a: Pt, b: Pt, step: number): Pt[] {
  const k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
  return Array.from({ length: k + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / k, a[1] + ((b[1] - a[1]) * i) / k] as Pt);
}

/** A stroke as `Board.selection_ink_json` gives it: `pts` is flat `[x, y, t, …]`, slide px. */
export interface InkStroke { color: string; width: number; pts: number[] }

/** Strokes as text on the pen's canvas grid (1000 wide over `box`), at most
 * 24 points each, so the model sees exactly where every line is. */
export function strokesOnGrid(strokes: InkStroke[], box: { x: number; y: number; w: number }): string {
  const s = 1000 / box.w;
  return strokes.slice(0, 80).map((st, i) => {
    const n = Math.floor(st.pts.length / 3);
    const step = Math.max(1, Math.ceil(n / 24));
    const pts: string[] = [];
    for (let k = 0; k < n; k += step) pts.push(`${Math.round((st.pts[k * 3] - box.x) * s)},${Math.round((st.pts[k * 3 + 1] - box.y) * s)}`);
    if ((n - 1) % step) pts.push(`${Math.round((st.pts[(n - 1) * 3] - box.x) * s)},${Math.round((st.pts[(n - 1) * 3 + 1] - box.y) * s)}`);
    return `${i + 1}: ${pts.join(" ")}`;
  }).join("\n");
}

/** Characters the board can write by hand (rupok-ink write/font.rs): ASCII,
 * Greek, and the maths signs it knows. Other text (Bangla) is typed. */
export const canHandwrite = (text: string) =>
  /^[\x20-\x7e°±·×÷←↑→↓⇒−–—‘’“”…′∂∇∓√∞∠∫∴≈≠≡≤≥⊥⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ₀₁₂₃₄₅₆₇₈₉α-ωΓΔΘΛΞΠΣΥΦΨΩ]+$/.test(text);

/** How wide `text` is at size 1, measured on the board's own hand: capitals
 * are wider than small letters, and a Bangla letter with its signs is one
 * letter, not three. */
export function textWidth(text: string): number {
  let w = 0;
  for (const { segment: g } of new Intl.Segmenter().segment(text.replace(/\$/g, "")))
    w += /^[A-Z]/.test(g) ? 0.58 : /^[mwMW@%]/.test(g) ? 0.72 : /^[iljt.,:;'!|()[\] ]/.test(g) ? 0.4 : g.charCodeAt(0) > 0x900 && g.charCodeAt(0) < 0xd00 ? 0.72 : 0.53;
  return w;
}

/** Where a line of writing goes and how big, so it never runs past its room:
 * `x` is its left end, middle or right end (`align`), `fit` the most width
 * it may take. Text that would not fit is shrunk, but not below `min`. All
 * in the same units. */
export function placeText(text: string, x: number, size: number, o: { fit?: number; align?: "center" | "right" }, min = 0): { x: number; size: number; w: number } {
  const per = textWidth(text);
  const sz = o.fit && size * per > o.fit ? Math.max(min, o.fit / per) : size;
  const w = sz * per;
  return { x: o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x, size: sz, w };
}

/** A line of writing too long for its room, as two lines of about the same length. */
export function halve(text: string): string[] {
  const words = text.split(/\s+/);
  if (words.length < 2 || text.includes("$")) return [text];
  const cut = words.map((_, i) => [words.slice(0, i).join(" "), words.slice(i).join(" ")]).slice(1);
  return cut.sort((a, b) => Math.max(...a.map(textWidth)) - Math.max(...b.map(textWidth)))[0];
}

export interface Rect { x: number; y: number; w: number; h: number }
const over = (a: number, al: number, b: number, bl: number) => Math.max(0, Math.min(a + al, b + bl) - Math.max(a, b));

/** The lines a command puts on the canvas, as points at most `step` apart:
 * what writing has to keep off. A filled shape is only its outline, so a name
 * can sit inside it. */
export function inkOf(c: Cmd, step = 5): Pt[] {
  switch (c.k) {
    case "ellipse": return Array.from({ length: Math.ceil((6.3 * Math.max(c.rx, c.ry)) / step) }, (_, i) => {
      const t = (i * step) / Math.max(c.rx, c.ry);
      return [c.cx + c.rx * Math.cos(t), c.cy + c.ry * Math.sin(t)] as Pt;
    });
    case "rect": return polyline([[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.h], [c.x, c.y + c.h]], true, step);
    case "line": case "arrow": return sample(c.a, c.b, step);
    case "poly": return polyline(c.pts, c.closed, step);
    case "curve": return smooth(c.pts, c.closed, step);
    case "arc": return arcPoints(c.cx, c.cy, c.r, c.from, c.to, step);
    case "dots": return c.pts;
    default: return [];
  }
}

/** Where a piece of writing goes: the first of `spots` (the place asked for
 * first) that crosses no ink, no other writing and no edge of the canvas
 * (1000 × `H`), else the one that crosses least. `clear`: it crosses nothing. */
export function settle(spots: Rect[], taken: Rect[], ink: Pt[], H: number): { at: Rect; clear: boolean } {
  let best = spots[0], least = Infinity;
  for (const [i, r] of spots.entries()) {
    const pad = 3;
    // Other writing matters most: two words on each other can't be read.
    let cost = 0;
    for (const t of taken) {
      // A little air around it: two labels a hair apart read as one.
      const g = 0.25 * Math.min(r.h, t.h);
      const w = over(r.x, r.w, t.x - g, t.w + 2 * g), h = over(r.y, r.h, t.y - g, t.h + 2 * g);
      if (w > 0 && h > 0) cost += 40 + (200 * w * h) / (r.w * r.h);
    }
    for (const [x, y] of ink) if (x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad) cost += 2;
    const out = Math.max(0, 6 - r.x) + Math.max(0, r.x + r.w - 994) + Math.max(0, 4 - r.y) + Math.max(0, r.y + r.h - H + 4);
    if (out > 0) cost += 100 + out;
    if (!cost) return { at: r, clear: true };
    // Of two bad places, the nearer one.
    cost += i * 0.05;
    if (cost < least) { least = cost; best = r; }
  }
  return { at: best, clear: false };
}

/** `r` and the places around it, nearest first: up to `reach` line heights
 * up or down and as far to either side. */
export function around(r: Rect, H: number, reach = 4): Rect[] {
  const x = Math.max(6, Math.min(994 - r.w, r.x)), y = Math.max(4, Math.min(H - 4 - r.h, r.y));
  const d: Pt[] = [];
  for (let i = -reach * 2; i <= reach * 2; i++) for (let j = -reach * 2; j <= reach * 2; j++) d.push([(i * r.h) / 2, (j * r.h) / 2]);
  // Sideways reads as the same line, so it counts as a little nearer.
  d.sort((a, b) => Math.hypot(a[0] * 0.8, a[1]) - Math.hypot(b[0] * 0.8, b[1]));
  return d.map(([dx, dy]) => ({ ...r, x: x + dx, y: y + dy }));
}

/** The largest part of `box` that touches none of `taken` (each thing in the
 * way cuts it on the side that costs least), or null when that is too small. */
export function freeBox(box: Rect, taken: Rect[], min = { w: 420, h: 280 }, gap = 24): Rect | null {
  let b = { ...box };
  for (const t of taken) {
    if (!(over(b.x, b.w, t.x, t.w) > 0 && over(b.y, b.h, t.y, t.h) > 0)) continue;
    const right = t.x + t.w + gap, low = t.y + t.h + gap;
    const cuts: Rect[] = [
      { ...b, w: t.x - gap - b.x }, { ...b, h: t.y - gap - b.y },
      { ...b, x: right, w: b.x + b.w - right }, { ...b, y: low, h: b.y + b.h - low },
    ];
    const ok = cuts.filter((c) => c.w >= min.w && c.h >= min.h).sort((p, q) => q.w * q.h - p.w * p.h);
    if (!ok.length) return null;
    b = ok[0];
  }
  return b.w >= min.w && b.h >= min.h ? b : null;
}

/** Nearby boxes as one, so a page of handwriting is a few areas, not two
 * hundred strokes. ponytail: O(n²) passes; pages have a few hundred items. */
export function areas(rects: Rect[], gap: number): Rect[] {
  let out = rects.map((r) => ({ ...r }));
  for (let merged = true; merged;) {
    merged = false;
    const next: Rect[] = [];
    for (const r of out) {
      const o = next.find((b) => r.x <= b.x + b.w + gap && b.x <= r.x + r.w + gap && r.y <= b.y + b.h + gap && b.y <= r.y + r.h + gap);
      if (!o) { next.push(r); continue; }
      const x = Math.min(o.x, r.x), y = Math.min(o.y, r.y);
      o.w = Math.max(o.x + o.w, r.x + r.w) - x;
      o.h = Math.max(o.y + o.h, r.y + r.h) - y;
      o.x = x;
      o.y = y;
      merged = true;
    }
    out = next;
  }
  return out;
}

/** One line of a solution as it goes on the board: no list marks or fences;
 * a pen `text` command (what Rupok Cloud's model writes) gives its words. */
export function solutionLine(raw: string): string | null {
  const l = raw.trim();
  if (!l || l.startsWith("#") || l.startsWith("```")) return null;
  if (/^(text|label)\s+-?\d/i.test(l)) {
    const c = parseLine(l);
    return c && (c.k === "text" || c.k === "label") ? c.text : null;
  }
  return l.replace(/^(?:[-*•]\s+|\d+[.)]\s+(?=\S))/, "").replace(/\*\*/g, "").slice(0, 160) || null;
}
