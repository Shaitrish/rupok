// Settings → Touch & gestures: finger behaviour and the classroom gestures
// (gestures.ts, stored in `rupok.gestures` by gesturePrefs.ts).

import { BOARD_SIZES, describeScreen, device, touchScreen } from "../../boardSize";
import { setSetupOpen } from "../../components/settings/DeviceSetup";
import { closeSettings } from "../open";
import { DEFAULT_GESTURES, GESTURE_ACTIONS, type GestureConfig } from "../../gestures";
import { gestures, resetHints, setGestures } from "../../gesturePrefs";
import { prefs, setPrefs, showToast } from "../../state";
import { GestureCalibration } from "../../components/settings/GestureCalibration";
import { demo } from "../../components/settings/GestureDemo";
import { floatSteps } from "../../components/FloatSteps";
import { FLOAT_PLACES, FLOAT_STEPS, floatPlace } from "../../floatSteps";
import { pref } from "../bind";
import { type SettingDef, registerSettings } from "../registry";

/** get/set/default for one gesture setting. */
function g<K extends Exclude<keyof GestureConfig, "calibration">>(key: K) {
  return {
    get: () => gestures()[key] as any,
    set: (v: any) => setGestures({ [key]: v } as Partial<GestureConfig>),
    default: DEFAULT_GESTURES[key] as any,
  };
}
const palmOn = () => gestures().palmErase;
const swipeOn = () => gestures().swipe || gestures().flick;
const TAP_OPTIONS = GESTURE_ACTIONS.map(([value, label]) => ({ value, label }));

