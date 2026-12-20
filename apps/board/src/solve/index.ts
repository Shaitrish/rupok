// Solve this: the teacher (or a student, when allowed) lassos a problem on
// the board and asks the AI to solve it. The board sends the AI a picture of
// the problem, the selection as JSON, and a prompt asking for a checked,
// step-by-step solution. The board then writes the solution below the
// problem in handwriting, stroke by stroke (engine/reveal.rs).
//
// - The magic pen's AI solves it when it is set up (solveWithPen): one call
//   with the picture, each line written as it comes, no chat panel. Without
//   it, the AI chat is asked, which writes through `write_handwriting`.
// - Preview (on by default, "Check before showing the class"): the agent's
//   `write_handwriting` call is held here and shown to the teacher; it goes
//   on the board when they tap "Write it on the board".
// - Teach: with step-by-step reveal, each Next (clicker, arrow key, swipe)
//   writes the next line.
// - One undo removes the whole solution; it is attributed to the agent.
//
// Entry points: the selection toolbar's "Solve this", the AI chat's /solve,
// the Teach chip's "Solve what I select", and `rupokSolve.solve()` in tests.

import { createEffect, createRoot, on } from "solid-js";
import { render } from "solid-js/web";
import { controller } from "../controller";
import { apiHandle, apiOn, chatOnline, chatSend } from "../apiChat";
import { chatBusy, chatStatus, notePrompt, openAiPanel, setChat } from "../chat";
import { aiPrefs, classModeOn } from "../aiAction/state";
import { startCard } from "../aiAction/progress";
import { STREAM_INSTRUCTIONS, finish as finishStream, startStream, writeLine, writeMixed } from "../aiAction/solveStream";
import * as pen from "../magicPen";
import { solutionLine } from "../magicPen/parse";
import { setPenDoing, setPenHome } from "../magicPen/state";
import { renderSnapshot } from "../snapshot";
import { readableCapPx } from "../boardSize";
import { camera, isView, mode, selectionIds, showToast } from "../state";
import {
  type PendingSolution, glyphs, pending, reveal, setCalibrateOpen, setPending, setReveal, setSolving, solvePrefs, solving,
} from "./state";
import { SolveLayer } from "./SolveUI";

const c = controller;
let nextId = 0;

// ---------------------------------------------------------------- glyphs

/** Give the teacher's handwriting to the writer (wasm). */
function pushGlyphs() {
  try { c.board.set_handwriting_glyphs(JSON.stringify(glyphs())); } catch (e) { console.warn("rupok: handwriting glyphs", e); }
}

// ---------------------------------------------------------------- prompt

/** The prompt sent with a Solve this request. */
export function solvePrompt(o: { ids: string[]; page: number; preview: boolean; extra?: string; stream?: boolean }): string {
  return [
    `Solve this problem from my board, step by step, for my class.${o.extra ? ` ${o.extra}` : ""}`,
    "",
    `The picture shows what I selected on page ${o.page} (item ids: ${o.ids.slice(0, 60).join(", ")}${o.ids.length > 60 ? ", …" : ""}).`,
    "Read the problem from the picture.",
    "",
    "Please:",
    o.stream
      ? "1. Work it out step by step, checking every step and all the arithmetic as you go."
      : "1. Work out the solution, then check every step and all the arithmetic before writing anything.",
    o.stream ? STREAM_INSTRUCTIONS : `2. Call write_handwriting once, with anchor {"item_ids": [the ids above]} so it goes right below the problem. One short step per line (under about 30 characters), maths in $…$ (e.g. "$2x = 4$", "$x = \\frac{4}{2}$"). Don't copy the problem out again; finish with the answer on its own line.`,
    "3. Keep to the level of the problem: the method a school student would use, no shortcuts they haven't met.",
    "4. While you explain, you may use point_at to circle the part of the board you are talking about.",
    "5. Then explain the steps in this chat in 2 to 4 short sentences.",
    o.stream
      ? "The class watches each line appear as you write it."
      : o.preview
      ? "The teacher checks the solution before the class sees it: when write_handwriting answers status \"preview\", it is waiting for their approval. Do not call it again, and never write the solution any other way."
      : "It is written on the board straight away, so be sure it is right first.",
  ].join("\n");
}

