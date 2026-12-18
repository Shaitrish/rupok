// academy.js — Chapter 07 of the Rupok landing film (16:30 · Online batch).
//
// For online academies and coaching centres whose students join from their
// phones. One teacher's board in a product studio, three beats:
//  1. A stack of grey PDF and PPTX pages; the magic pen sweeps across them and
//     they fly into the board, which turns from a static PDF into a live Smart
//     Object (a projectile simulation with an angle slider).
//  2. The camera pulls back to a fleet of student phones floating in arcs in
//     front of the board, every one mirroring the same live slide (one shared
//     texture). They answer a quiz (A/B/C/D chips pop, the results fill on the
//     board), then one phone is passed the pen and its stroke lands on the
//     board in that student's colour.
//  3. A Course37 class panel docks beside the board, with soft mint wires to
//     every phone. The camera then dives into the board's glass, which turns
//     into the Blank Board for the next chapter.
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
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger.js";
import { Timeline, render as inkRender, wobble, smooth, ellipse } from "./ink.js";
import { CHALK } from "./scenes.js";
import { toolbarPlane, drawToolbar } from "./toolbar.js";

gsap.registerPlugin(ScrollTrigger);

// ------------------------------------------------------------- constants ---
const MOD = "academy";
const INK_W = 1600, INK_H = 900;               // slide space (landscape)
const SW = 1.66, SH = 0.934;                   // the teacher's 75" screen, metres
const BEZEL = [1.72, 0.996, 0.05];
const SCREEN_Z = BEZEL[2] / 2 + 0.0008;
const CY = 1.42;                               // board centre above the floor
const DEG = Math.PI / 180;
const MINT = "#20c997", MINT_D = "#3ee6b0", MINT_L = "#0ca678";
const K5800 = "#fff3e7";
// Phones and the class panel (metres; phones are "hero" sized so they read).
const PH = { w: 0.15, h: 0.31, d: 0.014, r: 0.022, sw: 0.138, sh: 0.296 };
const PANEL = { w: 0.64, h: 0.98, d: 0.03, sw: 0.6, sh: 0.94, x: 1.31, y: CY - 0.02, z: 0.1, yaw: -0.3 };
const UI_W = 420, UI_H = 900;                  // phone screen texture (ratio of PH.sw : PH.sh)
const PNL_W = 600, PNL_H = 940;                // panel screen space

const LIGHT = {
  board: "#f6f7f5", ink: "#1d2125", mint: "#0ca678", coral: "#e03131", sky: "#1c7ed6", sun: "#f08c00",
  muted: "#6b7480", paper: "#f6f7f5", edge: "#1d2125", mint50: "rgba(12,166,120,.14)", sky50: "rgba(28,126,214,.12)",
  coral50: "rgba(224,49,49,.12)", surface: "#e9ecef", line: "#ced4da", onMint: "#ffffff",
};
const palOf = (dark) => (dark ? CHALK : LIGHT);
const STUDIO = {
  dark: { cycA: "#24272b", cycB: "#2e3237", fog: "#0e1012" },
  light: { cycA: "#f3f1ec", cycB: "#e4e1da", fog: "#e4e1da" },
};

// Beat map (scroll progress p of this module).
const B = {
  pen0: 0.13, pen1: 0.31,                       // the magic pen's sweep
  rise0: 0.405, rise1: 0.5,                     // phones rise into their arcs
  quiz0: 0.505, quiz1: 0.565,                   // answers arrive
  pass0: 0.585, pass1: 0.6, stroke0: 0.603, stroke1: 0.66, passOut: 0.7,
  dock0: 0.69, dock1: 0.755, wire0: 0.725, wire1: 0.8,
  dive0: 0.868,
};
const U_ON = 0.46, U_OFF = 0.9;                // pen travel: on the board's glass between these
const RESTS = [0.355, 0.54, 0.645, 0.82];
const CAPS = { a: [0.1, 0.39], b: [0.425, 0.685], c: [0.718, 0.862] };

const COPY = {
  kick: { en: "The online academy", bn: "অনলাইন একাডেমি" },
  a: {
    h: { en: "Forget static PDFs.", bn: "স্থির PDF-কে বিদায়।" },
    p: {
      en: "Teach with live lessons, not static PDFs. Your AI builds interactive Smart Objects: simulations, quizzes and diagrams you can write on.",
      bn: "স্থির PDF নয়, লাইভ পাঠ দিয়ে পড়ান। আপনার AI বানায় ইন্টারঅ্যাকটিভ স্মার্ট অবজেক্ট: সিমুলেশন, কুইজ আর এমন ডায়াগ্রাম, যার ওপর লেখা যায়।",
    },
  },
  b: {
    k: { en: "Live class", bn: "লাইভ ক্লাস" },
    h: { en: "Live on every student’s phone.", bn: "প্রতিটি শিক্ষার্থীর ফোনে লাইভ।" },
    p: {
      en: "Students follow your slides on their phones, answer quizzes, and you can pass them the pen.",
      bn: "শিক্ষার্থীরা ফোনেই আপনার স্লাইড দেখে, কুইজের উত্তর দেয়, আর আপনি তাদের হাতে কলম তুলে দিতে পারেন।",
    },
  },
  c: {
    k: { en: "Course37 and your LMS", bn: "Course37 ও আপনার LMS" },
    h: { en: "Inside Course37 or your LMS.", bn: "Course37 বা আপনার LMS-এর ভেতরেই।" },
    p: {
      en: "Deep integration with Course37 and other LMS platforms: one link for every student, and no more PDF links in the group chat.",
      bn: "Course37 ও অন্যান্য LMS প্ল্যাটফর্মের সঙ্গে গভীর সংযোগ: সব শিক্ষার্থীর জন্য একটি লিংক, গ্রুপ চ্যাটে আর PDF লিংক নয়।",
    },
  },
  alt: {
    en: "A stack of grey PDF and PPTX pages turns into a live projectile simulation on the teacher's board. Thirty-odd student phones mirror the slide, answer a quiz whose results fill on the board, and one student is passed the pen. A Course37 class panel docks beside the board with a join link and the class roster.",
    bn: "ধূসর PDF ও PPTX পাতার স্তূপ শিক্ষকের বোর্ডে লাইভ প্রক্ষেপক সিমুলেশন হয়ে যায়। শিক্ষার্থীদের ফোনে একই স্লাইড, কুইজের উত্তর বোর্ডে জমা হয়, একজন শিক্ষার্থী কলম পায়। বোর্ডের পাশে Course37-এর ক্লাস প্যানেল: জয়েন লিংক আর শিক্ষার্থীদের তালিকা।",
  },
};
// The Classic toolbar along the bottom of the live slide (toolbar.js), a little
// smaller than the app's so the islands clear the slide's cards.
const TB = { scale: 0.88 };
const tbAlpha = (bs) => sstep(0.55, 1, bs.wipe) * (1 - bs.door);
const CLOCK = { time: "16:30", label: "Online batch", labelBn: "অনলাইন ব্যাচ", chapter: "07" };

const QUIZ = {
  q: { en: "Which angle sends the ball farthest?", bn: "কোন কোণে ছুড়লে বল সবচেয়ে দূরে যায়?" },
  opts: ["30°", "45°", "60°", "75°"], correct: 1, weights: [0.17, 0.58, 0.17, 0.08],
};
const LETTERS = ["A", "B", "C", "D"];
const LCOL = ["sky", "mint", "sun", "coral"];
const STUDENTS = [
  { en: "Nadia Rahman", bn: "নাদিয়া রহমান", ini: "NR", c: "coral" },
  { en: "Arif Hossain", bn: "আরিফ হোসেন", ini: "AH", c: "sky" },
  { en: "Sumaiya Akter", bn: "সুমাইয়া আক্তার", ini: "SA", c: "sun" },
  { en: "Tanvir Ahmed", bn: "তানভীর আহমেদ", ini: "TA", c: "mint" },
  { en: "Mitu Das", bn: "মিতু দাস", ini: "MD", c: "sky" },
  { en: "Rafi Islam", bn: "রাফি ইসলাম", ini: "RI", c: "sun" },
  { en: "Jannat Ara", bn: "জান্নাত আরা", ini: "JA", c: "mint" },
];
const LINK = "rupok.app/live/phy-9b";

