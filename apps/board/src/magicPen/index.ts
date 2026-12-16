// The magic pen: the teacher says "draw a plant cell" and a pen draws it on
// the board, outline first, then each part, then the labels, starting about
// a second later. Built for latency: one fast model call (Claude Haiku, no
// thinking, no tools, no history) that streams one drawing command per line
// (parse.ts); each line is drawn the moment it is complete, while the model
// is still writing the next. The engine's draw-on reveal animates every
// stroke and a pen cursor (MagicPenCursor.tsx) rides its tip.
//
// Lines arrive faster than the pen draws, so they wait in a queue and each
// is put on the board only when the pen has finished the one before: parts
// and their labels appear in the order they were written. Each line is its
// own undo step; the toast's Undo takes back the whole drawing.

import Anthropic from "@anthropic-ai/sdk";
import { controller as c } from "../controller";
import { claudeKey } from "../handwriting";
import { camera, color, hex, pageIndex, pages, showToast, sizes } from "../state";
import { inkForBoard } from "../dock";
import { setAiToast } from "../aiAction/state";
import { renderSnapshot } from "../snapshot";
import { readableCapPx } from "../boardSize";
import { solvePrefs } from "../solve/state";
import * as inkSound from "../inkSound";
import { brushOf } from "../brushes";
import { type Cmd, HANDS, type Hand, type InkStroke, LineParser, type Pt, arcPoints, placeText, polyline, smooth, strokesOnGrid } from "./parse";
import { penBusy, setPenBusy, setPenHome, setPenTip } from "./state";

/** Drawing from words (voice, agents): the fastest model, so the pen starts at once. */
const FAST = "claude-haiku-5-5";
/** Working from a selection (Fix this, Visualize…): reading a rough sketch or
 * handwritten maths well matters more than half a second. */
const SHARP = "claude-sonnet-5-5";
const AGENT = "Magic pen";