// ---------------------------------------------------------------- flow

const allowed = () => !isView() || solvePrefs.read().students;

/** Wait until the chat relay is connected (the teacher may be pairing). */
function waitForChat(ms: number): Promise<boolean> {
  if (chatOnline()) return Promise.resolve(true);
  return new Promise((resolve) => {
    createRoot((dispose) => {
      const t = setTimeout(() => { dispose(); resolve(false); }, ms);
      createEffect(on(chatOnline, (ok) => { if (ok) { clearTimeout(t); dispose(); resolve(true); } }));
    });
  });
}

let armed = false;
/** "Solve what I select": switch to the lasso; the next selection is solved. */
export function armSolve() {
  if (!allowed()) return showToast("Ask your teacher to turn on Solve this for students.");
  armed = true;
  c.setTool("lasso");
  showToast("Lasso the problem to solve.", 3200);
}

/** Solve with the magic pen's AI: the first line is on the board in seconds.
 * Resolves when the last is written; Stop keeps what is there. */
async function solveWithPen(ids: string[], extra?: string): Promise<boolean> {
  const { bounds: b, text } = pen.selected();
  const job = pen.penJob("Solving", b && { x: b.x, y: b.y + b.h + 40 });
  const preview = isView() || (solvePrefs.read().preview && !classModeOn());
  const held: string[] = [];
  if (!preview) startStream(ids, null, b ?? undefined, "Magic pen");
  let buf = "", said = "";
  const take = (raw: string) => {
    const line = solutionLine(raw);
    if (!line || job.signal.aborted) return;
    if (preview) return void held.push(line);
    setPenDoing("Writing");
    writeLine(line);
  };
  // The pen rides the line being written.
  const follow = setInterval(() => {
    const [x, y] = c.board.reveal_tip();
    if (x !== undefined) setPenHome({ x, y, page: c.board.page_index() + 1 });
  }, 40);
  let failed = "", wrote = 0;
  try {
    const image = await pen.picture(ids);
    await pen.penText({ task: "solve", prompt: extra, image, text }, (t) => {
      said += t;
      buf += t;
      for (let nl = buf.indexOf("\n"); nl >= 0; nl = buf.indexOf("\n")) {
        take(buf.slice(0, nl));
        buf = buf.slice(nl + 1);
      }
    }, job.signal);
    take(buf);
    console.info(`[solve this] wrote:\n${said}`);
  } catch (e) {
    if (!job.signal.aborted) failed = pen.penError(e);
  }
  try {
    if (!preview) wrote = finishStream();
    if (failed) showToast(`Solve this: ${failed}`, 5000);
    else if (!job.signal.aborted && !wrote && !held.length) showToast("The AI could not read that problem. Select just the problem, or write it a little larger.", 4200);
    if (held.length && !job.signal.aborted && !failed) {
      const op = withDefaults({ lines: held, anchor: { item_ids: ids } });
      const redo = (note: string) => {
        c.board.select_json(JSON.stringify(ids));
        void solve({ prompt: `Your last answer was: ${held.join(" ; ")}. Change it: ${note}` });
      };
      setPending((l) => [...l, { id: ++nextId, agent: "Magic pen", op, lines: held, at: Date.now(), redo }]);
    }
    // Still the pen's (and Stop's) until the last stroke is drawn.
    while (!job.signal.aborted && c.board.reveal_state().length) await new Promise((r) => setTimeout(r, 100));
    if (job.signal.aborted && wrote) revealAll();
  } finally {
    clearInterval(follow);
    pen.endPenJob(job);
  }
  return !failed;
}

