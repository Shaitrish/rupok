// The host side of the board bridge (spec/partner-panel.md, draft 0): one
// PartnerBridge per connected panel. It answers the panel's requests,
// enforces grants, Student view, sizes and rates (protocol.ts), and sends
// board events. Everything heavy waits for the teacher's pen: writes for
// `penBusy(150)` to clear, renders for `penBusy(400)` and an idle main
// thread, and a render in progress stops on pen down.

import { createEffect, createRoot, on } from "solid-js";
import type { Controller } from "../controller";
import { isView, mode, pageIndex, pages, revision, savedRevision, showToast, title } from "../state";
import { penBusy } from "../wetInk";
import { renderPageImage, SnapshotAborted } from "../snapshot";
import type { PartnerEntry } from "./registry";
import { choiceOf } from "./prefs";
import {
  BridgeError, DOMExceptionLike, DirtyPacer, type Grants, type InkStroke, RATE, RateLimiter, RenderQueue, Superseded,
  event, failure, grantsFor, readDataIsland, readEnvelope, refusal, result, validate,
} from "./protocol";
import { addNote, clearPreviews, commitInk, eraseInk, frameOf, penHolder, preview, setPenHolder } from "./ink";
import type { Transport } from "./transport";
import { current, pushCloudNow, setCloudHold } from "../library/session";
import { embedUrlOf, openCloudId } from "../cloud/share";
import { openForGuest, shareOpenLesson, sharedWith } from "./cloud";
import { ClassSync } from "./classSync";
import { panelBackground, setPickRequest, setUpNext, upNext, upNextTaps } from "./index";

declare const __RUPOK_BUILD__: string | undefined;
const VERSION = typeof __RUPOK_BUILD__ === "string" && __RUPOK_BUILD__ ? __RUPOK_BUILD__ : "0.2.6";

/** What the panel can show in Rupok's own UI (PartnerPanel.tsx). */
export interface BridgeUi {
  platform: "desktop" | "web";
  setBadge(count: number, tone: "accent" | "alert"): void;
  notify(text: string, tone: "info" | "alert"): void;
  setStatus(text: string | null, icon: "speaking" | "quiz" | "live" | null): void;
  /** The panel said hello (it is connected). */
  connected(): void;
  /** Is the panel on screen now (not hidden, not loaded in the background)? */
  visible(): boolean;
}

type Rendered = { page: number; width: number; height: number; revision: number; mime: string; data: Blob };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const whenIdle = (max: number) =>
  new Promise<void>((r) => {
    const ric = (window as any).requestIdleCallback as ((cb: () => void, o: { timeout: number }) => number) | undefined;
    if (ric) ric(() => r(), { timeout: max });
    else setTimeout(r, 50);
  });

/** Renders start only when the pen has rested 400 ms and the page is idle. */
async function penIdleAndQuiet() {
  for (;;) {
    while (penBusy(400)) await sleep(150);
    await whenIdle(1000);
    if (!penBusy(400)) return;
  }
}

// ---------------------------------------------------------------- theme

const FIXED_TOKENS: Record<string, string> = {
  "--radius-panel": "20px", "--radius-tile": "12px", "--row-height": "64px", "--title-row-height": "60px", "--pad": "20px",
};
const BANGLA = '"Hind Siliguri", "Noto Sans Bengali Variable", "Noto Sans Bengali", sans-serif';

function toHex(color: string): string {
  const m = color.trim().match(/^#([0-9a-f]{6})$/i);
  if (m) return `#${m[1].toLowerCase()}`;
  const r = color.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (r) return "#" + [r[1], r[2], r[3]].map((v) => Number(v).toString(16).padStart(2, "0")).join("");
  return "#20c997";
}

/** The theme a panel should wear (spec "Theme tokens"), resolved from the board's CSS. */
export function partnerTheme() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback = "") => cs.getPropertyValue(name).trim() || fallback;
  const accent = toHex(v("--accent-9", "#20c997"));
  const ui = v("--font", '"Inter Variable", Inter, "Hind Siliguri", system-ui, sans-serif');
  const tokens: Record<string, string> = {
    "--surface": v("--surface-solid", "#ffffff"),
    "--surface-2": v("--gray-3", "#f0f0f3"),
    "--text": v("--text", "#1c2024"),
    "--text-muted": v("--text-2", "#60646c"),
    "--border": v("--hairline", "rgba(0, 9, 50, 0.122)"),
    "--accent": accent,
    "--accent-contrast": v("--accent-contrast", "#04241b"),
    "--danger": v("--danger", "#dc3e42"),
    "--shadow-2": v("--shadow-2"),
    "--font-ui": ui,
    "--font-bangla": BANGLA,
    ...FIXED_TOKENS,
  };
  const t = document.documentElement.dataset.theme;
  const scheme: "light" | "dark" = t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  return { scheme, accent, fonts: { ui, bangla: BANGLA }, tokens };
}

