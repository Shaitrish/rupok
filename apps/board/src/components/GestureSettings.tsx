// Settings → Gestures: classroom touch gestures (gestures.ts) one by one,
// their sensitivity, large touch targets, and "Calibrate my board", which
// measures what the board reports for a finger and the wiping poses (the
// side of a fist, a flat hand) and picks the palm-eraser thresholds. Every
// gesture names its button or shortcut.

import { For, type JSX, Match, Show, Switch, createSignal, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { type GestureCalibration, type GestureConfig, type WipeReading, calibrate, learnPenHand } from "../gestures";
import { gestures, resetGestures, resetHints, setGestures } from "../gesturePrefs";
import { prefs, setPrefs, showToast } from "../state";
import { Seg } from "./Dialogs";
import { Icon } from "./Icon";

type BoolKey = { [K in keyof GestureConfig]: GestureConfig[K] extends boolean ? K : never }[keyof GestureConfig];

function Toggle(props: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button class="g-toggle" role="switch" aria-checked={props.on} aria-label={props.label} onClick={() => props.onChange(!props.on)} />
  );
}

function Row(props: { k: BoolKey; title: string; children: JSX.Element; onChange?: (v: boolean) => void }) {
  const set = (v: boolean) => (props.onChange ? props.onChange(v) : setGestures({ [props.k]: v } as Partial<GestureConfig>));
  return (
    <div class="g-row">
      <div class="g-row-text">
        <span class="g-row-title">{props.title}</span>
        <span class="g-row-sub">{props.children}</span>
      </div>
      <Toggle on={gestures()[props.k]} label={props.title} onChange={set} />
    </div>
  );
}

const sensitivityLabel = (s: number) => (s < 0.34 ? "strict" : s > 0.66 ? "eager" : "normal");

