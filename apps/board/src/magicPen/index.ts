// The magic pen: the teacher says "draw a plant cell" and a pen draws it on
// the board, outline first, then each part, then the labels, starting about
// a second later. Built for latency: one fast model call (no thinking, no
// tools, no history) that streams one drawing command per line
// (parse.ts); each line is drawn the moment it is complete, while the model
// is still writing the next. The engine's draw-on reveal animates every
// stroke and a pen cursor (MagicPenCursor.tsx) rides its tip.
//
// Lines arrive faster than the pen draws, so they wait in a queue and each
// is put on the board only when the pen has finished the one before: parts
// and their labels appear in the order they were written. Each line is its
// own undo step; the toast's Undo takes back the whole drawing.
//
// Who runs the model (penText, providers.ts): the teacher's own key for any
// provider, straight from this device; the AI assistant they connected, on
// its subscription (agent.ts); or Rupok Cloud (POST /api/v1/ai/draw) on their
// AI credits. All send the prompts in prompts.ts.
//
// What a model is bad at, the board does: the points of a graph (graph.ts),
// how wide writing is and keeping one line of it off another (parse.ts).

import Anthropic from "@anthropic-ai/sdk";
import { controller as c } from "../controller";
import { claudeKey } from "../handwriting";
import { cloud, cloudUser } from "../cloud/account";
import { CloudError, explain } from "../cloud/api";
import { camera, color, hex, pageIndex, pages, showToast, sizes } from "../state";
import { inkForBoard } from "../dock";
import { setAiToast, undoToast } from "../aiAction/state";
import { renderSnapshot } from "../snapshot";
import { readableCapPx } from "../boardSize";
import { solvePrefs } from "../solve/state";
import * as inkSound from "../inkSound";
import { brushOf } from "../brushes";
import { type Cmd, HANDS, type Hand, type InkStroke, LineParser, type Pt, type Rect, arcPoints, areas, around, canHandwrite, freeBox, halve, inkOf, placeText, polyline, settle, smooth, strokesOnGrid, textWidth } from "./parse";
import { penBusy, setPenBusy, setPenDoing, setPenHidden, setPenHome, setPenTip } from "./state";
import { penAi, penModel, penProvider, penRoute, penRouteLabel, streamOpenAi } from "./providers";
import { DRAW_SYSTEM, MATH_PROMPT, SOLVE_AS_DRAWING, SOLVE_SYSTEM, drawText, solveText } from "./prompts";

// Models: one for drawing from words (voice, agents), so the pen starts at
// once; a sharp one that can see for work from a selection (Solve this, Fix
// this, Visualize…). Presets and the teacher's choice: providers.ts.
const AGENT = "Magic pen";

/** One model call for the pen: a drawing (command lines), Convert to maths
 * (LaTeX lines) or Solve this (the solution's lines). */
interface PenAsk {
  task: "draw" | "math" | "solve";
  prompt?: string;
  /** Canvas height on the 1000-wide grid. */
  height?: number;
  dark?: boolean;
  sharp?: boolean;
  image?: string;
  text?: string;
  where?: string;
  strokes?: string;
}

/** The model's text, piece by piece as it is written. The own-key path
 * builds the prompts here; Rupok Cloud builds the very same ones
 * (prompts.ts, copied to the server) from these fields. */
