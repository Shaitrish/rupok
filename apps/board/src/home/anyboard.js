// anyboard.js — Chapter 06 of the Rupok landing film (12:30 · Tiffin break).
//
// The board itself, as an object, in a product-photography studio: we come out
// of the glass, the panel separates into its five layers, the visitor's own
// hand writes and wipes on it (pen, highlighter, laser, palm duster), the page
// becomes one tile of a semester of 100,000 strokes, and then the same ink
// stays perfectly still while the hardware around it changes: flat panel,
// projector, laptop, tablet. The camera dives into the tablet's glass and the
// next chapter starts on the same blank board.
//
// Contract: export mount(container, opts) → { destroy() }. Plain ES module,
// three r187 + gsap 3 (ScrollTrigger). Every helper lives in this file.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger.js";
import { Timeline, render as inkRender, wobble, smooth, ellipse, seg, rrect, drawPen, writeVoice } from "./ink.js";
import { CHALK } from "./scenes.js";
import { toolbarPlane, drawToolbar, toolbarHit, TOOLBAR_ASPECT } from "./toolbar.js";

gsap.registerPlugin(ScrollTrigger);

// ------------------------------------------------------------- constants ---
const MOD = "anyboard";
const INK_W = 1600, INK_H = 900;              // ink space (landscape)
const SW = 1.66, SH = 0.934;                  // 75" screen, metres
const BEZEL = [1.72, 0.996, 0.058];
const SCREEN_Z = BEZEL[2] / 2 + 0.0006;       // glass sits just proud of the bezel face
const CENTER_Y = 1.25;                         // board centre above the cyc floor (floats 1.2 m up)
const DEG = Math.PI / 180;
const MINT = "#20c997", MINT_INK_DARK = "#3ee6b0", MINT_INK_LIGHT = "#0ca678";
const K5800 = "#fff3e7";

const LIGHT = {
  board: "#f6f7f5", ink: "#1d2125", mint: "#0ca678", coral: "#e03131", sky: "#1c7ed6", sun: "#f08c00",
  muted: "#6b7480", paper: "#f6f7f5", edge: "#1d2125", mint50: "rgba(12,166,120,.14)", sky50: "rgba(28,126,214,.12)",
  coral50: "rgba(224,49,49,.12)", surface: "#e9ecef", line: "#ced4da", onMint: "#ffffff",
};
const palOf = (dark) => (dark ? CHALK : LIGHT);

const STUDIO = {
  // cycA/cycB are albedos: lit by the key and fogged they read as graphite #0d0f11 → #16191d.
  dark: { cycA: "#24272b", cycB: "#2e3237", fog: "#0e1012", wallPlate: "#1b1e22", wallInk: "#e9ecef", wallMint: "#3ee6b0", wallSun: "#4a4426", alu: "#5a6069", deck: "#5a6069", key: "#16181b" },
  light: { cycA: "#f3f1ec", cycB: "#e4e1da", fog: "#e4e1da", wallPlate: "#ffffff", wallInk: "#1d2125", wallMint: "#0ca678", wallSun: "#ffe9a8", alu: "#c9cdd2", deck: "#c9cdd2", key: "#2a2e33" },
};

// Beat map (scroll progress p of this module). Rests are where the film holds.
const RESTS = [0.30, 0.44, 0.64, 0.75, 0.80, 0.85, 0.89];
const SWAPS = [0.775, 0.825, 0.87];           // panel→projector→laptop→tablet
const SWAP_W = 0.026;
const HAND_RANGE = [0.37, 0.515];

const COPY = {
  h2: { en: "It understands your hand. On any board.", bn: "আপনার হাতও বোঝে। যেকোনো বোর্ডে।" },
  palm: { en: "Your finger writes. Your palm wipes, like a duster. Two fingers undo.", bn: "আঙুলে লেখা হয়। হাতের তালু ডাস্টারের মতো মোছে। দুই আঙুলে Undo।" },
  k100: { en: "About 0.9 ms to draw a stroke. Smooth with 100,000 strokes.", bn: "একটি আঁচড় আঁকতে প্রায় ০.৯ মিলিসেকেন্ড। ১,০০,০০০ আঁচড়েও মসৃণ।" },
  any: {
    en: "Runs in Chrome, Edge or Safari on any smartboard, flat panel, touch screen, projector or laptop. Desktop app for Windows, macOS and Linux. No licence per device.",
    bn: "যেকোনো স্মার্টবোর্ড, ফ্ল্যাট প্যানেল, টাচ স্ক্রিন, প্রজেক্টর বা ল্যাপটপে Chrome, Edge বা Safari-তে চলে। Windows, macOS ও Linux-এর জন্য ডেস্কটপ অ্যাপ। প্রতি ডিভাইসে কোনো লাইসেন্স লাগে না।",
  },
  note100k: {
    en: "0.9 ms is Rupok’s figure for one stroke. The frame time is measured in your browser, now.",
    bn: "০.৯ মিলিসেকেন্ড হলো একটি আঁচড়ের জন্য রূপকের নিজের হিসাব। ফ্রেম টাইম এখনই আপনার ব্রাউজারে মাপা হচ্ছে।",
  },
  h3: {
    layers: { en: "Inside the board", bn: "বোর্ডের ভেতরে" },
    hand: { en: "Your hand", bn: "আপনার হাত" },
    k100: { en: "100,000 strokes", bn: "১,০০,০০০ আঁচড়" },
    any: { en: "Any board", bn: "যেকোনো বোর্ড" },
  },
  layersAlt: {
    en: "The board in five layers, front to back: touch and pen; GPU ink; the AI menu; Smart Objects; Replay.",
    bn: "বোর্ডের পাঁচটি স্তর, সামনে থেকে পেছনে: স্পর্শ ও কলম; জিপিইউ কালি; AI মেনু; স্মার্ট অবজেক্ট; রিপ্লে।",
  },
  demoAlt: {
    en: "In the demo, a pen circles the answer, a highlighter marks h(max), a laser circles the top of the curve, and a palm wipes the working; Undo brings it back.",
    bn: "ডেমোতে কলম উত্তরটি গোল করে, হাইলাইটার h(max) দাগায়, লেজার বক্ররেখার শীর্ষ ঘিরে দেখায়, আর হাতের তালু কাজটুকু মুছে দেয়; Undo সব ফিরিয়ে আনে।",
  },
  touchHint: { en: "Tap a tool, then write on the board. Tap it again to scroll.", bn: "একটি টুল ট্যাপ করুন, তারপর বোর্ডে লিখুন। আবার ট্যাপ করলে স্ক্রল হবে।" },
  mouseHint: { en: "Write on the board. Hold Shift to wipe like a duster.", bn: "বোর্ডে লিখুন। Shift চেপে টানলে ডাস্টারের মতো মোছে।" },
  clock: { en: "12:30 · Tiffin break", bn: "১২:৩০ · টিফিনের বিরতি" },
};

// Exploded layers, front (glass) to back (replay). Label text is verbatim.
// ax, ay: the ink-space centre of what each plate shows (leaders point there).
const LAYERS = [
  { key: "glass", title: "Touch and pen.", titleBn: "স্পর্শ ও কলম।", ax: 300, ay: 770,
    text: "Finger writes like the pen. Palm or fist wipes like a duster. Two- and three-finger taps and swipes. Pinch zooms only with the Hand tool. Board calibration.",
    textBn: "আঙুল কলমের মতোই লেখে। হাতের তালু বা মুঠি ডাস্টারের মতো মোছে। দুই ও তিন আঙুলে ট্যাপ ও সোয়াইপ। পিঞ্চ-জুম শুধু Hand টুলে। বোর্ড ক্যালিব্রেশন।" },
  { key: "ink", title: "GPU ink.", titleBn: "জিপিইউ কালি।", ax: 1410, ay: 120,
    text: "About 0.9 ms to draw a stroke. Pressure, palm rejection, highlighter, laser pointer.",
    textBn: "একটি আঁচড় আঁকতে প্রায় ০.৯ মিলিসেকেন্ড। চাপ বোঝে, হাতের তালু উপেক্ষা করে; হাইলাইটার, লেজার পয়েন্টার।" },
  { key: "ai", title: "AI ▾", titleBn: "AI ▾", ax: 92, ay: 300,
    text: "Solve this · Convert to maths · Fix this · Visualize this · Make a graph · Make a diagram · your own words.",
    textBn: "Solve this · Convert to maths · Fix this · Visualize this · Make a graph · Make a diagram · আপনার নিজের কথা।" },
  { key: "smart", title: "Smart Objects.", titleBn: "স্মার্ট অবজেক্ট।", ax: 1060, ay: 760,
    text: "Live simulations, 3D models and quizzes on a slide, stepped with a clicker.",
    textBn: "লাইভ সিমুলেশন, 3D মডেল আর কুইজ, স্লাইডের ওপরেই; ক্লিকারে ধাপে ধাপে।" },
  { key: "replay", title: "Replay.", titleBn: "রিপ্লে।", ax: 1470, ay: 620,
    text: "Every stroke saved with its timing.",
    textBn: "প্রতিটি আঁচড় তার সময়সহ সংরক্ষিত।" },
];

const SHELLS = [
  { key: "panel", en: "Interactive flat panel", bn: "ইন্টারঅ্যাকটিভ ফ্ল্যাট প্যানেল", chip: "Panel", chipBn: "প্যানেল" },
  { key: "projector", en: "Projector", bn: "প্রজেক্টর", chip: "Projector", chipBn: "প্রজেক্টর" },
  { key: "laptop", en: "Laptop", bn: "ল্যাপটপ", chip: "Laptop", chipBn: "ল্যাপটপ" },
  { key: "tablet", en: "Tablet", bn: "ট্যাবলেট", chip: "Tablet", chipBn: "ট্যাবলেট" },
];

const TOOLS = [
  { key: "pen", en: "Pen", bn: "কলম" },
  { key: "hl", en: "Highlighter", bn: "হাইলাইটার" },
  { key: "laser", en: "Laser", bn: "লেজার" },
  { key: "duster", en: "Duster", bn: "ডাস্টার" },
];

// The board app's Classic toolbar on the glass (toolbar.js): the visitor picks the pen,
// highlighter, laser or eraser (the duster) right on the board, as in the app.
const TB_ITEMS = ["select", "pen", "highlighter", "eraser", "laser", "shapes", "hand", "magicPen", "undo", "redo"];
const TB_OF = { pen: "pen", hl: "highlighter", laser: "laser", duster: "eraser" };
const TOOL_OF = { pen: "pen", highlighter: "hl", laser: "laser", eraser: "duster" };
const tbOpts = (tool) => ({ items: TB_ITEMS, active: TB_OF[tool] ?? "pen" });
const CLOCK = { time: "12:30", label: "Tiffin break", labelBn: "টিফিনের বিরতি", chapter: "06" };

// --------------------------------------------------------------- helpers ---
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const expoInOut = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2);
/** Snap a weight to exactly 0 or 1 near its ends. */
const snap01 = (a) => (a > 0.99 ? 1 : a < 0.01 ? 0 : a);
const damp = (x, t, tau, dt) => x + (t - x) * (1 - Math.exp(-dt / tau));
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const fmtInt = (n) => Math.round(n).toLocaleString("en-US");
const bnDigits = (str) => String(str).replace(/[0-9]/g, (d) => BN_DIGITS[d]);
/** Bangla numbers use Bangla digits and lakh grouping (1,00,000). */
const fmtNum = (n, lang) => (lang === "bn" ? bnDigits(Math.round(n).toLocaleString("en-IN")) : fmtInt(n));

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function detectTier() {
  try {
    const nav = navigator, cores = nav.hardwareConcurrency || 4, mem = nav.deviceMemory || 8;
    if (nav.connection?.saveData || cores <= 2 || mem <= 2) return "low";
    if (matchMedia("(pointer: coarse)").matches || cores <= 4 || mem <= 4) return "mid";
  } catch {}
  return "high";
}

const idle = (fn) =>
  typeof requestIdleCallback === "function"
    ? requestIdleCallback(fn, { timeout: 250 })
    : setTimeout(() => fn({ timeRemaining: () => 8, didTimeout: true }), 16);
const cancelIdle = (id) => (typeof cancelIdleCallback === "function" ? cancelIdleCallback(id) : clearTimeout(id));

const lsGet = (k) => {
  try { return localStorage.getItem(k); } catch { return null; }
};
const lsSet = (k, v) => {
  try { localStorage.setItem(k, v); } catch {}
};

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// ------------------------------------------------ the Blank Board (C5) ---
// Copied verbatim from the common contract so every module paints the same door.
const GRAIN = {};
function grainTile(dark) {
  if (GRAIN[dark]) return GRAIN[dark];
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"), im = g.createImageData(256, 256), a = dark ? 10 : 6;
  for (let i = 0; i < 65536; i++) {
    let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    const n = (h >>> 0) / 4294967296, v = n < 0.5 ? 0 : 255;
    im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = Math.round(Math.abs(n - 0.5) * 2 * a);
  }
  g.putImageData(im, 0, 0); return (GRAIN[dark] = c);
}
function paintBoard(ctx, W, H, theme) {
  const dark = theme === "dark";
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = dark ? "#17191c" : "#f6f7f5"; ctx.fillRect(0, 0, W, H);
  const r = Math.hypot(W, H);
  const k = ctx.createRadialGradient(W * 0.18, -H * 0.1, 0, W * 0.18, -H * 0.1, r * 0.9);
  k.addColorStop(0, dark ? "rgba(255,244,226,0.07)" : "rgba(255,255,255,0.55)"); k.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = k; ctx.fillRect(0, 0, W, H);
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, r * 0.62);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, dark ? "rgba(0,0,0,0.28)" : "rgba(40,36,30,0.07)");
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = ctx.createPattern(grainTile(dark), "repeat"); ctx.fillRect(0, 0, W, H);
}

// --------------------------------------------------------- the page (C9) ---
const F_TITLE = '600 56px "Jost", "Hind Siliguri", Georgia, serif';
const F_TITLE_BN = '700 50px "Hind Siliguri", "Jost", serif';
const F_MATH = (px) => `italic 500 ${px}px "Jost", Georgia, serif`;
const F_LAB = (px, w = 600) => `${w} ${px}px "Jost", "Hind Siliguri", system-ui, sans-serif`;
const F_BN = (px) => `700 ${px}px "Hind Siliguri", "Jost", system-ui, sans-serif`;
const FONT_FACES = ['600 56px "Jost"', 'italic 500 30px "Jost"', '600 18px "Jost"', '700 18px "Hind Siliguri"', '700 18px "Hind Siliguri"'];

// Where the page's parts sit (ink space). The hand demo and the exploded plates use them too.
const PG = {
  answer: [212, 770],           // "3 m/s²" (left column, last row of working)
  work: [86, 590, 470, 790],    // the working block a palm can wipe
  hmax: [600, 724, 958],        // the h(max) line: x0, baseline y, x1
  peak: [790, 246],             // top of the curve (2 s, 19.6 m)
};

/** The morning page: Newton's second law, a ball thrown up, a plant cell (Class 9). */
function buildPage(dark, lang = "en") {
  const bn = lang === "bn";
  const tl = new Timeline();
  const L = (en, b) => (bn ? b : en);
  const lab = (px, w) => (bn ? F_BN(px) : F_LAB(px, w));
  const T = (str, x, y, o) => tl.text(str, x, y, { dur: 1, gap: 0, ...o });
  const S = (pts, o) => tl.stroke(pts, { speed: 3, gap: 0, ...o });
  const arrow = (x0, y0, x1, y1, c, w = 3.2, seed = 5) => {
    S(wobble(seg(x0, y0, x1, y1, 18), 0.6, seed), { w, c });
    const a = Math.atan2(y1 - y0, x1 - x0), h = 15;
    S(smooth([[x1 - h * Math.cos(a - 0.42), y1 - h * Math.sin(a - 0.42)], [x1, y1], [x1 - h * Math.cos(a + 0.42), y1 - h * Math.sin(a + 0.42)]], 2), { w, c });
  };

  // Title row.
  T(L("Class 9 · Monday", "নবম শ্রেণি · সোমবার"), 84, 96, { font: bn ? F_TITLE_BN : F_TITLE, c: "ink" });
  S(wobble(seg(84, 122, bn ? 520 : 500, 122, 40), 0.9, 5), { w: 2.2, c: "muted" });
  T(L("Physics · Biology", "পদার্থবিজ্ঞান · জীববিজ্ঞান"), 1520, 92, { font: lab(21, 500), c: "muted", align: "right" });

  // Panel headings.
  const head = (str, x, c, w) => { T(str, x, 172, { font: lab(25, 650), c: "ink" }); S(wobble(seg(x, 186, x + w, 186, 20), 0.7, x), { w: 3, c }); };
  head(L("Newton’s second law", "নিউটনের দ্বিতীয় সূত্র"), 86, "sun", bn ? 236 : 250);
  head(L("A ball thrown straight up", "সোজা ওপরে ছোড়া বল"), 586, "sky", bn ? 214 : 300);
  head(L("Plant cell", "উদ্ভিদকোষ"), 1086, "mint", bn ? 104 : 112);

  // 1 · A 2 kg block pushed by 6 N on a smooth floor: N up, mg down, F to the right.
  const gy = 452;
  S(wobble(seg(92, gy, 488, gy, 30), 0.6, 31), { w: 3, c: "ink" });
  for (let x = 104; x < 488; x += 20) if (x < 236 || x > 306) S(seg(x, gy + 3, x - 12, gy + 17, 2), { w: 1.6, c: "muted" });
  S(wobble(rrect(200, 352, 142, 100, 7, 4), 0.9, 8), { w: 3.6, c: "ink" });
  T("2 kg", 271, 412, { font: F_LAB(26, 700), c: "ink", align: "center" });
  arrow(342, 398, 470, 398, "coral", 3.6, 9);
  T("F = 6 N", 410, 382, { font: F_MATH(26), c: "coral", align: "center" });
  arrow(271, 352, 271, 262, "sky", 3, 10);
  T("N", 286, 276, { font: F_MATH(27), c: "sky" });
  arrow(271, 452, 271, 540, "sky", 3, 11);
  T("mg", 286, 532, { font: F_MATH(27), c: "sky" });
  T(L("smooth floor", "মসৃণ মেঝে"), 96, 484, { font: lab(16, 500), c: "muted" });
  // The working, in handwriting-sized maths.
  T("F = ma", 92, 618, { font: F_MATH(36), c: "ink" });
  T("⇒  a = F ÷ m", 92, 668, { font: F_MATH(34), c: "ink" });
  T("= 6 N ÷ 2 kg", 150, 718, { font: F_MATH(34), c: "ink" });
  T("= 3 m/s²", 150, 770, { font: F_MATH(36), c: "mint" });

  // 2 · h = 19.6t − 4.9t² (u = 19.6 m/s, g = 9.8 m/s²): 1 s = 95 px, 1 m = 14 px.
  const ox = 600, oy = 520, sx = 95, sy = 14, tMax = 4.3, hMax = 22.5;
  S(wobble(seg(ox, oy, ox + tMax * sx, oy, 30), 0.6, 21), { w: 2.6, c: "ink" });
  S(smooth([[ox + tMax * sx - 13, oy - 7], [ox + tMax * sx, oy], [ox + tMax * sx - 13, oy + 7]], 2), { w: 2.6, c: "ink" });
  S(wobble(seg(ox, oy, ox, oy - hMax * sy, 30), 0.6, 22), { w: 2.6, c: "ink" });
  S(smooth([[ox - 7, oy - hMax * sy + 13], [ox, oy - hMax * sy], [ox + 7, oy - hMax * sy + 13]], 2), { w: 2.6, c: "ink" });
  for (let t = 1; t <= 4; t++) {
    S(seg(ox + t * sx, oy - 6, ox + t * sx, oy + 6, 2), { w: 2, c: "muted" });
    T(String(t), ox + t * sx, oy + 30, { font: F_LAB(17), c: "muted", align: "center" });
  }
  for (let h = 5; h <= 20; h += 5) {
    S(seg(ox - 6, oy - h * sy, ox + 6, oy - h * sy, 2), { w: 2, c: "muted" });
    if (h < 20) T(String(h), ox - 14, oy - h * sy + 6, { font: F_LAB(17), c: "muted", align: "right" }); // 19.6 is labelled instead
  }
  // The axis name sits after the arrowhead (as in a textbook), clear of the "4" tick.
  T("t (s)", ox + tMax * sx + 12, oy + 6, { font: F_LAB(17), c: "muted" });
  T("h (m)", ox + 14, oy - hMax * sy + 8, { font: F_LAB(17), c: "muted" });
  const curve = [];
  for (let t = 0; t <= 4.0001; t += 0.02) curve.push([ox + t * sx, oy - (19.6 * t - 4.9 * t * t) * sy]);
  S(curve, { w: 4, c: "mint", speed: 1.6 });
  const px = ox + 2 * sx, py = oy - 19.6 * sy;
  S(seg(px, py + 8, px, oy, 26).filter((_, i) => i % 2 === 0), { w: 1.6, c: "muted" });
  S(seg(px - 8, py, ox, py, 20).filter((_, i) => i % 2 === 0), { w: 1.6, c: "muted" });
  S(ellipse(px, py, 6, 6, { turn: 1 }), { w: 2, c: "sun", fill: "sun" });
  // Latin maths stays in Jost on the Bangla page ("Hind Siliguri"'s zero reads like a "D").
  if (bn) { T("শীর্ষে", px + 16, py - 14, { font: F_BN(18), c: "sun" }); T("v = 0", px + 70, py - 14, { font: F_LAB(18, 600), c: "sun" }); }
  else T("v = 0 at the top", px + 16, py - 14, { font: F_LAB(18, 600), c: "sun" });
  T("19.6", ox - 14, py + 6, { font: F_LAB(17, 700), c: "sun", align: "right" });
  S(ellipse(ox + 4 * sx, oy, 6, 6, { turn: 1 }), { w: 2, c: "coral", fill: "coral" });
  // On an h–t graph the launch speed is the gradient at t = 0: a dashed tangent, not a vector.
  const k = 19.6 * sy / sx, ul = 118 / Math.hypot(1, k);
  for (let i = 0; i < 6; i++) { const t0 = i / 6, t1 = t0 + 0.6 / 6; S(seg(ox + ul * t0, oy - ul * k * t0, ox + ul * t1, oy - ul * k * t1, 2), { w: 2.6, c: "coral" }); }
  T("u = 19.6 m/s", ox + 0.42 * ul + 18, oy - 0.42 * ul * k + 2, { font: F_MATH(24), c: "coral" });
  T(L("gradient at t = 0", "t = 0-তে ঢাল"), ox + 0.42 * ul + 18, oy - 0.42 * ul * k + 26, { font: lab(15, 500), c: "coral" });
  T("h = 19.6t − 4.9t²", ox, 600, { font: F_MATH(32), c: "ink" });
  T("t(top) = u/g = 19.6 ÷ 9.8 = 2 s", ox, 668, { font: F_MATH(29), c: "ink" });
  T("h(max) = u²/2g = 19.6 m", ox, PG.hmax[1], { font: F_MATH(29), c: "ink" });

  // 3 · Plant cell: wall, membrane, large central vacuole, nucleus + nucleolus,
  // chloroplasts with grana, a mitochondrion with cristae, cytoplasm. Seven labels.
  const c = { chalk: false, speed: 2.2, gap: 0 };
  S(wobble(rrect(1186, 206, 250, 352, 34), 0.9, 41), { ...c, w: 5, c: "ink" });
  S(wobble(rrect(1195, 215, 232, 334, 27), 0.6, 42), { ...c, w: 2, c: "ink" });
  S(wobble(rrect(1204, 224, 214, 316, 22), 0.6, 43), { ...c, w: 2, c: "sun" });
  S(wobble(rrect(1262, 300, 128, 206, 46), 1.2, 44), { ...c, w: 3, c: "sky", fill: "sky50" });
  S(wobble(ellipse(1247, 262, 25, 23), 0.8, 45), { ...c, w: 3, c: "coral", fill: "coral50" });
  S(ellipse(1251, 264, 8, 7, { turn: 1 }), { ...c, w: 2, c: "coral", fill: "coral" });
  for (const [cx, cy, r, sd] of [[1322, 250, 0.12, 1], [1381, 262, -0.45, 2], [1230, 345, 1.5, 3], [1231, 428, 1.62, 4], [1272, 526, 0.05, 5], [1326, 528, -0.08, 6], [1404, 402, 1.55, 7]]) {
    S(wobble(ellipse(cx, cy, 21, 10.5, { rot: r }), 0.5, 50 + sd), { ...c, w: 2.4, c: "mint", fill: "mint50" });
    for (const d of [-10, -3.5, 3, 9.5]) {
      const ax = cx + Math.cos(r) * d, ay = cy + Math.sin(r) * d;
      S(seg(ax - Math.sin(r) * 5.5, ay + Math.cos(r) * 5.5, ax + Math.sin(r) * 5.5, ay - Math.cos(r) * 5.5, 2), { ...c, w: 2.2, c: "mint" });
    }
  }
  // Mitochondrion, lower right (its label sits in the right-hand column, clear of the graph).
  S(wobble(ellipse(1384, 524, 17, 8.5, { rot: -0.42 }), 0.4, 61), { ...c, w: 2.2, c: "sun" });
  S(smooth([[1372, 527], [1376, 518], [1380, 530], [1385, 518], [1389, 528], [1394, 516], [1397, 523]], 3), { ...c, w: 1.4, c: "sun" });
  tl.fx(1, (g, _p, _e, pal) => {
    const r = rng(77);
    g.fillStyle = pal.muted; g.globalAlpha = 0.55;
    for (let i = 0; i < 170; i++) {
      const x = 1210 + r() * 202, y = 230 + r() * 304;
      if (x > 1256 && x < 1396 && y > 294 && y < 512) continue;      // vacuole
      if (Math.hypot(x - 1247, y - 262) < 30) continue;               // nucleus
      g.beginPath(); g.arc(x, y, 1.3 + r() * 0.9, 0, Math.PI * 2); g.fill();
    }
  });
  const leader = (ax, ay, tx, ty, str, align) => {
    S(ellipse(ax, ay, 3, 3, { turn: 1 }), { ...c, w: 1.5, c: "ink", fill: "ink" });
    const ex = align === "right" ? tx + 8 : tx - 8;
    S(smooth([[ax, ay], [lerp(ax, ex, 0.55), ty], [ex, ty]], 4), { ...c, w: 1.6, c: "muted" });
    T(str, tx, ty + 6, { font: bn ? F_BN(18) : F_LAB(17, 600), c: "ink", align });
  };
  leader(1226, 254, 1150, 236, L("Nucleus", "নিউক্লিয়াস"), "right");
  leader(1188, 320, 1150, 318, L("Cell wall", "কোষপ্রাচীর"), "right");
  leader(1204, 404, 1150, 404, L("Cell membrane", "কোষঝিল্লি"), "right");
  leader(1398, 256, 1452, 244, L("Chloroplast", "ক্লোরোপ্লাস্ট"), "left");
  leader(1388, 356, 1452, 352, L("Vacuole", "কোষগহ্বর"), "left");
  leader(1410, 456, 1452, 452, L("Cytoplasm", "সাইটোপ্লাজম"), "left");
  leader(1399, 522, 1452, 540, L("Mitochondrion", "মাইটোকন্ড্রিয়া"), "left");
  T(L("A plant cell has a cell wall, chloroplasts", "উদ্ভিদকোষে কোষপ্রাচীর, ক্লোরোপ্লাস্ট ও বড়"), 1092, 630, { font: lab(20, 500), c: "ink" });
  T(L("and a large vacuole. An animal cell does not.", "কোষগহ্বর থাকে; প্রাণিকোষে থাকে না।"), 1092, 662, { font: lab(20, 500), c: "ink" });

  // Chalk texture only on the blackboard, and only on strokes wide enough to show it.
  for (const it of tl.items) if (it.kind === "stroke") it.chalk = dark && it.w >= 2.4;
  return tl;
}

/** Stroke polylines of the page in ink space, for the wireframe layer. */
function pageStrokes(tl) {
  return tl.items.filter((it) => it.kind === "stroke").map((it) => ({ pts: it.pts, w: it.w }));
}

// -------------------------------------------------- procedural textures ---
// Cached at module scope so a remount reuses them (keyed by theme + size).
const TEXCACHE = new Map();
function cached(key, make) {
  if (!TEXCACHE.has(key)) TEXCACHE.set(key, make());
  return TEXCACHE.get(key);
}

function contactShadowCanvas() {
  return cached("contact", () => {
    const c = makeCanvas(128, 128), g = c.getContext("2d");
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "rgba(0,0,0,0.85)"); r.addColorStop(0.45, "rgba(0,0,0,0.42)"); r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return c;
  });
}

function hexSpeakerCanvas() {
  return cached("hex", () => {
    const c = makeCanvas(512, 32), g = c.getContext("2d");
    g.fillStyle = "#2a2e33"; g.fillRect(0, 0, 512, 32);
    g.fillStyle = "#0b0c0e";
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 86; col++) {
        const x = 3 + col * 6 + (row % 2) * 3, y = 4 + row * 7.5;
        g.beginPath();
        for (let k = 0; k < 6; k++) { const a = (Math.PI / 3) * k + Math.PI / 6; g.lineTo(x + Math.cos(a) * 2.2, y + Math.sin(a) * 2.2); }
        g.fill();
      }
    }
    return c;
  });
}

function limewashCanvas() {
  return cached("lime", () => {
    // Lime wash at plaster scale: small soft blotches and long, faint brush arcs.
    const N = 512, c = makeCanvas(N, N), g = c.getContext("2d"), r = rng(77);
    g.fillStyle = "#ecebe6"; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 900; i++) {
      const x = r() * N, y = r() * N, rad = 4 + r() * 14, l = r() < 0.5;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, l ? "rgba(255,255,252,0.05)" : "rgba(120,114,100,0.035)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.globalAlpha = 0.035; g.strokeStyle = "#8f8875"; g.lineWidth = 1;
    for (let i = 0; i < 120; i++) { const y = r() * N; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(N * 0.3, y + 12 * (r() - 0.5), N * 0.6, y + 16 * (r() - 0.5), N, y + 6 * (r() - 0.5)); g.stroke(); }
    return c;
  });
}

/** A soft elliptical falloff (alpha) so a big wall fades into the studio instead of ending in an edge. */
/** The projector's spill: a feathered rectangle of light around the image, on the wall. */
function spillCanvas() {
  return cached("spill", () => {
    const c = makeCanvas(256, 256), g = c.getContext("2d");
    g.fillStyle = "rgba(255,255,255,0)"; g.fillRect(0, 0, 256, 256);
    g.filter = "blur(18px)";
    g.fillStyle = "rgba(255,255,255,0.55)"; g.fillRect(256 * 0.16, 256 * 0.17, 256 * 0.68, 256 * 0.66);
    g.filter = "blur(6px)";
    g.fillStyle = "rgba(255,255,255,0.45)"; g.fillRect(256 * 0.2, 256 * 0.2, 256 * 0.6, 256 * 0.6);
    g.filter = "none";
    return c;
  });
}

function fadeCanvas() {
  return cached("fade", () => {
    const c = makeCanvas(256, 256), g = c.getContext("2d");
    g.fillStyle = "#000"; g.fillRect(0, 0, 256, 256);
    g.setTransform(1, 0, 0, 0.62, 0, 128 * 0.38);
    const r = g.createRadialGradient(128, 128, 30, 128, 128, 128);
    r.addColorStop(0, "#fff"); r.addColorStop(0.55, "#fff"); r.addColorStop(1, "#000");
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    // The wall meets the floor: keep its lower edge solid.
    g.setTransform(1, 0, 0, 1, 0, 0);
    const v = g.createLinearGradient(0, 256, 0, 150);
    v.addColorStop(0, "rgba(255,255,255,1)"); v.addColorStop(1, "rgba(255,255,255,0)");
    g.globalCompositeOperation = "lighten";
    g.fillStyle = v; g.fillRect(48, 150, 160, 106);
    return c;
  });
}

/** Felt for the tablet's desk pad: a very soft fibre noise, no stitching. */
function feltCanvas(dark) {
  return cached("felt" + dark, () => {
    const W = 512, H = 328, c = makeCanvas(W, H), g = c.getContext("2d"), r = rng(5);
    g.fillStyle = dark ? "#2a2b2d" : "#dcd8cf"; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 7000; i++) {
      const x = r() * W, y = r() * H, l = 1 + r() * 1.6, a = r() * Math.PI;
      g.strokeStyle = r() < 0.5 ? (dark ? "rgba(255,255,255,0.025)" : "rgba(255,255,255,0.12)") : (dark ? "rgba(0,0,0,0.08)" : "rgba(90,80,64,0.05)");
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    return c;
  });
}

