// The partner panel (spec/partner-panel.md): a trusted learning platform's
// page beside the board, framed by Rupok (DESIGN.md, "Classic panels": a
// 60px title row with the partner's name and status, a 44px close button,
// radius 20, --shadow-2). By default it slides in from its side over a black
// backdrop (tap the backdrop or Esc to tuck it away, still connected);
// Settings → Partners can dock it beside the slide instead. It always opens
// over the backdrop when Rupok floats over other apps (float/). The
// partner's page fills the body:
//
// - desktop: its own webview over the body (apps/desktop/src/partner_cmd.rs),
//   placed from the body's box with a ResizeObserver and hidden while a
//   full-screen dialog is open (a webview is drawn above the board's HTML);
// - web: a sandboxed iframe, or "Open in window" (a pop-out).
//
// Also here: the status chip (`panel.status`), the pen chip ("Rahim has the
// pen · Take back"), the Up next chip (`panel.upNext`), the student's live
// ink preview (an SVG layer), Rupok's own share/open dialogs (consent.tsx)
// and the name spinner (`board.pickAnimation`, PickSpinner.tsx).

import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import { controller } from "../controller";
import { isDesktop } from "../platform";
import { camera, isView, pageIndex } from "../state";
import { penBusy } from "../wetInk";
import { Icon } from "./Icon";
import { type PartnerEntry, originOf, panelUrl, partnerById } from "../partner/registry";
import { MAX_WIDTH, MIN_WIDTH, partnerPrefs, setPartnerPrefs } from "../partner/prefs";
import {
  chooseUpNext, closePartnerPanel, openPartner, panelBackground, panelHidden, partnerBadge, partnerConn, partnerStatus,
  setPanelBackground, setPanelHidden, setPartnerBadge, setPartnerConn, setPartnerStatus, upNext,
} from "../partner";
import { PartnerBridge, partnerToast } from "../partner/bridge";
import { type Bounds, DesktopTransport, IFRAME_ALLOW, IFRAME_SANDBOX, WebTransport } from "../partner/transport";
import { frameOf, penHolder, previews, setPenHolder } from "../partner/ink";
import { inkWidth, previewPath, upNextWhen } from "../partner/protocol";
import { ConsentHost } from "../partner/consent";
import PickSpinner from "./PickSpinner";
import { setPanelRect } from "../partner/rect";
import { floatPeek } from "../float";
import "../partner/partner.css";

/** The chrome's top and bottom margins (controller.updateInsets). */
const [edges, setEdges] = createSignal<[number, number]>([72, 24]);
controller.insetsHook = (top, bottom) => {
  const cur = edges();
  if (cur[0] !== top || cur[1] !== bottom) setEdges([top, bottom]);
};

/** The drawer's slide-in (partner.css `partner-slide`), plus a frame. The
 * desktop webview can't slide, so it shows once the frame is in place. */
const SLIDE_MS = 240;

/** A full-screen dialog is open: the desktop webview must not cover it. */
function useModalOpen(): () => boolean {
  const [open, setOpen] = createSignal(false);
  if (!isDesktop) return open;
  let raf = 0;
  const check = () => {
    raf = 0;
    setOpen(!!document.querySelector('[aria-modal="true"]:not(.partner-panel), .scrim'));
  };
  const obs = new MutationObserver(() => {
    if (!raf) raf = requestAnimationFrame(check);
  });
  onMount(() => {
    obs.observe(document.body, { childList: true, subtree: true });
    check();
  });
  onCleanup(() => {
    obs.disconnect();
    if (raf) cancelAnimationFrame(raf);
  });
  return open;
}

