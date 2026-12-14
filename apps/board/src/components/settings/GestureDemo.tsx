// Settings → Touch & gestures: a small looping drawing left of a gesture's
// row: the fingers, and what they do. It follows the settings (how many
// fingers swipe, what a tap is set to). The motion is CSS only
// (settings.css, ".gd"); with reduced motion it is a still picture.

import { type Component, For, Show } from "solid-js";
import { gestures } from "../../gesturePrefs";
import type { GestureAction } from "../../gestures";
import type { IconName } from "../../icons.generated";
import { Icon } from "../Icon";

export type DemoKind = "write" | "duster" | "swipe" | "flick" | "tap2" | "tap3" | "doubleTap" | "hold";

const ACTION_ICON: Record<GestureAction, IconName> = {
  undo: "undo", redo: "redo", next: "next", prev: "prev", fit: "fullscreen", eraser: "eraser", newPage: "plus", dock: "hand",
};
/** Where the fingertips land (the drawing is 96 × 60). */
const TAPS: Record<2 | 3, [number, number][]> = { 2: [[24, 34], [38, 27]], 3: [[19, 35], [31, 26], [43, 33]] };
const HOLD: [number, number][] = [[38, 19], [52, 25]];
/** The ink: four strokes of equal length, so a finger at constant speed stays on its tip. */
const ZIGZAG = "M18 42 L36 20 L54 42 L72 20";

function GestureDemo(props: { kind: DemoKind }) {
  const k = props.kind; // one kind for the row's life
  const cfg = gestures;
  const undoSwipe = () => k === "swipe" && cfg().swipeDoes === "undo";
  const fingers = () => (k === "flick" ? [30] : cfg().swipeFingers === 3 ? [18, 30, 42] : [23, 37]);
  const badge = (): IconName | undefined =>
    k === "tap2" ? ACTION_ICON[cfg().tap2] : k === "tap3" ? ACTION_ICON[cfg().tap3] : k === "doubleTap" ? "fullscreen" : undoSwipe() ? "undo" : undefined;
  return (
    // The swipe is drawn afresh when its settings change, so its parts stay in step.
    <Show when={k === "swipe" ? `${cfg().swipeFingers}${cfg().swipeDoes}` : "-"} keyed>
      {(_key) => (
        <div class="gd" data-kind={k} aria-hidden="true">
          <svg viewBox="0 0 96 60">
            <Show when={k === "write" || k === "duster"}>
              <path class="gd-ink" d={ZIGZAG} pathLength="100" />
              <Show when={k === "write"} fallback={<rect class="gd-duster" x="-13" y="-16" width="26" height="32" rx="7" />}>
                <circle class="gd-f" r="6" />
              </Show>
            </Show>
            <Show when={k === "swipe" || k === "flick"}>
              <Show when={!undoSwipe()}>
                <g class="gd-slides">
                  <For each={[20, 92]}>
                    {(x, i) => (
                      <>
                        <rect class="gd-slide" x={x} y="12" width="56" height="36" rx="5" />
                        <text class="gd-num" x={x + 28} y="35">{i() + 1}</text>
                      </>
                    )}
                  </For>
                </g>
              </Show>
              <For each={fingers()}>{(y) => <circle class="gd-f" r="6" cy={y} />}</For>
            </Show>
            <Show when={k === "tap2" || k === "tap3" || k === "doubleTap" || k === "hold"}>
              <For each={k === "hold" ? HOLD : TAPS[k === "tap3" ? 3 : 2]}>
                {([x, y]) => (
                  <>
                    <circle class="gd-ring" r="6" cx={x} cy={y} />
                    <circle class="gd-f" r="6" cx={x} cy={y} />
                  </>
                )}
              </For>
              <Show when={k === "hold"}>
                <g class="gd-dock">
                  <rect x="26" y="40" width="44" height="12" rx="6" />
                  <circle cx="38" cy="46" r="1.8" />
                  <circle cx="48" cy="46" r="1.8" />
                  <circle cx="58" cy="46" r="1.8" />
                </g>
              </Show>
            </Show>
          </svg>
          <Show when={badge()}>{(name) => <span class="gd-badge"><Icon name={name()} size={16} /></span>}</Show>
        </div>
      )}
    </Show>
  );
}

/** For a setting's `demo`. */
export const demo = (kind: DemoKind): Component => () => <GestureDemo kind={kind} />;
