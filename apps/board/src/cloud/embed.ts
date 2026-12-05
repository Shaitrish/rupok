// The embeddable student viewer (rupok.app/embed/?share=<token>; spec
// /partner-panel.md "Student viewer embed"). It talks to the page that
// frames it (a class platform's student page) and keeps the lesson current:
//
// - parent → viewer: `{ rupokViewer: 1, type: "goto", page }` and
//   `{ rupokViewer: 1, type: "refresh" }`, accepted only from
//   `window.parent` on an allowed origin (embedOrigins.ts);
// - viewer → parent: `ready`, `page`, `error`, posted only to that origin;
// - live: Rupok Cloud's relay socket (`/api/v1/lessons/<id>/live?share=…`)
//   when the server has it on; otherwise a pull on `refresh`, at most one
//   every 5 s (a classroom behind one address must not flood the server).
//
// Read-only: nothing here writes the lesson or the student's storage.

import { createEffect, createRoot, on } from "solid-js";
import type { Controller } from "../controller";
import { lessonOpened, pageIndex, pages, title } from "../state";
import { cloud } from "./account";
import { CloudError } from "./api";
import { readViewerMessage, reportedParent, embedOriginAllowed } from "./embedOrigins";
import { shared, setShared } from "./viewer";
import { decodeVV } from "./vv";

const REFRESH_EVERY_MS = 5000;
const RETRY_MAX_MS = 60000;
/** Give up on the live socket after this many failures in a row (relay off). */
const LIVE_TRIES = 3;

export function startEmbed(c: Controller) {
  document.documentElement.dataset.embed = "1";
  const inFrame = window.parent !== window;
  let parentOrigin: string | null = inFrame ? reportedParent(location.ancestorOrigins, document.referrer) : null;
  let pendingGoto: number | null = null;
  const initial = Number(new URLSearchParams(location.search).get("page"));
  if (Number.isInteger(initial) && initial > 0) pendingGoto = initial;

  const post = (msg: Record<string, unknown>) => {
    if (!inFrame || !parentOrigin) return;
    try {
      window.parent.postMessage({ rupokViewer: 1, ...msg }, parentOrigin);
    } catch { /* the parent went away */ }
  };
  const count = () => pages().length;
  const goto = (p: number) => {
    if (!lessonOpened() || !count()) {
      pendingGoto = p;
      return;
    }
    const to = Math.min(Math.max(0, p), count() - 1);
    if (to !== c.board.page_index()) {
      c.board.goto_page(to);
      c.sync(true);
    }
  };

  window.addEventListener("message", (e: MessageEvent) => {
    if (!inFrame || e.source !== window.parent || !embedOriginAllowed(e.origin)) return;
    const m = readViewerMessage(e.data);
    if (!m) return;
    parentOrigin = e.origin;
    if (m.type === "goto") goto(m.page);
    else refresh();
  });

  // ------------------------------------------------------------ refresh
  let lastPull = 0;
  let pullTimer: number | undefined;
  let pulling = false;
  const nodeId = () => shared()?.info?.node.id ?? null;
  const token = () => shared()?.token ?? "";
  async function pull() {
    const id = nodeId();
    if (!id || !token() || pulling) return;
    pulling = true;
    lastPull = Date.now();
    try {
      let n = 0;
      for (let round = 0; round < 8; round++) {
        const { updates, more } = await cloud.pull(id, decodeVV(c.board.live_version()), { "Rupok-Share-Token": token() });
        for (const u of updates) c.board.live_import_updates(u);
        n += updates.length;
        if (!more) break;
      }
      if (n) c.sync(true);
    } catch (e) {
      gone(e);
    } finally {
      pulling = false;
    }
  }
  /** Coalesced: at most one pull every 5 s, with a little jitter so a whole class doesn't ask at once. */
  function refresh() {
    if (pullTimer !== undefined) return;
    const wait = Math.max(0, lastPull + REFRESH_EVERY_MS - Date.now()) + Math.floor(Math.random() * 1500);
    pullTimer = window.setTimeout(() => {
      pullTimer = undefined;
      void pull();
    }, wait);
  }
  function gone(e: unknown) {
    if (e instanceof CloudError && (e.status === 404 || e.status === 410)) {
      const s = shared();
      setShared({ token: s?.token ?? "", info: null, loading: false, error: { code: e.code, title: "This link was turned off", message: "The teacher has turned this link off." } });
    }
  }

  // --------------------------------------------------------------- live
  let ws: WebSocket | null = null;
  let fails = 0;
  let retry: number | undefined;
  function connectLive() {
    const id = nodeId();
    if (!id || !token() || ws || fails >= LIVE_TRIES) return;
    const url = new URL(`/api/v1/lessons/${encodeURIComponent(id)}/live`, location.href);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("share", token());
    let opened = false;
    try {
      ws = new WebSocket(url.toString());
    } catch {
      fails++;
      return;
    }
    ws.binaryType = "arraybuffer";
    ws.onopen = () => {
      opened = true;
      fails = 0;
      // Catch up on anything pushed between the download and the socket.
      void pull();
    };
    ws.onmessage = (ev) => {
      if (!(ev.data instanceof ArrayBuffer) || ev.data.byteLength <= 4) return;
      try {
        // [u32 seq][Loro update] (rupok-cloud src/live/room.ts); importing twice is harmless.
        c.board.live_import_updates(new Uint8Array(ev.data, 4));
        c.sync(true);
      } catch (err) {
        console.warn("[rupok embed] live update", err);
        refresh();
      }
    };
    ws.onclose = (ev) => {
      ws = null;
      if (ev.code === 4403) {
        gone(new CloudError(410, "share_revoked", "revoked"));
        return;
      }
      if (!opened) fails++;
      if (fails >= LIVE_TRIES) return; // relay off on this server: `refresh` only
      clearTimeout(retry);
      retry = window.setTimeout(connectLive, Math.min(RETRY_MAX_MS, 2000 * 2 ** fails));
    };
  }
  // A socket asleep in a background tab misses nothing: pull when seen again.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && lessonOpened()) refresh();
  });

  // ------------------------------------------------------------ events
  createRoot(() => {
    let ready = false;
    createEffect(on([lessonOpened, () => shared()?.info], ([open, info]) => {
      if (!open || !info || ready) return;
      ready = true;
      if (pendingGoto !== null) {
        const p = pendingGoto;
        pendingGoto = null;
        goto(p);
      }
      post({ type: "ready", page: pageIndex(), pageCount: count(), title: title() });
      connectLive();
    }));
    createEffect(on([pageIndex, count], ([page, n]) => {
      if (ready) post({ type: "page", page, pageCount: n });
    }, { defer: true }));
    createEffect(on(() => shared()?.error, (err) => {
      if (err) post({ type: "error", code: err.code ?? "error", message: err.message });
    }));
  });
}
