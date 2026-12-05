// Types for @rupok/partner-sdk (spec/partner-panel.md, draft 0). Apache-2.0.

export type Mode = "prepare" | "teach" | "view";

export interface Lesson {
  key: string;
  title: string;
  page: number;
  pageCount: number;
  mode: Mode;
  frame: { width: number; height: number };
  pages: Array<{ id: string; title?: string }>;
  /** The lesson's Rupok Cloud id, when it lives in the teacher's Rupok Cloud. */
  cloudId?: string;
  /** Its view-only link, once shared with this partner (lesson.share). */
  shareUrl?: string;
  /** The embeddable viewer for that link (https://rupok.app/embed/?share=…). */
  embedUrl?: string;
}

export interface UpNextItem {
  id: string;
  title: string;
  subtitle?: string;
  /** Start time, ms since the epoch. */
  at: number;
  cloudId?: string;
}

export interface SharedLesson { cloudId: string; url: string; embedUrl: string }

export interface Theme {
  scheme: "light" | "dark";
  accent: string;
  fonts: { ui: string; bangla: string };
  tokens: Record<string, string>;
}

export interface Grants { read: boolean; write: boolean }

export interface HelloResult {
  protocol: 1;
  host: { app: "rupok"; version: string; platform: "desktop" | "web" };
  partner: { id: string; name: string };
  grants: Grants;
  theme: Theme;
  lesson: Lesson | null;
  /** Loaded hidden at start-up (background panel) or shown. Absent: visible. */
  panel?: { visible: boolean; background: boolean };
}

/** Flat [x, y, p, ...]; x, y in 0..1 of the slide frame, p pressure 0..1. */
export type InkPoints = number[];

export interface BoardObject<D = unknown> { itemId: string; page: number; title: string; data: D | null }

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctOptions: number[];
  explanation?: string;
  image?: string;
  timeLimitSec?: number;
  points?: number;
}

export interface QuizCardData {
  kind: "rupok.quiz/1";
  title?: string;
  readySec?: number;
  resultsSec?: number;
  questions: QuizQuestion[];
}

export type QuizCardAction = "hello" | "start" | "next" | "pause" | "resume" | "end" | "reset";

export interface QuizCardState {
  kind: "rupok.quiz/1";
  partner: string;
  status: "offline" | "syncing" | "ready" | "lobby" | "running" | "paused" | "finished" | "locked" | "error";
  message?: string;
  phase?: "ready" | "question" | "results" | null;
  index?: number;
  total?: number;
  endsAt?: number;
  players?: number;
  answered?: number;
  question?: { text: string; options: string[] };
  feed?: Array<{ name: string; ms: number }>;
  reveal?: { correct: number[]; counts: number[]; explanation?: string };
  leaderboard?: Array<{ rank: number; name: string; score: number }>;
}

export interface RenderedPage { page: number; width: number; height: number; revision: number; mime: string; data: Blob }

export type BoardEvent =
  | { type: "lesson.changed"; lesson: Lesson | null }
  | { type: "page.changed"; page: number; pageCount: number }
  | { type: "mode.changed"; mode: Mode }
  | { type: "page.dirty"; page: number; revision: number }
  | { type: "object.ready"; itemId: string; page: number }
  | { type: "object.message"; itemId: string; page: number; data: any }
  | { type: "grants.changed"; grants: Grants }
  | { type: "pen.changed"; author: string | null }
  | { type: "theme.changed"; theme: Theme }
  | { type: "panel.visibility"; visible: boolean }
  | { type: "upNext.selected"; id: string };

export type ErrorCode =
  | "bad_request" | "unknown_type" | "not_granted" | "student_view" | "not_found"
  | "too_large" | "rate_limited" | "pen_not_granted" | "internal" | "timeout" | "not_in_rupok"
  | "declined" | "cloud_signin_required";

export class PartnerError extends Error { code: ErrorCode | string }

export class PartnerHost {
  readonly transport: "desktop" | "iframe" | "popup";
  info: HelloResult;
  request<T = unknown>(type: string, fields?: object, opts?: { timeoutMs?: number }): Promise<T>;
  send(type: string, fields?: object): void;
  on<K extends BoardEvent["type"]>(type: K, fn: (e: Extract<BoardEvent, { type: K }>) => void): () => void;
  on(type: "*", fn: (e: BoardEvent) => void): () => void;
  lesson(): Promise<Lesson | null>;
  objects(opts?: { page?: number; kind?: string }): Promise<BoardObject[]>;
  quizCards(): Promise<BoardObject<QuizCardData>[]>;
  renderPage(page: number, opts?: { width?: number; format?: "webp" | "jpeg" | "png" }): Promise<RenderedPage>;
  postToObject(itemId: string, data: object): Promise<{ delivered: boolean }>;
  addNote(author: string, text: string, opts?: { page?: number; color?: string }): Promise<{ itemId: string }>;
  grantPen(author: string, color?: string): Promise<{}>;
  revokePen(): Promise<{}>;
  previewInk(stroke: { strokeId: string; points: InkPoints; color: string; size: number; done?: boolean; page?: number }): void;
  commitInk(strokes: Array<{ points: InkPoints; color: string; size: number }>, opts?: { page?: number }): Promise<{ itemIds: string[] }>;
  /** Remove strokes your students added with commitInk (ids from its result); other ids are ignored. */
  eraseInk(itemIds: string[]): Promise<{ erased: string[] }>;
  badge(count?: number, tone?: "accent" | "alert"): Promise<{}>;
  notify(text: string, tone?: "info" | "alert"): Promise<{}>;
  status(text: string | null, icon?: "speaking" | "quiz" | "live"): Promise<{}>;
  shareLesson(): Promise<SharedLesson>;
  openLesson(cloudId: string): Promise<{ cloudId: string; opened: boolean }>;
  upNext(items: UpNextItem[] | null): Promise<{}>;
  pickAnimation(names: string[], chosen: string): Promise<{}>;
}

export function isInsideRupok(): boolean;
export function applyTheme(theme: Theme, el?: HTMLElement | null): void;
export function connect(opts?: { sdk?: string; hostOrigins?: string[]; timeoutMs?: number; theme?: boolean }): Promise<PartnerHost>;