export async function penText(ask: PenAsk, onText: (t: string) => void, signal?: AbortSignal): Promise<void> {
  const route = penRoute();
  if (!route) throw new Error(PEN_NEEDS);
  if (route !== "cloud") {
    const sharp = ask.task !== "draw" || !!ask.sharp;
    const system = ask.task === "solve" ? SOLVE_SYSTEM : ask.task === "draw" ? DRAW_SYSTEM : undefined;
    const text = ask.task === "math" ? MATH_PROMPT
      : ask.task === "solve" ? solveText({ prompt: ask.prompt, text: ask.text })
      : drawText({ prompt: ask.prompt ?? "", height: ask.height ?? 562, dark: ask.dark, image: !!ask.image, text: ask.text, where: ask.where, strokes: ask.strokes });
    if (route === "agent") return (await import("./agent")).askAgent({ system: system ?? "", text, image: ask.image }, onText, signal);
    if (penProvider().id !== "anthropic") return streamOpenAi({ system, text, image: ask.image, sharp }, onText, signal);
    const model = penModel(sharp);
    const client = new Anthropic({ apiKey: claudeKey(), dangerouslyAllowBrowser: true, maxRetries: 1 });
    const stream = client.messages.stream(
      {
        model,
        max_tokens: ask.task === "math" ? 1500 : ask.task === "solve" ? 8000 : 4000,
        // A wrong solution is worse than a late one: Claude may think first.
        // A drawing streams at once.
        thinking: ask.task === "solve" ? { type: "adaptive" } : noThinking(model),
        output_config: { effort: "low" },
        system: system ? [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] : undefined,
        messages: [{
          role: "user",
          content: [
            ...(ask.image ? [{ type: "image" as const, source: { type: "base64" as const, media_type: "image/png" as const, data: ask.image } }] : []),
            { type: "text" as const, text },
          ],
        }],
      },
      { signal },
    );
    stream.on("text", onText);
    if ((await stream.finalMessage()).stop_reason === "refusal") throw new Error("Claude declined to do that. Try saying it another way.");
    return;
  }
  // Rupok Cloud streams the model's text back as plain text; a failure part
  // way is a last "#!error …" line (a comment the parser already skips).
  // ponytail: the server knows drawings and maths; a solution is a drawing of
  // text lines to it (solutionLine reads them). A solve task there if its
  // solutions come out worse than the own key's.
  const body = ask.task === "solve" ? { ...ask, task: "draw", sharp: true, prompt: `${SOLVE_AS_DRAWING} ${ask.prompt ?? ""}`.trim().slice(0, 500) } : ask;
  const res = await cloud.raw("POST", "/ai/draw", JSON.stringify(body), { "Content-Type": "application/json" }, false, signal);
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let all = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const t = dec.decode(value, { stream: true });
    all += t;
    onText(t);
  }
  const failed = /#!error (.*)\s*$/.exec(all);
  if (failed) throw new Error(failed[1].trim());
}

/** Thinking off, the way each Claude takes it (the newest Opus always thinks). */
const noThinking = (model: string) =>
  /sonnet-5-5/.test(model) ? { type: "between_tools" as const } : /opus-5-5|fable|mythos/.test(model) ? undefined : { type: "disabled" as const };

/** A sentence the teacher can act on. */
export const penError = (e: any): string =>
  e instanceof Anthropic.AuthenticationError ? "Claude did not accept the API key (Settings › AI)."
  : e instanceof CloudError && e.code === "insufficient_credits" ? "Out of Rupok AI credits. Top up, or use your own AI key in Settings › AI › Magic pen."
  : e instanceof CloudError ? explain(e)
  : String(e?.message ?? e);

export interface PenBox { x: number; y: number; w: number; h: number }

interface Run {
  ac: AbortController;
  queue: Cmd[];
  box: PenBox;
  /** 1-based page the drawing goes on (it stays there if the teacher flips). */
  page: number;
  ops: number;
  /** Canvas height on the 1000-wide grid, and the writing on it so far. */
  H: number;
  texts: Rect[];
  /** Every line on it so far, as points: writing keeps off them (parse.ts settle). */
  inked: Pt[];
  ink: { color?: string; width?: number };
  /** The teacher's pen style (chalk, marker…), for everything the pen draws. */
  brush: string;
  /** What the model wrote, for the console when a drawing comes out wrong. */
  said: string;
  /** Undo steps made for this drawing before the pen started (Fix this
   * removes the rough original first). */
  before: number;
  label: string;
  streaming: boolean;
  vv?: Uint8Array;
  error?: string;
}

let run: Run | null = null;
/** The magic pen's writing sound is playing. */
let penVoice = false;
let raf = 0;
export const penReady = () => penRoute() !== null;
/** Get a connected assistant ready before the ask (providers need nothing). */
export const warmPen = async () => { if (penRoute() === "agent") (await import("./agent")).warmAgent(); };
export const PEN_NEEDS = "The magic pen needs an AI: connect yours with the AI button (Claude, ChatGPT or Gemini on your own subscription), or set one up in Settings › AI › Magic pen.";

// ------------------------------------------------------------------ jobs

/** What the pen is doing now, from the tap to the last stroke: one job at a
 * time, and one Stop for all of it (reading the picture, thinking, drawing). */
let job: AbortController | null = null;

export function penJob(doing: string, home: { x: number; y: number } | null): AbortController {
  stopMagicPen();
  job = new AbortController();
  setPenHidden(false);
  setPenDoing(doing);
  setPenHome(home && { ...home, page: c.board.page_index() + 1 });
  setPenBusy(true);
  return job;
}

export function endPenJob(ac: AbortController) {
  if (job !== ac) return;
  job = null;
  setPenTip(null);
  setPenHome(null);
  setPenBusy(false);
}

