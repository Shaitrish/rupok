// Settings → Pen & ink (writing feel and Smart ink).

import { type SmartShapes, prefs, setPrefs } from "../../state";
import { controller } from "../../controller";
import { pref } from "../bind";
import { registerSettings } from "../registry";
import { setCalibrateOpen } from "../../solve/state";
import { penDemo } from "../../components/settings/PenDemo";

registerSettings([
  {
    id: "pen.pressure", category: "pen", order: 10, type: "slider", label: "Pen pressure",
    description: "Soft: a light touch already writes thick. Firm: lines stay thin until you press hard. Try Firm if all your writing looks bold.",
    keywords: ["stylus", "pressure curve", "চাপ", "কলম"],
    min: 0.3, max: 2, step: 0.05, format: (v) => (v < 0.8 ? "Soft" : v > 1.2 ? "Firm" : "Normal"),
    demo: penDemo("pressure"), ...pref("pressure"),
  },
  {
    id: "pen.smoothing", category: "pen", order: 20, type: "slider", label: "Smoothing",
    description: "Steadies wobbly lines. Turn it up if your smartboard makes lines shaky; keep it low for sharp corners and small handwriting.",
    keywords: ["stabilizer", "shaky", "jitter", "smooth", "মসৃণ"],
    min: 0, max: 1, step: 0.05, format: (v) => `${Math.round(v * 100)}%`,
    demo: penDemo("smoothing"), ...pref("smoothing"),
  },
  {
    id: "pen.hand", category: "pen", order: 30, type: "segmented", label: "Writing hand",
    description: "Menus open on the other side, so your arm never covers them while you write. Left-handed teachers pick Left.",
    keywords: ["left-handed", "right-handed", "handedness", "বাম হাত", "ডান হাত"],
    options: [{ value: "right", label: "Right" }, { value: "left", label: "Left" }],
    demo: penDemo("hand"), ...pref("hand"),
  },
  {
    id: "pen.inkSounds", category: "pen", group: "Sound", order: 40, type: "toggle", label: "Writing sounds",
    description: "Hear the board as you write, like a real classroom: recorded chalk, marker, pencil and pen sounds, and the duster rubbing. Louder when you write faster or press harder, silent the moment the pen lifts. Off by default.",
    keywords: ["sound", "audio", "chalk", "scratch", "effects", "noise", "শব্দ", "চক"],
    ...pref("inkSounds"),
  },
  {
    id: "pen.inkSoundVoice", category: "pen", group: "Sound", order: 42, type: "select", label: "Pen sound",
    description: "Match the pen: chalk sounds like chalk, a marker like a marker, the pen like a stylus on glass. Or pick one sound for every pen. The duster always rubs.",
    keywords: ["pen sound", "stylus", "chalk", "marker", "pencil", "sound", "শব্দ", "চক", "কলম"],
    options: [{ value: "auto", label: "Match the pen" }, { value: "stylus", label: "Stylus on glass" }, { value: "chalk", label: "Chalk" }, { value: "marker", label: "Marker" }, { value: "pencil", label: "Pencil" }],
    enabled: () => prefs().inkSounds,
    ...pref("inkSoundVoice"),
  },
  {
    id: "pen.inkVolume", category: "pen", group: "Sound", order: 45, type: "slider", label: "Sound volume",
    description: "How loud the writing sounds are.",
    keywords: ["volume", "loud", "quiet", "sound", "শব্দ"],
    min: 0.1, max: 1, step: 0.05, format: (v) => `${Math.round(v * 100)}%`,
    enabled: () => prefs().inkSounds,
    ...pref("inkVolume"),
  },
  {
    id: "pen.eraserMode", category: "pen", group: "Eraser and page", order: 60, type: "segmented", label: "Eraser",
    description: "Rub out: only the part you wipe, like a duster (fix one letter). Whole strokes: any line you touch goes at once (clear a drawing fast). Everything: text and pictures too. Your fist or palm always erases ink only.",
    keywords: ["eraser", "duster", "partial", "pixel", "whole stroke", "rub", "erase text", "erase object", "erase picture", "everything", "ইরেজার", "ডাস্টার", "মুছুন", "লেখা মুছুন", "সব মুছুন"],
    options: [{ value: "partial", label: "Rub out (duster)" }, { value: "stroke", label: "Whole strokes" }, { value: "all", label: "Everything" }],
    demo: penDemo("eraser"), ...pref("eraserMode"),
  },
  {
    id: "pen.keepInkOnPage", category: "pen", group: "Eraser and page", order: 70, type: "toggle", label: "Keep ink on the page",
    description: "On slides, writing stops at the slide's edge, so a slip of the pen never lands outside it. Infinite pages have no edge.",
    keywords: ["clip", "outside", "edge", "margin", "canvas", "slide", "পৃষ্ঠা", "বাইরে"],
    demo: penDemo("keepInk"), ...pref("keepInkOnPage"),
  },
  {
    id: "pen.smartShapes", category: "pen", group: "Smart ink", order: 110, type: "segmented", label: "Smart shapes",
    description: "Your rough circles, boxes, lines and arrows become neat ones: when you lift the pen, or only when you hold it still at the end. Handwriting stays as written; Undo brings your drawing back.",
    keywords: ["shape recognition", "snap", "auto shapes", "hold to snap", "আকৃতি", "smart ink"],
    options: [{ value: "off", label: "Off" }, { value: "auto", label: "On lift" }, { value: "hold", label: "Hold to snap" }],
    get: () => prefs().smartShapes,
    set: (v) => {
      const s = v as SmartShapes;
      setPrefs(s === "off" ? { smartShapes: s } : { smartShapes: s, smartLast: s });
      controller.applyPrefs();
    },
    default: "off", demo: penDemo("smartShapes"),
  },
  {
    id: "pen.scratchOut", category: "pen", group: "Smart ink", order: 120, type: "toggle", label: "Scratch out to erase",
    description: "Scribble a quick zig-zag over a wrong word to erase it, without picking up the eraser. Needs Smart shapes on.",
    keywords: ["eraser", "scribble", "delete", "মুছুন", "ইরেজার"],
    enabled: () => prefs().smartShapes !== "off",
    demo: penDemo("scratch"), ...pref("scratchOut"),
  },
  ...(
    [
      ["smartGraphs", "Graphs", "Draw a big + or L and it becomes x/y axes; a curve over them gets its equation. For teaching y = x² without a ruler.", ["axes", "graph", "curve", "equation", "plot", "অক্ষ", "লেখচিত্র", "সমীকরণ"]],
      ["smartFlowchart", "Flowcharts", "Ovals, boxes and slanted boxes snap neat, and arrows stay joined when you move a box. For algorithm flowcharts in ICT.", ["flowchart", "connector", "arrow", "terminator", "ফ্লোচার্ট", "তীর"]],
      ["smartGates", "Logic gates", "Sketch a gate shape and it becomes a clean AND, OR, NOT, NAND, NOR or XOR gate. For digital logic in ICT.", ["and", "or", "not", "xor", "nand", "nor", "logic", "ICT", "লজিক গেট"]],
      ["smartNumberLine", "Number lines", "Draw a long line with tick marks and the numbers appear, 0 in the middle. For integers and inequalities.", ["number line", "ticks", "integers", "সংখ্যারেখা"]],
      ["smartGeometry", "Angles and lines", "Draw an arc in a corner and its angle in degrees appears; lines snap parallel or at right angles. For geometry.", ["angle", "degrees", "right angle", "parallel", "perpendicular", "কোণ", "সমান্তরাল", "লম্ব"]],
      ["smartTables", "Tables and Venn diagrams", "Lines across a box make a neat table; two overlapping circles become a Venn diagram. For sets and quick tables.", ["table", "grid", "venn", "sets", "সারণি", "ভেনচিত্র"]],
      ["smartScience", "Circuits and chemistry", "Rough resistors, cells, bulbs, switches, benzene rings and ⇌ become clean symbols. For physics and chemistry; off by default, since these marks mean other things in other subjects.", ["circuit", "resistor", "battery", "cell", "bulb", "switch", "benzene", "equilibrium", "বর্তনী", "রোধ", "বেনজিন"]],
    ] as const
  ).map(([key, label, description, keywords], i) => ({
    id: `pen.${key}`, category: "pen" as const, group: "Smart ink", order: 130 + i * 10, type: "toggle" as const,
    label, description, keywords: [...keywords],
    enabled: () => prefs().smartShapes !== "off",
    demo: penDemo(key), ...pref(key),
  })),
  {
    id: "pen.smartRepeat", category: "pen", group: "Smart ink", order: 210, type: "toggle", label: "Smart repeat",
    description: "Draw the same thing two or three times (waves on a line, tick marks, circles in a row, lines across a box) and a faint copy shows how it carries on. Tap it, or Fill, to draw it; keep writing and it fades. Your ink never changes by itself. Off by default.",
    keywords: ["repeat", "pattern", "continue", "autocomplete", "columns", "ticks", "wave", "পুনরাবৃত্তি", "প্যাটার্ন"],
    ...pref("smartRepeat"),
  },
  {
    id: "pen.teachHandwriting", category: "pen", group: "Smart ink", order: 220, type: "action",
    label: "Teach Rupok my handwriting",
    description: "Write each digit, letter and sign once so your maths is read better (Solve this also writes in your hand). Kept on this device.",
    keywords: ["calibrate", "calibration", "train", "my handwriting", "হাতের লেখা", "শেখান"],
    button: "Start", icon: "pen",
    run: () => {
      void import("../../solve").then((m) => m.initSolve());
      setCalibrateOpen(true);
    },
  },
]);