/** Keyboard deck: colour + height → normal map, for the laptop shell. Canvas top = hinge side. */
function keyboardCanvases(dark) {
  return cached("kb" + dark, () => {
    const W = 1024, H = 654, col = makeCanvas(W, H), hgt = makeCanvas(W, H);
    const gc = col.getContext("2d"), gh = hgt.getContext("2d");
    const S = dark ? STUDIO.dark : STUDIO.light;
    gc.fillStyle = S.deck; gc.fillRect(0, 0, W, H);
    gh.fillStyle = "#808080"; gh.fillRect(0, 0, W, H);
    const unit = 58, gap = 8, x0 = 60, y0 = 40;
    const rows = [[1, 14, 0.75], [1.5, 13, 1], [1.8, 12, 1], [2.3, 11, 1], [1.2, 0, 1]];
    let y = y0;
    const key = (x, yy, w, h) => {
      gc.fillStyle = S.key; gc.beginPath(); gc.roundRect(x, yy, w, h, 7); gc.fill();
      gc.fillStyle = dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.55)"; gc.fillRect(x + 5, yy + 1, w - 10, 2);
      gh.fillStyle = "#c8c8c8"; gh.beginPath(); gh.roundRect(x + 2, yy + 2, w - 4, h - 4, 7); gh.fill();
    };
    rows.forEach(([lead, n, hk], ri) => {
      const h = unit * hk;
      if (ri === 4) {
        // Bottom row: modifiers either side of a wide space bar (symmetric).
        let x = x0;
        for (let i = 0; i < 3; i++) { key(x, y, unit * 1.1, h); x += unit * 1.1 + gap; }
        const space = W - 2 * x;
        key(x, y, space, h); x += space + gap;
        for (let i = 0; i < 3; i++) { key(x, y, unit * 1.1, h); x += unit * 1.1 + gap; }
      } else {
        const wl = unit * lead, rest = W - 2 * x0 - wl - gap, kw = (rest - gap * (n - 1)) / n;
        key(x0, y, wl, h);
        for (let i = 0; i < n; i++) key(x0 + wl + gap + i * (kw + gap), y, kw, h);
      }
      y += h + gap;
    });
    // Trackpad, recessed, centred near the front edge (canvas bottom).
    const tw = 380, th = 230, tx = (W - tw) / 2, ty = H - th - 34;
    gc.fillStyle = dark ? "#2e3237" : "#b5b9be"; gc.beginPath(); gc.roundRect(tx, ty, tw, th, 18); gc.fill();
    gh.fillStyle = "#6c6c6c"; gh.beginPath(); gh.roundRect(tx, ty, tw, th, 18); gh.fill();
    // Height → tangent-space normal (Sobel), at half resolution.
    const nw = W / 2, nh = Math.round(H / 2), small = makeCanvas(nw, nh), gs = small.getContext("2d");
    gs.filter = "blur(1px)"; gs.drawImage(hgt, 0, 0, nw, nh);
    const src = gs.getImageData(0, 0, nw, nh).data, nm = makeCanvas(nw, nh), gn = nm.getContext("2d"), out = gn.createImageData(nw, nh);
    const at = (x, y) => src[(clamp(y, 0, nh - 1) * nw + clamp(x, 0, nw - 1)) * 4] / 255;
    for (let yy = 0; yy < nh; yy++) for (let xx = 0; xx < nw; xx++) {
      const dx = (at(xx + 1, yy) - at(xx - 1, yy)) * 3.2, dy = (at(xx, yy + 1) - at(xx, yy - 1)) * 3.2;
      const l = Math.hypot(dx, dy, 1), i = (yy * nw + xx) * 4;
      out.data[i] = (-dx / l * 0.5 + 0.5) * 255; out.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
    }
    gn.putImageData(out, 0, 0);
    return { col, nm };
  });
}

function filmStripCanvas() {
  return cached("film", () => {
    // Stroke-timing ticks on clear film: one tick per stroke, bunched in words, gaps between thoughts.
    const W = 1024, H = 64, c = makeCanvas(W, H), g = c.getContext("2d"), r = rng(9);
    g.fillStyle = "rgba(62,230,176,0.10)"; g.fillRect(0, 6, W, H - 12);
    g.fillStyle = "rgba(62,230,176,0.75)"; g.fillRect(0, 6, W, 2); g.fillRect(0, H - 8, W, 2);
    for (let x = 8; x < W; x += 24) { g.fillStyle = "rgba(62,230,176,0.35)"; g.beginPath(); g.roundRect(x, 11, 9, 5, 1.5); g.fill(); g.beginPath(); g.roundRect(x, H - 16, 9, 5, 1.5); g.fill(); }
    let x = 4;
    while (x < W - 4) {
      const n = 2 + Math.floor(r() * 7);
      for (let i = 0; i < n && x < W - 4; i++) {
        const mint = r() < 0.22, h = 10 + r() * 20;
        g.fillStyle = mint ? "#3ee6b0" : "rgba(238,240,242,0.95)";
        g.fillRect(x, H / 2 - h / 2, 2.4, h);
        x += 4 + r() * 6;
      }
      x += 14 + r() * 26;
    }
    return c;
  });
}

function slabCanvas() {
  return cached("slab", () => {
    const W = 256, H = 160, c = makeCanvas(W, H), g = c.getContext("2d"), r = rng(31);
    g.fillStyle = "rgba(220,247,238,0.35)"; g.fillRect(0, 0, W, H);
    g.strokeStyle = MINT; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
    g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 2; g.lineCap = "round";
    for (let row = 0; row < 7; row++) {
      let x = 26; const y = 26 + row * 17;
      while (x < W - 30) { const l = 8 + r() * 26; g.beginPath(); g.moveTo(x, y); g.lineTo(Math.min(W - 26, x + l), y + (r() - 0.5) * 2); g.stroke(); x += l + 6 + r() * 8; }
    }
    return c;
  });
}

// Region of each exploded plate (ink space). The plates step 3.5 cm left per layer toward the
// viewer, so their contents tile the stack instead of printing over each other:
//   AI menu top-left (plate 3) · one stroke ×6 top-right (plate 2)
//   touch contacts bottom-left (plate 1) · Smart Object bottom-middle (plate 4) · Replay right (plate 5)
const BOX6 = [820, 36, 640, 404];                // ink plate: one stroke at 6×
const SMART = { gx: 650, gy: 840, m: 16 };       // smart plate: projectile stage
const FILM = [1385, 842];                        // replay plate: film strip centre
const SLAB = [1330, 620];                        // replay plate: .rpk slab centre

/** One of the five exploded layers, painted in ink space onto a transparent canvas. */
function paintLayer(key, c, pal, dark, page, lang = "en") {
  const g = c.getContext("2d"), s = c.width / INK_W, bn = lang === "bn";
  const lab = (px, w = 600) => (bn ? F_BN(px) : F_LAB(px, w));
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  g.setTransform(s, 0, 0, s, 0, 0);
  g.lineCap = "round"; g.lineJoin = "round";
  // The plate itself: a breath of tint in the dark, frosted acetate in the light.
  g.fillStyle = dark ? "rgba(190,230,218,0.03)" : "rgba(255,255,255,0.07)";
  g.fillRect(0, 0, INK_W, INK_H);
  const mint = pal.mint, ink = pal.ink, muted = pal.muted;
  const ringA = dark ? "rgba(62,230,176," : "rgba(12,166,120,";
  const panel = (x, y, w, h, r = 22) => {
    g.fillStyle = dark ? "rgba(20,23,27,0.86)" : "rgba(255,255,255,0.94)";
    g.strokeStyle = dark ? "rgba(120,132,145,0.55)" : "rgba(29,33,37,0.22)"; g.lineWidth = 2.5;
    g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.stroke();
  };
  if (key === "glass") {
    // The projected-capacitive sensor grid under the glass, and the contacts it reads.
    g.strokeStyle = ringA + (dark ? "0.06)" : "0.10)"); g.lineWidth = 1.4;
    for (let x = 40; x < INK_W; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, INK_H); g.stroke(); }
    for (let y = 40; y < INK_H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(INK_W, y); g.stroke(); }
    const blob = (x, y, rx, ry, a, rot = 0) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
      gr.addColorStop(0, ringA + (0.4 * a).toFixed(3) + ")"); gr.addColorStop(1, ringA + "0)");
      g.save(); g.translate(x, y); g.rotate(rot); g.scale(1, ry / rx);
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill();
      g.restore();
      g.strokeStyle = ringA + (0.95 * a).toFixed(3) + ")"; g.lineWidth = 4.5;
      g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.stroke();
    };
    // A fingertip writing (its contacts fade behind it), two fingers tapping Undo, and a palm wiping.
    const trail = smooth([[86, 862], [118, 772], [186, 712], [262, 726], [300, 790], [262, 846], [214, 812]], 4);
    g.strokeStyle = ringA + "0.8)"; g.lineWidth = 7; g.beginPath(); trail.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    trail.forEach(([x, y], i) => { if (i % 3 === 0) blob(x, y, 24, 24, 0.2 + 0.8 * (i / (trail.length - 1))); });
    blob(392, 666, 25, 25, 0.95); blob(452, 652, 25, 25, 0.95);
    blob(500, 806, 112, 70, 1, -0.22);
  } else if (key === "ink") {
    const [bx, by, bw, bh] = BOX6;
    g.strokeStyle = mint; g.lineWidth = 3; g.setLineDash([14, 10]);
    g.beginPath(); g.roundRect(bx, by, bw, bh, 18); g.stroke(); g.setLineDash([]);
    g.font = lab(32, 650); g.fillStyle = mint; g.fillText(bn ? "একটি আঁচড় × ৬" : "one stroke × 6", bx + 26, by + 50);
  } else if (key === "ai") {
    // A selection around F = m × a, and the AI ▾ menu that opens on it: the one part of the AI story you can read.
    g.font = F_MATH(68); g.fillStyle = ink; g.fillText("F = m × a", 104, 120);
    g.strokeStyle = mint; g.lineWidth = 4; g.setLineDash([14, 10]);
    g.beginPath(); g.roundRect(72, 40, 420, 108, 20); g.stroke(); g.setLineDash([]);
    g.fillStyle = mint; g.beginPath(); g.roundRect(420, 14, 140, 54, 27); g.fill();
    g.fillStyle = pal.onMint; g.font = F_LAB(28, 700); g.fillText("AI ▾", 452, 51);
    const items = ["Solve this", "Convert to maths", "Fix this", "Visualize this", "Make a graph", "Make a diagram", bn ? "✎ আপনার নিজের কথা" : "✎ Your own words"];
    const mx = 92, my = 172, mw = 500, rh = 54;
    panel(mx, my, mw, rh * items.length + 18, 24);
    items.forEach((t, i) => {
      if (i === 0) { g.fillStyle = dark ? "rgba(62,230,176,0.2)" : pal.mint50; g.beginPath(); g.roundRect(mx + 9, my + 9, mw - 18, rh, 14); g.fill(); }
      g.fillStyle = i === 0 ? (dark ? "#3ee6b0" : "#0a8a64") : i === 6 ? muted : ink;
      g.font = i === 6 && bn ? F_BN(30) : F_LAB(30, i === 0 ? 700 : 500);
      g.fillText(t, mx + 30, my + 9 + i * rh + 37);
    });
  } else if (key === "smart") {
    // A projectile stage: u = 18 m/s at θ = 60°, 16 px per metre.
    const { gx, gy, m } = SMART;
    panel(600, 560, 590, 322, 24);
    g.strokeStyle = ink; g.lineWidth = 4;
    g.beginPath(); g.moveTo(620, gy); g.lineTo(1170, gy); g.stroke();
    g.strokeStyle = muted; g.lineWidth = 2;
    for (let x = 630; x < 1170; x += 18) { g.beginPath(); g.moveTo(x, gy + 3); g.lineTo(x - 11, gy + 16); g.stroke(); }
    g.save(); g.translate(gx, gy); g.rotate(-60 * DEG);
    g.fillStyle = dark ? "#2b3036" : "#dfe3e8"; g.strokeStyle = ink; g.lineWidth = 3;
    g.beginPath(); g.roundRect(-10, -15, 76, 30, 10); g.fill(); g.stroke();
    g.fillStyle = mint; g.fillRect(58, -15, 8, 30);
    g.restore();
    const rx = 1146;
    g.strokeStyle = ink; g.lineWidth = 2.5; g.beginPath(); g.moveTo(rx, gy); g.lineTo(rx, gy - 15 * m); g.stroke();
    g.font = F_LAB(18); g.fillStyle = muted;
    for (let h = 0; h <= 15; h++) {
      const y = gy - h * m, big = h % 5 === 0;
      g.beginPath(); g.moveTo(rx, y); g.lineTo(rx - (big ? 16 : 8), y); g.stroke();
      if (big && h) g.fillText(String(h), rx - 42, y + 6);
    }
    const u = 18, th = 60 * DEG, gg = 9.8, T = (2 * u * Math.sin(th)) / gg;
    g.strokeStyle = dark ? "rgba(255,135,135,0.6)" : "rgba(224,49,49,0.55)"; g.lineWidth = 3; g.setLineDash([8, 10]);
    g.beginPath();
    for (let i = 0; i <= 60; i++) { const t = (T * i) / 60, x = gx + u * Math.cos(th) * t * m, y = gy - (u * Math.sin(th) * t - 0.5 * gg * t * t) * m; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke(); g.setLineDash([]);
    const chipT = bn ? "স্মার্ট অবজেক্ট · লাইভ" : "Smart Object · live";
    g.font = bn ? F_BN(26) : F_LAB(26, 700);
    const cw = g.measureText(chipT).width + 44;
    g.fillStyle = mint; g.beginPath(); g.roundRect(622, 582, cw, 46, 23); g.fill();
    g.fillStyle = pal.onMint; g.fillText(chipT, 644, 614);
    g.fillStyle = muted; g.font = F_LAB(24, 500); g.fillText("u = 18 m/s · θ = 60°", 640 + cw, 614);
  } else if (key === "replay") {
    g.fillStyle = muted; g.font = lab(28, 600);
    g.fillText(bn ? "আঁচড়, তার সময়সহ" : "Strokes, with their timing", 1124, 800);
    g.fillStyle = mint; g.beginPath(); g.roundRect(1184, 452, 112, 46, 23); g.fill();
    g.fillStyle = pal.onMint; g.font = F_LAB(24, 700); g.fillText("1–8×", 1210, 484);
    g.fillStyle = ink; g.font = '600 46px "Jost", Georgia, serif'; g.fillText(".rpk", 1318, 490);
  }
}

// ----------------------------------------------------------------- audio ---
// Writing voice (noise → band-pass → gain by pen speed), duster swish, glass
// tick and a low thock. Built lazily inside the shared AudioContext.
const BUFS = new WeakMap();
function noiseBuffers(ac) {
  if (BUFS.has(ac)) return BUFS.get(ac);
  const n = ac.sampleRate * 2, white = ac.createBuffer(1, n, ac.sampleRate), d = white.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const m = Math.round(ac.sampleRate * 0.6), brown = ac.createBuffer(1, m, ac.sampleRate), b = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < m; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
  const v = { white, brown };
  BUFS.set(ac, v);
  return v;
}
function makeVoice(shared) {
  let w = null; // { src, bp, gain }
  const live = new Set();
  const ok = () => !!(shared.soundOn && shared.audio && shared.audio.state !== "closed");
  const vary = () => 1 + (Math.random() * 2 - 1) * 0.06;
  const track = (node, dur) => {
    live.add(node);
    node.onended = () => { live.delete(node); try { node.disconnect(); } catch {} };
    return node;
  };
  function writer() {
    if (w || !ok()) return w;
    const ac = shared.audio, { white } = noiseBuffers(ac);
    w = writeVoice(ac, ac.destination, white);
    return w;
  }
  return {
    write(speed, kind) {
      const v = writer();
      if (!v) return;
      v.kind(kind);
      v.speed(speed);
    },
    lift() {
      if (!w || !shared.audio) return;
      w.speed(0);
    },
    swish() {
      if (!ok()) return;
      const ac = shared.audio, { brown } = noiseBuffers(ac), now = ac.currentTime;
      const s = track(ac.createBufferSource()); s.buffer = brown; s.playbackRate.value = vary();
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1100;
      const g = ac.createGain(); g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.32, now + 0.08); g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      s.connect(lp).connect(g).connect(ac.destination); s.start(now); s.stop(now + 0.62);
    },
    tink() {
      if (!ok()) return;
      const ac = shared.audio, now = ac.currentTime, r = vary();
      for (const [f, a] of [[2650, 0.05], [5310, 0.022]]) {
        const o = track(ac.createOscillator()); o.type = "sine"; o.frequency.value = f * r;
        const g = ac.createGain(); g.gain.setValueAtTime(a, now); g.gain.exponentialRampToValueAtTime(0.0005, now + 0.32);
        o.connect(g).connect(ac.destination); o.start(now); o.stop(now + 0.34);
      }
    },
    thock() {
      if (!ok()) return;
      const ac = shared.audio, now = ac.currentTime, r = vary();
      const o = track(ac.createOscillator()); o.type = "sine";
      o.frequency.setValueAtTime(120 * r, now); o.frequency.exponentialRampToValueAtTime(62 * r, now + 0.16);
      const g = ac.createGain(); g.gain.setValueAtTime(0.28, now); g.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
      o.connect(g).connect(ac.destination); o.start(now); o.stop(now + 0.24);
    },
    stop() {
      if (w) { try { w.stop(); } catch {} w = null; }
      for (const n of live) { try { n.stop(); } catch {} try { n.disconnect(); } catch {} }
      live.clear();
    },
  };
}

// ------------------------------------------------------------------- css ---
// Every class lives under .rk-anyboard; modifiers carry an rk- prefix so the
// shell's global utility classes (.top, .on-*, …) can never reach in.
const CSS = `
.rk-anyboard{position:relative;color:var(--fg,#eef0f2);font-family:var(--font-body,"Jost","Hind Siliguri",system-ui,sans-serif)}
.rk-anyboard .stage{position:sticky;top:0;height:100svh;overflow:hidden;contain:strict;background:var(--bg,#0d0f11);touch-action:pan-y pinch-zoom}
.rk-anyboard .stage.capture{touch-action:none;cursor:crosshair}
.rk-anyboard canvas.gl,.rk-anyboard canvas.flat{position:absolute;inset:0;width:100%;height:100%;display:block}
.rk-anyboard canvas.gl{opacity:0;transition:opacity .12s linear}
.rk-anyboard canvas.flat{z-index:6;opacity:0;pointer-events:none;transition:opacity .12s linear}
.rk-anyboard canvas.flat.on{opacity:1}
.rk-anyboard .copy{position:absolute;inset:0;z-index:3;pointer-events:none}
.rk-anyboard .scrim{position:absolute;inset:0;opacity:0;transition:opacity .45s ease;background:linear-gradient(90deg,color-mix(in srgb,var(--bg,#0d0f11) 78%,transparent) 0%,color-mix(in srgb,var(--bg,#0d0f11) 36%,transparent) 26%,transparent 46%),linear-gradient(0deg,color-mix(in srgb,var(--bg,#0d0f11) 62%,transparent) 0%,transparent 34%)}
.rk-anyboard .scrim.on{opacity:1}
.rk-anyboard .beat{position:absolute;left:clamp(16px,5vw,76px);bottom:13svh;width:min(29rem,calc(100% - 32px));opacity:0;visibility:hidden;transform:translate3d(0,10px,0);transition:opacity .4s ease,transform .5s cubic-bezier(.2,.7,.2,1),visibility 0s linear .4s}
.rk-anyboard .beat.rk-at-top{top:clamp(72px,11svh,120px);bottom:auto}
@media (min-width:761px) and (min-aspect-ratio:5/4){.rk-anyboard .beat:not(.rk-at-top){top:50%;bottom:auto;translate:0 -50%}} /* beside the 3D, at the middle */
.rk-anyboard .beat.on{opacity:1;visibility:visible;transform:none;transition:opacity .4s ease,transform .5s cubic-bezier(.2,.7,.2,1),visibility 0s}
.rk-anyboard .b-intro{width:min(25rem,36vw)}
.rk-anyboard .b-hand{width:min(22rem,27vw);bottom:auto;top:50%;transform:translate3d(0,calc(-50% + 10px),0)}
.rk-anyboard .b-hand.on{transform:translate3d(0,-50%,0)}
.rk-anyboard .b-any{width:min(27rem,34vw)}
.rk-anyboard h2{margin:0;font-family:var(--font-display,"Jost","Hind Siliguri",system-ui,sans-serif);font-weight:650;font-size:clamp(34px,4.2vw,62px);line-height:1.02;letter-spacing:-.02em;font-variation-settings:"opsz" 72;text-wrap:balance}
.rk-anyboard h2 .l2{display:block;margin-top:.3em;font-size:.6em;line-height:1.3;letter-spacing:0;color:var(--muted,#8b939e)}
.rk-anyboard h2 [lang=bn]{font-family:"Hind Siliguri",var(--font-display,serif);font-weight:700;letter-spacing:0;line-height:1.24}
.rk-anyboard h2 .l2[lang=bn]{font-weight:600}
.rk-anyboard h2 .l2[lang=en]{font-weight:500}
.rk-anyboard h3{margin:0 0 12px;font:600 12.5px/1.3 var(--font-body,system-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--mint-ink,#3ee6b0)}
.rk-anyboard h3 .l2{margin-left:.7em;letter-spacing:0;text-transform:none;font-size:14px;font-weight:500;color:var(--muted,#8b939e)}
.rk-anyboard h3 [lang=bn]{letter-spacing:0;text-transform:none;font-size:15px}
.rk-anyboard .beat p{margin:0;font-size:clamp(16px,1.25vw,19px);line-height:1.5;color:var(--fg,#eef0f2);text-wrap:pretty}
.rk-anyboard [lang=bn]{font-family:"Hind Siliguri",var(--font-body,system-ui);word-break:keep-all}
.rk-anyboard .beat p[lang=bn]{line-height:1.62}
.rk-anyboard .beat p.small{margin-top:12px;font-size:13px;line-height:1.45;color:var(--muted,#8b939e)}
.rk-anyboard .beat p.hint{margin-top:16px;font-size:13.5px;color:var(--muted,#8b939e);display:flex;gap:8px;align-items:center}
.rk-anyboard .beat p.rk-touch-hint{display:none}
.rk-anyboard .beat p.hint::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--mint,#20c997)}
.rk-anyboard .now{display:flex;align-items:center;gap:8px;margin-top:16px;font:600 13px/1 var(--font-body,system-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--fg,#eef0f2)}
.rk-anyboard .now [lang=bn]{letter-spacing:0;font-size:14px}
.rk-anyboard .now::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--mint,#20c997);box-shadow:0 0 0 4px color-mix(in srgb,var(--mint,#20c997) 22%,transparent)}
.rk-anyboard .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.rk-anyboard .ui{position:absolute;inset:0;z-index:4;pointer-events:none}
.rk-anyboard .ui button{pointer-events:auto;-webkit-tap-highlight-color:transparent}
.rk-anyboard button:focus-visible{outline:2px solid var(--mint,#20c997);outline-offset:2px}
.rk-anyboard .clk{position:absolute;left:50%;top:clamp(72px,12svh,120px);transform:translate3d(-50%,6px,0);padding:9px 16px;border-radius:999px;border:1px solid var(--line,#2a2f35);background:color-mix(in srgb,var(--bg,#0d0f11) 70%,transparent);font:600 14px/1 var(--font-body,system-ui);font-variant-numeric:tabular-nums;color:var(--fg,#eef0f2);opacity:0;transition:opacity .5s ease,transform .6s cubic-bezier(.2,.7,.2,1);z-index:7}
.rk-anyboard .clk.on{opacity:1;transform:translate3d(-50%,0,0)}
.rk-anyboard .labels{position:absolute;inset:0;opacity:0;visibility:hidden;transition:opacity .35s ease,visibility 0s linear .35s}
.rk-anyboard .labels.on{opacity:1;visibility:visible;transition:opacity .35s ease,visibility 0s}
.rk-anyboard .labels svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.rk-anyboard .labels path{fill:none;stroke:var(--mint,#20c997);stroke-width:1.3;opacity:.8;transition:opacity .2s}
.rk-anyboard .labels circle{fill:var(--bg,#0d0f11);stroke:var(--mint,#20c997);stroke-width:2}
.rk-anyboard .labels.dim path:not(.hot){opacity:.32}
.rk-anyboard .labels h3.lh{position:absolute;left:clamp(16px,5vw,76px);top:clamp(72px,11svh,118px);margin:0;pointer-events:none}
.rk-anyboard .lbl{position:absolute;left:0;top:0;display:block;width:max-content;max-width:min(16.5rem,22vw);padding:9px 13px 10px;border:0;border-radius:12px;background:color-mix(in srgb,var(--bg,#0d0f11) 72%,transparent);color:var(--muted,#8b939e);font:400 13px/1.45 var(--font-body,system-ui);text-align:left;cursor:pointer;will-change:transform;transition:background-color .2s,color .2s,box-shadow .2s,opacity .25s}
.rk-anyboard .lbl.rk-l{text-align:right}
.rk-anyboard .lbl b{display:inline;color:var(--fg,#eef0f2);font-weight:650;font-size:15.5px}
.rk-anyboard .lbl i{font-style:normal;font-weight:600;font-size:11px;letter-spacing:.1em;color:var(--mint-ink,#3ee6b0);margin-right:8px;font-variant-numeric:tabular-nums}
.rk-anyboard .lbl.rk-l i{margin:0 8px 0 0}
.rk-anyboard .lbl .tx{display:none;margin-top:5px}
.rk-anyboard .lbl.hot{color:var(--fg,#eef0f2);background:color-mix(in srgb,var(--bg,#0d0f11) 88%,transparent);box-shadow:inset 0 0 0 1px var(--mint,#20c997)}
.rk-anyboard .lbl.hot{width:min(16.5rem,22vw)}
.rk-anyboard .lbl.hot .tx{display:block}
.rk-anyboard .labels.dim .lbl:not(.hot){opacity:.62}
.rk-anyboard .labels.rk-full .lbl{width:min(16.5rem,22vw)}
.rk-anyboard .labels.rk-full .lbl .tx{display:block}
.rk-anyboard .lcard{display:none}
/* Portrait: numbered pins on the plates, one caption card below. */
.rk-anyboard .labels.rk-pins .lbl{width:24px;height:24px;padding:0;border-radius:50%;display:grid;place-items:center;background:color-mix(in srgb,var(--bg,#0d0f11) 35%,transparent);box-shadow:inset 0 0 0 1.5px var(--mint,#20c997)}
.rk-anyboard .labels.rk-pins .lbl b,.rk-anyboard .labels.rk-pins .lbl .tx{display:none}
.rk-anyboard .labels.rk-pins .lbl i{margin:0;letter-spacing:0;font-size:10.5px}
.rk-anyboard .labels.rk-pins .lbl.hot{background:var(--mint,#20c997)}
.rk-anyboard .labels.rk-pins .lbl.hot i{color:#04241b}
.rk-anyboard .labels.rk-pins .lcard{display:block;position:absolute;left:16px;right:16px;bottom:max(18px,3svh);padding:13px 15px 14px;border-radius:14px;border:1px solid var(--line,#2a2f35);background:color-mix(in srgb,var(--bg,#0d0f11) 90%,transparent);font:400 14px/1.5 var(--font-body,system-ui);color:var(--muted,#8b939e)}
.rk-anyboard .lcard b{display:block;margin-bottom:3px;color:var(--fg,#eef0f2);font-weight:650;font-size:16px}
.rk-anyboard .lcard i{font-style:normal;font-weight:600;font-size:11.5px;letter-spacing:.1em;color:var(--mint-ink,#3ee6b0);margin-right:8px}
/* With a mouse the board's own Classic toolbar is the picker; this pill stays for the keyboard (shown on focus) and for touch, where the board's buttons are too small to tap. */
@media (pointer:fine) and (min-width:761px){.rk-anyboard .tools:not(:focus-within) button,.rk-anyboard .tools:not(:focus-within) .sep{position:absolute;width:1px;height:1px;min-height:0;padding:0;overflow:hidden;clip-path:inset(50%)}
.rk-anyboard .tools:not(:focus-within){padding:0;border-color:transparent;background:none;box-shadow:none}}
.rk-anyboard .tools{position:absolute;left:var(--tools-x,50%);bottom:max(16px,3.2svh);display:flex;gap:4px;padding:5px;border-radius:999px;background:color-mix(in srgb,var(--bg,#0d0f11) 86%,transparent);border:1px solid var(--line,#2a2f35);box-shadow:0 18px 40px -18px rgba(0,0,0,.55);transform:translate3d(-50%,14px,0);opacity:0;visibility:hidden;transition:opacity .3s,transform .4s cubic-bezier(.2,.7,.2,1),visibility 0s linear .3s}
.rk-anyboard .tools.on{pointer-events:auto;opacity:1;visibility:visible;transform:translate3d(-50%,0,0);transition:opacity .3s,transform .4s cubic-bezier(.2,.7,.2,1),visibility 0s}
.rk-anyboard .tools button,.rk-anyboard .shells button{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 15px;border:0;border-radius:999px;background:transparent;color:var(--fg,#eef0f2);font:600 14px/1 var(--font-body,system-ui);cursor:pointer;white-space:nowrap;transition:background-color .2s,color .2s}
.rk-anyboard .tools button:hover,.rk-anyboard .shells button:hover{background:color-mix(in srgb,var(--fg,#eef0f2) 8%,transparent)}
.rk-anyboard .tools button[aria-pressed=true],.rk-anyboard .shells button[aria-pressed=true]{background:var(--mint,#20c997);color:#04241b}
.rk-anyboard .tools button.rk-demo{background:color-mix(in srgb,var(--mint,#20c997) 22%,transparent)}
.rk-anyboard .tools .tip{position:absolute;left:6px;bottom:calc(100% + 12px);width:max-content;max-width:min(78vw,300px);padding:9px 12px;border-radius:12px;background:var(--fg,#eef0f2);color:var(--bg,#0d0f11);font:600 13px/1.35 var(--font-body,system-ui);pointer-events:none;transition:opacity .25s}
.rk-anyboard .tools .tip::after{content:"";position:absolute;left:18px;top:100%;border:7px solid transparent;border-top-color:var(--fg,#eef0f2)}
.rk-anyboard .tools.rk-picked .tip{opacity:0}
.rk-anyboard .tools .sep{width:1px;margin:8px 3px;background:var(--line,#2a2f35)}
.rk-anyboard .tools svg{width:16px;height:16px;flex:none}
.rk-anyboard .readout{position:absolute;right:clamp(16px,4vw,56px);bottom:13svh;padding:13px 17px;border-radius:14px;border:1px solid var(--line,#2a2f35);background:color-mix(in srgb,var(--bg,#0d0f11) 84%,transparent);font:500 14px/1.6 var(--font-body,system-ui);font-variant-numeric:tabular-nums;text-align:right;opacity:0;visibility:hidden;transition:opacity .35s,visibility 0s linear .35s}
.rk-anyboard .readout.on{opacity:1;visibility:visible;transition:opacity .35s,visibility 0s}
.rk-anyboard .readout b{font-weight:650;color:var(--fg,#eef0f2)}
.rk-anyboard .readout span{color:var(--muted,#8b939e)}
.rk-anyboard .readout em{font-style:normal;color:var(--mint-ink,#3ee6b0)}
.rk-anyboard .shells{display:inline-flex;gap:3px;margin-top:18px;padding:4px;border-radius:999px;background:color-mix(in srgb,var(--bg,#0d0f11) 86%,transparent);border:1px solid var(--line,#2a2f35);pointer-events:auto}
.rk-anyboard .shells button{min-height:36px;padding:0 13px;font-size:13.5px}
.rk-anyboard .play{display:inline-flex;align-items:center;gap:8px;margin-top:16px;min-height:40px;padding:0 16px;border:1px solid var(--line,#2a2f35);border-radius:999px;background:color-mix(in srgb,var(--bg,#0d0f11) 86%,transparent);color:var(--fg,#eef0f2);font:600 14px/1 var(--font-body,system-ui);cursor:pointer;pointer-events:auto}
.rk-anyboard .play:hover{background:color-mix(in srgb,var(--fg,#eef0f2) 8%,transparent)}
.rk-anyboard .play[aria-pressed=true]{background:var(--mint,#20c997);border-color:var(--mint,#20c997);color:#04241b}
.rk-anyboard .dbg{position:absolute;left:8px;top:8px;z-index:9;padding:6px 8px;border-radius:6px;background:rgba(0,0,0,.66);color:#9ef5d2;font:11px/1.4 ui-monospace,monospace;white-space:pre;pointer-events:none}
/* 2D fallback (no WebGL): CSS-drawn device, CSS 3D exploded cards, 2D wall. */
.rk-anyboard .fb{position:absolute;inset:0;z-index:1;display:none;perspective:1200px}
.rk-anyboard.rk-mode-2d .fb{display:block}
.rk-anyboard .fb-tilt{position:absolute;left:61%;top:46%;width:min(56vw,96svh);aspect-ratio:16/9;transform-style:preserve-3d;will-change:transform}
.rk-anyboard .fb-dev{position:absolute;inset:0;border-radius:14px;transition:opacity .2s}
.rk-anyboard .fb-dev canvas{position:absolute;inset:0;width:100%;height:100%;border-radius:6px;display:block;touch-action:inherit}
.rk-anyboard .fb-dev .frame{position:absolute;inset:-2.2%;border-radius:16px;background:linear-gradient(160deg,#2a2e33,#16181b 60%,#0e1012);box-shadow:0 40px 80px -30px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.08);transition:all .2s}
.rk-anyboard .fb-dev .frame::after{content:"";position:absolute;left:50%;top:1.2%;width:7px;height:7px;margin-left:-3px;border-radius:50%;background:#050607;box-shadow:inset 0 0 0 1px #2d3238}
.rk-anyboard .fb-dev .sheen{position:absolute;inset:0;border-radius:6px;pointer-events:none;background:linear-gradient(115deg,rgba(255,255,255,.10),rgba(255,255,255,0) 34%,rgba(255,255,255,0) 70%,rgba(255,255,255,.05))}
.rk-anyboard .fb-dev .extra{position:absolute;pointer-events:none;transition:opacity .2s}
.rk-anyboard .fb-dev[data-rk-shell=projector] .frame{inset:-14% -6%;border-radius:2px;background:#e8e6de;box-shadow:none}
.rk-anyboard .fb-dev[data-rk-shell=projector] .frame::after{display:none}
.rk-anyboard .fb-dev[data-rk-shell=projector] .sheen{background:none}
.rk-anyboard .fb-dev[data-rk-shell=projector] .cone{opacity:1}
.rk-anyboard .fb-dev .cone{left:30%;right:30%;top:-58%;height:58%;opacity:0;background:linear-gradient(180deg,rgba(255,243,231,.0),rgba(255,243,231,.22));clip-path:polygon(46% 0,54% 0,100% 100%,0 100%)}
.rk-anyboard .fb-dev[data-rk-shell=laptop] .frame{inset:-4% -4% -6%;border-radius:18px 18px 8px 8px}
.rk-anyboard .fb-dev[data-rk-shell=laptop] .base{opacity:1}
.rk-anyboard .fb-dev .base{left:-12%;right:-12%;top:106%;height:9%;opacity:0;border-radius:4px 4px 18px 18px;background:linear-gradient(180deg,#3a3f45,#1d2024);box-shadow:0 30px 40px -20px rgba(0,0,0,.6)}
.rk-anyboard .fb-dev[data-rk-shell=tablet] .frame{inset:-3.4%;border-radius:28px}
.rk-anyboard .fb-dev[data-rk-shell=tablet] .pen{opacity:1}
.rk-anyboard .fb-dev .pen{left:10%;right:10%;top:-9%;height:2.2%;opacity:0;border-radius:99px;background:linear-gradient(180deg,#fff,#d9dde2);box-shadow:inset -26px 0 0 -20px var(--mint,#20c997)}
.rk-anyboard .fb-x{position:absolute;inset:0;transform-style:preserve-3d;pointer-events:none}
.rk-anyboard .fb-card{position:absolute;inset:0;border-radius:8px;border:1px solid color-mix(in srgb,var(--mint,#20c997) 38%,transparent);background:color-mix(in srgb,var(--bg,#0d0f11) 30%,transparent);opacity:0;transition:box-shadow .2s,border-color .2s}
.rk-anyboard .fb-card canvas{width:100%;height:100%;display:block;border-radius:8px}
.rk-anyboard .fb-card.hot{border-color:var(--mint,#20c997);box-shadow:0 0 0 1px var(--mint,#20c997),0 0 28px -6px var(--mint,#20c997)}
.rk-anyboard canvas.fb-wall{position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .3s}
.rk-anyboard canvas.fb-wall.on{opacity:1}
@media (max-width:760px){
 .rk-anyboard .beat,.rk-anyboard .b-intro,.rk-anyboard .b-any,.rk-anyboard .b-hand{left:16px;width:calc(100% - 32px);bottom:calc(max(16px,3.2svh) + 66px);top:auto;transform:translate3d(0,10px,0)}
 .rk-anyboard .b-hand.on{transform:none}
 .rk-anyboard .b-intro,.rk-anyboard .b-any{bottom:max(22px,4svh)}
 .rk-anyboard h2{font-size:clamp(32px,9vw,44px)}
 .rk-anyboard .beat.rk-at-top{top:64px}
 .rk-anyboard .scrim{background:linear-gradient(0deg,color-mix(in srgb,var(--bg,#0d0f11) 88%,transparent) 0%,color-mix(in srgb,var(--bg,#0d0f11) 55%,transparent) 30%,transparent 52%)}
 .rk-anyboard .labels h3.lh{left:16px;top:64px}
 .rk-anyboard .tools{left:50%}
 .rk-anyboard .tools .tip{display:none}
 .rk-anyboard .beat p.rk-touch-hint{display:flex;margin-top:10px}
 .rk-anyboard .tools button,.rk-anyboard .shells button{padding:0 11px;font-size:13px}
 .rk-anyboard .tools button .t{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
 .rk-anyboard .b-100k{bottom:calc(max(16px,3.2svh) + 92px)}
 .rk-anyboard .readout{left:16px;right:16px;bottom:max(16px,3.2svh);text-align:left;font-size:13px}
 .rk-anyboard .fb-tilt{left:50%;top:34%;width:92vw}
}
@media (prefers-reduced-motion:reduce){
 .rk-anyboard .beat,.rk-anyboard .beat.on{transition:opacity .2s,visibility 0s linear .2s}
 .rk-anyboard .tools,.rk-anyboard .tools.on{transition:opacity .2s}
}
`;