/** The boxes of what is on the page (slide px), but for `skip`'s items. */
function contents(skip?: Set<string>): Rect[] {
  try {
    const p = JSON.parse(c.board.live_apply(JSON.stringify({ op: "get_page" }), "Teacher"));
    return (p.items ?? []).filter((i: any) => !skip?.has(i.id ?? i.item_id)).map((i: any) => i.geometry).filter((g: any) => g && [g.x, g.y, g.w, g.h].every(Number.isFinite));
  } catch {
    return [];
  }
}

/** What is already in `box`, in words the model can use: areas on its grid. */
function already(box: PenBox, skip?: PenBox): string {
  const s = 1000 / box.w, H = box.h * s;
  const inside = (r: Rect, b: PenBox) => r.x < b.x + b.w && b.x < r.x + r.w && r.y < b.y + b.h && b.y < r.y + r.h;
  const list = areas(contents().filter((r) => inside(r, box) && !(skip && inside(r, skip))), 30)
    .sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 12)
    .map((r) => {
      const at = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)));
      return `x ${at((r.x - box.x) * s, 1000)} to ${at((r.x + r.w - box.x) * s, 1000)}, y ${at((r.y - box.y) * s, H)} to ${at((r.y + r.h - box.y) * s, H)}`;
    });
  return list.length ? `Already on the canvas: ${list.join("; ")}. Draw in the clear space, never over these.` : "";
}

/** Where to draw: from the tapped point to the page's edges or the first thing
 * in the way, else the largest clear part of the page. Null: the page is full. */
export function penBoxAt(x?: number, y?: number): PenBox | null {
  const frame = pages()[pageIndex()]?.frame;
  const W = frame?.w ?? 1920, H = frame?.h ?? 1080, m = 40;
  const taken = areas(contents(), 24);
  if (x !== undefined && y !== undefined) {
    const b = freeBox({ x, y, w: W - x - m, h: H - y - m }, taken, { w: 600, h: 380 });
    if (b) return b;
  }
  return freeBox({ x: m * 2, y: m * 2, w: W - m * 4, h: H - m * 4 }, taken, { w: 600, h: 380 });
}

/** Where to draw about a selection (slide px bounds): the larger free area
 * right of it or below it, or null when neither is big enough. */
export function penBoxBeside(b: PenBox): PenBox | null {
  const frame = pages()[pageIndex()]?.frame;
  const W = frame?.w ?? 1920, H = frame?.h ?? 1080, m = 40, gap = 40;
  const right = { x: b.x + b.w + gap, y: m, w: W - (b.x + b.w + gap) - m, h: H - 2 * m };
  const below = { x: m, y: b.y + b.h + gap, w: W - 2 * m, h: H - (b.y + b.h + gap) - m };
  const fits = (r: PenBox) => r.w >= 600 && r.h >= 380;
  const score = (r: PenBox) => (fits(r) ? Math.min(r.w, r.h * 16 / 9) : 0);
  const best = score(right) >= score(below) ? right : below;
  return fits(best) ? best : null;
}

/** What the teacher selected, for "Visualize this" and the like: a PNG
 * (base64) of it and any typed text in it. */
export interface PenContext {
  image?: string;
  text?: string;
  /** The selected strokes as points on the canvas grid (Fix this, the teacher's own ask). */
  strokes?: string;
  /** Where the selection and the free room are on the canvas (the teacher's own ask). */
  where?: string;
  /** Default colour and width (slide px) for lines that name none: the original's. */
  ink?: { color?: string; width?: number };
  sharp?: boolean;
  before?: number;
  label?: string;
  /** What is on the canvas when the pen gets the whole page (grid units): other things' boxes, the selection's lines. */
  avoid?: { texts: Rect[]; ink: Pt[] };
  /** The job this drawing carries on (it read the selection first). */
  job?: AbortController;
}

/** Draw `prompt` in `box` (null: on a new page, this one is full). Resolves when the drawing is finished (or failed);
 * a new drawing stops the one before. */
