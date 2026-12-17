// Settings → Gestures: classroom touch gestures (gestures.ts) one by one,
// their sensitivity, large touch targets, and "Calibrate my board", which
// measures what the board reports for a finger and the wiping poses (the
// side of a fist, a flat hand) and picks the palm-eraser thresholds. Every
// gesture names its button or shortcut.

import { For, type JSX, Match, Show, Switch, createSignal, onCleanup, onMount } from "solid-js";
import { Portal } from "solid-js/web";
import { type GestureCalibration, type GestureConfig, type WipeReading, calibrate } from "../gestures";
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
  cancel: "Cancel",
  skip: "Skip this step",
  penNote: "Use your hand on the board. A pen or a mouse can't be measured.",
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
    verdict: {
      erases: "Erases while you write.",
      loose: "May erase. Keep your hand stiff and wipe in one smooth stroke.",
      finger: "Looks like one finger, so it writes instead of erasing.",
      none: "Your board didn't see it.",
    },
    both: "Wiping with either will erase while you write.",
    one: (who: string) => `Wipe with ${who} to erase while you write.`,
    neither: "Your board can't tell these from a finger yet. Use the Eraser button to erase, and send us the board report so we can tune Rupok for your board.",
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
  if (c.reportsSize && w.size >= palmSize) return "erases";
  if (w.contacts >= 2) return w.together ? "erases" : "loose";
  return "finger";
}

