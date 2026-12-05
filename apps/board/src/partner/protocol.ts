// The board bridge's rules (spec/partner-panel.md, draft 0), as pure
// functions: the envelope, request validation, size caps, rate limits, grant
// checks, the Student-view refusal, ink mapping, the data island reader and
// the render queue. No DOM, no Solid, no clock of its own (times are
// parameters), so test/partner.test.ts runs all of it under Node.

export const ENVELOPE = 1;

export type ErrorCode =
  | "bad_request" | "unknown_type" | "not_granted" | "student_view" | "not_found"
  | "too_large" | "rate_limited" | "pen_not_granted" | "internal"
  // Additive (lesson.share, lesson.open): the teacher said no; Rupok Cloud sign-in needed.
  | "declined" | "cloud_signin_required";

export interface Grants { read: boolean; write: boolean }

/** Which grant a request needs. `pen`: write + a pen granted to a student. */
export type Need = "none" | "read" | "write" | "pen";

export const REQUESTS: Readonly<Record<string, Need>> = {
  "hello": "none",
  "lesson.get": "read",
  "lesson.objects": "read",
  "page.render": "read",
  "object.post": "read",
  "board.addNote": "write",
  "pen.grant": "write",
  "pen.revoke": "write",
  "ink.preview": "pen",
  "ink.commit": "pen",
  "panel.badge": "read",
  // Additive: a student's eraser removes strokes this panel's students drew.
  "ink.erase": "pen",
  "panel.notify": "read",
  "panel.status": "read",
  // Additive within draft 0 (Course37 live classes, phase 2).
  "lesson.share": "write",
  "lesson.open": "write",
  "panel.upNext": "read",
  "board.pickAnimation": "read",
};

// ------------------------------------------------------------- limits

export const KIB = 1024;
/** Largest message from the panel (desktop transport; spec "Limits"). */
export const MAX_MESSAGE = 256 * KIB;
/** Largest message with a Blob (web transport). */
export const MAX_MESSAGE_WEB = 4 * 1024 * KIB;
export const MAX_OBJECT_POST = 64 * KIB;
export const MAX_NOTE = 2000;
export const MAX_NOTIFY = 140;
export const MAX_STATUS = 80;
export const MAX_AUTHOR = 60;
export const MAX_RENDER_WIDTH = 1920;
export const DEFAULT_RENDER_WIDTH = 1280;
export const MAX_INK_POINTS = 4000; // per stroke (x, y, p triples)
export const MAX_INK_STROKES = 50; // per ink.commit
export const MAX_BADGE = 999;
/** Per second (spec "Limits"). */
export const RATE = { objectPost: 10, inkPreview: 30, addNote: 2, upNext: 2, pick: 1 } as const;
/** `panel.upNext`: at most this many classes. */
export const MAX_UPNEXT = 10;
export const MAX_UPNEXT_TEXT = 80;
/** `board.pickAnimation`: at most this many names. */
export const MAX_PICK_NAMES = 200;
/** How long the name spinner spins before it lands (ms). */
export const PICK_SPIN_MS = 2500;
/** A Rupok Cloud node id (128-bit random, base64url). */
export const CLOUD_ID = /^[A-Za-z0-9_-]{8,64}$/;
/** Ink previews vanish after this long without an update. */
export const PREVIEW_TTL_MS = 2000;
/** `page.dirty`: at most once per page in this long. */
export const DIRTY_EVERY_MS = 2000;
/** Largest data island read from an object (spec/smart-object.md). */
export const MAX_ISLAND = 64 * KIB;

// ------------------------------------------------------------ helpers

