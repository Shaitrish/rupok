// @rupok/partner-sdk: the panel side of the Rupok board bridge
// (spec/partner-panel.md, envelope rupokPartner: 1). Apache-2.0.
//
// A partner panel (an LMS page docked beside the Rupok board) calls
// `connect()` once; the SDK finds the transport (desktop host object, framed
// iframe or pop-out window), says hello and returns a `PartnerHost`.

const ENVELOPE = 1;
const DEFAULT_HOST_ORIGINS = ["https://rupok.app"];

/** True when this page runs inside Rupok (desktop panel, iframe or pop-out). */
export function isInsideRupok() {
  if (typeof window === "undefined") return false;
  if (window.rupokPartnerHost && typeof window.rupokPartnerHost.send === "function") return true;
  return window.parent !== window || !!window.opener;
}

function makeId(n) {
  return "r" + n.toString(36) + Math.random().toString(36).slice(2, 8);
}

function base64ToBlob(b64, mime) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime || "application/octet-stream" });
}

/** Desktop sends binary as { $bytes, mime }; turn those into Blobs, deeply. */
function reviveBytes(value) {
  if (!value || typeof value !== "object") return value;
  if (typeof value.$bytes === "string") return base64ToBlob(value.$bytes, value.mime);
  if (Array.isArray(value)) return value.map(reviveBytes);
  const out = {};
  for (const k of Object.keys(value)) out[k] = reviveBytes(value[k]);
  return out;
}

/** Pick a transport. Returns { send(msg), listen(fn) } or null. */
export function findTransport(hostOrigins = DEFAULT_HOST_ORIGINS) {
  if (typeof window === "undefined") return null;
  const desktop = window.rupokPartnerHost;
  if (desktop && typeof desktop.send === "function" && typeof desktop.addListener === "function") {
    return {
      kind: "desktop",
      send: (msg) => desktop.send(msg),
      listen: (fn) => desktop.addListener((msg) => fn(reviveBytes(msg))),
    };
  }
  const target = window.parent !== window ? window.parent : window.opener;
  if (!target) return null;
  let hostOrigin = null;
  return {
    kind: window.parent !== window ? "iframe" : "popup",
    send(msg) {
      if (hostOrigin) target.postMessage(msg, hostOrigin);
      else if (hostOrigins.length === 1) target.postMessage(msg, hostOrigins[0]);
      else for (const o of hostOrigins) target.postMessage(msg, o); // only the matching origin receives it
    },
    listen(fn) {
      window.addEventListener("message", (e) => {
        if (e.source !== target) return;
        if (!hostOrigins.includes(e.origin)) return;
        if (!e.data || e.data.rupokPartner !== ENVELOPE) return;
        hostOrigin = e.origin;
        fn(e.data);
      });
    },
  };
}

export class PartnerError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = "PartnerError";
    this.code = code;
  }
}

export class PartnerHost {
  constructor(transport) {
    this._t = transport;
    this._n = 0;
    this._pending = new Map();
    this._handlers = new Map();
    this.info = null;
    transport.listen((msg) => this._receive(msg));
  }

  get transport() {
    return this._t.kind;
  }

  _receive(msg) {
    if (!msg || msg.rupokPartner !== ENVELOPE || typeof msg.type !== "string") return;
    if (msg.type === "result") {
      const p = this._pending.get(msg.id);
      if (!p) return;
      this._pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(new PartnerError((msg.error && msg.error.code) || "internal", msg.error && msg.error.message));
      return;
    }
    if (msg.type === "lesson.changed" && this.info) this.info.lesson = msg.lesson;
    if (msg.type === "grants.changed" && this.info) this.info.grants = msg.grants;
    if (msg.type === "theme.changed" && this.info) this.info.theme = msg.theme;
    const set = this._handlers.get(msg.type);
    if (set) for (const fn of [...set]) {
      try { fn(msg); } catch (err) { console.error("[rupok partner]", msg.type, err); }
    }
    const any = this._handlers.get("*");
    if (any) for (const fn of [...any]) {
      try { fn(msg); } catch (err) { console.error("[rupok partner]", err); }
    }
  }