export async function magicDraw(prompt: string, at: PenBox | null = penBoxAt(), ctx: PenContext = {}): Promise<{ commands: number; page: number; error?: string }> {
  if (!penReady()) throw new Error(PEN_NEEDS);
  let box = at;
  if (!box) {
    c.board.live_apply(JSON.stringify({ op: "add_page_after_current", show: true }), AGENT);
    c.sync(true);
    box = penBoxAt()!;
    ctx = { ...ctx, before: (ctx.before ?? 0) + 1 };
  }
  const ac = ctx.job ?? penJob("Thinking", null);
  const before = ctx.before ?? 0;
  const H = Math.round((1000 * box.h) / box.w);
  const grid = 1000 / box.w;
  const r: Run = {
    ac, queue: [], box, page: c.board.page_index() + 1, ops: before, before, H,
    // Labels keep off what is on the page too.
    texts: ctx.avoid ? ctx.avoid.texts : before ? [] : contents().map((t) => ({ x: (t.x - box.x) * grid, y: (t.y - box.y) * grid, w: t.w * grid, h: t.h * grid })),
    inked: ctx.avoid?.ink ?? [],
    ink: { ...teacherPen(), ...definedOnly(ctx.ink ?? {}) }, brush: brushOf("pen"), said: "",
    label: ctx.label ?? "drew on the board", streaming: true, vv: before ? c.board.live_version() : undefined,
  };
  run = r;
  setPenDoing("Thinking");
  setPenHome({ x: box.x + box.w / 2, y: box.y + box.h / 3, page: r.page });
  pump();
  const parser = new LineParser(minTextPx() * 0.85 * grid);
  const bg = pages()[pageIndex()]?.bg_color ?? 0xffffffff;
  const route = penRoute();
  try {
    const ask: PenAsk = {
      task: "draw", prompt, height: H, dark: (bg >>> 8) < 0x808080, sharp: !!ctx.sharp,
      image: ctx.image, text: ctx.text, where: ctx.where || (before ? undefined : already(box)) || undefined, strokes: ctx.strokes,
    };
    await penText(ask, (d) => { r.said += d; if (run === r) r.queue.push(...parser.feed(d)); }, r.ac.signal);
    r.queue.push(...parser.end());
    console.info(`[magic pen] wrote (${penRouteLabel()}):\n${r.said}`);
  } catch (e: any) {
    if (!r.ac.signal.aborted) {
      r.error = penError(e);
      // The teacher's own AI failed (Ollama not running, a bad key…): offer
      // Rupok Cloud, never switch to it silently (it bills their credits).
      if (route !== "cloud" && cloudUser())
        setAiToast({ id: Date.now(), agent: AGENT, label: r.error, action: { label: "Use Rupok Cloud", run: () => { penAi.write({ source: "cloud" }); setAiToast(null); } } });
      else showToast(`Magic pen: ${r.error}`);
    }
  } finally {
    r.streaming = false;
  }
  // Wait for the pen to finish what is queued.
  await new Promise<void>((done) => {
    const wait = () => (run === r && (r.queue.length || reveal().length) ? setTimeout(wait, 100) : done());
    wait();
  });
  return { commands: r.ops, page: r.page, ...(r.error ? { error: r.error } : {}) };
}

/** Stop whatever the pen is doing: what is already on the board stays (and
 * can be undone). */
export function stopMagicPen() {
  const r = run;
  if (!r) {
    const ac = job;
    if (ac) { ac.abort(); endPenJob(ac); }
    return;
  }
  r.ac.abort();
  r.queue.length = 0;
  // The lines already on their way appear at once instead of drawing on.
  c.board.reveal_finish();
  c.sync(true);
  finish(r);
}

const reveal = () => Array.from(c.board.reveal_state());

/** Each frame: move the pen cursor; when the pen is free, draw the next line. */
function pump() {
  cancelAnimationFrame(raf);
  const step = () => {
    const r = run;
    if (!r) return setPenTip(null);
    const tip = Array.from(c.board.reveal_tip());
    if (tip.length) setPenHome({ x: tip[0], y: tip[1], page: r.page });
    // The class hears the magic pen write, in the teacher's pen sound.
    if (tip.length && inkSound.soundsOn()) {
      const t = performance.now();
      if (!penVoice) inkSound.down(inkSound.MAGIC, inkSound.kindOfBrush(brushOf("pen")), tip[0], tip[1], t);
      penVoice = true;
      inkSound.move(inkSound.MAGIC, tip[0], tip[1], t, 0.6);
    } else if (penVoice) {
      inkSound.up(inkSound.MAGIC);
      penVoice = false;
    }
    setPenTip(tip.length ? { x: tip[0], y: tip[1], page: r.page } : null);
    // Labels pop in without a reveal: draw on until something is animating.
    while (r.queue.length && !reveal().length) draw(r, r.queue.shift()!);
    if (!r.streaming && !r.queue.length && !reveal().length) return finish(r);
    raf = requestAnimationFrame(step);
  };
  step();
}

