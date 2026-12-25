// Ink and build steps: what the teacher draws about something on a slide goes
// when a step replaces it, and is back when Back brings it back. The slide's
// frame says what became of the things under each mark (objectInkFrame.js);
// this decides which marks go. No DOM here, so node can test it.

/** A stroke, or a group of them, on the page: points in world units. */
export interface Mark { ids: string[]; lines: number[][] }

/** What a step did to the things under a mark. The frame answers GONE, or
 * how much of the mark is on something that stays: EMPTY to STAY. */
export const EMPTY = 0, STAY = 1, GONE = 2;

/** Marks this near (world units; a slide is 1920 wide) belong together: a
 * number, its arrow, the circle the arrow points at. */
const NEAR = 40;
/** A note beside a mark goes with it. More writing than this part of the
 * slide each way is work of its own, and stays. */
const NOTE = 1 / 3;
/** Points asked about, at most: a busy slide on a slow board. */
const MAX_POINTS = 400;

/** The strokes from `Board.ink_marks_json`, with groups made one. */
export function marksOf(strokes: { id: string; group: string | null; pts: number[] }[]): Mark[] {
  const groups = new Map<string, Mark>();
  const out: Mark[] = [];
  for (const s of strokes) {
    const known = s.group ? groups.get(s.group) : undefined;
    if (known) {
      known.ids.push(s.id);
      known.lines.push(s.pts);
      continue;
    }
    const m = { ids: [s.id], lines: [s.pts] };
    if (s.group) groups.set(s.group, m);
    out.push(m);
  }
  return out;
}

type Box = [number, number, number, number];
function boxOf(lines: number[][]): Box {
  const b: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of lines) {
    for (let i = 0; i + 1 < l.length; i += 2) {
      b[0] = Math.min(b[0], l[i]); b[1] = Math.min(b[1], l[i + 1]);
      b[2] = Math.max(b[2], l[i]); b[3] = Math.max(b[3], l[i + 1]);
    }
  }
  return b;
}

/** Is a line drawn round something, or under it? */
function shape(l: number[]): "ring" | "underline" | null {
  const [x0, y0, x1, y1] = boxOf([l]);
  const [w, h] = [x1 - x0, y1 - y0];
  if (Math.min(w, h) > 30 && Math.hypot(l[0] - l[l.length - 2], l[1] - l[l.length - 1]) < Math.max(w, h) * 0.4) return "ring";
  return w > 40 && h < w / 4 ? "underline" : null;
}

/** Is a mark about what is still there, with `share` of it over that? A
 * circle is about what is in it, however little. A number written half over
 * the words beside it is not about them. */
function isAbout(m: Mark, share: number): boolean {
  return m.lines.some((l) => {
    const [x0, y0, x1, y1] = boxOf([l]);
    const kind = shape(l);
    // (A small ring may be a 0, or a Bangla 1.)
    return share > (kind === "ring" && Math.max(x1 - x0, y1 - y0) > 120 ? 0 : kind === "underline" ? 0.3 : 0.65);
  });
}

/** Where to look for what a mark is about: under its line, inside a circle or
 * a box, and above an underline. At most `n` points for each of its lines. */
export function lookAt(m: Mark, n: number): number[] {
  const out: number[] = [];
  for (const l of m.lines) {
    const count = l.length / 2;
    const every = Math.max(1, Math.ceil(count / n));
    const line: number[] = [];
    for (let i = 0; i < count; i += every) line.push(l[2 * i], l[2 * i + 1]);
    if ((count - 1) % every) line.push(l[l.length - 2], l[l.length - 1]); // where an arrow points
    const [x0, y0, x1, y1] = boxOf([l]);
    const kind = shape(l);
    if (kind === "ring") {
      // Round something: what is inside counts, and the line itself hardly.
      const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
      out.push(cx, cy);
      for (let i = 0; i < line.length; i += 2) {
        for (const t of [0.35, 0.7]) out.push(cx + (line[i] - cx) * t, cy + (line[i + 1] - cy) * t);
      }
    } else if (kind === "underline") {
      for (let i = 0; i < line.length; i += 2) out.push(line[i], line[i + 1], line[i], line[i + 1] - 24);
    } else out.push(...line);
  }
  return out;
}