  /** Send a request and wait for its result. */
  request(type, fields = {}, { timeoutMs = 10000 } = {}) {
    const id = makeId(++this._n);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(id);
        reject(new PartnerError("timeout", `${type} timed out`));
      }, timeoutMs);
      this._pending.set(id, { resolve, reject, timer });
      this._t.send({ ...fields, rupokPartner: ENVELOPE, type, id });
    });
  }

  /** Fire-and-forget (no id, no answer). */
  send(type, fields = {}) {
    this._t.send({ ...fields, rupokPartner: ENVELOPE, type });
  }

  /** Listen to a board event ("page.changed", …, or "*"). Returns an unsubscribe function. */
  on(type, fn) {
    if (!this._handlers.has(type)) this._handlers.set(type, new Set());
    this._handlers.get(type).add(fn);
    return () => this._handlers.get(type).delete(fn);
  }

  lesson() { return this.request("lesson.get"); }
  objects(opts = {}) { return this.request("lesson.objects", opts); }
  quizCards() { return this.request("lesson.objects", { kind: "rupok.quiz/1" }); }
  renderPage(page, opts = {}) { return this.request("page.render", { page, ...opts }, { timeoutMs: 30000 }); }
  postToObject(itemId, data) { return this.request("object.post", { itemId, data }); }
  addNote(author, text, opts = {}) { return this.request("board.addNote", { author, text, ...opts }); }
  grantPen(author, color) { return this.request("pen.grant", { author, color }); }
  revokePen() { return this.request("pen.revoke"); }
  previewInk(stroke) { this.send("ink.preview", stroke); }
  commitInk(strokes, opts = {}) { return this.request("ink.commit", { strokes, ...opts }); }
  /** Remove strokes your students added with commitInk (ids from its result). */
  eraseInk(itemIds) { return this.request("ink.erase", { itemIds }); }
  badge(count, tone) { return this.request("panel.badge", { count, tone }); }
  notify(text, tone) { return this.request("panel.notify", { text, tone }); }
  status(text, icon) { return this.request("panel.status", { text, icon }); }
  /** A view-only Rupok Cloud link to the open lesson. The teacher confirms in
   * Rupok (and may need to sign in or wait for an upload): waits up to 5 min. */
  shareLesson() { return this.request("lesson.share", {}, { timeoutMs: 300000 }); }
  /** Open a lesson from the teacher's Rupok Cloud (the teacher may be asked first). */
  openLesson(cloudId) { return this.request("lesson.open", { cloudId }, { timeoutMs: 120000 }); }
  /** Rupok's "Up next" chip; null clears it. Taps arrive as "upNext.selected". */
  upNext(items) { return this.request("panel.upNext", { items: items && items.length ? items : null }); }
  /** A short name spinner on the board that lands on `chosen` (one of `names`). */
  pickAnimation(names, chosen) { return this.request("board.pickAnimation", { names, chosen }); }
}

/** Apply theme tokens as CSS custom properties (and data-scheme) on an element. */
export function applyTheme(theme, el = typeof document !== "undefined" ? document.documentElement : null) {
  if (!theme || !el) return;
  for (const [k, v] of Object.entries(theme.tokens || {})) {
    if (/^--[a-z0-9-]+$/.test(k) && typeof v === "string") el.style.setProperty(k, v);
  }
  if (theme.accent) el.style.setProperty("--rupok-accent", theme.accent);
  el.dataset.scheme = theme.scheme === "dark" ? "dark" : "light";
  el.style.colorScheme = theme.scheme === "dark" ? "dark" : "light";
}

/**
 * Connect to the Rupok board. Resolves with a PartnerHost whose `info` holds the
 * hello result, or rejects with PartnerError("not_in_rupok" | "timeout" | …).
 */
export async function connect({ sdk = "partner-sdk/0", hostOrigins = DEFAULT_HOST_ORIGINS, timeoutMs = 5000, theme = true } = {}) {
  const t = findTransport(hostOrigins);
  if (!t) throw new PartnerError("not_in_rupok", "This page is not running inside Rupok");
  const host = new PartnerHost(t);
  host.info = await host.request("hello", { sdk }, { timeoutMs });
  if (theme) {
    applyTheme(host.info.theme);
    host.on("theme.changed", (m) => applyTheme(m.theme));
  }
  return host;
}