const ICON = {
  pen: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 13.5l1-3.6 7.6-7.6a1.5 1.5 0 0 1 2.1 0l.5.5a1.5 1.5 0 0 1 0 2.1l-7.6 7.6-3.6 1z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  hl: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13h10" stroke="currentColor" stroke-width="3" stroke-linecap="round" opacity=".5"/><path d="M5 10l5.5-7 2.5 2-5.5 7H5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
  laser: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="11" cy="5" r="2.2" fill="currentColor"/><path d="M2.5 13.5L9 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".55"/></svg>',
  duster: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="5" width="12" height="6" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2.5 9h11" stroke="currentColor" stroke-width="1.5"/></svg>',
  undo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4L2.5 7l3 3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 7h6.5a3.5 3.5 0 0 1 0 7H7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
};

/** Two-language line: the page language first. */
function bi(en, bn, lang, tag = "span") {
  const a = `<${tag} lang="en">${en}</${tag}>`, b = `<${tag} class="l2" lang="bn">${bn}</${tag}>`;
  return lang === "bn" ? `<${tag} lang="bn">${bn}</${tag}><${tag} class="l2" lang="en">${en}</${tag}>` : a + b;
}

function buildDOM(container, lang, phone, reduce) {
  container.classList.add("rk-anyboard");
  const style = document.createElement("style");
  style.textContent = CSS;
  const stage = document.createElement("div");
  stage.className = "stage";
  const T = (o) => (lang === "bn" ? o.bn : o.en);
  // Headings are bilingual (A4); captions are one language, the page's (as in the other chapters).
  const para = (o, cls = "") => `<p${cls ? ` class="${cls}"` : ""} lang="${lang}">${T(o)}</p>`;
  const touchy = phone || matchMedia("(pointer: coarse)").matches;
  const L = (l) => (lang === "bn" ? `<i>০${bnDigits(LAYERS.indexOf(l) + 1)}</i><b lang="bn">${l.titleBn}</b><span class="tx" lang="bn">${l.textBn}</span>` : `<i>0${LAYERS.indexOf(l) + 1}</i><b>${l.title}</b><span class="tx">${l.text}</span>`);
  stage.innerHTML = `
    <canvas class="gl" aria-hidden="true"></canvas>
    <div class="fb" aria-hidden="true">
      <canvas class="fb-wall"></canvas>
      <div class="fb-tilt">
        <div class="fb-dev" data-rk-shell="panel"><div class="frame"></div><span class="extra cone"></span><span class="extra base"></span><span class="extra pen"></span><canvas class="fb-c"></canvas><div class="sheen"></div></div>
        <div class="fb-x">${LAYERS.map((l, i) => `<div class="fb-card" data-i="${i}"><canvas></canvas></div>`).join("")}</div>
      </div>
    </div>
    <canvas class="flat" aria-hidden="true"></canvas>
    <div class="clk" aria-hidden="true" lang="${lang}">${T(COPY.clock)}</div>
    <div class="copy">
      <div class="scrim"></div>
      <section class="beat b-intro"><h2>${bi(COPY.h2.en, COPY.h2.bn, lang)}</h2><p class="sr" lang="${lang}">${T(COPY.layersAlt)}</p></section>
      <section class="beat b-hand"><h3>${bi(COPY.h3.hand.en, COPY.h3.hand.bn, lang)}</h3>${para(COPY.palm)}${touchy ? `<p class="hint rk-touch-hint" lang="${lang}">${T(COPY.touchHint)}</p>` : `<p class="hint" lang="${lang}">${T(COPY.mouseHint)}</p>`}${reduce ? `<button type="button" class="play" aria-pressed="false"${lang === "bn" ? ' lang="bn"' : ""}>▶ ${lang === "bn" ? "ডেমো চালান" : "Play the demo"}</button>` : ""}<p class="sr" lang="${lang}">${T(COPY.demoAlt)}</p></section>
      <section class="beat b-100k"><h3>${bi(COPY.h3.k100.en, COPY.h3.k100.bn, lang)}</h3>${para(COPY.k100)}<p class="small" lang="${lang}">${T(COPY.note100k)}</p></section>
      <section class="beat b-any"><h3>${bi(COPY.h3.any.en, COPY.h3.any.bn, lang)}</h3>${para(COPY.any)}<div class="now" aria-live="polite"></div>
        <div class="shells" role="group" aria-label="${lang === "bn" ? "বোর্ডের হার্ডওয়্যার" : "Board hardware"}">
          ${SHELLS.map((s, i) => `<button type="button" data-shell-i="${i}" aria-pressed="${i === 0}">${lang === "bn" ? `<span lang="bn">${s.chipBn}</span>` : s.chip}</button>`).join("")}
        </div>
      </section>
    </div>
    <div class="ui">
      <div class="labels">
        <svg aria-hidden="true">${LAYERS.map(() => '<path d=""/>').join("")}${LAYERS.map(() => '<circle r="4" cx="-10" cy="-10"/>').join("")}</svg>
        <h3 class="lh">${bi(COPY.h3.layers.en, COPY.h3.layers.bn, lang)}</h3>
        ${LAYERS.map((l, i) => `<button class="lbl" type="button" data-i="${i}">${L(l)}</button>`).join("")}
        <div class="lcard" aria-live="polite"></div>
      </div>
      <div class="tools" role="toolbar" aria-label="${lang === "bn" ? "বোর্ডের টুল" : "Board tools"}">
        ${TOOLS.map((t) => `<button type="button" data-tool="${t.key}" aria-pressed="false">${ICON[t.key]}<span class="t"${lang === "bn" ? ' lang="bn"' : ""}>${T(t)}</span></button>`).join("")}
        <span class="sep" aria-hidden="true"></span>
        <button type="button" data-undo aria-keyshortcuts="Control+Z Meta+Z">${ICON.undo}<span class="t">Undo</span></button>
        ${touchy ? `<span class="tip" lang="${lang}">${T(COPY.touchHint)}</span>` : ""}
      </div>
      <div class="readout" role="status" aria-live="off" lang="${lang}"><b class="r1"></b><br><span class="r2"></span></div>
    </div>`;
  container.append(style, stage);
  const q = (s) => stage.querySelector(s), qa = (s) => [...stage.querySelectorAll(s)];
  return {
    style, stage,
    gl: q("canvas.gl"), flat: q("canvas.flat"),
    copy: q(".copy"), scrim: q(".scrim"), clk: q(".clk"),
    beats: { intro: q(".b-intro"), hand: q(".b-hand"), k100: q(".b-100k"), any: q(".b-any") },
    now: q(".now"),
    labels: q(".labels"), lh: q(".labels h3"), paths: qa(".labels path"), dots: qa(".labels circle"), lbls: qa(".lbl"), lcard: q(".lcard"),
    tools: q(".tools"), toolBtns: qa(".tools button[data-tool]"), undo: q(".tools button[data-undo]"),
    readout: q(".readout"), r1: q(".r1"), r2: q(".r2"), play: q(".play"),
    shells: q(".shells"), shellBtns: qa(".shells button[data-shell-i]"),
    fb: q(".fb"), fbTilt: q(".fb-tilt"), fbDev: q(".fb-dev"), fbCanvas: q(".fb-c"), fbX: q(".fb-x"), fbCards: qa(".fb-card"), fbWall: q(".fb-wall"),
  };
}

// ------------------------------------------------------------- ink model ---
// The board's content as canvases in ink space: the painted Blank Board (bg),
// the morning page, the visitor's strokes, the highlighter (kept under the
// chalk), a short-lived "wet" layer for fresh ink, and a 512² erase mask that
// the screen shader samples for the page. Every visitor action is an op, so
// Undo replays the list without the last op (wipes included).
function createInk(texW, texH, dark0, lang, withLight = true) {
  const k = texW / INK_W;
  const cv = {
    bg: makeCanvas(texW, texH), page: makeCanvas(texW, texH), user: makeCanvas(texW, texH), hl: makeCanvas(texW, texH),
    wet: makeCanvas(texW / 2, texH / 2), mask: makeCanvas(512, 512), pageM: makeCanvas(texW, texH),
    // The same page in whiteboard colours: what a projector throws on a wall (dark ink on light).
    pageL: makeCanvas(withLight ? texW : 2, withLight ? texH : 2),
  };
  const cx = {};
  for (const key in cv) cx[key] = cv[key].getContext("2d");
  let dark = dark0, pal = palOf(dark), tl = null;
  const ops = [];
  let cur = null;
  const wet = []; // recent pen segments [x0, y0, x1, y1, w, t]
  let wetShown = false;
  /** Drop the oldest n entries in place (splice would allocate the removed array every frame). */
  const dropWet = (n) => { wet.copyWithin(0, n); wet.length -= n; };
  const flags = { bg: true, page: true, user: true, hl: true, mask: true, wet: true, pageM: true, pageL: true };
  if (cv.pageL.width > 2) {
    const g = cx.pageL;
    g.setTransform(k, 0, 0, k, 0, 0);
    const tlL = buildPage(false, lang);
    inkRender(g, tlL, 1e9, LIGHT);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  function paintStatic() {
    paintBoard(cx.bg, texW, texH, dark ? "dark" : "light");
    tl = buildPage(dark, lang);
    const g = cx.page;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, texW, texH);
    g.setTransform(k, 0, 0, k, 0, 0);
    inkRender(g, tl, 1e9, pal);
    g.setTransform(1, 0, 0, 1, 0, 0);
    flags.bg = flags.page = true;
  }
  function resetLayers() {
    for (const key of ["user", "hl"]) { cx[key].setTransform(1, 0, 0, 1, 0, 0); cx[key].clearRect(0, 0, texW, texH); }
    cx.mask.setTransform(1, 0, 0, 1, 0, 0); cx.mask.globalCompositeOperation = "source-over"; cx.mask.fillStyle = "#fff"; cx.mask.fillRect(0, 0, 512, 512);
    cx.pageM.setTransform(1, 0, 0, 1, 0, 0); cx.pageM.globalCompositeOperation = "source-over"; cx.pageM.clearRect(0, 0, texW, texH); cx.pageM.drawImage(cv.page, 0, 0);
    flags.user = flags.hl = flags.mask = flags.pageM = true;
  }
  function seg2(op, i) {
    const a = op.pts, g = op.kind === "hl" ? cx.hl : cx.user;
    const x0 = a[i - 3], y0 = a[i - 2], x1 = a[i], y1 = a[i + 1], w = a[i + 2];
    g.globalCompositeOperation = "source-over";
    g.lineCap = "round"; g.lineJoin = "round";
    g.strokeStyle = op.kind === "hl" ? (dark ? "#ffd43b" : "#ffe066") : pal.ink;
    g.lineWidth = w * k;
    g.beginPath(); g.moveTo(x0 * k, y0 * k); g.lineTo(x1 * k, y1 * k); g.stroke();
  }
  function dot(op) {
    const a = op.pts, g = op.kind === "hl" ? cx.hl : cx.user;
    g.globalCompositeOperation = "source-over";
    g.fillStyle = op.kind === "hl" ? (dark ? "#ffd43b" : "#ffe066") : pal.ink;
    g.beginPath(); g.arc(a[0] * k, a[1] * k, (a[2] * k) / 2, 0, Math.PI * 2); g.fill();
  }
  function wipeDisc(x, y, r) {
    for (const key of ["user", "hl", "pageM"]) {
      const g = cx[key];
      g.globalCompositeOperation = "destination-out";
      g.beginPath(); g.arc(x * k, y * k, r * k, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = "source-over";
    }
    const g = cx.mask, sx = 512 / INK_W, sy = 512 / INK_H;
    g.fillStyle = "#000";
    g.beginPath(); g.ellipse(x * sx, y * sy, r * sx, r * sy, 0, 0, Math.PI * 2); g.fill();
    flags.user = flags.hl = flags.mask = flags.pageM = true;
  }
  function replay() {
    resetLayers();
    for (const op of ops) {
      if (op.kind === "wipe") for (let i = 0; i < op.pts.length; i += 3) wipeDisc(op.pts[i], op.pts[i + 1], op.pts[i + 2]);
      else { dot(op); for (let i = 3; i < op.pts.length; i += 3) seg2(op, i); }
    }
  }

  paintStatic();
  resetLayers();

  return {
    cv, flags, k, texW, texH,
    get page() { return tl; },
    get pal() { return pal; },
    get dark() { return dark; },
    get count() { return ops.length; },
    get active() { return cur; },
    setTheme(d) {
      if (d === dark) return;
      dark = d; pal = palOf(d);
      paintStatic(); replay();
    },
    /** kind: "pen" | "hl" | "wipe"; x, y in ink space; w = width (pen/hl) or radius (wipe). */
    begin(kind, x, y, w) {
      cur = { kind, pts: [x, y, w] };
      ops.push(cur);
      if (kind === "wipe") wipeDisc(x, y, w);
      else { dot(cur); flags[kind === "hl" ? "hl" : "user"] = true; }
      return cur;
    },
    point(x, y, w, now) {
      if (!cur) return 0;
      const a = cur.pts, lx = a[a.length - 3], ly = a[a.length - 2], d = Math.hypot(x - lx, y - ly);
      if (cur.kind === "wipe") {
        // Fill the gap with discs so a fast palm leaves no islands.
        const step = Math.max(4, w * 0.45), n = Math.min(24, Math.ceil(d / step));
        for (let i = 1; i <= n; i++) { const t = i / n, px = lx + (x - lx) * t, py = ly + (y - ly) * t; a.push(px, py, w); wipeDisc(px, py, w); }
        return d;
      }
      if (d < 0.8) return 0;
      a.push(x, y, w);
      seg2(cur, a.length - 3);
      flags[cur.kind === "hl" ? "hl" : "user"] = true;
      if (cur.kind === "pen") { wet.push(lx, ly, x, y, w, now); if (wet.length > 6 * 160) dropWet(6); }
      return d;
    },
    end() { cur = null; },
    cancel() {
      if (!cur) return;
      const i = ops.indexOf(cur);
      if (i >= 0) ops.splice(i, 1);
      cur = null;
      replay();
    },
    undo() {
      if (cur || !ops.length) return false;
      ops.pop();
      replay();
      return true;
    },
    clearAll() { ops.length = 0; cur = null; this.clearWet(); replay(); },
    /** Fresh ink only exists while someone is writing: drop it (array and canvas). */
    clearWet() {
      wet.length = 0;
      cx.wet.setTransform(1, 0, 0, 1, 0, 0); cx.wet.clearRect(0, 0, cv.wet.width, cv.wet.height);
      wetShown = false; flags.wet = true;
    },
    get wetLive() { return wetShown || wet.length > 0; },
    /** Fresh ink younger than 400 ms, redrawn into the half-res wet layer. Returns true if it changed. */
    updateWet(now) {
      let n = 0;
      while (n < wet.length && now - wet[n + 5] > 400) n += 6;
      if (n) dropWet(n);
      if (!wet.length && !wetShown) return false;
      const g = cx.wet, h = k / 2;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.wet.width, cv.wet.height);
      g.lineCap = "round"; g.strokeStyle = pal.ink;
      for (let i = 0; i < wet.length; i += 6) {
        g.globalAlpha = 1 - (now - wet[i + 5]) / 400;
        g.lineWidth = wet[i + 4] * h * 1.15;
        g.beginPath(); g.moveTo(wet[i] * h, wet[i + 1] * h); g.lineTo(wet[i + 2] * h, wet[i + 3] * h); g.stroke();
      }
      g.globalAlpha = 1;
      wetShown = wet.length > 0;
      flags.wet = true;
      return true;
    },
    /** 2D compositor (fallback and posters): the board as the screen shader would show it. */
    compose(g, W, H, laser) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
      g.drawImage(cv.bg, 0, 0, W, H);
      g.globalAlpha = 0.42; g.globalCompositeOperation = dark ? "screen" : "multiply";
      g.drawImage(cv.hl, 0, 0, W, H);
      g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
      g.drawImage(cv.pageM, 0, 0, W, H);
      g.drawImage(cv.user, 0, 0, W, H);
      if (dark) { g.globalCompositeOperation = "lighter"; g.globalAlpha = 0.5; g.drawImage(cv.wet, 0, 0, W, H); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; }
      if (laser && laser.n) {
        const s = W / INK_W;
        g.lineCap = "round"; g.globalCompositeOperation = dark ? "lighter" : "source-over";
        for (let i = 1; i < laser.n; i++) {
          let q = laser.at(i - 1);
          const ax = q[0], ay = q[1], aa = q[2], f = 1 - i / laser.n;
          q = laser.at(i);
          g.strokeStyle = `rgba(32,201,151,${(0.85 * f * aa).toFixed(3)})`;
          g.lineWidth = (2 + 8 * f) * s;
          g.beginPath(); g.moveTo(ax * s, ay * s); g.lineTo(q[0] * s, q[1] * s); g.stroke();
        }
        const h0 = laser.at(0);
        if (h0[2] > 0.02) {
          g.fillStyle = `rgba(62,230,176,${h0[2].toFixed(3)})`;
          g.beginPath(); g.arc(h0[0] * s, h0[1] * s, 9 * s, 0, Math.PI * 2); g.fill();
        }
        g.globalCompositeOperation = "source-over";
      }
    },
  };
}

/** The laser trail: the last 24 positions, newest first, each with its own fade. */
function createLaser() {
  const N = 24, xs = new Float32Array(N), ys = new Float32Array(N), ts = new Float64Array(N);
  let n = 0, on = false;
  const out = [0, 0, 0];
  return {
    get n() { return n; },
    get on() { return on; },
    push(x, y, now) {
      for (let i = Math.min(n, N - 1); i > 0; i--) { xs[i] = xs[i - 1]; ys[i] = ys[i - 1]; ts[i] = ts[i - 1]; }
      xs[0] = x; ys[0] = y; ts[0] = now; n = Math.min(N, n + 1); on = true;
    },
    lift() { on = false; },
    /** [x, y, alpha] of point i (0 = head); alpha fades with age. */
    at(i, now = performance.now()) {
      out[0] = xs[i]; out[1] = ys[i];
      out[2] = clamp(1 - (now - ts[i]) / (on && i === 0 ? 1e9 : 320), 0, 1);
      return out;
    },
    alive(now) { return n > 0 && (on || now - ts[0] < 340); },
    clear() { n = 0; on = false; },
  };
}

// --------------------------------------------------------------- shaders ---
// Every ShaderMaterial ends with the tone-mapping and colour-space chunks: they
// are no-ops inside the composer (linear HDR target) and correct on the low
// tier, which renders straight to the screen.
const OUT_CHUNKS = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";

// The glass: the Blank Board, the highlighter under the chalk, the page (through
// the erase mask), the visitor's ink, and fresh "wet" ink that blooms in the dark.
const SCREEN_PARS = /* glsl */ `
uniform sampler2D uPage;
uniform sampler2D uUser;
uniform sampler2D uHl;
uniform sampler2D uWet;
uniform sampler2D uMask;
uniform float uDark;
uniform float uReveal;
uniform float uClear;
uniform float uExplode;
uniform float uCover;
uniform float uExposure;
uniform float uEmit;
uniform float uInv;
uniform float uProj;
uniform sampler2D uPageL;
float rkHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// Inverse of Khronos PBR Neutral (peak compression, then the toe), so the glass
// at the cover pose shows the Blank Board's exact colours for the door crossfade.
vec3 rkInvNeutral(vec3 c) {
  float pk = max(c.r, max(c.g, c.b));
  if (pk > 0.76) { float np = min(pk, 0.985); float px = 0.0576 / (1.0 - np) - 0.24 + 0.76; c *= px / pk; }
  float mn = min(c.r, min(c.g, c.b));
  float off = mn < 0.04 ? sqrt(max(mn, 0.0) / 6.25) - mn : 0.04;
  return c + off;
}
`;
const SCREEN_FRAG = /* glsl */ `
vec2 suv = vEmissiveMapUv;
float rkEa = uReveal * 1.12 - 0.06;
float rkEb = uClear * 1.12 - 0.06;
float rkVis = (1.0 - smoothstep(rkEa - 0.06, rkEa + 0.06, suv.x)) * smoothstep(rkEb - 0.06, rkEb + 0.06, suv.x);
vec3 rkC = texture2D(emissiveMap, suv).rgb;
vec4 rkHl = texture2D(uHl, suv);
float rkHa = rkHl.a * 0.42 * rkVis;
rkC = mix(mix(rkC, rkC * rkHl.rgb, rkHa), 1.0 - (1.0 - rkC) * (1.0 - rkHl.rgb * rkHa), uDark);
float rkGr = rkHash(floor(suv * vec2(1400.0, 788.0)));
float rkM = texture2D(uMask, suv).r;
vec4 rkPg = texture2D(uPage, suv);
float rkLp = step(0.35, dot(rkPg.rgb, vec3(0.299, 0.587, 0.114)));
rkC = mix(rkC, rkPg.rgb, rkPg.a * rkM * rkVis * mix(1.0, 0.68 + 0.32 * rkGr, uDark * rkLp));
rkC += uDark * rkPg.rgb * rkPg.a * (1.0 - rkM) * 0.05 * rkVis;
vec4 rkUs = texture2D(uUser, suv);
float rkLu = step(0.35, dot(rkUs.rgb, vec3(0.299, 0.587, 0.114)));
rkC = mix(rkC, rkUs.rgb, rkUs.a * rkVis * mix(1.0, 0.7 + 0.3 * rkGr, uDark * rkLu));
vec4 rkWt = texture2D(uWet, suv);
rkC += mix(vec3(0.1), rkWt.rgb * 0.32, uDark) * rkWt.a * rkVis;
// Exploded: the display layer shows the blank board (no page), so the plates read on a clean ground.
rkC = mix(rkC, texture2D(emissiveMap, suv).rgb, uExplode);
// A projector adds light to a wall. Teachers project the whiteboard page: dark ink on a lit wall.
vec3 rkWall = vec3(0.80, 0.79, 0.76);
#ifdef RK_PROJ_PAGE
vec3 rkP = vec3(0.905, 0.91, 0.9);
rkP *= mix(vec3(1.0), vec3(1.0, 0.86, 0.32), rkHl.a * 0.55 * rkVis);
vec4 rkPl = texture2D(uPageL, suv);
rkP = mix(rkP, rkPl.rgb, rkPl.a * rkM * rkVis);
rkP = mix(rkP, vec3(0.012, 0.015, 0.018), rkUs.a * rkVis);
vec3 rkProj = rkWall * (0.07 + 0.93 * rkP);
#else
vec3 rkProj = rkWall * (0.16 + 0.84 * max(rkC, vec3(0.12)));
#endif
rkC = mix(rkC, rkProj, uProj);
// Undo the tone curve so the glass shows the board's own colours (and BB exactly at the door).
rkC = mix(rkC, rkInvNeutral(rkC) / uExposure, uInv);
totalEmissiveRadiance = rkC * uEmit;
`;

// Exploded layers: a glass edge that always catches light, and a mint rim when focused.
const LAYER_FRAG = /* glsl */ `
#include <emissivemap_fragment>
{
  vec2 rkQ = vMapUv;
  float rkEd = min(min(rkQ.x, 1.0 - rkQ.x), min(rkQ.y, 1.0 - rkQ.y));
  float rkEdge = 1.0 - smoothstep(0.0, mix(0.006, 0.004, uLight), rkEd);
  float rkFr = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
  diffuseColor.a = max(diffuseColor.a, rkEdge * (0.4 + 0.6 * max(uRim, uLight)) * opacity);
  // Light studio: a printed-acetate plate whose edge darkens like thick glass.
  diffuseColor.rgb = mix(diffuseColor.rgb, uEdgeCol, rkEdge * uLight * (1.0 - uRim));
  totalEmissiveRadiance += uRimCol * (rkEdge * mix(0.3 + 1.4 * uRim, 1.2 * uRim, uLight) + rkFr * uRim * 0.5) * opacity;
}
`;

// Hardware that assembles and dissolves around the still ink.
const DIS_PARS = /* glsl */ `
varying vec3 vRkP;
uniform float uDis;
uniform vec3 uDisEdge;
float rkH1(float n) { return fract(sin(n) * 43758.5453123); }
float rkN3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0 + i.z * 113.0;
  return mix(mix(mix(rkH1(n), rkH1(n + 1.0), f.x), mix(rkH1(n + 57.0), rkH1(n + 58.0), f.x), f.y),
             mix(mix(rkH1(n + 113.0), rkH1(n + 114.0), f.x), mix(rkH1(n + 170.0), rkH1(n + 171.0), f.x), f.y), f.z);
}
`;
const DIS_CLIP = /* glsl */ `
float rkD = rkN3(vRkP * 16.0) * 0.72 + rkN3(vRkP * 47.0) * 0.28;
float rkT = uDis * 1.1 - 0.05;
if (rkD < rkT) discard;
float rkEdge = (1.0 - smoothstep(0.0, 0.05, rkD - rkT)) * step(0.02, uDis) * step(uDis, 0.98);
`;

// The projector's light: four faces from the lens to the screen corners, additive.
const CONE_VS = /* glsl */ `
attribute float aT;
attribute float aS;
varying float vT;
varying float vS;
void main() { vT = aT; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const CONE_FS = /* glsl */ `
uniform float uI;
uniform vec3 uColor;
varying float vT;
varying float vS;
void main() {
  float e = smoothstep(0.0, 0.25, sin(3.14159 * clamp(vS, 0.0, 1.0)));
  // Brightest at the lens, nearly gone at the wall.
  float a = uI * (0.04 + 0.96 * pow(1.0 - vT, 3.0)) * e;
  gl_FragColor = vec4(uColor * a, 1.0);` + OUT_CHUNKS + `}
`;
// Dust drifting in the projector beam.
const MOTES_VS = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uPx;
varying float vA;
void main() {
  vec3 p = position;
  float s = aSeed * 6.2831;
  p += vec3(sin(uTime * 0.21 + s) * 0.03, sin(uTime * 0.17 + s * 1.7) * 0.02 - mod(uTime * 0.01 + aSeed, 0.04), cos(uTime * 0.19 + s * 2.3) * 0.03);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (0.0022 + 0.0026 * fract(aSeed * 13.7)) * uPx / max(0.05, -mv.z);
  vA = 0.5 + 0.5 * sin(uTime * 1.3 + s * 5.0);
}
`;
const MOTES_FS = /* glsl */ `
uniform float uI;
uniform vec3 uColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = 1.0 - d * 2.0;
  gl_FragColor = vec4(uColor * a * a * vA * uI, 1.0);` + OUT_CHUNKS + `}
`;
// The laser: an additive ribbon of the last 24 positions, HDR so it blooms.
const LASER_VS = /* glsl */ `
attribute float aA;
varying float vA;
void main() { vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const LASER_FS = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() { gl_FragColor = vec4(uColor, vA);` + OUT_CHUNKS + `}
`;
// Chalk dust from a palm wipe: a 2,000-point ring buffer, falling past the lower edge.
const DUST_VS = /* glsl */ `
attribute vec3 aVel;
attribute float aT0;
uniform float uTime;
uniform float uPx;
varying float vA;
void main() {
  float t = uTime - aT0;
  vec3 p = position + aVel * t + vec3(0.0, -0.45 * t * t, 0.0);
  vA = (t > 0.0 && t < 1.8) ? (1.0 - t / 1.8) : 0.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = vA > 0.0 ? (0.0026 * uPx / max(0.05, -mv.z)) : 0.0;
}
`;
const DUST_FS = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5 || vA <= 0.0) discard;
  gl_FragColor = vec4(uColor, vA * (1.0 - d * 2.0) * 0.75);` + OUT_CHUNKS + `}
`;
// 100,000 strokes in one instanced draw. Each quad grows along its length from its own start time.
const WALL_VS = /* glsl */ `
attribute float aStart;
attribute float aKind;
uniform float uT;
varying float vKind;
varying float vA;
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec3 p = position;
  float r = clamp((uT - aStart) * 8.0, 0.0, 1.0);
  float plate = step(1.5, aKind) * step(aKind, 2.5);
  p.x *= mix(r, 1.0, plate);
  vA = mix(step(0.0001, r), clamp((uT - aStart) * 3.0, 0.0, 1.0), plate);
  vKind = aKind;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;