const SYSTEM = `You are the magic pen on a classroom whiteboard. The teacher asks for a drawing and you draw it with pen commands. The board draws each line live in front of the class the moment you finish it, so the class watches the drawing grow.

Output ONLY command lines, one per line. No prose, no numbering, no markdown, no code fences. Your first line is already drawing.

The canvas is 1000 units wide; its height is given with the request. Origin top-left, y grows down. Keep everything inside, 30 units from the edges.

Commands:
ellipse cx cy rx ry
circle cx cy r
rect x y w h            (add "round" for rounded corners)
line x1 y1 x2 y2
arrow x1 y1 x2 y2
curve x,y x,y x,y …     a smooth line through 3-24 points; add "closed" to join the end to the start
poly x,y x,y x,y …      straight edges with sharp corners; add "closed" to join the end to the start
arc cx cy r from to     part of a circle, angles in degrees (0 right, 90 down, -90 up): "arc 500 300 120 -90 90" is the right half
dots x,y x,y …          small dots, at most 12 per line
label x y "text" -> tx ty   a short label at x,y with a pointer line to the part at tx,ty (add fit=N)
text x y "words"        a line of writing, left edge at x (or its middle with center, its right end with right), middle of the line at y; add fit=N. At most 45 characters; the next line about 1.5 × size lower
# words                 a comment naming the next layer (not drawn)

Options at the end of a line: #rrggbb colour, fill=#rrggbbaa (light fills: alpha 30 to 60), w=N line width (2 to 8), brush=pen|ballpoint|fountain|marker|pencil|chalk|brush|neon (the pen style of a line or shape), size=N text or dot size (default 30 for text, 10 for dots), dash; for text and labels also fit=N, center or right, and hand=print|joined|cursive. Leave colour, width and brush out to use the teacher's own pen.

Draw like a good teacher at the board:
- Order: the biggest outline first, then the parts inside from large to small, then small details, labels last. Before each layer write a # comment naming it.
- Clean lines: anything straight is line, arrow, rect or poly, never curve. Round parts of standard symbols are arc or ellipse (an AND gate is a poly for its flat back plus an arc for its front). Use curve only for organic shapes.
- Real shapes and proportions: put each part where it really is. Organic shapes (cells, membranes, organs, leaves, coastlines) are "curve … closed" with 8 to 16 points, not perfect circles. Machines, circuits and charts use rect, line and arrow.
- Simple, clear textbook-diagram style: 15 to 45 commands in all, no shading, no decoration.
- Writing never overlaps anything. A character is about 0.5 × size wide (size 30: 15 units a character, so "Place values:" is about 195 units). Give every text and label fit=N, the free width it may use before the next thing; it is shrunk to fit. To put a word or number in the middle of a box, use center with x at the box's middle.
- Pointer lines are short and run straight to the nearest edge of their part, never across other parts or writing. If a label has no clear room next to its part, leave it out.
- When there are labels, keep the drawing in the middle (x 220 to 780) and put every label in a side margin, at least 50 units apart vertically, each pointing at its part. The label's x y is where its pointer line starts, right beside the text: x 200 for a label in the left margin (its text is written to the left of that point), x 800 for one in the right margin (text to the right). Labels are 1 to 3 words in the language the teacher used.
- Drawings: work like an illustrator, not with one pencil. Pick the brush and colour that suit each part, e.g. a cell: the membrane in brush=brush, organelles in brush=marker with light fills, fine detail (ribosomes, ER folds) in brush=pencil, something that glows or matters most in brush=neon. Use 3 to 6 colours that belong together and read on the board, light fills (alpha 30 to 60) to give parts body. Plain diagrams (circuits, flowcharts, graphs, tables) stay clean: one or two colours, brush=pen.
- Writing: text and labels stay in the teacher's own pen and handwriting: leave colour and hand out. Only a title or heading may have its own look: hand=cursive (elegant) or hand=joined, and a colour.
- If the request is not something to draw, draw the closest useful diagram.
- "Fix this": the canvas is exactly the area of the picture, and the rough original has been removed. You also get the original strokes as points on the same grid. Redraw every part of it (all of its lines, wires and labels, not only the biggest shape) cleanly in the same place and size: straight lines, true shapes, the symbol that was meant (a rough AND gate becomes a clean AND gate with its input and output wires), neat writing in the same words. Add nothing new.
- "On the page": the canvas is the whole page and you are told where the teacher's selection is, with its lines. If the request is about the selection itself (fill it in, label it, mark, complete or correct it), write on it at its own coordinates: inside its cells (centred, with fit= the cell width) or next to its parts. Never redraw what is there. If the request asks for something new, draw it only in the free room given, never over the selection.
- When the teacher selected something on the board, you get a picture of it: read it carefully (handwriting, maths, a word, a diagram) and do what was asked about it. Never copy the selection out again. A graph has axes with ticks and labels and accurately computed points; a request to explain or note something is a few short text lines, with a small sketch when it helps.`;

export interface PenBox { x: number; y: number; w: number; h: number }

