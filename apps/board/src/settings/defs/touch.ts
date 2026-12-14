// Settings → Touch & gestures: finger behaviour and the classroom gestures
// (gestures.ts, stored in `rupok.gestures` by gesturePrefs.ts).

import { DEFAULT_GESTURES, GESTURE_ACTIONS, type GestureConfig } from "../../gestures";
import { gestures, resetHints, setGestures } from "../../gesturePrefs";
import { prefs, setPrefs, showToast } from "../../state";
import { GestureCalibration } from "../../components/settings/GestureCalibration";
import { demo } from "../../components/settings/GestureDemo";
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
    id: "touch.fingers", category: "touch", order: 10, type: "segmented", label: "Finger touches",
    description: "Auto: a finger writes; while you write with the pen, touches pan. Pan & zoom: only the pen writes.",
    keywords: ["touch mode", "pan", "zoom", "palm rejection", "draw with finger", "আঙুল"],
    options: [{ value: "auto", label: "Auto" }, { value: "draw", label: "Draw" }, { value: "navigate", label: "Pan & zoom" }],
    demo: demo("write"), ...pref("touchMode"),
  },

  // Erase with fist or palm (the duster)
  {
    id: "touch.palmEraser", category: "touch", group: "Erase with fist or palm", order: 100, type: "toggle", label: "Erase with fist or palm",
    description: "Wipe the board with your fist, bunched fingers or your palm, like a board duster; lift your hand and you are back on the pen. A thumb erases once it rubs back and forth. Works in every mode. Ink only.",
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
    description: "A touch at least this wide erases once it rubs back and forth (a thumb); one twice this wide is a fist or palm and erases at once. On boards that report touch size. Lower it if your fist doesn't erase; raise it if a finger or a grab erases.",
    keywords: ["palm", "thumb", "threshold", "contact size", "palm size"],
    min: 16, max: 160, step: 2, format: (v) => `${Math.round(v)} px`, enabled: palmOn,
    ...g("palmSize"),
  },
  {
    id: "touch.eraserScale", category: "touch", group: "Erase with fist or palm", order: 120, type: "slider", label: "Duster size",
    description: "The duster follows the size of your hand on the board; this makes it bigger or smaller.",
    keywords: ["eraser", "duster", "palm", "scale", "eraser size"],
    min: 0.5, max: 2, step: 0.1, format: (v) => `${v.toFixed(1)}×`, enabled: palmOn,
    ...g("eraserScale"),
  },
  {
    id: "touch.handCluster", category: "touch", group: "Erase with fist or palm", order: 130, type: "toggle", label: "Hand seen as several touches",
    description: "Bunched fingers or a fist wiped across the board, or touches close together that rub there and back, count as a hand (boards that don't report touch size). Fingers that pinch or grab never erase.",
    keywords: ["palm", "eraser", "hand detection", "cluster", "multi-touch"],
    enabled: palmOn, ...g("handCluster"),
  },
  {
    id: "touch.thumbScrub", category: "touch", group: "Erase with fist or palm", order: 140, type: "toggle", label: "Fast rub with one touch",
    description: "When fingers don't draw (Finger touches: Pan & zoom), one touch rubbing fast back and forth erases. For boards that can't tell a thumb from a finger.",
    keywords: ["eraser", "thumb", "thumb scrub", "rub", "scrub"],
    enabled: palmOn, ...g("thumbScrub"),
  },

  // Slides
  {
    id: "touch.swipe", category: "touch", group: "Swipe between slides", order: 200, type: "toggle", label: "Swipe to change slides",
    description: "Flick fingers left for the next slide or step, right for the previous.",
    keywords: ["next slide", "previous", "page", "স্লাইড", "সোয়াইপ"],
    demo: demo("swipe"), ...g("swipe"),
  },
  {
    id: "touch.swipeFingers", category: "touch", group: "Swipe between slides", order: 210, type: "segmented", label: "Swipe fingers",
    description: "How many fingers a slide swipe takes.",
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
    description: "In Teach and the student view, when fingers don't draw (Finger touches: Pan & zoom).",
    keywords: ["swipe", "flick", "next slide"],
    demo: demo("flick"), ...g("flick"),
  },
  {
    id: "touch.swipeSensitivity", category: "touch", group: "Swipe between slides", order: 230, type: "slider", label: "Swipe sensitivity",
    description: "Strict needs a longer, faster swipe, so a quick pan never changes the slide.",
    keywords: ["swipe", "strict", "eager"],
    min: 0, max: 1, step: 0.05, format: (s) => (s < 0.34 ? "Strict" : s > 0.66 ? "Eager" : "Normal"), enabled: swipeOn,
    ...g("swipeSensitivity"),
  },

  // Taps
  {
    id: "touch.tapUndo", category: "touch", group: "Taps and holds", order: 300, type: "toggle", label: "Two-finger tap",
    description: "Tap the board with two fingers. Undo, unless you choose something else below.", keywords: ["undo", "tap", "gesture", "আনডু", "ট্যাপ"],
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
    description: "Tap the board with three fingers. Redo, unless you choose something else below.", keywords: ["redo", "tap", "gesture", "ট্যাপ"],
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
    description: "Fits the slide to the screen, like the 0 key.", keywords: ["zoom", "fit", "reset view"],
    demo: demo("doubleTap"), ...g("doubleTapFit"),
  },
  {
    id: "touch.longPressDock", category: "touch", group: "Taps and holds", order: 330, type: "toggle", label: "Two-finger hold brings the dock",
    description: "Hold two fingers still and the Smart Dock comes next to them.", keywords: ["dock", "summon", "toolbar", "ডক"],
    demo: demo("hold"), ...g("longPressDock"),
  },

  // Help
  {
    id: "touch.largeTargets", category: "touch", group: "Help", order: 400, type: "toggle", label: "Large touch targets",
    description: "Bigger buttons and handles for big boards. Also sets Button size to Large board.",
    keywords: ["accessibility", "big buttons", "smartboard", "বড়"],
    get: () => gestures().largeTargets,
    set: (v) => {
      setGestures({ largeTargets: v });
      if (v && prefs().density !== "large") setPrefs({ density: "large" });
    },
    default: DEFAULT_GESTURES.largeTargets,
  },
  {
    id: "touch.hints", category: "touch", group: "Help", order: 410, type: "toggle", label: "First-time hints",
    description: "A short hint the first time each gesture works.", keywords: ["tips", "help", "onboarding"], ...g("hints"),
  },
  {
    id: "touch.showHintsAgain", category: "touch", group: "Help", order: 420, type: "action", label: "Show the hints again",
    description: "Every gesture hint shows once more.", keywords: ["tips", "reset hints"], button: "Show again",
    run: () => { resetHints(); showToast("Gesture hints will show again"); },
  },
];
registerSettings(defs);
