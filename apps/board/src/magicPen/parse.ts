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
//
// Options anywhere after the command: #rrggbb (colour), fill=#rrggbb[aa],
// w=N (line width), size=N (label or dot size), dash, and for text and
// labels fit=N (the most width it may take: it is shrunk to fit) and
// center or right (x is then its middle or its right end). brush=X picks the
// pen style of a line or shape (an illustrator's choice per part); hand=X
// the handwriting of a text or label (print, joined, cursive). Lines starting with #
// are comments; anything that does not parse is skipped, never thrown.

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
  | { k: "text"; at: Pt; text: string; o: Opts };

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
  feed(chunk: string): Cmd[] {
    this.buf += chunk;
    const out: Cmd[] = [];
    for (let nl = this.buf.indexOf("\n"); nl >= 0; nl = this.buf.indexOf("\n")) {
      const c = parseLine(this.buf.slice(0, nl));
      this.buf = this.buf.slice(nl + 1);
      if (c) out.push(c);
    }
    return out;
  }
  /** The last line, which has no newline after it. */
  end(): Cmd[] {
    const c = parseLine(this.buf);
    this.buf = "";
    return c ? [c] : [];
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

/** Where a line of writing goes and how big, so it never runs past its room:
 * `x` is its left end, middle or right end (`align`), `fit` the most width
 * it may take. A character is about 0.5 × size wide; text that would not fit
 * is shrunk, but not below `min`. All in the same units. */
export function placeText(text: string, x: number, size: number, o: { fit?: number; align?: "center" | "right" }, min = 0): { x: number; size: number; w: number } {
  const per = 0.5;
  let sz = size;
  if (o.fit && text.length * sz * per > o.fit) sz = Math.max(min, o.fit / (text.length * per));
  const w = text.length * sz * per;
  return { x: o.align === "center" ? x - w / 2 : o.align === "right" ? x - w : x, size: sz, w };
}
