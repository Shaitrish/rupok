// Classroom touch gestures on the board (the recogniser is gestures.ts):
// connects it to the controller and draws its feedback — the duster under
// the fist or palm (sized to the contact, fading when the hand lifts), the
// edge arrow of a swipe with a short slide transition, and a one-time hint
// the first time each gesture fires.
// Mounted inside `.board`, next to the input layer.

import { Show, createEffect, createSignal, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { controller } from "../controller";
import * as inkSound from "../inkSound";
import { summonDock } from "../dock";
import {
  type FingerRole, GESTURE_ACTIONS, type GestureAction, type GestureConfig, type GestureHost, type GestureId, GestureRecognizer,
  attachGestures, cancelPointer,
} from "../gestures";
import { firstTime, gestures } from "../gesturePrefs";
import type { IconName } from "../icons.generated";
import { type Tool, isView, items, mode, pageIndex, pages, prefs, showToast, tool } from "../state";
import { Icon } from "./Icon";
import "../gestures.css";

/** What a tap is set to, in the hint's words. */
const does = (a: GestureAction) => GESTURE_ACTIONS.find(([id]) => id === a)![1].toLowerCase();

/** Hint text, icon, and the setting (settings/defs/touch.ts) that turns it off. */
const HINTS: Record<GestureId, { icon: IconName; text: (c: GestureConfig) => string; setting: string }> = {
  palm: { icon: "eraser", text: () => "Duster — wipe with your fist or palm to erase", setting: "touch.palmEraser" },
  swipe: {
    icon: "next", setting: "touch.swipe",
    text: (c) => `${c.swipeFingers}-finger swipe — ${c.swipeDoes === "undo" ? "undo (left) or redo (right)" : "next or previous slide"}`,
  },
  flick: { icon: "next", text: () => "Flick — next or previous slide", setting: "touch.flick" },
  tapUndo: { icon: "undo", text: (c) => `Two-finger tap — ${does(c.tap2)}`, setting: "touch.tapUndo" },
  tapRedo: { icon: "redo", text: (c) => `Three-finger tap — ${does(c.tap3)}`, setting: "touch.tapRedo" },
  doubleTapFit: { icon: "fullscreen", text: () => "Two-finger double-tap — fit the slide", setting: "touch.doubleTapFit" },
  longPressDock: { icon: "hand", text: () => "Two-finger hold — the dock comes to you", setting: "touch.longPressDock" },
};

/** How long the duster takes to fade after the hand lifts (gestures.css). */
const DUSTER_FADE_MS = 220;

export default function GestureLayer(props: { onSettings?: (section?: string) => void }) {
  let anchor!: HTMLDivElement;
  const [palm, setPalm] = createSignal<{ x: number; y: number; r: number; lift: boolean } | null>(null);
  const [swipe, setSwipe] = createSignal<{ dir: 1 | -1; progress: number; valid: boolean } | null>(null);
  const [landed, setLanded] = createSignal<{ dir: 1 | -1; label: string } | null>(null);
  const [hint, setHint] = createSignal<{ id: GestureId; text: string } | null>(null);
  let hintTimer: number | undefined;
  let landedTimer: number | undefined;
  let liftTimer: number | undefined;

  // Large touch targets: an attribute on <html>, the CSS does the rest.
  createEffect(() => {
    document.documentElement.dataset.touchTargets = gestures().largeTargets ? "large" : "normal";
  });

  const showHint = (id: GestureId) => {
    if (!gestures().hints || !firstTime(id)) return;
    setHint({ id, text: HINTS[id].text(gestures()) });
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => setHint(null), 5200);
  };

  onMount(() => {
    const root = anchor.parentElement as HTMLElement; // .board
    const input = root.querySelector(".input-layer") as HTMLElement;

    /** After a swipe: what is on screen now, and a short slide transition. */
    const navigate = (dir: 1 | -1) => {
      const before = pageIndex();
      if (dir === 1) controller.next();
      else controller.prev();
      requestAnimationFrame(() => {
        const i = pageIndex(), n = pages().length;
        let label: string;
        if (i !== before) {
          label = `Slide ${i + 1} / ${n}`;
          root.classList.remove("g-slide-next", "g-slide-prev");
          void root.offsetWidth; // restart the animation
          root.classList.add(dir === 1 ? "g-slide-next" : "g-slide-prev");
          window.setTimeout(() => root.classList.remove("g-slide-next", "g-slide-prev"), 320);
        } else {
          const stepped = [...items].find((it) => it.kind === "object" && (it.steps ?? 0) > 0);
          label = stepped && !isView() ? `Step ${stepped.step ?? 0} / ${stepped.steps}` : dir === 1 ? "Last slide" : "First slide";
        }
        setLanded({ dir, label });
        clearTimeout(landedTimer);
        landedTimer = window.setTimeout(() => setLanded(null), 1100);
      });
    };

    /** The tool the "Pen / eraser" tap goes back to. */
    let beforeEraser: Tool = "pen";

    const host: GestureHost = {
      oneFinger(): FingerRole {
        if (isView()) return "pan";
        const t = tool();
        if (t === "hand" || t === "interact") return "pan";
        if (t === "lasso") return "select";
        // The eraser tool: a finger rubs out, also on a pen-only board.
        if (t === "text" || t === "eraser") return "draw";
        // Auto: a finger writes (the engine holds it back while the pen is in use).
        return prefs().touchMode === "navigate" ? "pan" : "draw";
      },
      writing: () => !isView() && !["hand", "interact", "lasso"].includes(tool()),
      mode: () => mode(),
      canEdit: () => !isView() && !controller.board.read_only() && controller.board.replay_state().length === 0,
      cancel: (id) => cancelPointer(input, id),
      camera: () => Array.from(controller.board.camera()),
      setCamera: (c) => controller.board.set_camera(c[0], c[1], c[2]),
      erase: (x0, y0, x1, y1, r) => {
        inkSound.rub(x0, y0, x1, y1);
        return controller.board.area_erase(x0, y0, x1, y1, r);
      },
      eraseEnd: () => {
        inkSound.up(inkSound.DUSTER);
        return controller.board.area_erase_end();
      },
      act: (a, x, y) => {
        switch (a) {
          case "undo": controller.board.undo(); break;
          case "redo": controller.board.redo(); break;
          case "next": navigate(1); break;
          case "prev": navigate(-1); break;
          case "fit": controller.board.fit_page(); break;
          case "eraser":
            if (tool() === "eraser") controller.setTool(beforeEraser);
            else {
              beforeEraser = tool();
              controller.setTool("eraser");
            }
            break;
          case "newPage": controller.board.add_page_like(false); break;
          case "dock": {
            const r = root.getBoundingClientRect();
            if (!summonDock(x + r.left, y + r.top)) showToast("The Smart Dock is not shown in this mode");
            break;
          }
        }
      },
      feedback: (f) => {
        switch (f.kind) {
          case "palm":
            clearTimeout(liftTimer);
            setPalm({ x: f.x, y: f.y, r: f.r, lift: false });
            root.dataset.gesture = "palm";
            break;
          case "palm-end": {
            // The duster fades where the hand left the board.
            const p = palm();
            if (p) setPalm({ ...p, lift: true });
            clearTimeout(liftTimer);
            liftTimer = window.setTimeout(() => setPalm(null), DUSTER_FADE_MS);
            delete root.dataset.gesture;
            break;
          }
          case "swipe":
            setSwipe({ dir: f.dir, progress: f.progress, valid: f.valid });
            root.dataset.gesture = "swipe";
            break;
          case "swipe-end":
            setSwipe(null);
            delete root.dataset.gesture;
            break;
          case "fired":
            showHint(f.gesture);
            break;
        }
      },
      setTimer: (fn, ms) => window.setTimeout(fn, ms),
      clearTimer: (id) => clearTimeout(id as number),
    };
    const rec = new GestureRecognizer(host, gestures);
    const detach = attachGestures(root, input, rec);
    onCleanup(() => {
      detach();
      rec.reset();
      clearTimeout(hintTimer);
      clearTimeout(landedTimer);
      clearTimeout(liftTimer);
    });
  });

  return (
    <div ref={anchor} class="g-anchor">
      {/* The duster: a soft rounded block the width of what it rubs out
          (the erase is a circle of radius r; the block sits inside it). */}
      <Show when={palm()}>
        {(p) => (
          <div
            class="g-palm"
            classList={{ lift: p().lift }}
            aria-hidden="true"
            style={{
              left: `${p().x}px`, top: `${p().y}px`, width: `${p().r * 2}px`, height: `${p().r * 1.6}px`,
              "border-radius": `${p().r * 0.5}px`,
            }}
          />
        )}
      </Show>
      <Portal>
        <Show when={swipe()}>
          {(s) => (
            <div
              class="g-edge"
              classList={{ next: s().dir === 1, prev: s().dir === -1, ready: s().valid }}
              style={{ "--p": String(s().progress) }}
              aria-hidden="true"
            >
              <Icon name={gestures().swipeDoes === "undo" ? (s().dir === 1 ? "undo" : "redo") : s().dir === 1 ? "next" : "prev"} size={28} />
            </div>
          )}
        </Show>
        <Show when={landed()}>
          {(l) => (
            <div class="g-landed" classList={{ next: l().dir === 1, prev: l().dir === -1 }} role="status">
              {l().label}
            </div>
          )}
        </Show>
        <Show when={hint()}>
          {(h) => (
            <div class="g-hint surface" role="status">
              <Icon name={HINTS[h().id].icon} size={18} />
              <span>{h().text}</span>
              <span class="g-hint-sep" aria-hidden="true">·</span>
              <button
                class="g-hint-link"
                onClick={() => {
                  setHint(null);
                  props.onSettings?.(HINTS[h().id].setting);
                }}
              >
                turn off in Settings
              </button>
            </div>
          )}
        </Show>
      </Portal>
    </div>
  );
}