function Panel(props: { partner: PartnerEntry }) {
  const p = props.partner;
  const modal = useModalOpen();
  const [poppedOut, setPoppedOut] = createSignal(false);
  const [notice, setNotice] = createSignal<string | null>(null);
  const side = () => partnerPrefs().side;
  const width = () => partnerPrefs().width;
  const shown = () => !panelHidden() && !isView();
  const docked = () => shown() && !poppedOut();
  /** Over the black backdrop, covering the board (else docked beside the slide). */
  const drawer = () => partnerPrefs().drawer || floatPeek();
  // The frame has slid into place (see SLIDE_MS).
  const [settled, setSettled] = createSignal(false);
  createEffect(on(docked, (d) => {
    setSettled(false);
    if (!d) return;
    const t = window.setTimeout(() => setSettled(true), SLIDE_MS);
    onCleanup(() => clearTimeout(t));
  }));
  // Esc tucks the drawer away (before Teach's Esc, which would leave Teach).
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !docked() || !drawer()) return;
    // A dialog above the drawer (a share question) takes its own Esc.
    if (document.querySelector('[aria-modal="true"]:not(.partner-panel), .scrim')) return;
    e.preventDefault();
    e.stopPropagation();
    setPanelHidden(true);
  };
  window.addEventListener("keydown", onKey, true);
  onCleanup(() => window.removeEventListener("keydown", onKey, true));
  const scheme = () => (document.documentElement.dataset.theme === "dark" || (document.documentElement.dataset.theme !== "light" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light");
  const url = panelUrl(p, { theme: scheme(), lang: document.documentElement.lang || "en" });
  const origin = originOf(url);

  setPartnerConn("loading");
  const bridge = new PartnerBridge(controller, p, {
    platform: isDesktop ? "desktop" : "web",
    setBadge: (count, tone) => setPartnerBadge({ count, tone }),
    notify: (text, tone) => partnerToast(p.name, text, tone),
    setStatus: (text, icon) => setPartnerStatus(text ? { text, icon } : null),
    connected: () => {
      setPartnerConn("connected");
      setNotice(null);
    },
    visible: () => (isDesktop ? docked() && !modal() : shown() && !poppedOut()),
  });
  const receive = (m: unknown) => void bridge.receive(m);

  // Docked, the slide moves aside for the panel (and back when it hides or
  // closes). The drawer covers the board instead.
  createEffect(on([docked, width, side, () => partnerPrefs().keepBeside, drawer], ([d, w, s, keep, over]) => {
    controller.partnerInset = d && !over ? (w as number) + 12 : 0;
    controller.partnerSide = s as "left" | "right";
    controller.partnerKeepBeside = keep as boolean;
    controller.updateInsets(true);
  }));
  onCleanup(() => {
    controller.partnerInset = 0;
    controller.updateInsets(true);
    setPanelRect(null);
  });

  // No hello within 20 s of loading: say so in the title row.
  const helloTimer = window.setTimeout(() => {
    if (partnerConn() !== "connected") setNotice(`${p.name} is not answering. Check the connection, or sign in on the panel.`);
  }, 20000);
  onCleanup(() => clearTimeout(helloTimer));

  let aside!: HTMLElement;
  let body!: HTMLDivElement;
  let iframe: HTMLIFrameElement | undefined;
  const bounds = (): Bounds => {
    const r = body.getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  };
  const trackRect = () => {
    const r = aside?.getBoundingClientRect();
    setPanelRect(r && docked() ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null);
  };

  // ------------------------------------------------------------ desktop
  if (isDesktop) {
    let t: DesktopTransport | null = null;
    let gone = false;
    const visible = () => docked() && !modal() && settled();
    onMount(() => {
      void DesktopTransport.open(p.id, url, bounds(), visible(), receive, (state, at) => {
        if (state === "loading") setPartnerConn(partnerConn() === "connected" ? "connected" : "loading");
        else if (state === "external" && at) partnerToast(p.name, `opened ${hostOf(at)} in your browser`, "info");
        else if (state === "closed" && !gone) closePartnerPanel();
      }, (tt) => {
        t = tt;
        bridge.attach(tt);
      }).then((tt) => {
        if (gone) return tt.close();
        tt.setBounds(bounds());
      }, (e) => {
        setPartnerConn("error");
        setNotice(`Could not open ${p.name}: ${String((e as Error)?.message ?? e)}`);
      });
      const ro = new ResizeObserver(() => {
        t?.setBounds(bounds());
        trackRect();
      });
      ro.observe(body);
      const onResize = () => {
        t?.setBounds(bounds());
        trackRect();
      };
      window.addEventListener("resize", onResize);
      onCleanup(() => {
        ro.disconnect();
        window.removeEventListener("resize", onResize);
      });
    });
    createEffect(on(visible, (v) => {
      t?.setVisible(v);
      if (v) t?.setBounds(bounds());
    }, { defer: true }));
    onCleanup(() => {
      gone = true;
      bridge.close(); // closes the transport: the webview goes, its storage stays
    });
  } else {
    // ---------------------------------------------------------- web
    let popup: Window | null = null;
    let poll: number | undefined;
    const attachFrame = () => {
      bridge.attach(new WebTransport("iframe", () => iframe?.contentWindow ?? null, origin, receive));
    };
    onMount(() => {
      attachFrame();
      const ro = new ResizeObserver(trackRect);
      ro.observe(body);
      onCleanup(() => ro.disconnect());
    });
    const popOut = () => {
      const w = Math.max(MIN_WIDTH, width());
      popup = window.open(url, `rupok-partner-${p.id}`, `popup=yes,width=${w},height=${Math.round(window.innerHeight * 0.9)}`);
      if (!popup) {
        setNotice("The browser blocked the window. Allow pop-ups for Rupok and try again.");
        return;
      }
      setPoppedOut(true);
      setPartnerConn("loading");
      bridge.attach(new WebTransport("popup", () => popup, origin, receive));
      clearInterval(poll);
      poll = window.setInterval(() => {
        if (popup && !popup.closed) return;
        clearInterval(poll);
        popup = null;
        setPoppedOut(false);
        setPartnerConn("loading");
        queueMicrotask(attachFrame);
      }, 1000);
    };
    onCleanup(() => {
      clearInterval(poll);
      try { popup?.close(); } catch { /* gone */ }
      bridge.close();
    });
    createEffect(on(shown, (v) => bridge.visibility(v), { defer: true }));
    Object.assign(webActions, { popOut });
  }
  if (isDesktop) createEffect(on(() => docked() && !modal(), (v) => bridge.visibility(v), { defer: true }));
  createEffect(on([docked, width, side, edges, drawer, settled], () => queueMicrotask(trackRect)));

  // Resize from the inner edge.
  const startResize = (e: PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = width();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const dir = side() === "left" ? -1 : 1;
    const move = (ev: PointerEvent) => setPartnerPrefs({ width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, w0 + dir * (x0 - ev.clientX))) });
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };

  const statusText = () => {
    if (poppedOut()) return "In its own window";
    switch (partnerConn()) {
      case "connected": return "Connected";
      case "loading": return "Connecting…";
      case "error": return "Not connected";
      default: return "";
    }
  };

  return (
    <>
    <Show when={docked() && drawer()}>
      <div class="partner-backdrop" onClick={() => setPanelHidden(true)} aria-hidden="true" />
    </Show>
    <aside
      ref={aside}
      class="partner-panel"
      classList={{ left: side() === "left", hidden: !docked(), drawer: drawer() }}
      style={{ width: `${width()}px`, top: `${drawer() ? 0 : edges()[0]}px`, bottom: `${drawer() ? 0 : edges()[1]}px` }}
      role={drawer() ? "dialog" : "complementary"}
      aria-modal={drawer() && docked() ? "true" : undefined}
      aria-label={`${p.name} panel`}
      aria-hidden={!docked()}
    >
      <div class="partner-resize" onPointerDown={startResize} role="separator" aria-orientation="vertical" aria-label={`Resize the ${p.name} panel`} />
      <header class="partner-head">
        <span class="partner-dot" classList={{ live: partnerConn() === "connected", bad: partnerConn() === "error" }} aria-hidden="true" />
        <div class="partner-titles">
          <div class="partner-name">{p.name}</div>
          <div class="partner-state">{notice() ?? statusText()}</div>
        </div>
        <Show when={partnerBadge().count > 0}>
          <span class="partner-badge" classList={{ alert: partnerBadge().tone === "alert" }} aria-label={`${partnerBadge().count} waiting`}>{partnerBadge().count}</span>
        </Show>
        <Show when={!isDesktop && !poppedOut()}>
          <button class="partner-btn" onClick={() => webActions.popOut?.()} title="Open in its own window (if the panel does not load here)" aria-label="Open in window">
            <Icon name="openLink" size={22} />
          </button>
        </Show>
        <button class="partner-btn" onClick={() => setPanelHidden(true)} title={`Hide ${p.name} (it stays connected)`} aria-label={`Hide ${p.name}`}>
          <Icon name="down" size={22} />
        </button>
        <button class="partner-btn" onClick={() => closePartnerPanel()} title={`Close ${p.name}`} aria-label={`Close ${p.name}`}>
          <Icon name="close" size={22} />
        </button>
      </header>
      <div class="partner-body" ref={body}>
        <Show when={!isDesktop && !poppedOut()} fallback={
          <div class="partner-placeholder">
            <Show when={poppedOut()} fallback={<span>{notice() ?? `Opening ${p.name}…`}</span>}>
              <span>{p.name} is open in its own window.</span>
            </Show>
          </div>
        }>
          <iframe
            ref={iframe}
            class="partner-frame"
            src={url}
            title={`${p.name} panel`}
            sandbox={IFRAME_SANDBOX}
            allow={IFRAME_ALLOW}
            referrerPolicy="origin"
          />
        </Show>
      </div>
    </aside>
    </>
  );
}

