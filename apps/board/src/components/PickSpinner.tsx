// The name spinner (`board.pickAnimation`, spec/partner-panel.md): "pick a
// student at random" shown on the board, so the class and the stream see
// it. The partner picks; Rupok only shows the reel landing on `chosen`.
//
// Not saved, not undoable, not part of the lesson. It waits for the
// teacher's pen to rest, then animates ONE element's transform (the reel)
// with the Web Animations API, which runs on the compositor: no layout, no
// per-frame script. Flat Rupok design: a solid card, the mint accent on the
// landing slot, no gradients behind the text, no glow. Sized in viewport
// units so it reads on a 4K smartboard and on a phone watching the stream.

import { For, Show, createEffect, createSignal, on, onCleanup, onMount } from "solid-js";
import { pickRequest, setPickRequest } from "../partner";
import { partnerPrefs } from "../partner/prefs";
import { whenPenIdle } from "../partner/ink";
import { PICK_SPIN_MS, pickReel } from "../partner/protocol";
import { controller } from "../controller";
import { isView } from "../state";

/** How long the landed name stays before the card goes. */
const HOLD_MS = 2200;

interface Spin { reel: string[]; chosen: string; n: number }

export default function PickSpinner() {
  const [spin, setSpin] = createSignal<Spin | null>(null);
  createEffect(on(pickRequest, async (r) => {
    if (!r) {
      setSpin(null);
      return;
    }
    await whenPenIdle(150);
    if (pickRequest()?.n !== r.n) return; // replaced meanwhile
    setSpin({ reel: pickReel(r.names, r.chosen, 30, Math.floor(Math.random() * 1e6)), chosen: r.chosen, n: r.n });
  }));
  const done = (n: number) => {
    if (spin()?.n === n) setSpin(null);
    if (pickRequest()?.n === n) setPickRequest(null);
  };
  return (
    <Show when={isView() ? null : spin()} keyed>
      {(s) => <Reel spin={s} onDone={() => done(s.n)} />}
    </Show>
  );
}

function Reel(props: { spin: Spin; onDone: () => void }) {
  const [landed, setLanded] = createSignal(false);
  const [leaving, setLeaving] = createSignal(false);
  let strip!: HTMLDivElement;
  let anim: Animation | undefined;
  const timers: number[] = [];
  // Centre over the board, beside a docked class panel (a desktop panel is
  // a webview drawn above the page: never under it).
  const shift = () => {
    const inset = controller.partnerInset || 0;
    return partnerPrefs().side === "left" ? inset / 2 : -inset / 2;
  };
  onMount(() => {
    const first = strip.firstElementChild as HTMLElement | null;
    const row = first?.getBoundingClientRect().height || 120;
    const rows = props.spin.reel.length;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const land = () => {
      setLanded(true);
      timers.push(window.setTimeout(() => setLeaving(true), HOLD_MS));
      timers.push(window.setTimeout(props.onDone, HOLD_MS + 260));
    };
    if (reduce || typeof strip.animate !== "function") {
      strip.style.transform = `translateY(${-(rows - 1) * row}px)`;
      land();
      return;
    }
    anim = strip.animate(
      [{ transform: "translateY(0)" }, { transform: `translateY(${-(rows - 1) * row}px)` }],
      // Fast, then a long settle: the last few names tick past slowly.
      { duration: PICK_SPIN_MS, easing: "cubic-bezier(0.1, 0.7, 0.12, 1)", fill: "forwards" },
    );
    anim.onfinish = land;
  });
  onCleanup(() => {
    anim?.cancel();
    for (const t of timers) clearTimeout(t);
  });
  return (
    <div class="pick-layer" aria-live="assertive" role="status" style={{ transform: `translateX(${shift()}px)` }}>
      <div class="pick-card" classList={{ landed: landed(), leaving: leaving() }}>
        <div class="pick-head">{landed() ? "Picked" : "Picking a name…"}</div>
        <div class="pick-window">
          <div class="pick-slot" aria-hidden="true" />
          <div class="pick-strip" ref={strip} aria-hidden="true">
            <For each={props.spin.reel}>{(name) => <div class="pick-row">{name}</div>}</For>
          </div>
        </div>
        <span class="sr-only">{landed() ? `Picked ${props.spin.chosen}` : ""}</span>
      </div>
    </div>
  );
}