function seenAs(w: WipeReading, c: GestureCalibration, palmSize: number): string {
  if (!w.contacts) return CAL.result.nothing;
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

/** A line drawing of a pose, the part that touches the board in the accent. */
function PoseArt(props: { pose: WipePose | "thumb"; small?: boolean }) {
  return (
    <svg class="g-pose" classList={{ small: props.small }} viewBox="0 0 220 180" aria-hidden="true">
      <Switch>
        <Match when={props.pose === "fist"}>
          <g class="g-pose-move">
            <path class="fl" d="M4 50 100 70 96 124 8 112Z" />
            <path class="ol" d="M4 50 100 70M8 112 96 124" />
            <path class="ln" d="M100 70C110 60 126 58 142 60C158 62 168 70 170 82C177 90 177 102 170 108C177 116 176 128 166 134C156 141 136 142 120 140C106 139 98 134 96 124C92 106 92 86 100 70Z" />
            <path class="cr" d="M170 82C164 84 158 86 152 86M170 108C164 109 158 110 152 110" />
            <path class="ln" d="M104 90C120 82 146 84 160 90C167 94 165 103 156 103L110 105" />
            <path class="cr" d="M150 88C156 88 160 92 160 96" />
            <path class="on" d="M108 140C122 144 146 144 162 137" />
          </g>
          <path class="sf" d="M24 141H196" />
          <path class="mv" d="M44 164H176M54 154 44 164 54 174M166 154 176 164 166 174" />
        </Match>
        <Match when={props.pose === "hand"}>
          <g class="g-pose-move">
            <path class="ln soft" d="M88 146 86 112C76 108 62 98 54 88C46 80 52 68 62 72C70 76 78 84 84 88L83 39A9 9 0 0 1 101 39V62H103V29A9 9 0 0 1 121 29V62H123V37A9 9 0 0 1 141 37V64H143V55A9 9 0 0 1 161 55V100C161 116 156 126 150 132L148 146" />
          </g>
          <path class="mv" d="M44 164H176M54 154 44 164 54 174M166 154 176 164 166 174" />
        </Match>
        <Match when={props.pose === "thumb"}>
          <g class="g-pose-rub">
            <path class="ln" d="M74 4C72 30 66 50 66 72C66 96 76 112 96 116" />
            <path class="ln" d="M110 4C112 20 120 34 132 46C144 58 146 76 140 92C136 104 126 112 114 114" />
            <path class="cr" d="M138 60C130 62 124 66 120 72M142 84C134 84 126 88 122 94" />
            <path class="ln" d="M70 112C80 106 100 110 120 116L160 120C170 121 174 128 170 134C166 138 160 138 150 138H90C76 138 68 128 70 112Z" />
            <path class="cr" d="M152 122C160 122 164 126 164 131" />
            <path class="on" d="M90 139H160" />
          </g>
          <path class="sf" d="M24 141H196" />
          <path class="mv" d="M84 164H136M94 154 84 164 94 174M126 154 136 164 126 174" />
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

type CalStep = "finger" | WipePose | "thumb" | "result";
/** A wipe as it is measured; `travel` is the hand's path, `groupTravel` and
 * `slack` the path and the touches' disagreement while 2+ touches moved. */
type Wipe = WipeReading & { w: number; h: number; travel: number; groupTravel: number; slack: number };
const blankWipe = (): Wipe => ({ contacts: 0, size: 0, spread: 0, together: true, w: 0, h: 0, travel: 0, groupTravel: 0, slack: 0 });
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
  let fist: Wipe | null = null;
  let hand: Wipe | null = null;
  let wipe = blankWipe();
  let rubbed = 0;
  let raf = 0;

  const wiping = () => step() === "fist" || step() === "hand";
  const single = () => step() === "finger" || step() === "thumb";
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
    };
  /** Short JSON of the raw readings, for the founder to paste to us. */
  const boardReport = (cal: GestureCalibration, palmSize: number) =>
    JSON.stringify({
      rupok: "board-calibration", v: 1, at: new Date(cal.at).toISOString(),
      screen: { w: window.innerWidth, h: window.innerHeight, dpr: r1(window.devicePixelRatio || 1), touchPoints: navigator.maxTouchPoints },
      ua: navigator.userAgent,
      finger: { size: r1(finger.size), min: r1(finger.min), max: r1(finger.max), n: finger.n },
      fist: rawWipe(fist), hand: rawWipe(hand), thumb: thumb ? r1(thumb) : null,
      result: { reportsSize: cal.reportsSize, palmSize: Math.round(palmSize), contacts: cal.contacts, spread: cal.spread },
    });

  const finish = () => {
    // A skipped pose is kept with 0 touches: "your board didn't see it".
    const pose = (w: Wipe | null): WipeReading | undefined =>
      w ? { contacts: w.contacts, size: w.size, spread: w.spread, together: movedTogether(w) } : undefined;
    const r = calibrate({ size: finger.size }, { size: 0, contacts: 0, spread: 0 }, Date.now(), { size: thumb }, { fist: pose(fist), hand: pose(hand) });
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
      finish();
    } else if (step() === "thumb") {
      if (full()) thumb = median(samples);
      finish();
    }
  };
  const again = () => {
    finger = { size: 0, min: 0, max: 0, n: 0 };
    thumb = 0;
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
      if (step() === "thumb") rubbed += m;
      else wipe.travel += m;
      setProgress(Math.min(1, step() === "thumb" ? rubbed / THUMB_PATH : wipe.travel / wipeTarget()));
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
      return;
    }
    wipe.size = Math.max(wipe.size, s);
    wipe.w = Math.max(wipe.w, e.width || 0);
    wipe.h = Math.max(wipe.h, e.height || 0);
    wipe.contacts = Math.max(wipe.contacts, touches.size);
    let cx = 0, cy = 0;
    for (const t of touches.values()) { cx += t.x; cy += t.y; }
    cx /= touches.size || 1;
    cy /= touches.size || 1;
    for (const t of touches.values()) wipe.spread = Math.max(wipe.spread, Math.hypot(t.x - cx, t.y - cy));
    if (!full()) setLive(CAL.seeing(touches.size));
  };

  const down = (e: PointerEvent) => {
    if (step() === "result" || (e.target as Element).closest("button")) return;
    e.preventDefault();
    if (e.pointerType !== "touch") {
      setNote(CAL.penNote);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    if (single() && touches.size >= 1) {
      setNote(step() === "finger" ? CAL.finger.oneOnly : CAL.thumb.oneOnly);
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
    else setNote(step() === "thumb" ? CAL.thumb.keep : CAL.keepWiping);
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
  const words = () => (step() === "finger" ? CAL.finger : step() === "fist" ? CAL.fist : step() === "hand" ? CAL.hand : CAL.thumb);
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
              <span class="g-cal-kicker">{stepNo() ? CAL.step(stepNo()) : CAL.extra}</span>
              <Show when={stepNo()}>
                <span class="g-cal-dots" aria-hidden="true">
                  <For each={[1, 2, 3]}>{(n) => <i classList={{ on: n <= stepNo() }} />}</For>
                </span>
              </Show>
            </div>
            <div class="g-cal-instr">
              <Show when={step() !== "finger"}>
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
              <div class="g-cal-strip" classList={{ full: full(), rub: step() === "thumb" }} aria-hidden="true">
                <div class="g-cal-strip-fill" style={{ width: `${progress() * 100}%` }} />
                <span class="g-cal-strip-label">
                  <Arrow />
                  <span>{full() ? CAL.lift : step() === "thumb" ? CAL.rubStrip : CAL.strip}</span>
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
          </div>
        </Show>
      </div>
    </Portal>
  );
}