// --------------------------------------------------------------- bridge

export class PartnerBridge {
  private t: Transport | null = null;
  private limiter = new RateLimiter();
  private pacer = new DirtyPacer();
  private pacerTimer: number | undefined;
  /** Per page id: a revision counter that only goes up (page.dirty, renders). */
  private pageRev = new Map<string, number>();
  private renders: RenderQueue<Rendered>;
  private islands = new Map<string, Record<string, unknown> | null>();
  private heldPosts = new Map<string, { data: Record<string, unknown>; ids: string[]; timer: number }>();
  private disposeRoot: () => void = () => {};
  private themeObs: MutationObserver | null = null;
  private lastTheme = "";
  private lastLesson = "";
  private lastGrants = "";
  private helloed = false;
  private onPointerDown = () => this.renders.penDown();
  private closed = false;
  private scheme = matchMedia("(prefers-color-scheme: dark)");
  /** A lesson.share or lesson.open is running (one at a time). */
  private cloudBusy = false;
  private picks = 0;
  /** Strokes this panel's students added (ink.commit), the only ones ink.erase may remove. */
  private inked = new Map<string, number>();
  private classSync: ClassSync;
  private onUpNextTap = (partner: string, id: string) => {
    if (partner === this.partner.id) this.emit("upNext.selected", { id });
  };

  constructor(private c: Controller, readonly partner: PartnerEntry, private ui: BridgeUi) {
    this.renders = new RenderQueue<Rendered>((page, _key, signal) => this.render(page, _key, signal), penIdleAndQuiet);
    window.addEventListener("pointerdown", this.onPointerDown, { capture: true, passive: true });
    upNextTaps.add(this.onUpNextTap);
    // Live class sync: only while this panel is connected and the open lesson
    // was shared with it (spec "Live class sync").
    this.classSync = new ClassSync({
      active: () => this.helloed && !this.closed && !isView() && !!sharedWith(this.partner.id, openCloudId()),
      revision: () => this.c.board.revision(),
      saved: () => savedRevision(),
      page: () => pageIndex(),
      penBusy,
      push: () => pushCloudNow(),
      hold: setCloudHold,
    });
    // Objects on the board talk to this panel (spec/smart-object.md, `app`).
    c.objects.appListener = {
      message: (itemId, data) => this.emit("object.message", { itemId, page: pageIndex(), data }),
      ready: (itemId) => this.emit("object.ready", { itemId, page: pageIndex() }),
    };
    createRoot((dispose) => {
      this.disposeRoot = dispose;
      createEffect(on(pageIndex, (page) => this.emit("page.changed", { page, pageCount: pages().length }), { defer: true }));
      createEffect(on(mode, (m) => {
        this.emit("mode.changed", { mode: m });
        this.grantsMaybeChanged();
      }, { defer: true }));
      createEffect(on(() => choiceOf(this.partner.id), () => this.grantsMaybeChanged(), { defer: true }));
      createEffect(on([pages, title, current, () => sharedWith(this.partner.id, openCloudId())?.url], () => {
        const key = this.lessonSignature();
        if (key !== this.lastLesson) {
          this.lastLesson = key;
          if (this.helloed) this.emit("lesson.changed", { lesson: this.lesson() });
        }
      }));
      createEffect(on(revision, () => this.touch(pageIndex()), { defer: true }));
      createEffect(on(penHolder, (h) => this.emit("pen.changed", { author: h && h.partner === this.partner.id ? h.author : null }), { defer: true }));
    });
    // Light/dark/accent: <html data-theme / data-accent>, and the system scheme.
    this.themeObs = new MutationObserver(() => this.themeMaybeChanged());
    this.themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent", "data-density"] });
    this.scheme.addEventListener("change", this.themeMaybeChanged);
  }