export function GestureSettings() {
  const g = gestures;
  const [calibrating, setCalibrating] = createSignal(false);
  const cal = () => g().calibration;
  return (
    <>
      <div class="section-title" id="settings-gestures">Gestures</div>
      <div class="g-detect" role="status">
        <Icon name="hand" size={20} />
        <div class="grow">
          <Show when={cal()} fallback={<>{CAL.status.none}</>}>
            {(c) => {
              const d = () => describeCalibration(c(), g().palmSize);
              return <>{d().sees} <b>{d().summary}</b></>;
            }}
          </Show>
        </div>
        <button class="btn soft" onClick={() => setCalibrating(true)}>
          <Icon name="settings" /><span>Calibrate my board</span>
        </button>
      </div>

      <div class="g-list">
        <Row k="palmErase" title="Palm eraser">
          Rub with your palm, the side of your hand or a thumb, like a board duster. Ink only; objects and images stay. One rub is one undo step. Same as the Eraser tool <kbd>E</kbd>.
        </Row>
        <Show when={g().palmErase}>
          <div class="g-sub">
            <div class="field">
              <label for="g-palm">Palm size · {Math.round(g().palmSize)} px</label>
              <input id="g-palm" class="slider" type="range" min="16" max="160" step="2" value={g().palmSize} onInput={(e) => setGestures({ palmSize: Number(e.currentTarget.value) })} />
              <span class="hint">A touch at least this wide erases (on boards that report touch size).</span>
            </div>
            <div class="field">
              <label for="g-scale">Eraser size · {g().eraserScale.toFixed(1)}×</label>
              <input id="g-scale" class="slider" type="range" min="0.5" max="2" step="0.1" value={g().eraserScale} onInput={(e) => setGestures({ eraserScale: Number(e.currentTarget.value) })} />
              <span class="hint">The eraser follows the size of your hand on the board.</span>
            </div>
            <label class="check">
              <input type="checkbox" checked={g().handCluster} onChange={(e) => setGestures({ handCluster: e.currentTarget.checked })} />
              <span>Hand detection: 3 or more touches close together</span>
            </label>
            <label class="check">
              <input type="checkbox" checked={g().thumbScrub} onChange={(e) => setGestures({ thumbScrub: e.currentTarget.checked })} />
              <span>Thumb scrub: rub fast back and forth (when fingers don't draw)</span>
            </label>
          </div>
        </Show>

        <Row k="swipe" title="Swipe to change slides">
          Flick {g().swipeFingers} fingers left for the next slide or Smart Object step, right for the previous. Same as <kbd>→</kbd> <kbd>←</kbd>, Page Down / Up or the pager.
        </Row>
        <Row k="flick" title="One-finger flick in Teach">
          In Teach and the student view, when fingers don't draw (a pen board, or the Pan or Use objects tool). Never inside a Smart Object you are using.
        </Row>
        <Show when={g().swipe || g().flick}>
          <div class="g-sub">
            <div class="field">
              <label>Swipe fingers</label>
              <Seg value={String(g().swipeFingers) as "2" | "3"} options={[["2", "2 fingers"], ["3", "3 fingers"]] as const} onChange={(v) => setGestures({ swipeFingers: v === "3" ? 3 : 2 })} />
            </div>
            <div class="field">
              <label for="g-sens">Swipe sensitivity · {sensitivityLabel(g().swipeSensitivity)}</label>
              <input id="g-sens" class="slider" type="range" min="0" max="1" step="0.05" value={g().swipeSensitivity} onInput={(e) => setGestures({ swipeSensitivity: Number(e.currentTarget.value) })} />
              <span class="hint">Strict needs a longer, faster swipe, so a quick pan never changes the slide.</span>
            </div>
          </div>
        </Show>

        <Row k="tapUndo" title="Two-finger tap: undo">
          Same as Undo or <kbd>Ctrl Z</kbd>.
        </Row>
        <Row k="tapRedo" title="Three-finger tap: redo">
          Same as Redo or <kbd>Ctrl ⇧ Z</kbd>.
        </Row>
        <Row k="doubleTapFit" title="Two-finger double-tap: fit the slide">
          Same as <kbd>0</kbd>. A two-finger tap then waits a moment before it undoes.
        </Row>
        <Row k="longPressDock" title="Two-finger hold: bring the Smart Dock">
          Hold two fingers still for a moment and the dock comes next to them. You can also drag the dock by its grip.
        </Row>
        <Row
          k="largeTargets"
          title="Large touch targets"
          onChange={(v) => {
            setGestures({ largeTargets: v });
            if (v && prefs().density !== "large") setPrefs({ density: "large" });
          }}
        >
          Bigger buttons, switches and handles for big boards. Turning it on also sets Size to Large board.
        </Row>
        <Row k="hints" title="First-time hints">
          A short hint the first time each gesture works.{" "}
          <button class="g-hint-link" style={{ height: "auto", padding: "0 2px", "font-size": "12px" }} onClick={() => { resetHints(); showToast("Gesture hints will show again"); }}>
            Show them again
          </button>
        </Row>
      </div>
      <div class="actions">
        <button class="btn" onClick={() => { resetGestures(); showToast("Gestures reset to the defaults"); }}>
          <Icon name="restart" /><span class="label">Reset gestures</span>
        </button>
      </div>
      <Show when={calibrating()}>
        <Calibration onClose={() => setCalibrating(false)} />
      </Show>
    </>
  );
}

// ------------------------------------------------------------------ calibration

/** Every word the calibration shows, in one place (for a translation later). */
const CAL = {
  dialog: "Calibrate my board",
  step: (n: number) => `Step ${n} of 3`,
  extra: "One more, if you like",
  penExtra: "One more check",
  cancel: "Cancel",
  skip: "Skip this step",
  penNote: "Use your hand on the board. A pen or a mouse can't be measured.",
  mouseNote: "Your board sent that as a mouse, so it can't be measured. Skip this step, then send us the board report.",
  noPen: "I don't use a pen",
  finger: {
    title: "Touch with one finger",
    body: "Put one finger in the circle and hold it still until the circle fills up.",
    target: "Hold here",
    holding: "Hold still…",
    oneOnly: "Just one finger for now. Lift your hand and try again.",
    keep: "Keep your finger down until the circle is full.",
  },
  fist: {
    title: "Wipe with the side of your fist",
    body: "Make a fist. Press the little-finger side on the board, like a karate chop, and wipe it across the strip below.",
  },
  hand: {
    title: "Wipe with your flat hand",
    body: "Open your hand, press it flat on the board and wipe it across the strip below.",
  },
  thumb: {
    title: "Rub with your thumb",
    body: "Press your thumb flat in the strip and rub it back and forth, the way you rub out a word.",
    oneOnly: "Just your thumb for now. Lift your hand and try again.",
    keep: "Keep rubbing until the strip is full.",
  },
  pen: {
    title: "Write with your pen",
    body: "Your board takes your hand for a pen. Scribble in the strip with the pen you use on this board (not a finger), so Rupok learns the difference.",
    oneOnly: "Just the pen for now. Lift your hand and try again.",
    keep: "Keep scribbling until the strip is full.",
  },
  penStrip: "Scribble here",
  seeingPen: "Your board sees a pen",
  strip: "Wipe across here",
  rubStrip: "Rub here",
  seeing: (n: number) => (n === 1 ? "Your board sees 1 touch" : `Your board sees ${n} touches`),
  lift: "Got it. Lift your hand.",
  keepWiping: "Good. Keep wiping until the strip is full.",
  result: {
    kicker: "All done",
    title: "Your board is calibrated",
    fist: "Side of your fist",
    hand: "Flat hand",
    fistIn: "the side of your fist",
    handIn: "your flat hand",
    sees: (parts: string[]) => `Your board sees ${parts.join(" and ")}.`,
    as: (who: string, seen: string) => `${who} as ${seen}`,
    nothing: "no touch at all",
    oneTouch: "1 touch",
    oneWide: "1 wide touch",
    touches: (n: number) => `${n} touches`,
    asPen: "a pen",
    asEraser: "the eraser end of a pen",
    verdict: {
      erases: "Erases while you write.",
      loose: "May erase. Keep your hand stiff and wipe in one smooth stroke.",
      finger: "Looks like one finger, so it writes instead of erasing.",
      pen: "Looks like your pen, so it writes instead of erasing.",
      none: "Your board didn't see it.",
    },
    both: "Wiping with either will erase while you write.",
    one: (who: string) => `Wipe with ${who} to erase while you write.`,
    neither: "Your board can't tell these from a finger yet. Use the Eraser button to erase, and send us the board report so we can tune Rupok for your board.",
    anyPen: "On this board, anything that arrives as a pen erases. If you get a new pen, calibrate again.",
    windows: "Does Windows show the desktop or other windows when you wipe? In Windows Settings → Bluetooth & devices → Touch, turn off “Three- and four-finger touch gestures”.",
    thumbErases: "Your thumb erases too, when you rub it back and forth.",
    thumbFinger: "Your thumb looks like a finger to your board, so rub with your fist or hand instead.",
    checkThumb: "Check my thumb too",
    again: "Start again",
    copy: "Copy board report",
    copyHint: "Paste the report in a message to the Rupok team. It helps us tune Rupok for your board.",
    copied: "Board report copied. Paste it in a message to us.",
    copyFailed: "Couldn't copy. Open Details and select the report.",
    details: "Details",
    finish: "Done",
  },
  status: {
    none: "Not calibrated yet. On most boards, wiping with the side of your fist or a flat hand erases. Calibrate to check yours.",
    old: "Calibrated with an older check. Calibrate again to test the side of your fist and your flat hand.",
  },
};

type WipePose = "fist" | "hand";
type Verdict = keyof typeof CAL.result.verdict;

/** What a wiping pose will do on this board (see GestureRecognizer: a wide
 * touch, or 2+ touches close together moving as one, is the duster). */
function poseVerdict(w: WipeReading | undefined, c: GestureCalibration, palmSize: number): Verdict {
  if (!w || !w.contacts) return "none";
  if (w.pen === "eraser" || (w.pen && c.penHand)) return "erases";
  if (w.pen) return w.contacts >= 2 && w.together ? "loose" : "pen";
  if (c.reportsSize && w.size >= palmSize) return "erases";
  if (w.contacts >= 2) return w.together ? "erases" : "loose";
  return "finger";
}

function seenAs(w: WipeReading, c: GestureCalibration, palmSize: number): string {
  if (!w.contacts) return CAL.result.nothing;
  if (w.pen && w.contacts === 1) return w.pen === "eraser" ? CAL.result.asEraser : CAL.result.asPen;
  if (w.contacts > 1) return CAL.result.touches(w.contacts);
  return c.reportsSize && w.size >= palmSize ? CAL.result.oneWide : CAL.result.oneTouch;
}

/** A calibration in plain words: what the board sees, and how to erase. */
export function describeCalibration(c: GestureCalibration, palmSize: number) {
  const poses = (["fist", "hand"] as const)
    .filter((k) => c[k])
    .map((k) => ({ k, w: c[k]!, verdict: poseVerdict(c[k], c, palmSize) }));
  if (!poses.length) return { sees: "", summary: CAL.status.old, poses };
  const who = (k: WipePose) => (k === "fist" ? CAL.result.fistIn : CAL.result.handIn);
  const sees = CAL.result.sees(poses.map((p) => CAL.result.as(who(p.k), seenAs(p.w, c, palmSize))));
  const erasing = poses.filter((p) => p.verdict === "erases");
  const summary = !erasing.length
    ? CAL.result.neither
    : erasing.length === poses.length && poses.length > 1
      ? CAL.result.both
      : CAL.result.one(who(erasing[0].k));
  return { sees, summary, poses };
}

/** A pose, wiping along a lane; the part that touches the board in the accent.
 * Hands: Twemoji (CC BY 4.0, © Twitter and contributors), recomposed. */
function PoseArt(props: { pose: WipePose | "thumb"; small?: boolean }) {
  return (
    <svg class="g-pose" classList={{ small: props.small }} viewBox="0 0 220 180" aria-hidden="true">
      <Switch>
        <Match when={props.pose === "fist"}>
          <rect class="lane" x="4" y="104" width="212" height="56" rx="28" />
          <path class="mv" d="M24 124l-8 8 8 8M196 124l8 8-8 8" />
          <g class="g-pose-move">
            <g transform="translate(38 24) scale(3.9)">
              <ellipse class="on" cx="20.5" cy="26" rx="13" ry="4.2" />
              <path fill="#ffdc5d" d="M27.718 6.183c-3.217.844-10.943 3.114-12.782 3.907c-4.244 1.829-7.507 5.306-7.448 9.206c.064 4.219 1.768 6.944 7.888 8.048c6.201 1.119 10.241 1.437 12.626 1.79c3.452.511 4.322-4.596.671-5.05c0 0 3.171-.447 5.121-.664c2.301-.256 2.475-2.106 1.975-4.578c-.511-2.525-2.294-6.897-3.193-9.142c-1.143-2.859-2.3-4.189-4.858-3.517"/>
              <path fill="#ef9645" d="M30.982 27.094s.301-2.733-2.365-3.005c-1.566-.16-3.676-.418-4.475-.511c-1.374-.16-1.662-1.343-1.311-2.365c.347-1.009 2.493-6.297 3.005-7.64c.38-.997 1.364-.659 1.726.064c.669 1.337 1.828 3.845 1.982 4.251c.349.924-.735 1.566-1.247.639c-.346-.627-1.63-3.644-1.63-3.644s-2.397 5.786-2.653 6.521c-.223.64.064 1.023.703 1.119s3.485.441 4.347.575c1.439.224 2.526 1.663 1.918 3.996"/>
              <path fill="#ef9645" d="M28.425 17.601s-1.023.448-1.822.735c-.799.288-.511 1.406.32 1.183c.831-.224 2.174-.575 2.174-.575zm3.516-8.151c-.389-.829-1.311-.352-1.087.32s3.612 8.758 3.932 9.589s.831.639.575-.224c-.255-.863-2.94-8.662-3.42-9.685"/>
              <path fill="#ef9645" d="M26.667 14.884c.391 1.397-.054 3.091-.441 3.834l2.436-.891z"/>
              <path fill="#ffdc5d" d="M14.862 10.158c-3.218 1.04-7.684 1.139-11.595.772C1.247 10.741 0 10.733 0 12.366V22.97c0 1.99.728 1.969 2.872 1.683c3.267-.435 5.129-1.227 8.248 1.347c2.176 1.797 9.799-17.798 3.742-15.842"/>
            </g>
          </g>
        </Match>
        <Match when={props.pose === "hand"}>
          <rect class="lane" x="4" y="40" width="212" height="104" rx="30" />
          <path class="mv" d="M24 84l-8 8 8 8M196 84l8 8-8 8" />
          <g class="g-pose-move">
            <g transform="translate(43 18) scale(3.9)">
              <path class="edge" d="M15.5 2.965a2.5 2.5 0 0 1 2.5 2.5v.005L20.5.465a2.5 2.5 0 0 1 2.5 2.5V4.25l2.5-1.535a2.5 2.5 0 0 1 2.5 2.5V8.75L29 18H15.458zM4.625 16.219c1.381-.611 3.354.208 4.75 2.188c.917 1.3 1.187 3.151 2.391 3.344c.46.073 1.234-.313 1.234-1.397V4.5s0-2 2-2s2 2 2 2v11.633c0-.029 1-.064 1-.082V2s0-2 2-2s2 2 2 2v14.053c0 .017 1 .041 1 .069V4.25s0-2 2-2s2 2 2 2v12.638c0 .118 1 .251 1 .398V8.75s0-2 2-2s2 2 2 2V24c0 6.627-5.373 12-12 12c-4.775 0-8.06-2.598-9.896-5.292C8.547 28.423 8.096 26.051 8 25.334c0 0-.123-1.479-1.156-2.865a58 58 0 0 0-3.125-3.866c-.317-.359-.625-1.707.906-2.384" />
              <path fill="#ef9645" d="M15.5 2.965a2.5 2.5 0 0 1 2.5 2.5v.005L20.5.465a2.5 2.5 0 0 1 2.5 2.5V4.25l2.5-1.535a2.5 2.5 0 0 1 2.5 2.5V8.75L29 18H15.458z"/>
              <path fill="#ffdc5d" d="M4.625 16.219c1.381-.611 3.354.208 4.75 2.188c.917 1.3 1.187 3.151 2.391 3.344c.46.073 1.234-.313 1.234-1.397V4.5s0-2 2-2s2 2 2 2v11.633c0-.029 1-.064 1-.082V2s0-2 2-2s2 2 2 2v14.053c0 .017 1 .041 1 .069V4.25s0-2 2-2s2 2 2 2v12.638c0 .118 1 .251 1 .398V8.75s0-2 2-2s2 2 2 2V24c0 6.627-5.373 12-12 12c-4.775 0-8.06-2.598-9.896-5.292C8.547 28.423 8.096 26.051 8 25.334c0 0-.123-1.479-1.156-2.865a58 58 0 0 0-3.125-3.866c-.317-.359-.625-1.707.906-2.384"/>
            </g>
          </g>
        </Match>
        <Match when={props.pose === "thumb"}>
          <rect class="lane" x="4" y="104" width="212" height="56" rx="28" />
          <path class="mv" d="M24 124l-8 8 8 8M196 124l8 8-8 8" />
          <g class="g-pose-rub">
            <g transform="translate(28 20) scale(3.9)">
              <ellipse class="on" cx="30" cy="27" rx="9" ry="4.4" />
              <g transform="translate(36 4) scale(-1 1) rotate(-95 18 18)">
                <path fill="#ffdb5e" d="M34.956 17.916c0-.503-.12-.975-.321-1.404c-1.341-4.326-7.619-4.01-16.549-4.221c-1.493-.035-.639-1.798-.115-5.668c.341-2.517-1.282-6.382-4.01-6.382c-4.498 0-.171 3.548-4.148 12.322c-2.125 4.688-6.875 2.062-6.875 6.771v10.719c0 1.833.18 3.595 2.758 3.885C8.195 34.219 7.633 36 11.238 36h18.044a3.337 3.337 0 0 0 3.333-3.334c0-.762-.267-1.456-.698-2.018c1.02-.571 1.72-1.649 1.72-2.899c0-.76-.266-1.454-.696-2.015c1.023-.57 1.725-1.649 1.725-2.901c0-.909-.368-1.733-.961-2.336a3.31 3.31 0 0 0 1.251-2.581"/>
                <path fill="#ee9547" d="M23.02 21.249h8.604c1.17 0 2.268-.626 2.866-1.633a.876.876 0 0 0-1.506-.892a1.59 1.59 0 0 1-1.361.775h-8.81c-.873 0-1.583-.71-1.583-1.583s.71-1.583 1.583-1.583H28.7a.875.875 0 0 0 0-1.75h-5.888a3.337 3.337 0 0 0-3.333 3.333c0 1.025.475 1.932 1.205 2.544a3.32 3.32 0 0 0-.998 2.373c0 1.028.478 1.938 1.212 2.549a3.318 3.318 0 0 0 .419 5.08a3.3 3.3 0 0 0-.852 2.204a3.337 3.337 0 0 0 3.333 3.333h5.484a3.35 3.35 0 0 0 2.867-1.632a.875.875 0 0 0-1.504-.894a1.6 1.6 0 0 1-1.363.776h-5.484c-.873 0-1.583-.71-1.583-1.583s.71-1.583 1.583-1.583h6.506a3.35 3.35 0 0 0 2.867-1.633a.875.875 0 1 0-1.504-.894a1.57 1.57 0 0 1-1.363.777h-7.063a1.585 1.585 0 0 1 0-3.167h8.091a3.35 3.35 0 0 0 2.867-1.632a.875.875 0 0 0-1.504-.894a1.57 1.57 0 0 1-1.363.776H23.02a1.585 1.585 0 0 1 0-3.167"/>
              </g>
            </g>
          </g>
        </Match>
      </Switch>
    </svg>
  );
}

const Arrow = (props: { flip?: boolean }) => (
  <svg class="g-cal-arrow" classList={{ flip: props.flip }} viewBox="0 0 48 24" aria-hidden="true">
    <path d="M44 12H4M14 2 4 12l10 10" />
  </svg>
);

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // The desktop webview may refuse the async clipboard: the old way.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

const FINGER_MS = 900;
/** Thumb rubbing path (px, back and forth together) that fills the strip. */
const THUMB_PATH = 400;
/** The hand's centre travels this far, over all strokes, to fill the strip. */
const wipeTarget = () => Math.max(300, window.innerWidth * 0.4);

type CalStep = "finger" | WipePose | "pen" | "thumb" | "result";
/** What arrived as a pen during a wipe. */
interface PenStats { n: number; eraser: number; sizes: number[]; pMin: number; pMax: number; buttons: number }
/** A wipe as it is measured; `travel` is the hand's path, `groupTravel` and
 * `slack` the path and the touches' disagreement while 2+ touches moved. */
type Wipe = Omit<WipeReading, "pen"> & { w: number; h: number; travel: number; groupTravel: number; slack: number; pens: PenStats | null; mouse: number };
const blankWipe = (): Wipe => ({ contacts: 0, size: 0, spread: 0, together: true, w: 0, h: 0, travel: 0, groupTravel: 0, slack: 0, pens: null, mouse: 0 });
/** How the hand arrived, when (part of) it was a pen. */
const penOf = (w: Wipe | null): WipeReading["pen"] => (!w?.pens ? undefined : w.pens.eraser * 2 > w.pens.n ? "eraser" : "pen");
/** The touches moved as one: each step of each touch close to their mean. */
const movedTogether = (w: Wipe) => w.contacts < 2 || (w.groupTravel >= 40 && w.slack <= w.groupTravel * 0.6);
const r1 = (v: number) => Math.round(v * 10) / 10;

/** "Calibrate my board": one finger held still, then the side of a fist and
 * a flat hand wiped across a strip (and a thumb rubbed, if the teacher
 * likes). The board's reported touches and contact sizes (PointerEvent
 * width/height) pick the thresholds; the result is said in plain words, and
 * the raw readings can be copied as a board report. */
export function Calibration(props: { onClose: () => void }) {
  const [step, setStep] = createSignal<CalStep>("finger");
  const [progress, setProgress] = createSignal(0);
  const [full, setFull] = createSignal(false);
  const [note, setNote] = createSignal("");
  const [live, setLive] = createSignal("");
  const [result, setResult] = createSignal<{ cal: GestureCalibration; palmSize: number; message: string; report: string } | null>(null);
  const touches = new Map<number, { x: number; y: number }>();
  let prev = new Map<number, { x: number; y: number }>();
  let samples: number[] = [];
  let since = 0;
  let finger = { size: 0, min: 0, max: 0, n: 0 };
  let thumb = 0;
  /** The teacher's own pen: null, they use none; undefined, not measured. */
  let pen: { type: "pen" | "touch"; size: number } | null | undefined;
  let penType: "pen" | "touch" = "touch";
  let fist: Wipe | null = null;
  let hand: Wipe | null = null;
  let wipe = blankWipe();
  let rubbed = 0;
  let raf = 0;

  const wiping = () => step() === "fist" || step() === "hand";
  /** Rubbed back and forth with one thing: the thumb, the pen. */
  const rubbing = () => step() === "thumb" || step() === "pen";
  const single = () => step() === "finger" || rubbing();
  const sizeOf = (e: PointerEvent) => Math.max(e.width || 0, e.height || 0);
  const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0);

  const reset = () => {
    touches.clear();
    prev = new Map();
    samples = [];
    wipe = blankWipe();
    rubbed = 0;
    setProgress(0);
    setFull(false);
    setNote("");
    setLive("");
  };
  const go = (s: CalStep) => {
    reset();
    setStep(s);
  };

  const rawWipe = (w: Wipe | null) =>
    w && {
      contacts: w.contacts, size: r1(w.size), w: r1(w.w), h: r1(w.h), spread: Math.round(w.spread), together: movedTogether(w),
      travel: Math.round(w.travel), groupTravel: Math.round(w.groupTravel), slack: Math.round(w.slack),
      ...(w.pens ? { pen: { n: w.pens.n, eraser: w.pens.eraser, size: r1(median(w.pens.sizes)), pMin: r1(w.pens.pMin), pMax: r1(w.pens.pMax), buttons: w.pens.buttons } } : {}),
      ...(w.mouse ? { mouse: w.mouse } : {}),
    };
  /** Short JSON of the raw readings, for the founder to paste to us. */
  const boardReport = (cal: GestureCalibration, palmSize: number) =>
    JSON.stringify({
      rupok: "board-calibration", v: 2, at: new Date(cal.at).toISOString(),
      screen: { w: window.innerWidth, h: window.innerHeight, dpr: r1(window.devicePixelRatio || 1), touchPoints: navigator.maxTouchPoints },
      ua: navigator.userAgent,
      finger: { size: r1(finger.size), min: r1(finger.min), max: r1(finger.max), n: finger.n },
      fist: rawWipe(fist), hand: rawWipe(hand), thumb: thumb ? r1(thumb) : null, pen: pen === undefined ? "not measured" : pen,
      result: { reportsSize: cal.reportsSize, palmSize: Math.round(palmSize), contacts: cal.contacts, spread: cal.spread, penHand: cal.penHand ?? null },
    });

  const finish = () => {
    // A skipped pose is kept with 0 touches: "your board didn't see it".
    const pose = (w: Wipe | null): WipeReading | undefined =>
      w ? { contacts: w.contacts, size: w.size, spread: w.spread, together: movedTogether(w), ...(penOf(w) ? { pen: penOf(w) } : {}) } : undefined;
    const penHand = learnPenHand([fist, hand].filter((w) => penOf(w) === "pen").map((w) => median(w!.pens!.sizes)), pen);
    const r = calibrate({ size: finger.size }, { size: 0, contacts: 0, spread: 0 }, Date.now(), { size: thumb }, { fist: pose(fist), hand: pose(hand), penHand });
    setGestures(r.patch);
    const cal = r.patch.calibration!;
    const palmSize = r.patch.palmSize ?? gestures().palmSize;
    setResult({ cal, palmSize, message: r.message, report: boardReport(cal, palmSize) });
    go("result");
  };
  /** The strip is full (or skipped): keep the wipe and move on. */
  const endStep = () => {
    if (step() === "fist") {
      fist = wipe;
      go("hand");
    } else if (step() === "hand") {
      hand = wipe;
      // The hand came as a plain pen: how does the real one look?
      if (penOf(fist) === "pen" || penOf(hand) === "pen") go("pen");
      else finish();
    } else if (step() === "pen") {
      pen = full() ? { type: penType, size: median(samples) } : undefined;
      finish();
    } else if (step() === "thumb") {
      if (full()) thumb = median(samples);
      finish();
    }
  };
  const again = () => {
    finger = { size: 0, min: 0, max: 0, n: 0 };
    thumb = 0;
    pen = undefined;
    fist = null;
    hand = null;
    setResult(null);
    go("finger");
  };

  /** How far the touches moved since the last frame, as one (their mean). */
  const moved = () => {
    const d: [number, number][] = [];
    for (const [id, p] of touches) {
      const q = prev.get(id);
      if (q) d.push([p.x - q.x, p.y - q.y]);
    }
    prev = new Map(touches);
    if (!d.length) return 0;
    let mx = 0, my = 0;
    for (const [x, y] of d) { mx += x; my += y; }
    mx /= d.length;
    my /= d.length;
    const m = Math.hypot(mx, my);
    if (d.length >= 2 && wiping()) {
      wipe.groupTravel += m;
      wipe.slack += Math.max(...d.map(([x, y]) => Math.hypot(x - mx, y - my)));
    }
    return m;
  };

  const tick = () => {
    raf = 0;
    if (!touches.size || step() === "result") return;
    if (step() === "finger") {
      const held = performance.now() - since;
      setProgress(Math.min(1, held / FINGER_MS));
      if (held >= FINGER_MS && touches.size === 1) {
        const s = [...samples].sort((a, b) => a - b);
        finger = { size: median(s), min: s[0] ?? 0, max: s[s.length - 1] ?? 0, n: s.length };
        go("fist");
        return;
      }
    } else {
      const m = moved();
      if (rubbing()) rubbed += m;
      else wipe.travel += m;
      setProgress(Math.min(1, rubbing() ? rubbed / THUMB_PATH : wipe.travel / wipeTarget()));
      if (progress() >= 1 && !full()) {
        setFull(true);
        setLive("");
      }
    }
    raf = requestAnimationFrame(tick);
  };

  const record = (e: PointerEvent) => {
    const s = sizeOf(e);
    if (single()) {
      samples.push(s);
      penType = e.pointerType === "pen" ? "pen" : "touch";
      return;
    }
    if (e.pointerType === "pen") {
      const p = (wipe.pens ??= { n: 0, eraser: 0, sizes: [], pMin: 1, pMax: 0, buttons: 0 });
      p.n++;
      if (e.button === 5 || e.buttons & 32) p.eraser++;
      p.sizes.push(s);
      p.pMin = Math.min(p.pMin, e.pressure);
      p.pMax = Math.max(p.pMax, e.pressure);
      p.buttons |= e.buttons;
    } else {
      wipe.size = Math.max(wipe.size, s);
      wipe.w = Math.max(wipe.w, e.width || 0);
      wipe.h = Math.max(wipe.h, e.height || 0);
    }
    wipe.contacts = Math.max(wipe.contacts, touches.size);
    let cx = 0, cy = 0;
    for (const t of touches.values()) { cx += t.x; cy += t.y; }
    cx /= touches.size || 1;
    cy /= touches.size || 1;
    for (const t of touches.values()) wipe.spread = Math.max(wipe.spread, Math.hypot(t.x - cx, t.y - cy));
    if (!full()) setLive(e.pointerType === "pen" && touches.size === 1 ? CAL.seeingPen : CAL.seeing(touches.size));
  };

  const down = (e: PointerEvent) => {
    if (step() === "result" || (e.target as Element).closest("button")) return;
    e.preventDefault();
    // Some boards send a fist as a pen: measured like a touch.
    if (e.pointerType !== "touch" && !(e.pointerType === "pen" && (wiping() || step() === "pen"))) {
      if (wiping()) wipe.mouse++;
      setNote(wiping() ? CAL.mouseNote : CAL.penNote);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    if (single() && touches.size >= 1) {
      setNote(CAL[step() as "finger" | "thumb" | "pen"].oneOnly);
      touches.clear();
      prev = new Map();
      samples = [];
      rubbed = 0;
      setProgress(0);
      setLive("");
      return;
    }
    if (!touches.size) since = performance.now();
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setNote("");
    if (step() === "finger") setLive(CAL.finger.holding);
    record(e);
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const move = (e: PointerEvent) => {
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    record(e);
  };
  const up = (e: PointerEvent) => {
    if (!touches.delete(e.pointerId)) return;
    prev.delete(e.pointerId);
    if (touches.size || step() === "result") return;
    if (step() === "finger") {
      samples = [];
      setProgress(0);
      setLive("");
      setNote(CAL.finger.keep);
    } else if (full()) endStep();
    else setNote(step() === "thumb" ? CAL.thumb.keep : step() === "pen" ? CAL.pen.keep : CAL.keepWiping);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      props.onClose();
    }
  };
  onMount(() => window.addEventListener("keydown", key, true));
  onCleanup(() => {
    window.removeEventListener("keydown", key, true);
    if (raf) cancelAnimationFrame(raf);
  });

  const copyReport = async () => {
    const r = result();
    if (r) showToast((await copyText(r.report)) ? CAL.result.copied : CAL.result.copyFailed, 4000);
  };

  const stepNo = () => (step() === "finger" ? 1 : step() === "fist" ? 2 : step() === "hand" ? 3 : 0);
  const words = () => (step() === "finger" ? CAL.finger : step() === "fist" ? CAL.fist : step() === "hand" ? CAL.hand : step() === "pen" ? CAL.pen : CAL.thumb);
  const R = 108;
  const C = 2 * Math.PI * R;

  const Result = () => {
    const r = result()!;
    const d = describeCalibration(r.cal, r.palmSize);
    const thumbErases = r.cal.reportsSize && !!r.cal.thumb && r.cal.thumb >= r.palmSize;
    return (
      <div class="g-cal-card">
        <span class="g-cal-kicker">{CAL.result.kicker}</span>
        <h2>{CAL.result.title}</h2>
        <p class="g-cal-lead" role="status">{d.sees} <b>{d.summary}</b></p>
        <div class="g-cal-poses">
          <For each={d.poses}>
            {(p) => (
              <div class="g-cal-pose" classList={{ ok: p.verdict === "erases" }}>
                <PoseArt pose={p.k} small />
                <div>
                  <b>{p.k === "fist" ? CAL.result.fist : CAL.result.hand}</b>
                  <span>{seenAs(p.w, r.cal, r.palmSize)}. {CAL.result.verdict[p.verdict]}</span>
                </div>
              </div>
            )}
          </For>
        </div>
        <Show when={r.cal.thumb}>
          <p>{thumbErases ? CAL.result.thumbErases : CAL.result.thumbFinger}</p>
        </Show>
        <Show when={r.cal.penHand?.by === "any"}>
          <p>{CAL.result.anyPen}</p>
        </Show>
        <Show when={/Windows/.test(navigator.userAgent)}>
          <p>{CAL.result.windows}</p>
        </Show>
        <div class="g-cal-actions">
          <button class="btn solid g-cal-btn" onClick={props.onClose}>{CAL.result.finish}</button>
          <Show when={r.cal.reportsSize && !r.cal.thumb}>
            <button class="btn soft g-cal-btn" onClick={() => go("thumb")}>{CAL.result.checkThumb}</button>
          </Show>
          <button class="btn g-cal-btn" onClick={again}>
            <Icon name="restart" /><span>{CAL.result.again}</span>
          </button>
        </div>
        <div class="g-cal-report">
          <button class="btn soft g-cal-btn" onClick={copyReport}>
            <Icon name="duplicate" /><span>{CAL.result.copy}</span>
          </button>
          <span>{CAL.result.copyHint}</span>
        </div>
        <details class="g-cal-details">
          <summary>{CAL.result.details}</summary>
          <p>{r.message}</p>
          <pre>{r.report}</pre>
        </details>
      </div>
    );
  };

  return (
    <Portal>
      <div
        class="g-cal"
        classList={{ done: step() === "result" }}
        role="dialog"
        aria-modal="true"
        aria-label={CAL.dialog}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
      >
        <Show when={step() !== "result"} fallback={<Result />}>
          <div class="g-cal-card">
            <div class="g-cal-progress">
              <span class="g-cal-kicker">{stepNo() ? CAL.step(stepNo()) : step() === "pen" ? CAL.penExtra : CAL.extra}</span>
              <Show when={stepNo()}>
                <span class="g-cal-dots" aria-hidden="true">
                  <For each={[1, 2, 3]}>{(n) => <i classList={{ on: n <= stepNo() }} />}</For>
                </span>
              </Show>
            </div>
            <div class="g-cal-instr">
              <Show when={step() !== "finger" && step() !== "pen"}>
                <PoseArt pose={step() as WipePose | "thumb"} />
              </Show>
              <div class="g-cal-words">
                <h2>{words().title}</h2>
                <p>{words().body}</p>
              </div>
            </div>
          </div>
          <Show
            when={step() === "finger"}
            fallback={
              <div class="g-cal-strip" classList={{ full: full(), rub: rubbing() }} aria-hidden="true">
                <div class="g-cal-strip-fill" style={{ width: `${progress() * 100}%` }} />
                <span class="g-cal-strip-label">
                  <Arrow />
                  <span>{full() ? CAL.lift : step() === "thumb" ? CAL.rubStrip : step() === "pen" ? CAL.penStrip : CAL.strip}</span>
                  <Arrow flip />
                </span>
              </div>
            }
          >
            <div class="g-cal-target" aria-hidden="true">
              <svg class="ring" viewBox="0 0 240 240">
                <circle class="ring-track" cx="120" cy="120" r={R} />
                <circle class="ring-fill" cx="120" cy="120" r={R} stroke-dasharray={String(C)} stroke-dashoffset={String(C * (1 - progress()))} />
              </svg>
              <span class="g-cal-target-label">
                <Icon name="interact" size={64} />
                <span>{CAL.finger.target}</span>
              </span>
            </div>
          </Show>
          <div class="g-cal-read" classList={{ warn: !!note() }} aria-live="polite">{note() || live()}</div>
          <div class="g-cal-actions">
            <button class="btn g-cal-btn" onClick={props.onClose}>{CAL.cancel}</button>
            <Show when={step() !== "finger"}>
              <button class="btn soft g-cal-btn" onClick={endStep}>{CAL.skip}</button>
            </Show>
            <Show when={step() === "pen"}>
              <button class="btn soft g-cal-btn" onClick={() => { pen = null; finish(); }}>{CAL.noPen}</button>
            </Show>
          </div>
        </Show>
      </div>
    </Portal>
  );
}