interface Run {
  ac: AbortController;
  queue: Cmd[];
  box: PenBox;
  /** 1-based page the drawing goes on (it stays there if the teacher flips). */
  page: number;
  ops: number;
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
export const penReady = () => claudeKey().startsWith("sk-ant-");

/** Where to draw: from the tapped point to the page's edges, or the whole
 * page when that leaves too little room. */
export function penBoxAt(x?: number, y?: number): PenBox {
  const frame = pages()[pageIndex()]?.frame;
  const W = frame?.w ?? 1920, H = frame?.h ?? 1080, m = 40;
  if (x !== undefined && y !== undefined) {
    const b = { x, y, w: W - x - m, h: H - y - m };
    if (b.w >= 700 && b.h >= 450) return b;
  }
  return { x: m * 2, y: m * 2, w: W - m * 4, h: H - m * 4 };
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

/** Draw `prompt` in `box`. Resolves when the drawing is finished (or failed);
 * a new drawing stops the one before. */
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
}

export async function magicDraw(prompt: string, box: PenBox = penBoxAt(), ctx: PenContext = {}): Promise<{ commands: number; page: number; error?: string }> {
  stopMagicPen();
  if (!penReady()) throw new Error("The magic pen needs a Claude API key: add it in Settings › AI.");
  const before = ctx.before ?? 0;
  const r: Run = {
    ac: new AbortController(), queue: [], box, page: c.board.page_index() + 1, ops: before, before, ink: { ...teacherPen(), ...definedOnly(ctx.ink ?? {}) }, brush: brushOf("pen"), said: "",
    label: ctx.label ?? "drew on the board", streaming: true, vv: before ? c.board.live_version() : undefined,
  };
  run = r;
  setPenBusy(true);
  setPenHome({ x: box.x + box.w / 2, y: box.y + box.h / 3, page: r.page });
  pump();
  const parser = new LineParser();
  const bg = pages()[pageIndex()]?.bg_color ?? 0xffffffff;
  const H = Math.round((1000 * box.h) / box.w);
  try {
    const client = new Anthropic({ apiKey: claudeKey(), dangerouslyAllowBrowser: true, maxRetries: 1 });
    const stream = client.messages.stream(
      {
        model: ctx.sharp ? SHARP : FAST,
        max_tokens: 4000,
        // Latency first: no thinking, the drawing streams at once (Sonnet
        // turns thinking off with between_tools).
        thinking: ctx.sharp ? { type: "between_tools" } : { type: "disabled" },
        output_config: { effort: "low" },
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
        messages: [{
          role: "user",
          content: [
            ...(ctx.image ? [{ type: "image" as const, source: { type: "base64" as const, media_type: "image/png" as const, data: ctx.image } }] : []),
            {
              type: "text" as const,
              text: [
                ctx.image ? "The picture is what the teacher selected on the board." : "",
                ctx.text ? `Typed text in the selection: ${ctx.text.slice(0, 1500)}` : "",
                ctx.where ?? "",
                ctx.strokes ? `The original strokes, on the canvas grid:\n${ctx.strokes}` : "",
                `Canvas: 1000 × ${H}. Board: ${(bg >>> 8) < 0x808080 ? "dark" : "light"}.`,
                `Draw: ${prompt}`,
              ].filter(Boolean).join("\n"),
            },
          ],
        }],
      },
      { signal: r.ac.signal },
    );
    stream.on("text", (d) => { r.said += d; if (run === r) r.queue.push(...parser.feed(d)); });
    await stream.finalMessage();
    r.queue.push(...parser.end());
    console.info(`[magic pen] ${ctx.sharp ? SHARP : FAST} wrote:\n${r.said}`);
  } catch (e: any) {
    if (!r.ac.signal.aborted) {
      r.error = e instanceof Anthropic.AuthenticationError ? "Claude did not accept the API key (Settings › AI)." : String(e?.message ?? e);
      showToast(`Magic pen: ${r.error}`);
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

/** Stop drawing: what is already on the board stays (and can be undone). */
export function stopMagicPen() {
  const r = run;
  if (!r) return;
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
  setPenTip(null);
  setPenHome(null);
  setPenBusy(false);
  if (r.ops === r.before) {
    // Nothing drawn: put back what was removed for it (Fix this).
    for (let i = 0; i < r.before; i++) c.board.undo();
    if (r.before) c.sync(true);
    if (!r.error && !r.ac.signal.aborted) showToast("The magic pen could not draw that. Try saying it another way.");
    return;
  }
  const n = r.ops, vv = r.vv, board = c.board;
  setAiToast({
    id: Date.now(), agent: AGENT, label: r.label,
    undo: () => {
      // Only while the drawing is still the newest change.
      const now = board.live_version();
      if (vv && now.length === vv.length && now.every((b, i) => b === vv[i])) for (let i = 0; i < n; i++) board.undo();
      setAiToast(null);
    },
  });
}

/** The pen's usual text size floor (slide px), raised on a classroom panel
 * to what the back row reads (boardSize.ts); a laptop or an online class
 * keeps the page-relative size. */
function minTextPx(): number {
  const cap = readableCapPx();
  return cap ? Math.max(28, cap / camera()[2] / 0.7) : 28;
}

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
 * handwriting for English, typed text for Bangla (no handwriting glyphs yet). */
function writeOp(r: Run, text: string, x: number, y: number, size: number, color?: string, hand?: Hand): Record<string, unknown> {
  return /^[\x20-\x7e]+$/.test(text)
    ? { op: "write_handwriting", page: r.page, lines: [text], anchor: { x, y: y - size * 0.5 }, size: size * 0.7, color: color ?? r.ink.color, style: hand ? HANDS[hand] : solvePrefs.read().style, step_mode: "all" }
    : { op: "add_text", page: r.page, text, x, y: y - size * 0.6, size, color: color ?? r.ink.color };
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
      const [x, y] = P(cmd.at);
      const to = cmd.to && P(cmd.to);
      const textRight = !to || to[0] < x;
      if (to) {
        ops.push({ op: "draw_stroke", page: r.page, color: o.color ?? r.ink.color, width: Math.max(2, width * 0.6), points: smooth([[x, y], to], false) });
        drawOn = true;
      }
      // The text sits on the side away from the part it points at, inside its room (fit=).
      // Readable from the back (28 px) unless it must shrink to fit its room.
      const sz = Math.max(o.size ?? 30, minTextPx() / s), gap = sz * 0.3;
      const t = placeText(cmd.text, textRight ? cmd.at[0] + gap : cmd.at[0] - gap, sz, { fit: o.fit, align: textRight ? undefined : "right" }, MIN_TEXT / s);
      ops.push(writeOp(r, cmd.text, box.x + t.x * s, y, t.size * s, o.color, o.hand));
      break;
    }
    case "text": {
      const [, y] = P(cmd.at);
      const t = placeText(cmd.text, cmd.at[0], Math.max(o.size ?? 30, minTextPx() / s), { fit: o.fit, align: o.align }, MIN_TEXT / s);
      ops.push(writeOp(r, cmd.text, box.x + t.x * s, y, t.size * s, o.color, o.hand));
      break;
    }
  }
  // A sparkle as the pen starts its drawing.
  if (ops.length && r.ops === r.before) inkSound.sparkle();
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

/** The selection toolbar's "Visualize this", "Make a graph"…: the pen sees
 * a picture of what is selected and draws beside it (on a new page when
 * there is no room). */
/** Fix this (the selection toolbar's AI menu). */
export const FIX_PROMPT = "Fix this: redraw it cleanly in the same place.";

/** `fix`: redraw it clean in its place. `onPage`: the teacher's own words,
 * which may be about the selection itself ("fill this table with odd
 * numbers") or ask for something new: the pen gets the whole page, knows
 * exactly where the selection and its lines are, and where there is room. */
export async function drawAboutSelection(prompt: string, opts: { fix?: boolean; onPage?: boolean } = {}): Promise<void> {
  if (!penReady()) throw new Error("The magic pen needs a Claude API key: add it in Settings › AI.");
  const ids: string[] = JSON.parse(c.board.selection_json() || "[]");
  const page = c.board.page_index() + 1;
  let bounds: PenBox | null = null;
  let text = "";
  try {
    const sel = JSON.parse(c.board.live_apply(JSON.stringify({ op: "get_selection" }), "Teacher"));
    bounds = sel.bounds ?? null;
    text = (sel.items ?? []).map((i: any) => (typeof i.text === "string" ? i.text : "")).filter(Boolean).join("\n");
  } catch { /* read failed: draw on the page */ }
  let image: string | undefined;
  try {
    // Claude reads pictures best up to about 1568 px on the long side: enough for a fraction's bar and exponents.
    image = (await renderSnapshot(c, { page, item_ids: ids, width: 1568 }, "Teacher")).png;
  } catch { /* no picture: the text has to do */ }
  const ink = selectedInk();
  // Fix this: the clean version takes the rough one's place.
  if (opts.fix && bounds && ids.length) {
    const box = { x: bounds.x, y: bounds.y, w: Math.max(120, bounds.w), h: Math.max(80, bounds.h) };
    const strokes = strokesOnGrid(ink.strokes, box);
    c.board.select_json("[]");
    c.board.live_apply(JSON.stringify({ op: "delete_items", item_ids: ids }), AGENT);
    c.sync(true);
    await magicDraw(prompt, box, { image, text, strokes, ink: ink.main, sharp: true, before: 1, label: "tidied your drawing" });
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
    ].join("\n");
    c.board.select_json("[]");
    await magicDraw(prompt, page, { image, text, where, strokes: strokesOnGrid(ink.strokes, page), ink: ink.main, sharp: true, label: "worked on your selection" });
    return;
  }
  let box = bounds ? penBoxBeside(bounds) : penBoxAt();
  if (!box) {
    c.board.live_apply(JSON.stringify({ op: "add_page_after_current", show: true }), AGENT);
    c.sync(true);
    box = penBoxAt();
  }
  c.board.select_json("[]");
  await magicDraw(prompt, box, { image, text, ink: ink.main, sharp: true });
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
  if (!penReady()) throw new Error("Convert to maths needs a Claude API key: add it in Settings › AI.");
  const ids: string[] = JSON.parse(c.board.selection_json() || "[]");
  if (!ids.length) return;
  const page = c.board.page_index() + 1;
  const sel = JSON.parse(c.board.live_apply(JSON.stringify({ op: "get_selection" }), "Teacher"));
  const b: PenBox | null = sel.bounds ?? null;
  if (!b) return;
  const image = (await renderSnapshot(c, { page, item_ids: ids, width: 1568 }, "Teacher")).png;
  // The pen hovers over the maths while Claude reads it.
  setPenBusy(true);
  setPenHome({ x: b.x + b.w / 2, y: b.y + b.h / 2, page });
  try {
    const client = new Anthropic({ apiKey: claudeKey(), dangerouslyAllowBrowser: true, maxRetries: 1 });
    const msg = await client.messages.create({
      model: SHARP,
      max_tokens: 1500,
      thinking: { type: "between_tools" },
      output_config: { effort: "low" },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/png", data: image } },
          {
            type: "text",
            text: "This is handwritten maths from a classroom board. Write it as LaTeX, exactly as written (do not solve or change it). " +
              "One line of output per written line, no $ signs, no code fences, no words. If it is not maths, write it as plain text on one line.",
          },
        ],
      }],
    });
    const out = msg.content.flatMap((x) => (x.type === "text" ? [x.text] : [])).join("").replace(/```[a-z]*|```/g, "").trim();
    const lines = out.split("\n").map((l) => l.trim().replace(/^\$+|\$+$/g, "")).filter(Boolean).slice(0, 12);
    if (!lines.length) throw new Error("Claude could not read it. Try selecting just the maths.");
    const tall = lines.some((l) => /\\frac|\\sqrt|\^|_/.test(l));
    const size = Math.round(Math.min(96, Math.max(32, b.h / lines.length / (tall ? 1.9 : 1.3))));
    const text = lines.map((l) => (/\\|\^|_|=|[0-9]/.test(l) ? `$\\displaystyle ${l}$` : l)).join("\n");
    c.board.live_apply(JSON.stringify({ op: "replace_items_with_text", item_ids: ids, text, x: b.x, y: b.y, size }), AGENT);
    c.sync(true);
    const vv = c.board.live_version(), board = c.board;
    setAiToast({
      id: Date.now(), agent: AGENT, label: "typed your maths",
      undo: () => {
        const now = board.live_version();
        if (now.length === vv.length && now.every((x, i) => x === vv[i])) board.undo();
        setAiToast(null);
      },
    });
  } finally {
    setPenBusy(false);
    setPenHome(null);
  }
}