/** Solve the selected problem (or arm the lasso when nothing is selected). */
export async function solve(opts: { prompt?: string; source?: string } = {}): Promise<boolean> {
  if (!allowed()) { showToast("Ask your teacher to turn on Solve this for students."); return false; }
  const ids = selectionIds();
  if (!ids.length) { armSolve(); return false; }
  if (solving()) return false;
  setSolving(true);
  try {
    if (pen.penReady()) return await solveWithPen(ids, opts.prompt);
    const page = c.board.page_index() + 1;
    // Class mode (or no teacher check): stream the solution line by line.
    const preview = isView() || (solvePrefs.read().preview && !classModeOn());
    const stream = !preview && aiPrefs.read().streamSolve;
    const text = solvePrompt({ ids, page, preview, extra: opts.prompt, stream });
    // Context: the selection as JSON, and a picture of it.
    const ctx: any[] = [];
    let problem: { x: number; y: number; w: number; h: number } | undefined;
    let below: { x: number; y: number; w: number; h: number } | undefined;
    try {
      const sel = c.board.live_apply(JSON.stringify({ op: "get_selection" }), "Teacher");
      ctx.push({ kind: "selection", uri: `rupok://board/page/${page}/selection`, text: sel });
      const b = JSON.parse(sel).bounds;
      if (b) problem = b;
      if (b) below = { x: b.x, y: b.y + b.h + 24, w: Math.max(420, b.w), h: Math.max(120, b.h * 1.4) };
    } catch { /* read failed */ }
    try {
      const snap = await renderSnapshot(c, { page, item_ids: ids, width: 1568 }, "Teacher");
      ctx.push({ kind: "image", data: snap.png });
    } catch { /* no picture */ }
    // The board is where the class looks: open the chat only when it still
    // has to be connected; the API-key chat just starts in the background.
    if (!chatOnline()) openAiPanel();
    else if (apiOn() && chatStatus().state === "idle") apiHandle({ t: "start" });
    if (!(await waitForChat(90_000))) {
      showToast("Connect your AI assistant to solve problems (the AI button, top right).", 4200);
      return false;
    }
    if (chatBusy()) {
      showToast("The assistant is still busy. Try again when it has finished.");
      return false;
    }
    const label = "Solve this";
    setChat("items", (l) => [...l, { kind: "user", id: `solve${++nextId}`, text: label, context: [`Selection (${ids.length})`] } as any]);
    chatSend({ t: "prompt", text, context: ctx });
    notePrompt(text, "solve");
    // The class sees the AI thinking right where the solution will appear.
    const card = startCard({ source: "solve", kind: "handwriting", title: label, step: "Thinking…", rect: below, page });
    if (stream) startStream(ids, card, problem);
    lastProblem = ids.slice();
    return true;
  } finally {
    setSolving(false);
  }
}

let lastProblem: string[] = [];

// ------------------------------------------------- write_handwriting ops

/** Fill the board's defaults into an agent's `write_handwriting` op. */
function withDefaults(op: any): any {
  const p = solvePrefs.read();
  const out = { ...op };
  if (out.style == null) out.style = p.style;
  if (out.speed == null) out.speed = p.speed;
  // A classroom panel: never smaller than the back row reads (boardSize.ts).
  const cap = readableCapPx();
  if (out.size == null && cap) out.size = Math.round(cap / camera()[2]);
  if (out.step_mode == null) out.step_mode = mode() === "teach" && p.teachStep ? "one-line-per-click" : "all";
  if (out.anchor == null && lastProblem.length && !selectionIds().length) out.anchor = { item_ids: lastProblem };
  return out;
}

/** Called by live.ts for an agent's `write_handwriting`: hold it for the
 * teacher's check (preview), or write it now. Returns the agent's result. */