function finish(r: Run) {
  if (run !== r) return;
  run = null;
  if (penVoice) inkSound.up(inkSound.MAGIC);
  penVoice = false;
  cancelAnimationFrame(raf);
  endPenJob(r.ac);
  if (r.ops === r.before) {
    // Nothing drawn: put back what was removed for it (Fix this).
    for (let i = 0; i < r.before; i++) c.board.undo();
    if (r.before) c.sync(true);
    if (!r.error && !r.ac.signal.aborted) showToast("The magic pen could not draw that. Try saying it another way.");
    return;
  }
  undoToast(c.board, AGENT, r.label, r.ops, r.vv);
}

/** The smallest label the pen writes unless it must shrink to fit (slide px
 * of a 1080 px page): 15 pt on a normal slide, 20 pt on a classroom panel
 * (boardSize.ts). More than that and a diagram is all letters. */
const minTextPx = () => (readableCapPx() ? 40 : 30);
/** Writing's size on the canvas grid (`s` slide px a unit): what the model
 * asked for, kept between a label the class can read and a page title. */
const textSize = (asked: number | undefined, s: number) => Math.min(72 / s, Math.max(asked ?? 24, minTextPx() / s));

/** The teacher's pen now: its colour (readable on this page, as their own ink
 * is) and thickness. The magic pen writes with it unless told otherwise. */
function teacherPen(): { color: string; width: number } {
  const bg = pages()[pageIndex()]?.bg_color ?? 0xffffffff;
  return { color: hex(inkForBoard(color(), (bg >>> 8) < 0x808080)).slice(0, 7), width: sizes().pen ?? 4 };
}
const definedOnly = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/** Smallest writing the pen makes when it shrinks text to fit (slide px). */
const MIN_TEXT = 20;

/** A line of writing with its left end at x and its middle at y (slide px):
 * handwriting where the board has the letters, text in the handwritten face for Bangla (no stroke letters yet).
 * Brisker when the model is well ahead of the pen: a class doesn't wait for every number on an axis. */
function writeOp(r: Run, text: string, x: number, y: number, size: number, color?: string, hand?: Hand): Record<string, unknown> {
  return canHandwrite(text)
    ? { op: "write_handwriting", page: r.page, lines: [text], anchor: { x, y: y - size * 0.5 }, size: size * 0.7, color: color ?? r.ink.color, style: hand ? HANDS[hand] : solvePrefs.read().style, step_mode: "all", speed: r.queue.length > 6 ? 2.5 : 1 }
    : { op: "add_text", hand: true, page: r.page, text, x, y: y - size * 0.6, size, color: color ?? r.ink.color };
}

