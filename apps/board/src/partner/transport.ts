// How messages reach the partner panel (spec/partner-panel.md, "Transport").
//
// - Desktop: the panel is its own webview (apps/desktop/src/partner_cmd.rs).
//   The board places it with `partner_open` / `partner_set_bounds` /
//   `partner_set_visible` / `partner_close`, delivers messages with
//   `partner_deliver` (binary as `{ $bytes, mime }`), and hears the panel
//   through the `rupok://partner` event, which carries only what the panel
//   page sent with its one command, `partner_send`.
// - Web: a sandboxed iframe, or a pop-out window. postMessage to the exact
//   partner origin; incoming messages count only from that origin AND from
//   that frame or window (`event.source`).

import { desktopInvoke, desktopListen } from "../platform";
import { MAX_MESSAGE, MAX_MESSAGE_WEB, fromPanel } from "./protocol";

export interface Bounds { x: number; y: number; width: number; height: number }

export interface Transport {
  readonly kind: "desktop" | "iframe" | "popup";
  /** Board → panel. */
  send(msg: Record<string, unknown>): void;
  close(): void;
}

export type Receive = (msg: unknown) => void;

// ------------------------------------------------------------- desktop

/** `{ $bytes, mime }` for Blobs, deeply (the desktop bridge carries JSON only). */
export async function encodeBytes(value: unknown): Promise<unknown> {
  if (typeof Blob !== "undefined" && value instanceof Blob) {
    const bytes = new Uint8Array(await value.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { $bytes: btoa(s), mime: value.type || "application/octet-stream" };
  }
  if (Array.isArray(value)) return Promise.all(value.map(encodeBytes));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = await encodeBytes(v);
    return out;
  }
  return value;
}

export type DesktopState = "loading" | "loaded" | "blocked" | "external" | "closed";

export class DesktopTransport implements Transport {
  readonly kind = "desktop" as const;
  private unlisten: Array<() => void> = [];
  private chain: Promise<unknown> = Promise.resolve();
  private closed = false;

  private constructor(private partner: string) {}

  /** Open the panel's webview at `url` over `bounds` (board CSS px). */
  static async open(
    partner: string,
    url: string,
    bounds: Bounds,
    visible: boolean,
    receive: Receive,
    onState: (state: DesktopState, url?: string) => void,
    /** Called with the transport before the webview exists, so a fast
     * panel's first message (hello) already has somewhere to answer. */
    early?: (t: DesktopTransport) => void,
  ): Promise<DesktopTransport> {
    const t = new DesktopTransport(partner);
    early?.(t);
    t.unlisten.push(await desktopListen<{ partner: string; message: unknown }>("rupok://partner", (p) => {
      if (!t.closed && p && p.partner === partner) receive(p.message);
    }));
    t.unlisten.push(await desktopListen<{ state: DesktopState; url?: string }>("rupok://partner-state", (p) => {
      if (p && typeof p.state === "string") onState(p.state, p.url);
    }));
    try {
      await desktopInvoke("partner_open", { partner, url, bounds: round(bounds), visible });
    } catch (e) {
      t.close();
      throw e;
    }
    return t;
  }

  send(msg: Record<string, unknown>) {
    if (this.closed) return;
    // In order: a render result must not overtake the event before it.
    this.chain = this.chain.then(async () => {
      if (this.closed) return;
      const message = await encodeBytes(msg);
      await desktopInvoke<boolean>("partner_deliver", { message });
    }).catch((e) => console.warn("[rupok partner] deliver", e));
  }

  setBounds(b: Bounds) {
    if (!this.closed) void desktopInvoke("partner_set_bounds", { bounds: round(b) }).catch(() => {});
  }

  setVisible(visible: boolean) {
    if (!this.closed) void desktopInvoke("partner_set_visible", { visible }).catch(() => {});
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const u of this.unlisten) u();
    this.unlisten = [];
    void desktopInvoke("partner_close").catch(() => {});
  }

  get partnerId() {
    return this.partner;
  }
}

const round = (b: Bounds): Bounds => ({
  x: Math.round(b.x), y: Math.round(b.y), width: Math.max(1, Math.round(b.width)), height: Math.max(1, Math.round(b.height)),
});

// ----------------------------------------------------------------- web

/** The sandbox for the framed panel. `allow-same-origin` keeps the partner on
 * its OWN origin (its sign-in cookies and storage) — it is a different site
 * from the board, so it still can't touch the board's page or storage. A
 * partner panel is not a Smart Object: Smart Objects never get it (AGENTS.md
 * rule 5, SECURITY.md). No `allow-top-navigation`.
 * `allow-storage-access-by-user-activation`: where the browser blocks
 * third-party cookies, the panel may ask (on a tap, with the browser's own
 * prompt) for its own sign-in cookie, so the teacher stays signed in to the
 * partner inside the board. It grants nothing on the board's side. */
export const IFRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-storage-access-by-user-activation";
export const IFRAME_ALLOW = "autoplay";

/** A rough size for a structured-cloned message: JSON text plus Blob bytes. */
function cloneSize(msg: unknown): number {
  let blobs = 0;
  let text = "";
  try {
    text = JSON.stringify(msg, (_k, v) => {
      if (typeof Blob !== "undefined" && v instanceof Blob) {
        blobs += v.size;
        return null;
      }
      return v;
    }) ?? "";
  } catch {
    return Infinity;
  }
  return text.length + blobs;
}

export class WebTransport implements Transport {
  private onMsg: (e: MessageEvent) => void;
  private closed = false;

  constructor(
    readonly kind: "iframe" | "popup",
    /** The panel's window now (the iframe's contentWindow, or the pop-out). */
    private target: () => Window | null,
    private origin: string,
    receive: Receive,
  ) {
    this.onMsg = (e: MessageEvent) => {
      if (this.closed || !fromPanel(e, this.origin, [this.target()])) return;
      // The spec caps a message with a Blob at 4 MiB; panels send no Blobs.
      if (cloneSize(e.data) > MAX_MESSAGE) return;
      receive(e.data);
    };
    window.addEventListener("message", this.onMsg);
  }

  send(msg: Record<string, unknown>) {
    const w = this.target();
    if (this.closed || !w) return;
    if (cloneSize(msg) > MAX_MESSAGE_WEB) {
      console.warn("[rupok partner] message over 4 MiB not sent", msg.type);
      return;
    }
    try {
      w.postMessage(msg, this.origin);
    } catch (e) {
      console.warn("[rupok partner] postMessage", e);
    }
  }

  close() {
    this.closed = true;
    window.removeEventListener("message", this.onMsg);
  }
}