  /** Use this transport (the panel's webview, iframe or pop-out). */
  attach(t: Transport) {
    this.t?.close();
    this.t = t;
    this.helloed = false;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.renders.clear();
    this.classSync.stop();
    upNextTaps.delete(this.onUpNextTap);
    if (upNext()?.partner === this.partner.id) setUpNext(null);
    for (const h of this.heldPosts.values()) clearTimeout(h.timer);
    this.heldPosts.clear();
    clearInterval(this.pacerTimer);
    window.removeEventListener("pointerdown", this.onPointerDown, { capture: true } as EventListenerOptions);
    this.scheme.removeEventListener("change", this.themeMaybeChanged);
    this.themeObs?.disconnect();
    if (this.c.objects.appListener) this.c.objects.appListener = null;
    if (penHolder()?.partner === this.partner.id) setPenHolder(null);
    clearPreviews();
    this.disposeRoot();
    this.t?.close();
    this.t = null;
  }

  /** The panel became visible or hidden (Rupok's hide button, Student view). */
  visibility(visible: boolean) {
    this.emit("panel.visibility", { visible });
  }

  // ------------------------------------------------------------ state

  grants(): Grants {
    return grantsFor(choiceOf(this.partner.id), isView());
  }

  private grantsMaybeChanged() {
    const g = this.grants();
    const key = JSON.stringify(g);
    if (key === this.lastGrants) return;
    this.lastGrants = key;
    if (!g.write && penHolder()?.partner === this.partner.id) setPenHolder(null);
    if (!g.write) clearPreviews();
    this.emit("grants.changed", { grants: g });
  }

  private themeMaybeChanged = () => {
    const th = partnerTheme();
    const key = JSON.stringify(th);
    if (key === this.lastTheme) return;
    this.lastTheme = key;
    this.emit("theme.changed", { theme: th });
  };

  private lessonSignature(): string {
    const cloudId = openCloudId();
    return JSON.stringify([this.docKey(), title(), pages().map((p) => [p.id, p.title]), cloudId, sharedWith(this.partner.id, cloudId)?.url]);
  }

  private docKey(): string {
    try {
      return String(JSON.parse(this.c.board.live_doc_json()).key ?? "");
    } catch {
      return "";
    }
  }

  lesson() {
    if (isView()) return null;
    const ps = pages();
    const f = frameOf(pageIndex());
    const cloudId = openCloudId();
    const shared = sharedWith(this.partner.id, cloudId);
    return {
      key: this.docKey(),
      title: title(),
      page: pageIndex(),
      pageCount: ps.length,
      mode: mode(),
      frame: { width: f.w, height: f.h },
      pages: ps.map((p) => (p.title ? { id: p.id, title: p.title } : { id: p.id })),
      // Additive: the lesson in the teacher's Rupok Cloud, and its link once shared with this partner.
      ...(cloudId ? { cloudId } : {}),
      ...(shared ? { shareUrl: shared.url, embedUrl: embedUrlOf(shared.url) } : {}),
    };
  }

  /** The page changed: bump its revision; tell the panel within 2 s, pen idle. */
  touch(page: number) {
    const id = pages()[page]?.id;
    if (!id) return;
    const rev = (this.pageRev.get(id) ?? 0) + 1;
    this.pageRev.set(id, rev);
    this.pacer.mark(page, rev);
    if (!this.pacerTimer) {
      this.pacerTimer = window.setInterval(() => {
        for (const d of this.pacer.due(Date.now(), !penBusy(400))) this.emit("page.dirty", d);
        if (!this.pacer.pending) {
          clearInterval(this.pacerTimer);
          this.pacerTimer = undefined;
        }
      }, 500);
    }
  }

  private revOf(page: number): number {
    return this.pageRev.get(pages()[page]?.id ?? "") ?? 0;
  }

  // ---------------------------------------------------------- sending

  private send(msg: Record<string, unknown>) {
    if (!this.closed) this.t?.send(msg);
  }

  /** An event; only after hello, and none of the board's content in Student view. */
  private emit(type: string, fields: Record<string, unknown>) {
    if (!this.helloed || this.closed) return;
    if (isView() && type !== "grants.changed" && type !== "mode.changed" && type !== "panel.visibility" && type !== "pen.changed" && type !== "theme.changed") return;
    this.send(event(type, fields));
  }

  // -------------------------------------------------------- receiving