/** live.ts: an agent's `magic_draw` op (the teacher's AI asks the pen). */
export async function onMagicDrawOp(op: any): Promise<any> {
  const prompt = typeof op.prompt === "string" ? op.prompt.trim() : "";
  if (!prompt) throw new Error("give prompt: what to draw, e.g. \"a plant cell with labels\"");
  if (op.about_selection === true) {
    if (c.board.selection_json() === "[]") throw new Error("nothing is selected: ask the teacher to lasso what to draw about, or leave out about_selection");
    await drawAboutSelection(prompt.slice(0, 500), op.fix === true ? { fix: true } : { onPage: true });
    return { page: c.board.page_index() + 1, note: "Drawn beside the selection with the magic pen; the teacher can undo it from the toast." };
  }
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const [x, y, w, h] = [num(op.x), num(op.y), num(op.w), num(op.h)];
  const box = x !== undefined && y !== undefined && w && h && w > 0 && h > 0 ? { x, y, w, h } : penBoxAt(x, y);
  const r = await magicDraw(prompt.slice(0, 500), box);
  if (r.error) throw new Error(r.error);
  return { drawn: r.commands, page: r.page, box, note: "Drawn live with the magic pen; the teacher can undo it from the toast." };
}

/** Test hook (e2e). */
if (typeof window !== "undefined") (window as any).__rupokMagicPen = { draw: magicDraw, stop: stopMagicPen, busy: penBusy };