const defs: SettingDef[] = [
  {
    id: "touch.boardSize", category: "touch", order: 4, type: "select", label: "Board size",
    // A getter: the line follows what was detected.
    get description() {
      return `${describeScreen()} The AI sizes its writing to match.`;
    },
    keywords: ["screen size", "inch", "smartboard", "panel", "monitor", "font size", "text size", "back row", "readable", "বোর্ড", "আকার"],
    options: BOARD_SIZES.map(({ value, label }) => ({ value, label })),
    get: () => device.read().board || "auto",
    set: (v) => device.write({ board: v }),
    default: "auto",
  },
  {
    id: "touch.setup", category: "touch", order: 6, type: "action", label: "Set up this board",
    description: "Calibrate your palm eraser and teach Rupok your handwriting, as a new board starts.",
    keywords: ["setup", "first run", "welcome", "calibrate", "new board", "সেটআপ"],
    button: "Start", when: touchScreen,
    run: () => { closeSettings(); setSetupOpen(true); },
  },
  {
    id: "touch.fingers", category: "touch", order: 10, type: "segmented", label: "Finger touches",
    description: "Auto: a finger writes, but while you hold the pen, a resting hand only moves the board. Pan & zoom: only the pen writes; fingers move and zoom. Draw: fingers always write.",
    keywords: ["touch mode", "pan", "zoom", "palm rejection", "draw with finger", "আঙুল"],
    options: [{ value: "auto", label: "Auto" }, { value: "draw", label: "Draw" }, { value: "navigate", label: "Pan & zoom" }],
    demo: demo("write"), ...pref("touchMode"),
  },

  // Erase with fist or palm (the duster)
  {
    id: "touch.palmEraser", category: "touch", group: "Erase with fist or palm", order: 100, type: "toggle", label: "Erase with fist or palm",
    description: "Wipe with your fist or palm like a board duster, then lift your hand and keep writing: no trip to the eraser button. A thumb erases once it rubs back and forth. Ink only.",
    keywords: ["eraser", "duster", "palm eraser", "fist", "thumb", "hand", "rub", "wipe", "eraser not working", "ইরেজার", "ডাস্টার", "মুছুন", "হাত", "বুড়ো আঙুল"],
    demo: demo("duster"), ...g("palmErase"),
  },
  {
    id: "touch.calibrate", category: "touch", group: "Erase with fist or palm", order: 105, type: "section", label: "Calibrate my board",
    description: "Measure a finger, your thumb and your palm so the duster fits your board. Do this if your fist or palm doesn't erase, or a finger does.",
    keywords: ["calibration", "palm", "thumb", "duster", "touch size", "ক্যালিব্রেট"],
    component: GestureCalibration,
  },
  {
    id: "touch.palmSize", category: "touch", group: "Erase with fist or palm", order: 110, type: "slider", label: "Thumb and palm size",
    description: "How wide a touch must be to erase. Lower it if your fist doesn't erase; raise it if your finger erases when you wanted to write. Only on boards that report touch size.",
    keywords: ["palm", "thumb", "threshold", "contact size", "palm size"],
    min: 16, max: 160, step: 2, format: (v) => `${Math.round(v)} px`, enabled: palmOn,
    demo: demo("palmSize"), ...g("palmSize"),
  },
  {
    id: "touch.eraserScale", category: "touch", group: "Erase with fist or palm", order: 120, type: "slider", label: "Duster size",
    description: "The duster is as big as your hand; make it bigger to clear the board in fewer wipes, or smaller to rub out one word.",
    keywords: ["eraser", "duster", "palm", "scale", "eraser size"],
    min: 0.5, max: 2, step: 0.1, format: (v) => `${v.toFixed(1)}×`, enabled: palmOn,
    demo: demo("dusterSize"), ...g("eraserScale"),
  },
  {
    id: "touch.handCluster", category: "touch", group: "Erase with fist or palm", order: 130, type: "toggle", label: "Hand seen as several touches",
    description: "For boards that see a fist as several fingers: bunched fingers wiped across the board erase. Turn on if your fist only draws lines. Pinching to zoom never erases.",
    keywords: ["palm", "eraser", "hand detection", "cluster", "multi-touch"],
    enabled: palmOn, demo: demo("cluster"), ...g("handCluster"),
  },
  {
    id: "touch.thumbScrub", category: "touch", group: "Erase with fist or palm", order: 140, type: "toggle", label: "Fast rub with one touch",
    description: "Rub one finger fast back and forth to erase, like rubbing out with your thumb. For boards that can't tell a thumb from a finger; works when Finger touches is Pan & zoom.",
    keywords: ["eraser", "thumb", "thumb scrub", "rub", "scrub"],
    enabled: palmOn, demo: demo("scrub"), ...g("thumbScrub"),
  },

  // Slides
  {
    id: "touch.swipe", category: "touch", group: "Swipe between slides", order: 200, type: "toggle", label: "Swipe to change slides",
    description: "Flick your fingers left for the next slide, right to go back: change slides from the board, no clicker needed.",
    keywords: ["next slide", "previous", "page", "স্লাইড", "সোয়াইপ"],
    demo: demo("swipe"), ...g("swipe"),
  },
  {
    id: "touch.swipeFingers", category: "touch", group: "Swipe between slides", order: 210, type: "segmented", label: "Swipe fingers",
    description: "Choose 3 if you change slides by accident while zooming with two fingers.",
    keywords: ["swipe", "two fingers", "three fingers"],
    options: [{ value: "2", label: "2 fingers" }, { value: "3", label: "3 fingers" }],
    get: () => String(gestures().swipeFingers),
    set: (v) => setGestures({ swipeFingers: v === "3" ? 3 : 2 }),
    default: String(DEFAULT_GESTURES.swipeFingers),
    enabled: () => gestures().swipe,
  },
  {
    id: "touch.swipeAction", category: "touch", group: "Swipe between slides", order: 215, type: "segmented", label: "Swipe does",
    description: "Change slides, or undo with a swipe left and redo with a swipe right. The one-finger flick always changes slides.",
    keywords: ["swipe", "gesture", "undo", "redo", "next slide", "customise", "জেসচার", "সোয়াইপ"],
    options: [{ value: "slides", label: "Change slides" }, { value: "undo", label: "Undo and redo" }],
    enabled: () => gestures().swipe, ...g("swipeDoes"),
  },
  {
    id: "touch.flick", category: "touch", group: "Swipe between slides", order: 220, type: "toggle", label: "One-finger flick in Teach",
    description: "Flick one finger to change slides in Teach and the student view. Works when Finger touches is Pan & zoom, so a finger can't write by mistake.",
    keywords: ["swipe", "flick", "next slide"],
    demo: demo("flick"), ...g("flick"),
  },
  {
    id: "touch.swipeSensitivity", category: "touch", group: "Swipe between slides", order: 230, type: "slider", label: "Swipe sensitivity",
    description: "How far you must swipe (the dashed line). Strict if slides change when you only meant to move the board; Eager if your swipes are missed.",
    keywords: ["swipe", "strict", "eager"],
    min: 0, max: 1, step: 0.05, format: (s) => (s < 0.34 ? "Strict" : s > 0.66 ? "Eager" : "Normal"), enabled: swipeOn,
    demo: demo("sensitivity"), ...g("swipeSensitivity"),
  },

  // The floating Back and Next (components/FloatSteps.tsx)
  {
    id: "touch.floatSteps", category: "touch", group: "Floating Back and Next", order: 250, type: "toggle", label: "Floating Back and Next · ভাসমান আগে ও পরে বোতাম",
    description: "Two see-through buttons on the board while you teach, beside the dock's own. Tap for one step; drag them to any place your hand reaches.",
    keywords: ["next", "previous", "back", "float", "overlay", "arrows", "move", "smartboard", "clicker", "পরের", "আগের", "বোতাম", "ভাসমান", "স্লাইড"],
    get: () => floatSteps.read().on, set: (v) => floatSteps.write({ on: v }), default: FLOAT_STEPS.on,
  },
  {
    id: "touch.floatStepsPlace", category: "touch", group: "Floating Back and Next", order: 252, type: "segmented", label: "Where they are",
    description: "Or drag them on the board: the place is kept, also on another screen.",
    keywords: ["next", "previous", "position", "left", "right", "কোথায়"],
    options: [{ value: "left", label: "Left" }, { value: "right", label: "Right" }, { value: "own", label: "Where I put them" }],
    get: () => floatPlace(floatSteps.read()),
    set: (v) => { if (v === "left" || v === "right") floatSteps.write(FLOAT_PLACES[v]); },
    default: "right", enabled: () => floatSteps.read().on,
  },
  {
    id: "touch.floatStepsFill", category: "touch", group: "Floating Back and Next", order: 254, type: "slider", label: "How solid they are",
    description: "Lower shows more of the slide through them. The arrows stay clear, and a button turns solid while you press it.",
    keywords: ["opacity", "transparent", "see-through", "next", "previous", "স্বচ্ছ"],
    min: 0, max: 1, step: 0.05, format: (v) => `${Math.round(v * 100)}%`, enabled: () => floatSteps.read().on,
    get: () => floatSteps.read().fill, set: (v) => floatSteps.write({ fill: v }), default: FLOAT_STEPS.fill,
  },
  {
    id: "touch.floatStepsSize", category: "touch", group: "Floating Back and Next", order: 256, type: "slider", label: "Their size",
    description: "On an 86-inch board, 80 px is about 8 cm.",
    keywords: ["size", "big", "large", "next", "previous", "আকার"],
    min: 48, max: 144, step: 4, format: (v) => `${Math.round(v)} px`, enabled: () => floatSteps.read().on,
    get: () => floatSteps.read().size, set: (v) => floatSteps.write({ size: v }), default: FLOAT_STEPS.size,
  },

  // Taps
  {
    id: "touch.tapUndo", category: "touch", group: "Taps and holds", order: 300, type: "toggle", label: "Two-finger tap",
    description: "Tap with two fingers to undo a mistake without reaching for the toolbar (or pick another action below).", keywords: ["undo", "tap", "gesture", "আনডু", "ট্যাপ"],
    demo: demo("tap2"), ...g("tapUndo"),
  },
  {
    id: "touch.tap2Action", category: "touch", group: "Taps and holds", order: 305, type: "select", label: "Two-finger tap does",
    description: "What a two-finger tap does while you teach.",
    keywords: ["tap", "gesture", "shortcut", "customise", "undo", "eraser", "next slide", "new page", "জেসচার", "ট্যাপ"],
    options: TAP_OPTIONS, enabled: () => gestures().tapUndo, ...g("tap2"),
  },
  {
    id: "touch.tapRedo", category: "touch", group: "Taps and holds", order: 310, type: "toggle", label: "Three-finger tap",
    description: "Tap with three fingers to redo (or pick another action below).", keywords: ["redo", "tap", "gesture", "ট্যাপ"],
    demo: demo("tap3"), ...g("tapRedo"),
  },
  {
    id: "touch.tap3Action", category: "touch", group: "Taps and holds", order: 315, type: "select", label: "Three-finger tap does",
    description: "What a three-finger tap does while you teach.",
    keywords: ["tap", "gesture", "shortcut", "customise", "redo", "eraser", "next slide", "new page", "জেসচার", "ট্যাপ"],
    options: TAP_OPTIONS, enabled: () => gestures().tapRedo, ...g("tap3"),
  },
  {
    id: "touch.doubleTapFit", category: "touch", group: "Taps and holds", order: 320, type: "toggle", label: "Two-finger double-tap to fit",
    description: "Lost after zooming in? Double-tap with two fingers and the whole slide fits the screen again.", keywords: ["zoom", "fit", "reset view"],
    demo: demo("doubleTap"), ...g("doubleTapFit"),
  },
  {
    id: "touch.longPressDock", category: "touch", group: "Taps and holds", order: 330, type: "toggle", label: "Two-finger hold brings the dock",
    description: "Hold two fingers still and the toolbar comes to your hand, so a short teacher reaches it on a tall board.", keywords: ["dock", "summon", "toolbar", "ডক"],
    demo: demo("hold"), ...g("longPressDock"),
  },

  // Help
  {
    id: "touch.largeTargets", category: "touch", group: "Help", order: 400, type: "toggle", label: "Large touch targets",
    description: "Bigger buttons and handles, easier to hit with a finger on a big board. Also sets Button size to Large board.",
    keywords: ["accessibility", "big buttons", "smartboard", "বড়"],
    get: () => gestures().largeTargets,
    set: (v) => {
      setGestures({ largeTargets: v });
      if (v && prefs().density !== "large") setPrefs({ density: "large" });
    },
    default: DEFAULT_GESTURES.largeTargets, demo: demo("targets"),
  },
  {
    id: "touch.hints", category: "touch", group: "Help", order: 410, type: "toggle", label: "First-time hints",
    description: "A short note the first time each gesture works, so you know what just happened.", keywords: ["tips", "help", "onboarding"], demo: demo("hints"), ...g("hints"),
  },
  {
    id: "touch.showHintsAgain", category: "touch", group: "Help", order: 420, type: "action", label: "Show the hints again",
    description: "Every gesture hint shows once more.", keywords: ["tips", "reset hints"], button: "Show again",
    run: () => { resetHints(); showToast("Gesture hints will show again"); },
  },
];
registerSettings(defs);