/** Web-only actions the title row calls (set by the mounted panel). */
const webActions: { popOut?: () => void } = {};

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "a page";
  }
}

/** The student's ink while they write (`ink.preview`), on the board, mapped
 * with the camera like the agent's pointer (LivePanel.tsx). */
function InkPreview() {
  const list = createMemo(() => Object.values(previews()).filter((pv) => pv.page === pageIndex()));
  return (
    <Show when={list().length}>
      <svg class="partner-ink-layer" aria-hidden="true">
        <For each={list()}>
          {(pv) => {
            const f = () => frameOf(pv.page);
            return (
              <path
                d={previewPath(pv.points, f(), camera())}
                stroke={pv.color}
                stroke-width={inkWidth(pv.size, f().w) * camera()[2]}
                fill="none"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            );
          }}
        </For>
      </svg>
    </Show>
  );
}

/** The quiet chips on the board edge: the partner's status, and who has the pen. */
function Chips() {
  const holder = () => {
    const h = penHolder();
    return h && h.partner === openPartner() ? h : null;
  };
  const name = () => partnerById(openPartner())?.name ?? "";
  return (
    <Show when={openPartner() && !isView() && (partnerStatus() || holder() || upNextShown())}>
      <div class="partner-chips" classList={{ left: partnerPrefs().side === "right" }} role="status" aria-live="polite">
        <UpNextChip />
        <Show when={partnerStatus()}>
          {(s) => (
            <span class="partner-chip" title={name()}>
              <span class="partner-chip-icon" data-icon={s().icon ?? "live"} aria-hidden="true" />
              {s().text}
            </span>
          )}
        </Show>
        <Show when={holder()}>
          {(h) => (
            <span class="partner-chip pen">
              <span aria-hidden="true">✎</span> {h().author} has the pen
              <button class="partner-chip-btn" onClick={() => setPenHolder(null)}>Take back</button>
            </span>
          )}
        </Show>
      </div>
    </Show>
  );
}

