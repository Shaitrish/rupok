// Host side of the Smart Object bridge (spec/smart-object.md, protocol v1).
// Each object runs in an opaque-origin sandboxed iframe; we inject the SDK and
// a strict CSP, then talk to it with postMessage.

import { createSignal } from "solid-js";
import sdkSource from "../../../packages/object-sdk/sdk.js?raw";
import type { Controller } from "./controller";
import { objectFontStyle } from "./objectFonts";
import { ObjectInk } from "./objectInk";
import inkFrameSource from "./objectInkFrame.js?raw";
import { ObjectText } from "./objectText";
import textFrameSource from "./objectTextFrame.js?raw";
import { type DomItem, isView, items, pageIndex, pages, setActiveObject, showToast, setTool } from "./state";
import { noteMove } from "./wetInk";

/** Theme for objects. Objects sit on the slide, so they follow the *page*
 * colour: a white page gets a light object, a chalkboard or blackboard page a
 * dark one. The accent follows the teacher's chosen accent. */
function pageColor(): string {
  const p = pages()[pageIndex()];
  return "#" + ((p?.bg_color ?? 0xffffffff) >>> 8).toString(16).padStart(6, "0");
}

function isDark(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.25;
}

/** Accent colours for objects, chosen by the *object's* scheme (the page),
 * not the app UI theme — a white page under a dark UI must still get the
 * light-scheme accent, or bright mint lands on white. Values mirror
 * styles.css. accent: fills/strokes (≥3:1 on the page); text: accent-coloured
 * text (≥4.5:1); on: text on an accent fill; soft: highlight background. */
type AccentSet = { accent: string; text: string; on: string; soft: string };
const ACCENTS: Record<string, { light: AccentSet; dark: AccentSet }> = {
  mint: { light: { accent: "#0ca678", text: "#087f5b", on: "#04241b", soft: "#e6fcf5" }, dark: { accent: "#3ee6b0", text: "#63e6be", on: "#04241b", soft: "#0b2b23" } },
  graphite: { light: { accent: "#111418", text: "#111418", on: "#ffffff", soft: "#f1f3f5" }, dark: { accent: "#eef0f2", text: "#eef0f2", on: "#111418", soft: "#25282d" } },
  blue: { light: { accent: "#1c7ed6", text: "#1864ab", on: "#ffffff", soft: "#e7f5ff" }, dark: { accent: "#4dabf7", text: "#74c0fc", on: "#061a2e", soft: "#0c2440" } },
  grass: { light: { accent: "#2f9e44", text: "#2b8a3e", on: "#ffffff", soft: "#ebfbee" }, dark: { accent: "#51cf66", text: "#69db7c", on: "#0a1f0f", soft: "#102a17" } },
  coral: { light: { accent: "#fa5a45", text: "#c92a2a", on: "#2b0b06", soft: "#fff4e6" }, dark: { accent: "#ff8a78", text: "#ffa294", on: "#2b0b06", soft: "#33150f" } },
  sun: { light: { accent: "#fab005", text: "#a06800", on: "#2b2200", soft: "#fff9db" }, dark: { accent: "#ffd43b", text: "#ffe066", on: "#2b2200", soft: "#2d2508" } },
};

function accentFor(dark: boolean): AccentSet {
  const name = document.documentElement.dataset.accent ?? "mint";
  const set = ACCENTS[name] ?? ACCENTS.mint;
  return dark ? set.dark : set.light;
}

/** The theme for objects on a page of colour `bg` (`#rrggbb`); the current
 * page by default. PDF export passes the exported page's colour. */
export function theme(bg: string = pageColor()): Record<string, string> {
  const dark = isDark(bg);
  const accent = accentFor(dark);
  const font = '"Inter Variable", Inter, "Hind Siliguri", system-ui, "Segoe UI", Roboto, sans-serif';
  return {
    scheme: dark ? "dark" : "light",
    "color.bg": bg,
    "color.surface": dark ? "rgba(255, 255, 255, 0.06)" : "rgba(17, 20, 24, 0.04)",
    "color.line": dark ? "rgba(255, 255, 255, 0.14)" : "rgba(17, 20, 24, 0.12)",
    "color.fg": dark ? "#eef0f2" : "#111418",
    "color.muted": dark ? "#a6adb7" : "#5f6670",
    "color.accent": accent.accent,
    "color.accent-text": accent.text,
    "color.on-accent": accent.on,
    "color.accent-soft": accent.soft,
    "color.accent2": dark ? "#74c0fc" : "#1c7ed6",
    "color.success": dark ? "#69db7c" : "#2b8a3e",
    "color.danger": dark ? "#ff8787" : "#e03131",
    "font.body": font,
    "font.heading": font,
    "font.mono": 'ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace',
    radius: "12px",
  };
}

