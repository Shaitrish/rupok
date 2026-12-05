// A student's ink and notes from the partner panel (spec/partner-panel.md):
// the pen grant, live previews (an SVG layer, never the engine's wet ink, so
// the teacher's pen path is untouched) and commits through the live ops
// (`draw_stroke`, `add_text`), each one attributed undo step,
// "<Partner>: <author>".

import { createSignal } from "solid-js";
import type { Controller } from "../controller";
import { pages, pageIndex } from "../state";
import { penBusy } from "../wetInk";
import { BridgeError, type InkStroke, PREVIEW_TTL_MS, inkToSlide, inkWidth } from "./protocol";

export interface PenHolder { partner: string; author: string; color?: string }

/** Who has the pen (one student at a time), or null. */
export const [penHolder, setPenHolder] = createSignal<PenHolder | null>(null);

export interface Preview { id: string; page: number; points: number[]; color: string; size: number; until: number }

/** Live previews by stroke id. */
export const [previews, setPreviews] = createSignal<Record<string, Preview>>({});

let sweep: number | undefined;

/** Show (or update) a preview stroke; `done` removes it. */
export function preview(p: { strokeId: string; points: number[]; color: string; size: number; done: boolean; page?: number }) {
  const next = { ...previews() };
  if (p.done) delete next[p.strokeId];
  else next[p.strokeId] = { id: p.strokeId, page: p.page ?? pageIndex(), points: p.points, color: p.color, size: p.size, until: Date.now() + PREVIEW_TTL_MS };
  setPreviews(next);
  if (!sweep && Object.keys(next).length) sweep = window.setInterval(expire, 500);
}

function expire() {
  const now = Date.now();
  const cur = previews();
  const left = Object.fromEntries(Object.entries(cur).filter(([, p]) => p.until > now));
  if (Object.keys(left).length !== Object.keys(cur).length) setPreviews(left);
  if (!Object.keys(left).length) {
    clearInterval(sweep);
    sweep = undefined;
  }
}

export function clearPreviews() {
  setPreviews({});
  clearInterval(sweep);
  sweep = undefined;
}

/** The slide size of page `index` (0-based) in slide pixels. */
export function frameOf(index: number): { w: number; h: number } {
  const f = pages()[index]?.frame;
  return f && f.w > 0 && f.h > 0 ? f : { w: 1920, h: 1080 };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Board writes wait for the teacher's pen: never in the middle of a stroke
 * or the first frames of the next (wetInk.ts `penBusy`). At most ~10 s. */
export async function whenPenIdle(idleMs = 150) {
  for (let i = 0; i < 100 && penBusy(idleMs); i++) await sleep(idleMs);
}

function apply(c: Controller, op: Record<string, unknown>, author: string): any {
  try {
    return JSON.parse(c.board.live_apply(JSON.stringify(op), author));
  } catch (e) {
    let msg = String((e as any)?.message ?? e);
    try { msg = JSON.parse(String(e)).error ?? msg; } catch { /* plain text */ }
    throw new BridgeError("internal", msg);
  }
}

/** Commit a student's strokes on `page` (0-based): one undo step. */
export async function commitInk(c: Controller, partnerName: string, author: string, strokes: InkStroke[], page: number): Promise<string[]> {
  await whenPenIdle();
  const frame = frameOf(page);
  const r = apply(c, {
    op: "draw_stroke",
    page: page + 1,
    strokes: strokes.map((s) => ({ points: inkToSlide(s.points, frame), color: s.color, width: inkWidth(s.size, frame.w) })),
  }, `${partnerName}: ${author}`);
  c.sync(true);
  return Array.isArray(r?.item_ids) ? r.item_ids : [];
}

/** Remove strokes a student added (ids and their 0-based pages, already
 * checked by the bridge): one undo step per page. Ids no longer on the board
 * (the teacher erased or undid them) are skipped. Returns the ids removed. */
export async function eraseInk(c: Controller, partnerName: string, author: string, items: { id: string; page: number }[]): Promise<string[]> {
  if (!items.length) return [];
  await whenPenIdle();
  const who = `${partnerName}: ${author}`;
  const byPage = new Map<number, string[]>();
  for (const it of items) byPage.set(it.page, [...(byPage.get(it.page) ?? []), it.id]);
  const erased: string[] = [];
  const del = (page: number, ids: string[]) => apply(c, { op: "delete_items", page: page + 1, item_ids: ids }, who);
  for (const [page, ids] of byPage) {
    try {
      del(page, ids);
      erased.push(...ids);
    } catch {
      // Some are gone already: remove the rest one by one.
      for (const id of ids) {
        try { del(page, [id]); erased.push(id); } catch { /* not on the board any more */ }
      }
    }
  }
  c.sync(true);
  return erased;
}

/** Notes stack down the right side of the slide, newest below. */
const noteSlot = new Map<string, number>();
const NOTE_W = 520;
const NOTE_SIZE = 28;

/** Add a note (a student's question) on `page`: one undo step. */
export async function addNote(c: Controller, partnerName: string, author: string, text: string, page: number, color?: string): Promise<string> {
  await whenPenIdle();
  const frame = frameOf(page);
  const pageId = pages()[page]?.id ?? String(page);
  const n = noteSlot.get(pageId) ?? 0;
  noteSlot.set(pageId, (n + 1) % 6);
  const w = Math.min(NOTE_W, frame.w * 0.4);
  let op: Record<string, unknown> = {
    op: "add_text",
    page: page + 1,
    text: `${author}: ${text}`,
    x: frame.w - w - 48,
    y: 48 + n * (frame.h - 96) / 6,
    w,
    size: NOTE_SIZE,
    ...(color ? { color } : {}),
  };
  // Break the lines as the board will show them (as live.ts does for agents).
  try {
    const { boardMeasure, loadBoardFont, wrapText, WRAP_SLACK } = await import("../voice/wrap");
    await loadBoardFont(NOTE_SIZE, op.text as string);
    op = { ...op, text: wrapText(op.text as string, w - WRAP_SLACK, boardMeasure(NOTE_SIZE)) };
  } catch { /* unwrapped is still readable */ }
  await whenPenIdle();
  const r = apply(c, op, `${partnerName}: ${author}`);
  c.sync(true);
  return String(r?.item_id ?? r?.item_ids?.[0] ?? "");
}