/** Up next (`panel.upNext`): dismissed until the partner sends different items. */
const [upNextDismissed, setUpNextDismissed] = createSignal("");
const upNextKey = () => JSON.stringify(upNext()?.items ?? null);
const upNextShown = () => !!upNext()?.items.length && upNext()!.partner === openPartner() && upNextDismissed() !== upNextKey();

/** "Up next · ICT · Ch-3 Loops · 8:00 PM · Open & start": one tap opens the
 * panel and tells it (`upNext.selected`); the panel opens the lesson. */
function UpNextChip() {
  const [more, setMore] = createSignal(false);
  // "in 12 min" moves on; never while the pen writes.
  const [now, setNow] = createSignal(Date.now());
  const tick = window.setInterval(() => {
    if (!penBusy(1000)) setNow(Date.now());
  }, 30000);
  onCleanup(() => clearInterval(tick));
  const items = () => upNext()?.items ?? [];
  const pick = (id: string) => {
    setMore(false);
    chooseUpNext(id);
  };
  return (
    <Show when={upNextShown()}>
      <div class="partner-upnext">
        <span class="partner-chip upnext">
          <button class="upnext-main" onClick={() => pick(items()[0].id)} title="Open the lesson and start the class">
            <span class="upnext-tag">Up next</span>
            <span class="upnext-title">{items()[0].title}</span>
            <Show when={items()[0].subtitle}><span class="upnext-sub">{items()[0].subtitle}</span></Show>
            <span class="upnext-when">{upNextWhen(items()[0].at, now())}</span>
            <span class="partner-chip-btn upnext-go">Open &amp; start</span>
          </button>
          <Show when={items().length > 1}>
            <button class="upnext-icon" onClick={() => setMore(!more())} aria-expanded={more()} aria-label={`${items().length - 1} more classes`}>
              +{items().length - 1}
            </button>
          </Show>
          <button class="upnext-icon" onClick={() => setUpNextDismissed(upNextKey())} aria-label="Hide Up next">
            <Icon name="close" size={18} />
          </button>
        </span>
        <Show when={more()}>
          <ul class="upnext-list" role="list">
            <For each={items().slice(1)}>
              {(it) => (
                <li>
                  <button onClick={() => pick(it.id)}>
                    <span class="upnext-title">{it.title}</span>
                    <Show when={it.subtitle}><span class="upnext-sub">{it.subtitle}</span></Show>
                    <span class="upnext-when">{upNextWhen(it.at, now())}</span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </div>
    </Show>
  );
}

export default function PartnerPanel() {
  const current = () => partnerById(openPartner());
  // Loaded in the background: the pill appears only when the panel has something to show.
  const peek = () => current() && panelHidden() && !isView() && (!panelBackground() || partnerBadge().count > 0);
  const show = () => {
    setPanelHidden(false);
    setPanelBackground(false);
  };
  // Rupok's own panel button while hidden: a pill with the badge.
  return (
    <>
      <Show when={current()} keyed>
        {(p) => <Panel partner={p} />}
      </Show>
      <Show when={peek()}>
        <button class="partner-peek" classList={{ left: partnerPrefs().side === "left" }} onClick={show} aria-label={`Show ${current()!.name}`}>
          <span class="partner-dot" classList={{ live: partnerConn() === "connected" }} aria-hidden="true" />
          {current()!.name}
          <Show when={partnerBadge().count > 0}>
            <span class="partner-badge" classList={{ alert: partnerBadge().tone === "alert" }}>{partnerBadge().count}</span>
          </Show>
        </button>
      </Show>
      <InkPreview />
      <Chips />
      <PickSpinner />
      <ConsentHost />
    </>
  );
}