interface Frame {
  iframe: HTMLIFrameElement;
  item: DomItem;
  ready: boolean;
  /** The bundle on screen in it. */
  bundle?: string;
  /** `app` messages from this object: the current one-second window. */
  appWindow?: { start: number; count: number; held?: unknown; timer?: number };
}

/** Largest `app` message an object may send / the host may send it
 * (spec/smart-object.md, "App channel and data island"). */
const MAX_APP_IN = 16 * 1024;
const MAX_APP_OUT = 64 * 1024;
/** `app` messages from one object delivered per second; the latest waits. */
const APP_PER_SEC = 10;

const jsonBytes = (v: unknown): number => {
  try {
    const s = JSON.stringify(v);
    return typeof s === "string" ? new TextEncoder().encode(s).length : Infinity;
  } catch {
    return Infinity;
  }
};

/** Who hears the Smart Object `app` channel: the partner panel's bridge
 * (partner/bridge.ts). Nothing else; with no listener `app` is dropped. */
export interface AppListener {
  /** An object called `rupok.app.send(data)`. `itemId` comes from the frame. */
  message(itemId: string, data: unknown): void;
  /** An object on screen loaded (its `hello`). */
  ready(itemId: string): void;
}

export interface QuizAnswer {
  objectId: string;
  title: string;
  payload: unknown;
  at: number;
}

export class ObjectHost {
  frames = new Map<string, Frame>();
  srcCache = new Map<string, string>();
  quizLog: QuizAnswer[] = [];
  /** Step counts objects declared at run time (`steps`), e.g. the 3D
   * viewer's saved views; they outlive item syncs. A signal, for the step dots. */
  private runtimeSteps = createSignal<ReadonlyMap<string, number>>(new Map());

  /** An object's step count: what it declared at run time, else its manifest's. */
  stepsOf(it: { id: string; steps?: number }): number {
    return this.runtimeSteps[0]().get(it.id) ?? it.steps ?? 0;
  }

  /** The partner panel's bridge, while one is connected. */
  appListener: AppListener | null = null;

  /** Typing over the words of a slide (objectText.ts). */
  readonly text: ObjectText;
  /** Ink that goes with the step it was drawn on (objectInk.ts). */
  private readonly ink: ObjectInk;

  constructor(private c: Controller) {
    window.addEventListener("message", (e) => this.onMessage(e));
    this.ink = new ObjectInk(c, (id, msg) => {
      const f = this.frames.get(id);
      if (f?.ready) this.post(f, msg);
    });
    this.text = new ObjectText(c, (id, msg) => {
      const f = this.frames.get(id);
      if (msg.edit) f?.iframe.focus({ preventScroll: true }); // a sandboxed frame cannot take the keys itself
      if (f?.ready) this.post(f, { type: "words", ...msg });
      return !!f?.ready;
    });
  }

  /** Show `bundle` in the object's frame, unless it is there already. */
  show(id: string, bundle: string) {
    const f = this.frames.get(id);
    if (!f || f.bundle === bundle) return;
    f.bundle = bundle;
    f.ready = false; // the document on its way out hears nothing more
    f.iframe.srcdoc = this.srcdoc(bundle);
  }

  /** The object's frame shows what is in `bundle` now, without loading it. */
  showing(id: string, bundle: string) {
    const f = this.frames.get(id);
    if (!f) return;
    if (f.bundle) this.srcCache.delete(f.bundle);
    f.bundle = bundle;
  }

  /** Load the object's document afresh. */
  reload(id: string) {
    const f = this.frames.get(id);
    if (!f) return;
    f.bundle = undefined;
    this.show(id, f.item.bundle!);
  }

  /** Build the iframe document for a bundle: CSP + SDK + author HTML. */
  srcdoc(bundle: string): string {
    const cached = this.srcCache.get(bundle);
    if (cached) return cached;
    const doc = this.wrap(this.c.board.object_html(bundle) ?? "<p>Missing object</p>");
    this.srcCache.set(bundle, doc);
    return doc;
  }

