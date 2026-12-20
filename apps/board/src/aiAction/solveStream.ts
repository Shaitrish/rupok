// Solve this, live: the agent writes its solution in the chat inside a
// ```board block, one step per line, and the board writes each line in
// handwriting the moment it is complete, below the problem (and below the
// lines before it, in the same group), instead of waiting for the whole
// answer. Used when the teacher does not check solutions first, or in class
// mode. Each line is its own write; the toast's Undo takes back them all.
// The magic pen's faster Solve this (solve/index.ts) writes its lines here too.

import type { Controller } from "../controller";
import { chatStatus } from "../chat";
import { solvePrefs } from "../solve/state";
import { landCard, patchCard, removeCard } from "./progress";
import { canHandwrite } from "../magicPen/parse";
import { pageIndex, pages } from "../state";
import { undoToast } from "./state";

interface Stream {
  ids: string[];
  agent: string;
  card: string | null;
  buf: string;
  inside: boolean;
  /** Where the next line goes: under the problem, then under the line before. */
  anchor?: Record<string, unknown>;
  last?: { x: number; y: number; w: number; h: number };
  /** The solution so far, from the problem's top: a full page goes on beside it. */
  col?: { top: number; right: number };
  /** Height of a capital in the lines so far: the board matches the problem's writing. */
  cap: number;
  lines: number;
  /** Undo steps made (a line each, and a page when one was needed). */
  steps: number;
  page?: number;
  vv?: Uint8Array;
}

let c: Controller | null = null;
let s: Stream | null = null;
/** For tests and the e2e: the lines written so far in the current stream. */
export const streamed: string[] = [];
/** Where each streamed line went (for the e2e harness). */
export const streamLog: any[] = [];

export function initSolveStream(controller: Controller) {
  c = controller;
}

/** What the Solve this prompt asks for in streaming mode. */
export const STREAM_INSTRUCTIONS = [
  "2. Write the solution in your reply as you work it out, inside a fenced block that starts with a line ```board and ends with a line ```.",
  "   One short step per line (under about 30 characters), maths in $…$ (e.g. \"$2x = 4$\", \"$x = \\frac{4}{2}$\").",
  "   Rupok writes each line on the board in handwriting, right below the problem, the moment you finish the line, so check each step before you start the next one.",
  "   Don't copy the problem out again; finish with the answer on its own line. Do not call write_handwriting for it.",
].join("\n");

/** Start streaming the next agent reply's ```board lines below `ids` (the
 * problem, at `problem` on the page). */
export function startStream(ids: string[], card: string | null, problem?: Stream["last"], agent = chatStatus().label ?? "AI") {
  streamed.length = 0;
  streamLog.length = 0;
  s = { ids, agent, card, buf: "", inside: false, anchor: ids.length ? { item_ids: ids } : undefined, last: problem, col: problem && { top: problem.y, right: problem.x + problem.w }, cap: 28, lines: 0, steps: 0 };
}

export const streaming = () => !!s;

/** Where the next line goes when the page is full below: the free room right
 * of the solution, as a second column. Null: there is none. */
function nextColumn(px: number, h: number): { x: number; y: number } | null {
  if (!c || !s?.col) return null;
  const f = pages()[pageIndex()]?.frame, W = f?.w ?? 1920;
  const x = s.col.right + px * 2, y = s.col.top;
  if (W - x < px * 9) return null;
  try {
    const items: any[] = JSON.parse(c.board.live_apply(JSON.stringify({ op: "get_page" }), "Teacher")).items ?? [];
    const hit = (g: any) => g && g.x + g.w > x && g.y < y + h * 2 && g.y + g.h > y;
    return items.some((i) => hit(i.geometry)) ? null : { x, y };
  } catch {
    return null;
  }
}

