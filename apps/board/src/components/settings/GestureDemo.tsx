// Settings → Touch & gestures: a small looping drawing left of a gesture's
// row: the fingers, and what they do. It follows the settings (how many
// fingers swipe, what a tap is set to). The motion is CSS only
// (settings.css, ".gd"); with reduced motion it is a still picture.

import { type Component, For, Show } from "solid-js";
import { gestures } from "../../gesturePrefs";
import type { GestureAction } from "../../gestures";
import type { IconName } from "../../icons.generated";
import { Icon } from "../Icon";

export type DemoKind =
  | "write" | "duster" | "swipe" | "flick" | "tap2" | "tap3" | "doubleTap" | "hold"
  | "dusterSize" | "cluster" | "scrub" | "palmSize" | "sensitivity" | "targets" | "hints";

const ACTION_ICON: Record<GestureAction, IconName> = {
  undo: "undo", redo: "redo", next: "next", prev: "prev", fit: "fullscreen", eraser: "eraser", newPage: "plus", dock: "hand",
};
/** Where the fingertips land (the drawing is 96 × 60). */
const TAPS: Record<2 | 3, [number, number][]> = { 2: [[24, 34], [38, 27]], 3: [[19, 35], [31, 26], [43, 33]] };
const HOLD: [number, number][] = [[38, 19], [52, 25]];
/** A finger, a thumb and a palm, as touch widths in board px. */
const CONTACTS: [number, number][] = [[16, 16], [40, 32], [72, 72]];
/** The bunched fingers of a hand seen as several touches. */
const CLUSTER: [number, number][] = [[-5, -6], [5, -7], [-6, 4], [5, 5]];
/** The ink: four strokes of equal length, so a finger at constant speed stays on its tip. */
const ZIGZAG = "M18 42 L36 20 L54 42 L72 20";

function GestureDemo(props: { kind: DemoKind }) {
  const k = props.kind; // one kind for the row's life
  const cfg = gestures;
  const undoSwipe = () => k === "swipe" && cfg().swipeDoes === "undo";
  const fingers = () => (k === "flick" ? [30] : cfg().swipeFingers === 3 ? [18, 30, 42] : [23, 37]);
  const badge = (): IconName | undefined =>
    k === "tap2" ? ACTION_ICON[cfg().tap2] : k === "tap3" ? ACTION_ICON[cfg().tap3] : k === "doubleTap" ? "fullscreen" : undoSwipe() ? "undo" : undefined;
  const wipe = ["write", "duster", "dusterSize", "cluster", "scrub"].includes(k);
  /** Where a swipe counts (the finger travels 68 → 28): strict needs a longer one. */
  const goal = () => 68 - (12 + (1 - cfg().swipeSensitivity) * 24);
  const ds = () => (k === "dusterSize" ? cfg().eraserScale : 1);
  /** What a touch this wide does: writes, erases when it rubs (≥ palmSize) or erases at once (≥ twice). */
  const role = (w: number) => (w >= 2 * cfg().palmSize ? "erase" : w >= cfg().palmSize ? "rub" : "write");
  return (
    // The swipe is drawn afresh when its settings change, so its parts stay in step.
    <Show when={k === "swipe" ? `${cfg().swipeFingers}${cfg().swipeDoes}` : "-"} keyed>
      {(_key) => (
        <div class="gd" data-kind={k} aria-hidden="true">
          <svg viewBox="0 0 96 60">
            <Show when={wipe}>
              <path class="gd-ink" d={ZIGZAG} pathLength="100" />
              <Show when={k === "write" || k === "scrub"}><circle class="gd-f" r="6" /></Show>
              <Show when={k === "duster" || k === "dusterSize"}>
                <rect class="gd-duster" x={-13 * ds()} y={-16 * ds()} width={26 * ds()} height={32 * ds()} rx={7 * ds()} />
              </Show>
              <Show when={k === "cluster"}>
                <g class="gd-duster gd-cluster"><For each={CLUSTER}>{([x, y]) => <circle class="gd-f" r="4" cx={x} cy={y} />}</For></g>
              </Show>
            </Show>
            <Show when={k === "palmSize"}>
              <For each={CONTACTS}>
                {([x, w]) => (
                  <>
                    <circle class="gd-contact" data-role={role(w)} r={w * 0.22 + 1} cx={x} cy="26" />
                    <text class="gd-cap" x={x} y="56">{role(w) === "write" ? "pen" : role(w) === "rub" ? "rub" : "erase"}</text>
                  </>
                )}
              </For>
            </Show>
            <Show when={k === "targets"}>
              <For each={cfg().largeTargets ? [22, 48, 74] : [30, 48, 66]}>
                {(x) => {
                  const r = () => (cfg().largeTargets ? 10 : 6);
                  return <rect class="gd-btn" x={x - r()} y={30 - r()} width={2 * r()} height={2 * r()} rx={r() / 2.5} />;
                }}
              </For>
              <circle class="gd-ring" r="6" cx="48" cy="30" />
              <circle class="gd-f" r="6" cx="48" cy="30" />
            </Show>
            <Show when={k === "swipe" || k === "flick" || k === "sensitivity"}>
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
              <Show when={k === "sensitivity"}>
                <line class="gd-goal" x1={goal()} x2={goal()} y1="6" y2="54" />
              </Show>
            </Show>
            <Show when={k === "hints"}>
              <g class="gd-hint">
                <rect x="20" y="42" width="56" height="14" rx="7" />
                <text x="48" y="52">Undo</text>
              </g>
            </Show>
            <Show when={k === "tap2" || k === "tap3" || k === "doubleTap" || k === "hold" || k === "hints"}>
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