/** The points to ask an object's frame about, in its own pixels. */
export function questions(marks: Mark[], o: { x: number; y: number; w: number; h: number; rot: number }): number[][] {
  const lines = marks.reduce((n, m) => n + m.lines.length, 0);
  const n = Math.min(12, Math.max(3, Math.floor(MAX_POINTS / 2 / Math.max(1, lines))));
  const [cx, cy] = [o.x + o.w / 2, o.y + o.h / 2];
  const [cos, sin] = [Math.cos(-o.rot), Math.sin(-o.rot)];
  return marks.map((m) => {
    const p = lookAt(m, n);
    for (let i = 0; i < p.length; i += 2) {
      const [dx, dy] = [p[i] - cx, p[i + 1] - cy];
      p[i] = Math.round(dx * cos - dy * sin + o.w / 2);
      p[i + 1] = Math.round(dx * sin + dy * cos + o.h / 2);
    }
    return p;
  });
}

function pointToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const [vx, vy] = [bx - ax, by - ay];
  const l2 = vx * vx + vy * vy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0;
  return Math.hypot(ax + t * vx - px, ay + t * vy - py);
}

/** How near two marks come, or Infinity when that is over `NEAR`. Lines that
 * cross without a point near the other are found by their middles. */
function gap(a: Mark, b: Mark, ab: Box, bb: Box): number {
  if (ab[0] - NEAR > bb[2] || bb[0] - NEAR > ab[2] || ab[1] - NEAR > bb[3] || bb[1] - NEAR > ab[3]) return Infinity;
  let best = Infinity;
  const near = (from: number[], to: number[]) => {
    for (let i = 0; i + 1 < from.length; i += 2) {
      const mid = i + 3 < from.length ? [(from[i] + from[i + 2]) / 2, (from[i + 1] + from[i + 3]) / 2] : null;
      for (let j = 0; j + 1 < to.length; j += 2) {
        const k = Math.min(j + 2, to.length - 2);
        best = Math.min(best, pointToSegment(from[i], from[i + 1], to[j], to[j + 1], to[k], to[k + 1]));
        if (mid) best = Math.min(best, pointToSegment(mid[0], mid[1], to[j], to[j + 1], to[k], to[k + 1]));
      }
    }
  };
  for (const x of a.lines) for (const y of b.lines) { near(x, y); near(y, x); }
  return best <= NEAR ? best : Infinity;
}

/** Which marks go with the step, given the fate of what is under each. A mark
 * on empty slide follows the one it belongs to: the number and arrow go with
 * the circle. What stands on its own stays. */
export function goners(marks: Mark[], answer: number[], frame: { w: number; h: number }): boolean[] {
  const fates = marks.map((m, i) => (answer[i] === GONE ? GONE : isAbout(m, answer[i]) ? STAY : EMPTY));
  const gone = marks.map((_, i) => fates[i] === GONE);
  if (!gone.includes(true)) return gone;
  const boxes = marks.map((m) => boxOf(m.lines));
  const loose = marks.map((_, i) => i).filter((i) => fates[i] === EMPTY);
  // Notes: loose marks that touch or sit side by side.
  const left = new Set(loose);
  for (const first of loose) {
    if (!left.delete(first)) continue;
    const note = [first];
    for (let i = 0; i < note.length; i++) {
      for (const j of left) if (gap(marks[note[i]], marks[j], boxes[note[i]], boxes[j]) < Infinity) { left.delete(j); note.push(j); }
    }
    const b = boxOf(note.flatMap((i) => marks[i].lines));
    if (b[2] - b[0] > frame.w * NOTE || b[3] - b[1] > frame.h * NOTE) continue;
    const to = (fate: number) => Math.min(Infinity, ...note.flatMap((i) => marks.map((m, j) => (fates[j] === fate ? gap(marks[i], m, boxes[i], boxes[j]) : Infinity))));
    const near = to(GONE);
    if (near < Infinity && near < to(STAY)) for (const i of note) gone[i] = true;
  }
  return gone;
}

/** A stroke's steps in the page export (`rupok_core::InkSteps`); absent when
 * it was made at the step the page is at now. */
export type InkSteps = "keep" | { on: { object: string; from: number; to: number | null } };

/** Is a stroke on the page with its objects at `stepOf`? */
export function inkShows(steps: InkSteps | undefined, objects: { id: string; step: number }[], stepOf: (id: string) => number): boolean {
  if (steps === "keep") return true;
  if (!steps) return objects.every((o) => stepOf(o.id) >= o.step);
  const { object, from, to } = steps.on;
  if (!objects.some((o) => o.id === object)) return true;
  const at = stepOf(object);
  return at >= from && (to === null || at <= to);
}