export function writeLine(line: string) {
  if (!c || !s) return;
  const p = solvePrefs.read();
  // Bangla has no stroke letters yet: text in the handwritten face (handFont.ts).
  const typed = !canHandwrite(line);
  const below = { ...(s.last ?? { x: 96, y: 60, w: 0, h: 0 }) };
  const px = s.cap / 0.7;
  // Full below: on beside it, before a new page.
  const h = (/\\[dt]?frac/.test(line) ? 2.6 : 1.5) * px, H = pages()[pageIndex()]?.frame?.h ?? 1080;
  const full = !!s.last && below.y + below.h + px * 0.5 + h > H - 24;
  const col = full ? nextColumn(px, h) : null;
  if (col) Object.assign(below, { x: col.x, y: col.y - px * 0.4, h: 0 });
  else if (full && typed) {
    // (Handwriting turns the page by itself.)
    try {
      c.board.live_apply(JSON.stringify({ op: "add_page_after_current", show: true }), s.agent);
      s.steps++;
      s.page = undefined;
      Object.assign(below, { x: 80, y: 80, w: 0, h: 0 });
    } catch { /* it goes below, off the page's end */ }
  }
  const op = typed
    ? { op: "add_text", hand: true, page: s.page, text: line.replace(/\$/g, ""), x: below.x, y: below.y + below.h + px * 0.4, size: Math.round(px) }
    : { op: "write_handwriting", lines: [line], anchor: col ?? s.anchor, style: p.style, speed: p.speed, step_mode: "all" };
  let r: any;
  try {
    r = JSON.parse(c.board.live_apply(JSON.stringify(op), s.agent));
  } catch (e) {
    console.warn("rupok: could not write a streamed line", e);
    return;
  }
  c.sync(true);
  void import("../solve").then((m) => m.watchReveal());
  streamed.push(line);
  const b = r.bounds ?? r.geometry;
  streamLog.push({ line, page: r.page, bounds: b, note: r.note, anchor: s.anchor });
  s.lines++;
  s.steps++;
  if (b) {
    const on = s.col && (s.page === undefined ? s.lines === 1 : s.page === r.page);
    s.col = { top: on ? s.col!.top : b.y, right: Math.max(on ? s.col!.right : 0, b.x + b.w) };
  }
  if (r.ink?.letter_height) s.cap = r.ink.letter_height;
  s.vv = c.board.live_version();
  s.last = b ?? s.last;
  if (typeof r.group === "string") s.anchor = { group: r.group };
  else if (typed && typeof r.item_id === "string") s.anchor = { item_ids: [r.item_id] };
  if (typeof r.page === "number") s.page = r.page;
  if (s.card) {
    if (s.lines === 1 && b) landCard(s.card, { x: b.x, y: b.y, w: b.w, h: b.h }, r.page);
    s.card = s.lines === 1 ? null : s.card;
  }
}

function feed(text: string) {
  if (!s) return;
  s.buf += text;
  for (let nl = s.buf.indexOf("\n"); nl >= 0 && s; nl = s.buf.indexOf("\n")) {
    const line = s.buf.slice(0, nl).replace(/\r$/, "");
    s.buf = s.buf.slice(nl + 1);
    if (!s.inside) {
      if (/^\s*```+\s*board\b/i.test(line)) {
        s.inside = true;
        if (s.card) patchCard(s.card, (x) => { x.step = "Writing the solution…"; });
      }
    } else if (/^\s*```/.test(line)) {
      s.inside = false;
    } else if (line.trim()) {
      writeLine(line.trim());
    }
  }
}

/** The last line is in: one Undo for all of them. Returns how many. */
export function finish(): number {
  if (!s) return 0;
  if (s.inside && s.buf.trim() && !/^\s*```/.test(s.buf)) writeLine(s.buf.trim());
  const done = s;
  s = null;
  if (done.card) removeCard(done.card);
  const n = done.lines;
  // (After the live op's own toast, which would take back only the last line.)
  const board = c?.board;
  if (n && board) setTimeout(() => undoToast(board, done.agent, `wrote ${n} line${n > 1 ? "s" : ""} in handwriting`, done.steps, done.vv));
  return n;
}

/** A `write_handwriting` op with lines the strokes have no letters for
 * (Bangla): line by line, each in the hand that has it. Null: not needed. */
export function writeMixed(op: any, agent: string): { page?: number; lines: number; note: string } | null {
  const lines: string[] = (op.lines ?? []).map(String).filter((l: string) => l.trim());
  if (!c || s || lines.every(canHandwrite)) return null;
  const a = op.anchor ?? {}, ids: string[] = a.item_ids ?? [];
  const items: any[] = JSON.parse(c.board.live_apply(JSON.stringify({ op: "get_page" }), "Teacher")).items ?? [];
  const at = items.filter((i) => ids.includes(i.id) || (a.group && i.group === a.group)).map((i) => i.geometry).filter(Boolean);
  const x = Math.min(...at.map((g) => g.x)), y = Math.min(...at.map((g) => g.y));
  startStream(ids, null, at.length ? { x, y, w: Math.max(...at.map((g) => g.x + g.w)) - x, h: Math.max(...at.map((g) => g.y + g.h)) - y }
    : a.region ?? (typeof a.x === "number" ? { x: a.x, y: a.y, w: 0, h: 0 } : undefined), agent);
  if (Object.keys(a).length) s!.anchor = a;
  lines.forEach((l) => writeLine(l.trim()));
  const page = s!.page;
  return { page, lines: finish(), note: "Bangla lines are text in a handwritten face; the rest is pen strokes." };
}

/** chatHooks.update / done. */
export function onStreamUpdate(u: any) {
  if (!s || u?.sessionUpdate !== "agent_message_chunk") return;
  const t = u.content?.type === "text" ? String(u.content.text ?? "") : "";
  if (t) feed(t);
}
export function onStreamDone() {
  finish();
}

/** Stop streaming (the teacher started another request). */
export function cancelStream() {
  s = null;
}