/** One command onto the board, in slide px. */
function draw(r: Run, cmd: Cmd) {
  const { box } = r;
  const s = box.w / 1000;
  const P = (p: Pt): [number, number] => [box.x + p[0] * s, box.y + p[1] * s];
  const o = cmd.o;
  const width = o.width ? Math.min(24, Math.max(2, o.width * Math.max(1, s * 0.8))) : r.ink.width ?? Math.min(24, Math.max(2, 4 * Math.max(1, s * 0.8)));
  const style = { page: r.page, color: o.color ?? r.ink.color, width };
  const ops: Record<string, unknown>[] = [];
  let drawOn = false;
  // Writing goes where it was asked for, or to the nearest place clear of
  // every line and word, the ones still to be drawn too. Long text near an
  // edge takes two lines. Returns how far it moved; null: no room, left out.
  const ink = () => [...r.inked, ...r.queue.flatMap((q) => inkOf(q))];
  const write = (text: string, x: number, y: number, align?: "center" | "right", spots?: { at: Pt; align?: "center" | "right" }[], must = true): Pt | null => {
    const size = textSize(o.size, s);
    const edge = Math.max(60, align === "right" ? x - 8 : align === "center" ? 2 * Math.min(x - 8, 992 - x) : 992 - x);
    // Room the model gave (fit=) is kept to; near the page's edge, writing
    // gives up a little size, then moves in (around).
    const place = (t: string, x: number, align?: "center" | "right") => placeText(t, x, placeText(t, x, size, { fit: edge }, 0.8 * size).size, { fit: o.fit, align }, MIN_TEXT / s);
    const lines = !spots && place(text, x, align).size < 0.85 * size ? halve(text) : [text];
    const sz = Math.min(...lines.map((t) => place(t, x, align).size)), h = sz * (1.25 * lines.length - 0.3);
    const box = (x: number, y: number, align?: "center" | "right"): Rect => {
      const at = lines.map((t) => placeText(t, x, sz, { align }));
      const left = Math.min(...at.map((t) => t.x));
      return { x: left, y: y - h / 2, w: Math.max(...at.map((t) => t.w)), h };
    };
    const want = box(x, y, align);
    const near = spots ? [want, ...spots.map((p) => box(p.at[0], p.at[1], p.align))] : around(want, r.H);
    const { at: got, clear } = settle(near, r.texts, ink(), r.H);
    if (!clear && !must) return null;
    r.texts.push(got);
    lines.forEach((t, i) => {
      const w = sz * textWidth(t), x = align === "center" ? (got.w - w) / 2 : align === "right" ? got.w - w : 0;
      const p = P([got.x + x, got.y + sz * (1.25 * i + 0.475)]);
      ops.push(writeOp(r, t, p[0], p[1], sz * s, o.color, o.hand));
    });
    return [got.x - want.x, got.y - want.y];
  };
  switch (cmd.k) {
    case "ellipse":
      ops.push({ op: "add_shape", shape: "ellipse", ...style, x: box.x + (cmd.cx - cmd.rx) * s, y: box.y + (cmd.cy - cmd.ry) * s, w: 2 * cmd.rx * s, h: 2 * cmd.ry * s, fill: o.fill, dashed: o.dash });
      break;
    case "rect":
      ops.push({ op: "add_shape", shape: cmd.round ? "rrect" : "rect", ...style, x: box.x + cmd.x * s, y: box.y + cmd.y * s, w: cmd.w * s, h: cmd.h * s, fill: o.fill, dashed: o.dash });
      break;
    case "line": case "arrow": {
      const [x1, y1] = P(cmd.a), [x2, y2] = P(cmd.b);
      ops.push({ op: "add_shape", shape: cmd.k, ...style, x: x1, y: y1, w: x2 - x1, h: y2 - y1, dashed: o.dash });
      break;
    }
    case "poly":
      ops.push({ op: "draw_stroke", ...style, points: polyline(cmd.pts, cmd.closed).map(P) });
      drawOn = true;
      break;
    case "arc":
      ops.push({ op: "draw_stroke", ...style, points: arcPoints(cmd.cx, cmd.cy, cmd.r, cmd.from, cmd.to).map(P) });
      drawOn = true;
      break;
    case "curve":
      ops.push({ op: "draw_stroke", ...style, points: smooth(cmd.pts, cmd.closed).map(P) });
      drawOn = true;
      break;
    case "dots": {
      const d = Math.max(4, (o.size ?? 10) * s);
      ops.push({ op: "draw_stroke", page: r.page, color: o.color ?? r.ink.color, strokes: cmd.pts.map((p) => { const [x, y] = P(p); return { points: [[x, y], [x + 0.5, y]], width: d }; }) });
      drawOn = true;
      break;
    }
    case "label": {
      // The text sits on the side away from the part it points at.
      const textRight = !cmd.to || cmd.to[0] < cmd.at[0];
      const gap = textSize(o.size, s) * 0.3;
      const [dx, dy] = write(cmd.text, textRight ? cmd.at[0] + gap : cmd.at[0] - gap, cmd.at[1], textRight ? undefined : "right")!;
      if (cmd.to) {
        const start: Pt = [cmd.at[0] + dx, cmd.at[1] + dy], from = P(start);
        r.inked.push(...polyline([start, cmd.to], false, 5));
        ops.unshift({ op: "draw_stroke", page: r.page, color: o.color ?? r.ink.color, width: Math.max(2, width * 0.6), points: smooth([from, P(cmd.to)], false) });
        drawOn = true;
      }
      break;
    }
    case "text":
      write(cmd.text, cmd.at[0], cmd.at[1], o.align, cmd.spots, cmd.must);
      break;
  }
  r.inked.push(...inkOf(cmd));
  // A sparkle as the pen starts its drawing.
  if (ops.length && r.ops === r.before) {
    inkSound.sparkle();
    setPenDoing("Drawing");
  }
  for (const op of ops) {
    // The part's own brush (an illustrator's choice), else the teacher's pen style.
    const brush = cmd.o.brush ?? r.brush;
    if (op.op === "draw_stroke" && brush !== "pen") op.brush = brush;
    const clean = Object.fromEntries(Object.entries(op).filter(([, v]) => v !== undefined));
    let res: any;
    try {
      res = JSON.parse(c.board.live_apply(JSON.stringify(clean), AGENT));
    } catch (e) {
      console.warn("rupok: the magic pen could not draw a line", clean, e);
      continue;
    }
    if (drawOn && op.op === "draw_stroke" && Array.isArray(res.item_ids)) c.board.reveal_draw_on(JSON.stringify(res.item_ids));
    r.ops++;
    // Shapes stay smart shapes (resizable, fillable) in the teacher's pen style.
    if (op.op === "add_shape" && brush !== "pen" && Array.isArray(res.item_ids)) {
      try {
        c.board.live_apply(JSON.stringify({ op: "restyle_items", page: r.page, item_ids: res.item_ids, brush }), AGENT);
        r.ops++;
      } catch { /* the plain pen it is */ }
    }
  }
  c.sync(true);
  r.vv = c.board.live_version();
}