  async receive(raw: unknown) {
    if (this.closed) return;
    const env = readEnvelope(raw);
    if (!env) return;
    const { type, id, msg } = env;
    try {
      const why = refusal(type, { grants: this.grants(), studentView: isView(), pen: penHolder()?.partner === this.partner.id });
      if (why) throw why;
      const args = validate(type, msg, pages().length);
      const out = await this.handle(type, args, id);
      if (id && out !== HELD) this.send(result(id, out ?? {}));
    } catch (e) {
      if (!id) return; // fire-and-forget: no answer, even on error
      if (e instanceof BridgeError) this.send(failure(id, e.code, e.message));
      else if (e instanceof Superseded) this.send(failure(id, "rate_limited", e.message));
      else this.send(failure(id, "internal", String((e as any)?.message ?? e).slice(0, 300)));
    }
  }

  /** lesson.share / lesson.open: one at a time; another meanwhile is rate_limited. */
  private async oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
    if (this.cloudBusy) throw new BridgeError("rate_limited", "Another lesson.share or lesson.open is still running");
    this.cloudBusy = true;
    try {
      return await fn();
    } finally {
      this.cloudBusy = false;
    }
  }

  private limit(key: string, perSec: number) {
    if (!this.limiter.allow(key, perSec, Date.now())) throw new BridgeError("rate_limited", `over ${perSec} per second`);
  }

  private async handle(type: string, a: Record<string, any>, id: string | undefined): Promise<unknown> {
    switch (type) {
      case "hello": {
        this.helloed = true;
        this.lastGrants = JSON.stringify(this.grants());
        this.lastTheme = JSON.stringify(partnerTheme());
        this.lastLesson = this.lessonSignature();
        this.ui.connected();
        this.classSync.start();
        return {
          protocol: 1,
          host: { app: "rupok", version: VERSION, platform: this.ui.platform },
          partner: { id: this.partner.id, name: this.partner.name },
          grants: this.grants(),
          theme: partnerTheme(),
          lesson: this.lesson(),
          // Additive: loaded hidden at start-up (spec "Background panel").
          panel: { visible: this.ui.visible(), background: panelBackground() },
        };
      }
      case "lesson.get":
        return this.lesson();
      case "lesson.objects":
        return this.objects(a.page as number | undefined, a.kind as string | undefined);
      case "page.render": {
        const page = a.page as number;
        const pid = pages()[page]?.id ?? String(page);
        const key = [pid, this.revOf(page), a.width, a.format].join("|");
        return this.renders.request(page, key);
      }
      case "object.post":
        return this.objectPost(a.itemId as string, a.data as Record<string, unknown>, id);
      case "board.addNote": {
        this.limit("addNote", RATE.addNote);
        const page = (a.page as number | undefined) ?? pageIndex();
        const itemId = await addNote(this.c, this.partner.name, a.author, a.text, page, a.color);
        this.touch(page);
        return { itemId };
      }
      case "pen.grant":
        setPenHolder({ partner: this.partner.id, author: a.author, color: a.color });
        return {};
      case "pen.revoke":
        if (penHolder()?.partner === this.partner.id) setPenHolder(null);
        clearPreviews();
        return {};
      case "ink.preview": {
        if (!this.limiter.allow("inkPreview", RATE.inkPreview, Date.now())) {
          if (id) throw new BridgeError("rate_limited", `over ${RATE.inkPreview} per second`);
          return {};
        }
        preview({ strokeId: a.strokeId, points: a.points, color: a.color, size: a.size, done: a.done, page: a.page });
        return {};
      }
      case "ink.commit": {
        const holder = penHolder();
        if (!holder) throw new BridgeError("pen_not_granted", "No student has the pen");
        const page = (a.page as number | undefined) ?? pageIndex();
        const itemIds = await commitInk(this.c, this.partner.name, holder.author, a.strokes as InkStroke[], page);
        for (const i of itemIds) this.inked.set(i, page);
        this.touch(page);
        return { itemIds };
      }
      case "ink.erase": {
        // Only strokes this panel's students added in this session: a
        // student's eraser never touches the teacher's ink or anything else.
        if (!penHolder()) throw new BridgeError("pen_not_granted", "No student has the pen");
        const items = (a.itemIds as string[]).filter((i) => this.inked.has(i)).map((id) => ({ id, page: this.inked.get(id)! }));
        const erased = await eraseInk(this.c, this.partner.name, penHolder()!.author, items);
        for (const i of erased) this.inked.delete(i);
        for (const p of new Set(items.map((i) => i.page))) this.touch(p);
        return { erased };
      }
      case "panel.badge":
        this.ui.setBadge(a.count, a.tone);
        return {};
      case "panel.notify":
        this.ui.notify(a.text, a.tone);
        return {};
      case "panel.status":
        this.ui.setStatus(a.text, a.icon);
        return {};
      case "lesson.share":
        return this.oneAtATime(() => shareOpenLesson({ kind: "partner", id: this.partner.id, name: this.partner.name }));
      case "lesson.open":
        return this.oneAtATime(async () => {
          const r = await openForGuest({ kind: "partner", id: this.partner.id, name: this.partner.name }, a.cloudId as string);
          return { cloudId: r.cloudId, opened: r.opened };
        });
      case "panel.upNext":
        this.limit("upNext", RATE.upNext);
        setUpNext(a.items ? { partner: this.partner.id, items: a.items } : null);
        return {};
      case "board.pickAnimation":
        this.limit("pick", RATE.pick);
        // Played by PickSpinner.tsx when the pen is idle; a new one replaces it.
        setPickRequest({ names: a.names, chosen: a.chosen, n: ++this.picks });
        return {};
    }
    throw new BridgeError("unknown_type", `unknown request ${type}`);
  }

  // ---------------------------------------------------------- objects

  private island(bundle: string): Record<string, unknown> | null {
    if (this.islands.has(bundle)) return this.islands.get(bundle)!;
    let html: string | undefined;
    try {
      html = this.c.board.object_html(bundle);
    } catch {
      html = undefined;
    }
    const d = html ? readDataIsland(html) : null;
    this.islands.set(bundle, d);
    return d;
  }

  private objects(only: number | undefined, kind: string | undefined) {
    const out: Array<{ itemId: string; page: number; title: string; data: Record<string, unknown> | null }> = [];
    const n = pages().length;
    for (let i = 0; i < n; i++) {
      if (only !== undefined && i !== only) continue;
      let data: any;
      try {
        data = JSON.parse(this.c.board.page_export_json(i, false));
      } catch {
        continue;
      }
      for (const it of data?.items ?? []) {
        if (it.kind !== "object" || typeof it.bundle !== "string") continue;
        const island = this.island(it.bundle);
        if (kind !== undefined && island?.kind !== kind) continue;
        out.push({ itemId: String(it.id), page: i, title: String(it.title ?? ""), data: island });
      }
    }
    return out;
  }

  /** `object.post`: 10 a second per object, latest wins. Over the limit the
   * post waits for the next second; one it replaces answers
   * `{ delivered: false, superseded: true }`. */
  private objectPost(itemId: string, data: Record<string, unknown>, id: string | undefined): unknown {
    const now = Date.now();
    const key = `post:${itemId}`;
    const held = this.heldPosts.get(itemId);
    if (!held && this.limiter.allow(key, RATE.objectPost, now)) return { delivered: this.c.objects.postApp(itemId, data) };
    if (held) {
      for (const old of held.ids) this.send(result(old, { delivered: false, superseded: true }));
      held.ids = [];
      held.data = data;
      if (id) held.ids.push(id);
      return HELD;
    }
    const entry = {
      data,
      ids: id ? [id] : [],
      timer: window.setTimeout(() => {
        this.heldPosts.delete(itemId);
        this.limiter.allow(key, RATE.objectPost, Date.now());
        const delivered = this.c.objects.postApp(itemId, entry.data);
        for (const i of entry.ids) this.send(result(i, { delivered }));
      }, Math.max(0, this.limiter.nextWindow(key, now) - now)),
    };
    this.heldPosts.set(itemId, entry);
    return HELD;
  }

  // ---------------------------------------------------------- renders

  private async render(page: number, key: string, signal: AbortSignal): Promise<Rendered> {
    const parts = key.split("|");
    const format = parts.pop() as "webp" | "jpeg" | "png";
    const w = Number(parts.pop());
    const rev = this.revOf(page);
    try {
      const r = await renderPageImage(this.c, page, w, { format, quality: 0.82, signal });
      return { page, width: r.width, height: r.height, revision: rev, mime: r.blob.type, data: r.blob };
    } catch (e) {
      if (e instanceof SnapshotAborted) throw new DOMExceptionLike();
      throw e;
    }
  }
}

/** A request answered later (held `object.post`). */
const HELD = Symbol("held");

/** Toasts from `panel.notify` name the partner. */
export function partnerToast(name: string, text: string, tone: "info" | "alert") {
  showToast(`${tone === "alert" ? "⚠ " : ""}${name}: ${text}`, tone === "alert" ? 6000 : 3600);
}
