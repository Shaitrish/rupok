// The floating Back and Next in Teach: extra buttons for a big board, where
// the dock is a walk away. Tap for one step (as the arrow keys), drag to move
// the pair. Rules and placement: floatSteps.ts.

import { For, Show, createSignal } from "solid-js";
import { APP_SLUG } from "../brand";
import { controller } from "../controller";
import { FLOAT_STEPS, type Press, placeAfter, pressDoes } from "../floatSteps";
import { gestures } from "../gesturePrefs";
import { jsonStore } from "../settings/bind";
import { items, mode, pageIndex, pages } from "../state";
import { penBusy } from "../wetInk";
import "./FloatSteps.css";

export const floatSteps = jsonStore(`${APP_SLUG}.floatSteps`, FLOAT_STEPS);

type Dir = "back" | "next";
const go = (d: Dir) => (d === "next" ? controller.next() : controller.prev());

export function FloatSteps() {
  let area!: HTMLDivElement, pair!: HTMLDivElement;
  const [drag, setDrag] = createSignal<{ x: number; y: number } | null>(null);
  const [down, setDown] = createSignal<Dir | null>(null);
  let press: (Press & { id: number; x: number; y: number; t: number }) | null = null;

  const stepped = () => items.filter((i) => i.kind === "object" && controller.objects.stepsOf(i) > 0);
  const atStart = () => pageIndex() === 0 && !stepped().some((o) => (o.step ?? 0) > 0);
  const atEnd = () => pageIndex() >= pages().length - 1 && !stepped().some((o) => (o.step ?? 0) < controller.objects.stepsOf(o));

  const at = () => drag() ?? floatSteps.read();
  const release = () => {
    press = null;
    setDrag(null);
    setDown(null);
  };
  /** The press so far, and what it is. */
  const follow = (e: PointerEvent) => {
    const p = press!;
    p.far = Math.max(p.far, Math.hypot(e.clientX - p.x, e.clientY - p.y));
    p.wide = Math.max(p.wide, e.width, e.height);
    p.ms = e.timeStamp - p.t;
    p.writing ||= penBusy();
    return pressDoes(p);
  };

  const onDown = (d: Dir, e: PointerEvent & { currentTarget: HTMLElement }) => {
    if (press || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press = {
      id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, touch: e.pointerType === "touch",
      // Twice a thumb's width is a palm, as for the duster (gestures.ts).
      far: 0, ms: 0, wide: Math.max(e.width, e.height), palm: 2 * gestures().palmSize, writing: penBusy(),
    };
    setDown(d);
  };
  const onMove = (e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    if (follow(e) !== "move") return setDrag(null);
    const from = floatSteps.read();
    setDrag({
      x: placeAfter(from.x, e.clientX - press.x, area.clientWidth - pair.offsetWidth),
      y: placeAfter(from.y, e.clientY - press.y, area.clientHeight - pair.offsetHeight),
    });
  };
  const onUp = (d: Dir, e: PointerEvent) => {
    if (press?.id !== e.pointerId) return;
    const does = follow(e), to = drag();
    release();
    if (does === "step") go(d);
    else if (does === "move" && to) floatSteps.write(to);
  };

  return (
    <Show when={mode() === "teach" && floatSteps.read().on}>
      <div
        ref={area}
        class="float-steps"
        style={{ "--x": at().x, "--y": at().y, "--fill": floatSteps.read().fill, "--fs": `${floatSteps.read().size}px` }}
      >
        <div ref={pair} class="fs-pair" classList={{ moving: !!drag() }} role="group" aria-label="Floating Back and Next">
          <For each={["back", "next"] as Dir[]}>
            {(d) => (
              <button
                class="fs-btn"
                classList={{ down: down() === d }}
                title={`${d === "next" ? "Next" : "Back"}  ·  drag to move`}
                aria-label={d === "next" ? "Next" : "Back"}
                // Not `disabled`: a disabled button could not be dragged.
                aria-disabled={d === "next" ? atEnd() : atStart()}
                onPointerDown={(e) => onDown(d, e)}
                onPointerMove={onMove}
                onPointerUp={(e) => onUp(d, e)}
                onPointerCancel={(e) => press?.id === e.pointerId && release()}
                // The keys stay with the board after a tap.
                onMouseDown={(e) => e.preventDefault()}
                onContextMenu={(e) => e.preventDefault()}
                // The keyboard and screen readers; a tap was handled above.
                onClick={(e) => e.detail === 0 && go(d)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={d === "next" ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} />
                  <path d={d === "next" ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} />
                </svg>
              </button>
            )}
          </For>
        </div>
      </div>
    </Show>
  );
}