/** Fix this (the selection toolbar's AI menu). */
export const FIX_PROMPT = "Fix this: redraw it cleanly in the same place.";

/** What the teacher selected: where it is, its typed text, its ids. */
export function selected(): { ids: string[]; bounds: PenBox | null; text: string } {
  const ids: string[] = JSON.parse(c.board.selection_json() || "[]");
  try {
    const sel = JSON.parse(c.board.live_apply(JSON.stringify({ op: "get_selection" }), "Teacher"));
    return { ids, bounds: sel.bounds ?? null, text: (sel.items ?? []).map((i: any) => (typeof i.text === "string" ? i.text : "")).filter(Boolean).join("\n") };
  } catch {
    return { ids, bounds: null, text: "" };
  }
}
/** A picture of items on the page shown now. Claude reads pictures best up to
 * about 1568 px on the long side: enough for a fraction's bar and exponents. */
export const picture = async (ids: string[]): Promise<string> =>
  (await renderSnapshot(c, { page: c.board.page_index() + 1, item_ids: ids, width: 1568 }, "Teacher")).png;

/** The selection toolbar's "Visualize this", "Make a graph"…: the pen sees a
 * picture of what is selected and draws beside it (on a new page when there
 * is no room). `fix`: redraw it clean in its place. `onPage`: the teacher's
 * own words, which may be about the selection itself ("fill this table with
 * odd numbers") or ask for something new: the pen gets the whole page, knows
 * exactly where the selection and its lines are, and where there is room. */
export async function drawAboutSelection(prompt: string, opts: { fix?: boolean; onPage?: boolean } = {}): Promise<void> {
  if (!penReady()) throw new Error(PEN_NEEDS);
  const { ids, bounds, text } = selected();
  const job = penJob("Looking", bounds && { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 });
  try {
    // Read now: the selection goes when the teacher picks up their pen.
    const ink = selectedInk();
    const image = await picture(ids).catch(() => undefined); // no picture: the text has to do
    if (job.signal.aborted) return;
    const ctx: PenContext = { image, text, ink: ink.main, sharp: true, job };
    // Fix this: the clean version takes the rough one's place.
    if (opts.fix && bounds && ids.length) {
      const box = { x: bounds.x, y: bounds.y, w: Math.max(120, bounds.w), h: Math.max(80, bounds.h) };
      const strokes = strokesOnGrid(ink.strokes, box);
      c.board.select_json("[]");
      c.board.live_apply(JSON.stringify({ op: "delete_items", item_ids: ids }), AGENT);
      c.sync(true);
      await magicDraw(prompt, box, { ...ctx, strokes, before: 1, label: "tidied your drawing" });
      return;
    }
    if (opts.onPage && bounds) {
      const frame = pages()[pageIndex()]?.frame;
      const W = frame?.w ?? 1920, H = frame?.h ?? 1080;
      const page = { x: 0, y: 0, w: W, h: H };
      const g = (v: number) => Math.round((v * 1000) / W);
      const free = penBoxBeside(bounds);
      const where = [
        `On this canvas the teacher's selection is the area x ${g(bounds.x)} to ${g(bounds.x + bounds.w)}, y ${g(bounds.y)} to ${g(bounds.y + bounds.h)}; its lines are listed below.`,
        free
          ? `Free room for anything new: x ${g(free.x)} to ${g(free.x + free.w)}, y ${g(free.y)} to ${g(free.y + free.h)}.`
          : "There is no free room on this page: work on the selection itself.",
        already(page, bounds),
      ].filter(Boolean).join("\n");
      const s = 1000 / W, sel = new Set(ids);
      const avoid = {
        texts: contents(sel).map((t) => ({ x: t.x * s, y: t.y * s, w: t.w * s, h: t.h * s })),
        ink: ink.strokes.flatMap((st) => st.pts.flatMap((_, i) => (i % 3 ? [] : [[st.pts[i] * s, st.pts[i + 1] * s] as Pt]))),
      };
      c.board.select_json("[]");
      await magicDraw(prompt, page, { ...ctx, where, avoid, strokes: strokesOnGrid(ink.strokes, page), label: "worked on your selection" });
      return;
    }
    // Beside it when that is clear, else wherever the page is.
    const beside = bounds && penBoxBeside(bounds);
    const box = (beside && freeBox(beside, areas(contents(), 24), { w: 600, h: 380 })) ?? penBoxAt();
    c.board.select_json("[]");
    await magicDraw(prompt, box, ctx);
  } finally {
    endPenJob(job);
  }
}