const WALL_FS = /* glsl */ `
uniform vec3 uInk;
uniform vec3 uMint;
uniform vec3 uPlate;
uniform vec3 uSun;
varying float vKind;
varying float vA;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  if (vA < 0.01) discard;
  vec3 c = vKind > 2.5 ? uSun : vKind > 1.5 ? uPlate : (vKind > 0.5 ? uMint : uInk);
  if (vKind > 1.5 && vKind < 2.5) {
    // A plate: a thin ink-tinted edge and a soft key from above.
    float ed = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float edge = 1.0 - smoothstep(0.0, 0.02, ed);
    c *= 0.94 + 0.12 * vUv.y;
    c = mix(c, uInk, edge * 0.18);
  }
  #ifdef USE_FOG
    c = mix(fogColor, c, vA);
  #endif
  gl_FragColor = vec4(c, 1.0);
  #include <fog_fragment>` + OUT_CHUNKS + `}
`;
// Final pass (display space): 2 % film grain, a soft vignette, and the ring ripple of a shell swap.
const GRAIN_SHADER = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.02 }, uVig: { value: 0.3 }, uRip: { value: -1 }, uAspect: { value: 1 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uTime;
uniform float uGrain;
uniform float uVig;
uniform float uRip;
uniform float uAspect;
varying vec2 vUv;
void main() {
  vec2 uv = vUv;
  if (uRip >= 0.0 && uRip < 1.0) {
    vec2 d = uv - 0.5; d.x *= uAspect;
    float r = length(d), R = uRip * 1.3, w = 0.07;
    float k = exp(-((r - R) * (r - R)) / (w * w)) * (1.0 - uRip);
    vec2 dir = d / max(r, 1e-4);
    uv -= dir * k * 0.028 * vec2(1.0 / uAspect, 1.0);
  }
  vec4 c = texture2D(tDiffuse, uv);
  if (uRip >= 0.0 && uRip < 1.0) {
    vec2 d = vUv - 0.5; d.x *= uAspect;
    float r = length(d), R = uRip * 1.3;
    c.rgb *= 1.0 + 0.04 * exp(-((r - R) * (r - R)) / 0.0049) * (1.0 - uRip);
  }
  float n = fract(sin(dot(vUv * vec2(12.9898, 78.233) + uTime, vec2(1.0, 1.7))) * 43758.5453) - 0.5;
  c.rgb += n * uGrain;
  vec2 q = vUv - 0.5;
  float v = 1.0 - smoothstep(0.22, 0.86, length(q * vec2(1.0, 0.92)));
  c.rgb *= mix(1.0, v, uVig);
  gl_FragColor = c;
}
`,
};

// ----------------------------------------------------------------- mount ---
export function mount(container, opts = {}) {
  const shared = opts.shared ?? { strokes: [], audio: null, soundOn: false };
  const tier = ["high", "mid", "low", "none"].includes(opts.tier) ? opts.tier : detectTier();
  const reduce = opts.reduce ?? matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lang = opts.lang === "bn" ? "bn" : "en";
  const seam = opts.seam ?? 40, first = !!opts.first, last = !!opts.last;
  let theme = opts.theme === "light" || opts.theme === "dark" ? opts.theme : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  const debug = new URLSearchParams(location.search).has("debug");
  // Capture aid (?settle): every damped value jumps to its target, so a still frame shows the rest pose.
  const settle = new URLSearchParams(location.search).has("settle");
  const phone = matchMedia("(max-width: 760px)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  const Lsvh = Math.round((phone ? 800 : 900) * (opts.pace ?? 1));
  const S = seam / (Lsvh - 100);
  const S0 = first ? 0 : S;                       // motion starts after the incoming seam
  const SEND = last ? 1 : 1 - S;                  // outgoing seam starts here
  const DIVE_END = Math.min(0.95, SEND - 0.004);  // camera reaches the tablet's cover pose
  const prevHeight = container.style.height;
  container.style.height = Lsvh + "svh";

  const dom = buildDOM(container, lang, phone, reduce);
  const voice = makeVoice(shared);
  const laser = createLaser();
  const texSize = tier === "high" ? [1600, 900] : tier === "mid" || tier === "none" ? [1200, 675] : [800, 450];
  let ink = null; // built once fonts are ready

  const L = []; // [target, type, fn, opts]
  const on = (t, type, fn, o) => { t.addEventListener(type, fn, o); L.push([t, type, fn, o]); };
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); return id; };

  const st = {
    alive: true, mode: "init", running: false, inView: true, docVisible: document.visibilityState === "visible",
    p: 0, w: 1, h: 1, portrait: false, vf: 32,
    tool: fine ? "pen" : null, toolExplicit: false,
    shellBtn: 0, shellIdx: 0, rippleT0: -1e9,
    hotLabel: -1, hotPointer: -1, hot: -1,
    beatIdx: -1, firstFrame: false, flatOn: null, flatSince: 0, stageOpacity: -1,
    inkDirty: true, forceRender: true, cutUntil: 0, cutBeat: -1,
    flipping: false, flipT0: 0, flipSwapped: true, flipAngle: 0,
    lastTickRendered: false, readoutT: 0, readoutCount: -1,
    inkPerCss: 1, inkPerCssSet: false, e: 0, wrote: false, shellCut: 0,
  };
  // Hooks the active renderer fills in (declared before anything can call wake()).
  let applyDpr = null, applyQuality = null;
  let pickLayer = null, labelsOn = () => false;
  let frameGL = null, frame2D = null, resizeGL = null, resize2D = null, themeGL = null, theme2D = null, disposeGL = null;
  let lastNow = performance.now();

  // Frame-interval ring (median shown in the 100k readout) and the governor.
  // Each interval keeps its timestamp, so "the last 2 s" is literally true at any frame rate.
  const FT = new Float32Array(240), FTT = new Float64Array(240), FTS = new Float32Array(240);
  let ftN = 0, ftI = 0;
  const recordFrame = (ms) => { FT[ftI] = ms; FTT[ftI] = performance.now(); ftI = (ftI + 1) % 240; ftN = Math.min(240, ftN + 1); };
  const resetFrames = () => { ftN = 0; ftI = 0; };
  const medianFrame = (win = 2000) => {
    const t0 = performance.now() - win;
    let n = 0;
    for (let i = 0; i < ftN; i++) if (FTT[i] >= t0) FTS[n++] = FT[i];
    if (n < 8) {
      // Under 4 fps the window holds too few frames: take the latest eight instead, so a slow
      // device still gets an honest readout (and the wall still steps down for it).
      if (ftN < 8) return 0;
      n = 0;
      for (let k = 1; k <= 8; k++) FTS[n++] = FT[(ftI - k + 240) % 240];
    }
    const a = FTS.subarray(0, n).sort();
    return a[n >> 1];
  };
  const qKey = "rupok.v2.q." + MOD;
  const gov = { refresh: 0, warm: [], win: 0, slow: 0, good: 0, step: clamp(parseInt(lsGet(qKey) ?? "0", 10) || 0, 0, 3), rises: 0, bloomOff: false, particlesOff: false };
  const DPR_STEPS = [1, 0.85, 0.72, 0.6];
  function governor(ms) {
    if (!gov.refresh) {
      gov.warm.push(ms);
      if (gov.warm.length >= 30) { gov.warm.sort((a, b) => a - b); gov.refresh = clamp(gov.warm[15], 4, 40); }
      return;
    }
    gov.win++;
    if (ms > gov.refresh * 1.5) gov.slow++;
    if (gov.win < 60) return;
    if (gov.slow > 8) {
      gov.good = 0;
      if (gov.step < DPR_STEPS.length - 1) { gov.step++; applyDpr?.(); lsSet(qKey, String(gov.step)); }
      else if (!gov.bloomOff) { gov.bloomOff = true; applyQuality?.(); }
      else if (!gov.particlesOff) { gov.particlesOff = true; applyQuality?.(); }
    } else if (gov.slow === 0) {
      if (++gov.good >= 4 && gov.rises < 2 && gov.step > 0) { gov.step--; gov.rises++; gov.good = 0; applyDpr?.(); lsSet(qKey, String(gov.step)); }
    } else gov.good = 0;
    gov.win = gov.slow = 0;
  }

  // ---------------------------------------------------------- scroll map ---
  const swapAt = (p) => sstep(SWAPS[0] - SWAP_W / 2, SWAPS[0] + SWAP_W / 2, p) + sstep(SWAPS[1] - SWAP_W / 2, SWAPS[1] + SWAP_W / 2, p) + sstep(SWAPS[2] - SWAP_W / 2, SWAPS[2] + SWAP_W / 2, p);
  const explodeAt = (p) => sstep(0.18, 0.27, p) * (1 - sstep(0.34, 0.39, p));
  const beatOf = (p) => (p < S0 ? 0 : p < 0.14 ? 1 : p < 0.34 ? 2 : p < 0.52 ? 3 : p < 0.70 ? 4 : p < 0.90 ? 5 : p < SEND ? 6 : 7);
  const handOn = () => st.p >= HAND_RANGE[0] && st.p <= HAND_RANGE[1] && (st.mode === "gl" || st.mode === "2d");

  const snapOK = fine && !reduce && ScrollTrigger.isTouch !== 1;
  const trigger = ScrollTrigger.create({
    trigger: container, start: "top top", end: "bottom bottom",
    onUpdate: (s) => { st.p = s.progress; wake(); },
    ...(snapOK ? {
      snap: {
        snapTo: (v) => {
          if (v < 0.12 || v > 0.92) return v;
          let best = v, bd = 0.03;
          for (const r of RESTS) { const d = Math.abs(r - v); if (d < bd) { bd = d; best = r; } }
          return best;
        },
        duration: { min: 0.3, max: 0.7 }, delay: 0.12, ease: "power2.inOut",
      },
    } : {}),
  });
  st.p = trigger.progress || 0;

  function scrollToP(p) {
    const r = container.getBoundingClientRect(), top = r.top + window.scrollY;
    const range = container.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + p * range, behavior: reduce ? "auto" : "smooth" });
  }

  // ------------------------------------------------------------ DOM state ---
  const prev = {};
  const setOn = (key, el, v) => { if (prev[key] !== v) { prev[key] = v; el.classList.toggle("on", v); } };

  function updateDOM(now) {
    const p = st.p, live = st.mode === "gl" || st.mode === "2d";
    const intro = live && p > 0.112 && p < 0.205; // after the pull-back clears the left of the frame; the exploded view has its own heading
    const hand = live && p >= 0.37 && p <= 0.515;
    const k100 = live && p >= 0.545 && p <= 0.695;
    const any = live && p >= 0.725 && p <= (last ? 1 : 0.9);
    setOn("intro", dom.beats.intro, intro);
    setOn("hand", dom.beats.hand, hand);
    setOn("k100", dom.beats.k100, k100);
    setOn("any", dom.beats.any, any);
    setOn("scrim", dom.scrim, intro || hand || k100 || any);
    setOn("tools", dom.tools, hand);
    setOn("readout", dom.readout, k100);
    setOn("clk", dom.clk, !first && p < S0 + 0.006);
    const capture = hand && !!st.tool && (st.toolExplicit || !coarse);
    if (prev.capture !== capture) { prev.capture = capture; dom.stage.classList.toggle("capture", capture); }
    const b = beatOf(p);
    if (b !== st.beatIdx) {
      st.beatIdx = b;
      if (b >= 1 && b <= 6) window.dispatchEvent(new CustomEvent("rupok:clock", { detail: { ...CLOCK } }));
    }
    const si = st.shellIdx;
    if (prev.shell !== si) {
      prev.shell = si;
      dom.now.innerHTML = lang === "bn" ? `<span lang="bn">${SHELLS[si].bn}</span>` : SHELLS[si].en;
      dom.shellBtns.forEach((btn, i) => btn.setAttribute("aria-pressed", String(i === si)));
    }
    if (k100 && now - st.readoutT > 1000) { st.readoutT = now; updateReadout(); }
  }

  function setTool(key, explicit) {
    st.tool = key;
    st.toolExplicit = explicit && key != null;
    st.forceRender = true;
    dom.toolBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tool === key)));
    dom.tools.classList.toggle("rk-picked", !!st.toolExplicit);
    if (key !== "laser") { laser.lift(); }
    wake();
  }
  setTool(st.tool, false);
  /** The tool the board's toolbar shows: the demo's while it plays, else the visitor's. */
  const shownTool = () => (demo.phase === "run" && demo.actor.tool ? demo.actor.tool : st.tool);

  // --------------------------------------------------------------- input ---
  const ptrs = new Map();
  let gesture = null;     // two-finger tap candidate
  let palm3 = null;       // 3+ finger wipe { r }
  const P2 = { x: 0, y: 0 };
  let toInk = () => false; // set by the active renderer (GL raycast or 2D rect)
  let emitDust = () => {};

  const touchCount = () => { let n = 0; for (const r of ptrs.values()) if (r.type === "touch") n++; return n; };
  function canInput() { return handOn() && !!ink; }

  function startWipe(rec, x, y, r) {
    if (ink.active) ink.end();
    ink.begin("wipe", x, y, r);
    rec.mode = "wipe"; rec.r = r;
    voice.swish();
    emitDust(x, y, r, 6);
    markInk();
  }
  function undo() {
    if (!ink) return;
    if (ink.active) ink.end();
    if (ink.undo()) markInk();
  }
  function markInk() { st.inkDirty = true; wake(); }

  function onDown(e) {
    // Buttons (tools, Undo, labels, shells) handle their own clicks: never start ink or capture under them.
    if (e.target instanceof Element && e.target.closest("button, .tools, .shells")) return;
    if (st.mode === "gl" && pickLayer && labelsOn() && !handOn()) { pickLayer(e, true); return; }
    if (!canInput()) return;
    const touch = e.pointerType === "touch";
    // The Classic toolbar along the bottom of the glass: pick a tool there, as in the app.
    if ((e.pointerType !== "mouse" || e.button === 0) && toInk(e.clientX, e.clientY, P2) && P2.y > INK_H * (1 - (INK_W / INK_H) * TOOLBAR_ASPECT)) {
      const id = toolbarHit(P2.x / INK_W, 1 - (INK_H - P2.y) / (INK_W * TOOLBAR_ASPECT), tbOpts(st.tool));
      if (id) {
        e.preventDefault();
        if (id === "undo") { demoTake(); undo(); }
        else if (TOOL_OF[id]) { demoTake(); setTool(TOOL_OF[id], true); }
        return;
      }
    }
    // On a phone or panel the page keeps scrolling until a tool is tapped. On a laptop with a
    // touch screen the stage already captures touch (fine primary pointer), so the finger writes.
    if (touch && coarse && !st.toolExplicit) return;
    if (!touch && !st.tool && !e.shiftKey) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!toInk(e.clientX, e.clientY, P2)) return;
    e.preventDefault();
    demoTake();
    try { dom.stage.setPointerCapture(e.pointerId); } catch {}
    const now = performance.now();
    const rec = { type: e.pointerType, sx: e.clientX, sy: e.clientY, x: P2.x, y: P2.y, t0: now, tl: e.timeStamp || now, moved: 0, mode: null, r: 0 };
    ptrs.set(e.pointerId, rec);
    const n = touch ? touchCount() : 0;
    if (touch && n >= 3) {
      // Three or more touches: the hand is on the board. Wipe at their centroid.
      if (ink.active && ink.active.kind !== "wipe") ink.cancel();
      gesture = null;
      let cx = 0, cy = 0, k = 0;
      for (const r of ptrs.values()) if (r.type === "touch") { cx += r.x; cy += r.y; k++; r.mode = "palm3"; }
      cx /= k; cy /= k;
      let spread = 0;
      for (const r of ptrs.values()) if (r.type === "touch") spread = Math.max(spread, Math.hypot(r.x - cx, r.y - cy));
      palm3 = { r: Math.max(60, spread * 1.2) };
      if (ink.active) ink.end();
      ink.begin("wipe", cx, cy, palm3.r);
      voice.swish(); emitDust(cx, cy, palm3.r, 8); markInk();
      return;
    }
    if (touch && n === 2) {
      // A second finger: this is a gesture, not writing. Take back the first finger's stroke.
      if (ink.active && ink.active.kind !== "wipe") ink.cancel();
      for (const r of ptrs.values()) if (r.type === "touch" && r.mode !== "wipe") r.mode = "gesture";
      gesture = { t0: now, moved: false, left: 2 };
      markInk();
      return;
    }
    const big = touch && (e.width > 40 || e.height > 40);
    if (big) { startWipe(rec, P2.x, P2.y, 1.2 * Math.max(e.width, e.height) * st.inkPerCss); return; }
    if (st.tool === "duster" || (!touch && e.shiftKey)) { startWipe(rec, P2.x, P2.y, 46); return; }
    if (st.tool === "laser") { rec.mode = "laser"; laser.push(P2.x, P2.y, now); wake(); return; }
    if (st.tool === "hl") { rec.mode = "hl"; ink.begin("hl", P2.x, P2.y, 26); markInk(); return; }
    rec.mode = "pen";
    st.wrote = true;
    rec.w = e.pointerType === "pen" ? 1.6 + 4.4 * (e.pressure || 0.5) : 3.2;
    ink.begin("pen", P2.x, P2.y, rec.w);
    markInk();
  }

  /** One pointer sample; returns the ink distance written (pen and highlighter). */
  function moveSample(rec, ev, now) {
    if (!toInk(ev.clientX, ev.clientY, P2)) return 0;
    let d = 0;
    if (rec.mode === "pen" || rec.mode === "hl") {
      const w = rec.mode === "hl" ? 26 : ev.pointerType === "pen" ? 1.6 + 4.4 * (ev.pressure || 0.5) : 3.2;
      d = ink.point(P2.x, P2.y, w, now);
    } else if (rec.mode === "wipe") {
      ink.point(P2.x, P2.y, rec.r, now);
      if (Math.random() < 0.6) emitDust(P2.x, P2.y, rec.r, 3);
    } else if (rec.mode === "laser") {
      laser.push(P2.x, P2.y, now);
    }
    rec.x = P2.x; rec.y = P2.y;
    return d;
  }

  function onMove(e) {
    const rec = ptrs.get(e.pointerId);
    const now = performance.now();
    if (!rec) {
      if (e.pointerType === "mouse" && st.tool === "laser" && canInput() && !e.buttons && toInk(e.clientX, e.clientY, P2)) { laser.push(P2.x, P2.y, now); wake(); }
      if (pickLayer && st.mode === "gl" && labelsOn() && e.pointerType === "mouse") pickLayer(e, false);
      return;
    }
    rec.moved = Math.max(rec.moved, Math.hypot(e.clientX - rec.sx, e.clientY - rec.sy));
    if (gesture && rec.mode === "gesture" && rec.moved > 14) gesture.moved = true;
    if (rec.mode === "gesture") return;
    if (rec.mode === "palm3") {
      if (toInk(e.clientX, e.clientY, P2)) { rec.x = P2.x; rec.y = P2.y; } // off the glass: keep the last point
      let cx = 0, cy = 0, k = 0;
      for (const r of ptrs.values()) if (r.mode === "palm3") { cx += r.x; cy += r.y; k++; }
      if (k && palm3) { ink.point(cx / k, cy / k, palm3.r, now); emitDust(cx / k, cy / k, palm3.r, 2); markInk(); }
      return;
    }
    // A contact that grows past a fingertip mid-stroke is a palm landing edge-first.
    if (rec.type === "touch" && rec.mode === "pen" && (e.width > 40 || e.height > 40) && now - rec.t0 < 350) {
      ink.cancel();
      if (toInk(e.clientX, e.clientY, P2)) startWipe(rec, P2.x, P2.y, 1.2 * Math.max(e.width, e.height) * st.inkPerCss);
      return;
    }
    const list = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    let dist = 0;
    if (list && list.length > 1) for (const ev of list) dist += moveSample(rec, ev, now);
    else dist = moveSample(rec, e, now);
    if (dist > 0) {
      // Pen speed in ink px per ms over this event's real time span (coalesced samples share one rAF).
      const ts = e.timeStamp || now, dtm = Math.max(4, ts - rec.tl);
      voice.write(dist / dtm, ink.dark ? "chalk" : "marker");
      rec.tl = ts;
    }
    markInk();
  }

  function onUp(e, cancelled) {
    const rec = ptrs.get(e.pointerId);
    if (!rec) return;
    ptrs.delete(e.pointerId);
    try { dom.stage.releasePointerCapture(e.pointerId); } catch {}
    const now = performance.now();
    if (rec.mode === "gesture") {
      if (gesture && --gesture.left <= 0) {
        if (!cancelled && !gesture.moved && now - gesture.t0 < 320) undo();
        gesture = null;
      }
      return;
    }
    if (rec.mode === "palm3") {
      let left = 0;
      for (const r of ptrs.values()) if (r.mode === "palm3") left++;
      if (!left) { ink.end(); palm3 = null; }
      return;
    }
    if (rec.mode === "laser") { laser.lift(); wake(); return; }
    if (rec.mode === "pen" || rec.mode === "hl" || rec.mode === "wipe") { ink.end(); voice.lift(); markInk(); }
  }

  // ------------------------------------------------------------ hand demo ---
  // A recorded take that plays while nobody is touching the board: the pen circles
  // the answer and ticks it, the highlighter marks h(max), the laser circles the top
  // of the curve, a palm wipes the working (chalk dust falls), and Undo brings it back.
  // It drives the real ink model, so what it leaves is exactly what a visitor could do.
  const resample = (pts, step) => {
    const out = [pts[0]];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], d = Math.hypot(bx - ax, by - ay);
      let t = step - acc;
      while (t <= d) { out.push([ax + ((bx - ax) * t) / d, ay + ((by - ay) * t) / d]); t += step; }
      acc = d - (t - step);
    }
    out.push(pts[pts.length - 1]);
    return out;
  };
  const DEMO = (() => {
    const [ax, ay] = PG.answer, [hx0, hy, hx1] = PG.hmax, [px, py] = PG.peak;
    const segs = [
      { tool: "pen", t0: 500, t1: 1700, w: 3.6, pts: ellipse(ax + 26, ay - 12, 92, 33, { n: 64, a0: -2.6, turn: 1.08, rot: -0.04 }) },
      { tool: "pen", t0: 1900, t1: 2300, w: 3.6, pts: smooth([[ax + 136, ay - 14], [ax + 150, ay + 2], [ax + 184, ay - 44]], 6) },
      { tool: "hl", t0: 2800, t1: 3600, w: 30, pts: seg(hx0 - 6, hy - 9, hx1 + 4, hy - 10, 30) },
      { tool: "laser", t0: 4100, t1: 5900, pts: ellipse(px, py + 4, 54, 40, { n: 90, a0: Math.PI, turn: 2.05 }) },
      { tool: "duster", t0: 6400, t1: 7800, w: 64, pts: smooth([[110, 600], [430, 616], [130, 676], [440, 690], [140, 752], [450, 772]], 8) },
    ];
    for (const s of segs) s.pts = resample(s.pts, s.tool === "duster" ? 14 : 5);
    return { segs, undoAt: 8500, end: 10600, finalSegs: 3 };
  })();
  const demo = { phase: "off", t: 0, seg: -1, k: 0, taken: false, since: 0, undoFlash: 0, actor: { x: 800, y: 450, tool: "pen", down: false, vis: 0, palm: 0, r: 64 } };
  /** Draw segments [0, n) instantly: the still frame of the demo's result. */
  function demoStill(n) {
    if (!ink) return;
    ink.clearAll();
    for (let i = 0; i < n; i++) {
      const sg = DEMO.segs[i];
      if (sg.tool === "laser" || sg.tool === "duster") continue;
      ink.begin(sg.tool, sg.pts[0][0], sg.pts[0][1], sg.w);
      for (let k = 1; k < sg.pts.length; k++) ink.point(sg.pts[k][0], sg.pts[k][1], sg.w, -1e6);
      ink.end();
    }
    markInk();
  }
  function demoStop(still) {
    if (demo.phase === "off") return;
    if (ink?.active) ink.end();
    voice.lift(); laser.lift();
    demo.phase = "off"; demo.seg = -1; demo.next = 0; demo.actor.vis = 0; demo.actor.palm = 0;
    if (still) demoStill(DEMO.finalSegs);
    demoChips(null);
    wake();
  }
  /** The visitor's first touch: the demo leaves the board to them. */
  function demoTake() {
    if (demo.taken) return;
    demo.taken = true;
    if (demo.play) { demo.play = false; dom.play?.setAttribute("aria-pressed", "false"); }
    if (demo.phase !== "off") { demoStop(false); ink.clearAll(); laser.clear(); markInk(); }
  }
  let demoChip = null;
  function demoChips(key) {
    if (demoChip === key) return;
    demoChip = key;
    dom.toolBtns.forEach((b) => b.classList.toggle("rk-demo", b.dataset.tool === key));
    dom.undo.classList.toggle("rk-demo", key === "undo");
  }
  /** Advance the take to time t (ms). Returns true when the board changed. */
  function demoAdvance(t, now) {
    let changed = false;
    const A = demo.actor;
    for (let i = 0; i < DEMO.segs.length; i++) {
      const sg = DEMO.segs[i];
      if (t < sg.t0) break;
      if (i < demo.next) continue; // already drawn
      const f = clamp((t - sg.t0) / (sg.t1 - sg.t0), 0, 1), n = sg.pts.length;
      const kk = Math.min(n - 1, Math.floor(f * (n - 1) + 1e-6));
      if (demo.seg !== i) {
        demo.seg = i; demo.k = 0;
        const [x, y] = sg.pts[0];
        if (sg.tool === "laser") laser.push(x, y, now);
        else { ink.begin(sg.tool === "duster" ? "wipe" : sg.tool, x, y, sg.w); if (sg.tool === "duster") { voice.swish(); emitDust(x, y, sg.w, 8); } }
        demoChips(sg.tool);
        changed = true;
      }
      let dist = 0;
      while (demo.k < kk) {
        demo.k++;
        const [x, y] = sg.pts[demo.k];
        if (sg.tool === "laser") laser.push(x, y, now);
        else { dist += ink.point(x, y, sg.w, now) || 0; if (sg.tool === "duster" && demo.k % 2 === 0) emitDust(x, y, sg.w, 3); }
        changed = true;
      }
      if (sg.tool === "pen" && dist > 0) voice.write(dist / 16, ink.dark ? "chalk" : "marker");
      const [x, y] = sg.pts[demo.k];
      A.x = x; A.y = y; A.tool = sg.tool; A.down = f < 1; A.r = sg.w || 64;
      if (f >= 1) {
        if (sg.tool === "laser") laser.lift(); else ink.end();
        voice.lift();
        demo.next = i + 1; demo.seg = -1; demo.k = 0;
      }
    }
    // Between strokes the pen lifts and travels to the next start.
    let cur = null, nx = null, pv = null;
    for (let i = 0; i < DEMO.segs.length; i++) {
      const sg = DEMO.segs[i];
      if (!cur && t >= sg.t0 && t <= sg.t1) cur = sg;
      if (!nx && sg.t0 > t) nx = sg;
      if (sg.t1 < t) pv = sg;
    }
    if (!cur) {
      A.down = false;
      if (nx && pv) {
        const f = easeInOut(clamp((t - pv.t1) / Math.max(1, nx.t0 - pv.t1), 0, 1)), a = pv.pts[pv.pts.length - 1], b = nx.pts[0];
        A.x = lerp(a[0], b[0], f); A.y = lerp(a[1], b[1], f);
        if (f > 0.5) A.tool = nx.tool;
      } else if (nx) { A.x = nx.pts[0][0]; A.y = nx.pts[0][1]; A.tool = nx.tool; }
      demoChips(t > DEMO.undoAt - 300 && t < DEMO.undoAt + 600 ? "undo" : nx ? null : null);
    }
    if (demo.undoDone !== true && t >= DEMO.undoAt) { demo.undoDone = true; if (ink.undo()) changed = true; }
    // Visibility of the actor: pen (or pointer) for pen/hl/laser; the palm for the duster.
    const palm = A.tool === "duster";
    A.vis = t < 250 || t > DEMO.undoAt - 200 ? 0 : palm ? 0 : 1;
    A.palm = palm && A.down ? 1 : 0;
    return changed;
  }
  /** Reduced motion: the take plays once at 1x on request (the ▶ Play button), then rests on its result. */
  function demoPlayed() {
    demo.play = false;
    if (dom.play) dom.play.setAttribute("aria-pressed", "false");
    demoStop(true);
    demo.phase = "still";
  }
  /** Called once per rendered frame by either renderer. settled: the camera is at the hand rest. */
  function demoTick(now, dtMs, settled) {
    if (!ink) return false;
    const inHand = handOn();
    if (!inHand) { if (demo.play) demoPlayed(); else if (demo.phase === "run") demoStop(true); demo.since = 0; return false; }
    if (demo.taken) return false;
    if (reduce && !demo.play) { if (demo.phase !== "still") { demo.phase = "still"; demoStill(DEMO.finalSegs); } return false; }
    if (demo.phase === "off" || demo.phase === "still") {
      if (!settled) { demo.since = 0; return false; }
      if (!demo.since) demo.since = now;
      if (now - demo.since < 450) return false;
      ink.clearAll(); laser.clear();
      demo.phase = "run"; demo.t = 0; demo.seg = -1; demo.next = 0; demo.k = 0; demo.undoDone = false; demo.last = now;
    }
    demo.t += Math.min(now - (demo.last || now), 120);
    demo.last = now;
    if (demo.t > DEMO.end && reduce) { demoPlayed(); return true; }
    if (demo.t > DEMO.end) {
      ink.clearAll(); laser.clear(); demoChips(null);
      demo.t = 0; demo.seg = -1; demo.next = 0; demo.k = 0; demo.undoDone = false;
      markInk();
    }
    if (demoAdvance(demo.t, now)) markInk();
    return true;
  }

  on(dom.stage, "pointerdown", onDown);
  on(dom.stage, "pointermove", onMove);
  on(dom.stage, "pointerup", (e) => onUp(e, false));
  on(dom.stage, "pointercancel", (e) => onUp(e, true));
  on(dom.stage, "pointerleave", (e) => { if (e.pointerType === "mouse" && !ptrs.has(e.pointerId)) { laser.lift(); if (st.hotPointer !== -1) { st.hotPointer = -1; wake(); } } });
  on(window, "keydown", (e) => {
    if (!st.inView || !handOn()) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === "z" || e.key === "Z")) { e.preventDefault(); undo(); }
  });

  dom.toolBtns.forEach((b) => on(b, "click", () => {
    const key = b.dataset.tool;
    demoTake();
    if (st.tool === key && st.toolExplicit && coarse) setTool(null, false);
    else setTool(key, true);
  }));
  if (dom.play) on(dom.play, "click", () => {
    if (demo.play) { demoPlayed(); return; }
    demo.play = true; demo.taken = false; demo.phase = "off"; demo.since = 0;
    dom.play.setAttribute("aria-pressed", "true");
    wake();
  });
  on(dom.undo, "click", () => { if (demo.phase === "run") { demoTake(); return; } undo(); });
  dom.shellBtns.forEach((b, i) => on(b, "click", () => {
    if (reduce) { st.shellBtn = i; wake(); }
    else scrollToP(RESTS[3 + i]);
  }));
  // Hover, focus or tap lights a layer. (A click used to toggle it off again right after the focus
  // its own pointerdown caused, so a tap never lit anything.) Tapping elsewhere blurs it.
  const setHot = (i) => { st.hotLabel = i; wake(); };
  dom.lbls.forEach((b, i) => {
    on(b, "mouseenter", () => setHot(i));
    on(b, "mouseleave", () => { if (st.hotLabel === i && document.activeElement !== b) setHot(-1); });
    on(b, "focus", () => setHot(i));
    on(b, "blur", () => { if (st.hotLabel === i) setHot(-1); });
    on(b, "click", () => { setHot(i); b.focus({ preventScroll: true }); });
  });

  // ------------------------------------------------------- theme + sound ---
  on(window, "rupok:theme", (e) => {
    const t = e.detail?.theme;
    if (t !== "light" && t !== "dark") return;
    setTheme(t);
  });
  on(window, "rupok:sound", (e) => { if (!e.detail?.on) voice.stop(); });

  // ------------------------------------------------------------ the loop ---

  function tick() {
    if (!st.alive) return;
    const now = performance.now();
    const dtMs = Math.min(100, now - lastNow);
    lastNow = now;
    const dt = Math.min(dtMs, 64) / 1000;
    let rendered = false;
    if (st.mode === "gl" && frameGL) rendered = frameGL(now, dt);
    else if (st.mode === "2d" && frame2D) rendered = frame2D(now, dt);
    else updateFlat(now);
    if (rendered && st.lastTickRendered) { recordFrame(dtMs); if (st.mode === "gl") governor(dtMs); }
    st.lastTickRendered = rendered;
    updateDOM(now);
  }
  function wake() {
    st.forceRender = true;
    if (!st.running && st.alive && st.inView && st.docVisible) { st.running = true; lastNow = performance.now(); gsap.ticker.add(tick); }
  }
  function sleep() {
    if (st.running) { st.running = false; gsap.ticker.remove(tick); }
    st.lastTickRendered = false;
  }

  const io = new IntersectionObserver(([en]) => { st.inView = en.isIntersecting; st.inView ? wake() : sleep(); }, { threshold: 0 });
  io.observe(dom.stage);
  on(document, "visibilitychange", () => { st.docVisible = document.visibilityState === "visible"; st.docVisible ? wake() : sleep(); });

  // The Blank Board on .flat: incoming and outgoing doors, and the wait for first light.
  function paintFlat() {
    const c = dom.flat, d = Math.min(devicePixelRatio || 1, 2);
    const W = Math.max(1, Math.round(st.w * d)), H = Math.max(1, Math.round(st.h * d));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    paintBoard(c.getContext("2d"), W, H, theme);
  }
  function updateFlat(now) {
    const p = st.p;
    const want = (!first && p < S0) || (!last && p > SEND) || !st.firstFrame;
    if (st.flatOn !== want) { st.flatOn = want; dom.flat.classList.toggle("on", want); st.flatSince = now; }
    const op = !last && p > SEND ? clamp(1 - (p - SEND) / S, 0, 1) : 1;
    if (Math.abs(op - st.stageOpacity) > 0.002) { st.stageOpacity = op; dom.stage.style.opacity = op.toFixed(3); }
    return want;
  }

  const ro = new ResizeObserver(([en]) => {
    const r = en.contentRect;
    st.w = Math.max(1, r.width); st.h = Math.max(1, r.height); st.portrait = st.w / st.h < 1;
    paintFlat();
    resizeGL?.(); resize2D?.();
    st.forceRender = true;
    wake();
  });
  ro.observe(dom.stage);
  {
    const r = dom.stage.getBoundingClientRect();
    st.w = Math.max(1, r.width || window.innerWidth); st.h = Math.max(1, r.height || window.innerHeight); st.portrait = st.w / st.h < 1;
  }
  paintFlat();
  updateFlat(performance.now());

  function setTheme(t) {
    if (t === theme) return;
    theme = t;
    paintFlat();
    if (st.mode === "gl" && themeGL) themeGL(t);
    else if (st.mode === "2d" && theme2D) theme2D(t);
    else if (ink) ink.setTheme(t === "dark");
    wake();
  }

  // The readout states only what is true on screen: the strokes actually drawn, and the
  // frame time once it is smooth. While the wall steps down to fit this device, it says so.
  function updateReadout() {
    const n = st.mode === "gl" ? wallInfo.drawn : WALL2D_N;
    const m = medianFrame();
    const N = (x) => fmtNum(x, lang);
    const smooth = m > 0 && m <= 16.7, settled = st.mode !== "gl" || wallInfo.settled;
    if (lang === "bn") {
      dom.r1.textContent = n < 100000 ? `এই ডিভাইসে প্রতি ফ্রেমে আঁকা আঁচড়: ${N(n)}` : `প্রতি ফ্রেমে আঁকা আঁচড়: ${N(n)}`;
      dom.r2.innerHTML = smooth ? `আপনার ফ্রেম টাইম: <em>${bnDigits(m.toFixed(1))} মি.সে.</em> <span>(মধ্যমা, শেষ ২ সেকেন্ড)</span>`
        : m > 0 && !settled ? (n < wallInfo.total ? "আপনার ফ্রেম টাইম: ছোট দেয়ালে মাপা হচ্ছে…" : "আপনার ফ্রেম টাইম: মাপা হচ্ছে…")
        : m > 0 ? `আপনার ফ্রেম টাইম: <span>এই মুহূর্তে এই ডিভাইসে ১৬.৭ মি.সে.-এর বেশি</span>` : "আপনার ফ্রেম টাইম: মাপা হচ্ছে…";
    } else {
      dom.r1.textContent = n < 100000 ? `Strokes drawn each frame on this device: ${N(n)}` : `Strokes drawn each frame: ${N(n)}`;
      dom.r2.innerHTML = smooth ? `Your frame time: <em>${m.toFixed(1)} ms</em> <span>(median, last 2 s)</span>`
        : m > 0 && !settled ? (n < wallInfo.total ? "Your frame time: measuring on a reduced wall…" : "Your frame time: measuring…")
        : m > 0 ? "Your frame time: <span>over 16.7 ms on this device right now</span>" : "Your frame time: measuring…";
    }
  }
  const wallInfo = { total: tier === "high" ? 100000 : tier === "mid" ? 30000 : 8000, drawn: 0, settled: false, frames: 0, shown: 0 };
  wallInfo.drawn = wallInfo.total;

  // Labels, shared by both renderers. Landscape: number + title on both sides of the stack, the
  // label in focus also shows its sentence. Portrait: numbered pins on the plates and one card.
  const lblSize = LAYERS.map(() => [240, 40]);
  let lhH = 20, labelsDirty = true;
  function measureLabels() {
    const pins = st.portrait;
    dom.labels.classList.toggle("rk-pins", pins);
    dom.labels.classList.toggle("rk-full", reduce && !pins); // reduced motion: no tour, so every label shows its sentence
    dom.lbls.forEach((b, i) => { lblSize[i][0] = b.offsetWidth || 240; lblSize[i][1] = b.offsetHeight || 40; });
    lhH = dom.lh.offsetHeight || 20;
    labelsDirty = true;
  }
  const labelsTotal = () => { let t = 0; for (const s of lblSize) t += s[1] + 8; return t; };
  /** Top of a label column (2D fallback): centred, under the heading. */
  const labelsTop = (total) => Math.max(lhH + 120, (st.h - total) / 2 + lhH * 0.5);
  /** The plate in focus: the pointer's, else (not under reduced motion) a slow tour of all five. */
  let tourT0 = 0;
  function autoHot(now, visible) {
    if (!visible) { tourT0 = 0; return -1; }
    if (!tourT0) tourT0 = now;
    if (reduce) return st.portrait ? 0 : -1;
    return Math.floor((now - tourT0) / 2600) % 5;
  }
  function showCard(i) {
    if (prev.card === i) return;
    prev.card = i;
    const l = LAYERS[Math.max(0, i)];
    dom.lcard.innerHTML = lang === "bn" ? `<b lang="bn"><i>০${bnDigits(LAYERS.indexOf(l) + 1)}</i>${l.titleBn}</b><span lang="bn">${l.textBn}</span>` : `<b><i>0${LAYERS.indexOf(l) + 1}</i>${l.title}</b>${l.text}`;
  }
  const WALL2D_N = 8000;
  const wall2D = { shown: 0 };

  // ---------------------------------------------------------------- boot ---
  const fontsReady = (() => {
    if (!document.fonts?.load) return Promise.resolve();
    const all = Promise.all(FONT_FACES.map((f) => document.fonts.load(f).catch(() => null)));
    return Promise.race([all, new Promise((r) => setTimeout(r, 1800))]);
  })();

  let glOrphan = null, abortInit = null;
  (async () => {
    await fontsReady;
    if (!st.alive) return;
    ink = createInk(texSize[0], texSize[1], theme === "dark", lang, tier === "high" || tier === "mid");
    let ok = false;
    if (tier !== "none") {
      try { ok = await initGL(); } catch (err) {
        if (debug) console.warn("[anyboard] WebGL init failed", err);
        ok = false;
        frameGL = resizeGL = themeGL = pickLayer = applyDpr = applyQuality = null;
        labelsOn = () => false; toInk = () => false; emitDust = () => {};
        if (glOrphan) { try { glOrphan.dispose(); glOrphan.forceContextLoss(); } catch {} glOrphan = null; }
        if (st.mode === "gl") st.mode = "init";
      }
    }
    if (!st.alive) return;
    if (!ok) init2D();
  })();

  // ================================================================ WebGL ===
  async function initGL() {
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: dom.gl, antialias: false, alpha: false, stencil: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
    } catch {
      return false;
    }
    glOrphan = renderer; // released by the boot code if anything below throws
    const glc = renderer.getContext();
    let gpu = "";
    try {
      const ext = glc.getExtension("WEBGL_debug_renderer_info");
      gpu = String(ext ? glc.getParameter(ext.UNMASKED_RENDERER_WEBGL) : glc.getParameter(glc.RENDERER));
    } catch {}
    if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) {
      renderer.dispose(); renderer.forceContextLoss();
      return false;
    }

    const trash = [];
    const keep = (x) => (trash.push(x), x);
    let tornDown = false;
    const low = tier === "low", high = tier === "high";
    const dprNow = () => Math.min(devicePixelRatio || 1, low ? 1.25 : coarse || tier === "mid" ? 1.5 : 2) * DPR_STEPS[gov.step];

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = !low;
    renderer.shadowMap.type = THREE.PCFShadowMap; // r187: PCFSoftShadowMap was folded into PCF (soft via shadow.radius)
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.info.autoReset = false;
    renderer.setPixelRatio(dprNow());
    renderer.setSize(st.w, st.h, false);

    // ----------------------------------------------------------- studio ---
    const scene = new THREE.Scene();
    let mix = theme === "light" ? 1 : 0, mixT = mix;
    const C = (h) => new THREE.Color(h);
    const SC = {
      fogD: C(STUDIO.dark.fog), fogL: C(STUDIO.light.fog),
      aD: C(STUDIO.dark.cycA), bD: C(STUDIO.dark.cycB), aL: C(STUDIO.light.cycA), bL: C(STUDIO.light.cycB),
      aluD: C(STUDIO.dark.alu), aluL: C(STUDIO.light.alu),
      wallD: C("#7a7b7c"), wallL: C("#f4f2ee"),
    };
    const fogCol = new THREE.Color();
    scene.fog = new THREE.Fog(fogCol, 7, 30);
    scene.fog.color = fogCol; // Fog copies its colour: share it so the theme crossfade reaches the fog
    scene.background = fogCol;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const roomRT = keep(pmrem.fromScene(room, 0.04));
    room.dispose();
    const envScene = buildStripEnv();
    const stripRT = keep(pmrem.fromScene(envScene, 0.02));
    envScene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    scene.environment = stripRT.texture;

    const camera = new THREE.PerspectiveCamera(32, st.w / st.h, 0.1, 140); // nearest pose is ~0.5 m from the glass

    const key = new THREE.DirectionalLight(K5800, 2.6);
    key.position.set(-3.4, CENTER_Y + 4.6, 3.8);
    key.target.position.set(0, CENTER_Y * 0.55, 0);
    scene.add(key, key.target);
    // Rim (4,200 K) from behind-right: a hairline on the bezel's top and right chamfers.
    const rim = new THREE.DirectionalLight("#ffe3cb", 1.6);
    rim.position.set(2.8, CENTER_Y + 1.2, -2.6);
    rim.target.position.set(0, CENTER_Y, 0);
    scene.add(rim, rim.target);
    // Background light: a soft pool on the cyc behind the subject.
    const halo = new THREE.SpotLight("#eef0f2", 34, 0, 34 * DEG, 1, 1.4);
    halo.position.set(0, 0.35, -0.6);
    halo.target.position.set(0, 1.7, -4.7);
    scene.add(halo, halo.target);
    if (!low) {
      key.castShadow = true;
      const ms = high && !phone ? 2048 : 1024;
      key.shadow.mapSize.set(ms, ms);
      const sc = key.shadow.camera;
      sc.left = -2.8; sc.right = 2.8; sc.top = 2.8; sc.bottom = -2.8; sc.near = 0.5; sc.far = 15;
      key.shadow.radius = 7; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    }

    // Cyclorama: floor sweeping up a 3 m cove into the back wall.
    const cyc = (() => {
      const prof = [], zF = 9, zc = -1.7, R = 3, top = 9;
      for (let i = 0; i <= 16; i++) prof.push([zF + (zc - zF) * (i / 16), 0]);
      for (let i = 1; i <= 28; i++) { const a = (i / 28) * (Math.PI / 2); prof.push([zc - Math.sin(a) * R, R - Math.cos(a) * R]); }
      for (let i = 1; i <= 10; i++) prof.push([zc - R, R + (top - R) * (i / 10)]);
      const cum = [0];
      for (let i = 1; i < prof.length; i++) cum.push(cum[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
      const NX = 10, X0 = -13, X1 = 13, np = prof.length;
      const pos = new Float32Array((NX + 1) * np * 3), tt = new Float32Array((NX + 1) * np), idx = [];
      for (let ix = 0; ix <= NX; ix++) for (let ip = 0; ip < np; ip++) {
        const v = ix * np + ip;
        pos[v * 3] = X0 + (X1 - X0) * (ix / NX); pos[v * 3 + 1] = prof[ip][1]; pos[v * 3 + 2] = prof[ip][0];
        tt[v] = cum[ip] / cum[np - 1];
      }
      for (let ix = 0; ix < NX; ix++) for (let ip = 0; ip < np - 1; ip++) {
        const a = ix * np + ip, b = (ix + 1) * np + ip, c = a + 1, d = b + 1;
        idx.push(a, b, c, b, d, c);
      }
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pos.length), 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, envMap: roomRT.texture, envMapIntensity: 0.3, transparent: true }));
      m.userData.env = 0.3;
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.renderOrder = -10;
      mesh.userData.t = tt;
      scene.add(mesh);
      return mesh;
    })();
    const tmpA = new THREE.Color(), tmpB = new THREE.Color(), tmpC = new THREE.Color();
    let studioDim = 1, haloDim = 1; // the projector beat dims the studio, as a classroom does for a projector
    function updateStudio() {
      fogCol.copy(SC.fogD).lerp(SC.fogL, mix);
      tmpA.copy(SC.aD).lerp(SC.aL, mix); tmpB.copy(SC.bD).lerp(SC.bL, mix);
      const col = cyc.geometry.attributes.color, t = cyc.userData.t;
      const pos = cyc.geometry.attributes.position.array;
      for (let i = 0; i < t.length; i++) {
        tmpC.copy(tmpA).lerp(tmpB, sstep(0.2, 0.62, t[i]));
        // The studio falls off toward its edges and its top (dark: toward #0d0f11).
        const fall = 1 - (1 - mix * 0.75) * (0.55 * sstep(3, 11, Math.abs(pos[i * 3])) + 0.35 * sstep(0.7, 1, t[i]));
        tmpC.multiplyScalar(fall);
        col.array[i * 3] = tmpC.r; col.array[i * 3 + 1] = tmpC.g; col.array[i * 3 + 2] = tmpC.b;
      }
      col.needsUpdate = true;
      renderer.toneMappingExposure = Math.pow(2, 0.35 * mix);
      key.intensity = lerp(2.6, 2.1, mix) * (studioDim ?? 1);
      rim.intensity = lerp(1.6, 0.7, mix);
      halo.intensity = lerp(34, 10, mix) * studioDim * haloDim;
      cyc.material.envMapIntensity = 0.3 * studioDim;
    }
    updateStudio();

    // ------------------------------------------------------ the board ---
    // The rig: the board (pivot) and, mathematically, the camera. For the shell swap the rig is
    // scaled, leaned and set down on the floor as one similarity transform, applied to the camera
    // too, so the ink stays pixel-still while the world (floor, shadow, fog) says "laptop-sized".
    const rig = new THREE.Group();
    rig.matrixAutoUpdate = false;
    scene.add(rig);
    const pivot = new THREE.Group();
    pivot.rotation.order = "YXZ";
    pivot.position.set(0, CENTER_Y, 0);
    rig.add(pivot);

    // Board canvases skip mipmaps (C9); repeated surface textures need them or they shimmer into blotches.
    const ctex = (canvas, srgb = true, mips = false) => {
      const t = keep(new THREE.CanvasTexture(canvas));
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      return t;
    };
    const T = {
      bg: ctex(ink.cv.bg), page: ctex(ink.cv.page), user: ctex(ink.cv.user), hl: ctex(ink.cv.hl),
      wet: ctex(ink.cv.wet), mask: ctex(ink.cv.mask, false), pageL: ctex(ink.cv.pageL),
    };

    const mintC = C(MINT_INK_DARK);
    const disU = () => ({ uDis: { value: 0 }, uDisEdge: { value: C(MINT).multiplyScalar(1.6) } });
    // Hardware never blooms: specular glints on chamfers are clamped below the bloom threshold
    // (lights and LEDs pass a higher ceiling).
    const CLAMP = "\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(RK_MAX));\n#include <dithering_fragment>";
    function dissolve(mat, u, max = 1.0) {
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u);
        sh.fragmentShader = sh.fragmentShader.replace("#include <dithering_fragment>", CLAMP.replace("RK_MAX", max.toFixed(2)));
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRkP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRkP = position;");
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", "#include <common>\n" + DIS_PARS)
          .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n" + DIS_CLIP)
          .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uDisEdge * rkEdge;");
      };
      mat.customProgramCacheKey = () => "rk-anyboard-dis-" + mat.type + max;
      return mat;
    }

    // Panel: bezel, lens, speaker bar, status LED.
    const panelU = disU();
    const bezel = new THREE.Mesh(keep(new RoundedBoxGeometry(BEZEL[0], BEZEL[1], BEZEL[2], 4, 0.012)),
      keep(dissolve(new THREE.MeshPhysicalMaterial({ color: "#23272c", metalness: 1, roughness: 0.28, anisotropy: high ? 0.6 : 0, clearcoat: low ? 0 : 0.2, clearcoatRoughness: 0.3 }), panelU)));
    const lens = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 24).rotateX(Math.PI / 2)),
      keep(dissolve(new THREE.MeshPhysicalMaterial({ color: "#040506", roughness: 0.05, metalness: 0, clearcoat: 1 }), panelU)));
    lens.position.set(0, SH / 2 + (BEZEL[1] - SH) / 4, BEZEL[2] / 2 + 0.001);
    const hexTex = ctex(hexSpeakerCanvas());
    hexTex.wrapS = THREE.RepeatWrapping; hexTex.repeat.set(2, 1);
    const speaker = new THREE.Mesh(keep(new RoundedBoxGeometry(1.56, 0.046, 0.05, 2, 0.01)),
      keep(dissolve(new THREE.MeshStandardMaterial({ color: "#ffffff", map: hexTex, roughness: 0.82, metalness: 0.1 }), panelU)));
    speaker.position.set(0, -BEZEL[1] / 2 - 0.028, -0.006);
    const led = new THREE.Mesh(keep(new RoundedBoxGeometry(0.014, 0.0035, 0.004, 1, 0.0015)),
      keep(dissolve(new THREE.MeshBasicMaterial({ color: C(MINT).multiplyScalar(3) }), panelU, 8)));
    led.position.set(SW / 2 - 0.03, -SH / 2 - (BEZEL[1] - SH) / 4, BEZEL[2] / 2 + 0.001);
    const panelParts = [bezel, lens, speaker, led];
    for (const m of panelParts) { m.castShadow = true; pivot.add(m); }

    // The glass: emissive ink layers composited in the shader (C9), under a clear coat.
    const SU = {
      uPage: { value: T.page }, uUser: { value: T.user }, uHl: { value: T.hl }, uWet: { value: T.wet }, uMask: { value: T.mask },
      uDark: { value: ink.dark ? 1 : 0 }, uReveal: { value: 0 }, uClear: { value: 0 }, uExplode: { value: 0 },
      uCover: { value: 0 }, uExposure: { value: 1 }, uEmit: { value: 1 }, uInv: { value: low ? 0 : 1 }, uProj: { value: 0 },
      uPageL: { value: T.pageL },
    };
    const screenMat = keep(low
      ? new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.12, metalness: 0, emissive: 0xffffff, emissiveMap: T.bg })
      : new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, emissive: 0xffffff, emissiveMap: T.bg }));
    screenMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, SU);
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + SCREEN_PARS).replace("#include <emissivemap_fragment>", SCREEN_FRAG)
        // At the door the glass is exactly the Blank Board: no key glint, clear coat or reflection (every tier).
        .replace("#include <opaque_fragment>", "outgoingLight = mix(outgoingLight, totalEmissiveRadiance, uCover);\n#include <opaque_fragment>")
        // The key light's glint on the glass stays below the bloom threshold; only fresh ink blooms.
        .replace("#include <dithering_fragment>", "\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(mix(1.0, 1.4, 1.0 - uDark)) + rkWt.rgb * 1.2);\n#include <dithering_fragment>");
    };
    if (!low && ink.cv.pageL.width > 2) screenMat.defines = { RK_PROJ_PAGE: "" };
    screenMat.customProgramCacheKey = () => "rk-anyboard-screen" + (screenMat.defines ? "-pl" : "");
    const screen = new THREE.Mesh(keep(new THREE.PlaneGeometry(SW, SH)), screenMat);
    screen.position.z = SCREEN_Z;
    pivot.add(screen);
    // The Classic toolbar on the glass, over the page and under the exploding layers.
    const tbar = toolbarPlane(THREE, { width: SW, dark: ink.dark, opts: tbOpts(st.tool), anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
    tbar.mesh.position.set(0, -SH / 2, SCREEN_Z + 0.0005);
    pivot.add(tbar.mesh);
    keep({ dispose: () => tbar.dispose() });

    // ----------------------------------------------------- the layers ---
    const LW = high ? 1024 : tier === "mid" ? 768 : 512, LH = Math.round((LW * 9) / 16);
    const layerCanvas = LAYERS.map(() => makeCanvas(LW, LH));
    const layerTex = layerCanvas.map((c) => ctex(c));
    function paintLayers() {
      LAYERS.forEach((l, i) => { paintLayer(l.key, layerCanvas[i], ink.pal, ink.dark, ink.page, lang); layerTex[i].needsUpdate = true; });
    }
    paintLayers();
    const layerGeo = keep(new THREE.PlaneGeometry(SW, SH));
    const layersG = new THREE.Group();
    pivot.add(layersG);
    const layerU = LAYERS.map(() => ({ uRim: { value: 0 }, uRimCol: { value: C(MINT).multiplyScalar(1.4) }, uLight: { value: 0 }, uEdgeCol: { value: C("#8a9198") } }));
    const layers = LAYERS.map((l, i) => {
      const m = keep(new THREE.MeshPhysicalMaterial({
        map: layerTex[i], emissiveMap: layerTex[i], emissive: 0xffffff, emissiveIntensity: 0.95, color: 0x000000,
        roughness: 0.12, metalness: 0, clearcoat: low ? 0 : 1, clearcoatRoughness: 0.05, envMapIntensity: 0.6, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide,
      }));
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, layerU[i]);
        sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uRim; uniform vec3 uRimCol; uniform float uLight; uniform vec3 uEdgeCol;").replace("#include <emissivemap_fragment>", LAYER_FRAG)
          .replace("#include <dithering_fragment>", CLAMP.replace("RK_MAX", "1.15"));
      };
      m.customProgramCacheKey = () => "rk-anyboard-layer";
      const mesh = new THREE.Mesh(layerGeo, m);
      mesh.renderOrder = 10 + (4 - i);
      layersG.add(mesh);
      return mesh;
    });
    const inkLocal = (x, y, z = 0) => [(x / INK_W - 0.5) * SW, (0.5 - y / INK_H) * SH, z];
    const IL = [0, 0]; // per-frame variant: no allocation
    const inkLocalTo = (x, y) => { IL[0] = (x / INK_W - 0.5) * SW; IL[1] = (0.5 - y / INK_H) * SH; return IL; };

    // Plates in the light studio: printed acetate (lit), not glowing film.
    function layerLook(dark) {
      for (let i = 0; i < 5; i++) {
        const m = layers[i].material;
        m.color.set(dark ? 0x000000 : 0xffffff);
        // Light: printed acetate lit by the key (no glow, little sheen), so the plates stay crisp, not milky.
        m.emissiveIntensity = dark ? 0.95 : 0.45;
        m.envMapIntensity = dark ? 0.6 : 0;
        m.clearcoat = low || !dark ? 0 : 1;
        m.specularIntensity = dark ? 1 : 0; // light: printed acetate, ink stays ink-dark under the stack
        layerU[i].uLight.value = dark ? 0 : 1;
        layerU[i].uEdgeCol.value.set(dark ? "#8a9198" : "#3a4047");
      }
      wire.material.color.set(dark ? MINT_INK_DARK : MINT_INK_LIGHT);
    }

    // 2 · GPU ink as wireframe triangle strips, plus one stroke at 6×.
    const wire = (() => {
      const v = [];
      const strip = (pts, w, sx = 1, ox = 0, oy = 0, stepPx = 9, taper = false) => {
        const rs = [];
        let acc = 0;
        rs.push(pts[0]);
        for (let i = 1; i < pts.length; i++) {
          acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          if (acc >= stepPx || i === pts.length - 1) { rs.push(pts[i]); acc = 0; }
        }
        if (rs.length < 2) return;
        const L = [], R = [];
        for (let i = 0; i < rs.length; i++) {
          const a = rs[Math.max(0, i - 1)], b = rs[Math.min(rs.length - 1, i + 1)];
          let dx = b[0] - a[0], dy = b[1] - a[1];
          const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
          const f = i / (rs.length - 1), hw = (w * 0.5) * sx * (taper ? 0.3 + 0.7 * Math.pow(Math.sin(Math.PI * Math.min(1, f * 1.15)), 0.55) : 1);
          const px = ox + rs[i][0] * sx, py = oy + rs[i][1] * sx;
          L.push(inkLocal(px - dy * hw, py + dx * hw, 0.0012)); R.push(inkLocal(px + dy * hw, py - dx * hw, 0.0012));
        }
        for (let i = 0; i < rs.length - 1; i++) {
          v.push(...L[i], ...L[i + 1], ...R[i], ...R[i + 1], ...L[i], ...R[i], ...L[i], ...R[i + 1]);
        }
        v.push(...L[rs.length - 1], ...R[rs.length - 1]);
      };
      // One stroke at 6×: a handwritten "a" whose width follows the pen's pressure, its triangle strip readable.
      const [bx, by, bw, bh] = BOX6;
      const sample = smooth([[52, 8], [34, 0], [12, 10], [4, 26], [14, 36], [34, 30], [50, 12], [50, 30], [62, 38]], 8);
      const sk = 8.2;
      strip(sample, 5.2, sk, bx + bw / 2 - 33 * sk, by + bh / 2 + 24 - 19 * sk, 2.2, true);
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      const m = keep(new THREE.LineBasicMaterial({ color: C(MINT_INK_DARK), transparent: true, opacity: 0, depthWrite: false }));
      const lines = new THREE.LineSegments(g, m);
      lines.renderOrder = 21;
      layers[1].add(lines);
      return lines;
    })();

    layerLook(theme === "dark");

    // 4 · Smart Object: the ball and a short ghost trail (instanced).
    const BALLS = 10;
    const balls = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(1, 20, 14)),
      keep(new THREE.MeshPhysicalMaterial({ color: "#ff6b57", roughness: 0.25, metalness: 0, clearcoat: low ? 0 : 1, emissive: "#ff6b57", emissiveIntensity: 0.25, transparent: true, opacity: 0, depthWrite: false })), BALLS);
    balls.renderOrder = 22;
    layers[3].add(balls);

    // 5 · Replay: a film strip of stroke-timing ticks running off the edge, and the .rpk slab.
    const filmTex = ctex(filmStripCanvas());
    filmTex.wrapS = THREE.RepeatWrapping; filmTex.repeat.set(1.5, 1);
    const film = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.56, 0.06)),
      keep(new THREE.MeshBasicMaterial({ map: filmTex, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })));
    film.position.set(...inkLocal(FILM[0], FILM[1], 0.004));
    film.renderOrder = 23;
    layers[4].add(film);
    const slab = new THREE.Mesh(keep(new RoundedBoxGeometry(0.3, 0.19, 0.016, 3, 0.006)),
      keep(new THREE.MeshPhysicalMaterial({ color: "#e6fbf3", map: ctex(slabCanvas()), roughness: 0.05, metalness: 0, clearcoat: 1, transparent: true, opacity: 0, emissive: MINT, emissiveIntensity: 0.18, depthWrite: false })));
    slab.position.set(...inkLocal(SLAB[0], SLAB[1], 0.05));
    slab.rotation.set(0.1, -0.32, 0.05);
    slab.renderOrder = 24;
    layers[4].add(slab);
    const layerExtras = [[], [wire.material, 1], [], [balls.material, 1], [film.material, 1, slab.material, 0.75]];

    // ------------------------------------------------------ the shells ---
    // Projector: lime-washed wall behind the ink, a ceiling projector, a dusty cone.
    const projU = disU();
    const limeTex = ctex(limewashCanvas(), true, true);
    limeTex.wrapS = limeTex.wrapT = THREE.RepeatWrapping; limeTex.repeat.set(9, 3);
    const WALL_H = 4.2, WALL_Y = -CENTER_Y + WALL_H / 2;
    const projWall = new THREE.Mesh(keep(new THREE.PlaneGeometry(13, WALL_H)),
      keep(new THREE.MeshStandardMaterial({ map: limeTex, alphaMap: ctex(fadeCanvas(), false), transparent: true, depthWrite: false, roughness: 0.96, metalness: 0, envMap: roomRT.texture, envMapIntensity: 0.25 })));
    projWall.renderOrder = -4;
    projWall.position.set(0, WALL_Y, SCREEN_Z - 0.012);
    projWall.receiveShadow = false; // light adds: nothing casts a shadow onto a projection
    pivot.add(projWall);
    const PB = [0.12, 0.66, 1.15];
    const projBody = (() => {
      const paint = (g, hex) => {
        const c = C(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
        g.setAttribute("color", new THREE.BufferAttribute(a, 3));
        return g;
      };
      // A ceiling projector seen from behind: body, lens barrel toward the wall, side vents,
      // a rear panel with ports, a ceiling rod and plate, and a mint status LED.
      const parts = [
        paint(new RoundedBoxGeometry(0.34, 0.11, 0.28, 4, 0.024), "#dfe2e5"),
        paint(new THREE.CylinderGeometry(0.042, 0.046, 0.05, 40).rotateX(Math.PI / 2).translate(0.07, 0, -0.158).toNonIndexed(), "#121416"),
        paint(new THREE.TorusGeometry(0.043, 0.004, 8, 40).translate(0.07, 0, -0.184).toNonIndexed(), "#6b7480"),
        paint(new THREE.CylinderGeometry(0.012, 0.012, 1.6, 12).translate(0, 0.85, 0).toNonIndexed(), "#8b939e"),
        paint(new RoundedBoxGeometry(0.12, 0.012, 0.12, 2, 0.004).translate(0, 0.062, 0), "#8b939e"),
        paint(new RoundedBoxGeometry(0.15, 0.034, 0.004, 2, 0.0015).translate(-0.06, -0.012, 0.1405), "#3a3f45"),
      ];
      for (let i = 0; i < 7; i++) parts.push(paint(new RoundedBoxGeometry(0.004, 0.06, 0.012, 1, 0.0015).translate(0.17, 0, -0.08 + i * 0.022), "#2a2e33"));
      for (let i = 0; i < 3; i++) parts.push(paint(new RoundedBoxGeometry(0.022, 0.01, 0.004, 1, 0.0015).translate(-0.1 + i * 0.03, -0.012, 0.1425), "#0b0c0e"));
      for (let i = 0; i < parts.length; i++) if (parts[i].index) { const ng = parts[i].toNonIndexed(); parts[i].dispose(); parts[i] = ng; }
      for (const g of parts) {
        if (g.attributes.uv === undefined) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv", "color"].includes(k)) g.deleteAttribute(k);
      }
      const merged = keep(mergeGeometries(parts));
      parts.forEach((g) => g.dispose());
      const grp = new THREE.Group();
      const mesh = new THREE.Mesh(merged, keep(dissolve(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.15 }), projU)));
      mesh.castShadow = true;
      const led = new THREE.Mesh(keep(new THREE.CircleGeometry(0.0035, 16)), keep(dissolve(new THREE.MeshBasicMaterial({ color: C(MINT).multiplyScalar(3) }), projU, 8)));
      led.position.set(0.12, -0.008, 0.1452);
      // The lens, lit from inside: a bright ring where the barrel meets the beam.
      const lensRing = new THREE.Mesh(keep(new THREE.TorusGeometry(0.044, 0.0032, 10, 48).translate(0.07, 0, -0.185)), keep(dissolve(new THREE.MeshBasicMaterial({ color: C(K5800).multiplyScalar(2.2) }), projU, 8)));
      grp.add(mesh, led, lensRing);
      grp.position.set(...PB);
      grp.rotation.y = -0.1;
      pivot.add(grp);
      return grp;
    })();
    const apex = new THREE.Vector3(PB[0] + 0.07, PB[1], PB[2] - 0.185);
    const coneU = { uI: { value: 0 }, uColor: { value: C(K5800) } };
    const cone = (() => {
      const cs = [[-SW / 2, SH / 2], [SW / 2, SH / 2], [SW / 2, -SH / 2], [-SW / 2, -SH / 2]];
      const pos = [], at = [], as = [];
      for (let i = 0; i < 4; i++) {
        const a = cs[i], b = cs[(i + 1) % 4];
        pos.push(apex.x, apex.y, apex.z, a[0], a[1], SCREEN_Z + 0.002, b[0], b[1], SCREEN_Z + 0.002);
        at.push(0, 1, 1); as.push(0.5, 0, 1);
      }
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("aT", new THREE.Float32BufferAttribute(at, 1));
      g.setAttribute("aS", new THREE.Float32BufferAttribute(as, 1));
      const m = keep(new THREE.ShaderMaterial({ uniforms: coneU, vertexShader: CONE_VS, fragmentShader: CONE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const mesh = new THREE.Mesh(g, m);
      mesh.renderOrder = 30;
      mesh.frustumCulled = false;
      pivot.add(mesh);
      return mesh;
    })();
    // The projector's light spills past the image onto the wall around it.
    const spill = new THREE.Mesh(keep(new THREE.PlaneGeometry(SW * 2.1, SH * 2.3)),
      keep(new THREE.MeshBasicMaterial({ map: ctex(spillCanvas()), color: C(K5800), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })));
    spill.position.z = SCREEN_Z - 0.006;
    spill.renderOrder = -3;
    spill.visible = false;
    pivot.add(spill);
    const DUSTN = low ? 0 : high ? 1500 : 500;
    const motesU = { uI: { value: 0 }, uTime: { value: 0 }, uPx: { value: 600 }, uColor: { value: C(K5800) } };
    const motes = (() => {
      if (!DUSTN) return null;
      const r = rng(1234), pos = new Float32Array(DUSTN * 3), seed = new Float32Array(DUSTN);
      for (let i = 0; i < DUSTN; i++) {
        const t = 0.06 + Math.pow(r(), 0.7) * 0.9, u = (r() * 2 - 1) * 0.92, v = (r() * 2 - 1) * 0.92;
        const bx = (u * SW) / 2, by = (v * SH) / 2, bz = SCREEN_Z;
        pos[i * 3] = apex.x + (bx - apex.x) * t; pos[i * 3 + 1] = apex.y + (by - apex.y) * t; pos[i * 3 + 2] = apex.z + (bz - apex.z) * t;
        seed[i] = r();
      }
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
      const m = keep(new THREE.ShaderMaterial({ uniforms: motesU, vertexShader: MOTES_VS, fragmentShader: MOTES_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const pts = new THREE.Points(g, m);
      pts.frustumCulled = false;
      pts.renderOrder = 31;
      pivot.add(pts);
      return pts;
    })();

    // Laptop: lid with hinge, base with a keyboard deck (normal-mapped) and a trackpad.
    const lapU = disU();
    const aluMat = keep(dissolve(new THREE.MeshPhysicalMaterial({ color: STUDIO[theme].alu, metalness: 1, roughness: 0.3, clearcoat: low ? 0 : 0.2 }), lapU));
    const lid = (() => {
      const l = new RoundedBoxGeometry(1.8, 1.06, 0.028, 3, 0.012).translate(0, 0, SCREEN_Z - 0.0145);
      const h = new THREE.CylinderGeometry(0.016, 0.016, 1.62, 20).rotateZ(Math.PI / 2).translate(0, -0.545, SCREEN_Z - 0.016).toNonIndexed();
      const g = keep(mergeGeometries([l, h]));
      l.dispose(); h.dispose();
      const m = new THREE.Mesh(g, aluMat);
      m.castShadow = false; // the contact quad grounds it; a cast lid shadow read as a crease in the cyc
      pivot.add(m);
      return m;
    })();
    // The lid's front: black glass to a thin aluminium rim, so the screen edge reads as manufactured.
    const lidGlass = new THREE.Mesh(keep(new RoundedBoxGeometry(1.768, 1.028, 0.002, 2, 0.0009)),
      keep(dissolve(new THREE.MeshPhysicalMaterial({ color: "#060708", roughness: 0.18, metalness: 0, clearcoat: low ? 0 : 1, clearcoatRoughness: 0.06 }), lapU)));
    lidGlass.position.set(0, 0.0, SCREEN_Z - 0.0012);
    pivot.add(lidGlass);
    // The base hangs from the hinge; the hinge angle keeps it level on the floor whatever the lid's lean.
    const hinge = new THREE.Group();
    hinge.position.set(0, -0.545, SCREEN_Z - 0.016);
    pivot.add(hinge);
    const BASE = [0, -0.012, 0.6];
    const base = new THREE.Mesh(keep(new RoundedBoxGeometry(1.8, 0.034, 1.18, 4, 0.014)), aluMat);
    base.position.set(...BASE);
    base.castShadow = true;
    hinge.add(base);
    const kb = keyboardCanvases(theme === "dark");
    const deckMat = keep(dissolve(new THREE.MeshStandardMaterial({ map: ctex(kb.col, true, true), normalMap: ctex(kb.nm, false, true), metalness: 0.3, roughness: 0.42 }), lapU));
    const deck = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.66, 1.06).rotateX(-Math.PI / 2)), deckMat);
    deck.position.set(0, 0.0175, 0);
    deckMat.normalScale.set(0.55, 0.55);
    base.add(deck);
    const lapParts = [lid, base, lidGlass];

    // Tablet: slim body behind the ink, and a stylus beside it.
    const tabU = disU();
    const tablet = new THREE.Mesh(keep(new RoundedBoxGeometry(1.76, 1.02, 0.036, 4, 0.03).translate(0, 0, SCREEN_Z - 0.0185)),
      keep(dissolve(new THREE.MeshPhysicalMaterial({ color: "#1a1d21", metalness: 0.55, roughness: 0.3, clearcoat: low ? 0 : 0.8, clearcoatRoughness: 0.1 }), tabU)));
    tablet.castShadow = true;
    pivot.add(tablet);
    // A felt desk pad under the tablet: the ground that says "lying on a desk".
    const PAD_T = 0.06;
    const padMat = keep(dissolve(new THREE.MeshStandardMaterial({ color: "#ffffff", map: ctex(feltCanvas(theme === "dark"), true, true), roughness: 0.95, metalness: 0 }), tabU));
    const pad = new THREE.Mesh(keep(new RoundedBoxGeometry(2.3, 1.34, PAD_T, 4, 0.025)), padMat);
    pad.position.set(0.09, -0.01, SCREEN_Z - 0.0366 - PAD_T / 2);
    pad.receiveShadow = true;
    pivot.add(pad);
    // Soft occlusion where the tablet rests on the felt.
    const padAO = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.98, 1.22)), keep(dissolve(new THREE.MeshBasicMaterial({ map: ctex(contactShadowCanvas()), color: 0x000000, transparent: true, opacity: 0.7, depthWrite: false }), tabU)));
    padAO.position.set(0.0, -0.01, SCREEN_Z - 0.0366 + 0.0015);
    padAO.renderOrder = -2;
    pivot.add(padAO);
    const STY = [0.99, -0.02, SCREEN_Z - 0.0366 + 0.0182]; // lying on the felt beside the tablet
    const stylus = (() => {
      const prof = [[0, -0.45], [0.004, -0.444], [0.012, -0.41], [0.0175, -0.37], [0.018, 0.42], [0.0165, 0.442], [0.008, 0.45], [0, 0.451]].map(([x, y]) => new THREE.Vector2(x, y));
      const g = keep(new THREE.LatheGeometry(prof, 28));
      const n = g.attributes.position.count, colA = new Float32Array(n * 3), white = C("#eef0f2"), mint = C(MINT), tip = C("#9aa1a9");
      for (let i = 0; i < n; i++) {
        const y = g.attributes.position.getY(i), c = y > 0.3 && y < 0.33 ? mint : y < -0.41 ? tip : white;
        colA[i * 3] = c.r; colA[i * 3 + 1] = c.g; colA[i * 3 + 2] = c.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(colA, 3));
      const m = new THREE.Mesh(g, keep(dissolve(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.35, metalness: 0, clearcoat: low ? 0 : 0.5 }), tabU)));
      m.castShadow = true;
      m.position.set(...STY);
      m.rotation.z = 0.07;
      pivot.add(m);
      return m;
    })();
    // The stylus's own soft contact on the felt.
    const styAO = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.085, 0.98)), keep(dissolve(new THREE.MeshBasicMaterial({ map: ctex(contactShadowCanvas()), color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false }), tabU)));
    styAO.position.set(STY[0] + 0.012, STY[1] - 0.006, SCREEN_Z - 0.0366 + 0.0012);
    styAO.rotation.z = 0.07;
    styAO.renderOrder = -2;
    pivot.add(styAO);

    // Contact shadow under whatever is floating (instanced quad on the cyc floor).
    const contact = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
      keep(new THREE.MeshBasicMaterial({ map: ctex(contactShadowCanvas()), color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false })), 1);
    contact.renderOrder = -5;
    contact.frustumCulled = false;
    scene.add(contact);

    // ------------------------------------------------ the demo's hand ---
    // A white pen with a mint band (the band turns sun-yellow for the highlighter), its soft
    // shadow on the glass, and a palm's contact (mint glow) for the duster.
    const penG = new THREE.Group();
    const PEN_L = 0.15;
    const penBody = new THREE.Mesh(keep(new THREE.LatheGeometry([[0, 0], [0.0012, 0.0016], [0.0036, 0.011], [0.0055, 0.019], [0.0058, 0.03], [0.0058, PEN_L - 0.006], [0.0048, PEN_L - 0.001], [0, PEN_L]].map(([x, y]) => new THREE.Vector2(x, y)), 28)),
      keep(new THREE.MeshPhysicalMaterial({ color: "#f1f3f5", roughness: 0.36, metalness: 0, clearcoat: low ? 0 : 0.3, clearcoatRoughness: 0.25 })));
    const penBand = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.00595, 0.00595, 0.012, 28, 1, true).translate(0, 0.052, 0)),
      keep(new THREE.MeshStandardMaterial({ color: MINT, roughness: 0.35, emissive: MINT, emissiveIntensity: 0.15 })));
    const penTip = new THREE.Mesh(keep(new THREE.SphereGeometry(0.0016, 12, 8)), keep(new THREE.MeshBasicMaterial({ color: C(MINT_INK_DARK).multiplyScalar(1.6) })));
    penG.add(penBody, penBand, penTip);
    for (const m of [penBody, penBand]) m.castShadow = false;
    const penDir = new THREE.Vector3(0.42, 0.5, 0.76).normalize();
    const PEN_Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), penDir);
    // The dock: lying along the bottom bezel, right of centre, held by magnets (tip to the left).
    const DOCK = new THREE.Vector3(0.36, -(SH / 2 + (BEZEL[1] - SH) / 4) + 0.001, BEZEL[2] / 2 + 0.0079);
    const DOCK_Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
    penG.quaternion.copy(PEN_Q);
    penG.visible = false; penG.renderOrder = 43;
    pivot.add(penG);
    const penShadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0)),
      keep(new THREE.MeshBasicMaterial({ map: ctex(contactShadowCanvas()), color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false })));
    penShadow.visible = false; penShadow.renderOrder = 39;
    penShadow.rotation.z = -0.62;
    pivot.add(penShadow);
    const palm = new THREE.Group();
    const palmFill = new THREE.Mesh(keep(new THREE.CircleGeometry(1, 48)), keep(new THREE.MeshBasicMaterial({ color: C(MINT_INK_DARK), transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending })));
    const palmRing = new THREE.Mesh(keep(new THREE.RingGeometry(0.93, 1, 64)), keep(new THREE.MeshBasicMaterial({ color: C(MINT_INK_DARK).multiplyScalar(1.6), transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending })));
    palm.add(palmFill, palmRing);
    palm.visible = false; palm.renderOrder = 44;
    palm.rotation.z = -0.25;
    pivot.add(palm);
    let penVis = 0, palmVis = 0, penLift = 0;
    function actorLook(dark) {
      const bl = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      palmFill.material.blending = palmRing.material.blending = bl;
      palmFill.material.color.set(dark ? MINT_INK_DARK : MINT_INK_LIGHT);
      palmRing.material.color.set(dark ? MINT_INK_DARK : MINT_INK_LIGHT).multiplyScalar(dark ? 1.6 : 1);
      palmFill.material.needsUpdate = palmRing.material.needsUpdate = true;
      penShadow.material.opacity = dark ? 0.5 : 0.28;
    }
    actorLook(theme === "dark");

    // Today's page, outlined in mint while it is one tile of the semester wall.
    const todayFrame = (() => {
      const sh = new THREE.Shape();
      const o = 0.022, w = BEZEL[0] / 2 + o, h = BEZEL[1] / 2 + o, t = 0.012;
      sh.moveTo(-w, -h); sh.lineTo(w, -h); sh.lineTo(w, h); sh.lineTo(-w, h); sh.lineTo(-w, -h);
      const hole = new THREE.Path();
      hole.moveTo(-w + t, -h + t); hole.lineTo(-w + t, h - t); hole.lineTo(w - t, h - t); hole.lineTo(w - t, -h + t); hole.lineTo(-w + t, -h + t);
      sh.holes.push(hole);
      const m = new THREE.Mesh(keep(new THREE.ShapeGeometry(sh)), keep(new THREE.MeshBasicMaterial({ color: C(MINT_INK_DARK).multiplyScalar(1.3), transparent: true, opacity: 0, depthWrite: false })));
      m.position.z = 0.002;
      m.visible = false;
      pivot.add(m);
      return m;
    })();

    // ----------------------------------------- the visitor's laser + dust ---
    const LZ = SCREEN_Z + 0.004;
    const lzPos = new Float32Array(48 * 3), lzA = new Float32Array(48);
    const laserU = { uColor: { value: C(MINT_INK_DARK).multiplyScalar(4) } };
    const laserRibbon = (() => {
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute("position", new THREE.BufferAttribute(lzPos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute("aA", new THREE.BufferAttribute(lzA, 1).setUsage(THREE.DynamicDrawUsage));
      const idx = [];
      for (let i = 0; i < 23; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      g.setIndex(idx);
      const m = keep(new THREE.ShaderMaterial({ uniforms: laserU, vertexShader: LASER_VS, fragmentShader: LASER_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 40;
      pivot.add(mesh);
      return mesh;
    })();
    const laserDot = new THREE.Mesh(keep(new THREE.CircleGeometry(0.0085, 28)),
      keep(new THREE.MeshBasicMaterial({ color: C(MINT_INK_DARK).multiplyScalar(4), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    laserDot.visible = false; laserDot.renderOrder = 41;
    pivot.add(laserDot);
    // Dark: HDR mint, additive, so it blooms. Light: additive light vanishes on a whiteboard, so plain mint ink-light.
    function laserLook(dark) {
      const bl = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      laserU.uColor.value.set(dark ? MINT_INK_DARK : MINT_INK_LIGHT).multiplyScalar(dark ? 4 : 1);
      laserDot.material.color.set(dark ? MINT_INK_DARK : MINT_INK_LIGHT).multiplyScalar(dark ? 4 : 1);
      laserRibbon.material.blending = bl; laserDot.material.blending = bl;
    }
    laserLook(theme === "dark");

    const DUST_N = 2000;
    const dPos = new Float32Array(DUST_N * 3), dVel = new Float32Array(DUST_N * 3), dT0 = new Float32Array(DUST_N).fill(-1e4);
    let dustHead = 0, dustUntil = 0;
    const dustU = { uTime: { value: 0 }, uPx: { value: 600 }, uColor: { value: C("#eef0f2") } };
    const chalkDust = (() => {
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute("position", new THREE.BufferAttribute(dPos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute("aVel", new THREE.BufferAttribute(dVel, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute("aT0", new THREE.BufferAttribute(dT0, 1).setUsage(THREE.DynamicDrawUsage));
      const m = keep(new THREE.ShaderMaterial({ uniforms: dustU, vertexShader: DUST_VS, fragmentShader: DUST_FS, transparent: true, depthWrite: false }));
      const pts = new THREE.Points(g, m);
      pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 42;
      pivot.add(pts);
      return pts;
    })();
    emitDust = (x, y, r, n) => {
      if (!ink.dark || reduce || gov.particlesOff) return;
      const t0 = performance.now() / 1000, rr = (r * SW) / INK_W;
      const lx = (x / INK_W - 0.5) * SW, ly = (0.5 - y / INK_H) * SH;
      for (let k = 0; k < n; k++) {
        const i = dustHead; dustHead = (dustHead + 1) % DUST_N;
        dPos[i * 3] = lx + (Math.random() - 0.5) * rr * 1.6; dPos[i * 3 + 1] = ly + (Math.random() - 0.5) * rr * 1.2; dPos[i * 3 + 2] = SCREEN_Z + 0.004;
        dVel[i * 3] = (Math.random() - 0.5) * 0.06; dVel[i * 3 + 1] = Math.random() * 0.03; dVel[i * 3 + 2] = 0.015 + Math.random() * 0.05;
        dT0[i] = t0 + Math.random() * 0.05;
      }
      const g = chalkDust.geometry;
      g.attributes.position.needsUpdate = true; g.attributes.aVel.needsUpdate = true; g.attributes.aT0.needsUpdate = true;
      dustUntil = performance.now() + 1950;
    };

    // ---------------------------------------------------- 100,000 strokes ---
    const WCOLS = 50, WROWS = 8, BCOL = 34, BROW = 3, PAGES = WCOLS * WROWS - 1, ARC = 400, PITCH_X = 1.82, PITCH_Y = 1.07;
    const NSTROKES = wallInfo.total;
    const wallU = { uT: { value: 0 }, uInk: { value: new THREE.Color() }, uMint: { value: new THREE.Color() }, uPlate: { value: new THREE.Color() }, uSun: { value: new THREE.Color() } };
    const wallMat = keep(new THREE.ShaderMaterial({ uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...wallU }, vertexShader: WALL_VS, fragmentShader: WALL_FS, fog: true }));
    const wallGeo = keep(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0));
    const aStart = new THREE.InstancedBufferAttribute(new Float32Array(PAGES + NSTROKES).fill(1e6), 1);
    const aKind = new THREE.InstancedBufferAttribute(new Float32Array(PAGES + NSTROKES), 1);
    wallGeo.setAttribute("aStart", aStart);
    wallGeo.setAttribute("aKind", aKind);
    const wall = new THREE.InstancedMesh(wallGeo, wallMat, PAGES + NSTROKES);
    wall.frustumCulled = false;
    wall.visible = false;
    pivot.add(wall);
    function wallColors() {
      const s = ink.dark ? STUDIO.dark : STUDIO.light;
      wallU.uInk.value.set(s.wallInk); wallU.uMint.value.set(s.wallMint); wallU.uPlate.value.set(s.wallPlate); wallU.uSun.value.set(s.wallSun);
    }
    wallColors();
    // Page order: the semester fills outward from today's page.
    const pageCells = [];
    for (let c = 0; c < WCOLS; c++) for (let r = 0; r < WROWS; r++) if (!(c === BCOL && r === BROW)) pageCells.push([c, r]);
    {
      const jr = rng(4242);
      const rank = pageCells.map(([c, r], i) => [Math.abs(c - BCOL) + Math.abs(r - BROW) * 1.6 + jr() * 1.5, i]).sort((a, b) => a[0] - b[0]);
      // Strokes are stored nearest page first, so a device that draws fewer keeps the pages around today's.
      rank.forEach(([, i], k) => { pageCells[i][2] = 0.15 + (8.4 * k) / PAGES; pageCells[i][3] = k; });
    }
    const perPage = Math.floor(NSTROKES / PAGES), extra = NSTROKES % PAGES;
    const strokeBase = (k) => PAGES + k * perPage + Math.min(k, extra);
    let wallFilled = 0, wallIdle = 0, wallReady = false;
    const sortedStarts = new Float32Array(NSTROKES);
    const M = wall.instanceMatrix.array;
    function writeInst(i, Rx, Rz, Nx, Nz, px, py, pz, ang, len, wid) {
      const ca = Math.cos(ang), sa = Math.sin(ang), o = i * 16;
      M[o] = Rx * ca * len; M[o + 1] = sa * len; M[o + 2] = Rz * ca * len; M[o + 3] = 0;
      M[o + 4] = -Rx * sa * wid; M[o + 5] = ca * wid; M[o + 6] = -Rz * sa * wid; M[o + 7] = 0;
      M[o + 8] = Nx; M[o + 9] = 0; M[o + 10] = Nz; M[o + 11] = 0;
      M[o + 12] = px; M[o + 13] = py; M[o + 14] = pz; M[o + 15] = 1;
    }
    function fillPage(k) {
      const [c, r, t0] = pageCells[k];
      const phi = ((c - BCOL) * PITCH_X) / ARC, Rx = Math.cos(phi), Rz = Math.sin(phi), Nx = -Math.sin(phi), Nz = Math.cos(phi);
      const cx = ARC * Math.sin(phi), cy = (r - BROW) * PITCH_Y, cz = ARC * (1 - Math.cos(phi));
      // The page itself: every plate of the semester is up early, then the strokes write in.
      writeInst(k, Rx, Rz, Nx, Nz, cx - Rx * SW * 0.5, cy, cz - Rz * SW * 0.5, 0, SW, SH);
      aStart.array[k] = 0.02 + 0.9 * (t0 - 0.15) / 8.4 - 0.33; aKind.array[k] = 2;
      // Its strokes: a title, lines of words, sometimes a diagram.
      const rk = pageCells[k][3], n = perPage + (rk < extra ? 1 : 0), b0 = strokeBase(rk), rnd = rng(9001 + k * 7919);
      let i = 0;
      const put = (sx, sy, ang, len, wid, kind = 0, lift = 0.006) => {
        if (i >= n) return false;
        const idx = b0 + i, px = cx + Rx * sx + Nx * lift, pz = cz + Rz * sx + Nz * lift;
        writeInst(idx, Rx, Rz, Nx, Nz, px, cy + sy, pz, ang, len, wid);
        aStart.array[idx] = t0 + (i / n) * 0.95;
        aKind.array[idx] = kind === true ? 1 : kind || 0;
        i++;
        return true;
      };
      const L = (x0, y0, x1, y1, w = 0.011, m = 0) => put(x0, y0, Math.atan2(y1 - y0, x1 - x0), Math.hypot(x1 - x0, y1 - y0), w, m);
      const PL = (pts, w, m) => { for (let q = 1; q < pts.length; q++) L(pts[q - 1][0], pts[q - 1][1], pts[q][0], pts[q][1], w, m); };
      const ARCs = (x0, y0, R, a0, a1, nS, w, m) => { const pts = []; for (let q = 0; q <= nS; q++) { const a = a0 + (a1 - a0) * (q / nS); pts.push([x0 + Math.cos(a) * R, y0 + Math.sin(a) * R]); } PL(pts, w, m); };
      const arrowL = (x0, y0, x1, y1, w, m) => { L(x0, y0, x1, y1, w, m); const a = Math.atan2(y1 - y0, x1 - x0), h = 0.022; L(x1, y1, x1 - h * Math.cos(a - 0.5), y1 - h * Math.sin(a - 0.5), w, m); L(x1, y1, x1 - h * Math.cos(a + 0.5), y1 - h * Math.sin(a + 0.5), w, m); };
      // Title: English, or a Bangla line (the মাত্রা bar over each word, letters hanging from it).
      let x = -0.72;
      const tw = 0.3 + rnd() * 0.35, bangla = (c * 3 + r) % 5 === 1;
      if (bangla) {
        while (x < -0.72 + tw && i < n) {
          const letters = 2 + Math.floor(rnd() * 3), wl = letters * 0.03;
          L(x - 0.004, 0.386, x + wl + 0.004, 0.386, 0.012);
          for (let l = 0; l < letters; l++) { const lx = x + 0.008 + l * 0.03; L(lx + 0.016, 0.386, lx + 0.016, 0.348); PL([[lx + 0.016, 0.36], [lx + 0.002, 0.364], [lx, 0.35], [lx + 0.01, 0.344]]); }
          x += wl + 0.024;
        }
      } else {
        while (x < -0.72 + tw && i < n) { const l = 0.025 + rnd() * 0.05; put(x, 0.37 + (rnd() - 0.5) * 0.012, (rnd() - 0.5) * 0.12, l, 0.016); x += l + 0.014; }
      }
      if (i < n) put(-0.72, 0.335, 0, tw, 0.008, rnd() < 0.5 ? 1 : 0);
      // One of twelve diagrams, school and university, chosen so neighbouring pages differ.
      const diagram = n > 60 && rnd() < 0.7;
      const motif = (c * 5 + r * 7 + Math.floor(rnd() * 2)) % 12;
      if (diagram) {
        const ox = 0.2 + rnd() * 0.08, oy = -0.08 + rnd() * 0.08, W = 0.44, H = 0.3;
        if (motif === 0) { // h–t parabola with axes
          L(ox, oy, ox + W, oy); L(ox, oy, ox, oy + H);
          const pts = []; for (let q = 0; q <= 10; q++) { const tt = q / 10; pts.push([ox + tt * W * 0.9, oy + 4 * tt * (1 - tt) * H * 0.85]); } PL(pts, 0.012, 1);
        } else if (motif === 1) { // block, forces
          const bx = ox + 0.12, by = oy + 0.06; L(ox, oy + 0.06, ox + W, oy + 0.06);
          PL([[bx, by], [bx + 0.14, by], [bx + 0.14, by + 0.1], [bx, by + 0.1], [bx, by]]);
          arrowL(bx + 0.14, by + 0.05, bx + 0.3, by + 0.05, 0.011, 1); arrowL(bx + 0.07, by + 0.1, bx + 0.07, by + 0.22, 0.011);
        } else if (motif === 2) { // vector field (curl), 5 × 4
          for (let a = 0; a < 5; a++) for (let bq = 0; bq < 4; bq++) {
            const px = ox + 0.04 + a * 0.09, py = oy + 0.04 + bq * 0.075, vx = -(py - oy - 0.15), vy = px - ox - 0.22, l = Math.hypot(vx, vy) || 1;
            arrowL(px, py, px + (vx / l) * 0.045, py + (vy / l) * 0.045, 0.008, a === 2 && bq === 2 ? 1 : 0);
          }
        } else if (motif === 3) { // 2 × 2 matrix and the grid it shears
          const mx = ox, my = oy + 0.04, mh = 0.2;
          PL([[mx + 0.02, my], [mx, my], [mx, my + mh], [mx + 0.02, my + mh]]); PL([[mx + 0.14, my], [mx + 0.16, my], [mx + 0.16, my + mh], [mx + 0.14, my + mh]]);
          L(mx + 0.035, my + 0.15, mx + 0.06, my + 0.15); L(mx + 0.095, my + 0.13, mx + 0.115, my + 0.17); L(mx + 0.04, my + 0.04, mx + 0.06, my + 0.06); L(mx + 0.1, my + 0.05, mx + 0.12, my + 0.05);
          for (let q = 0; q < 4; q++) { L(ox + 0.22 + q * 0.06, oy + 0.04, ox + 0.3 + q * 0.06, oy + 0.26, 0.009, q === 0 ? 1 : 0); L(ox + 0.22 + q * 0.027, oy + 0.04 + q * 0.073, ox + 0.4 + q * 0.027, oy + 0.04 + q * 0.073, 0.009); }
        } else if (motif === 4) { // DNA double helix
          const s1 = [], s2 = []; for (let q = 0; q <= 14; q++) { const tt = q / 14, xx = ox + tt * W, ph = tt * Math.PI * 3; s1.push([xx, oy + 0.15 + 0.09 * Math.sin(ph)]); s2.push([xx, oy + 0.15 - 0.09 * Math.sin(ph)]); }
          PL(s1, 0.011, 1); PL(s2, 0.011);
          for (let q = 1; q < 14; q += 2) L(s1[q][0], s1[q][1], s2[q][0], s2[q][1], 0.007);
        } else if (motif === 5) { // benzene ring with a curly arrow
          const hx = ox + 0.14, hy = oy + 0.15, R = 0.09, P6 = [];
          for (let q = 0; q <= 6; q++) { const a = Math.PI / 6 + (q * Math.PI) / 3; P6.push([hx + Math.cos(a) * R, hy + Math.sin(a) * R]); }
          PL(P6);
          for (let q = 0; q < 6; q += 2) { const a = P6[q], bq = P6[q + 1]; L(hx + (a[0] - hx) * 0.78, hy + (a[1] - hy) * 0.78, hx + (bq[0] - hx) * 0.78, hy + (bq[1] - hy) * 0.78, 0.008); }
          ARCs(ox + 0.3, oy + 0.2, 0.07, Math.PI * 0.1, Math.PI * 0.95, 6, 0.01, 1); L(ox + 0.233, oy + 0.215, ox + 0.245, oy + 0.19, 0.01, 1);
          L(ox + 0.33, oy + 0.08, ox + 0.42, oy + 0.08); L(ox + 0.375, oy + 0.04, ox + 0.375, oy + 0.12);
        } else if (motif === 6) { // number line, with a jump
          arrowL(ox, oy + 0.08, ox + W, oy + 0.08, 0.01);
          for (let q = 0; q <= 8; q++) L(ox + 0.02 + q * 0.05, oy + 0.06, ox + 0.02 + q * 0.05, oy + 0.1, 0.008);
          ARCs(ox + 0.195, oy + 0.1, 0.075, Math.PI * 0.95, Math.PI * 0.05, 7, 0.011, 1);
        } else if (motif === 7) { // two-set Venn
          ARCs(ox + 0.15, oy + 0.15, 0.12, 0, Math.PI * 2, 14); ARCs(ox + 0.29, oy + 0.15, 0.12, 0, Math.PI * 2, 14, 0.011, 1);
        } else if (motif === 8) { // AND gate and its wires
          const gx0 = ox + 0.14, gy0 = oy + 0.06;
          PL([[gx0 + 0.08, gy0], [gx0, gy0], [gx0, gy0 + 0.18], [gx0 + 0.08, gy0 + 0.18]]); ARCs(gx0 + 0.08, gy0 + 0.09, 0.09, Math.PI / 2, -Math.PI / 2, 8);
          L(ox, gy0 + 0.05, gx0, gy0 + 0.05); L(ox, gy0 + 0.13, gx0, gy0 + 0.13); L(gx0 + 0.17, gy0 + 0.09, ox + W, gy0 + 0.09, 0.011, 1);
        } else if (motif === 9) { // triangle with its angle
          PL([[ox + 0.02, oy + 0.02], [ox + 0.4, oy + 0.02], [ox + 0.12, oy + 0.26], [ox + 0.02, oy + 0.02]]); ARCs(ox + 0.02, oy + 0.02, 0.07, 0, 1.18, 5, 0.011, 1);
        } else if (motif === 10) { // flowchart: three boxes
          for (let q = 0; q < 3; q++) { const bx = ox + q * 0.16, by = oy + 0.1; PL([[bx, by], [bx + 0.1, by], [bx + 0.1, by + 0.08], [bx, by + 0.08], [bx, by]], 0.009, q === 1 ? 1 : 0); if (q < 2) arrowL(bx + 0.1, by + 0.04, bx + 0.16, by + 0.04, 0.008); }
        } else { // a square wave from three sine partials
          L(ox, oy + 0.15, ox + W, oy + 0.15, 0.008);
          const pts = []; for (let q = 0; q <= 24; q++) { const u = (q / 24) * Math.PI * 4; pts.push([ox + (q / 24) * W, oy + 0.15 + 0.11 * (Math.sin(u) + Math.sin(3 * u) / 3 + Math.sin(5 * u) / 5)]); }
          PL(pts, 0.011, 1);
        }
      }
      // One page in twelve has a line marked with the sun-yellow highlighter.
      if ((c * 11 + r * 5) % 12 === 3 && i < n) put(-0.73, 0.25 - 0.068 * (1 + ((c + r) % 3)) - 0.012, 0, 0.42 + rnd() * 0.3, 0.05, 3, 0.003);
      let y = 0.25;
      while (i < n) {
        x = -0.72 + rnd() * 0.03;
        const end = diagram && y > -0.2 ? 0.1 : 0.7 - rnd() * 0.22;
        while (x < end && i < n) {
          const letters = 2 + Math.floor(rnd() * 5), mint = rnd() < 0.08;
          for (let l = 0; l < letters && i < n; l++) {
            const up = rnd() < 0.62, len = up ? 0.022 + rnd() * 0.02 : 0.014 + rnd() * 0.014;
            put(x, y - 0.012, up ? (62 + rnd() * 28) * DEG : (-18 + rnd() * 36) * DEG, len, 0.011, mint ? 1 : 0);
            x += 0.012 + rnd() * 0.01;
          }
          x += 0.028 + rnd() * 0.02;
        }
        y -= 0.068;
        if (y < -0.42) y = 0.25 - 0.034 * (1 + Math.floor(rnd() * 3)); // the page fills up; write between the lines
      }
    }
    function finishWall() {
      wall.instanceMatrix.needsUpdate = true; aStart.needsUpdate = true; aKind.needsUpdate = true;
      sortedStarts.set(aStart.array.subarray(PAGES));
      sortedStarts.sort();
      wallReady = true;
      st.forceRender = true;
    }
    function fillWallIdle(deadline) {
      wallIdle = 0;
      if (!st.alive) return;
      let k = 0;
      while (wallFilled < PAGES && (k < 4 || (deadline && deadline.timeRemaining() > 2))) { fillPage(wallFilled++); k++; }
      if (wallFilled < PAGES) wallIdle = idle(fillWallIdle);
      else finishWall();
    }
    function ensureWall(now) {
      if (wallReady) return;
      if (now) { while (wallFilled < PAGES) fillPage(wallFilled++); finishWall(); if (wallIdle) { cancelIdle(wallIdle); wallIdle = 0; } return; }
      if (!wallIdle && wallFilled < PAGES) wallIdle = idle(fillWallIdle);
    }
    function strokesShown(uT) {
      let lo = 0, hi = NSTROKES;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sortedStarts[mid] < uT) lo = mid + 1; else hi = mid; }
      return lo;
    }

    // --------------------------------------------------------------- post ---
    let composer = null, bloom = null, grainPass = null;
    if (!low) {
      const d = dprNow();
      const rt = new THREE.WebGLRenderTarget(Math.round(st.w * d), Math.round(st.h * d), { type: THREE.HalfFloatType, samples: high ? 4 : 0 });
      composer = new EffectComposer(renderer, rt);
      composer.setPixelRatio(d);
      composer.setSize(st.w, st.h);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(st.w / 2, st.h / 2), 0.7, 0.35, high ? 1.0 : 0.85);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      grainPass = new ShaderPass(GRAIN_SHADER);
      composer.addPass(grainPass);
    }
    if (low) screenMat.toneMapped = false;

    // ------------------------------------------------------------- poses ---
    const P = {};
    const mk = (yaw, pitch, az, el, d, tn = 0, tx = 0, ty = 0, fov = st.vf) => ({ yaw, pitch, az, el, ld: Math.log(d), tn, tx, ty, fov });
    function computePoses() {
      const a = st.w / st.h, portrait = a < 1;
      const vf = a >= 1 ? 32 : Math.min(80, (2 * Math.atan(Math.tan(25 * DEG) / a)) / DEG);
      st.vf = vf;
      const th = Math.tan((vf * DEG) / 2), tw = th * a;
      const fitW = (w, f) => w / f / (2 * tw), fitH = (h, f) => h / f / (2 * th);
      const fit = (w, h, fw, fh) => Math.max(fitW(w, fw), fitH(h, fh));
      const cover = Math.min(SW / (2 * tw), SH / (2 * th)) * 0.985;
      P.cover = mk(0, 0, 0, 0, cover, SCREEN_Z);
      P.tcover = mk(-18, 4, -18, 4, cover, SCREEN_Z);
      // Landscape: the copy owns the left ~38 %, the subject sits right of it.
      // Portrait: the subject owns the upper ~55 %, the copy sits below it.
      if (!portrait) {
        const dR = fit(1.72, 0.996, 0.54, 0.72);
        P.rest = mk(-22, 4, 0, 5, dR, 0, -0.38 * (dR / fit(1.72, 0.996, 0.6, 0.78)), 0.06);
        // A compact staircase between the two label columns: plates step 3.5 cm left and 17 cm out.
        P.expl = mk(-12, 4, 20, 11, fit(2.3, 1.4, 0.58, 0.66), 0.4, -0.02, -0.02);
        P.hand = mk(-6, 2, 0, 3, fit(1.72, 0.996, 0.58, 0.7), 0, -0.47, 0.03);
        P.wallA = mk(-35, 0, 24, 4, 17.5, 0, -2.4, -0.9, 44);
        P.wallB = mk(-35, 0, 19, 5, 16.4, 0, -3.0, -0.85, 44);
        // Any board: the panel at 55 % of the width, right of the copy. Each shell then gets its own
        // product shot, reached by a camera move after its swap has settled (the swap itself is pixel-still).
        const dA = fit(1.98, 1.2, 0.56, 0.7);
        P.any = mk(-18, 4, -7, 8, dA, 0, -0.62, -0.05);
        P.anyP = mk(-18, 4, 16, 3, dA * 1.22, 0, -0.7, 0.16);
        P.anyL = mk(-18, 4, -12, 1, fit(2.1, 2.0, 0.5, 0.74), 0, -0.68, -0.34);
        P.anyT = mk(-18, 4, -10, -50, fit(2.15, 1.45, 0.5, 0.7), 0, -0.66, -0.02);
      } else {
        const wf = Math.min(80, vf + 6);
        const up = (d, f) => -d * th * f; // ty that lifts the subject by f of the half-height
        const dR = fitW(1.72, 0.92), dE = fitW(2.05, 0.94), dH = fitW(1.72, 0.94), dA = fitW(2.4, 0.9);
        P.rest = mk(-22, 4, 0, 5, dR, 0, 0, up(dR, 0.2));
        P.expl = mk(-12, 4, 20, 11, dE, 0.4, 0.03, up(dE, 0.2));
        P.hand = mk(-6, 2, 0, 3, dH, 0, 0, up(dH, 0.16));
        P.wallA = mk(-35, 0, 24, 14, 15, 0, -2.6, -1.6, wf);
        P.wallB = mk(-35, 0, 19, 14, 14.2, 0, -3.0, -1.6, wf);
        P.any = mk(-18, 4, -6, 7, dA, 0, 0, up(dA, 0.3));
        P.anyP = mk(-18, 4, 12, 3, dA * 1.2, 0, 0, up(dA, 0.24) + 0.1);
        P.anyL = mk(-18, 4, -10, 1, fitW(2.0, 0.9), 0, 0, up(fitW(2.0, 0.9), 0.26) - 0.3);
        P.anyT = mk(-18, 4, -8, -50, fitW(2.4, 0.92), 0, 0, up(fitW(2.4, 0.92), 0.24));
      }
      camera.aspect = a;
      camera.updateProjectionMatrix();
    }
    computePoses();
    const SEQ = [
      // As the first chapter there is no door to come out of: open on the board at rest, page written.
      first ? [0, "rest", null] : [S0, "cover", null], [0.14, "rest", easeInOut], [0.18, "rest", null], [0.28, "expl", easeInOut], [0.34, "expl", null],
      [0.41, "hand", easeInOut], [0.52, "hand", null], [0.58, "wallA", easeOut], [0.7, "wallB", (t) => t], [0.735, "any", easeInOut],
      // Holds across each swap window (SWAPS ± SWAP_W/2), moves between them.
      [0.789, "any", null], [0.801, "anyP", easeInOut], [0.811, "anyP", null], [0.839, "anyP", null],
      [0.851, "anyL", easeInOut], [0.856, "anyL", null], [0.884, "anyL", null], [0.895, "anyT", easeInOut],
      // As the last chapter there is no door to dive through: hold the tablet's product shot.
      [0.9, "anyT", null], last ? [DIVE_END, "anyT", null] : [DIVE_END, "tcover", (t) => t * t * (3 - 2 * t)],
    ];
    const FIELDS = ["yaw", "pitch", "az", "el", "ld", "tn", "tx", "ty", "fov"];
    const cur = mk(0, 0, 0, 0, 1), tgt = mk(0, 0, 0, 0, 1);
    function setPose(out, a, b, t) { for (const f of FIELDS) out[f] = a[f] + (b[f] - a[f]) * t; }
    function poseAt(p, out) {
      if (p <= SEQ[0][0]) return setPose(out, P[SEQ[0][1]], P[SEQ[0][1]], 0);
      for (let i = 1; i < SEQ.length; i++) {
        const s1 = SEQ[i], p1 = s1[0], ez = s1[2];
        if (p <= p1) {
          const s0 = SEQ[i - 1], p0 = s0[0];
          const t = ez ? ez(clamp((p - p0) / (p1 - p0), 0, 1)) : 1;
          return setPose(out, P[s0[1]], P[s1[1]], t);
        }
      }
      const end = P[SEQ[SEQ.length - 1][1]]; // past the last key: hold it (tcover, or the tablet when last)
      setPose(out, end, end, 0);
    }
    const REST_OF_BEAT = ["cover", "rest", "expl", "hand", "wallB", "any", last ? "anyT" : "tcover", last ? "anyT" : "tcover"];
    const SHELL_POSE = ["any", "anyP", "anyL", "anyT"];
    let snapPose = true;
    function chase(dt) {
      // 25°/s, except the long swing back from the wall, which may run faster so the first
      // any-board rest is framed when the scroll arrives.
      const k = 1 - Math.exp(-dt / 0.16), capCam = (st.p > 0.69 && st.p < 0.77 ? 60 : 25) * dt, capBoard = 50 * dt;
      let m = 0;
      for (const f of FIELDS) {
        let d = (tgt[f] - cur[f]) * k;
        if (f === "az" || f === "el") d = clamp(d, -capCam, capCam);
        else if (f === "yaw" || f === "pitch") d = clamp(d, -capBoard, capBoard);
        cur[f] += d;
        m = Math.max(m, Math.abs(tgt[f] - cur[f]));
      }
      return m;
    }

    // ------------------------------------------------------ labels (DOM) ---
    // Each leader starts at what its plate shows (LAYERS[i].ax/ay) and runs, with one elbow,
    // to a label on the nearer side. Labels keep the order of their anchors, so no lines cross.
    const AX = new Float32Array(5), AY = new Float32Array(5);
    const PIN_X = [100, 1050, 520, 1100, 1500];
    const v3 = new THREE.Vector3();
    const sideL = [], sideR = [], LYS = new Float32Array(5);
    function layoutLabels() {
      for (let i = 0; i < 5; i++) {
        const [lx, ly] = inkLocalTo(LAYERS[i].ax, LAYERS[i].ay);
        v3.set(lx, ly, 0.002).applyMatrix4(layers[i].matrixWorld).project(camera);
        AX[i] = (v3.x * 0.5 + 0.5) * st.w; AY[i] = (-v3.y * 0.5 + 0.5) * st.h;
      }
      if (st.portrait) {
        // Pins ride each plate's top edge, each over its own column, never on what the plate shows.
        for (let i = 0; i < 5; i++) {
          const [lx, ly] = inkLocalTo(PIN_X[i], 34);
          v3.set(lx, ly, 0.002).applyMatrix4(layers[i].matrixWorld).project(camera);
          const x = clamp((v3.x * 0.5 + 0.5) * st.w, 14, st.w - 14), y = (-v3.y * 0.5 + 0.5) * st.h;
          dom.lbls[i].style.transform = `translate3d(${(x - 12).toFixed(1)}px,${(y - 12).toFixed(1)}px,0)`;
          dom.paths[i].setAttribute("d", "");
          dom.dots[i].setAttribute("cx", "-20");
        }
        return;
      }
      // Split by the stack's centre on screen, then order each side by height.
      v3.set(0, 0, 0).applyMatrix4(layers[2].matrixWorld).project(camera);
      const cx = (v3.x * 0.5 + 0.5) * st.w;
      sideL.length = sideR.length = 0;
      for (let i = 0; i < 5; i++) (AX[i] < cx ? sideL : sideR).push(i);
      const margin = clamp(st.w * 0.05, 16, 76);
      const top = clamp(st.h * 0.11, 72, 118) + lhH + 22, bottom = st.h - 24;
      placeSide(sideL, true, margin, top, bottom);
      placeSide(sideR, false, margin, top, bottom);
    }
    // Runs every frame while the plates move: no closures or arrays are made here.
    function placeSide(list, left, margin, top, bottom) {
      const nL = list.length;
      for (let a = 1; a < nL; a++) { const v = list[a]; let b = a - 1; while (b >= 0 && AY[list[b]] > AY[v]) { list[b + 1] = list[b]; b--; } list[b + 1] = v; }
      const ys = LYS;
      for (let k = 0; k < nL; k++) ys[k] = Math.max(AY[list[k]] - lblSize[list[k]][1] / 2, k ? ys[k - 1] + lblSize[list[k - 1]][1] + 10 : top);
      const over = nL ? ys[nL - 1] + lblSize[list[nL - 1]][1] - bottom : 0;
      if (over > 0) for (let k = nL - 1; k >= 0; k--) ys[k] = Math.max(top, k === nL - 1 ? ys[k] - over : Math.min(ys[k], ys[k + 1] - lblSize[list[k]][1] - 10));
      for (let k = 0; k < nL; k++) {
        const i = list[k], w = lblSize[i][0], h = lblSize[i][1], y = ys[k], ly = y + Math.min(h / 2, 19);
        const x = left ? margin : st.w - margin - w;
        const edge = left ? x + w + 6 : x - 6;
        const ex = left ? Math.min(AX[i] - 18, edge + 26 + k * 14) : Math.max(AX[i] + 18, edge - 26 - k * 14);
        dom.lbls[i].classList.toggle("rk-l", left);
        dom.lbls[i].style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
        dom.paths[i].setAttribute("d", `M${AX[i].toFixed(1)} ${AY[i].toFixed(1)}L${ex.toFixed(1)} ${ly.toFixed(1)}L${edge.toFixed(1)} ${ly.toFixed(1)}`);
        dom.dots[i].setAttribute("cx", AX[i].toFixed(1)); dom.dots[i].setAttribute("cy", AY[i].toFixed(1));
      }
    }

    // ------------------------------------------------- input, picking ---
    const ndc = new THREE.Vector2(), ray = new THREE.Raycaster();
    const setRay = (cx, cy) => {
      const r = dom.stage.getBoundingClientRect();
      ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
    };
    toInk = (cx, cy, out) => {
      setRay(cx, cy);
      const hit = ray.intersectObject(screen, false)[0];
      if (!hit || !hit.uv) return false;
      out.x = hit.uv.x * INK_W; out.y = (1 - hit.uv.y) * INK_H;
      return true;
    };
    pickLayer = (e, isDown) => {
      setRay(e.clientX, e.clientY);
      const hits = ray.intersectObjects(layers, false);
      const i = hits.length ? layers.indexOf(hits[0].object) : -1;
      const nv = isDown ? (st.hotPointer === i ? -1 : i) : i;
      if (nv !== st.hotPointer) { st.hotPointer = nv; wake(); }
    };
    labelsOn = () => st.e > 0.7;

    // ---------------------------------------------------------- resizing ---
    resizeGL = () => {
      const d = dprNow();
      renderer.setPixelRatio(d);
      renderer.setSize(st.w, st.h, false);
      if (composer) { composer.setPixelRatio(d); composer.setSize(st.w, st.h); grainPass.uniforms.uAspect.value = st.w / st.h; }
      computePoses();
      measureLabels();
      const px = (st.h * d * 0.5) / Math.tan((camera.fov * DEG) / 2);
      motesU.uPx.value = px; dustU.uPx.value = px;
      st.forceRender = true;
    };
    applyDpr = () => resizeGL();
    applyQuality = () => { if (bloom) bloom.enabled = !gov.bloomOff; st.forceRender = true; };

    // ------------------------------------------------------------- theme ---
    function applyTheme() {
      const dark = theme === "dark";
      ink.setTheme(dark);
      SU.uDark.value = dark ? 1 : 0;
      paintLayers();
      wallColors();
      aluMat.color.set(STUDIO[theme].alu);
      const k2 = keyboardCanvases(dark);
      deckMat.map.image = k2.col; deckMat.map.needsUpdate = true;
      deckMat.normalMap.image = k2.nm; deckMat.normalMap.needsUpdate = true;
      padMat.map.image = feltCanvas(dark); padMat.map.needsUpdate = true;
      projWall.material.color.copy(dark ? SC.wallD : SC.wallL);
      dustU.uColor.value.set(dark ? "#eef0f2" : "#ffffff");
      laserLook(dark);
      layerLook(dark);
      actorLook(dark);
      mixT = dark ? 0 : 1;
      markInk();
    }
    projWall.material.color.copy(theme === "dark" ? SC.wallD : SC.wallL);
    themeGL = (t) => {
      if (reduce) {
        dom.gl.style.opacity = "0";
        later(() => { applyTheme(); mix = mixT; updateStudio(); st.forceRender = true; dom.gl.style.opacity = "1"; wake(); }, 110);
        return;
      }
      st.flipping = true; st.flipT0 = performance.now(); st.flipSwapped = false;
    };

    // ------------------------------------------------------- frame state ---
    st.e = 0;
    let shellF = 0, lastUpload = 0, shadowSig = NaN, lastShadow = 0, eStep = 0, lastFov = 0, debugT = 0, stillSince = 0, lastNear = 0.1, lastDim = -1;
    const off = new Float32Array(5), vel = new Float32Array(5), dimv = new Float32Array(5).fill(1), rimv = new Float32Array(5);
    const camT = new THREE.Vector3(), eye = new THREE.Vector3(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), up3 = new THREE.Vector3(0, 1, 0), p3 = new THREE.Vector3();
    const R = new THREE.Matrix4(), Rt = new THREE.Matrix4(), Rq = new THREE.Quaternion(), axis = new THREE.Vector3(), Bp = new THREE.Vector3(), Bq = new THREE.Vector3(), tv = new THREE.Vector3(), upR = new THREE.Vector3();
    const eul = new THREE.Euler(0, 0, 0, "YXZ");
    const lastEye = new THREE.Vector3(1e3, 1e3, 1e3);
    // Rig per shell: scale (k) and extra lean back (degrees). Panel and projector stand on the
    // floor below the board; the laptop's base and the tablet's back lie on the floor at FLOOR_AT.
    const RIGS = [{ k: 1, lean: 0 }, { k: 1.25, lean: 0 }, { k: 0.21, lean: 20 }, { k: 0.17, lean: 86 }];
    const FLOOR_AT = new THREE.Vector3(0.05, 0, 0.35);
    const wts = new Float32Array(4);
    const dbg = debug ? Object.assign(document.createElement("div"), { className: "dbg" }) : null;
    if (dbg) dom.stage.append(dbg);
    const U = (u) => clamp(u, 0, 1);
    const BALL = { u: 18, th: 60 * DEG, g: 9.8, ...SMART };
    BALL.T = (2 * BALL.u * Math.sin(BALL.th)) / BALL.g;
    const SUN_D = new THREE.Color("#ffd43b"), SUN_L = new THREE.Color("#f08c00"), MINT_C = new THREE.Color(MINT);
    const KEY_WARM = new THREE.Color(K5800), KEY_NEUTRAL = new THREE.Color("#eef1f5");

    /** Rig space → world: R = T(B′) · S(k) · Rot(board x, −lean) · T(−B). Returns k. */
    function updateRig(yw, pt) {
      eul.set(-pt + st.flipAngle, yw, 0);
      let lk = 0, lean = 0;
      for (let i = 0; i < 4; i++) { lk += wts[i] * Math.log(RIGS[i].k); lean += wts[i] * RIGS[i].lean; }
      const k = Math.exp(lk);
      const hingeA = (cur.pitch + lean) * DEG;
      hinge.rotation.x = hingeA;
      Bp.set(0, 0, 0); Bq.set(0, 0, 0);
      if (wts[2] > 0) {
        const y = BASE[1] - 0.017, z = BASE[2], c = Math.cos(hingeA), s = Math.sin(hingeA);
        tv.set(0, hinge.position.y + y * c - z * s, hinge.position.z + y * s + z * c).applyEuler(eul);
        tv.y += CENTER_Y;
        Bp.addScaledVector(tv, wts[2]); Bq.addScaledVector(FLOOR_AT, wts[2]);
      }
      if (wts[3] > 0) {
        tv.set(0, 0, SCREEN_Z - 0.0366 - PAD_T).applyEuler(eul);
        tv.y += CENTER_Y;
        Bp.addScaledVector(tv, wts[3]); Bq.addScaledVector(FLOOR_AT, wts[3]);
      }
      axis.set(Math.cos(yw), 0, -Math.sin(yw));
      R.makeTranslation(-Bp.x, -Bp.y, -Bp.z);
      Rt.makeRotationAxis(axis, -lean * DEG); R.premultiply(Rt);
      Rt.makeScale(k, k, k); R.premultiply(Rt);
      Rt.makeTranslation(Bq.x, Bq.y, Bq.z); R.premultiply(Rt);
      Rq.setFromAxisAngle(axis, -lean * DEG);
      rig.matrix.copy(R);
      rig.matrixWorldNeedsUpdate = true;
      return k;
    }

    frameGL = (now, dt) => {
      const p = st.p;
      updateFlat(now);
      if (!last && p > SEND && st.flatOn && now - st.flatSince > 160) return false; // the door is closed: stop drawing
      const beat = beatOf(p);

      // Camera and board pose: a pure function of p, chased with damping.
      if (reduce) {
        if (st.cutBeat === -1) { st.cutBeat = beat; snapPose = true; }
        else if (beat !== st.cutBeat) {
          if (!st.cutUntil) { st.cutUntil = now + 100; dom.gl.style.opacity = "0"; }
          else if (now >= st.cutUntil) { st.cutBeat = beat; st.cutUntil = 0; snapPose = true; dom.gl.style.opacity = st.firstFrame ? "1" : "0"; }
        }
        const k = st.cutBeat === 5 ? SHELL_POSE[shellF] ?? "any" : REST_OF_BEAT[st.cutBeat];
        setPose(tgt, P[k], P[k], 0);
      } else poseAt(p, tgt);
      let moving;
      const atDoor = (!first && p <= S0) || (!last && p >= SEND);
      if (atDoor && !snapPose) for (const f of FIELDS) if (cur[f] !== tgt[f]) { snapPose = true; break; }
      let resid = 0;
      if (settle && !reduce) snapPose = true;
      if (snapPose) { for (const f of FIELDS) cur[f] = tgt[f]; snapPose = false; moving = true; }
      else { resid = chase(dt); moving = resid > 1e-4; }
      // "Still" means the eye has stopped moving (a residual fov or log-distance chase no longer holds the demo back).
      const eyeMove = Math.hypot(camera.position.x - lastEye.x, camera.position.y - lastEye.y, camera.position.z - lastEye.z);
      lastEye.copy(camera.position);
      if (eyeMove > 0.002 || resid > 2) stillSince = 0; else if (!stillSince) stillSince = now;

      // Theme flip about the board's horizontal axis.
      if (st.flipping) {
        const f = U((now - st.flipT0) / 700), ang = Math.PI * expoInOut(f);
        if (!st.flipSwapped && ang >= Math.PI / 2) { applyTheme(); st.flipSwapped = true; }
        st.flipAngle = st.flipSwapped ? ang - Math.PI : ang;
        if (f >= 1) { st.flipping = false; st.flipAngle = 0; }
        moving = true;
      }
      let mixMoving = false;
      if (Math.abs(mixT - mix) > 1e-4) { mix = reduce ? mixT : damp(mix, mixT, 0.22, dt); if (Math.abs(mixT - mix) < 1e-3) mix = mixT; updateStudio(); mixMoving = true; }

      // Shells: flat panel → projector → laptop → tablet. The ink never moves on screen.
      const shellTarget = reduce ? (st.cutBeat < 5 ? 0 : st.cutBeat === 5 ? st.shellBtn : 3) : swapAt(p);
      if (!st.firstFrame) { shellF = shellTarget; st.shellIdx = clamp(Math.round(shellTarget), 0, 3); }
      const prevShell = shellF;
      if (reduce) {
        if (shellF !== shellTarget) {
          if (!st.shellCut) { st.shellCut = now + 100; dom.gl.style.opacity = "0"; }
          else if (now >= st.shellCut) { shellF = shellTarget; st.shellCut = 0; snapPose = true; dom.gl.style.opacity = "1"; }
        }
      } else shellF = settle ? shellTarget : damp(shellF, shellTarget, 0.08, dt);
      if (Math.abs(shellF - shellTarget) < 1e-4) shellF = shellTarget;
      const shellMoving = Math.abs(shellF - prevShell) > 1e-5;
      const si = clamp(Math.round(shellF), 0, 3);
      if (si !== st.shellIdx) { st.shellIdx = si; st.rippleT0 = now; voice.thock(); }
      // Weights snap to exactly 0 or 1 near the ends, so no dissolve edge lingers on a settled shell.
      const a0 = snap01(U(1 - Math.abs(shellF))), a1 = snap01(U(1 - Math.abs(shellF - 1))), a2 = snap01(U(1 - Math.abs(shellF - 2))), a3 = snap01(U(1 - Math.abs(shellF - 3)));
      wts[0] = a0; wts[1] = a1; wts[2] = a2; wts[3] = a3;

      const yw = cur.yaw * DEG, pt = cur.pitch * DEG;
      pivot.rotation.set(-pt + st.flipAngle, yw, 0);
      const kRig = updateRig(yw, pt);
      const sy = Math.sin(yw), cy = Math.cos(yw), sp = Math.sin(pt), cp = Math.cos(pt);
      // target = centre + right·tx + up·ty + normal·tn (board frame), in rig space
      camT.set(
        cy * cur.tx + -sp * sy * cur.ty + sy * cp * cur.tn,
        CENTER_Y + cp * cur.ty + sp * cur.tn,
        -sy * cur.tx + -sp * cy * cur.ty + cy * cp * cur.tn,
      );
      const d = Math.exp(cur.ld), az = cur.az * DEG, el = cur.el * DEG;
      eye.set(camT.x + d * Math.sin(az) * Math.cos(el), camT.y + d * Math.sin(el), camT.z + d * Math.cos(az) * Math.cos(el));
      eye.applyMatrix4(R); camT.applyMatrix4(R);
      upR.copy(up3).applyQuaternion(Rq);
      camera.position.copy(eye);
      camera.up.copy(upR);
      camera.lookAt(camT);
      const near = Math.max(0.008, 0.1 * kRig);
      if (Math.abs(cur.fov - lastFov) > 1e-4 || Math.abs(near - lastNear) > lastNear * 0.02) {
        lastFov = cur.fov; lastNear = near; camera.fov = cur.fov; camera.near = near; camera.updateProjectionMatrix();
        const px = (st.h * renderer.getPixelRatio() * 0.5) / Math.tan((camera.fov * DEG) / 2);
        motesU.uPx.value = px; dustU.uPx.value = px;
      }

      // Exploded view: a staircase up and left, each plate's edge in view.
      const eT = reduce ? (st.cutBeat === 2 ? 1 : 0) : explodeAt(p);
      st.e = reduce || settle || !st.firstFrame || p >= 0.39 || p < 0.15 ? eT : damp(st.e, eT, 0.12, dt);
      if (Math.abs(st.e - eT) < 1e-4) st.e = eT;
      const e = st.e;
      const step = Math.floor(e * 5.0001);
      if (step > eStep && !reduce && st.firstFrame) voice.tink();
      eStep = step;
      layersG.visible = e > 0.004;
      const labelsVisible = e > 0.7 && !handOn();
      const tour = autoHot(now, labelsVisible);
      st.hot = st.hotLabel >= 0 ? st.hotLabel : st.hotPointer >= 0 ? st.hotPointer : tour;
      if (e < 0.7) st.hot = -1;
      let springs = false;
      const lv = sstep(0, 0.22, e);
      for (let i = 0; i < 5; i++) {
        const target = st.hot === i ? 0.05 : 0;
        if (reduce) { off[i] = target; vel[i] = 0; }
        else {
          const acc = 260 * (target - off[i]) - 2 * 0.55 * Math.sqrt(260) * vel[i];
          vel[i] += acc * dt; off[i] += vel[i] * dt;
          if (Math.abs(vel[i]) > 1e-4 || Math.abs(target - off[i]) > 1e-4) springs = true;
        }
        const dimT = st.hot >= 0 && st.hot !== i ? (mix > 0.5 ? 0.7 : 0.42) : 1, rimT = st.hot === i ? 1 : 0;
        dimv[i] = damp(dimv[i], dimT, 0.08, dt);
        rimv[i] = damp(rimv[i], rimT, 0.08, dt);
        if (Math.abs(dimv[i] - dimT) > 1e-3 || Math.abs(rimv[i] - rimT) > 1e-3) springs = true;
        const n = 4 - i;
        layers[i].position.set(-n * 0.035 * e, n * 0.02 * e, SCREEN_Z + 0.004 + (0.05 + n * 0.17) * e + off[i]);
        layers[i].material.opacity = lv * dimv[i];
        layerU[i].uRim.value = rimv[i] * lv;
        const ex = layerExtras[i];
        for (let j = 0; j < ex.length; j += 2) ex[j].opacity = lv * dimv[i] * ex[j + 1];
      }
      if (prev.dim !== st.hot >= 0) { prev.dim = st.hot >= 0; dom.labels.classList.toggle("dim", prev.dim); }
      if (prev.hot !== st.hot) {
        prev.hot = st.hot;
        dom.lbls.forEach((b, i) => b.classList.toggle("hot", i === st.hot));
        dom.paths.forEach((pa, i) => pa.classList.toggle("hot", i === st.hot));
        if (st.hot >= 0) showCard(st.hot);
        measureLabels(); // the focused label grows to show its sentence
      }
      SU.uExplode.value = e;
      setOn("labels", dom.labels, labelsVisible);
      if (layersG.visible) {
        // Ball on its loop: x = u cosθ t, y = u sinθ t − ½gt² (13 px per metre on the layer).
        const L = BALL.T + 0.7, t = reduce ? BALL.T * 0.62 : ((now / 1000) % L);
        for (let k = 0; k < BALLS; k++) {
          const tk = Math.min(t, BALL.T) - k * 0.11;
          if (tk < 0 || (k > 0 && t > BALL.T + 0.35)) { m4.makeScale(0, 0, 0); balls.setMatrixAt(k, m4); continue; }
          const x = BALL.gx + BALL.u * Math.cos(BALL.th) * tk * BALL.m, y = BALL.gy - (BALL.u * Math.sin(BALL.th) * tk - 0.5 * BALL.g * tk * tk) * BALL.m - 14;
          inkLocalTo(x, y);
          const r = k === 0 ? 0.014 : 0.0075 * (1 - k / BALLS);
          m4.makeScale(r, r, r).setPosition(IL[0], IL[1], 0.016);
          balls.setMatrixAt(k, m4);
        }
        balls.instanceMatrix.needsUpdate = true;
        filmTex.offset.x = reduce ? 0 : -((now * 0.00004) % 1);
      }

      // Hardware around the still ink.
      panelU.uDis.value = 1 - a0;
      for (const m of panelParts) m.visible = a0 > 0.002;
      projWall.visible = a1 > 0.002;
      projWall.position.y = WALL_Y - 3.2 * (1 - easeOut(a1));
      projBody.visible = a1 > 0.002;
      projBody.position.y = PB[1] + 1.1 * (1 - easeOut(a1));
      projU.uDis.value = 1 - sstep(0, 0.7, a1);
      const coneI = sstep(0.55, 1, a1);
      coneU.uI.value = coneI * (mix > 0.5 ? 0.045 : 0.07);
      cone.visible = coneI > 0.001;
      if (motes) { motes.visible = coneI > 0.001 && !reduce && !gov.particlesOff; motesU.uI.value = coneI * (mix > 0.5 ? 0.3 : 0.7); motesU.uTime.value = now / 1000; }
      // Small devices sit close to the floor: the key's cast shadow softens so the lid's shadow is a hint, not a slash.
      if (key.castShadow) key.shadow.intensity = (1 - 0.85 * (a2 + a3)) * (1 - a1);
      // The projector beat is lit by the projector: the studio key goes neutral and low (no brown floor).
      key.color.copy(KEY_WARM).lerp(KEY_NEUTRAL, a1);
      const dim = Math.round((1 - lerp(0.62, 0.8, mix) * a1) * 1000) / 1000, hd = Math.round((1 - 0.7 * (a2 + a3)) * 1000) / 1000;
      if (dim + hd * 7 !== lastDim) { lastDim = dim + hd * 7; studioDim = dim; haloDim = hd; updateStudio(); projWall.material.envMapIntensity = 0.25 * dim; }
      lapU.uDis.value = 1 - a2;
      for (const m of lapParts) m.visible = a2 > 0.002;
      base.position.set(BASE[0], BASE[1] - 0.22 * (1 - easeOut(a2)), BASE[2] + 0.55 * (1 - easeOut(a2)));
      tabU.uDis.value = 1 - a3;
      tablet.visible = stylus.visible = pad.visible = padAO.visible = styAO.visible = a3 > 0.002;
      spill.visible = a1 > 0.002;
      spill.material.opacity = sstep(0.5, 1, a1) * (mix > 0.5 ? 0.16 : 0.34);
      stylus.position.x = STY[0] + 0.5 * (1 - easeOut(a3)); styAO.position.x = stylus.position.x + 0.012;
      const rip = (now - st.rippleT0) / 500;

      // The 100,000-stroke wall and the studio around it.
      const wallOn = p > 0.515 && p < 0.72;
      if (p > 0.3) ensureWall(wallOn ? now : 0);
      wall.visible = wallOn && wallReady;
      if (wall.visible) {
        const uT = reduce ? 10 : U((p - 0.52) / 0.105) * 10;
        wallU.uT.value = uT;
        wallInfo.shown = strokesShown(uT);
        // Step down while the wall is in view: strokes are stored nearest page first, so the far
        // pages go first and the rest frame hardly changes. The readout reports what is drawn.
        if (++wallInfo.frames >= 60) {
          wallInfo.frames = 0;
          const m = medianFrame();
          const next = wallInfo.drawn > 30000 ? 30000 : wallInfo.drawn > 8000 ? 8000 : 0;
          if (m > 20 && next) { wallInfo.drawn = next; wall.count = PAGES + next; resetFrames(); updateReadout(); }
          else if (m > 0 && !wallInfo.settled) { wallInfo.settled = true; updateReadout(); }
        }
      }
      const tf = sstep(0.535, 0.575, p) * (1 - sstep(0.69, 0.72, p));
      todayFrame.visible = tf > 0.004;
      todayFrame.material.opacity = tf;
      const cycOp = 1 - sstep(0.52, 0.552, p) * (1 - sstep(0.7, 0.735, p));
      cyc.material.opacity = cycOp;
      cyc.visible = cycOp > 0.004;
      const wm = sstep(0.53, 0.58, p) * (1 - sstep(0.7, 0.74, p));
      scene.fog.near = lerp(7, 14, wm); scene.fog.far = lerp(30, 62, wm);

      // Screen: page reveal after the door, projected light under the projector, wiped for the dive.
      const cov = Math.max(first ? 0 : 1 - sstep(S0, S0 + 0.02, p), last ? 0 : sstep(0.905, DIVE_END, p));
      SU.uReveal.value = reduce ? (st.cutBeat >= 1 && (last || st.cutBeat < 6) ? 1 : 0) : first ? 1 : sstep(S0 + 0.004, S0 + 0.05, p);
      SU.uClear.value = last ? 0 : reduce ? (st.cutBeat >= 6 ? 1 : 0) : sstep(0.9, DIVE_END - 0.02, p);
      SU.uCover.value = cov;
      // The toolbar: with the page, off while the layers part and while the page is one tile of the wall.
      tbar.set({ dark: ink.dark, ...tbOpts(shownTool()), alpha: SU.uReveal.value * (1 - SU.uClear.value) * (1 - cov) * (1 - sstep(0.02, 0.2, e)) * (1 - sstep(0.515, 0.54, p) * (1 - sstep(0.69, 0.72, p))) });
      // Diving into the tablet: its chamfer glint must not bloom into the next chapter's blank board.
      tablet.material.envMapIntensity = last ? 1 : 1 - 0.9 * sstep(0.9, DIVE_END - 0.01, p);
      SU.uProj.value = a1;
      SU.uExposure.value = renderer.toneMappingExposure;
      SU.uEmit.value = lerp(1, 1.12 - 0.12 * cov, mix); // exactly 1 at the door, so BB matches
      if (!low) {
        // Panel: glossy glass. Projector: a matte wall. Laptop and tablet: anti-glare displays.
        screenMat.clearcoat = clamp(1 - 0.98 * a1 - (a2 + a3), 0, 1); // a sharp clear coat drew the key as a hot disc on small screens
        screenMat.roughness = 0.06 + 0.79 * a1 + 0.3 * (a2 + a3);
        screenMat.specularIntensity = 1 - 0.85 * (a2 + a3); // no key-light disc on a small matte display
      }
      // Reflections slide across the glass as it turns out of the cover pose, then settle low so the page reads.
      const reflect = lerp(0.35, 1, sstep(S0, 0.07, p) * (1 - sstep(0.15, 0.24, p)));
      screenMat.envMapIntensity = reflect * lerp(1, 0.12, a1) * (1 - 0.6 * (a2 + a3)) * (1 - cov) * lerp(1, 0.45, mix);
      if (composer) {
        bloom.strength = 0.7 * (1 - cov);
        bloom.threshold = mix > 0.5 ? 1.5 : 1.2;
        const gu = grainPass.uniforms;
        gu.uGrain.value = 0.02 * (1 - cov); gu.uVig.value = 0.3 * (1 - cov); gu.uTime.value = (now % 10000) / 1000;
        gu.uRip.value = rip >= 0 && rip < 1 && !reduce ? rip : -1;
      }

      // Contact shadow: a soft pool under the floating panel; tight and dark under a laptop or tablet.
      const small = a2 + a3;
      const csOp = ((mix > 0.5 ? 0.22 : 0.42) * a0 + (mix > 0.5 ? 0.4 : 0.62) * small) * cycOp;
      contact.material.opacity = csOp;
      contact.visible = csOp > 0.004;
      q4.setFromAxisAngle(up3, yw);
      s3.set(2.1 * a0 + 2.4 * a1 + 0.56 * a2 + 0.62 * a3, 1, 0.8 * a0 + 0.5 * a1 + 0.4 * a2 + 0.44 * a3);
      p3.set(FLOOR_AT.x * small, 0.003, FLOOR_AT.z * small + 0.06 * a2);
      m4.compose(p3, q4, s3);
      contact.setMatrixAt(0, m4);
      contact.instanceMatrix.needsUpdate = true;

      // The hand demo and its actor (pen, highlighter, laser pointer, palm).
      const atHandRest = p >= 0.41 && p <= 0.515 && stillSince > 0 && now - stillSince > 250;
      const demoLive = demoTick(now, dt * 1000, atHandRest);
      const A = demo.actor, run = demo.phase === "run";
      // Between demos (and before the first) the pen hovers over the board, ready; the visitor's own
      // touch sends it away. Outside the hand beat it rests in its magnetic dock on the bezel.
      const hover = !run && !demo.taken && !reduce;
      penVis = handOn() ? damp(penVis, run ? A.vis : hover ? 1 : 0, 0.09, dt) : 0;
      palmVis = handOn() ? damp(palmVis, run ? A.palm : 0, 0.07, dt) : 0;
      if (penVis < 0.01) penVis = 0;
      if (palmVis < 0.01) palmVis = 0;
      penLift = damp(penLift, !run ? 0.035 : A.tool === "laser" ? 0.07 : A.down ? 0 : 0.02, 0.06, dt);
      // dockK: where the pen is (1 = in its dock). It leaves the panel with the panel: during the
      // shell swap it stays in the dock and goes when the bezel is half dissolved, instead of
      // sliding back toward its hover point over the page as the panel's weight fades.
      const dockK = (p < 0.45 ? 1 - sstep(0.355, 0.405, p) : sstep(0.525, 0.56, p)) * (st.flipping ? 0 : 1);
      const dockOn = dockK > 0.01 && !(p >= 0.405 && p <= 0.525) && (p < 0.45 || a0 > 0.5);
      penG.visible = penShadow.visible = penVis > 0.01 || dockOn;
      palm.visible = palmVis > 0.01;
      if (penG.visible) {
        const hx = run ? A.x : DEMO.segs[0].pts[0][0], hy = run ? A.y : DEMO.segs[0].pts[0][1];
        inkLocalTo(hx, hy);
        const k = dockOn ? dockK : 0, v = dockOn ? 1 : penVis;
        penG.position.set(IL[0] + penDir.x * penLift, IL[1] + penDir.y * penLift, SCREEN_Z + 0.0015 + penDir.z * penLift).lerp(DOCK, k);
        penG.quaternion.copy(PEN_Q).slerp(DOCK_Q, k);
        penG.scale.setScalar(1.35 * (k + (1 - k) * (0.6 + 0.4 * v)));
        const hl = run && A.tool === "hl";
        penBand.material.color.copy(hl ? (ink.dark ? SUN_D : SUN_L) : MINT_C);
        penBand.material.emissive.copy(penBand.material.color);
        penTip.visible = !dockOn && run && (A.tool === "laser" || A.down);
        if (dockOn) {
          penShadow.position.set(DOCK.x, DOCK.y - 0.004, BEZEL[2] / 2 + 0.0004);
          penShadow.rotation.z = 0; penShadow.scale.set(0.2, 0.012, 1);
          penShadow.material.opacity = (ink.dark ? 0.55 : 0.3) * dockK;
        } else {
          penShadow.rotation.z = -0.62;
          penShadow.position.set(IL[0] + 0.004 + penLift * 0.5, IL[1] - 0.004 - penLift * 0.4, SCREEN_Z + 0.0008);
          penShadow.scale.set(0.11, 0.02 + penLift * 0.25, 1);
          penShadow.material.opacity = (ink.dark ? 0.5 : 0.28) * penVis * (1 - clamp(penLift * 8, 0, 0.7));
        }
      }
      if (palm.visible) {
        inkLocalTo(A.x, A.y);
        const rm = (A.r / INK_W) * SW;
        palm.position.set(IL[0], IL[1], SCREEN_Z + 0.002);
        palm.scale.set(rm * 1.25 * (0.8 + 0.2 * palmVis), rm * 0.86 * (0.8 + 0.2 * palmVis), 1);
        palmFill.material.opacity = 0.16 * palmVis; palmRing.material.opacity = 0.95 * palmVis;
      }

      // Laser (HDR dot + additive ribbon), chalk dust, wet ink.
      const laserLive = laser.alive(now);
      laserRibbon.visible = laserDot.visible = laserLive;
      if (laserLive) {
        const n = laser.n;
        let hx = 0, hy = 0, ha = 0;
        for (let i = 0; i < 24; i++) {
          const j = Math.min(i, n - 1), q = laser.at(j, now);
          inkLocalTo(q[0], q[1]);
          const lx = IL[0], ly = IL[1];
          const a = i < n ? q[2] * (1 - i / Math.max(1, n)) : 0;
          if (i === 0) { hx = lx; hy = ly; ha = q[2]; }
          const qn = laser.at(Math.min(j + 1, n - 1), now);
          inkLocalTo(qn[0], qn[1]);
          const nx = IL[0], ny = IL[1];
          let dx = lx - nx, dy = ly - ny;
          const l = Math.hypot(dx, dy);
          if (l < 1e-6) { dx = 1; dy = 0; } else { dx /= l; dy /= l; }
          const w = 0.0016 + 0.0042 * (1 - i / 24);
          lzPos[i * 6] = lx - dy * w; lzPos[i * 6 + 1] = ly + dx * w; lzPos[i * 6 + 2] = LZ;
          lzPos[i * 6 + 3] = lx + dy * w; lzPos[i * 6 + 4] = ly - dx * w; lzPos[i * 6 + 5] = LZ;
          lzA[i * 2] = lzA[i * 2 + 1] = a;
        }
        laserRibbon.geometry.attributes.position.needsUpdate = true;
        laserRibbon.geometry.attributes.aA.needsUpdate = true;
        laserDot.position.set(hx, hy, LZ + 0.0005);
        laserDot.scale.setScalar(0.4 + 0.6 * ha);
      }
      const dustLive = now < dustUntil;
      chalkDust.visible = dustLive;
      if (dustLive) dustU.uTime.value = now / 1000;
      if (!handOn() && ink.wetLive) ink.clearWet(); // nobody writes outside the hand beat
      const wetChanged = ink.updateWet(now) || ink.flags.wet;

      // Texture uploads (≤ 60 per second, only when changed).
      let uploads = false;
      if (now - lastUpload >= 16) {
        const f = ink.flags;
        if (f.bg) { T.bg.needsUpdate = true; f.bg = false; uploads = true; }
        if (f.page) { T.page.needsUpdate = true; f.page = false; uploads = true; }
        if (f.user) { T.user.needsUpdate = true; f.user = false; uploads = true; }
        if (f.hl) { T.hl.needsUpdate = true; f.hl = false; uploads = true; }
        if (f.mask) { T.mask.needsUpdate = true; f.mask = false; uploads = true; }
        if (f.wet) { T.wet.needsUpdate = true; f.wet = false; uploads = true; }
        f.pageM = false;
        if (uploads) lastUpload = now;
      }

      // DOM projections below need this frame's matrices (render would update them only afterwards).
      const needLabels = labelsVisible && (moving || springs || labelsDirty || !prev.labelsLaid);
      const needInkPx = handOn() && (moving || !st.inkPerCssSet);
      if (needLabels || needInkPx) { scene.updateMatrixWorld(); camera.updateMatrixWorld(); }

      // How many ink pixels per CSS pixel (palm radius from contact size); the tool bar sits under the board.
      if (needInkPx) {
        st.inkPerCssSet = true;
        v3.set(-SW / 2, -SH / 2, SCREEN_Z).applyMatrix4(screen.parent.matrixWorld).project(camera);
        const x0 = v3.x;
        v3.set(SW / 2, -SH / 2, SCREEN_Z).applyMatrix4(screen.parent.matrixWorld).project(camera);
        const px = Math.abs(v3.x - x0) * 0.5 * st.w;
        if (px > 20) st.inkPerCss = INK_W / px;
        if (!st.portrait) dom.tools.style.setProperty("--tools-x", (((v3.x + x0) * 0.25 + 0.5) * st.w).toFixed(0) + "px");
        else dom.tools.style.removeProperty("--tools-x");
      }

      // Shadows: re-render the shadow map only when a caster moved (≤ 30 Hz).
      const sig = cur.yaw * 7.1 + cur.pitch * 3.3 + st.flipAngle * 11 + shellF * 13 + a1 * 17 + cycOp + penVis * 3 + (penG.visible ? A.x * 0.001 + A.y * 0.0013 : 0);
      if (renderer.shadowMap.enabled && Math.abs(sig - shadowSig) > 1e-5 && now - lastShadow > 33) {
        shadowSig = sig; lastShadow = now; renderer.shadowMap.needsUpdate = true;
      }

      // Render on demand.
      const anim = moving || st.forceRender || st.inkDirty || uploads || wetChanged || mixMoving || springs || shellMoving
        || (layersG.visible && !reduce) || (motes && motes.visible) || wall.visible || laserLive || dustLive || (rip >= 0 && rip < 1.05)
        || renderer.shadowMap.needsUpdate || st.shellCut > 0 || demoLive || penVis > 0 || palmVis > 0 || prev.actor !== penVis + palmVis;
      prev.actor = penVis + palmVis;
      if (needLabels) { layoutLabels(); labelsDirty = false; prev.labelsLaid = true; }
      if (!labelsVisible) prev.labelsLaid = false;
      if (!anim) return false;
      renderer.info.reset();
      if (composer) composer.render(dt); else renderer.render(scene, camera);
      st.forceRender = false; st.inkDirty = false;
      if (!st.firstFrame) {
        st.firstFrame = true;
        dom.gl.style.opacity = "1";
        updateFlat(now);
        opts.onReady?.();
        window.dispatchEvent(new CustomEvent("rupok:ready", { detail: { module: MOD } }));
      }
      if (dbg && now - debugT > 500) {
        debugT = now;
        const m = medianFrame();
        dbg.textContent = `${MOD} · ${tier}\nfps ${m ? (1000 / m).toFixed(0) : "–"} · ${m.toFixed(1)} ms\ndpr ${renderer.getPixelRatio().toFixed(2)} (step ${gov.step})${gov.bloomOff ? " · bloom off" : ""}\ncalls ${renderer.info.render.calls} · tris ${renderer.info.render.triangles}\np ${p.toFixed(3)} · e ${e.toFixed(2)} · shell ${shellF.toFixed(2)} · k ${kRig.toFixed(2)}\npen ${penG.visible ? (dockOn ? "dock" : "hover " + penVis.toFixed(2)) : "off"} · demo ${demo.phase}${demo.taken ? " (taken)" : ""} · wall ${wallInfo.drawn}`;
      }
      return true;
    };

    const onLost = (ev) => {
      ev.preventDefault();
      if (!st.alive || tornDown) return;
      teardown();
      st.firstFrame = false;
      init2D();
    };
    dom.gl.addEventListener("webglcontextlost", onLost, false);

    // three uses scene.environmentIntensity (not envMapIntensity) for materials that take
    // scene.environment, so bind the studio env per material: then each one's intensity counts.
    scene.traverse((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) if ((m.isMeshStandardMaterial) && !m.envMap) m.envMap = stripRT.texture;
    });
    bezel.material.envMapIntensity = 0.75;

    // ------------------------------------------------------- warm start ---
    renderer.initTexture(T.bg); renderer.initTexture(T.page); renderer.initTexture(T.user); renderer.initTexture(T.hl);
    const hidden = [];
    scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    let compiling = null;
    try {
      if (composer) renderer.setRenderTarget(composer.readBuffer);
      compiling = renderer.compileAsync(scene, camera); // compiles synchronously, then waits for the driver
    } catch {}
    renderer.setRenderTarget(null);
    // destroy() during a long compile releases the context at once instead of after the driver
    // finishes (teardown disposes the materials, which also ends three's readiness polling).
    const aborted = new Promise((r) => { abortInit = r; });
    try { await Promise.race([compiling, aborted]); } catch {}
    abortInit = null;
    for (const o of hidden) o.visible = false;
    if (!st.alive) { teardown(); return true; }
    // The theme may have changed while the shaders compiled.
    if (ink.dark !== (theme === "dark") || mixT !== (theme === "light" ? 1 : 0)) { applyTheme(); mix = mixT; updateStudio(); }


    function teardown() {
      if (tornDown) return;
      tornDown = true;
      dom.gl.removeEventListener("webglcontextlost", onLost, false);
      if (wallIdle) cancelIdle(wallIdle);
      frameGL = null; resizeGL = null; themeGL = null; pickLayer = null; labelsOn = () => false;
      applyDpr = null; applyQuality = null; toInk = () => false; emitDust = () => {};
      scene.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) m.dispose();
      });
      for (const x of trash) x.dispose?.();
      if (composer) { for (const ps of composer.passes) ps.dispose?.(); composer.dispose(); }
      pmrem.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
      if (!glc.isContextLost()) renderer.forceContextLoss();
      if (dbg) dbg.remove();
      dom.gl.style.opacity = "0";
    }
    disposeGL = teardown;
    glOrphan = null;

    st.mode = "gl";
    resizeGL();
    st.forceRender = true;
    wake();
    return true;
  }

  function buildStripEnv() {
    // Three long HDR softbox strips and an overhead box in a dark room: crisp product reflection lines.
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.BoxGeometry(16, 10, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.013, 0.015), side: THREE.BackSide })));
    const hot = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.9, 5.7), side: THREE.DoubleSide });
    const strip = new THREE.PlaneGeometry(4.2, 0.16);
    const place = (x, y, z, rz) => { const m = new THREE.Mesh(strip, hot); m.position.set(x, y, z); m.lookAt(0, 0, 0); m.rotateZ(rz); s.add(m); };
    place(-4.2, 0.9, 3.1, Math.PI / 2 - 0.12); // its line lands on the left bezel at the intro rest, not over the working
    place(3.6, 0.5, 2.3, Math.PI / 2 + 0.1);
    place(-1.6, 1.4, 3.4, 0.55); // reads as a diagonal across the upper-left of the glass at the rest pose
    place(0.6, 2.7, 3.6, 0.06);
    const over = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.9, 0.88), side: THREE.DoubleSide }));
    over.position.set(0, 4.6, 0.6); over.lookAt(0, 0, 0);
    s.add(over);
    const bounce = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.05, 0.048), side: THREE.DoubleSide }));
    bounce.position.set(0, -2.5, 0); bounce.rotation.x = -Math.PI / 2;
    s.add(bounce);
    return s;
  }

  // ======================================================= 2D fallback ===
  // No WebGL (or software GL, or a lost context): the same scroll map and copy.
  // A CSS-drawn device with a CSS 3D tilt, CSS 3D exploded cards, the tools on
  // a 2D canvas, an honest 8,000-stroke wall, and CSS device frames for the shells.
  function init2D() {
    if (!st.alive || !ink) return;
    st.mode = "2d";
    container.classList.add("rk-mode-2d");
    dom.gl.style.display = "none";
    dom.labels.querySelector("svg").style.display = "none";
    const c = dom.fbCanvas, g = c.getContext("2d");
    const wallC = dom.fbWall, wg = wallC.getContext("2d");
    const cards = dom.fbCards.map((card) => card.querySelector("canvas"));
    // Cards are painted at the device's own resolution (a fixed 640 px canvas blurred the 8 px labels).
    let cardW = 0;
    const paintCards = () => {
      cardW = Math.min(1600, Math.max(480, Math.round((dom.fbTilt.offsetWidth || 960) * Math.min(devicePixelRatio || 1, 2))));
      cards.forEach((cv, i) => {
        cv.width = cardW; cv.height = Math.round((cardW * 9) / 16);
        paintLayer(LAYERS[i].key, cv, ink.pal, ink.dark, ink.page, lang);
      });
    };
    paintCards();
    // Style writes only when a value changes (frame2D runs every tick while the stage is in view).
    const styleMemo = new Map();
    const setStyle = (el, prop, v) => {
      let m = styleMemo.get(el);
      if (!m) styleMemo.set(el, (m = {}));
      if (m[prop] !== v) { m[prop] = v; el.style[prop] = v; }
    };

    // The wall: 80 pages × 100 strokes = 8,000, filling outward from today's page.
    const COLS = 16, ROWS = 5, PER = WALL2D_N / (COLS * ROWS), BC = 12, BR = 2;
    const W2 = new Float32Array(WALL2D_N * 6); // x0, y0, x1, y1 (page units), start, mint
    const PG = [];
    {
      const r = rng(77), order = [];
      for (let cc = 0; cc < COLS; cc++) for (let rr = 0; rr < ROWS; rr++) order.push([Math.abs(cc - BC) + Math.abs(rr - BR) * 1.6 + r() * 1.2, cc, rr]);
      order.sort((a, b) => a[0] - b[0]);
      let n = 0;
      order.forEach(([, cc, rr], k) => {
        const t0 = (k / order.length) * 0.92;
        PG.push([cc, rr, t0]);
        let x = 0.06, y = 0.18, i = 0;
        while (i < PER) {
          const up = r() < 0.6, len = up ? 0.03 : 0.022, a = up ? (60 + r() * 30) * DEG : (-15 + r() * 30) * DEG;
          const o = n * 6;
          W2[o] = cc + x; W2[o + 1] = rr + y; W2[o + 2] = cc + x + Math.cos(a) * len; W2[o + 3] = rr + y - Math.sin(a) * len * 1.7;
          W2[o + 4] = t0 + (i / PER) * 0.07; W2[o + 5] = r() < 0.08 ? 1 : 0;
          n++; i++;
          x += 0.02 + r() * 0.015;
          if (r() < 0.18) x += 0.035;
          if (x > 0.9) { x = 0.06 + r() * 0.02; y += 0.11; if (y > 0.9) y = 0.24; }
        }
      });
    }
    const starts = new Float32Array(WALL2D_N);
    for (let i = 0; i < WALL2D_N; i++) starts[i] = W2[i * 6 + 4];
    const sorted = starts.slice().sort();
    const shown2D = (uT) => { let lo = 0, hi = WALL2D_N; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < uT) lo = m + 1; else hi = m; } return lo; };

    function drawWall(uT) {
      const W = wallC.width, H = wallC.height, pal = ink.pal, dark = ink.dark;
      // Landscape: the whole semester across the stage. Portrait: the 16-page-wide wall at a readable
      // size, centred on today's page and running off both edges (a thin strip was most of a black frame).
      const portrait = H > W;
      const pw = portrait ? Math.min(W * 0.36, (H * 0.5) / (ROWS * 0.5625)) : W / (COLS + 1.2), ph = pw * 0.5625, gx = pw * 0.06;
      const ox = portrait ? W / 2 - (BC + 0.5) * pw : (W - COLS * pw) / 2, oy = portrait ? (H - ROWS * ph) / 2 - H * 0.1 : (H - ROWS * ph) / 2;
      wg.setTransform(1, 0, 0, 1, 0, 0);
      wg.fillStyle = dark ? STUDIO.dark.fog : STUDIO.light.fog; wg.fillRect(0, 0, W, H);
      wg.fillStyle = dark ? STUDIO.dark.wallPlate : STUDIO.light.wallPlate;
      for (let q = 0; q < PG.length; q++) { const cc = PG[q][0], rr = PG[q][1]; if (PG[q][2] - 0.02 < uT || (cc === BC && rr === BR)) wg.fillRect(ox + cc * pw + gx, oy + rr * ph + gx, pw - 2 * gx, ph - 2 * gx); }
      wg.lineCap = "round"; wg.lineWidth = Math.max(1, pw * 0.012);
      for (let pass = 0; pass < 2; pass++) {
        wg.strokeStyle = pass ? pal.mint : pal.ink;
        wg.beginPath();
        for (let i = 0; i < WALL2D_N; i++) {
          const o = i * 6;
          if (W2[o + 5] !== pass || W2[o + 4] >= uT) continue;
          wg.moveTo(ox + W2[o] * pw, oy + W2[o + 1] * ph); wg.lineTo(ox + W2[o + 2] * pw, oy + W2[o + 3] * ph);
        }
        wg.stroke();
      }
      wall2D.shown = shown2D(uT);
    }

    toInk = (cx, cy, out) => {
      const r = c.getBoundingClientRect();
      if (r.width < 2) return false;
      out.x = ((cx - r.left) / r.width) * INK_W; out.y = ((cy - r.top) / r.height) * INK_H;
      return out.x >= -20 && out.x <= INK_W + 20 && out.y >= -20 && out.y <= INK_H + 20;
    };
    emitDust = () => {};
    labelsOn = () => false;

    let tX = 0, tY = 0, rx = 0, ry = 0, dirty = true, lastShell = -1, cover = 2.4, devW2 = 0;
    if (fine && !reduce) on(dom.stage, "pointermove", (e) => {
      if (ptrs.size) return;
      tX = (e.clientY / Math.max(1, st.h) - 0.5) * -8; tY = (e.clientX / Math.max(1, st.w) - 0.5) * 8; wake();
    });

    resize2D = () => {
      const d = Math.min(devicePixelRatio || 1, 2);
      const r = dom.fbTilt.getBoundingClientRect();
      const devW = dom.fbTilt.offsetWidth || r.width || st.w * 0.78, devH = devW * 0.5625;
      devW2 = devW;
      c.width = Math.max(2, Math.round(devW * d)); c.height = Math.max(2, Math.round(devH * d));
      wallC.width = Math.round(st.w * d); wallC.height = Math.round(st.h * d);
      st.inkPerCss = INK_W / Math.max(40, devW);
      cover = Math.max(st.w / devW, st.h / devH) * 1.02;
      dirty = true;
      const want = Math.min(1600, Math.round(devW * d));
      if (Math.abs(want - cardW) > cardW * 0.15) paintCards();
      measureLabels();
      layout2DLabels();
    };
    theme2D = () => { ink.setTheme(theme === "dark"); paintCards(); dirty = true; };

    function layout2DLabels() {
      if (st.portrait) {
        // Pins in a row above the caption card.
        const y = st.h - (dom.lcard.offsetHeight || 120) - 64;
        dom.lbls.forEach((b, i) => { b.style.transform = `translate3d(${16 + i * 40}px,${y.toFixed(1)}px,0)`; });
        return;
      }
      const margin = clamp(st.w * 0.05, 16, 76);
      let y = labelsTop(labelsTotal());
      dom.lbls.forEach((b, i) => { b.classList.add("rk-l"); b.style.transform = `translate3d(${margin.toFixed(1)}px,${y.toFixed(1)}px,0)`; y += lblSize[i][1] + 8; });
    }

    let e2 = 0;
    const wallSig = { uT: -1, w: 0, dark: null };
    const cardSig = new Float64Array(5 * 4).fill(NaN), tiltSig = new Float64Array(4).fill(NaN);
    frame2D = (now, dt) => {
      const p = st.p;
      updateFlat(now);
      if (!last && p > SEND && st.flatOn && now - st.flatSince > 160) return false;
      const beat = beatOf(p);
      const handK = sstep(0.34, 0.4, p) * (1 - sstep(0.515, 0.54, p));
      const eT = reduce ? (beat === 2 ? 1 : 0) : explodeAt(p);
      e2 = reduce ? eT : damp(e2, eT, 0.12, dt);
      const kIn = reduce ? (p > S0 ? 1 : 0) : easeInOut(clamp((p - S0) / (0.14 - S0), 0, 1));
      const kOut = last ? 0 : reduce ? (beat >= 6 ? 1 : 0) : easeInOut(clamp((p - 0.9) / (DIVE_END - 0.9), 0, 1));
      const sc = lerp(lerp(first ? 1 : cover, 1, kIn), cover, kOut);
      const yaw = lerp(-14, -26, sstep(0.16, 0.26, p)) * (1 - handK) * (1 - kOut) * kIn;
      if (!reduce && fine && !handK) { rx = damp(rx, tX, 0.16, dt); ry = damp(ry, tY, 0.16, dt); } else { rx = damp(rx, 0, 0.16, dt); ry = damp(ry, 0, 0.16, dt); }
      // Any board (landscape): the device steps right and a little smaller, so the projector's wall
      // and the laptop's base never run under the caption column.
      const anyK = st.portrait ? 0 : sstep(0.7, 0.74, p) * (1 - kOut);
      const tS = Math.round(sc * (1 - 0.14 * anyK) * 1e4) / 1e4, tRX = Math.round((4 * (1 - handK) * kIn + rx) * 100) / 100, tRY = Math.round((yaw + ry) * 100) / 100;
      const shiftX = Math.round(anyK * 0.06 * st.w);
      if (tS !== tiltSig[0] || tRX !== tiltSig[1] || tRY !== tiltSig[2] || shiftX !== tiltSig[3]) {
        tiltSig[0] = tS; tiltSig[1] = tRX; tiltSig[2] = tRY; tiltSig[3] = shiftX;
        dom.fbTilt.style.transform = `translate(calc(-50% + ${shiftX}px),-50%) scale(${tS}) rotateX(${tRX}deg) rotateY(${tRY}deg)`;
      }
      const tour = autoHot(now, e2 > 0.7);
      const hot = e2 > 0.7 ? (st.hotLabel >= 0 ? st.hotLabel : tour) : -1;
      const ppm = (devW2 || 900) / SW;
      for (let i = 0; i < 5; i++) {
        // The same staircase as the 3D view, in device pixels (half depth: CSS perspective is shallow).
        // Strings are built only when a value changed (this runs every tick while the stage is in view).
        const card = dom.fbCards[i], n = 4 - i, o = i * 4;
        const tx = Math.round(-n * 0.03 * e2 * ppm * 10) / 10, ty = Math.round(-n * 0.016 * e2 * ppm * 10) / 10;
        const tz = Math.round(((0.04 + n * 0.09) * e2 + (hot === i ? 0.04 : 0)) * ppm * 10) / 10;
        const op = Math.round(sstep(0, 0.22, e2) * (hot >= 0 && hot !== i ? 0.45 : 1) * 1000) / 1000;
        if (tx !== cardSig[o] || ty !== cardSig[o + 1] || tz !== cardSig[o + 2]) {
          cardSig[o] = tx; cardSig[o + 1] = ty; cardSig[o + 2] = tz;
          card.style.transform = `translate3d(${tx}px,${ty}px,${tz}px)`;
        }
        if (op !== cardSig[o + 3]) { cardSig[o + 3] = op; card.style.opacity = String(op); }
        if (prev.hot !== hot) card.classList.toggle("hot", hot === i);
      }
      setOn("labels", dom.labels, e2 > 0.7);
      if (prev.hot !== hot) {
        prev.hot = hot;
        dom.lbls.forEach((b, i) => b.classList.toggle("hot", i === hot));
        dom.labels.classList.toggle("dim", hot >= 0);
        if (hot >= 0) showCard(hot);
        measureLabels(); layout2DLabels();
      }
      // Shells as CSS frames around the same canvas.
      const si = reduce ? (beat < 5 ? 0 : beat === 5 ? st.shellBtn : 3) : clamp(Math.round(swapAt(p)), 0, 3);
      if (si !== lastShell) { lastShell = si; st.shellIdx = si; dom.fbDev.dataset.rkShell = SHELLS[si].key; if (st.firstFrame) voice.thock(); }
      // The wall.
      const wallOn = p > 0.52 && p < 0.72;
      setOn("fbwall", wallC, wallOn);
      setStyle(dom.fbDev, "opacity", wallOn ? "0" : "1");
      setStyle(dom.fbX, "visibility", e2 > 0.004 ? "visible" : "hidden");
      let drew = false;
      if (wallOn) {
        const uT = reduce ? 1 : clamp((p - 0.535) / 0.15, 0, 1);
        if (uT !== wallSig.uT || wallC.width + wallC.height * 1e5 !== wallSig.w || ink.dark !== wallSig.dark) {
          wallSig.uT = uT; wallSig.w = wallC.width + wallC.height * 1e5; wallSig.dark = ink.dark;
          drawWall(uT); drew = true;
        }
      } else wallSig.uT = -1;
      const demoLive = demoTick(now, dt * 1000, handK > 0.995);
      if (demoLive) dirty = true;
      const wet = ink.updateWet(now);
      const laserLive = laser.alive(now);
      if (dirty || st.inkDirty || wet || laserLive || st.forceRender) {
        const reveal = reduce || first ? 1 : sstep(S0 + 0.004, S0 + 0.05, p), clear = last ? 0 : sstep(0.905, DIVE_END - 0.01, p);
        if (reveal < 1 || clear > 0) {
          g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(ink.cv.bg, 0, 0, c.width, c.height);
          if (reveal > 0 && clear < 1) {
            g.save(); g.beginPath();
            g.rect(c.width * clear, 0, c.width * (reveal - clear), c.height); g.clip();
            ink.compose(g, c.width, c.height, laser); g.restore();
          }
        } else ink.compose(g, c.width, c.height, laser);
        g.setTransform(1, 0, 0, 1, 0, 0);
        drawToolbar(g, 0, 0, c.width, c.height, ink.dark, { ...tbOpts(shownTool()), alpha: reveal * (1 - clear) });
        // The demo's hand: the pen (or pointer) at its tip, or the palm's contact.
        const A = demo.actor;
        if (demo.phase === "run" && (A.vis || A.palm)) {
          const k = c.width / INK_W;
          g.save(); g.setTransform(k, 0, 0, k, 0, 0);
          if (A.palm) { g.strokeStyle = ink.pal.mint; g.lineWidth = 3; g.globalAlpha = 0.9; g.beginPath(); g.ellipse(A.x, A.y, A.r * 1.25, A.r * 0.86, -0.25, 0, Math.PI * 2); g.stroke(); }
          else { g.scale(1.6, 1.6); drawPen(g, A.x / 1.6, A.y / 1.6, ink.pal, { magic: A.tool !== "hl", down: A.down }); }
          g.restore();
        }
        dirty = false; st.inkDirty = false; st.forceRender = false; drew = true;
      }
      const moving = Math.abs(rx - tX) > 0.01 || Math.abs(ry - tY) > 0.01 || (!reduce && Math.abs(e2 - eT) > 1e-3);
      if (!st.firstFrame) {
        st.firstFrame = true;
        updateFlat(now);
        opts.onReady?.();
        window.dispatchEvent(new CustomEvent("rupok:ready", { detail: { module: MOD } }));
      }
      return drew || moving;
    };

    resize2D();
    st.forceRender = true;
    wake();
  }

  // ------------------------------------------------------------ destroy ---
  function destroy() {
    if (!st.alive) return;
    st.alive = false;
    sleep();
    trigger.kill();
    io.disconnect();
    ro.disconnect();
    for (const [t, type, fn, o] of L) t.removeEventListener(type, fn, o);
    L.length = 0;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    if (abortInit && glOrphan) { try { glOrphan.forceContextLoss(); } catch {} } // mid-compile: free the GPU now
    abortInit?.();
    disposeGL?.();
    disposeGL = null;
    voice.stop();
    dom.style.remove();
    dom.stage.remove();
    container.classList.remove("rk-anyboard", "rk-mode-2d");
    container.style.height = prevHeight;
  }

  return { destroy };
}