  /** The iframe document for raw object HTML (an agent's live preview, a
   * student's own layer): the same CSP and SDK as a placed object. */
  wrap(html: string): string {
    const lib = `${location.origin}/rupoklib/`;
    const body = html.replaceAll("rupoklib://", lib);
    const csp = [
      "default-src 'none'",
      `script-src 'unsafe-inline' 'unsafe-eval' blob: data: ${lib}`,
      `style-src 'unsafe-inline' data: ${lib}`,
      `img-src data: blob: ${lib}`,
      `font-src data: ${lib}`,
      "media-src data: blob:",
      "connect-src 'none'",
      "form-action 'none'",
    ].join("; ");
    const head =
      `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">` +
      // Theme fonts: the frame can't see the app's @fontsource fonts.
      objectFontStyle(lib) +
      // Tells the SDK where rupoklib is, so built-in LaTeX can load KaTeX.
      `<meta name="rupok-lib" content="${lib}">` +
      `<script>${textFrameSource}</script>` +
      `<script>${inkFrameSource}</script>` +
      `<script>${sdkSource.replaceAll("</script", "<\\/script")}</script>`;
    // Put our head first so the CSP and SDK apply before any author code.
    const doc = /<head[^>]*>/i.test(body)
      ? body.replace(/<head[^>]*>/i, (m) => m + head)
      : /<html[^>]*>/i.test(body)
        ? body.replace(/<html[^>]*>/i, (m) => `${m}<head>${head}</head>`)
        : `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
    return doc;
  }

  register(id: string, iframe: HTMLIFrameElement, item: DomItem) {
    this.frames.set(id, { iframe, item, ready: false });
  }

  unregister(id: string) {
    this.text.gone(id);
    const f = this.frames.get(id);
    if (f?.appWindow?.timer) clearTimeout(f.appWindow.timer);
    this.frames.delete(id);
  }

  private lastPageBg = "";

  syncItems(list: DomItem[]) {
    // Objects follow the page colour; re-theme them when it changes.
    const bg = pageColor();
    if (bg !== this.lastPageBg) {
      this.lastPageBg = bg;
      document.documentElement.style.setProperty("--page-bg", bg);
      this.broadcastTheme();
    }
    for (const it of list) {
      const f = this.frames.get(it.id);
      if (!f) continue;
      const prevStep = f.item.step ?? 0;
      f.item = it;
      // Stepped by an AI, Undo or another device; setStep() has told the frame.
      if (f.ready && prevStep !== (it.step ?? 0)) this.toStep(f, prevStep, it.step ?? 0);
    }
  }

  private post(f: Frame, msg: Record<string, unknown>) {
    f.iframe.contentWindow?.postMessage({ rupok: 1, ...msg }, "*");
  }

  private onMessage(e: MessageEvent) {
    const msg = e.data;
    if (!msg || msg.rupok !== 1) return;
    let found: [string, Frame] | undefined;
    for (const entry of this.frames) {
      if (entry[1].iframe.contentWindow === e.source) {
        found = entry;
        break;
      }
    }
    if (!found) return;
    const [id, f] = found;
    switch (msg.type) {
      case "hello": {
        f.ready = true;
        let state: unknown;
        try {
          state = f.item.state ? JSON.parse(f.item.state) : undefined;
        } catch { state = undefined; }
        this.post(f, {
          type: "init", id, step: f.item.step ?? 0, steps: f.item.steps ?? 0, state, theme: theme(), mode: "present",
        });
        try { this.appListener?.ready(id); } catch (err) { console.warn("[rupok] object.ready", err); }
        break;
      }
      case "app":
        // Ephemeral: never stored, never in init. Student view routes nothing.
        if (!this.appListener || isView() || jsonBytes(msg.data) > MAX_APP_IN) break;
        this.appIn(id, f, msg.data);
        break;
      case "state":
        try {
          const s = JSON.stringify(msg.state);
          if (s.length <= 256 * 1024) this.c.board.set_object_state(id, s);
        } catch { /* not serialisable */ }
        break;
      case "goto":
        if (typeof msg.step === "number") this.setStep(id, msg.step);
        break;
      case "steps":
        // Runtime step count: remembered for presenter navigation.
        if (typeof msg.count === "number") {
          const n = Math.max(0, Math.min(500, msg.count | 0));
          this.runtimeSteps[1]((m) => (m.get(id) === n ? m : new Map(m).set(id, n)));
        }
        break;
      case "resize":
        if (typeof msg.w === "number" && typeof msg.h === "number") {
          const w = Math.min(8000, Math.max(50, msg.w));
          const h = Math.min(8000, Math.max(50, msg.h));
          this.c.board.set_geom(id, f.item.x, f.item.y, w, h);
        }
        break;
      case "quiz":
        this.quizLog.push({ objectId: id, title: f.item.title ?? "", payload: msg.payload, at: Date.now() });
        showToast(`Quiz answer recorded (${this.quizLog.length} total)`);
        break;
      case "key":
        // Presenter keys the object didn't use (clicker after touching an object).
        if (msg.key === "PageDown" || msg.key === "ArrowRight" || msg.key === "ArrowDown") this.c.next();
        else if (msg.key === "PageUp" || msg.key === "ArrowLeft" || msg.key === "ArrowUp") this.c.prev();
        else if (msg.key === "Escape") this.c.setTool("pen");
        break;
      case "words":
        this.text.message(id, msg);
        break;
      case "ink":
        this.ink.message(id, msg);
        break;
      case "log":
        console.log(`[object ${f.item.title}]`, msg.level, msg.message);
        break;
    }
  }

  /** Deliver an object's `app` message: at most 10 a second per object; over
   * that, the latest waits for the next second (earlier ones are dropped). */
  private appIn(id: string, f: Frame, data: unknown) {
    const now = performance.now();
    const w = (f.appWindow ??= { start: now, count: 0 });
    if (now - w.start >= 1000) { w.start = now; w.count = 0; }
    if (w.count < APP_PER_SEC) {
      w.count++;
      this.appListener?.message(id, data);
      return;
    }
    w.held = data;
    if (w.timer) return;
    w.timer = window.setTimeout(() => {
      w.timer = undefined;
      const held = w.held;
      w.held = undefined;
      if (held === undefined || !this.frames.has(id)) return;
      w.start = performance.now();
      w.count = 1;
      this.appListener?.message(id, held);
    }, Math.max(0, w.start + 1000 - now));
  }

  /** Host → object `app` (the partner's `object.post`). False when the
   * object isn't on screen or hasn't loaded. Never stored. */
  postApp(id: string, data: unknown): boolean {
    const f = this.frames.get(id);
    if (!f || !f.ready || isView() || jsonBytes(data) > MAX_APP_OUT) return false;
    this.post(f, { type: "app", data });
    return true;
  }

  /** Item ids of the objects on screen that have loaded. */
  readyIds(): string[] {
    return [...this.frames].filter(([, f]) => f.ready).map(([id]) => id);
  }

  /** Push the current theme to every live object (after an accent change). */
  broadcastTheme() {
    const t = theme();
    for (const f of this.frames.values()) if (f.ready) this.post(f, { type: "theme", theme: t });
  }

  setStep(id: string, step: number, then?: () => void) {
    const f = this.frames.get(id);
    const max = f ? this.stepsOf(f.item) : 500;
    const s = Math.max(0, Math.min(max, step | 0));
    const from = f?.item.step ?? 0;
    const change = () => this.c.board.set_object_step(id, s);
    if (!f) {
      change();
      return then?.();
    }
    if (f.ready) this.toStep(f, from, s, change, then);
    else {
      change();
      then?.();
    }
    f.item = { ...f.item, step: s };
  }

  /** Show a frame its new step, and find out what that does to the ink. */
  private toStep(f: Frame, from: number, to: number, change?: () => void, then?: () => void) {
    noteMove();
    const ask = this.ink.before(f.item, from, to, then);
    change?.();
    this.post(f, { type: "step", step: to });
    ask();
  }

  /** Start the page's objects again (or one of them): build steps back to 0,
   * and each loaded afresh so its entrance animation plays. Saved state stays.
   * ponytail: one undo step per object that had steps showing; a batch setter
   * in the engine if a page with several ever needs a single Ctrl+Z. */
  startAgain(only?: string) {
    for (const it of items.filter((i) => i.kind === "object" && (!only || i.id === only))) {
      // The old document says which ink is on step 0 too, then goes.
      if ((it.step ?? 0) > 0) this.setStep(it.id, 0, () => this.reload(it.id));
      else this.reload(it.id);
    }
  }

  activate(id: string) {
    setActiveObject(id);
    setTool("interact");
    this.c.setTool("interact");
  }
}
