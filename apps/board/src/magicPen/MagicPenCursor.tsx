// The magic pen itself: a pen whose tip rides the stroke being drawn. While
// the model starts writing it waits (bobbing) where the drawing will go;
// between strokes it glides to the next one. Esc stops it (what is drawn stays).

import { For, Show, createEffect, onCleanup } from "solid-js";
import { camera, pageIndex } from "../state";
import { Icon } from "../components/Icon";
import { penBusy, penDoing, penHidden, penHome, penTip, setPenHidden } from "./state";
import "./magicPen.css";

export default function MagicPenCursor() {
  const stop = () => void import("./index").then((m) => m.stopMagicPen());
  createEffect(() => {
    if (!penBusy()) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
    };
    window.addEventListener("keydown", key);
    onCleanup(() => window.removeEventListener("keydown", key));
  });
  const at = () => {
    const p = penHome();
    if (!p || penHidden() || p.page !== pageIndex() + 1) return null;
    const [cx, cy, z] = camera();
    return { x: (p.x - cx) * z, y: (p.y - cy) * z };
  };
  return (
    <>
    {/* While it works, the teacher can always stop it (here, or with Esc), or
        put this away and let it work. */}
    <Show when={penBusy() && !penHidden()}>
      <div class="mp-stop surface" role="status">
        <span class="mp-stop-dot" aria-hidden="true" />{penDoing()}…
        <button type="button" class="mp-stop-btn" onClick={stop} title="Stop the magic pen  ·  Esc"><span class="mp-stop-sq" aria-hidden="true" />Stop</button>
        <button type="button" class="mp-stop-x" onClick={() => setPenHidden(true)} title="Hide this; the pen keeps working" aria-label="Hide"><Icon name="close" size={16} /></button>
      </div>
    </Show>
    <Show when={at()}>
      {(p) => (
        <div class="magic-pen-layer" aria-hidden="true">
          <div class="magic-pen" classList={{ drawing: !!penTip() }} style={{ transform: `translate(${p().x}px, ${p().y}px)` }}>
            {/* A fountain pen; its nib tip is at (0, 0) of the box: the ink comes out of it. */}
            <svg class="mp-pen" viewBox="0 0 64 64" width="56" height="56">
              <path d="M22 30 L44 8 Q48 4 52 8 L56 12 Q60 16 56 20 L34 42 Z" fill="var(--accent-9)" stroke="var(--mp-ink)" stroke-width="2.5" stroke-linejoin="round" />
              <path d="M41 11 L53 23" stroke="var(--mp-ink)" stroke-width="2.5" stroke-linecap="round" />
              <path d="M22 30 L34 42 L12 54 L4 60 L10 52 Z" fill="var(--mp-ink)" stroke="var(--mp-ink)" stroke-width="2" stroke-linejoin="round" />
              <path d="M5 59 L17 47" stroke="var(--accent-9)" stroke-width="1.6" stroke-linecap="round" />
              <circle cx="19" cy="45" r="1.8" fill="var(--accent-9)" />
            </svg>
            {/* Sparkles around the nib: they twinkle while it waits and trail while it draws. */}
            <For each={[0, 1, 2, 3]}>
              {(i) => (
                <svg class={`mp-spark s${i}`} viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
                  <path d="M5 0 L6 4 L10 5 L6 6 L5 10 L4 6 L0 5 L4 4 Z" />
                </svg>
              )}
            </For>
          </div>
        </div>
      )}
    </Show>
    </>
  );
}