export function onWriteOp(op: any, agent: string): any {
  const full = withDefaults(op);
  const lines: string[] = Array.isArray(op.lines) ? op.lines.map(String) : [];
  if (!lines.some((l) => l.trim())) throw new Error("lines must contain at least one line to write");
  // Class mode writes straight away (the teacher can Undo); else the check.
  if (solvePrefs.read().preview && !classModeOn()) {
    const item: PendingSolution = { id: ++nextId, agent, op: full, lines, at: Date.now() };
    setPending((l) => [...l, item]);
    return {
      status: "preview",
      lines: lines.length,
      note: "The teacher is checking your solution before the class sees it; it is written on the board when they approve. Do not call write_handwriting again for it. Explain the steps in the chat now.",
    };
  }
  return writeNow(full, agent);
}

function writeNow(op: any, agent: string): any {
  const mixed = writeMixed(op, agent);
  if (mixed) return mixed;
  let result: any;
  try {
    result = JSON.parse(c.board.live_apply(JSON.stringify({ ...op, op: "write_handwriting" }), agent));
  } catch (e) {
    let body: any;
    try { body = JSON.parse(String(e)); } catch { body = { error: String((e as any)?.message ?? e) }; }
    throw new Error(body.error ?? "the board could not write that");
  }
  c.sync(true);
  watchReveal();
  return result;
}

/** "Write it on the board": the teacher approved a held solution. */
export function approve(id: number) {
  const p = pending().find((x) => x.id === id);
  if (!p) return;
  setPending((l) => l.filter((x) => x.id !== id));
  try {
    const r = writeNow(p.op, p.agent);
    if (r?.note && /new page/.test(r.note)) showToast("No room here: the solution continues on a new page.");
  } catch (e: any) {
    showToast(String(e?.message ?? e));
  }
}

/** The teacher wants a different solution: discard this one and tell the agent why. */
export function askChange(id: number, note: string) {
  const t = note.trim();
  if (!t) return;
  const redo = pending().find((x) => x.id === id)?.redo;
  discard(id);
  if (redo) return redo(t);
  if (!chatOnline()) return showToast("The assistant is not connected.");
  if (chatBusy()) return showToast("The assistant is still busy. Try again when it has finished.");
  setChat("items", (l) => [...l, { kind: "user", id: `solve${++nextId}`, text: t, context: [] } as any]);
  chatSend({
    t: "prompt",
    text: `I did not write that solution on the board. Please change it: ${t}\nThen call write_handwriting again with the new lines (same anchor).`,
    context: [],
  });
}

export function discard(id: number) {
  setPending((l) => l.filter((x) => x.id !== id));
}

// --------------------------------------------------------------- reveal

let raf = 0;
/** Follow the engine's reveal (for the chip and Next). */
export function watchReveal() {
  cancelAnimationFrame(raf);
  const step = () => {
    const s = Array.from(c.board.reveal_state());
    setReveal(s.length ? s : null);
    if (s.length) raf = requestAnimationFrame(step);
  };
  step();
}

/** Presenter Next while writing: next line (step mode) or show all. */
export function revealNext(): boolean {
  const s = reveal();
  if (!s) return false;
  const [, , , gate, lines] = s;
  if (gate < lines) c.board.reveal_next();
  else c.board.reveal_finish();
  watchReveal();
  return true;
}

export function revealAll() {
  c.board.reveal_finish();
  watchReveal();
}

// ----------------------------------------------------------------- init

let started = false;
export function initSolve() {
  if (started) return;
  started = true;
  pushGlyphs();
  createRoot(() => {
    createEffect(on(glyphs, pushGlyphs, { defer: true }));
    // "Solve what I select": solve as soon as something is lassoed.
    createEffect(on(selectionIds, (ids) => {
      if (armed && ids.length) {
        armed = false;
        // Let the lasso gesture finish first.
        setTimeout(() => void solve(), 250);
      }
    }, { defer: true }));
  });
  c.nextHooks.push(revealNext);
  const host = document.createElement("div");
  host.className = "solve-host";
  document.body.appendChild(host);
  render(SolveLayer, host);
  (window as any).rupokSolve = { solve, armSolve, approve, discard, revealNext, revealAll, pending, reveal, solvePrompt, prefs: solvePrefs, calibrate: () => setCalibrateOpen(true) };
}