/** UTF-8 bytes of `value` as JSON; Infinity when it can't be serialised. */
export function jsonSize(value: unknown): number {
  let s: string | undefined;
  try {
    s = JSON.stringify(value);
  } catch {
    return Infinity;
  }
  if (typeof s !== "string") return Infinity;
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const HEX = /^#[0-9a-fA-F]{6}$/;

/** A plain, short name for attribution: no control characters, trimmed. */
export function cleanAuthor(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return s && s.length <= MAX_AUTHOR ? s : null;
}

// ----------------------------------------------------------- envelope

/** Web transport: is this `message` event from the panel — its exact origin
 * AND its frame or pop-out window (`event.source`)? */
export function fromPanel(e: { origin: string; source: unknown }, origin: string, windows: Array<unknown>): boolean {
  if (!origin || e.origin !== origin) return false;
  return e.source != null && windows.some((w) => w != null && w === e.source);
}

export interface Envelope { type: string; id?: string; msg: Record<string, unknown> }

/** A message from the panel, or null to ignore it (spec: unknown or malformed). */
export function readEnvelope(msg: unknown): Envelope | null {
  if (!isObj(msg) || msg.rupokPartner !== ENVELOPE) return null;
  const type = msg.type;
  if (typeof type !== "string" || !type || type.length > 64) return null;
  if (type === "result") return null; // the host never asks the panel
  const id = msg.id;
  if (id !== undefined && (typeof id !== "string" || !id || id.length > 64)) return null;
  return { type, id: id as string | undefined, msg };
}

export const result = (id: string, value: unknown) => ({ rupokPartner: ENVELOPE, type: "result", id, ok: true, result: value });
export const failure = (id: string, code: ErrorCode, message: string) =>
  ({ rupokPartner: ENVELOPE, type: "result", id, ok: false, error: { code, message } });
export const event = (type: string, fields: Record<string, unknown> = {}) => ({ ...fields, rupokPartner: ENVELOPE, type });

// (No TypeScript parameter properties in this file: Node's type stripping,
// which runs test/partner.test.ts, doesn't accept them.)
export class BridgeError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

// ------------------------------------------------------- grant checks

export interface Gate { grants: Grants; studentView: boolean; pen: boolean }

/** Why a request can't run now, or null. Order: unknown type, Student view,
 * grant, pen. `hello` always runs (it reports the grants). */
export function refusal(type: string, g: Gate): BridgeError | null {
  const need = REQUESTS[type];
  if (need === undefined) return new BridgeError("unknown_type", `unknown request ${type}`);
  if (need === "none") return null;
  if (g.studentView) return new BridgeError("student_view", "The board is in Student view");
  if (!g.grants.read) return new BridgeError("not_granted", "The teacher has not turned this partner on");
  if ((need === "write" || need === "pen") && !g.grants.write) {
    return new BridgeError("not_granted", "The teacher has not allowed this partner to add to the board");
  }
  if (need === "pen" && !g.pen) return new BridgeError("pen_not_granted", "No student has the pen");
  return null;
}

/** The grants a partner has: read when on, write when also allowed to add to
 * the board; nothing in Student view. */
export function grantsFor(choice: { enabled: boolean; write: boolean }, studentView: boolean): Grants {
  if (studentView || !choice.enabled) return { read: false, write: false };
  return { read: true, write: choice.write };
}

// ---------------------------------------------------------- validation

export type InkPoints = number[];

export interface InkStroke { points: InkPoints; color: string; size: number }

function inkPoints(v: unknown, what: string): InkPoints {
  if (!Array.isArray(v) || v.length < 3 || v.length % 3 !== 0) throw new BridgeError("bad_request", `${what}: points must be [x, y, p, …]`);
  if (v.length > MAX_INK_POINTS * 3) throw new BridgeError("too_large", `${what}: at most ${MAX_INK_POINTS} points`);
  for (let i = 0; i < v.length; i++) {
    const n = v[i];
    // x, y: 0..1 of the slide (a little outside is allowed: the edge of a stroke); p: 0..1.
    const ok = isNum(n) && (i % 3 === 2 ? n >= 0 && n <= 1 : n >= -0.5 && n <= 1.5);
    if (!ok) throw new BridgeError("bad_request", `${what}: point values out of range`);
  }
  return v as InkPoints;
}

function inkStroke(v: unknown, what: string): InkStroke {
  if (!isObj(v)) throw new BridgeError("bad_request", `${what} must be an object`);
  if (typeof v.color !== "string" || !HEX.test(v.color)) throw new BridgeError("bad_request", `${what}: color must be #RRGGBB`);
  if (!isNum(v.size) || v.size <= 0 || v.size > 200) throw new BridgeError("bad_request", `${what}: size must be between 0 and 200`);
  return { points: inkPoints(v.points, what), color: v.color, size: v.size };
}

const str = (m: Record<string, unknown>, k: string, max: number, required = true): string | undefined => {
  const v = m[k];
  if (v === undefined || v === null) {
    if (required) throw new BridgeError("bad_request", `${k} is required`);
    return undefined;
  }
  if (typeof v !== "string") throw new BridgeError("bad_request", `${k} must be a string`);
  if (v.length > max) throw new BridgeError("too_large", `${k} is longer than ${max} characters`);
  return v;
};

const page = (m: Record<string, unknown>, pageCount: number, required: boolean): number | undefined => {
  const v = m.page;
  if (v === undefined || v === null) {
    if (required) throw new BridgeError("bad_request", "page is required");
    return undefined;
  }
  if (!isInt(v) || v < 0) throw new BridgeError("bad_request", "page must be a 0-based page number");
  if (v >= pageCount) throw new BridgeError("not_found", `page ${v} does not exist (the lesson has ${pageCount})`);
  return v;
};

/** Checked request fields, by type. Throws BridgeError (bad_request,
 * too_large, not_found). `pageCount` bounds page numbers. */
export function validate(type: string, m: Record<string, unknown>, pageCount: number): Record<string, unknown> {
  switch (type) {
    case "hello":
      return { sdk: typeof m.sdk === "string" ? m.sdk.slice(0, 64) : "" };
    case "lesson.get":
    case "pen.revoke":
      return {};
    case "lesson.objects": {
      const kind = str(m, "kind", 64, false);
      return { page: page(m, pageCount, false), kind };
    }
    case "page.render": {
      const p = page(m, pageCount, true);
      const w = m.width ?? DEFAULT_RENDER_WIDTH;
      if (!isNum(w) || w < 64 || w > MAX_RENDER_WIDTH) throw new BridgeError("bad_request", `width must be 64..${MAX_RENDER_WIDTH}`);
      const f = m.format ?? "webp";
      if (f !== "webp" && f !== "jpeg" && f !== "png") throw new BridgeError("bad_request", "format must be webp, jpeg or png");
      return { page: p, width: Math.round(w), format: f };
    }
    case "object.post": {
      const itemId = str(m, "itemId", 128)!;
      if (!isObj(m.data)) throw new BridgeError("bad_request", "data must be an object");
      if (jsonSize(m.data) > MAX_OBJECT_POST) throw new BridgeError("too_large", `data is over ${MAX_OBJECT_POST / KIB} KiB`);
      return { itemId, data: m.data };
    }
    case "board.addNote": {
      const author = cleanAuthor(m.author);
      if (!author) throw new BridgeError("bad_request", `author must be a name of 1..${MAX_AUTHOR} characters`);
      const text = str(m, "text", MAX_NOTE)!.trim();
      if (!text) throw new BridgeError("bad_request", "text is empty");
      const color = str(m, "color", 7, false);
      if (color !== undefined && !HEX.test(color)) throw new BridgeError("bad_request", "color must be #RRGGBB");
      return { author, text, page: page(m, pageCount, false), color };
    }
    case "pen.grant": {
      const author = cleanAuthor(m.author);
      if (!author) throw new BridgeError("bad_request", `author must be a name of 1..${MAX_AUTHOR} characters`);
      const color = str(m, "color", 7, false);
      if (color !== undefined && !HEX.test(color)) throw new BridgeError("bad_request", "color must be #RRGGBB");
      return { author, color };
    }
    case "ink.preview": {
      const strokeId = str(m, "strokeId", 64)!;
      const s = inkStroke(m, "ink.preview");
      // Optional (additive): the slide the ink is on; default the current page.
      return { strokeId, ...s, done: m.done === true, page: page(m, pageCount, false) };
    }
    case "ink.commit": {
      if (!Array.isArray(m.strokes) || !m.strokes.length) throw new BridgeError("bad_request", "strokes must be a non-empty array");
      if (m.strokes.length > MAX_INK_STROKES) throw new BridgeError("too_large", `at most ${MAX_INK_STROKES} strokes per commit`);
      return { strokes: m.strokes.map((s, i) => inkStroke(s, `stroke ${i + 1}`)), page: page(m, pageCount, false) };
    }
    case "ink.erase": {
      if (!Array.isArray(m.itemIds) || !m.itemIds.length) throw new BridgeError("bad_request", "itemIds must be a non-empty array");
      if (m.itemIds.length > MAX_INK_STROKES) throw new BridgeError("too_large", `at most ${MAX_INK_STROKES} items per erase`);
      if (!m.itemIds.every((x) => typeof x === "string" && x.length > 0 && x.length <= 64)) throw new BridgeError("bad_request", "itemIds must be item ids from ink.commit");
      return { itemIds: m.itemIds as string[] };
    }
    case "panel.badge": {
      const c = m.count ?? 0;
      if (!isInt(c) || c < 0) throw new BridgeError("bad_request", "count must be a whole number ≥ 0");
      const tone = m.tone ?? "accent";
      if (tone !== "accent" && tone !== "alert") throw new BridgeError("bad_request", "tone must be accent or alert");
      return { count: Math.min(c, MAX_BADGE), tone };
    }
    case "panel.notify": {
      const text = str(m, "text", MAX_NOTIFY)!.trim();
      if (!text) throw new BridgeError("bad_request", "text is empty");
      const tone = m.tone ?? "info";
      if (tone !== "info" && tone !== "alert") throw new BridgeError("bad_request", "tone must be info or alert");
      return { text, tone };
    }
    case "panel.status": {
      const text = m.text === null ? null : str(m, "text", MAX_STATUS)!.trim() || null;
      const icon = m.icon ?? null;
      if (icon !== null && icon !== "speaking" && icon !== "quiz" && icon !== "live") throw new BridgeError("bad_request", "icon must be speaking, quiz or live");
      return { text, icon };
    }
    case "lesson.share":
      return {};
    case "lesson.open": {
      const cloudId = m.cloudId;
      if (typeof cloudId !== "string" || !CLOUD_ID.test(cloudId)) throw new BridgeError("bad_request", "cloudId must be a Rupok Cloud lesson id");
      return { cloudId };
    }
    case "panel.upNext":
      return { items: upNextItems(m.items) };
    case "board.pickAnimation": {
      if (!Array.isArray(m.names) || !m.names.length) throw new BridgeError("bad_request", "names must be a non-empty array of names");
      if (m.names.length > MAX_PICK_NAMES) throw new BridgeError("too_large", `at most ${MAX_PICK_NAMES} names`);
      const names = m.names.map((n, i) => {
        const c = cleanAuthor(n);
        if (!c) throw new BridgeError("bad_request", `name ${i + 1} must be 1..${MAX_AUTHOR} characters`);
        return c;
      });
      const chosen = cleanAuthor(m.chosen);
      if (!chosen) throw new BridgeError("bad_request", `chosen must be a name of 1..${MAX_AUTHOR} characters`);
      if (!names.includes(chosen)) throw new BridgeError("bad_request", "chosen must be one of names");
      return { names, chosen };
    }
  }
  throw new BridgeError("unknown_type", `unknown request ${type}`);
}

// ---------------------------------------------------------- rate limits

/** Fixed one-second windows per key. Times are given (ms), so it's testable. */
export class RateLimiter {
  private windows = new Map<string, { start: number; count: number }>();

  /** Count one at `now`; false when `key` is over `perSec`. */
  allow(key: string, perSec: number, now: number): boolean {
    let w = this.windows.get(key);
    if (!w || now - w.start >= 1000) {
      w = { start: now, count: 0 };
      this.windows.set(key, w);
    }
    w.count++;
    if (this.windows.size > 512) this.prune(now);
    return w.count <= perSec;
  }

  /** When `key`'s current window ends (ms), so a held "latest" can go then. */
  nextWindow(key: string, now: number): number {
    const w = this.windows.get(key);
    return w ? Math.max(now, w.start + 1000) : now;
  }

  private prune(now: number) {
    for (const [k, w] of this.windows) if (now - w.start >= 1000) this.windows.delete(k);
  }
}

// ------------------------------------------------------------------ ink

/** A partner stroke in slide pixels for `draw_stroke`: `[[x, y, p], …]`. */
export function inkToSlide(points: InkPoints, frame: { w: number; h: number }): number[][] {
  const out: number[][] = [];
  for (let i = 0; i + 2 < points.length; i += 3) {
    out.push([round2(points[i] * frame.w), round2(points[i + 1] * frame.h), Math.min(1, Math.max(0, points[i + 2]))]);
  }
  return out;
}

/** Pen width in slide pixels: `size` is given for a 1920-wide frame. */
export function inkWidth(size: number, frameW: number): number {
  return Math.min(200, Math.max(0.5, (size * frameW) / 1920));
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** An SVG path (`M x y L …`) of a preview stroke on screen: slide points
 * through the camera `[cx, cy, zoom]` (screen = (world − c) × zoom). */
export function previewPath(points: InkPoints, frame: { w: number; h: number }, cam: [number, number, number]): string {
  const [cx, cy, z] = cam;
  let d = "";
  for (let i = 0; i + 2 < points.length; i += 3) {
    const x = (points[i] * frame.w - cx) * z;
    const y = (points[i + 1] * frame.h - cy) * z;
    d += `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  // A single point: a dot (a zero-length segment with round caps).
  if (points.length === 3) d += "l0.01 0";
  return d;
}

// ------------------------------------------------------- data islands

/**
 * The object's data island (spec/smart-object.md, "App channel and data
 * island"): the JSON object in `<script type="application/json"
 * id="rupok-data">`, read as text (the object is never run for it). Null
 * when absent, more than one, not a JSON object, or over 64 KiB.
 */
export function readDataIsland(html: string): Record<string, unknown> | null {
  if (typeof html !== "string" || !html) return null;
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let found: string | null = null;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    if (!/(?:^|\s)id\s*=\s*(["']?)rupok-data\1(?=[\s/>]|$)/i.test(attrs)) continue;
    if (!/(?:^|\s)type\s*=\s*(["']?)application\/json\1(?=[\s/>;]|$)/i.test(attrs)) continue;
    if (found !== null) return null; // more than one
    found = m[2];
  }
  if (found === null) return null;
  if (found.length > MAX_ISLAND * 2) return null;
  let v: unknown;
  try {
    v = JSON.parse(found);
  } catch {
    return null;
  }
  if (!isObj(v) || jsonSize(v) > MAX_ISLAND) return null;
  return v;
}

// --------------------------------------------------------- render queue

export class Superseded extends Error {
  constructor() {
    super("superseded by a newer render of this page");
  }
}

interface Job<T> { page: number; key: string; resolve: (v: T) => void; reject: (e: unknown) => void }

/**
 * Page renders, one at a time (spec: "page.render: one at a time per
 * panel"). The latest request per page wins: an older one still waiting is
 * rejected with `Superseded`. `wait` resolves when the teacher's pen is idle;
 * `penDown()` aborts the running render, which goes back in the queue (unless
 * superseded meanwhile). Results are cached by `key` (page, revision, size,
 * format), so asking again for an unchanged page costs nothing.
 */
export class RenderQueue<T> {
  private pending = new Map<number, Job<T>>();
  private running: { job: Job<T>; ctrl: AbortController } | null = null;
  private cache = new Map<string, T>();
  private pumping = false;
  private run: (page: number, key: string, signal: AbortSignal) => Promise<T>;
  private wait: () => Promise<void>;
  private cacheSize: number;

  constructor(run: (page: number, key: string, signal: AbortSignal) => Promise<T>, wait: () => Promise<void>, cacheSize = 24) {
    this.run = run;
    this.wait = wait;
    this.cacheSize = cacheSize;
  }

  request(page: number, key: string): Promise<T> {
    const hit = this.cache.get(key);
    if (hit !== undefined) return Promise.resolve(hit);
    return new Promise<T>((resolve, reject) => {
      const old = this.pending.get(page);
      if (old) old.reject(new Superseded());
      this.pending.set(page, { page, key, resolve, reject });
      void this.pump();
    });
  }

  /** The pen went down: stop drawing now; the job runs again when idle. */
  penDown() {
    this.running?.ctrl.abort();
  }

  get busy(): boolean {
    return this.running !== null || this.pending.size > 0;
  }

  /** Drop everything (the panel closed). */
  clear() {
    for (const j of this.pending.values()) j.reject(new Superseded());
    this.pending.clear();
    this.running?.ctrl.abort();
    this.cache.clear();
  }

  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.pending.size) {
        await this.wait();
        const next = this.pending.values().next();
        if (next.done) break;
        const job = next.value;
        this.pending.delete(job.page);
        const hit = this.cache.get(job.key);
        if (hit !== undefined) { job.resolve(hit); continue; }
        const ctrl = new AbortController();
        this.running = { job, ctrl };
        try {
          const v = await this.run(job.page, job.key, ctrl.signal);
          if (ctrl.signal.aborted) throw new DOMExceptionLike();
          this.remember(job.key, v);
          job.resolve(v);
        } catch (e) {
          if (ctrl.signal.aborted || e instanceof DOMExceptionLike) {
            // Pen down: try again later, unless a newer request took its place.
            if (!this.pending.has(job.page)) this.pending.set(job.page, job);
            else job.reject(new Superseded());
          } else job.reject(e);
        } finally {
          this.running = null;
        }
      }
    } finally {
      this.pumping = false;
    }
  }

  private remember(key: string, v: T) {
    this.cache.set(key, v);
    while (this.cache.size > this.cacheSize) this.cache.delete(this.cache.keys().next().value as string);
  }
}

/** Thrown by renderers when their signal is aborted. */
export class DOMExceptionLike extends Error {
  constructor() {
    super("aborted");
    this.name = "AbortError";
  }
}

// ---------------------------------------------------- page.dirty debounce

/**
 * `page.dirty` pacing: at most once per page every 2 s, and only while the
 * pen is idle. `mark` records a change; `due` returns the pages to report now.
 */
export class DirtyPacer {
  private dirty = new Map<number, number>(); // page → revision
  private last = new Map<number, number>(); // page → when sent

  mark(page: number, revision: number) {
    this.dirty.set(page, revision);
  }

  due(now: number, penIdle: boolean): Array<{ page: number; revision: number }> {
    if (!penIdle) return [];
    const out: Array<{ page: number; revision: number }> = [];
    for (const [page, revision] of this.dirty) {
      if (now - (this.last.get(page) ?? -Infinity) < DIRTY_EVERY_MS) continue;
      out.push({ page, revision });
      this.last.set(page, now);
      this.dirty.delete(page);
    }
    return out;
  }

  get pending(): boolean {
    return this.dirty.size > 0;
  }
}


// ------------------------------------------------------------- up next

export interface UpNextItem {
  id: string;
  title: string;
  subtitle?: string;
  /** Start time, ms since the epoch. */
  at: number;
  cloudId?: string;
}

/** A short line of plain text: control characters out, spaces collapsed, trimmed. */
function line(v: unknown, what: string, required: boolean): string | undefined {
  if (v === undefined || v === null) {
    if (required) throw new BridgeError("bad_request", `${what} is required`);
    return undefined;
  }
  if (typeof v !== "string") throw new BridgeError("bad_request", `${what} must be a string`);
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (s.length > MAX_UPNEXT_TEXT) throw new BridgeError("too_large", `${what} is longer than ${MAX_UPNEXT_TEXT} characters`);
  if (!s && required) throw new BridgeError("bad_request", `${what} is empty`);
  return s || undefined;
}

/** `panel.upNext` items, checked; null (or an empty list) clears the chip. */
export function upNextItems(v: unknown): UpNextItem[] | null {
  if (v === null || v === undefined) return null;
  if (!Array.isArray(v)) throw new BridgeError("bad_request", "items must be an array or null");
  if (v.length > MAX_UPNEXT) throw new BridgeError("too_large", `at most ${MAX_UPNEXT} items`);
  const seen = new Set<string>();
  const out = v.map((it, i): UpNextItem => {
    const what = `item ${i + 1}`;
    if (!isObj(it)) throw new BridgeError("bad_request", `${what} must be an object`);
    const id = it.id;
    if (typeof id !== "string" || !id || id.length > 64) throw new BridgeError("bad_request", `${what}: id must be 1..64 characters`);
    if (seen.has(id)) throw new BridgeError("bad_request", `${what}: id ${id} is used twice`);
    seen.add(id);
    if (!isNum(it.at) || it.at <= 0) throw new BridgeError("bad_request", `${what}: at must be a time in ms since the epoch`);
    const cloudId = it.cloudId;
    if (cloudId !== undefined && cloudId !== null && (typeof cloudId !== "string" || !CLOUD_ID.test(cloudId))) {
      throw new BridgeError("bad_request", `${what}: cloudId must be a Rupok Cloud lesson id`);
    }
    const item: UpNextItem = { id, title: line(it.title, `${what}: title`, true)!, at: it.at };
    const sub = line(it.subtitle, `${what}: subtitle`, false);
    if (sub) item.subtitle = sub;
    if (typeof cloudId === "string") item.cloudId = cloudId;
    return item;
  });
  return out.length ? out : null;
}

/** When a class starts, in a few words: "Now", "in 12 min", "8:00 PM",
 * "Tomorrow 8:00 PM", or a date. `time` formats a clock time (Intl). */
export function upNextWhen(at: number, now: number, time: (d: Date) => string = defaultTime): string {
  const diff = at - now;
  // Started up to two hours ago, or about to: it is on now.
  if (diff <= 60_000 && diff > -2 * 3600_000) return "Now";
  if (diff > 0 && diff < 3600_000) return `in ${Math.max(1, Math.round(diff / 60_000))} min`;
  const d = new Date(at);
  const today = new Date(now);
  const day = (x: Date) => Math.floor((x.getTime() - x.getTimezoneOffset() * 60_000) / 86_400_000);
  const days = day(d) - day(today);
  if (days === 0) return time(d);
  if (days === 1) return `Tomorrow ${time(d)}`;
  if (days === -1) return `Yesterday ${time(d)}`;
  return `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${time(d)}`;
}

function defaultTime(d: Date): string {
  try {
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  } catch {
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
}

// ---------------------------------------------------------- pick a name

/**
 * The reel the name spinner scrolls through: `length` names that cycle
 * through `names` from a `seed`-chosen start and end on `chosen`, never with
 * `chosen` right before the end (so the landing reads as a landing). With a
 * single name, it repeats. Pure: the spinner (PickSpinner.tsx) animates it.
 */
export function pickReel(names: readonly string[], chosen: string, length = 28, seed = 0): string[] {
  const list = names.length ? names : [chosen];
  const n = Math.max(2, Math.min(80, Math.floor(length)));
  const start = Math.abs(Math.floor(seed)) % list.length;
  const out: string[] = [];
  for (let i = 0; i < n - 1; i++) out.push(list[(start + i) % list.length]);
  if (list.length > 1 && out[out.length - 1] === chosen) {
    // Swap the one before the end for another name.
    out[out.length - 1] = list[(list.indexOf(chosen) + 1) % list.length];
  }
  out.push(chosen);
  return out;
}

// --------------------------------------------------------- share consent

/** The teacher's answer to "Share this lesson?" for a requester: ask, or
 * not (already approved for this lesson, or "Don't ask again"). Pure. */
export function needsShareConsent(opts: { noAsk: boolean; approved: boolean }): boolean {
  return !opts.noAsk && !opts.approved;
}