// --------------------------------------------------------------- helpers ---
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const backOut = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2));
const damp = (x, t, tau, dt) => x + (t - x) * (1 - Math.exp(-dt / tau));
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bnDigits = (s) => String(s).replace(/[0-9]/g, (d) => BN_DIGITS[d]);
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (g.roundRect) { g.roundRect(x, y, w, h, r); return; }
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function wrapText(g, str, maxW) {
  const words = str.split(" "), out = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (cur && g.measureText(t).width > maxW) { out.push(cur); cur = w; } else cur = t;
  }
  if (cur) out.push(cur);
  return out;
}
/** A rounded pill with a label; returns its width. */
function pill(g, x, y, text, { font, fill = null, fg, stroke = null, h = 34, pad = 14, align = "left", lw = 2, dot = null } = {}) {
  g.font = font;
  const dw = dot ? h * 0.42 : 0;
  const w = g.measureText(text).width + pad * 2 + dw;
  const x0 = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
  rr(g, x0, y, w, h, h / 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  if (dot) { g.fillStyle = dot; g.beginPath(); g.arc(x0 + pad + h * 0.13, y + h / 2, h * 0.13, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = fg; g.textBaseline = "middle";
  g.fillText(text, x0 + pad + dw, y + h / 2 + 1);
  g.textBaseline = "alphabetic";
  return w;
}
const FF = (w, px) => `${w} ${px}px "Jost", "Hind Siliguri", system-ui, sans-serif`;
const FB = (w, px) => `${w} ${px}px "Hind Siliguri", "Jost", system-ui, sans-serif`;
const FONT_FACES = ['400 20px "Jost"', '500 20px "Jost"', '600 20px "Jost"', '700 20px "Jost"', '600 20px "Hind Siliguri"', '700 20px "Hind Siliguri"'];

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

// --------------------------------------------------- static pages (grey) ---
const PAGECACHE = new Map();
/** A grey, lifeless page of the stack: a PDF page (portrait) or a PPTX slide. */
function sheetCanvas(kind, variant) {
  const key = kind + variant;
  if (PAGECACHE.has(key)) return PAGECACHE.get(key);
  const pdf = kind === "pdf";
  const W = pdf ? 400 : 560, H = pdf ? 560 : 316;
  const c = makeCanvas(W * 1.25, H * 1.25), g = c.getContext("2d"), r = rng(17 + variant * 31);
  g.scale(1.25, 1.25);
  g.fillStyle = pdf ? "#cfd1d4" : "#c8cacd"; g.fillRect(0, 0, W, H);
  const v = g.createLinearGradient(0, 0, W, H);
  v.addColorStop(0, "rgba(255,255,255,0.10)"); v.addColorStop(1, "rgba(0,0,0,0.10)");
  g.fillStyle = v; g.fillRect(0, 0, W, H);
  // The file tab.
  pill(g, 18, 16, pdf ? "PDF" : "PPTX", { font: FF(700, 17), fill: "#8f949a", fg: "#eceef0", h: 28, pad: 11 });
  g.fillStyle = "#a3a7ac"; g.font = FF(500, 13);
  g.fillText(pdf ? `p. ${37 + variant}` : `Slide ${12 + variant}`, pdf ? W - 58 : W - 72, 34);
  const bar = (x, y, w, h = 7) => { g.fillStyle = "#adb1b6"; g.fillRect(x, y, w, h); };
  if (pdf) {
    g.fillStyle = "#979ca2"; g.fillRect(28, 70, W * 0.62, 14);
    let y = 104;
    for (let i = 0; i < 7; i++, y += 16) bar(28, y, (W - 56) * (i === 6 ? 0.55 : 0.92 + r() * 0.08));
    g.strokeStyle = "#a9adb2"; g.lineWidth = 2; g.strokeRect(28, y + 6, W - 56, 150);
    g.beginPath();
    for (let t = 0; t <= 1.0001; t += 0.05) { const x = 46 + t * (W - 92), yy = y + 140 - 112 * 4 * t * (1 - t); t ? g.lineTo(x, yy) : g.moveTo(x, yy); }
    g.stroke();
    y += 176;
    for (let i = 0; i < 9 && y < H - 30; i++, y += 16) bar(28, y, (W - 56) * (i === 8 ? 0.4 : 0.9 + r() * 0.1));
  } else {
    g.fillStyle = "#979ca2"; g.fillRect(28, 64, W * 0.5, 18);
    let y = 104;
    for (let i = 0; i < 5; i++, y += 30) { g.fillStyle = "#9ea3a8"; g.beginPath(); g.arc(36, y + 3, 4, 0, 7); g.fill(); bar(50, y, (W * 0.48) * (0.6 + r() * 0.4), 8); }
    g.fillStyle = "#b3b7bb"; g.fillRect(W * 0.6, 100, W * 0.33, H * 0.5);
    g.strokeStyle = "#a2a6ab"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(W * 0.62, 100 + H * 0.48); g.lineTo(W * 0.72, 120 + H * 0.2); g.lineTo(W * 0.8, 100 + H * 0.36); g.lineTo(W * 0.91, 112); g.stroke();
  }
  g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2);
  const out = { canvas: c, aspect: W / H };
  PAGECACHE.set(key, out);
  return out;
}

/** The board before the magic pen: a static PDF in a viewer, soft as a scan. */
function paintPdfSlide(c, theme) {
  const W = c.width, H = c.height, g = c.getContext("2d"), dark = theme === "dark";
  const lo = makeCanvas(W / 2.6, H / 2.6), q = lo.getContext("2d"), k = lo.width / INK_W;
  q.setTransform(k, 0, 0, k, 0, 0);
  q.fillStyle = dark ? "#202326" : "#d3d5d8"; q.fillRect(0, 0, INK_W, INK_H);
  q.fillStyle = dark ? "#2b2e32" : "#c4c7cb"; q.fillRect(0, 0, INK_W, 70);
  q.fillStyle = dark ? "#767c83" : "#7d8288"; q.font = FF(500, 26);
  q.fillText("chapter4_projectile_final_v2.pdf", 44, 45);
  q.textAlign = "right"; q.fillText("37 / 112     100%", INK_W - 44, 45); q.textAlign = "left";
  const px = 510, py = 102, pw = 580, ph = 776;
  q.fillStyle = "rgba(0,0,0,0.28)"; q.fillRect(px + 10, py + 12, pw, ph);
  q.fillStyle = dark ? "#b4b7bb" : "#ebeced"; q.fillRect(px, py, pw, ph);
  const ink = dark ? "#7f848a" : "#9a9ea3", faint = dark ? "#999da2" : "#c5c8cb";
  q.fillStyle = ink; q.font = FF(650, 34); q.fillText("4.3  Projectile motion", px + 50, py + 82);
  const r = rng(5);
  let y = py + 120;
  for (let i = 0; i < 8; i++, y += 24) { q.fillStyle = faint; q.fillRect(px + 50, y, (pw - 100) * (i === 7 ? 0.5 : 0.9 + r() * 0.1), 10); }
  q.strokeStyle = faint; q.lineWidth = 3; q.strokeRect(px + 50, y + 10, pw - 100, 230);
  q.strokeStyle = ink; q.lineWidth = 4; q.beginPath();
  for (let t = 0; t <= 1.0001; t += 0.04) { const x = px + 80 + t * (pw - 160), yy = y + 210 - 170 * 4 * t * (1 - t); t ? q.lineTo(x, yy) : q.moveTo(x, yy); }
  q.stroke();
  q.fillStyle = ink; q.font = FF(500, 20); q.fillText("Fig. 4.2", px + 50, y + 272);
  y += 300;
  for (let i = 0; i < 8 && y < py + ph - 60; i++, y += 24) { q.fillStyle = faint; q.fillRect(px + 50, y, (pw - 100) * (i === 7 ? 0.35 : 0.88 + r() * 0.12), 10); }
  q.fillStyle = ink; q.font = FF(500, 20); q.textAlign = "center"; q.fillText("37", px + pw / 2, py + ph - 26); q.textAlign = "left";
  const gctx = g;
  gctx.setTransform(1, 0, 0, 1, 0, 0);
  gctx.imageSmoothingEnabled = true; gctx.imageSmoothingQuality = "low";
  gctx.drawImage(lo, 0, 0, W, H);
}

// --------------------------------------------------------- the live slide ---
/** The student's stroke, passed the pen: she circles where the ball lands and writes 45°. */
function studentStroke() {
  const tl = new Timeline();
  tl.stroke(wobble(ellipse(883, 694, 74, 40, { rot: -0.06, turn: 1.08 }), 1.4, 7), { w: 5.5, c: "coral", speed: 1.3 });
  tl.wait(90);
  tl.stroke(wobble(smooth([[812, 618], [838, 640], [858, 660]], 3), 0.5, 3), { w: 4.5, c: "coral", speed: 0.9, gap: 60 });
  tl.hand("45", 730, 606, 50, { c: "coral", w: 5, speed: 0.9, seed: 5 });
  tl.stroke(ellipse(804, 562, 7, 7, { turn: 1.05 }), { w: 3.8, c: "coral", speed: 0.6 });
  return tl;
}

function createSlide(W, H, lang) {
  const canvas = makeCanvas(W, H), g = canvas.getContext("2d");
  const k = W / INK_W, bn = lang === "bn";
  const L = (en, b) => (bn ? b : en);
  const F = (w, px) => (bn ? FB(w, px) : FF(w, px));
  const N = (n) => (bn ? bnDigits(n) : String(n));
  const cache = new Map();
  const memo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  const bgOf = (theme) => memo("bg" + theme, () => { const c = makeCanvas(W, H); paintBoard(c.getContext("2d"), W, H, theme); return c; });
  const pdfOf = (theme) => memo("pdf" + theme, () => { const c = makeCanvas(W, H); paintPdfSlide(c, theme); return c; });
  const tl = studentStroke();

  function drawSim(s, P) {
    const X0 = 70, Y0 = 150, CW = 890, CH = 690, dark = s.dark;
    rr(g, X0, Y0, CW, CH, 26);
    g.fillStyle = dark ? "rgba(255,255,255,0.035)" : "rgba(255,255,255,0.75)"; g.fill();
    g.strokeStyle = P.line; g.lineWidth = 2; g.stroke();
    g.save(); rr(g, X0, Y0, CW, CH, 26); g.clip();
    g.strokeStyle = dark ? "rgba(238,240,242,0.045)" : "rgba(29,33,37,0.05)"; g.lineWidth = 1.5;
    g.beginPath();
    for (let x = X0 + 44; x < X0 + CW; x += 54) { g.moveTo(x, Y0); g.lineTo(x, Y0 + CH); }
    for (let y = Y0 + 44; y < Y0 + CH; y += 54) { g.moveTo(X0, y); g.lineTo(X0 + CW, y); }
    g.stroke();
    g.restore();
    const gx = 150, gy = 700, sc = 18, v = 20, gr = 9.8, th = s.angle * DEG;
    const T = (2 * v * Math.sin(th)) / gr, R = (v * v * Math.sin(2 * th)) / gr;
    // Ground.
    g.strokeStyle = P.ink; g.lineWidth = 3; g.lineCap = "round";
    g.beginPath(); g.moveTo(108, gy); g.lineTo(930, gy); g.stroke();
    g.strokeStyle = P.muted; g.lineWidth = 1.6; g.beginPath();
    for (let x = 122; x < 930; x += 22) { g.moveTo(x, gy + 4); g.lineTo(x - 12, gy + 17); }
    g.stroke();
    // Trajectory preview, dashed.
    g.setLineDash([10, 12]); g.strokeStyle = P.muted; g.lineWidth = 2.6; g.beginPath();
    for (let i = 0; i <= 48; i++) { const t = (T * i) / 48, x = gx + v * Math.cos(th) * t * sc, y = gy - (v * Math.sin(th) * t - 0.5 * gr * t * t) * sc; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke(); g.setLineDash([]);
    // Ball and its ghost trail (the simulation runs in real time).
    const loop = T + 1.0, tt = s.still ? T * 0.42 : s.t % loop;
    const at = (t) => [gx + v * Math.cos(th) * t * sc, gy - (v * Math.sin(th) * t - 0.5 * gr * t * t) * sc];
    for (let j = 7; j >= 1; j--) {
      const tj = tt - j * 0.15;
      if (tj < 0 || tj > T) continue;
      const [x, y] = at(tj);
      g.globalAlpha = 0.5 * (1 - j / 8); g.fillStyle = P.mint; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    const [bx, by] = tt <= T ? at(tt) : at(T);
    g.fillStyle = P.mint; g.beginPath(); g.arc(bx, by - 2, 15, 0, 7); g.fill();
    g.fillStyle = "rgba(255,255,255,0.55)"; g.beginPath(); g.arc(bx - 5, by - 8, 5, 0, 7); g.fill();
    // Landing flag.
    const lx = gx + R * sc;
    g.strokeStyle = P.ink; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, gy); g.lineTo(lx, gy - 58); g.stroke();
    g.fillStyle = P.sun; g.beginPath(); g.moveTo(lx, gy - 58); g.lineTo(lx + 30, gy - 48); g.lineTo(lx, gy - 38); g.closePath(); g.fill();
    g.fillStyle = P.ink; g.font = FF(650, 22); g.textAlign = "center"; g.fillText(`${R.toFixed(1)} m`, lx, gy + 44); g.textAlign = "left";
    // Cannon.
    g.save(); g.translate(gx, gy - 4); g.rotate(-th);
    rr(g, -4, -12, 84, 24, 12); g.fillStyle = P.ink; g.fill();
    rr(g, 62, -14, 20, 28, 6); g.fillStyle = P.mint; g.fill();
    g.restore();
    g.fillStyle = P.ink; g.beginPath(); g.arc(gx, gy, 30, Math.PI, 0); g.fill();
    // Readouts.
    const fg = P.ink, line = P.line;
    let x = X0 + 30;
    x += 12 + pill(g, x, Y0 + 26, `${L("Angle", "কোণ")} ${N(Math.round(s.angle))}°`, { font: F(650, 22), stroke: P.mint, fg, h: 40, pad: 16, lw: 2.5 });
    x += 12 + pill(g, x, Y0 + 26, `${L("Speed", "বেগ")} 20 m/s`, { font: F(550, 22), stroke: line, fg, h: 40, pad: 16 });
    pill(g, x, Y0 + 26, `${L("Range", "পাল্লা")} ${R.toFixed(1)} m`, { font: F(550, 22), stroke: line, fg, h: 40, pad: 16 });
    // The angle slider.
    const sx0 = 260, sx1 = 900, sy = 788, f = (s.angle - 15) / 60;
    g.fillStyle = P.ink; g.font = F(650, 24); g.fillText(L("Angle", "কোণ"), X0 + 34, sy + 9);
    rr(g, sx0, sy - 5, sx1 - sx0, 10, 5); g.fillStyle = P.line; g.fill();
    rr(g, sx0, sy - 5, (sx1 - sx0) * f, 10, 5); g.fillStyle = P.mint; g.fill();
    g.font = FF(500, 17); g.fillStyle = P.muted; g.textAlign = "center";
    for (const a of [15, 30, 45, 60, 75]) g.fillText(N(a) + "°", sx0 + ((a - 15) / 60) * (sx1 - sx0), sy + 40);
    g.textAlign = "left";
    const tx = sx0 + (sx1 - sx0) * f;
    g.fillStyle = dark ? "rgba(62,230,176,0.22)" : "rgba(12,166,120,0.18)"; g.beginPath(); g.arc(tx, sy, 27, 0, 7); g.fill();
    g.fillStyle = dark ? "#17191c" : "#ffffff"; g.beginPath(); g.arc(tx, sy, 16, 0, 7); g.fill();
    g.strokeStyle = P.mint; g.lineWidth = 5; g.stroke();
  }

  function drawQuiz(s, P) {
    const X0 = 1000, Y0 = 150, CW = 530, CH = 690, dark = s.dark;
    rr(g, X0, Y0, CW, CH, 26);
    g.fillStyle = dark ? "rgba(255,255,255,0.035)" : "rgba(255,255,255,0.75)"; g.fill();
    g.strokeStyle = s.quiz > 0 ? P.mint : P.line; g.lineWidth = s.quiz > 0 ? 3 : 2; g.stroke();
    pill(g, X0 + 30, Y0 + 28, L("Quick quiz", "কুইজ"), { font: F(700, 21), fill: P.mint, fg: P.onMint ?? "#04241b", h: 38, pad: 16 });
    g.font = F(600, 19); g.textAlign = "right"; g.fillStyle = P.muted;
    g.fillText(s.n > 0 ? L("Live", "লাইভ") : L("On every phone", "সব ফোনে"), X0 + CW - 30, Y0 + 53); g.textAlign = "left";
    if (s.n > 0) { g.fillStyle = P.coral; g.beginPath(); g.arc(X0 + CW - 30 - g.measureText(L("Live", "লাইভ")).width - 14, Y0 + 47, 6, 0, 7); g.fill(); }
    g.font = F(650, 31); g.fillStyle = P.ink;
    wrapText(g, L(QUIZ.q.en, QUIZ.q.bn), CW - 64).slice(0, 2).forEach((ln, i) => g.fillText(ln, X0 + 32, Y0 + 122 + i * 40));
    const total = Math.max(1, s.n);
    for (let i = 0; i < 4; i++) {
      const y = Y0 + 212 + i * 92, frac = s.counts[i] / total;
      rr(g, X0 + 26, y, CW - 52, 76, 18);
      g.fillStyle = dark ? "rgba(255,255,255,0.05)" : "#f1f3f5"; g.fill();
      if (s.n > 0 && frac > 0) {
        g.save(); rr(g, X0 + 26, y, CW - 52, 76, 18); g.clip();
        g.globalAlpha = i === QUIZ.correct ? 0.42 : 0.24; g.fillStyle = P[LCOL[i]];
        g.fillRect(X0 + 26, y, (CW - 52) * frac, 76);
        g.restore(); g.globalAlpha = 1;
      }
      if (s.reveal > 0 && i === QUIZ.correct) {
        g.globalAlpha = s.reveal; rr(g, X0 + 26, y, CW - 52, 76, 18); g.strokeStyle = P.mint; g.lineWidth = 3.5; g.stroke(); g.globalAlpha = 1;
      }
      g.fillStyle = P[LCOL[i]]; g.beginPath(); g.arc(X0 + 68, y + 38, 21, 0, 7); g.fill();
      g.fillStyle = dark ? "#0d0f11" : "#ffffff"; g.font = FF(750, 22); g.textAlign = "center"; g.fillText(LETTERS[i], X0 + 68, y + 46);
      g.textAlign = "left"; g.fillStyle = P.ink; g.font = FF(650, 30); g.fillText(QUIZ.opts[i].replace(/\d+/, (d) => N(d)), X0 + 106, y + 49);
      if (s.n > 0) {
        g.textAlign = "right"; g.font = FF(600, 24); g.fillStyle = i === QUIZ.correct ? P.ink : P.muted;
        g.fillText(N(Math.round(frac * 100)) + "%", X0 + CW - 48, y + 47); g.textAlign = "left";
      }
    }
    g.font = F(550, 22); g.fillStyle = P.muted;
    const foot = s.n > 0 ? L(`${s.n} of ${s.N} answered`, `${N(s.N)} জনের ${N(s.n)} জন উত্তর দিয়েছে`) : L("Students answer on their phones", "শিক্ষার্থীরা ফোনে উত্তর দেয়");
    g.fillText(foot, X0 + 32, Y0 + CH - 36);
    if (s.n > 0) {
      const w = CW - 64, x0 = X0 + 32, y0 = Y0 + CH - 22;
      rr(g, x0, y0, w, 6, 3); g.fillStyle = P.line; g.fill();
      rr(g, x0, y0, w * (s.n / s.N), 6, 3); g.fillStyle = P.mint; g.fill();
    }
  }

  function drawLive(s) {
    const P = palOf(s.dark);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(bgOf(s.dark ? "dark" : "light"), 0, 0);
    g.setTransform(k, 0, 0, k, 0, 0);
    // Title row.
    g.font = F(650, 50); g.fillStyle = P.ink;
    const title = L("Projectile motion", "প্রক্ষেপক গতি");
    g.fillText(title, 72, 104);
    const tw = g.measureText(title).width;
    g.strokeStyle = P.mint; g.lineWidth = 4; g.lineCap = "round"; g.beginPath();
    g.moveTo(74, 122); g.quadraticCurveTo(74 + tw * 0.5, 128, 72 + tw, 119); g.stroke();
    const pulse = s.still ? 1 : 0.55 + 0.45 * Math.sin(s.t * 3.2);
    const cw = pill(g, 72 + tw + 26, 70, "Smart Object", { font: FF(650, 20), stroke: P.mint, fg: P.mint, h: 38, pad: 16, lw: 2.5, dot: P.mint });
    g.globalAlpha = 0.35 * pulse; g.strokeStyle = P.mint; g.lineWidth = 2;
    rr(g, 72 + tw + 26 - 5, 65, cw + 10, 48, 24); g.stroke(); g.globalAlpha = 1;
    g.font = F(550, 22); g.fillStyle = P.muted; g.textAlign = "right";
    g.fillText(L("Class 9 · Physics", "নবম শ্রেণি · পদার্থবিজ্ঞান"), 1528, 100); g.textAlign = "left";
    drawSim(s, P);
    drawQuiz(s, P);
    if (s.stroke > 0) {
      inkRender(g, tl, s.stroke * tl.t, P);
      if (s.name > 0) {
        g.globalAlpha = s.name;
        pill(g, 560, 512, L("Nadia is writing", "নাদিয়া লিখছে"), { font: F(650, 21), fill: P.coral, fg: "#ffffff", h: 38, pad: 16 });
        g.globalAlpha = 1;
      }
    }
  }

  function draw(s) {
    const th = s.dark ? "dark" : "light";
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    if (s.door >= 1) { g.drawImage(bgOf(th), 0, 0); return; }
    if (s.wipe < 1) g.drawImage(pdfOf(th), 0, 0);
    if (s.wipe > 0) {
      const wx = s.wipe * W;
      g.save(); g.beginPath(); g.rect(0, 0, wx, H); g.clip();
      drawLive(s);
      g.restore();
      if (s.wipe < 1) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        const gr = g.createLinearGradient(wx - 70 * k, 0, wx + 24 * k, 0);
        gr.addColorStop(0, "rgba(62,230,176,0)"); gr.addColorStop(0.8, "rgba(62,230,176,0.38)"); gr.addColorStop(1, "rgba(62,230,176,0)");
        g.fillStyle = gr; g.fillRect(wx - 70 * k, 0, 94 * k, H);
        g.fillStyle = s.dark ? "rgba(190,255,232,0.9)" : "rgba(12,166,120,0.9)"; g.fillRect(wx - 1.5 * k, 0, 3 * k, H);
      }
    }
    if (s.door > 0) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = s.door; g.drawImage(bgOf(th), 0, 0); g.globalAlpha = 1;
    }
  }
  return { canvas, draw, reset: () => cache.clear() };
}

// ----------------------------------------------------- phone screen (UI) ---
// Layout in the 420 × 900 phone texture; the shader swaps in the live slide and
// tints the chosen answer per phone.
const UI = {
  slide: [12, 58, 408, 280.75],                 // x0, y0, x1, y1
  row: (i) => [18, 452 + i * 76, 402, 452 + i * 76 + 64],
};
function phoneUICanvas(dark, lang) {
  const c = makeCanvas(UI_W, UI_H), g = c.getContext("2d"), P = palOf(dark), bn = lang === "bn";
  const L = (en, b) => (bn ? b : en), F = (w, px) => (bn ? FB(w, px) : FF(w, px));
  g.fillStyle = dark ? "#0f1214" : "#ffffff"; g.fillRect(0, 0, UI_W, UI_H);
  g.fillStyle = P.ink; g.font = FF(650, 22); g.fillText(bn ? bnDigits("16:30") : "16:30", 34, 38);
  rr(g, UI_W - 70, 22, 36, 18, 5); g.strokeStyle = P.ink; g.lineWidth = 2; g.stroke();
  rr(g, UI_W - 67, 25, 24, 12, 3); g.fillStyle = P.ink; g.fill();
  for (let i = 0; i < 4; i++) { g.fillRect(UI_W - 120 + i * 9, 36 - i * 4, 6, 4 + i * 4); }
  rr(g, UI.slide[0], UI.slide[1], UI.slide[2] - UI.slide[0], UI.slide[3] - UI.slide[1], 14); g.fillStyle = "#000"; g.fill();
  g.fillStyle = P.coral; g.beginPath(); g.arc(28, 312, 6, 0, 7); g.fill();
  g.fillStyle = P.muted; g.font = F(600, 19); g.fillText(L("LIVE  ·  Physics, Batch B", "লাইভ  ·  পদার্থবিজ্ঞান, ব্যাচ B"), 42, 319);
  pill(g, 18, 340, L("Quick quiz", "কুইজ"), { font: F(700, 18), fill: P.mint, fg: P.onMint ?? "#04241b", h: 34, pad: 14 });
  g.fillStyle = P.ink; g.font = F(650, 23);
  wrapText(g, L(QUIZ.q.en, QUIZ.q.bn), UI_W - 40).slice(0, 2).forEach((ln, i) => g.fillText(ln, 20, 406 + i * 28));
  for (let i = 0; i < 4; i++) {
    const [x0, y0, x1, y1] = UI.row(i);
    rr(g, x0, y0, x1 - x0, y1 - y0, 16); g.fillStyle = dark ? "#1c2024" : "#f1f3f5"; g.fill();
    g.fillStyle = P[LCOL[i]]; g.beginPath(); g.arc(x0 + 34, (y0 + y1) / 2, 18, 0, 7); g.fill();
    g.fillStyle = dark ? "#0d0f11" : "#ffffff"; g.font = FF(750, 19); g.textAlign = "center"; g.fillText(LETTERS[i], x0 + 34, (y0 + y1) / 2 + 7);
    g.textAlign = "left"; g.fillStyle = P.ink; g.font = FF(650, 26); g.fillText(bn ? QUIZ.opts[i].replace(/\d+/, bnDigits) : QUIZ.opts[i], x0 + 68, (y0 + y1) / 2 + 9);
  }
  pill(g, 18, 790, L("✋  Raise hand", "✋  হাত তুলুন"), { font: F(600, 20), stroke: P.line, fg: P.ink, h: 50, pad: 20 });
  rr(g, UI_W - 74, 790, 56, 50, 25); g.strokeStyle = P.line; g.lineWidth = 2; g.stroke();
  g.strokeStyle = P.ink; g.lineWidth = 2.5; rr(g, UI_W - 58, 804, 24, 18, 6); g.stroke();
  rr(g, (UI_W - 110) / 2, UI_H - 22, 110, 6, 3); g.fillStyle = P.muted; g.fill();
  return c;
}

function chipAtlas() {
  const c = makeCanvas(512, 128), g = c.getContext("2d");
  for (let i = 0; i < 4; i++) {
    g.save(); g.translate(i * 128, 0);
    g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = 10; g.shadowOffsetY = 3;
    rr(g, 14, 12, 100, 100, 30); g.fillStyle = CHALK[LCOL[i]]; g.fill();
    g.shadowColor = "transparent";
    g.fillStyle = "#0d0f11"; g.font = FF(800, 62); g.textAlign = "center"; g.fillText(LETTERS[i], 64, 84);
    g.restore();
  }
  return c;
}

function labelCanvas(lang) {
  const c = makeCanvas(512, 112), g = c.getContext("2d"), bn = lang === "bn";
  const t = bn ? "নাদিয়ার হাতে কলম" : "Nadia has the pen";
  g.font = bn ? FB(700, 40) : FF(700, 40);
  const w = Math.min(500, g.measureText(t).width + 100);
  const x0 = (512 - w) / 2;
  rr(g, x0, 18, w, 76, 38); g.fillStyle = "#ff8787"; g.fill();
  g.save(); g.translate(x0 + 40, 56); g.rotate(-0.7);
  rr(g, -5, -20, 10, 30, 3); g.fillStyle = "#ffffff"; g.fill();
  g.beginPath(); g.moveTo(-5, 10); g.lineTo(0, 20); g.lineTo(5, 10); g.fill();
  g.restore();
  g.fillStyle = "#ffffff"; g.textBaseline = "middle"; g.fillText(t, x0 + 70, 58);
  return c;
}

// --------------------------------------------------- the class panel (C37) ---
function paintPanel(g, W, H, s, lang, slideCanvas) {
  const P = palOf(s.dark), dark = s.dark, bn = lang === "bn", k = W / PNL_W;
  const L = (en, b) => (bn ? b : en), F = (w, px) => (bn ? FB(w, px) : FF(w, px)), N = (n) => (bn ? bnDigits(n) : String(n));
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = dark ? "#121519" : "#ffffff"; g.fillRect(0, 0, W, H);
  g.setTransform(k, 0, 0, k, 0, 0);
  const sub = dark ? "#1b1f24" : "#f1f3f5";
  // Header.
  rr(g, 28, 26, 40, 40, 11); g.fillStyle = P.mint; g.fill();
  g.fillStyle = P.onMint ?? "#04241b"; g.font = FF(800, 17); g.textAlign = "center"; g.fillText("37", 48, 53); g.textAlign = "left";
  g.fillStyle = P.ink; g.font = FF(700, 30); g.fillText("Course37", 80, 56);
  pill(g, PNL_W - 28, 28, L("LIVE", "লাইভ"), { font: F(700, 16), fill: dark ? "rgba(255,135,135,0.16)" : "rgba(224,49,49,0.1)", fg: P.coral, h: 34, pad: 13, align: "right", dot: P.coral });
  g.fillStyle = P.ink; g.font = F(650, 23); g.fillText(L("Physics · Batch B", "পদার্থবিজ্ঞান · ব্যাচ B"), 28, 112);
  g.fillStyle = P.muted; g.font = F(500, 18); g.fillText(L("Live class · 16:30 · with Rupok", "লাইভ ক্লাস · ১৬:৩০ · রূপকে"), 28, 140);
  // The board, live.
  const tx = 28, ty = 162, tw = PNL_W - 56, th = tw * 9 / 16;
  g.save(); rr(g, tx, ty, tw, th, 14); g.clip();
  if (slideCanvas) g.drawImage(slideCanvas, tx, ty, tw, th); else { g.fillStyle = sub; g.fillRect(tx, ty, tw, th); }
  g.restore();
  rr(g, tx, ty, tw, th, 14); g.strokeStyle = P.line; g.lineWidth = 2; g.stroke();
  pill(g, tx + 12, ty + th - 46, L("On the board", "বোর্ডে"), { font: F(650, 15), fill: dark ? "rgba(13,15,17,0.82)" : "rgba(255,255,255,0.9)", fg: P.ink, h: 32, pad: 12, dot: P.mint });
  // The join link.
  const ly = ty + th + 20;
  rr(g, 28, ly, PNL_W - 56, 58, 16); g.fillStyle = sub; g.fill();
  if (s.link > 0) { g.globalAlpha = s.link; g.strokeStyle = P.mint; g.lineWidth = 2.5; g.stroke(); g.globalAlpha = 1; }
  g.strokeStyle = P.mint; g.lineWidth = 3; g.lineCap = "round";
  g.beginPath(); g.arc(54, ly + 29, 8, Math.PI * 0.5, Math.PI * 1.5); g.moveTo(54, ly + 21); g.lineTo(62, ly + 21); g.moveTo(54, ly + 37); g.lineTo(62, ly + 37);
  g.arc(66, ly + 29, 8, -Math.PI * 0.5, Math.PI * 0.5); g.stroke();
  g.fillStyle = P.ink; g.font = FF(600, 20); g.fillText(LINK, 86, ly + 36);
  g.fillStyle = P.mint; g.font = F(700, 18); g.textAlign = "right"; g.fillText(L("Copy", "কপি"), PNL_W - 46, ly + 36); g.textAlign = "left";
  // Roster.
  const ry = ly + 96;
  g.fillStyle = P.ink; g.font = F(650, 20); g.fillText(L("Students", "শিক্ষার্থী"), 28, ry);
  g.fillStyle = P.mint; g.font = F(650, 18); g.textAlign = "right";
  g.fillText(L(`${s.N} joined`, `${N(s.N)} জন যুক্ত`), PNL_W - 28, ry); g.textAlign = "left";
  STUDENTS.forEach((st, i) => {
    const y = ry + 20 + i * 44;
    g.fillStyle = P[st.c]; g.globalAlpha = 0.9; g.beginPath(); g.arc(46, y + 20, 17, 0, 7); g.fill(); g.globalAlpha = 1;
    g.fillStyle = dark ? "#0d0f11" : "#ffffff"; g.font = FF(700, 13); g.textAlign = "center"; g.fillText(st.ini, 46, y + 25); g.textAlign = "left";
    g.fillStyle = P.ink; g.font = F(550, 19); g.fillText(bn ? st.bn : st.en, 76, y + 27);
    // Status on the right: the pen, an answer, or a raised hand.
    if (i === 0 && s.pen > 0) {
      pill(g, PNL_W - 28, y + 4, L("✎ has the pen", "✎ কলম তার হাতে"), { font: F(650, 15), fill: P.coral, fg: "#ffffff", h: 32, pad: 11, align: "right" });
    } else if (s.answered[i] >= 0) {
      const a = s.answered[i];
      g.fillStyle = P[LCOL[a]]; g.beginPath(); g.arc(PNL_W - 44, y + 20, 14, 0, 7); g.fill();
      g.fillStyle = dark ? "#0d0f11" : "#ffffff"; g.font = FF(750, 14); g.textAlign = "center"; g.fillText(LETTERS[a], PNL_W - 44, y + 25); g.textAlign = "left";
    } else if (i === 4) {
      g.font = FF(500, 20); g.textAlign = "right"; g.fillText("✋", PNL_W - 32, y + 27); g.textAlign = "left";
    }
  });
  g.fillStyle = P.muted; g.font = F(550, 18);
  g.fillText(L(`+ ${s.N - STUDENTS.length} more`, `আরও ${N(s.N - STUDENTS.length)} জন`), 28, ry + 20 + STUDENTS.length * 44 + 26);
}

// -------------------------------------------------- procedural textures ---
const TEXCACHE = new Map();
function contactShadowCanvas() {
  if (TEXCACHE.has("contact")) return TEXCACHE.get("contact");
  const c = makeCanvas(128, 128), g = c.getContext("2d");
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(0,0,0,0.85)"); r.addColorStop(0.45, "rgba(0,0,0,0.42)"); r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  TEXCACHE.set("contact", c);
  return c;
}

// --------------------------------------------------------------- shaders ---
const OUT_CHUNKS = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
// Inverse of Khronos PBR Neutral, so screens show their canvas colours exactly
// (and the Blank Board exactly at the doors) after the tone curve.
const INV_NEUTRAL = /* glsl */ `
vec3 rkInvNeutral(vec3 c) {
  float pk = max(c.r, max(c.g, c.b));
  if (pk > 0.76) { float np = min(pk, 0.935); float px = 0.0576 / (1.0 - np) - 0.24 + 0.76; c *= px / pk; }
  float mn = min(c.r, min(c.g, c.b));
  float off = mn < 0.04 ? sqrt(max(mn, 0.0) / 6.25) - mn : 0.04;
  return c + off;
}
`;
const VS_UV = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DISPLAY_FS = INV_NEUTRAL + /* glsl */ `
uniform sampler2D uMap; uniform float uDim; varying vec2 vUv;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb * uDim;
  gl_FragColor = vec4(rkInvNeutral(c), 1.0);` + OUT_CHUNKS + `}`;

const PHONE_VS = /* glsl */ `
attribute vec4 aInfo;
varying vec2 vUv; varying vec4 vInfo;
void main() {
  vUv = uv; vInfo = aInfo;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`;
const PHONE_FS = INV_NEUTRAL + /* glsl */ `
uniform sampler2D uSlide; uniform sampler2D uUI;
uniform vec4 uSlideR; uniform vec4 uRow0; uniform float uRowStep;
uniform vec3 uLet0; uniform vec3 uLet1; uniform vec3 uLet2; uniform vec3 uLet3; uniform vec3 uMint;
uniform vec2 uSize; uniform float uDim;
varying vec2 vUv; varying vec4 vInfo;
float rbox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 m = (vUv - 0.5) * uSize;
  float d = rbox(m, uSize * 0.5, 0.016);
  if (d > 0.0) discard;
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * vec2(${UI_W}.0, ${UI_H}.0);
  vec3 c;
  if (px.x > uSlideR.x && px.x < uSlideR.z && px.y > uSlideR.y && px.y < uSlideR.w) {
    vec2 su = vec2((px.x - uSlideR.x) / (uSlideR.z - uSlideR.x), 1.0 - (px.y - uSlideR.y) / (uSlideR.w - uSlideR.y));
    c = texture2D(uSlide, su).rgb;
  } else c = texture2D(uUI, vUv).rgb;
  // The chosen answer, tinted in its letter colour once sent.
  float ans = vInfo.y;
  if (ans > 0.001) {
    float li = vInfo.x;
    vec3 lc = li < 0.5 ? uLet0 : li < 1.5 ? uLet1 : li < 2.5 ? uLet2 : uLet3;
    vec4 r = vec4(uRow0.x, uRow0.y + li * uRowStep, uRow0.z, uRow0.w + li * uRowStep);
    vec2 rc = (r.xy + r.zw) * 0.5, rh = (r.zw - r.xy) * 0.5;
    float rd = rbox(px - rc, rh, 16.0);
    float inside = 1.0 - smoothstep(-1.0, 1.0, rd);
    float edge = 1.0 - smoothstep(0.0, 2.5, abs(rd + 1.5));
    c = mix(c, mix(c, lc, 0.34), inside * ans);
    c = mix(c, lc, edge * ans);
  }
  // Passed the pen: a mint frame inside the glass.
  float hi = vInfo.z;
  if (hi > 0.001) { float e = 1.0 - smoothstep(0.0, 0.006, -d); c = mix(c, uMint, e * hi * 0.95); }
  // A faint diagonal reflection on the glass.
  float band = smoothstep(0.0, 0.25, vUv.x * 0.7 + vUv.y - 0.95) * (1.0 - smoothstep(0.25, 0.5, vUv.x * 0.7 + vUv.y - 0.95));
  c = c * uDim + band * 0.025;
  gl_FragColor = vec4(rkInvNeutral(c), 1.0);` + OUT_CHUNKS + `}`;

const CHIP_VS = /* glsl */ `
attribute float aLetter;
varying vec2 vUv; varying float vL;
void main() {
  vUv = uv; vL = aLetter;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`;
const CHIP_FS = INV_NEUTRAL + /* glsl */ `
uniform sampler2D uMap; varying vec2 vUv; varying float vL;
void main() {
  vec4 t = texture2D(uMap, vec2((vUv.x + vL) * 0.25, vUv.y));
  if (t.a < 0.02) discard;
  gl_FragColor = vec4(rkInvNeutral(t.rgb), t.a);` + OUT_CHUNKS + `}`;

const WIRE_VS = /* glsl */ `
attribute float aT; attribute float aSeed;
varying float vT; varying float vSeed;
void main() { vT = aT; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const WIRE_FS = /* glsl */ `
uniform vec3 uColor; uniform float uDraw; uniform float uTime; uniform float uAlpha; uniform float uBase;
varying float vT; varying float vSeed;
void main() {
  float reach = uDraw * 1.25 - vSeed * 0.25;
  if (vT > reach) discard;
  float ph = fract(vT * 1.2 - uTime * 0.45 + vSeed);
  float pulse = exp(-pow((ph - 0.5) / 0.06, 2.0));
  float tip = exp(-pow((vT - reach) / 0.03, 2.0));
  float a = uAlpha * (uBase + 0.85 * pulse + 0.9 * tip) * smoothstep(0.0, 0.04, vT);
  gl_FragColor = vec4(uColor, a);` + OUT_CHUNKS + `}`;

const SPARK_VS = /* glsl */ `
attribute float aSize; attribute float aA;
uniform float uPx; varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPx / max(0.05, -mv.z);
  gl_Position = projectionMatrix * mv; vA = aA;
}`;
const SPARK_FS = /* glsl */ `
uniform vec3 uColor; varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);` + OUT_CHUNKS + `}`;

// ------------------------------------------------------------------- css ---
const CSS = `
.rk-academy{position:relative;color:var(--fg,#eef0f2);font-family:var(--font-body,"Jost","Hind Siliguri",system-ui,sans-serif)}
.rk-academy .stage{position:sticky;top:0;height:100svh;overflow:hidden;contain:strict;background:var(--bg,#0d0f11);touch-action:pan-y pinch-zoom}
.rk-academy canvas.gl,.rk-academy canvas.flat,.rk-academy canvas.fb{position:absolute;inset:0;width:100%;height:100%;display:block}
.rk-academy canvas.gl{opacity:0;transition:opacity .12s linear}
.rk-academy canvas.flat{z-index:6;pointer-events:none}
.rk-academy canvas.fb{display:none}
.rk-academy.rk-mode-2d canvas.fb{display:block}
.rk-academy .copy{position:absolute;inset:0;z-index:3;pointer-events:none}
.rk-academy .scrim{position:absolute;inset:0;opacity:0;transition:opacity .45s ease;background:linear-gradient(90deg,color-mix(in srgb,var(--bg,#0d0f11) 90%,transparent) 0%,color-mix(in srgb,var(--bg,#0d0f11) 70%,transparent) 28%,color-mix(in srgb,var(--bg,#0d0f11) 25%,transparent) 40%,transparent 50%),linear-gradient(0deg,color-mix(in srgb,var(--bg,#0d0f11) 55%,transparent) 0%,transparent 30%)}
.rk-academy .scrim.on{opacity:1}
.rk-academy .beat{position:absolute;left:clamp(16px,5vw,76px);bottom:13svh;width:min(27rem,33vw);opacity:0;visibility:hidden;transform:translate3d(0,10px,0);transition:opacity .4s ease,transform .5s cubic-bezier(.2,.7,.2,1),visibility 0s linear .4s}
@media (min-width:761px) and (min-aspect-ratio:5/4){.rk-academy .beat{top:50%;bottom:auto;translate:0 -50%}} /* beside the 3D, at the middle */
.rk-academy .beat.on{opacity:1;visibility:visible;transform:none;transition:opacity .4s ease,transform .5s cubic-bezier(.2,.7,.2,1),visibility 0s}
.rk-academy h2{margin:0;font-family:var(--font-display,"Jost","Hind Siliguri",system-ui,sans-serif);font-weight:650;font-size:clamp(34px,4vw,60px);line-height:1.02;letter-spacing:-.035em;font-variation-settings:"opsz" 72;text-wrap:balance}
.rk-academy h2 .l2{display:block;margin-top:.3em;font-size:.6em;line-height:1.3;letter-spacing:0;color:var(--muted,#8b939e)}
.rk-academy h2 [lang=bn]{font-family:"Hind Siliguri",var(--font-display,serif);font-weight:700;letter-spacing:0;line-height:1.24}
.rk-academy h2 .l2[lang=bn]{font-weight:600}
.rk-academy h2 .l2[lang=en]{font-weight:500}
.rk-academy h3{margin:0 0 14px;font:600 12.5px/1.3 var(--font-body,system-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--mint-ink,#3ee6b0)}
.rk-academy h3 .l2{margin-left:.7em;letter-spacing:0;text-transform:none;font-size:14px;font-weight:500;color:var(--muted,#8b939e)}
.rk-academy h3 [lang=bn]{letter-spacing:0;text-transform:none;font-size:15px}
.rk-academy .beat p{margin:16px 0 0;font-size:clamp(16px,1.2vw,19px);line-height:1.5;color:var(--fg,#eef0f2);text-wrap:pretty}
.rk-academy [lang=bn]{font-family:"Hind Siliguri",var(--font-body,system-ui);word-break:keep-all}
.rk-academy .beat p[lang=bn]{line-height:1.62}
.rk-academy .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:18px}
.rk-academy .chips span{display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:999px;border:1px solid var(--line,#2a2f35);background:color-mix(in srgb,var(--bg,#0d0f11) 80%,transparent);font:600 13px/1 var(--font-body,system-ui);color:var(--fg,#eef0f2)}
.rk-academy .chips span::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--mint,#20c997)}
.rk-academy .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.rk-academy .dbg{position:absolute;left:8px;top:64px;z-index:9;padding:6px 8px;border-radius:6px;background:rgba(0,0,0,.66);color:#9ef5d2;font:11px/1.4 ui-monospace,monospace;white-space:pre;pointer-events:none}
@media (max-width:760px){
 .rk-academy .beat{left:16px;width:calc(100% - 32px);bottom:max(22px,4svh)}
 .rk-academy h2{font-size:clamp(30px,8.4vw,42px)}
 .rk-academy .beat p{font-size:15.5px;margin-top:12px}
 .rk-academy .chips{display:none}
 .rk-academy .scrim{background:linear-gradient(0deg,color-mix(in srgb,var(--bg,#0d0f11) 92%,transparent) 0%,color-mix(in srgb,var(--bg,#0d0f11) 62%,transparent) 30%,transparent 50%)}
}
@media (prefers-reduced-motion:reduce){
 .rk-academy .beat,.rk-academy .beat.on{transition:opacity .2s,visibility 0s linear .2s}
}
`;

/** Two-language line: the page language first (the English page hides the Bangla twin). */
function bi(o, lang, tag = "span") {
  return lang === "bn" ? `<${tag} lang="bn">${o.bn}</${tag}><${tag} class="l2" lang="en">${o.en}</${tag}>` : `<${tag} lang="en">${o.en}</${tag}><${tag} class="l2" lang="bn">${o.bn}</${tag}>`;
}

function buildDOM(container, lang) {
  container.classList.add("rk-academy");
  const style = document.createElement("style");
  style.textContent = CSS;
  const stage = document.createElement("div");
  stage.className = "stage";
  const T = (o) => (lang === "bn" ? o.bn : o.en);
  const para = (o) => `<p lang="${lang}">${T(o)}</p>`;
  const chips = (arr) => `<div class="chips" aria-hidden="true">${arr.map((c) => `<span lang="${lang}">${T(c)}</span>`).join("")}</div>`;
  stage.innerHTML = `
    <canvas class="gl" aria-hidden="true"></canvas>
    <canvas class="fb" aria-hidden="true"></canvas>
    <canvas class="flat" aria-hidden="true"></canvas>
    <div class="copy">
      <div class="scrim"></div>
      <section class="beat b-a"><h3>${bi(COPY.kick, lang)}</h3><h2>${bi(COPY.a.h, lang)}</h2>${para(COPY.a.p)}
        ${chips([{ en: "Simulations", bn: "সিমুলেশন" }, { en: "Quizzes", bn: "কুইজ" }, { en: "Diagrams you write on", bn: "লেখা যায় এমন ডায়াগ্রাম" }])}
        <p class="sr" lang="${lang}">${T(COPY.alt)}</p></section>
      <section class="beat b-b"><h3>${bi(COPY.b.k, lang)}</h3><h2>${bi(COPY.b.h, lang)}</h2>${para(COPY.b.p)}
        ${chips([{ en: "Slides on every phone", bn: "সব ফোনে স্লাইড" }, { en: "Quiz from the slide", bn: "স্লাইড থেকে কুইজ" }, { en: "Pass the pen", bn: "কলম তুলে দিন" }])}</section>
      <section class="beat b-c"><h3>${bi(COPY.c.k, lang)}</h3><h2>${bi(COPY.c.h, lang)}</h2>${para(COPY.c.p)}
        ${chips([{ en: "One join link", bn: "একটি জয়েন লিংক" }, { en: "Class roster", bn: "শিক্ষার্থীর তালিকা" }, { en: "Quiz results", bn: "কুইজের ফল" }])}</section>
    </div>`;
  container.append(style, stage);
  const q = (s) => stage.querySelector(s);
  return {
    style, stage, gl: q("canvas.gl"), fb: q("canvas.fb"), flat: q("canvas.flat"), scrim: q(".scrim"),
    beats: { a: q(".b-a"), b: q(".b-b"), c: q(".b-c") },
  };
}

// ------------------------------------------------------ the magic pen (3D) ---
// The same pen as chapter 03: a lathed mint barrel with clearcoat, a graphite
// nib and a lit mint ring at the grip, leaning toward the viewer.
function buildPen3D(keep) {
  const g = new THREE.Group();
  const V = (r, y) => new THREE.Vector2(r, y);
  const nib = new THREE.Mesh(keep(new THREE.LatheGeometry([V(0, 0), V(0.006, 0.006), V(0.016, 0.04), V(0.026, 0.09), V(0.036, 0.15), V(0.041, 0.17)], 28)), keep(new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.32, metalness: 0.6 })));
  const barrel = new THREE.Mesh(keep(new THREE.LatheGeometry([V(0.041, 0.17), V(0.05, 0.2), V(0.054, 0.26), V(0.056, 0.9), V(0.058, 1.28), V(0.054, 1.34), V(0.04, 1.37), V(0, 1.38)], 32)), keep(new THREE.MeshPhysicalMaterial({ color: 0x20c997, emissive: 0x20c997, emissiveIntensity: 0.28, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.2 })));
  const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(0.052, 0.009, 8, 32)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 2.6, 1.8), toneMapped: false })));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.215;
  const clip = new THREE.Mesh(keep(new RoundedBoxGeometry(0.03, 0.42, 0.03, 2, 0.012)), keep(new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.25, metalness: 0.9 })));
  clip.position.set(0, 1.05, 0.066);
  const body = new THREE.Group(); body.add(nib, barrel, ring, clip);
  body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.5, 0.42, 0.76).normalize());
  g.add(body);
  for (const m of [nib, barrel, clip]) m.castShadow = true;
  return g;
}

/** The same pen in 2D (tip at x, y; len = projected length). */
function paintPen2D(g, x, y, len, alpha = 1) {
  const r = len * 0.062, ang = -40 * DEG;
  const capsule = (x0, x1, rr2) => { g.beginPath(); g.moveTo(x0, -rr2); g.lineTo(x1 - rr2, -rr2); g.arc(x1 - rr2, 0, rr2, -Math.PI / 2, Math.PI / 2); g.lineTo(x0, rr2); g.closePath(); };
  g.save(); g.globalAlpha = alpha; g.translate(x, y); g.rotate(ang);
  const ng = g.createLinearGradient(0, -r, 0, r); ng.addColorStop(0, "#5c636b"); ng.addColorStop(0.45, "#2b2f34"); ng.addColorStop(1, "#16191c");
  g.fillStyle = ng; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.13, -r * 0.8); g.lineTo(len * 0.13, r * 0.8); g.closePath(); g.fill();
  const bg = g.createLinearGradient(0, -r, 0, r); bg.addColorStop(0, "#63e6be"); bg.addColorStop(0.35, "#20c997"); bg.addColorStop(1, "#087f5b");
  g.fillStyle = bg; capsule(len * 0.125, len, r); g.fill();
  g.fillStyle = "rgba(230,255,247,.75)"; g.fillRect(len * 0.2, -r * 0.55, len * 0.72, Math.max(1, r * 0.22));
  g.shadowColor = "rgba(62,230,176,.9)"; g.shadowBlur = len * 0.08;
  g.fillStyle = "#c3fae8"; g.fillRect(len * 0.155, -r * 1.02, len * 0.022, r * 2.04);
  g.shadowBlur = 0;
  g.fillStyle = "#dfe3e6"; g.fillRect(len * 0.68, -r * 0.95, len * 0.26, r * 0.42);
  g.restore();
}

// ---------------------------------------------------------- the class ---
/** Phones in three gentle arcs in front of the board, each with its answer and timing. */
function buildClass(count) {
  const rows = count >= 32 ? [8, 11, 13] : count >= 28 ? [8, 10, 11] : [6, 8, 9];
  const R = rng(9), list = [];
  const rowZ = [1.72, 1.24, 0.78], rowY = [0.27, 0.49, 0.7], rowS = [0.235, 0.235, 0.228];
  rows.forEach((n, row) => {
    for (let i = 0; i < n; i++) {
      const c = (i - (n - 1) / 2) * rowS[row] + (row === 1 ? 0.06 : 0);
      const e = c / 1.6;
      const x = c, z = rowZ[row] - 0.24 * e * e + (R() - 0.5) * 0.05, y = rowY[row] + 0.1 * e * e + (R() - 0.5) * 0.03;
      list.push({ x, y, z, row, seed: R(), yaw: 0, pitch: -0.1 - R() * 0.06, roll: (R() - 0.5) * 0.12, ans: 0, popP: 0, riseP: 0 });
    }
  });
  // Answers: the class mostly gets it right.
  const N = list.length, ans = [];
  const cnt = QUIZ.weights.map((w) => Math.round(w * N));
  cnt[1] += N - cnt.reduce((a, b) => a + b, 0);
  cnt.forEach((c, i) => { for (let j = 0; j < c; j++) ans.push(i); });
  for (let i = ans.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [ans[i], ans[j]] = [ans[j], ans[i]]; }
  const order = list.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  list.forEach((ph, i) => {
    ph.ans = ans[i];
    ph.popP = B.quiz0 + (B.quiz1 - B.quiz0) * (order.indexOf(i) / N);
    ph.riseP = B.rise0 + 0.05 * (2 - ph.row) / 2 + 0.035 * ph.seed;
  });
  // The student passed the pen: front row, right of centre (Nadia; she answered B).
  const front = list.filter((p) => p.row === 0);
  const pen = list.indexOf(front[Math.min(front.length - 1, Math.floor(front.length / 2) + 1)]);
  list[pen].ans = QUIZ.correct;
  return { list, pen };
}

/** Everything that depends only on p (shared by both renderers). */
function beatState(p, S0, DIVE_END, first, last, list) {
  const doorIn = first ? 0 : 1 - sstep(S0 + 0.002, S0 + 0.022, p);
  const doorOut = last ? 0 : sstep(DIVE_END - 0.026, DIVE_END - 0.004, p);
  const u = clamp((p - B.pen0) / (B.pen1 - B.pen0), 0, 1);
  const wipe = clamp((u - U_ON) / (U_OFF - U_ON), 0, 1);
  const counts = [0, 0, 0, 0];
  let n = 0;
  for (const ph of list) if (p >= ph.popP) { counts[ph.ans]++; n++; }
  return {
    door: Math.max(doorIn, doorOut), u, wipe,
    quizA: sstep(B.quiz0 - 0.03, B.quiz0, p),
    counts, n, N: list.length,
    reveal: sstep(B.quiz1 + 0.004, B.quiz1 + 0.016, p),
    pass: sstep(B.pass0, B.pass1, p) * (1 - sstep(B.passOut, B.passOut + 0.03, p)),
    stroke: sstep(B.stroke0, B.stroke1, p) ** 0.9,
    name: sstep(B.stroke0, B.stroke0 + 0.01, p) * (1 - sstep(B.passOut, B.passOut + 0.02, p)),
    chipsOut: sstep(B.pass0 - 0.012, B.pass0 + 0.006, p),
    dock: easeInOut(sstep(B.dock0, B.dock1, p)),
    wire: sstep(B.wire0, B.wire1, p),
    phonesOn: p > B.rise0 - 0.01,
  };
}

// ----------------------------------------------------------------- mount ---
export function mount(container, opts = {}) {
  const tier = ["high", "mid", "low", "none"].includes(opts.tier) ? opts.tier : "mid";
  const reduce = opts.reduce ?? matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lang = opts.lang === "bn" ? "bn" : "en";
  const seam = opts.seam ?? 40, first = !!opts.first, last = !!opts.last;
  let theme = opts.theme === "light" || opts.theme === "dark" ? opts.theme : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  const qs = new URLSearchParams(location.search);
  const debug = qs.has("debug"), settle = qs.has("settle");
  const phone = matchMedia("(max-width: 760px)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  // Must equal the shell's L for this chapter: [1000, 900] svh before pace.
  const Lsvh = Math.round((phone ? 900 : 1000) * (opts.pace ?? 1));
  const S = seam / (Lsvh - 100);
  const S0 = first ? 0 : S;
  const SEND = last ? 1 : 1 - S;
  const DIVE_END = Math.min(0.97, SEND - 0.004);
  const prevHeight = container.style.height;
  container.style.height = Lsvh + "svh";

  const dom = buildDOM(container, lang);
  const slideSize = tier === "high" ? [1600, 900] : tier === "low" ? [960, 540] : [1280, 720];
  const klass = buildClass(phone || tier === "low" ? 24 : tier === "high" ? 32 : 29);
  const PEN_I = klass.pen;
  let slide = null; // built once fonts are ready

  const L = [];
  const on = (t, type, fn, o) => { t.addEventListener(type, fn, o); L.push([t, type, fn, o]); };
  const timers = new Set();

  const st = {
    alive: true, mode: "init", running: false, inView: true, docVisible: document.visibilityState === "visible",
    p: 0, w: 1, h: 1, portrait: false, firstFrame: false, flatOp: -1, stageOp: -1, forceRender: true,
    clockSent: false, wasInside: false, lastTickRendered: false,
  };
  let frameGL = null, frame2D = null, resizeGL = null, resize2D = null, themeGL = null, theme2D = null, disposeGL = null;
  let applyDpr = null, applyQuality = null;
  let lastNow = performance.now();
  const t0 = performance.now();

  // Frame governor (as in chapter 06): step the pixel ratio down, then bloom off.
  const qKey = "rupok.v2.q." + MOD;
  const gov = { refresh: 0, warm: [], win: 0, slow: 0, good: 0, step: clamp(parseInt(lsGet(qKey) ?? "0", 10) || 0, 0, 3), rises: 0, bloomOff: false };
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
    } else if (gov.slow === 0) {
      if (++gov.good >= 4 && gov.rises < 2 && gov.step > 0) { gov.step--; gov.rises++; gov.good = 0; applyDpr?.(); lsSet(qKey, String(gov.step)); }
    } else gov.good = 0;
    gov.win = gov.slow = 0;
  }

  // ---------------------------------------------------------- scroll map ---
  const snapOK = fine && !reduce && !settle && ScrollTrigger.isTouch !== 1;
  const trigger = ScrollTrigger.create({
    trigger: container, start: "top top", end: "bottom bottom",
    onUpdate: (s) => { st.p = s.progress; wake(); },
    ...(snapOK ? {
      snap: {
        snapTo: (v) => {
          let best = v, bd = 0.028;
          for (const r of RESTS) { const d = Math.abs(r - v); if (d < bd) { bd = d; best = r; } }
          return best;
        },
        duration: { min: 0.3, max: 0.7 }, delay: 0.15, ease: "power2.inOut",
      },
    } : {}),
  });
  st.p = trigger.progress || 0;

  // ------------------------------------------------------------ DOM state ---
  const prev = {};
  const setOn = (key, el, v) => { if (prev[key] !== v) { prev[key] = v; el.classList.toggle("on", v); } };
  function updateDOM() {
    const p = st.p, live = st.mode === "gl" || st.mode === "2d";
    const a = live && p >= CAPS.a[0] && p <= CAPS.a[1];
    const b = live && p >= CAPS.b[0] && p <= CAPS.b[1];
    const c = live && p >= CAPS.c[0] && p <= CAPS.c[1];
    setOn("a", dom.beats.a, a); setOn("b", dom.beats.b, b); setOn("c", dom.beats.c, c);
    setOn("scrim", dom.scrim, a || b || c);
    // The clock: ours while this chapter is on screen. A neighbour that mounts early may send its
    // own; we take the clock back, and hand the neighbour's back when we leave forward.
    const inside = p >= S0 && p <= SEND;
    if (inside !== st.wasInside) {
      st.wasInside = inside; st.clockSent = false;
      if (!inside && p > SEND && foreignClock) sendClock(foreignClock);
      foreignClock = null;
    }
    if (inside && !st.clockSent) { st.clockSent = true; sendClock(CLOCK); }
  }
  let foreignClock = null, asserting = false;
  function sendClock(d) { asserting = true; window.dispatchEvent(new CustomEvent("rupok:clock", { detail: { ...d } })); asserting = false; }
  on(window, "rupok:clock", (e) => {
    const d = e.detail;
    if (asserting || !d || d.chapter === CLOCK.chapter) return;
    if (!st.wasInside) return;
    foreignClock = d;
    st.clockSent = false; wake();
  });

  // ------------------------------------------------------------ the loop ---
  function tick() {
    if (!st.alive) return;
    const now = performance.now();
    const dtMs = Math.min(100, now - lastNow);
    lastNow = now;
    const dt = Math.min(dtMs, 64) / 1000;
    updateFlat();
    let rendered = false;
    if (st.mode === "gl" && frameGL) rendered = frameGL(now, dt);
    else if (st.mode === "2d" && frame2D) rendered = frame2D(now, dt);
    if (rendered && st.lastTickRendered && st.mode === "gl") governor(dtMs);
    st.lastTickRendered = rendered;
    updateDOM();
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

  // The Blank Board on .flat: the incoming and outgoing doors, and the wait for first light.
  function paintFlat() {
    const c = dom.flat, d = Math.min(devicePixelRatio || 1, 2);
    const W = Math.max(1, Math.round(st.w * d)), H = Math.max(1, Math.round(st.h * d));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    paintBoard(c.getContext("2d"), W, H, theme);
  }
  /** Flat opacity: 1 in the seams and before the first frame, with a short crossfade at each door. */
  function updateFlat() {
    const p = st.p;
    let op = 0;
    if (!st.firstFrame) op = 1;
    else {
      if (!first) op = Math.max(op, 1 - clamp((p - S0) / 0.012, 0, 1));
      if (!last) op = Math.max(op, clamp((p - (SEND - 0.012)) / 0.012, 0, 1));
    }
    if (Math.abs(op - st.flatOp) > 0.002) { st.flatOp = op; dom.flat.style.opacity = op.toFixed(3); dom.flat.style.visibility = op <= 0 ? "hidden" : "visible"; }
    const so = !last && p > SEND ? clamp(1 - (p - SEND) / S, 0, 1) : 1;
    if (Math.abs(so - st.stageOp) > 0.002) { st.stageOp = so; dom.stage.style.opacity = so.toFixed(3); }
    return op;
  }

  const ro = new ResizeObserver(([en]) => {
    const r = en.contentRect;
    st.w = Math.max(1, r.width); st.h = Math.max(1, r.height); st.portrait = st.w / st.h < 1;
    paintFlat();
    resizeGL?.(); resize2D?.();
    wake();
  });
  ro.observe(dom.stage);
  {
    const r = dom.stage.getBoundingClientRect();
    st.w = Math.max(1, r.width || innerWidth); st.h = Math.max(1, r.height || innerHeight); st.portrait = st.w / st.h < 1;
  }
  paintFlat();
  updateFlat();

  function setTheme(t) {
    if (t === theme) return;
    theme = t;
    paintFlat();
    slide?.reset();
    if (st.mode === "gl" && themeGL) themeGL(t);
    else if (st.mode === "2d" && theme2D) theme2D(t);
    wake();
  }
  on(window, "rupok:theme", (e) => { const t = e.detail?.theme; if (t === "light" || t === "dark") setTheme(t); });

  function ready() {
    if (st.firstFrame) return;
    st.firstFrame = true;
    updateFlat();
    opts.onReady?.();
    window.dispatchEvent(new CustomEvent("rupok:ready", { detail: { module: MOD } }));
  }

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
    slide = createSlide(slideSize[0], slideSize[1], lang);
    let ok = false;
    if (tier !== "none") {
      try { ok = await initGL(); } catch (err) {
        if (debug) console.warn("[academy] WebGL init failed", err);
        ok = false;
        frameGL = resizeGL = themeGL = applyDpr = applyQuality = null;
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
    } catch { return false; }
    glOrphan = renderer;
    const glc = renderer.getContext();
    let gpu = "";
    try {
      const ext = glc.getExtension("WEBGL_debug_renderer_info");
      gpu = String(ext ? glc.getParameter(ext.UNMASKED_RENDERER_WEBGL) : glc.getParameter(glc.RENDERER));
    } catch {}
    if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) { renderer.dispose(); renderer.forceContextLoss(); return false; }

    const trash = [];
    const keep = (x) => (trash.push(x), x);
    let tornDown = false;
    const low = tier === "low", high = tier === "high";
    const dprNow = () => Math.min(devicePixelRatio || 1, low ? 1.25 : coarse || tier === "mid" ? 1.5 : 2) * DPR_STEPS[gov.step];
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = !low;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.setPixelRatio(dprNow());
    renderer.setSize(st.w, st.h, false);
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    // ----------------------------------------------------------- studio ---
    const scene = new THREE.Scene();
    let mix = theme === "light" ? 1 : 0, mixT = mix;
    const C = (h) => new THREE.Color(h);
    const SC = { fogD: C(STUDIO.dark.fog), fogL: C(STUDIO.light.fog), aD: C(STUDIO.dark.cycA), bD: C(STUDIO.dark.cycB), aL: C(STUDIO.light.cycA), bL: C(STUDIO.light.cycB) };
    const fogCol = new THREE.Color();
    scene.fog = new THREE.Fog(fogCol, 8, 26);
    scene.fog.color = fogCol;
    scene.background = fogCol;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const roomRT = keep(pmrem.fromScene(room, 0.04));
    room.dispose?.();
    const ENV = roomRT.texture;
    const camera = new THREE.PerspectiveCamera(32, st.w / st.h, 0.05, 90);

    // Key (5,800 K) from front-left, rim from behind-right, a cool fill, a pool on the cyc.
    const key = new THREE.DirectionalLight(K5800, 2.4);
    key.position.set(-3.0, CY + 4.8, 4.4);
    key.target.position.set(0, 0.7, 0.6);
    scene.add(key, key.target);
    const rim = new THREE.DirectionalLight("#ffe3cb", 1.5);
    rim.position.set(3.2, CY + 1.6, -2.8);
    rim.target.position.set(0, CY, 0);
    scene.add(rim, rim.target);
    const fill = new THREE.HemisphereLight("#dfe7ef", "#15171a", 0.4);
    scene.add(fill);
    const halo = new THREE.SpotLight("#eef0f2", 30, 0, 36 * DEG, 1, 1.4);
    halo.position.set(0, 0.3, -0.7);
    halo.target.position.set(0, 2.0, -4.6);
    scene.add(halo, halo.target);
    const penLight = new THREE.PointLight(MINT_D, 0, 1.5, 2);
    scene.add(penLight);
    if (!low) {
      key.castShadow = true;
      const ms = high && !phone ? 2048 : 1024;
      key.shadow.mapSize.set(ms, ms);
      const sc = key.shadow.camera;
      sc.left = -3.2; sc.right = 3.2; sc.top = 3.2; sc.bottom = -3.2; sc.near = 0.5; sc.far = 16;
      key.shadow.radius = 10; key.shadow.intensity = 0.6; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    }

    // Cyclorama: floor sweeping up a 3 m cove into the back wall (as chapter 06).
    const cyc = (() => {
      const prof = [], zF = 9, zc = -1.6, R = 3, top = 9;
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
      const m = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, envMap: ENV, envMapIntensity: 0.3 }));
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.renderOrder = -10;
      mesh.userData.t = tt;
      scene.add(mesh);
      return mesh;
    })();
    const tA = new THREE.Color(), tB = new THREE.Color(), tC = new THREE.Color();
    let bloom = null, composer = null;
    function updateStudio() {
      fogCol.copy(SC.fogD).lerp(SC.fogL, mix);
      tA.copy(SC.aD).lerp(SC.aL, mix); tB.copy(SC.bD).lerp(SC.bL, mix);
      const col = cyc.geometry.attributes.color, t = cyc.userData.t, pos = cyc.geometry.attributes.position.array;
      for (let i = 0; i < t.length; i++) {
        tC.copy(tA).lerp(tB, sstep(0.2, 0.62, t[i]));
        const fall = 1 - (1 - mix * 0.75) * (0.55 * sstep(3, 11, Math.abs(pos[i * 3])) + 0.35 * sstep(0.7, 1, t[i]));
        tC.multiplyScalar(fall);
        col.array[i * 3] = tC.r; col.array[i * 3 + 1] = tC.g; col.array[i * 3 + 2] = tC.b;
      }
      col.needsUpdate = true;
      key.intensity = lerp(2.4, 2.0, mix);
      rim.intensity = lerp(1.5, 0.7, mix);
      halo.intensity = lerp(30, 9, mix);
      fill.intensity = lerp(0.4, 0.55, mix);
      if (bloom) { bloom.strength = lerp(0.5, 0.2, mix); bloom.threshold = lerp(1.65, 1.9, mix); }
    }

    const ctex = (canvas) => { const t = keep(new THREE.CanvasTexture(canvas)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t; };
    const contactTex = ctex(contactShadowCanvas());
    const blobMat = keep(new THREE.MeshBasicMaterial({ map: contactTex, color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    const blobGeo = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

    // ------------------------------------------------------ the board ---
    const boardG = new THREE.Group();
    boardG.position.set(0, CY, 0);
    scene.add(boardG);
    const bezelMat = keep(new THREE.MeshPhysicalMaterial({ color: "#1b1e22", roughness: 0.34, metalness: 0.55, clearcoat: 0.7, clearcoatRoughness: 0.18, envMap: ENV, envMapIntensity: 0.9 }));
    const bezel = new THREE.Mesh(keep(new RoundedBoxGeometry(BEZEL[0], BEZEL[1], BEZEL[2], 4, 0.018)), bezelMat);
    bezel.castShadow = false;
    boardG.add(bezel);
    const slideTex = ctex(slide.canvas);
    const screenMat = keep(new THREE.ShaderMaterial({ uniforms: { uMap: { value: slideTex }, uDim: { value: 1 } }, vertexShader: VS_UV, fragmentShader: DISPLAY_FS }));
    const screen = new THREE.Mesh(keep(new THREE.PlaneGeometry(SW, SH)), screenMat);
    screen.position.z = SCREEN_Z;
    boardG.add(screen);
    // Glass: adds the room's reflections on top of the screen (fades out at the doors).
    const glassMat = keep(new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.05, metalness: 1, envMap: ENV, envMapIntensity: 0.35, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
    const glass = new THREE.Mesh(screen.geometry, glassMat);
    glass.position.z = SCREEN_Z + 0.0015;
    glass.renderOrder = 2;
    boardG.add(glass);
    // The Classic toolbar on the screen, under the glass (not on the phones' copy of the slide).
    const tbar = toolbarPlane(THREE, { width: SW, dark: theme === "dark", opts: TB, anisotropy: maxAniso });
    tbar.mesh.position.set(0, -SH / 2, SCREEN_Z + 0.0007);
    boardG.add(tbar.mesh);
    trash.push({ dispose: () => tbar.dispose() });
    // A webcam on the top bezel: this board teaches online.
    const cam = new THREE.Mesh(keep(new RoundedBoxGeometry(0.11, 0.034, 0.05, 3, 0.012)), keep(new THREE.MeshPhysicalMaterial({ color: "#16181b", roughness: 0.3, metalness: 0.4, clearcoat: 1, envMap: ENV })));
    cam.position.set(0, BEZEL[1] / 2 + 0.019, 0.006);
    boardG.add(cam);
    const lens = new THREE.Mesh(keep(new THREE.CircleGeometry(0.009, 24)), keep(new THREE.MeshPhysicalMaterial({ color: "#0b1a24", roughness: 0.05, metalness: 0.2, clearcoat: 1, envMap: ENV, envMapIntensity: 1.5 })));
    lens.position.set(0, BEZEL[1] / 2 + 0.019, 0.0315);
    boardG.add(lens);
    const camDot = new THREE.Mesh(keep(new THREE.CircleGeometry(0.0028, 12)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.6, 1.8), toneMapped: false })));
    camDot.position.set(0.032, BEZEL[1] / 2 + 0.019, 0.0315);
    boardG.add(camDot);
    const boardBlob = new THREE.Mesh(blobGeo, blobMat);
    boardBlob.position.set(0, 0.004, 0.05); boardBlob.scale.set(2.4, 1, 0.7);
    scene.add(boardBlob);
    const boardPt = (ix, iy, out) => out.set((ix / INK_W - 0.5) * SW, CY + (0.5 - iy / INK_H) * SH, SCREEN_Z);

    // ---------------------------------------------------- the stack of pages ---
    const sheetGeo = keep(new THREE.PlaneGeometry(1, 1, 10, 1));
    { const a = sheetGeo.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i); a.setZ(i, 0.06 * x * x); } a.needsUpdate = true; sheetGeo.computeVertexNormals(); }
    const KINDS = ["pdf", "pptx", "pdf", "pdf", "pptx", "pdf", "pptx"];
    const sheets = KINDS.map((kind, i) => {
      const pg = sheetCanvas(kind, i % 3);
      const h = kind === "pdf" ? 0.54 : 0.34, w = h * pg.aspect;
      const m = keep(new THREE.MeshStandardMaterial({ map: ctex(pg.canvas), roughness: 0.86, metalness: 0, side: THREE.DoubleSide, transparent: true, emissive: new THREE.Color(MINT), emissiveIntensity: 0, envMap: ENV, envMapIntensity: 0.25 }));
      const mesh = new THREE.Mesh(sheetGeo, m);
      mesh.castShadow = true;
      const base = new THREE.Vector3(-1.62 + i * 0.085, CY - 0.02 + Math.sin(i * 1.9) * 0.05 - i * 0.012, 0.42 + i * 0.05);
      const rot = new THREE.Euler(-0.03 + Math.sin(i * 2.3) * 0.03, 0.22 - i * 0.02, -0.13 + i * 0.045 + Math.sin(i * 3.1) * 0.03);
      const dest = new THREE.Vector3((-0.62 + i * 0.14) * SW * 0.5, CY + Math.sin(i * 1.3) * 0.12, SCREEN_Z + 0.02);
      scene.add(mesh);
      return { mesh, w, h, base, q0: new THREE.Quaternion().setFromEuler(rot), dest, trig: 0, seed: i * 0.37 };
    });
    const sheetBlob = new THREE.Mesh(blobGeo, keep(blobMat.clone()));
    sheetBlob.position.set(-1.35, 0.004, 0.6); sheetBlob.scale.set(1.0, 1, 0.55);
    scene.add(sheetBlob);

    // ---------------------------------------------------- the magic pen ---
    const pen = buildPen3D(keep);
    pen.scale.setScalar(0.42);
    pen.visible = false;
    scene.add(pen);
    // Path: in over the stack, across it, onto the board's left edge, then along the glass.
    const zOn = SCREEN_Z + 0.012;
    const pathA = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.98, CY + 0.4, 1.12), new THREE.Vector3(-1.82, CY + 0.18, 0.98),
      new THREE.Vector3(-1.45, CY + 0.06, 0.95), new THREE.Vector3(-1.1, CY + 0.12, 0.9),
      new THREE.Vector3(-0.92, CY + 0.2, 0.42), new THREE.Vector3(-SW / 2, CY + 0.18, zOn),
    ], false, "centripetal");
    const pathC = new THREE.CatmullRomCurve3([
      new THREE.Vector3(SW / 2, CY - 0.05, zOn), new THREE.Vector3(SW / 2 + 0.25, CY + 0.2, 0.25), new THREE.Vector3(SW / 2 + 0.6, CY + 0.6, 0.7),
    ], false, "centripetal");
    const penAt = (u, out) => {
      if (u <= U_ON) return pathA.getPointAt(clamp(u / U_ON, 0, 1), out);
      if (u >= U_OFF) return pathC.getPointAt(clamp((u - U_OFF) / (1 - U_OFF), 0, 1), out);
      const f = (u - U_ON) / (U_OFF - U_ON);
      return out.set(lerp(-SW / 2, SW / 2, f), CY + 0.18 - 0.23 * f + 0.06 * Math.sin(f * Math.PI * 3), zOn);
    };
    // Each sheet leaves when the pen passes it.
    { const tmp = new THREE.Vector3(); for (const sh of sheets) { let u = 0; for (; u < U_ON; u += 0.002) { penAt(u, tmp); if (tmp.x > sh.base.x) break; } sh.trig = u; } }
    // Sparks trailing the pen.
    const NSP = low ? 40 : 90;
    const spPos = new Float32Array(NSP * 3), spSize = new Float32Array(NSP), spA = new Float32Array(NSP);
    const spGeo = keep(new THREE.BufferGeometry());
    spGeo.setAttribute("position", new THREE.BufferAttribute(spPos, 3));
    spGeo.setAttribute("aSize", new THREE.BufferAttribute(spSize, 1));
    spGeo.setAttribute("aA", new THREE.BufferAttribute(spA, 1));
    const spU = { uPx: { value: 600 }, uColor: { value: C(MINT_D).multiplyScalar(1.4) } };
    const spMat = keep(new THREE.ShaderMaterial({ uniforms: spU, vertexShader: SPARK_VS, fragmentShader: SPARK_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const sparks = new THREE.Points(spGeo, spMat);
    sparks.frustumCulled = false; sparks.renderOrder = 6;
    scene.add(sparks);
    const spR = rng(41), spSeed = Array.from({ length: NSP }, () => [spR() - 0.5, spR() - 0.5, spR() - 0.5, spR()]);

    // --------------------------------------------------------- the phones ---
    const NPH = klass.list.length;
    const phoneBodyMat = keep(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.6, clearcoat: 1, clearcoatRoughness: 0.12, envMap: ENV, envMapIntensity: 0.5 }));
    const bodies = new THREE.InstancedMesh(keep(new RoundedBoxGeometry(PH.w, PH.h, PH.d, 3, 0.02)), phoneBodyMat, NPH);
    bodies.castShadow = true;
    const BODY_COLS = ["#24282d", "#1e2a36", "#2f3a35", "#3a3f45", "#b9bec5", "#16181b"].map(C);
    klass.list.forEach((ph, i) => bodies.setColorAt(i, BODY_COLS[Math.floor(ph.seed * 997) % BODY_COLS.length]));
    const uiTex = ctex(phoneUICanvas(theme === "dark", lang));
    const scrGeo = keep(new THREE.PlaneGeometry(PH.sw, PH.sh));
    const aInfo = new THREE.InstancedBufferAttribute(new Float32Array(NPH * 4), 4);
    aInfo.setUsage(THREE.DynamicDrawUsage);
    scrGeo.setAttribute("aInfo", aInfo);
    const letCols = (dark) => LCOL.map((k) => C(palOf(dark)[k]));
    const lc0 = letCols(theme === "dark");
    const phU = {
      uSlide: { value: slideTex }, uUI: { value: uiTex },
      uSlideR: { value: new THREE.Vector4(...UI.slide) }, uRow0: { value: new THREE.Vector4(...UI.row(0)) }, uRowStep: { value: 76 },
      uLet0: { value: lc0[0] }, uLet1: { value: lc0[1] }, uLet2: { value: lc0[2] }, uLet3: { value: lc0[3] },
      uMint: { value: C(MINT_D) }, uSize: { value: new THREE.Vector2(PH.sw, PH.sh) }, uDim: { value: 1 },
    };
    const screens = new THREE.InstancedMesh(scrGeo, keep(new THREE.ShaderMaterial({ uniforms: phU, vertexShader: PHONE_VS, fragmentShader: PHONE_FS })), NPH);
    const chipGeo = keep(new THREE.PlaneGeometry(0.072, 0.072));
    const aLetter = new THREE.InstancedBufferAttribute(new Float32Array(klass.list.map((p) => p.ans)), 1);
    chipGeo.setAttribute("aLetter", aLetter);
    const chipTex = ctex(chipAtlas());
    const chips = new THREE.InstancedMesh(chipGeo, keep(new THREE.ShaderMaterial({ uniforms: { uMap: { value: chipTex } }, vertexShader: CHIP_VS, fragmentShader: CHIP_FS, transparent: true, depthWrite: false })), NPH);
    chips.renderOrder = 4;
    const blobs = new THREE.InstancedMesh(blobGeo, keep(blobMat.clone()), NPH);
    blobs.material.opacity = 0.32;
    for (const m of [bodies, screens, chips, blobs]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }
    // The pen-holder's glow frame and name tag.
    const glowShape = new THREE.Shape();
    { const w = PH.w / 2 + 0.018, h = PH.h / 2 + 0.018, r = 0.04, iw = PH.w / 2 + 0.004, ih = PH.h / 2 + 0.004, ir = 0.026;
      const rp = (s, w2, h2, r2) => { s.moveTo(-w2 + r2, -h2); s.lineTo(w2 - r2, -h2); s.quadraticCurveTo(w2, -h2, w2, -h2 + r2); s.lineTo(w2, h2 - r2); s.quadraticCurveTo(w2, h2, w2 - r2, h2); s.lineTo(-w2 + r2, h2); s.quadraticCurveTo(-w2, h2, -w2, h2 - r2); s.lineTo(-w2, -h2 + r2); s.quadraticCurveTo(-w2, -h2, -w2 + r2, -h2); };
      rp(glowShape, w, h, r); const hole = new THREE.Path(); rp(hole, iw, ih, ir); glowShape.holes.push(hole); }
    const glowMat = keep(new THREE.MeshBasicMaterial({ color: C(MINT_D).multiplyScalar(2.2), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    const glow = new THREE.Mesh(keep(new THREE.ShapeGeometry(glowShape, 6)), glowMat);
    glow.visible = false; glow.renderOrder = 3;
    scene.add(glow);
    const tagMat = keep(new THREE.MeshBasicMaterial({ map: ctex(labelCanvas(lang)), transparent: true, depthWrite: false, toneMapped: false }));
    const tag = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.42, 0.42 * 112 / 512)), tagMat);
    tag.visible = false; tag.renderOrder = 5;
    scene.add(tag);

    // ------------------------------------------------------ the panel ---
    const panelG = new THREE.Group();
    scene.add(panelG);
    const panelBody = new THREE.Mesh(keep(new RoundedBoxGeometry(PANEL.w, PANEL.h, PANEL.d, 4, 0.026)), bezelMat);
    panelBody.castShadow = true;
    panelG.add(panelBody);
    const pnlScale = tier === "high" ? 1.2 : tier === "low" ? 0.8 : 1;
    const panelCv = makeCanvas(PNL_W * pnlScale, PNL_H * pnlScale);
    const panelTex = ctex(panelCv);
    const panelScr = new THREE.Mesh(keep(new THREE.PlaneGeometry(PANEL.sw, PANEL.sh)), keep(new THREE.ShaderMaterial({ uniforms: { uMap: { value: panelTex }, uDim: { value: 1 } }, vertexShader: VS_UV, fragmentShader: DISPLAY_FS })));
    panelScr.position.z = PANEL.d / 2 + 0.0008;
    panelG.add(panelScr);
    const panelGlass = new THREE.Mesh(panelScr.geometry, glassMat);
    panelGlass.position.z = PANEL.d / 2 + 0.002; panelGlass.renderOrder = 2;
    panelG.add(panelGlass);
    const panelBlob = new THREE.Mesh(blobGeo, keep(blobMat.clone()));
    panelBlob.scale.set(0.9, 1, 0.4);
    scene.add(panelBlob);
    panelG.visible = panelBlob.visible = false;

    // ------------------------------------------------------ the wires ---
    const SEG = 22;
    const wPos = new Float32Array(NPH * SEG * 2 * 3), wT = new Float32Array(NPH * SEG * 2), wS = new Float32Array(NPH * SEG * 2);
    const wGeo = keep(new THREE.BufferGeometry());
    wGeo.setAttribute("position", new THREE.BufferAttribute(wPos, 3).setUsage(THREE.DynamicDrawUsage));
    wGeo.setAttribute("aT", new THREE.BufferAttribute(wT, 1));
    wGeo.setAttribute("aSeed", new THREE.BufferAttribute(wS, 1));
    const wSeedR = rng(5);
    for (let i = 0; i < NPH; i++) {
      const sd = wSeedR();
      for (let s = 0; s < SEG; s++) { const o = (i * SEG + s) * 2; wT[o] = s / SEG; wT[o + 1] = (s + 1) / SEG; wS[o] = wS[o + 1] = sd; }
    }
    const wireU = { uColor: { value: C(MINT_D) }, uDraw: { value: 0 }, uTime: { value: 0 }, uAlpha: { value: 1 }, uBase: { value: 0.2 } };
    const wireMat = keep(new THREE.ShaderMaterial({ uniforms: wireU, vertexShader: WIRE_VS, fragmentShader: WIRE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const wires = new THREE.LineSegments(wGeo, wireMat);
    wires.frustumCulled = false; wires.renderOrder = 5; wires.visible = false;
    scene.add(wires);
    // The pen beam: from Nadia's phone to her stroke on the board.
    const bPos = new Float32Array(SEG * 2 * 3), bT = new Float32Array(SEG * 2), bS = new Float32Array(SEG * 2);
    for (let s = 0; s < SEG; s++) { bT[s * 2] = s / SEG; bT[s * 2 + 1] = (s + 1) / SEG; }
    const bGeo = keep(new THREE.BufferGeometry());
    bGeo.setAttribute("position", new THREE.BufferAttribute(bPos, 3).setUsage(THREE.DynamicDrawUsage));
    bGeo.setAttribute("aT", new THREE.BufferAttribute(bT, 1));
    bGeo.setAttribute("aSeed", new THREE.BufferAttribute(bS, 1));
    const beamU = { uColor: { value: C("#ff8787") }, uDraw: { value: 0 }, uTime: { value: 0 }, uAlpha: { value: 1 }, uBase: { value: 0.45 } };
    const beamMat = keep(new THREE.ShaderMaterial({ uniforms: beamU, vertexShader: WIRE_VS, fragmentShader: WIRE_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const beam = new THREE.LineSegments(bGeo, beamMat);
    beam.frustumCulled = false; beam.renderOrder = 5; beam.visible = false;
    scene.add(beam);

    // --------------------------------------------------------------- post ---
    if (!low) {
      const d = dprNow();
      const rt = new THREE.WebGLRenderTarget(Math.round(st.w * d), Math.round(st.h * d), { type: THREE.HalfFloatType, samples: high ? 4 : 0 });
      composer = new EffectComposer(renderer, rt);
      composer.setPixelRatio(d);
      composer.setSize(st.w, st.h);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(st.w / 2, st.h / 2), 0.55, 0.4, 1.02);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    }
    updateStudio();

    function lookOf(dark) {
      const bl = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      for (const m of [wireMat, beamMat, spMat]) { m.blending = bl; m.needsUpdate = true; }
      wireU.uColor.value.set(dark ? MINT_D : MINT_L);
      beamU.uColor.value.set(dark ? "#ff8787" : "#e03131");
      spU.uColor.value.set(dark ? MINT_D : MINT_L).multiplyScalar(dark ? 1.4 : 1);
      glassMat.envMapIntensity = dark ? 0.35 : 0.18;
      blobMat.opacity = dark ? 0.5 : 0.28;
      blobs.material.opacity = dark ? 0.36 : 0.2;
      sheetBlob.material.opacity = dark ? 0.4 : 0.22;
      panelBlob.material.opacity = dark ? 0.45 : 0.24;
      const lc = letCols(dark);
      phU.uLet0.value.copy(lc[0]); phU.uLet1.value.copy(lc[1]); phU.uLet2.value.copy(lc[2]); phU.uLet3.value.copy(lc[3]);
      phU.uMint.value.set(dark ? MINT_D : MINT_L);
      glowMat.color.set(dark ? MINT_D : MINT_L).multiplyScalar(dark ? 2.2 : 1);
      glowMat.blending = bl; glowMat.needsUpdate = true;
    }
    lookOf(theme === "dark");

    // ------------------------------------------------------------- poses ---
    // A pose looks at a target from (az, el), far enough to fit a w × h subject
    // in a share of the frame; ox/oy slide the subject right/up (setViewOffset),
    // so in landscape the copy owns the left and the subject sits right of it.
    const P = {};
    const mk = (t, az, el, d, ox = 0, oy = 0) => ({ tx: t[0], ty: t[1], tz: t[2], az, el, ld: Math.log(d), ox, oy });
    const FIELDS = ["tx", "ty", "tz", "az", "el", "ld", "ox", "oy"];
    let vf = 32;
    function computePoses() {
      const a = st.w / st.h, portrait = a < 1;
      vf = a >= 1 ? 32 : Math.min(72, (2 * Math.atan(Math.tan(24 * DEG) / a)) / DEG);
      const th = Math.tan((vf * DEG) / 2), tw = th * a;
      const fit = (w, h, fw, fh) => Math.max(w / fw / (2 * tw), h / fh / (2 * th));
      const cover = Math.min(SW / (2 * tw), SH / (2 * th)) * 0.985;
      P.cover = mk([0, CY, SCREEN_Z], 0, 0, cover);
      if (!portrait) {
        const OX = 0.17;
        P.stack = mk([-0.42, CY - 0.03, 0.35], 8, 4, fit(2.55, 1.2, 0.6, 0.72), OX, 0.02);
        P.live = mk([0, CY - 0.01, 0], 5, 2, fit(1.86, 1.06, 0.6, 0.8), OX, 0.01);
        P.klass = mk([0.04, 1.0, 0.72], 7, 11, fit(3.5, 1.85, 0.54, 0.8), 0.2, 0.02);
        P.pen = mk([0.16, 1.0, 0.8], 3, 9, fit(3.45, 1.75, 0.54, 0.8), 0.2, 0.02);
        P.lms = mk([0.4, 1.08, 0.55], -7, 9, fit(3.85, 1.95, 0.55, 0.8), 0.2, 0.02);
      } else {
        const OY = 0.13;
        P.stack = mk([-0.5, CY - 0.03, 0.4], 8, 4, fit(2.75, 1.2, 0.97, 0.5), 0, OY);
        P.live = mk([0, CY, 0], 4, 2, fit(1.8, 1.0, 0.98, 0.5), 0, OY);
        P.klass = mk([0.0, 1.0, 0.8], 6, 12, fit(3.1, 1.9, 0.96, 0.56), 0, OY);
        P.pen = mk([0.3, 1.0, 0.9], 3, 9, fit(1.9, 1.3, 0.96, 0.52), 0, OY);
        P.lms = mk([0.32, 1.08, 0.5], -9, 9, fit(2.85, 1.7, 0.97, 0.58), 0, OY);
      }
    }
    computePoses();
    const SEQ = [
      first ? [0, "live", null] : [S0, "cover", null],
      [0.11, "stack", easeInOut], [0.215, "stack", null], [0.315, "live", easeInOut], [0.39, "live", null],
      [0.475, "klass", easeInOut], [0.572, "klass", null], [0.612, "pen", easeInOut], [0.676, "pen", null],
      [0.75, "lms", easeInOut], [B.dive0, "lms", null],
      last ? [DIVE_END, "lms", null] : [DIVE_END, "cover", (t) => t * t * (3 - 2 * t)],
    ];
    const cur = mk([0, 0, 0], 0, 0, 1), tgt = mk([0, 0, 0], 0, 0, 1);
    function setPose(out, a, b, t) { for (const f of FIELDS) out[f] = a[f] + (b[f] - a[f]) * t; }
    function poseAt(p, out) {
      if (p <= SEQ[0][0]) return setPose(out, P[SEQ[0][1]], P[SEQ[0][1]], 0);
      for (let i = 1; i < SEQ.length; i++) {
        const s1 = SEQ[i];
        if (p <= s1[0]) {
          const s0 = SEQ[i - 1];
          const t = s1[2] ? s1[2](clamp((p - s0[0]) / (s1[0] - s0[0]), 0, 1)) : 1;
          return setPose(out, P[s0[1]], P[s1[1]], t);
        }
      }
      const end = P[SEQ[SEQ.length - 1][1]];
      setPose(out, end, end, 0);
    }
    let snapPose = true;
    function chase(dt) {
      if (snapPose || reduce || settle) { setPose(cur, tgt, tgt, 0); snapPose = false; return 0; }
      const k = 1 - Math.exp(-dt / 0.2);
      let m = 0;
      for (const f of FIELDS) { cur[f] += (tgt[f] - cur[f]) * k; m = Math.max(m, Math.abs(tgt[f] - cur[f])); }
      return m;
    }
    const eye = new THREE.Vector3(), look = new THREE.Vector3();
    let lastVO = "";
    function applyCamera() {
      const d = Math.exp(cur.ld), az = cur.az * DEG, el = cur.el * DEG;
      look.set(cur.tx, cur.ty, cur.tz);
      eye.set(look.x + d * Math.sin(az) * Math.cos(el), look.y + d * Math.sin(el), look.z + d * Math.cos(az) * Math.cos(el));
      camera.position.copy(eye);
      camera.lookAt(look);
      const vo = `${st.w}|${st.h}|${cur.ox.toFixed(4)}|${cur.oy.toFixed(4)}|${vf}`;
      if (vo !== lastVO) {
        lastVO = vo;
        camera.fov = vf; camera.aspect = st.w / st.h;
        camera.setViewOffset(st.w, st.h, -cur.ox * st.w, cur.oy * st.h, st.w, st.h);
      }
    }

    // ---------------------------------------------------------- resizing ---
    resizeGL = () => {
      const d = dprNow();
      renderer.setPixelRatio(d);
      renderer.setSize(st.w, st.h, false);
      if (composer) { composer.setPixelRatio(d); composer.setSize(st.w, st.h); }
      computePoses();
      lastVO = "";
      spU.uPx.value = (st.h * d * 0.5) / Math.tan((vf * DEG) / 2);
      st.forceRender = true;
    };
    applyDpr = () => resizeGL();
    applyQuality = () => { if (bloom) bloom.enabled = !gov.bloomOff; st.forceRender = true; };

    // ------------------------------------------------------------- theme ---
    function applyTheme() {
      const dark = theme === "dark";
      uiTex.image = phoneUICanvas(dark, lang); uiTex.needsUpdate = true;
      lookOf(dark);
      mixT = dark ? 0 : 1;
      slideSig = ""; panelSig = "";
    }
    themeGL = () => {
      applyTheme();
      if (reduce || settle) { mix = mixT; updateStudio(); }
      st.forceRender = true;
    };

    // ------------------------------------------------------- frame state ---
    let slideSig = "", slideT = 0, panelSig = "", panelT = 0, lastShadow = 0, debugT = 0;
    const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), e3 = new THREE.Euler(0, 0, 0, "YXZ");
    const v3 = new THREE.Vector3(), w3 = new THREE.Vector3(), up = new THREE.Vector3(), penP = new THREE.Vector3(), tmp = new THREE.Vector3(), QI = new THREE.Quaternion();
    const phPos = klass.list.map(() => new THREE.Vector3()), phQ = klass.list.map(() => new THREE.Quaternion()), phS = new Float32Array(NPH);
    const VIEW = new THREE.Vector3(0.25, 1.5, 7.5);
    for (const ph of klass.list) ph.yaw = Math.atan2(VIEW.x - ph.x, VIEW.z - ph.z);
    const strokeAt = boardPt(883, 694, new THREE.Vector3());
    const port = new THREE.Vector3();
    const dbg = debug ? Object.assign(document.createElement("div"), { className: "dbg" }) : null;
    if (dbg) dom.stage.append(dbg);

    frameGL = (now, dt) => {
      const p = st.p, tm = reduce ? 0 : (now - t0) / 1000, dark = theme === "dark";
      const flatOp = st.flatOp;
      // Theme crossfade.
      let mixMoving = false;
      if (mix !== mixT) { mix = Math.abs(mixT - mix) < 0.003 ? mixT : damp(mix, mixT, 0.16, dt); updateStudio(); mixMoving = true; }
      // Camera.
      poseAt(p, tgt);
      const moving = chase(dt) > 1e-4;
      applyCamera();
      const bs = beatState(p, S0, DIVE_END, first, last, klass.list);
      tbar.set({ dark, alpha: tbAlpha(bs) });

      // ------------------------------------------------ the slide ---
      const liveVis = bs.wipe > 0 && bs.door < 1;
      const angle = reduce ? 45 : lerp(45 + 17 * Math.sin(tm * 0.55), 45, bs.quizA);
      const sig = `${dark}|${bs.door.toFixed(3)}|${bs.wipe.toFixed(4)}|${bs.n}|${bs.reveal.toFixed(2)}|${bs.stroke.toFixed(3)}|${bs.name.toFixed(2)}|${angle.toFixed(1)}`;
      const simTick = liveVis && !reduce && now - slideT > (high ? 33 : 45);
      let slideUp = false;
      if (sig !== slideSig || simTick) {
        slideSig = sig; slideT = now;
        slide.draw({ dark, door: bs.door, wipe: bs.wipe, t: tm, still: reduce, angle, quiz: bs.quizA, counts: bs.counts, n: bs.n, N: bs.N, reveal: bs.reveal, stroke: bs.stroke, name: bs.name });
        slideTex.needsUpdate = true; slideUp = true;
      }
      glassMat.opacity = 1 - bs.door;

      // ------------------------------------------------ pages + pen ---
      const stackOn = p > S0 - 0.001 && p < B.pen1 + 0.01;
      for (const sh of sheets) {
        const f = clamp((bs.u - sh.trig) / 0.24, 0, 1), e = easeInOut(f);
        const m = sh.mesh;
        m.visible = stackOn && f < 0.999;
        if (!m.visible) continue;
        const bob = reduce ? 0 : 0.012 * Math.sin(tm * 0.8 + sh.seed * 9);
        p3.copy(sh.base).lerp(sh.dest, e);
        p3.y += bob * (1 - e) + Math.sin(e * Math.PI) * 0.18;
        p3.z += Math.sin(e * Math.PI) * 0.25;
        m.position.copy(p3);
        q4.copy(sh.q0).slerp(QI, e);
        m.quaternion.copy(q4);
        const sc = lerp(1, 0.16, e);
        m.scale.set(sh.w * sc, sh.h * sc, 1);
        m.material.opacity = 1 - sstep(0.6, 1, f);
        m.material.emissiveIntensity = Math.sin(f * Math.PI) * (dark ? 0.22 : 0.12);
        m.material.color.setScalar(lerp(dark ? 0.8 : 0.9, 1, e));
      }
      sheetBlob.visible = stackOn && bs.u < 0.4;
      sheetBlob.material.opacity = (dark ? 0.4 : 0.22) * (1 - sstep(0.15, 0.4, bs.u));
      const penVis = sstep(B.pen0 - 0.012, B.pen0 + 0.004, p) * (1 - sstep(B.pen1, B.pen1 + 0.012, p));
      pen.visible = penVis > 0.01;
      if (pen.visible) {
        penAt(bs.u, penP);
        pen.position.copy(penP);
        pen.scale.setScalar(0.42 * (0.6 + 0.4 * penVis));
        penLight.position.copy(penP).add(v3.set(0.05, 0.1, 0.12));
      }
      penLight.intensity = penVis * (dark ? 0.45 : 0.25);
      // Sparks: emitted along the path behind the pen, a pure function of u.
      sparks.visible = penVis > 0.01 && !reduce;
      if (sparks.visible) {
        for (let i = 0; i < NSP; i++) {
          const ui = (i / NSP) * 0.98, age = (bs.u - ui) / 0.1, sd = spSeed[i];
          if (age < 0 || age > 1) { spA[i] = 0; spSize[i] = 0; continue; }
          penAt(ui, tmp);
          spPos[i * 3] = tmp.x + sd[0] * 0.09 * (0.3 + age);
          spPos[i * 3 + 1] = tmp.y + sd[1] * 0.09 * (0.3 + age) - 0.05 * age * age + 0.03 * Math.sin(tm * 3 + sd[3] * 6);
          spPos[i * 3 + 2] = tmp.z + Math.abs(sd[2]) * 0.06 * (0.3 + age) + 0.01;
          spSize[i] = 0.012 + 0.016 * sd[3];
          spA[i] = (1 - age) * (0.5 + 0.5 * sd[3]) * penVis;
        }
        spGeo.attributes.position.needsUpdate = spGeo.attributes.aSize.needsUpdate = spGeo.attributes.aA.needsUpdate = true;
      }

      // ------------------------------------------------ the phones ---
      const phonesOn = bs.phonesOn && p < DIVE_END + 0.01;
      bodies.visible = screens.visible = chips.visible = blobs.visible = phonesOn;
      if (phonesOn) {
        const sink = sstep(B.dive0, DIVE_END - 0.02, p);
        for (let i = 0; i < NPH; i++) {
          const ph = klass.list[i];
          const r = backOut(sstep(ph.riseP, ph.riseP + 0.05, p)) * (1 - sink);
          const isPen = i === PEN_I, pass = isPen ? bs.pass : 0;
          const bob = reduce ? 0 : 0.014 * Math.sin(tm * 0.9 + ph.seed * 6.28);
          const pos = phPos[i].set(ph.x, ph.y - 0.9 * (1 - r) + bob * r, ph.z + 0.25 * (1 - r));
          pos.y += 0.12 * pass; pos.z += 0.24 * pass;
          e3.set(ph.pitch + (1 - r) * 0.7 - 0.12 * pass, ph.yaw, ph.roll * (1 - pass) + (reduce ? 0 : 0.025 * Math.sin(tm * 0.7 + ph.seed * 11)));
          phQ[i].setFromEuler(e3);
          const sc = r <= 0.001 ? 0 : Math.max(0.001, r) * (1 + 0.24 * pass);
          phS[i] = sc;
          m4.compose(pos, phQ[i], s3.setScalar(sc));
          bodies.setMatrixAt(i, m4);
          v3.set(0, 0, PH.d / 2 + 0.0006).multiplyScalar(sc).applyQuaternion(phQ[i]).add(pos);
          m4.compose(v3, phQ[i], s3.setScalar(sc));
          screens.setMatrixAt(i, m4);
          // Chips pop above the phone as the answer arrives.
          const pop = backOut(sstep(ph.popP, ph.popP + 0.012, p)) * (1 - bs.chipsOut) * (sc > 0 ? 1 : 0);
          up.set(0, PH.h / 2 + 0.055, 0.02).multiplyScalar(sc).applyQuaternion(phQ[i]).add(pos);
          m4.compose(up, phQ[i], s3.setScalar(Math.max(0.0001, pop * sc)));
          chips.setMatrixAt(i, m4);
          // Contact blob on the floor.
          const hgt = Math.max(0.05, pos.y);
          m4.compose(w3.set(pos.x, 0.004, pos.z), q4.identity(), s3.set(0.3 * (0.7 + hgt * 0.5) * sc, 1, 0.16 * (0.7 + hgt * 0.5) * sc));
          blobs.setMatrixAt(i, m4);
          aInfo.setXYZW(i, ph.ans, sstep(ph.popP, ph.popP + 0.006, p), pass, ph.seed);
        }
        bodies.instanceMatrix.needsUpdate = screens.instanceMatrix.needsUpdate = chips.instanceMatrix.needsUpdate = blobs.instanceMatrix.needsUpdate = true;
        aInfo.needsUpdate = true;
        // Nadia: glow frame and tag.
        const pass = bs.pass;
        glow.visible = tag.visible = pass > 0.01 && phS[PEN_I] > 0;
        if (glow.visible) {
          const pq = phQ[PEN_I], pp = phPos[PEN_I], sc = phS[PEN_I];
          glow.position.copy(v3.set(0, 0, -0.002).multiplyScalar(sc).applyQuaternion(pq).add(pp));
          glow.quaternion.copy(pq); glow.scale.setScalar(sc);
          glowMat.opacity = pass * (0.75 + (reduce ? 0.25 : 0.25 * Math.sin(tm * 4)));
          tag.position.copy(v3.set(0, PH.h / 2 + 0.085, 0.03).multiplyScalar(sc).applyQuaternion(pq).add(pp));
          tag.quaternion.copy(pq); tag.scale.setScalar(backOut(clamp(pass * 1.2, 0, 1)) * sc);
        }
        // The pen beam: phone top → stroke on the board.
        const beamOn = bs.pass > 0.01;
        beam.visible = beamOn;
        if (beamOn) {
          const pq = phQ[PEN_I], pp = phPos[PEN_I];
          v3.set(0, PH.h / 2, 0.01).multiplyScalar(phS[PEN_I]).applyQuaternion(pq).add(pp);
          w3.copy(v3).lerp(strokeAt, 0.5); w3.y += 0.42; w3.z += 0.2;
          for (let s = 0; s <= SEG; s++) {
            const t = s / SEG, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
            const x = a * v3.x + b * w3.x + c * strokeAt.x, y = a * v3.y + b * w3.y + c * strokeAt.y, z = a * v3.z + b * w3.z + c * (strokeAt.z + 0.01);
            if (s < SEG) { bPos[s * 6] = x; bPos[s * 6 + 1] = y; bPos[s * 6 + 2] = z; }
            if (s > 0) { bPos[(s - 1) * 6 + 3] = x; bPos[(s - 1) * 6 + 4] = y; bPos[(s - 1) * 6 + 5] = z; }
          }
          bGeo.attributes.position.needsUpdate = true;
          beamU.uDraw.value = sstep(B.pass0, B.stroke0 + 0.012, p);
          beamU.uAlpha.value = bs.pass * (1 - 0.5 * sstep(B.stroke1, B.stroke1 + 0.02, p));
          beamU.uTime.value = tm;
        }
      } else { glow.visible = tag.visible = beam.visible = false; }

      // ------------------------------------------------ the panel ---
      const dockOn = bs.dock > 0.001 && p < DIVE_END + 0.01;
      panelG.visible = panelBlob.visible = dockOn;
      if (dockOn) {
        const e = bs.dock;
        panelG.position.set(lerp(2.9, PANEL.x, e), lerp(PANEL.y + 0.12, PANEL.y, e), lerp(1.0, PANEL.z, e));
        panelG.rotation.set(0, lerp(-1.05, PANEL.yaw, e), 0);
        panelG.updateMatrixWorld();
        panelBlob.position.set(panelG.position.x, 0.004, panelG.position.z + 0.04);
        // Repaint when what it shows changes, and refresh the board thumbnail a few times a second.
        const answered = STUDENTS.map((_, i) => { const ph = klass.list[(i * 5 + 3) % NPH]; return p >= ph.popP ? ph.ans : -1; });
        const psig = `${dark}|${answered.join("")}|${bs.pass > 0.5 || (p > B.pass0 && p < B.passOut)}|${bs.wire > 0.5}`;
        if (psig !== panelSig || (!reduce && now - panelT > 220 && slideUp)) {
          panelSig = psig; panelT = now;
          paintPanel(panelCv.getContext("2d"), panelCv.width, panelCv.height, { dark, N: NPH, answered, pen: p > B.pass0 && p < B.passOut + 0.03 ? 1 : 0, link: bs.wire }, lang, slide.canvas);
          panelTex.needsUpdate = true;
        }
      }
      // Wires: panel port → each phone's top.
      const wiresOn = dockOn && phonesOn && bs.wire > 0.001;
      wires.visible = wiresOn;
      if (wiresOn) {
        for (let i = 0; i < NPH; i++) {
          port.set(-PANEL.w / 2 + 0.05, -PANEL.h / 2 + 0.07 + 0.12 * (i / NPH), PANEL.d / 2).applyMatrix4(panelG.matrixWorld);
          v3.set(0, PH.h / 2, 0).multiplyScalar(phS[i]).applyQuaternion(phQ[i]).add(phPos[i]);
          w3.copy(port).lerp(v3, 0.5); w3.y = Math.min(port.y, v3.y) - 0.04 - 0.12 * klass.list[i].seed; w3.z += 0.4;
          const o = i * SEG * 6;
          for (let s = 0; s <= SEG; s++) {
            const t = s / SEG, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
            const x = a * port.x + b * w3.x + c * v3.x, y = a * port.y + b * w3.y + c * v3.y, z = a * port.z + b * w3.z + c * v3.z;
            if (s < SEG) { wPos[o + s * 6] = x; wPos[o + s * 6 + 1] = y; wPos[o + s * 6 + 2] = z; }
            if (s > 0) { wPos[o + (s - 1) * 6 + 3] = x; wPos[o + (s - 1) * 6 + 4] = y; wPos[o + (s - 1) * 6 + 5] = z; }
          }
        }
        wGeo.attributes.position.needsUpdate = true;
        wireU.uDraw.value = bs.wire;
        wireU.uTime.value = tm;
        wireU.uAlpha.value = (dark ? 0.75 : 0.9) * (1 - sstep(B.dive0, B.dive0 + 0.04, p));
        wireU.uBase.value = dark ? 0.14 : 0.26;
      }

      // ------------------------------------------------ shadows + render ---
      const animating = !reduce && (phonesOn || stackOn || wiresOn);
      if (renderer.shadowMap.enabled && (animating || moving || st.forceRender) && now - lastShadow > (high ? 33 : 66)) {
        lastShadow = now; renderer.shadowMap.needsUpdate = true;
      }
      // Behind the opaque door there is nothing to see; render only while it lets light through.
      const covered = flatOp >= 0.999 && st.firstFrame;
      const anim = moving || st.forceRender || slideUp || mixMoving || animating || pen.visible || renderer.shadowMap.needsUpdate;
      if (!anim || covered) return false;
      if (composer) composer.render(dt); else renderer.render(scene, camera);
      st.forceRender = false;
      if (!st.firstFrame) { dom.gl.style.opacity = "1"; ready(); }
      if (dbg && now - debugT > 500) {
        debugT = now;
        dbg.textContent = `${MOD} · ${tier} · dpr ${renderer.getPixelRatio().toFixed(2)} (step ${gov.step})${gov.bloomOff ? " · bloom off" : ""}\ncalls ${renderer.info.render.calls} · tris ${renderer.info.render.triangles}\np ${p.toFixed(3)} · u ${bs.u.toFixed(2)} · wipe ${bs.wipe.toFixed(2)} · n ${bs.n}/${bs.N}`;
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

    // ------------------------------------------------------- warm start ---
    renderer.initTexture(slideTex); renderer.initTexture(uiTex);
    const hiddenObjs = [];
    scene.traverse((o) => { if (!o.visible) { hiddenObjs.push(o); o.visible = true; } });
    let compiling = null;
    try {
      if (composer) renderer.setRenderTarget(composer.readBuffer);
      compiling = renderer.compileAsync(scene, camera);
    } catch {}
    renderer.setRenderTarget(null);
    const aborted = new Promise((r) => { abortInit = r; });
    try { await Promise.race([compiling, aborted]); } catch {}
    abortInit = null;
    for (const o of hiddenObjs) o.visible = false;
    if (!st.alive) { teardown(); return true; }
    // The theme may have changed while the shaders compiled.
    if ((theme === "light" ? 1 : 0) !== mixT) applyTheme();
    mix = mixT; updateStudio();

    function teardown() {
      if (tornDown) return;
      tornDown = true;
      dom.gl.removeEventListener("webglcontextlost", onLost, false);
      frameGL = null; resizeGL = null; themeGL = null; applyDpr = null; applyQuality = null;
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

  // ======================================================= 2D fallback ===
  // No WebGL (or software GL, or a lost context): the same scroll map and copy,
  // drawn flat on one canvas from the same painters.
  function init2D() {
    if (!st.alive || !slide) return;
    st.mode = "2d";
    container.classList.add("rk-mode-2d");
    const c = dom.fb, g = c.getContext("2d");
    let d = 1, slideSig = "", slideT = 0, panelSig = "";
    const panelCv = makeCanvas(PNL_W * 0.8, PNL_H * 0.8);
    let ui = phoneUICanvas(theme === "dark", lang);
    const chipsCv = chipAtlas();
    resize2D = () => {
      d = Math.min(devicePixelRatio || 1, 2);
      c.width = Math.round(st.w * d); c.height = Math.round(st.h * d);
      st.forceRender = true;
    };
    theme2D = () => { ui = phoneUICanvas(theme === "dark", lang); slideSig = panelSig = ""; st.forceRender = true; };
    const list = klass.list;
    frame2D = (now) => {
      const p = st.p, dark = theme === "dark", tm = reduce ? 0 : (now - t0) / 1000;
      const bs = beatState(p, S0, DIVE_END, first, last, list);
      const angle = reduce ? 45 : lerp(45 + 17 * Math.sin(tm * 0.55), 45, bs.quizA);
      const sig = `${dark}|${bs.door.toFixed(3)}|${bs.wipe.toFixed(4)}|${bs.n}|${bs.reveal.toFixed(2)}|${bs.stroke.toFixed(3)}|${bs.name.toFixed(2)}|${angle.toFixed(1)}`;
      const liveVis = bs.wipe > 0 && bs.door < 1;
      let up = false;
      if (sig !== slideSig || (liveVis && !reduce && now - slideT > 50)) {
        slideSig = sig; slideT = now; up = true;
        slide.draw({ dark, door: bs.door, wipe: bs.wipe, t: tm, still: reduce, angle, quiz: bs.quizA, counts: bs.counts, n: bs.n, N: bs.N, reveal: bs.reveal, stroke: bs.stroke, name: bs.name });
      }
      if (!up && !st.forceRender && reduce) return false;
      const W = st.w, H = st.h, P = palOf(dark), portrait = st.portrait;
      g.setTransform(d, 0, 0, d, 0, 0);
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, dark ? "#16191c" : "#f3f1ec"); bg.addColorStop(1, dark ? "#0d0f11" : "#e4e1da");
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      // The board: zoomed in at the doors, then framed right of the copy (or at the top on phones).
      const zoom = Math.max(bs.door, 0);
      const bw0 = portrait ? W * 0.92 : Math.min(W * 0.42, H * 0.95), bh0 = bw0 * 9 / 16;
      const cx0 = portrait ? W / 2 : W * 0.6, cy0 = portrait ? H * 0.27 : H * 0.34;
      const bwF = Math.max(W, H * 16 / 9) * 1.02;
      const bw = lerp(bw0, bwF, zoom), bh = bw * 9 / 16, cx = lerp(cx0, W / 2, zoom), cy = lerp(cy0, H / 2, zoom);
      const bx = cx - bw / 2, by = cy - bh / 2;
      // Floor line and the board's shadow.
      g.fillStyle = dark ? "rgba(0,0,0,0.35)" : "rgba(40,36,30,0.12)";
      g.beginPath(); g.ellipse(cx, by + bh + bh * 0.55, bw * 0.55, bh * 0.06, 0, 0, 7); g.fill();
      rr(g, bx - bw * 0.018, by - bw * 0.018, bw * 1.036, bh + bw * 0.036, bw * 0.02); g.fillStyle = "#1b1e22"; g.fill();
      g.drawImage(slide.canvas, bx, by, bw, bh);
      if (tbAlpha(bs) > 0) drawToolbar(g, bx, by, bw, bh, dark, { ...TB, alpha: tbAlpha(bs) });
      // The stack and the pen (beat 1).
      if (p < B.pen1 + 0.01 && p > S0) {
        for (let i = 0; i < 7; i++) {
          const kind = ["pdf", "pptx", "pdf", "pdf", "pptx", "pdf", "pptx"][i], pg = sheetCanvas(kind, i % 3);
          const trig = 0.06 + i * 0.05, f = clamp((bs.u - trig) / 0.24, 0, 1), e = easeInOut(f);
          if (f >= 0.999) continue;
          const sh = (portrait ? H * 0.16 : H * 0.3) * (kind === "pdf" ? 1 : 0.62), sw = sh * pg.aspect;
          const sx = lerp(portrait ? W * 0.12 + i * 12 : bx - sw * 0.55 + i * 14 - W * 0.06, bx + bw * (0.2 + i * 0.09), e);
          const sy = lerp(portrait ? by + bh + H * 0.12 + i * 6 : cy - sh * 0.1 + i * 5, cy, e) - Math.sin(e * Math.PI) * 40;
          g.save(); g.globalAlpha = 1 - sstep(0.6, 1, f); g.translate(sx, sy); g.rotate(-0.16 + i * 0.05); g.scale(lerp(1, 0.2, e), lerp(1, 0.2, e));
          g.shadowColor = "rgba(0,0,0,0.3)"; g.shadowBlur = 16; g.shadowOffsetY = 6;
          g.drawImage(pg.canvas, -sw / 2, -sh / 2, sw, sh);
          g.restore();
        }
        const penVis = sstep(B.pen0 - 0.012, B.pen0 + 0.004, p) * (1 - sstep(B.pen1, B.pen1 + 0.012, p));
        if (penVis > 0.01) {
          const px = bs.u < U_ON ? lerp(bx - bw * 0.45, bx, bs.u / U_ON) : bs.u > U_OFF ? bx + bw + (bs.u - U_OFF) * bw : bx + bw * bs.wipe;
          const py = cy - bh * 0.1 + Math.sin(bs.u * 9) * bh * 0.06;
          paintPen2D(g, px, py, Math.min(W, H) * 0.2, penVis);
        }
      }
      // Phones (beat 2): three rows under and in front of the board.
      const phOn = bs.phonesOn && p < DIVE_END;
      const rowsY = portrait ? [H * 0.56, H * 0.49, H * 0.43] : [H * 0.9, H * 0.77, H * 0.645];
      const phW = portrait ? W * 0.075 : Math.min(W * 0.026, H * 0.05), phH = phW * 2.07;
      const pts = [];
      if (phOn) {
        list.forEach((ph, i) => {
          const r = backOut(sstep(ph.riseP, ph.riseP + 0.05, p)) * (1 - sstep(B.dive0, DIVE_END - 0.02, p));
          if (r <= 0.001) return;
          const spread = portrait ? W * 0.62 : W * 0.46;
          const x = (portrait ? cx : W * 0.615) + ph.x / 1.6 * spread * 0.5, y = rowsY[ph.row] + (1 - r) * H * 0.3 + (reduce ? 0 : Math.sin(tm * 0.9 + ph.seed * 6.28) * 3);
          const isPen = i === PEN_I, pass = isPen ? bs.pass : 0, s = r * (1 + 0.3 * pass);
          pts.push([x, y - phH * s / 2]);
          g.save(); g.translate(x, y - pass * 16); g.scale(s, s);
          g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = 10; g.shadowOffsetY = 4;
          rr(g, -phW / 2, -phH / 2, phW, phH, phW * 0.16); g.fillStyle = ["#2b2f34", "#c9ced4", "#1e2a36", "#e9e4da"][Math.floor(ph.seed * 997) % 4]; g.fill();
          g.shadowColor = "transparent";
          const iw = phW * 0.9, ih = phH * 0.94;
          g.save(); rr(g, -iw / 2, -ih / 2, iw, ih, phW * 0.12); g.clip();
          g.drawImage(ui, -iw / 2, -ih / 2, iw, ih);
          const [sx0, sy0, sx1, sy1] = UI.slide;
          g.drawImage(slide.canvas, -iw / 2 + iw * sx0 / UI_W, -ih / 2 + ih * sy0 / UI_H, iw * (sx1 - sx0) / UI_W, ih * (sy1 - sy0) / UI_H);
          if (p >= ph.popP) {
            const [rx0, ry0, rx1, ry1] = UI.row(ph.ans);
            g.globalAlpha = 0.45; g.fillStyle = P[LCOL[ph.ans]];
            rr(g, -iw / 2 + iw * rx0 / UI_W, -ih / 2 + ih * ry0 / UI_H, iw * (rx1 - rx0) / UI_W, ih * (ry1 - ry0) / UI_H, 4); g.fill(); g.globalAlpha = 1;
          }
          g.restore();
          if (pass > 0.01) { g.globalAlpha = pass; rr(g, -phW / 2 - 4, -phH / 2 - 4, phW + 8, phH + 8, phW * 0.2); g.strokeStyle = dark ? MINT_D : MINT_L; g.lineWidth = 3; g.stroke(); g.globalAlpha = 1; }
          const pop = backOut(sstep(ph.popP, ph.popP + 0.012, p)) * (1 - bs.chipsOut);
          if (pop > 0.01) { const cs = phW * 0.55 * pop; g.drawImage(chipsCv, ph.ans * 128, 0, 128, 128, -cs / 2, -phH / 2 - cs - 6, cs, cs); }
          g.restore();
        });
      }
      // The panel and its wires (beat 3).
      if (bs.dock > 0.001 && p < DIVE_END) {
        const pw = portrait ? W * 0.34 : Math.min(W * 0.135, W - (bx + bw) - W * 0.04), ph = pw * PNL_H / PNL_W;
        const px = lerp(W + pw, portrait ? W - pw - 12 : bx + bw + W * 0.02, bs.dock), py = portrait ? by + bh + 14 : cy - ph / 2;
        const psig = `${dark}|${bs.n}|${bs.pass > 0.5}|${bs.wire > 0.5}|${up ? Math.floor(now / 300) : ""}`;
        if (psig !== panelSig) {
          panelSig = psig;
          const answered = STUDENTS.map((_, i) => { const q = list[(i * 5 + 3) % list.length]; return p >= q.popP ? q.ans : -1; });
          paintPanel(panelCv.getContext("2d"), panelCv.width, panelCv.height, { dark, N: list.length, answered, pen: p > B.pass0 && p < B.passOut + 0.03 ? 1 : 0, link: bs.wire }, lang, slide.canvas);
        }
        if (bs.wire > 0 && pts.length) {
          g.strokeStyle = dark ? "rgba(62,230,176,0.35)" : "rgba(12,166,120,0.4)"; g.lineWidth = 1.2;
          for (const [x, y] of pts) {
            g.beginPath(); g.moveTo(px, py + ph * 0.55);
            const t = bs.wire;
            const mx = (px + x) / 2, my = Math.min(py, y) - 40;
            g.quadraticCurveTo(lerp(px, mx, t), lerp(py + ph * 0.55, my, t), lerp(px, x, t), lerp(py + ph * 0.55, y, t));
            g.stroke();
          }
        }
        g.save(); g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = 24; g.shadowOffsetY = 10;
        rr(g, px - 6, py - 6, pw + 12, ph + 12, 14); g.fillStyle = "#1b1e22"; g.fill(); g.restore();
        g.drawImage(panelCv, px, py, pw, ph);
      }
      st.forceRender = false;
      if (!st.firstFrame) ready();
      return true;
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
    if (abortInit && glOrphan) { try { glOrphan.forceContextLoss(); } catch {} }
    abortInit?.();
    disposeGL?.();
    disposeGL = null;
    frame2D = resize2D = theme2D = null;
    dom.style.remove();
    dom.stage.remove();
    container.classList.remove("rk-academy", "rk-mode-2d");
    container.style.height = prevHeight;
  }
  return { destroy };
}