/** The selected ink, and its most used colour and width (the pen keeps them). */
function selectedInk(): { strokes: InkStroke[]; main: { color?: string; width?: number } } {
  let strokes: InkStroke[] = [];
  try { strokes = JSON.parse(c.board.selection_ink_json() || "null")?.strokes ?? []; } catch { /* no ink */ }
  const most = <T,>(xs: T[]) => xs.sort((a, b) => xs.filter((x) => x === b).length - xs.filter((x) => x === a).length)[0];
  const color = most(strokes.map((s) => String(s.color).slice(0, 7)).filter((x) => /^#[0-9a-f]{6}$/i.test(x)));
  const width = most(strokes.map((s) => s.width).filter((w) => w > 0));
  return { strokes, main: { color, width } };
}


/** Convert to maths (the AI menu): Claude reads the handwritten maths from a
 * picture and typeset maths takes its place, one undo step. No offline
 * recogniser: fractions, roots and powers need a model that can see. */
export async function convertToMath(): Promise<void> {
  if (!penReady()) throw new Error(PEN_NEEDS);
  const { ids, bounds: b } = selected();
  if (!ids.length || !b) return;
  // The pen hovers over the maths while the AI reads it.
  const job = penJob("Reading your maths", { x: b.x + b.w / 2, y: b.y + b.h / 2 });
  try {
    let said = "";
    const image = await picture(ids);
    await penText({ task: "math", image }, (t) => (said += t), job.signal);
    if (job.signal.aborted) return;
    const out = said.replace(/```[a-z]*|```/g, "").trim();
    const lines = out.split("\n").map((l) => l.trim().replace(/^\$+|\$+$/g, "")).filter(Boolean).slice(0, 12);
    if (!lines.length) throw new Error("The AI could not read it. Try selecting just the maths.");
    const tall = lines.some((l) => /\\frac|\\sqrt|\^|_/.test(l));
    const size = Math.round(Math.min(96, Math.max(32, b.h / lines.length / (tall ? 1.9 : 1.3))));
    const text = lines.map((l) => (/\\|\^|_|=|[0-9]/.test(l) ? `$\\displaystyle ${l}$` : l)).join("\n");
    c.board.live_apply(JSON.stringify({ op: "replace_items_with_text", item_ids: ids, text, x: b.x, y: b.y, size }), AGENT);
    c.sync(true);
    undoToast(c.board, AGENT, "typed your maths", 1);
  } catch (e) {
    if (!job.signal.aborted) throw new Error(penError(e));
  } finally {
    endPenJob(job);
  }
}

/** live.ts: an agent's `magic_draw` op (the teacher's AI asks the pen). */
export async function onMagicDrawOp(op: any): Promise<any> {
  const prompt = typeof op.prompt === "string" ? op.prompt.trim() : "";
  if (!prompt) throw new Error("give prompt: what to draw, e.g. \"a plant cell with labels\"");
  if (op.about_selection === true) {
    if (c.board.selection_json() === "[]") throw new Error("nothing is selected: ask the teacher to lasso what to draw about, or leave out about_selection");
    await drawAboutSelection(prompt.slice(0, 500), op.fix === true ? { fix: true } : { onPage: true });
    return { page: c.board.page_index() + 1, via: penRouteLabel(), note: "Drawn beside the selection with the magic pen; the teacher can undo it from the toast." };
  }
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const [x, y, w, h] = [num(op.x), num(op.y), num(op.w), num(op.h)];
  const box = x !== undefined && y !== undefined && w && h && w > 0 && h > 0 ? { x, y, w, h } : penBoxAt(x, y);
  const r = await magicDraw(prompt.slice(0, 500), box);
  if (r.error) throw new Error(r.error);
  return { drawn: r.commands, page: r.page, box: box ?? undefined, via: penRouteLabel(), note: "Drawn live with the magic pen; the teacher can undo it from the toast." };
}

/** Test hook (e2e). */
if (typeof window !== "undefined") (window as any).__rupokMagicPen = { draw: magicDraw, stop: stopMagicPen, busy: penBusy };
