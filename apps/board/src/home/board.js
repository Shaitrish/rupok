// Rupok v2 · board.js: "Inside the board" (chapters 03 Say and 04 Write).
//
// We have gone through the glass. The page is the board now: an endless slate
// mural under a grazing 4,600 K morning key, with chalk that stands proud of
// the surface and catches the light. The magic pen draws a textbook plant
// cell, the visitor tries the presets, the cell stands up as a 3D cutaway
// Smart Object; then one SSC creative question runs through the AI ▾ menu
// (Convert to maths, Solve this, handwriting styles, Make a graph) and ends as
// a live projectile simulation stepped with a clicker.
//
// Contract: export mount(container, opts) → { destroy() }  (specs/board.md).
// All state is a pure function of scroll progress p plus the visitor's own
// choices, so destroy → remount at any scroll position gives the same picture.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger.js";
import { Timeline, render, tip, drawPen, wobble, smooth, ellipse, seg, rrect, writeLevel, writeVoice } from "./ink.js";
import { CHALK } from "./scenes.js";
import { drawToolbar, TOOLBAR_ASPECT } from "./toolbar.js";

gsap.registerPlugin(ScrollTrigger);

const MODULE = "board";
const L_DESK = 1100, L_PHONE = 1000; // svh
const TAU = Math.PI * 2, DEG = Math.PI / 180;

// ------------------------------------------------------------------ utils ---
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const inOut2 = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const inOut3 = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const outCubic = (t) => 1 - (1 - t) ** 3;
const damp = (x, t, tau, dt) => x + (t - x) * (1 - Math.exp(-dt / tau));
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const ih = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const plen = (pts) => {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return s;
};
const xf = (pts, cx, cy, rot = 0) => {
  const c = Math.cos(rot), s = Math.sin(rot);
  return pts.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
};
function densify(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = 1; k <= n; k++) out.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]);
  }
  return out;
}
function inPoly(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi) c = !c;
  }
  return c;
}
function distPoly(x, y, pts) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
    d = Math.min(d, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return d;
}
const inEll = (x, y, cx, cy, rx, ry, rot = 0) => {
  const c = Math.cos(-rot), s = Math.sin(-rot), u = (x - cx) * c - (y - cy) * s, v = (x - cx) * s + (y - cy) * c;
  return (u / rx) ** 2 + (v / ry) ** 2;
};
function bbox(list) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pts of list) for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}
/** Split a polyline wherever it passes within `half` of a gap centre. */
function cutGaps(pts, gaps, half, closed = false) {
  const out = [];
  let cur = [];
  for (const p of pts) {
    if (gaps.some(([gx, gy]) => Math.hypot(p[0] - gx, p[1] - gy) < half)) {
      if (cur.length > 1) out.push(cur);
      cur = [];
    } else cur.push(p);
  }
  if (cur.length > 1) out.push(cur);
  if (closed && out.length > 1 && out[0][0] === pts[0] && out[out.length - 1].at(-1) === pts.at(-1)) out[0] = out.pop().concat(out[0]);
  return out;
}
function detectTier() {
  const n = navigator, cores = n.hardwareConcurrency || 4, mem = n.deviceMemory || 8;
  if (n.connection?.saveData || cores <= 2 || mem <= 2) return "low";
  if (matchMedia("(pointer: coarse)").matches || cores <= 4 || mem <= 4) return "mid";
  return "high";
}
const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 120 }) : setTimeout(() => fn({ timeRemaining: () => 8 }), 16));
const cancelIdle = (id) => (window.cancelIdleCallback ? window.cancelIdleCallback(id) : clearTimeout(id));

// --------------------------------------------------------------- palettes ---
const LIGHT = { board: "#f6f7f5", ink: "#1d2125", mint: "#0ca678", coral: "#e03131", sky: "#1c7ed6", sun: "#f08c00", muted: "#6b7480", paper: "#f6f7f5", edge: "#1d2125", mint50: "rgba(12,166,120,.14)", sky50: "rgba(28,126,214,.12)", coral50: "rgba(224,49,49,.12)", surface: "#e9ecef", line: "#ced4da", onMint: "#ffffff" };
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixHex = (a, b, t) => "#" + hexRgb(a).map((v, i) => Math.round(v + (hexRgb(b)[i] - v) * t).toString(16).padStart(2, "0")).join("");
const rgba = (h, a) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };
const PALS = {};
function palette(theme) {
  if (PALS[theme]) return PALS[theme];
  const dark = theme === "dark", b = dark ? CHALK : LIGHT, mito = mixHex(b.sun, b.coral, 0.4), green = dark ? "#69db7c" : "#2b8a3e";
  return (PALS[theme] = {
    ...b, dark, mito, green,
    // Light theme: darker greys for small type, strokes 1.3x (applied in renderTL).
    muted: dark ? b.muted : "#59616b", kw: dark ? 1 : 1.3, inkS: dark ? b.ink : "#15181b",
    // Organelle fills, after the Human Cell bar: saturated enough to read at 3 m.
    fMint: rgba(b.mint, dark ? 0.35 : 0.24), fSky: rgba(b.sky, dark ? 0.26 : 0.17), fCoral: rgba(b.coral, dark ? 0.28 : 0.2),
    fMito: rgba(mito, dark ? 0.5 : 0.32), fSun: rgba(b.sun, dark ? 0.32 : 0.28), fInk: rgba(b.ink, dark ? 0.85 : 0.75),
    fWall: rgba(green, dark ? 0.28 : 0.18), fGreen: rgba(green, dark ? 0.55 : 0.5),
    coralD: dark ? mixHex(b.coral, "#000000", 0.28) : mixHex(b.coral, "#000000", 0.2),
    skyL: mixHex(b.sky, b.board, dark ? 0.3 : 0.25), lead: dark ? "rgba(238,240,242,.55)" : "rgba(29,33,37,.55)",
    bnSub: dark ? "rgba(238,240,242,.78)" : "#3d444c",
  });
}
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bnNum = (s) => String(s).replace(/[0-9]/g, (d) => BN_DIGITS[d]);

// ------------------------------------------------- the Blank Board (C5) ---
// Copied verbatim from the common contract: every module paints the same BB.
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

/** Chalk tooth: speckled alpha knocked out of light inks on the blackboard. */
let CHALK_TOOTH = null;
function chalkTooth() {
  if (CHALK_TOOTH) return CHALK_TOOTH;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), im = g.createImageData(128, 128);
  for (let i = 0; i < 16384; i++) { const n = ih(i, 91); const a = n < 0.68 ? 0 : (n - 0.68) / 0.32; im.data[i * 4 + 3] = Math.round(a * a * 170); }
  g.putImageData(im, 0, 0);
  return (CHALK_TOOTH = c);
}

// ------------------------------------------------------------ typography ---
const FONT = {
  title: '600 46px Jost, "Hind Siliguri", Georgia, serif',
  titleBn: '700 40px "Hind Siliguri", Jost, serif',
  sub: '600 22px Jost, "Hind Siliguri", system-ui, sans-serif',
  label: '600 26px Jost, "Hind Siliguri", system-ui, sans-serif',
  labelBn: '700 21px "Hind Siliguri", "Hind Siliguri", sans-serif',
  labelBnBig: '700 25px "Hind Siliguri", "Hind Siliguri", sans-serif',
  labelEnSmall: '500 18px Jost, system-ui, sans-serif',
  small: '500 18px Jost, "Hind Siliguri", system-ui, sans-serif',
  q: '700 32px "Hind Siliguri", Jost, sans-serif',
  math: 'italic 600 52px Jost, Georgia, serif',
  mathS: 'italic 600 30px Jost, Georgia, serif',
};
const scaleFont = (f, k) => (k === 1 ? f : f.replace(/(\d+(?:\.\d+)?)px/, (_, n) => `${Math.round(n * k)}px`));
async function loadFonts() {
  if (!document.fonts?.load) return;
  const want = [["600 44px Jost"], ["italic 500 44px Jost"], ["600 22px Jost"], ["400 18px Jost"], ['700 16px "Hind Siliguri"', "অআকখ"], ['700 38px "Hind Siliguri"', "অক"]];
  await Promise.race([Promise.all(want.map(([f, s]) => document.fonts.load(f, s).catch(() => null))), new Promise((r) => setTimeout(r, 2600))]);
}
let MEASURE = null;
function measure(font, s) {
  MEASURE ??= document.createElement("canvas").getContext("2d");
  MEASURE.font = font;
  return MEASURE.measureText(s).width;
}
/** Height of the Bangla headline bar (মাত্রা) above the baseline: the densest
 * ink row of a few letters, measured once per font. */
const MATRA = new Map();
function matraOf(font, size) {
  if (MATRA.has(font)) return MATRA.get(font);
  const c = document.createElement("canvas"); c.width = Math.ceil(size * 4); c.height = Math.ceil(size * 2);
  const g = c.getContext("2d"), base = Math.round(size * 1.5);
  g.font = font; g.fillStyle = "#000"; g.fillText("কখগঘ", 4, base);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let best = 0, by = base - size * 0.62;
  for (let y = 0; y < c.height; y++) {
    let s = 0;
    for (let x = 0; x < c.width; x++) s += d[(y * c.width + x) * 4 + 3];
    if (s > best) { best = s; by = y; }
  }
  const v = base - by;
  MATRA.set(font, v);
  return v;
}
const HAS_BN = /[\u0980-\u09FF]/;

// ------------------------------------------------------- Hershey hands ---
// English handwriting is Hershey, as in the product (crates/rupok-ink
// src/write/font.rs): Print = FUTURAL (Roman simplex), Cursive = SCRIPTS
// (Script simplex), plus × and ÷ from MATHLOW. Only the glyphs this page
// writes are copied.
//
// Acknowledgements required by the Hershey Fonts licence:
//  - The Hershey Fonts were originally created by Dr. A. V. Hershey while
//    working at the U. S. National Bureau of Standards.
//  - The format of the Font data in this distribution was originally created
//    by James Hurt, Cognition, Inc., 900 Technology Park Drive, Billerica,
//    MA 01821 (mit-eddie!ci-dandelion!hurt).
//
// Format (James Hurt's .jhf, vertex count dropped): the first pair holds the
// left and right bounds; each coordinate is a character minus "R"; " R" lifts
// the pen; y grows downwards, baseline y = 9, x-height −5, capitals −12.
const FUTURAL = {"0":"H\\QFNGLJKOKRLWNZQ[S[VZXWYRYOXJVGSFQF","1":"H\\NJPISFS[","2":"H\\LKLJMHNGPFTFVGWHXJXLWNUQK[Y[","3":"H\\MFXFRNUNWOXPYSYUXXVZS[P[MZLYKW","4":"H\\UFKTZT RUFU[","5":"H\\WFMFLOMNPMSMVNXPYSYUXXVZS[P[MZLYKW","6":"H\\XIWGTFRFOGMJLOLTMXOZR[S[VZXXYUYTXQVOSNRNOOMQLT","7":"H\\YFO[ RKFYF","8":"H\\PFMGLILKMMONSOVPXRYTYWXYWZT[P[MZLYKWKTLRNPQOUNWMXKXIWGTFPF","9":"H\\XMWPURRSQSNRLPKMKLLINGQFRFUGWIXMXRWWUZR[P[MZLX"," ":"JZ","(":"KYVBTDRGPKOPOTPYR]T`Vb",")":"KYNBPDRGTKUPUTTYR]P`Nb",".":"NVRVQWRXSWRV","=":"E_IO[O RIU[U","a":"I\\XMX[ RXPVNTMQMONMPLSLUMXOZQ[T[VZXX","d":"I\\XFX[ RXPVNTMQMONMPLSLUMXOZQ[T[VZXX","g":"I\\XMX]W`VaTbQbOa RXPVNTMQMONMPLSLUMXOZQ[T[VZXX","h":"I\\MFM[ RMQPNRMUMWNXQX[","i":"NVQFRGSFREQF RRMR[","m":"CaGMG[ RGQJNLMOMQNRQR[ RRQUNWMZM\\N]Q][","n":"I\\MMM[ RMQPNRMUMWNXQX[","o":"I\\QMONMPLSLUMXOZQ[T[VZXXYUYSXPVNTMQM","s":"J[XPWNTMQMNNMPNRPSUTWUXWXXWZT[Q[NZMX","t":"MYRFRWSZU[W[ ROMVM","u":"I\\MMMWNZP[S[UZXW RXMX[","v":"JZLMR[ RXMR[","w":"G]JMN[ RRMN[ RRMV[ RZMV["};
const SCRIPTS = {"0":"H]TFQGOIMLLOKSKVLYMZO[Q[TZVXXUYRZNZKYHXGVFTF RTFRGPINLMOLSLVMYO[ RQ[SZUXWUXRYNYKXHVF","1":"H]TJO[ RVFP[ RVFSIPKNL RUIQKNL","2":"H]OJPKOLNKNJOHPGSFVFYGZIZKYMWOTQPSMUKWI[ RVFXGYIYKXMVOPS RJYKXMXRZUZWYXW RMXR[U[WZXW","3":"H]OJPKOLNKNJOHPGSFVFYGZIZKYMVOSP RVFXGYIYKXMVO RQPSPVQWRXTXWWYVZS[O[LZKYJWJVKULVKW RSPUQVRWTWWVYUZS[","4":"H]XGR[ RYFS[ RYFJUZU","5":"H]QFLP RQF[F RQGVG[F RLPMOPNSNVOWPXRXUWXUZR[O[LZKYJWJVKULVKW RSNUOVPWRWUVXTZR[","6":"H]YIXJYKZJZIYGWFTFQGOIMLLOKSKWLYMZO[R[UZWXXVXSWQVPTOQOOPMRLT RTFRGPINLMOLSLXMZ RR[TZVXWVWRVP","7":"H]NFLL R[FZIXLSRQUPWO[ RXLRRPUOWN[ RMIPFRFWI RNHPGRGWIYIZH[F","8":"H]SFPGOHNJNMOOQPTPXOYNZLZIYGVFSF RSFQGPHOJOMPOQP RTPWOXNYLYIXGVF RQPMQKSJUJXKZN[R[VZWYXWXTWRVQTP RQPNQLSKUKXLZN[ RR[UZVYWWWSVQ","9":"H]YMXOVQTRQROQNPMNMKNIPGSFVFXGYHZJZNYRXUVXTZQ[N[LZKXKWLVMWLX ROQNONKOIQGSF RXGYIYNXRWUUXSZQ["," ":"JZ","(":"KZZBVESHQKOONTNXO]P`Qb RVESIQMPPOUOZP_Qb",")":"JYSBTDUGVLVPUUSYQ\\N_Jb RSBTEUJUOTTSWQ[N_",".":"MWRYQZR[SZRY","=":"E_IO[O RIU[U","a":"L\\UUTSRRPRNSMTLVLXMZO[Q[SZTXVRUWUZV[W[YZZY\\V","d":"L\\UUTSRRPRNSMTLVLXMZO[Q[SZTXZF RVRUWUZV[W[YZZY\\V","g":"L[UUTSRRPRNSMTLVLXMZO[Q[SZTY RVRTYPdOfMgLfLdMaP^S\\U[XY[V","h":"M\\MVOSRNSLTITGSFQGPIOMNSM[ RM[NXOVQSSRURVSVUUXUZV[W[YZZY\\V","i":"PWSMSNTNTMSM RPVRRPXPZQ[R[TZUYWV","m":"E^EVGSIRJSJTIXH[ RIXJVLSNRPRQSQTPXO[ RPXQVSSURWRXSXUWXWZX[Y[[Z\\Y^V","n":"J\\JVLSNROSOTNXM[ RNXOVQSSRURVSVUUXUZV[W[YZZY\\V","o":"LZRRPRNSMTLVLXMZO[Q[SZTYUWUUTSRRQSQURWTXWXYWZV","s":"NYNVPSQQQSSVTXTZR[ RNZP[T[VZWYYV","t":"OXOVQSSO RVFPXPZQ[S[UZVYXV RPNWN","u":"L[LVNRLXLZM[O[QZSXUU RVRTXTZU[V[XZYY[V","v":"L[LVNRMWMZN[O[RZTXUUUR RURVVWWYW[V","w":"I^LRJTIWIYJ[L[NZPX RRRPXPZQ[S[UZWXXUXR RXRYVZW\\W^V"};
const MATHLOW = {"×":"G]KKYY RYKKY","÷":"E_RIQJRKSJRI RIR[R RRYQZR[SZRY"};

const HR = 82; // "R"
function decode(rec) {
  const l = rec.charCodeAt(0) - HR, r = rec.charCodeAt(1) - HR, strokes = [];
  let cur = [];
  for (let i = 2; i + 1 < rec.length; i += 2) {
    if (rec[i] === " " && rec[i + 1] === "R") { if (cur.length) strokes.push(cur); cur = []; continue; }
    cur.push([rec.charCodeAt(i) - HR - l, rec.charCodeAt(i + 1) - HR - 9]); // baseline → y = 0
  }
  if (cur.length) strokes.push(cur);
  return { w: r - l, strokes };
}
const GLYPHS = new Map();
const scaleG = (g, k, dx, dy) => ({ w: g.w * k, strokes: g.strokes.map((s) => s.map(([x, y]) => [x * k + dx, y * k + dy])) });
const MINUS = { w: 26, strokes: [[[4, -9], [22, -9]]] };
/** A glyph in Hershey units (cap height 21, baseline y = 0). Symbols without
 * a glyph are built from strokes: − one bar, superscripts at 0.6 raised 0.55
 * cap, ½ stacked. */
function hglyph(font, ch) {
  const key = font + ch;
  if (GLYPHS.has(key)) return GLYPHS.get(key);
  const tab = font === "S" ? SCRIPTS : FUTURAL;
  let g = null;
  if (tab[ch]) g = decode(tab[ch]);
  else if (MATHLOW[ch]) g = decode(MATHLOW[ch]);
  else if (ch === "−") g = MINUS;
  else if (ch === "²" || ch === "¹" || ch === "³") g = scaleG(hglyph(font, { "²": "2", "¹": "1", "³": "3" }[ch]), 0.6, 0, -11.55);
  else if (ch === "⁻") g = scaleG(MINUS, 0.6, 0, -11.55);
  else if (ch === "½") {
    // 0.62 cap per numeral, the bar 1.4x wider: readable at the back of the room.
    const one = scaleG(hglyph(font, "1"), 0.62, 3.2, -12.6), two = scaleG(hglyph(font, "2"), 0.62, 1.9, 5.2);
    g = { w: 19, strokes: [...one.strokes, [[0.5, -9.6], [16.5, -9.6]], ...two.strokes] };
  }
  GLYPHS.set(key, g);
  return g;
}

/** Lay out a line of handwriting. Returns glyphs with strokes in px relative to
 * (x = 0, baseline y = 0). style: print | joined | cursive | mine. */
function layoutHand(str, { style = "print", size = 34, seed = 3, wob = 0.02, slant = 0, track = 0.86, space = 9, jit = 0, drift = 0 } = {}) {
  const font = style === "cursive" ? "S" : "F", mine = style === "mine";
  const u = size / 21, sl = Math.tan(((mine ? 6 : 0) + slant) * DEG), adv = mine ? 1.1 : 1, J = rng(seed * 31 + 7);
  const glyphs = [];
  let pen = 0, i = 0;
  for (const ch of str) {
    i++;
    if (ch === " " || ch === "\u00a0") { pen += space * (mine ? 1.3 : 1); continue; }
    const g = hglyph(font, ch);
    if (!g) { pen += 10; continue; }
    // A rushed hand: each letter a little bigger or smaller, the baseline drifting.
    const gk = jit ? 1 + (J() * 2 - 1) * jit : 1, by = drift ? Math.sin((pen * u) / 120 * TAU + seed) * drift : 0;
    let strokes;
    if (ch === ".") {
      const cx = (pen + 3.2) * u, cy = -1.2 * u;
      strokes = [[[cx - 0.4, cy], [cx + 0.4, cy]]];
    } else strokes = g.strokes.map((s, j) => {
      let pts = s.map(([x, y]) => [(pen + x * gk - y * gk * sl) * u, y * gk * u * (mine && /[a-z]/.test(ch) ? 1.04 : 1) + by]);
      pts = pts.length > 2 && (mine || font === "S") ? smooth(pts, mine ? 4 : 3) : densify(pts, size * 0.12);
      return wobble(pts, size * wob, seed + i * 7 + j * 3);
    });
    const b = bbox(strokes);
    glyphs.push({ ch, strokes, lower: /[a-z]/.test(ch), dot: ch === ".", x0: b.x0, x1: b.x1, cx: b.cx, cy: b.cy, word: 0 });
    pen += g.w * track * adv * (jit ? 0.5 + 0.5 * gk : 1);
  }
  // Joined: link consecutive lowercase letters of one word (gap < 0.6 x-height).
  if (style === "joined") {
    const xh = 14 * u;
    for (let k = glyphs.length - 1; k > 0; k--) {
      const a = glyphs[k - 1], b = glyphs[k];
      if (!a.lower || !b.lower || b.x0 - a.x1 > 0.6 * xh || !a.strokes.length || !b.strokes.length) continue;
      const end = a.strokes.at(-1).at(-1), start = b.strokes[0][0];
      const mid = [(end[0] + start[0]) / 2, Math.max(end[1], start[1]) * 0.5 + (Math.min(end[1], start[1]) * 0.5) + 0.22 * xh];
      const curve = smooth([end, mid, start], 5).slice(1, -1);
      a.strokes[a.strokes.length - 1] = a.strokes.at(-1).concat(curve, b.strokes[0]);
      b.strokes = b.strokes.slice(1);
    }
  }
  return { glyphs, width: pen * u, size };
}
/** Write a line into a timeline at (x, baseline y); wraps at " = " if it
 * would pass maxX. Returns the written lines. */
function writeHand(tl, str, x, y, o) {
  const L = layoutHand(str, o), lines = [];
  if (o.maxX && x + L.width > o.maxX && o.wrap !== false) {
    const parts = str.split(" = ");
    for (let k = parts.length - 1; k > 0; k--) {
      const head = parts.slice(0, k).join(" = ");
      if (x + layoutHand(head, o).width <= o.maxX) {
        lines.push(...writeHand(tl, head, x, y, { ...o, wrap: false }));
        lines.push(...writeHand(tl, "= " + parts.slice(k).join(" = "), x + (o.indent ?? 0), y + o.lineH, { ...o, wrap: k > 1 }));
        return lines;
      }
    }
  }
  const glyphs = L.glyphs.map((g) => ({ ...g, strokes: g.strokes.map((s) => s.map(([a, b]) => [x + a, y + b])), cx: x + g.cx, cy: y + g.cy }));
  const t0 = tl.t;
  for (const g of glyphs) {
    for (const s of g.strokes) {
      tl.stroke(s, { w: o.w ?? 3, c: o.c ?? "ink", speed: o.speed ?? 1, gap: 22, tag: o.tag ?? null });
      const it = tl.items.at(-1);
      if (o.taper) it.taper = true;
      if (g.dot) it.dot = [(s[0][0] + s[1][0]) / 2, s[0][1], (o.w ?? 3) * 0.72];
    }
    tl.t += 16;
  }
  lines.push({ x, y, w: L.width, glyphs, t0, t1: tl.t });
  return lines;
}

// ------------------------------------------------------ timeline helpers ---
/** A stroke that takes `dur` ms whatever its length. */
function S(tl, pts, dur, o = {}) {
  const L = Math.max(1, plen(pts));
  tl.stroke(pts, { w: o.w ?? 2, c: o.c ?? "ink", fill: o.fill ?? null, tag: o.tag ?? null, speed: L / Math.max(60, dur), gap: o.gap ?? 0 });
  if (o.fillAlpha != null) tl.items.at(-1).fillAlpha = o.fillAlpha;
}
/** Several strokes sharing `total` ms in proportion to their lengths. */
function seq(tl, list, total, o) {
  const lens = list.map(plen), sum = lens.reduce((a, b) => a + b, 0) || 1;
  list.forEach((pts, i) => S(tl, pts, Math.max(60, (total * lens[i]) / sum), o));
}
/** The board's own renderer (ink.js render, plus): light-theme stroke weight,
 * tapered handwriting (width follows a pen-pressure curve), and two passes so
 * typeset items (text, fx marked type) skip the chalk tooth and stay crisp.
 * pass: 0 everything, 1 hand only, 2 type only. */
function renderTL(ctx, tl, t, pal, hidden = H_NONE0, pass = 0) {
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const kw = pal.kw ?? 1;
  for (const it of tl.items) {
    if (t < it.t0 || (it.tag && hidden.has(it.tag))) continue;
    const isType = it.kind === "text" || !!it.type;
    if ((pass === 1 && isType) || (pass === 2 && !isType)) continue;
    const p = Math.min(1, (t - it.t0) / (it.t1 - it.t0 || 1));
    if (it.kind === "stroke") {
      const pts = it.pts, cum = it.cum, L = cum[cum.length - 1] * p;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < L) i++;
      const a = pts[i - 1], b = pts[i], f = (L - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
      if (it.fill && p >= 1) {
        ctx.globalAlpha = Math.min(1, (t - it.t1) / 300) * (it.fillAlpha ?? 1);
        ctx.fillStyle = pal[it.fill] ?? it.fill;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = pal[it.c] ?? it.c;
      if (it.taper && pts.length > 2) {
        // Pressure: thinner at the ends of each stroke, full in the middle.
        // Segments are batched by quantised width so a stroke is a few paths.
        const Lt = cum[cum.length - 1] || 1;
        let curW = -1;
        ctx.beginPath();
        for (let k = 1; k <= i; k++) {
          const s0 = cum[k - 1] / Lt, wq = Math.round(it.w * kw * (0.7 + 0.3 * Math.sin(Math.PI * clamp(s0))) * 4) / 4;
          if (wq !== curW) { if (curW > 0) ctx.stroke(); ctx.lineWidth = curW = wq; ctx.beginPath(); ctx.moveTo(pts[k - 1][0], pts[k - 1][1]); }
          if (k < i) ctx.lineTo(pts[k][0], pts[k][1]); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        ctx.lineWidth = it.w * kw;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < i; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        ctx.lineTo(x, y); ctx.stroke();
      }
      if (it.dot && p >= 1) { ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(it.dot[0], it.dot[1], it.dot[2] * kw, 0, TAU); ctx.fill(); }
    } else if (it.kind === "text") {
      if (p <= 0) continue;
      ctx.font = it.font; ctx.fillStyle = pal[it.c] ?? it.c; ctx.textAlign = it.align;
      const w = (it._w ??= measure(it.font, it.str));
      const left = it.align === "center" ? it.x - w / 2 : it.align === "right" ? it.x - w : it.x;
      ctx.save(); ctx.beginPath(); ctx.rect(left - 4, it.y - 70, w * p + 6, 100); ctx.clip();
      ctx.fillText(it.str, it.x, it.y); ctx.restore();
      ctx.textAlign = "left";
    } else if (it.kind === "fx") {
      if (t > it.until) continue;
      ctx.save(); it.draw(ctx, p, t - it.t0, pal); ctx.restore();
    }
  }
}
const H_NONE0 = new Set();
function fxAt(tl, t0, dur, draw, tag) {
  tl.items.push({ kind: "fx", draw, t0, t1: t0 + dur, until: Infinity, tag });
}
function pathOf(ctx, pts, close = false) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}
const lens = (cx, cy, L, W, rot, n = 36) =>
  xf(Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * TAU; return [(Math.cos(a) * L) / 2, ((Math.sin(a) * W) / 2) * (1 - 0.22 * Math.cos(a) ** 4)]; }), cx, cy, rot);
function capsule(cx, cy, L, W, rot, n = 10) {
  const r = W / 2, a = L / 2 - r, pts = [];
  for (let i = 0; i <= n; i++) { const t = -Math.PI / 2 + (Math.PI * i) / n; pts.push([a + Math.cos(t) * r, Math.sin(t) * r]); }
  for (let i = 0; i <= n; i++) { const t = Math.PI / 2 + (Math.PI * i) / n; pts.push([-a + Math.cos(t) * r, Math.sin(t) * r]); }
  pts.push(pts[0]);
  return xf(densify(pts, 4), cx, cy, rot);
}
function arrowPts(x, y, dx, dy, len = 46, head = 11) {
  const n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n, tx = x + (ux * len) / 2, ty = y + (uy * len) / 2;
  const back = (s) => [tx - ux * head + -uy * head * 0.62 * s, ty - uy * head + ux * head * 0.62 * s];
  return [seg(x - (ux * len) / 2, y - (uy * len) / 2, tx, ty, 6), [back(1), [tx, ty], back(-1)]];
}
function title(tl, lang, portrait, en, bn, subEn, subBn) {
  const k = portrait ? 1.3 : 1, x = 60, y = portrait ? 120 : 92;
  if (lang === "bn") {
    tl.text(bn, x, y, { font: scaleFont(FONT.titleBn, k), dur: 260, gap: 0, tag: "title" });
    tl.text(`${en} · ${subBn}`, x + 2, y + 38 * k, { font: scaleFont(FONT.sub, k), c: "muted", dur: 200, gap: 0, tag: "title" });
  } else {
    tl.text(en, x, y, { font: scaleFont(FONT.title, k), dur: 260, gap: 0, tag: "title" });
    tl.text(`${bn} · ${subEn}`, x + 2, y + 36 * k, { font: scaleFont(FONT.sub, k), c: "muted", dur: 200, gap: 0, tag: "title" });
  }
}
/** Segment intersection, strict (shared end points do not count). */
function segX(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return d1 * d2 < -1e-6 && d3 * d4 < -1e-6;
}
/** segX on plain numbers (segments a→b and c→d), for the frame loop. */
function segX4(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  const d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  return d1 * d2 < -1e-6 && d3 * d4 < -1e-6;
}
/** How badly a leader run (a → b) passes through other parts: one count per
 * obstacle it enters. An obstacle that holds the leader's own anchor is its
 * target, not an obstacle. The last 9 px (the dot) are ignored. */
function leaderHits(a, b, obstacles) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = Math.max(0, 1 - 9 / L), e = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  let n = 0;
  for (const ob of obstacles) {
    if (inPoly(b[0], b[1], ob) || distPoly(b[0], b[1], ob) < 5) continue;
    let hit = inPoly(e[0], e[1], ob);
    for (let i = 1; !hit && i < ob.length; i++) hit = segX(a, e, ob[i - 1], ob[i]);
    if (hit) n++;
  }
  return n;
}
/** A label column with elbow leaders (horizontal out of the column, then
 * straight to the part), ending in a ringed dot. The slot order and each
 * part's anchor are chosen together (an exhaustive search over the slot
 * permutations, cheap for ≤ 8 labels): no two leaders may cross, and a leader
 * should not run through another part. Under ?debug a leftover crossing warns. */
function columnLabels(tl, key, items, side, { colX, y0, y1, lang, obstacles = [] }) {
  const n = items.length, ys = items.map((_, i) => (n === 1 ? (y0 + y1) / 2 : y0 + (i * (y1 - y0)) / (n - 1)));
  const sx = side === "L" ? colX + 14 : colX - 14, ex = side === "L" ? colX + 50 : colX - 50;
  const cands = items.map((it) => it.cand ?? [it.at]);
  // cost[i][s] = best anchor for item i in slot s, and its cost.
  const best = items.map((it, i) => ys.map((y) => {
    let bc = Infinity, bk = 0;
    cands[i].forEach((a, k) => {
      const dx = Math.abs(a[0] - ex), dy = Math.abs(a[1] - (y - 9)), steep = dy > dx * 0.9 ? (dy - dx * 0.9) * 4 : 0;
      const others = items.some((o, j) => j !== i && Math.hypot(...(() => { const t = clamp(((o.at[0] - ex) * (a[0] - ex) + (o.at[1] - y + 9) * (a[1] - y + 9)) / ((a[0] - ex) ** 2 + (a[1] - y + 9) ** 2 || 1), 0, 0.92); return [ex + (a[0] - ex) * t - o.at[0], y - 9 + (a[1] - y + 9) * t - o.at[1]]; })()) < 8);
      const c = Math.hypot(dx, dy) + steep + k * 6 + leaderHits([ex, y - 9], a, obstacles) * 600 + (others ? 250 : 0);
      if (c < bc) { bc = c; bk = k; }
    });
    return { c: bc, a: cands[i][bk] };
  }));
  const perm = new Array(n), used = new Array(n).fill(false);
  let bestCost = Infinity, bestPerm = null, guard = 0;
  const go = (s, cost) => {
    if (cost >= bestCost || ++guard > 400000) return;
    if (s === n) { bestCost = cost; bestPerm = perm.slice(); return; }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      const a = best[i][s].a, p0 = [ex, ys[s] - 9];
      let cross = 0;
      for (let t = 0; t < s; t++) { const j = perm[t]; if (segX(p0, a, [ex, ys[t] - 9], best[j][t].a)) cross++; }
      used[i] = true; perm[s] = i;
      go(s + 1, cost + best[i][s].c + cross * 5000);
      used[i] = false;
    }
  };
  go(0, 0);
  if (/[?&]debug\b/.test(globalThis.location?.search ?? "")) {
    for (let s2 = 0; s2 < n; s2++) for (let t = 0; t < s2; t++) {
      const i = bestPerm[s2], j = bestPerm[t];
      if (segX([ex, ys[s2] - 9], best[i][s2].a, [ex, ys[t] - 9], best[j][t].a)) console.warn(`[board] ${key} leaders cross: ${items[i].id} × ${items[j].id}`);
    }
    bestPerm.forEach((i, s2) => { const h = leaderHits([ex, ys[s2] - 9], best[i][s2].a, obstacles); if (h) console.warn(`[board] ${key} leader ${items[i].id} runs through ${h} part(s)`); });
  }
  const align = side === "L" ? "right" : "left";
  const [fa, fb] = lang === "bn" ? [FONT.labelBnBig, FONT.labelEnSmall] : [FONT.label, FONT.labelBn];
  const placed = [];
  bestPerm.forEach((i, s2) => {
    const it = items[i], at = best[i][s2].a, y = ys[s2], [a, b] = lang === "bn" ? [it.bn, it.en] : [it.en, it.bn];
    placed.push({ id: it.id, at });
    S(tl, [...seg(sx, y - 9, ex, y - 9, 4), ...seg(ex, y - 9, at[0], at[1], 14).slice(1)], 110, { w: 1.5, c: "lead", tag: "label" });
    tl.fx(1, (ctx, p, _, pal) => {
      ctx.fillStyle = pal.board; ctx.beginPath(); ctx.arc(at[0], at[1], pal.dark ? 6 : 6.5, 0, TAU); ctx.fill();
      ctx.fillStyle = pal.inkS; ctx.beginPath(); ctx.arc(at[0], at[1], 3.6, 0, TAU); ctx.fill();
    }, { tag: "label" });
    tl.text(a, colX, y, { font: fa, c: "inkS", dur: 100, gap: 0, align, tag: "label" });
    tl.text(b, colX, y + 27, { font: fb, c: "bnSub", dur: 60, gap: 0, align, tag: "label" });
  });
  return placed;
}
/** Portrait: numbered callouts on the drawing; the legend is DOM (crisp on a phone). */
function calloutLabels(tl, items, { center, M }) {
  const legend = [];
  items.forEach((it, i) => {
    const at = M(it.at), dx = at[0] - center[0], dy = at[1] - center[1], d = Math.hypot(dx, dy) || 1;
    const bx = at[0] + (dx / d) * 40, by = at[1] + (dy / d) * 40;
    S(tl, seg(at[0], at[1], bx - (dx / d) * 22, by - (dy / d) * 22, 6), 60, { w: 2, c: "lead", tag: "label" });
    tl.fx(70, (ctx, p, _, pal) => {
      ctx.globalAlpha = p;
      ctx.fillStyle = pal.board; ctx.beginPath(); ctx.arc(bx, by, 27, 0, TAU); ctx.fill();
      ctx.fillStyle = pal.inkS; ctx.beginPath(); ctx.arc(bx, by, 24, 0, TAU); ctx.fill();
      ctx.fillStyle = pal.board; ctx.font = "700 28px Jost, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText(String(i + 1), bx, by + 10);
      ctx.beginPath(); ctx.arc(at[0], at[1], 4.5, 0, TAU); ctx.fillStyle = pal.inkS; ctx.fill();
    }, { tag: "label" });
    tl.items.at(-1).type = true;
    legend.push({ n: i + 1, en: it.en, bn: it.bn });
  });
  return legend;
}
/** A label sitting beside its part (no leader); dir points away from the part. */
function inlineLabel(tl, at, dir, dist, en, bn, lang, { c = "inkS", k = 1 } = {}) {
  const x = at[0] + dir[0] * dist, y = at[1] + dir[1] * dist;
  const align = dir[0] > 0.5 ? "left" : dir[0] < -0.5 ? "right" : "center";
  const [a, b] = lang === "bn" ? [bn, en] : [en, bn];
  const fa = scaleFont(lang === "bn" ? FONT.labelBnBig : '600 22px Jost, "Hind Siliguri", sans-serif', k);
  const fb = scaleFont(lang === "bn" ? FONT.labelEnSmall : '700 18px "Hind Siliguri", "Hind Siliguri", sans-serif', k);
  const ya = dir[1] < -0.5 ? y - 22 * k : dir[1] > 0.5 ? y + 16 * k : y - 2;
  tl.text(a, x, ya, { font: fa, c, dur: 110, gap: 0, align, tag: "label" });
  tl.text(b, x, ya + 23 * k, { font: fb, c: "bnSub", dur: 60, gap: 30, align, tag: "label" });
}

// ------------------------------------------------------ P1 · plant cell ---
// One source of truth for the drawing, its hit tests and the 3D model.
const CELL = {
  outer: [420, 170, 760, 560, 120], inner: [438, 188, 724, 524, 104], mem: [450, 200, 700, 500, 96],
  gapsO: [[800, 170], [800, 730], [420, 450], [1180, 450]], gapsI: [[800, 188], [800, 712], [438, 450], [1162, 450]],
  vac: [876, 472, 200, 148, 0.06], nuc: [585, 340, 82, 72], nucleolus: [600, 350, 22, 19],
  chl: [[510, 575, 0.4], [565, 650, -0.2], [1080, 300, 0.3], [1095, 612, -0.4], [705, 642, 0.1], [985, 262, -0.1]],
  mit: [[700, 228, 0.1], [1106, 415, -1.2], [628, 562, -0.25], [830, 664, 0]],
  chlL: 88, chlW: 40, mitL: 72, mitW: 32,
  per: [[985, 668], [480, 400]], golgi: [760, 272], ribo: [1120, 520], cyto: [930, 652],
};
// Portrait pages put the same drawing at full size, lower on a 900 × 1600 page.
const PORT_DX = -350, PORT_DY = 110;
// Rough ER: clean concentric bands hugging the nucleus (as in the bar), a
// gentle wave, ribosomes on the outer face.
const RER_R = [94, 106, 118, 130], RER_A0 = -0.7, RER_A1 = 0.2;
const rerArc = (r, k) => Array.from({ length: 45 }, (_, i) => {
  const a = RER_A0 + ((RER_A1 - RER_A0) * i) / 44, rr = r + 0.9 * Math.sin(a * 10 + k);
  return [585 + Math.cos(a) * rr, 340 + Math.sin(a) * rr * 0.9];
});
const RER = RER_R.map((r, k) => rerArc(r, k * 1.7));
const SER = [0, 1, 2].map((i) => {
  const pts = [];
  for (let x = 552 + i * 4; x <= 646 + i * 2; x += 5) pts.push([x, 433 + i * 12 + (x - 552) * 0.2 + 3 * Math.sin((x - 552) / 13 + i * 1.3)]);
  return pts;
});
const GOLGI = [0, 1, 2, 3, 4].map((i) => {
  const Lh = 34 - i * 3, pts = [];
  for (let k = 0; k <= 16; k++) { const x = 760 - Lh + (2 * Lh * k) / 16; pts.push([x, 272 + i * 9 + ((x - 760) / Lh) ** 2 * 9]); }
  return pts;
});
const VESICLES = [[733, 258], [748, 251], [772, 250], [790, 257]];
function cellOccupied(x, y) {
  const [vx, vy, vrx, vry, vr] = CELL.vac;
  if (inEll(x, y, vx, vy, vrx + 9, vry + 9, vr) < 1) return true;
  if (inEll(x, y, 585, 340, 94, 84) < 1) return true;
  const r = Math.hypot(x - 585, (y - 340) / 0.9), a = Math.atan2((y - 340) / 0.9, x - 585);
  if (r > 86 && r < 140 && a > -0.78 && a < 0.28) return true;
  if (x > 540 && x < 664 && y > 420 && y < 492) return true;
  if (x > 716 && x < 806 && y > 238 && y < 330) return true;
  if (CELL.chl.some(([cx, cy]) => Math.hypot(x - cx, y - cy) < 52)) return true;
  if (CELL.mit.some(([cx, cy]) => Math.hypot(x - cx, y - cy) < 44)) return true;
  if (CELL.per.some(([cx, cy]) => Math.hypot(x - cx, y - cy) < 24)) return true;
  if (Math.hypot(x - CELL.cyto[0], y - CELL.cyto[1]) < 20) return true;
  return false;
}
let CELL_DOTS = null;
function cellDots() {
  if (CELL_DOTS) return CELL_DOTS;
  const R = rng(4242), mem = rrect(...CELL.mem), ribo = [CELL.ribo];
  let guard = 0;
  while (ribo.length < 41 && guard++ < 8000) {
    const x = 470 + R() * 660, y = 215 + R() * 470;
    if (!inPoly(x, y, mem) || distPoly(x, y, mem) < 12 || cellOccupied(x, y)) continue;
    if (ribo.some(([u, v]) => Math.hypot(u - x, v - y) < 22)) continue;
    ribo.push([x, y]);
  }
  return (CELL_DOTS = { ribo });
}
/** Cytoplasm texture: two octaves of value noise, a soft mottle (not salt). */
const CYTO = {};
function cytoTile(dark) {
  if (CYTO[dark]) return CYTO[dark];
  const N = 256, c = document.createElement("canvas"); c.width = c.height = N;
  const g = c.getContext("2d"), im = g.createImageData(N, N);
  const vn = (x, y, f) => {
    const X = x * f / N, Y = y * f / N, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const h = (i, j) => ih(((i % f) + f) % f, ((j % f) + f) % f + f * 97);
    return lerp(lerp(h(x0, y0), h(x0 + 1, y0), sx), lerp(h(x0, y0 + 1), h(x0 + 1, y0 + 1), sx), sy);
  };
  const [r, gg, b] = dark ? [150, 205, 160] : [12, 150, 105];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = 0.62 * vn(x, y, 8) + 0.38 * vn(x, y, 23), o = (y * N + x) * 4, a = clamp((n - 0.32) / 0.5);
    im.data[o] = r; im.data[o + 1] = gg; im.data[o + 2] = b; im.data[o + 3] = Math.round(a * a * (dark ? 46 : 34));
  }
  g.putImageData(im, 0, 0);
  return (CYTO[dark] = c);
}
const CYTO_PAT = new WeakMap();
const CELL_INFO = {
  wall: ["Cell wall", "কোষপ্রাচীর", "Cellulose layer that supports and protects the cell."],
  plasmo: ["Plasmodesmata", "প্লাজমোডেসমাটা", "Channels joining neighbouring cells."],
  membrane: ["Cell membrane", "কোষঝিল্লি", "Controls what enters and leaves."],
  chloro: ["Chloroplast", "ক্লোরোপ্লাস্ট", "Captures light energy for photosynthesis."],
  ser: ["Smooth ER", "মসৃণ এন্ডোপ্লাজমিক জালিকা", "Makes lipids."],
  perox: ["Peroxisome", "পারঅক্সিসোম", "Breaks down harmful hydrogen peroxide."],
  cyto: ["Cytoplasm", "সাইটোপ্লাজম", "Jelly where the cell's reactions happen."],
  nucleus: ["Nucleus", "নিউক্লিয়াস", "Holds the DNA and controls the cell."],
  nucleolus: ["Nucleolus", "নিউক্লিওলাস", "Makes ribosomes."],
  envelope: ["Nuclear envelope", "নিউক্লিয়ার আবরণী", "Double membrane with pores around the nucleus."],
  rer: ["Rough ER", "অমসৃণ এন্ডোপ্লাজমিক জালিকা", "Makes proteins on its ribosomes."],
  golgi: ["Golgi apparatus", "গলজি বস্তু", "Packages and sends out proteins."],
  mito: ["Mitochondrion", "মাইটোকন্ড্রিয়া", "Releases energy from food by respiration."],
  ribo: ["Ribosomes", "রাইবোজোম", "Build proteins."],
  vacuole: ["Vacuole", "কোষগহ্বর", "Stores cell sap and keeps the cell firm."],
};
const lab = (id, at) => ({ id, en: CELL_INFO[id][0], bn: CELL_INFO[id][1], at });
const ENV_AT = [585 + 82 * Math.cos(-2.3), 340 + 72 * Math.sin(-2.3)], RER_AT = RER[3][16], SER_AT = [580, 445];
const envAt = (a) => [585 + 82 * Math.cos(a), 340 + 72 * Math.sin(a)];

function buildCell(lang, portrait) {
  const tl = new Timeline(), R = rng(1709);
  const M = portrait ? ([x, y]) => [x + PORT_DX, y + PORT_DY] : (p) => p;
  const MP = (pts) => pts.map(M);
  const { ribo } = cellDots();
  title(tl, lang, portrait, "Plant cell", "উদ্ভিদ কোষ", "Class 9 Biology", "নবম শ্রেণি, জীববিজ্ঞান");
  tl.wait(140);
  // 1 · cell wall: a green double line broken by four plasmodesmata, the band filled (1.2 s)
  const outer = rrect(...CELL.outer), inner = rrect(...CELL.inner);
  const wallO = cutGaps(outer, CELL.gapsO, 11, true).map((p, i) => MP(wobble(p, 1.6, 11 + i * 5)));
  const wallI = cutGaps(inner, CELL.gapsI, 11, true).map((p, i) => MP(wobble(p, 1.6, 12 + i * 5)));
  const tWall = tl.t;
  seq(tl, wallO, 700, { w: 3.4, c: "green", tag: "p:wall" });
  seq(tl, wallI, 500, { w: 2, c: "green", tag: "p:wall" });
  const oP = MP(outer), iP = MP(inner);
  fxAt(tl, tWall + 900, 400, (ctx, p, _, pal) => {
    ctx.globalAlpha = p; ctx.fillStyle = pal.fWall;
    ctx.beginPath(); oP.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); iP.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.fill("evenodd");
  }, "p:wall");
  // 2 · membrane (0.6 s), 3 · cytoplasm: a soft mottled jelly (0.3 s)
  const mem = rrect(...CELL.mem);
  S(tl, MP(wobble(mem, 1.2, 13)), 600, { w: 2.4, c: "mint", tag: "p:membrane" });
  const memP = MP(mem), cc = M([800, 450]);
  tl.fx(300, (ctx, p, _, pal) => {
    ctx.save(); pathOf(ctx, memP, true); ctx.clip();
    const gr = ctx.createRadialGradient(cc[0], cc[1], 40, cc[0], cc[1], 420);
    gr.addColorStop(0, pal.dark ? "rgba(110,160,120,.13)" : "rgba(12,166,120,.08)"); gr.addColorStop(1, pal.dark ? "rgba(110,160,120,.06)" : "rgba(12,166,120,.04)");
    ctx.globalAlpha = p; ctx.fillStyle = gr; ctx.fillRect(cc[0] - 400, cc[1] - 300, 800, 600);
    let pat = CYTO_PAT.get(ctx);
    if (!pat || pat.dark !== pal.dark) { pat = { p: ctx.createPattern(cytoTile(pal.dark), "repeat"), dark: pal.dark }; pat.p.setTransform?.(new DOMMatrix().scale(1.7)); CYTO_PAT.set(ctx, pat); }
    ctx.fillStyle = pat.p; ctx.fillRect(cc[0] - 400, cc[1] - 300, 800, 600);
    ctx.restore();
  }, { tag: "p:cyto" });
  // 4 · vacuole + tonoplast
  const [vx, vy, vrx, vry, vr] = CELL.vac;
  S(tl, MP(wobble(ellipse(vx, vy, vrx, vry, { rot: vr, n: 110 }), 1.3, 21)), 380, { w: 2.8, c: "sky", fill: "fSky", tag: "p:vacuole" });
  S(tl, MP(wobble(ellipse(vx, vy, vrx - 5, vry - 5, { rot: vr, n: 110 }), 0.9, 22)), 140, { w: 1.6, c: "skyL", tag: "p:vacuole" });
  // 5 · nucleus: fill, porous double envelope, chromatin
  const [nx, ny, nrx, nry] = CELL.nuc, nucP = MP(ellipse(nx, ny, nrx, nry, { n: 72, turn: 1 }));
  tl.fx(120, (ctx, p, _, pal) => { ctx.globalAlpha = p; ctx.fillStyle = pal.fCoral; pathOf(ctx, nucP, true); ctx.fill(); }, { tag: "p:nucleus" });
  const poreA = Array.from({ length: 10 }, (_, i) => (i * TAU) / 10 + 0.2);
  const ring = (rx, ry) => poreA.map((a) => [nx + Math.cos(a) * rx, ny + Math.sin(a) * ry]);
  seq(tl, cutGaps(ellipse(nx, ny, nrx, nry, { n: 140, turn: 1 }), ring(nrx, nry), 5.5, true).map(MP), 300, { w: 2.6, c: "coral", tag: "p:nucleus" });
  seq(tl, cutGaps(ellipse(nx, ny, nrx - 7, nry - 7, { n: 130, turn: 1 }), ring(nrx - 7, nry - 7), 5.5, true).map(MP), 200, { w: 1.5, c: "coral", tag: "p:nucleus" });
  for (let k = 0; k < 7; k++) {
    const a = (k * TAU) / 7 + R() * 0.6, rr = 0.4 + R() * 0.2;
    let x = nx + Math.cos(a) * nrx * rr, y = ny + Math.sin(a) * nry * rr, h = a + Math.PI / 2;
    const pts = [[x, y]];
    for (let s2 = 0; s2 < 8; s2++) {
      h += (R() - 0.5) * 1.6;
      const x2 = x + Math.cos(h) * 6, y2 = y + Math.sin(h) * 6;
      if (Math.hypot(x2 - 600, y2 - 350) < 30 || inEll(x2, y2, nx, ny, nrx, nry) > 0.7) { h += 2; continue; }
      x = x2; y = y2; pts.push([x, y]);
    }
    if (pts.length > 2) S(tl, MP(smooth(pts, 4)), 40, { w: 1.6, c: "coralD", tag: "p:nucleus" });
  }
  // 6 · nucleolus
  S(tl, MP(ellipse(...CELL.nucleolus, { n: 40 })), 200, { w: 1.8, c: "coral", fill: "coral", tag: "p:nucleolus" });
  // 7 · chloroplasts: double envelope, thylakoid stroma line, three grana stacks of four
  const { chlL, chlW, mitL, mitW } = CELL;
  for (const [cx, cy, rot] of CELL.chl) {
    S(tl, MP(wobble(lens(cx, cy, chlL, chlW, rot), 0.7, cx)), 90, { w: 2.4, c: "mint", fill: "fMint", tag: "p:chloro" });
    S(tl, MP(xf(seg(-33, 0, 33, 0, 8), cx, cy, rot)), 30, { w: 1.1, c: "mint", tag: "p:chloro" });
    const grana = [];
    for (const gx of [-21, 0, 21]) for (const gy of [-7.5, -2.5, 2.5, 7.5]) grana.push(MP(xf([[gx - 6, gy], [gx + 6, gy]], cx, cy, rot)));
    tl.fx(70, (ctx, p, _, pal) => {
      ctx.strokeStyle = pal.green; ctx.lineWidth = 2.6 * (pal.kw ?? 1); ctx.lineCap = "round";
      const n = Math.ceil(grana.length * p);
      for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.moveTo(...grana[i][0]); ctx.lineTo(...grana[i][1]); ctx.stroke(); }
    }, { tag: "p:chloro" });
  }
  // 8 · mitochondria: outer membrane, filled folded cristae
  for (const [cx, cy, rot] of CELL.mit) {
    S(tl, MP(capsule(cx, cy, mitL, mitW, rot)), 80, { w: 2.4, c: "mito", fill: "fMito", tag: "p:mito" });
    const z = [[-27, 0]];
    for (let i = 0; i < 7; i++) z.push([-21 + i * 7, i % 2 ? 9 : -9]);
    z.push([27, 0]);
    const cr = MP(xf(z, cx, cy, rot));
    tl.fx(70, (ctx, p, _, pal) => {
      ctx.globalAlpha = p; ctx.strokeStyle = pal.mito; ctx.lineWidth = 1.7 * (pal.kw ?? 1); ctx.lineJoin = "round";
      ctx.beginPath(); cr.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    }, { tag: "p:mito" });
  }
  // 9 · rough ER, studded with ribosomes every 9 px
  RER.forEach((arc, k) => {
    S(tl, MP(arc), 110, { w: 2, c: "sky", tag: "p:rer" });
    const dots = [];
    let acc = 0;
    for (let i = 1; i < arc.length; i++) {
      const [x0, y0] = arc[i - 1], [x1, y1] = arc[i], d = Math.hypot(x1 - x0, y1 - y0);
      acc += d;
      if (acc >= 11) { acc -= 11; const nxv = -(y1 - y0) / d, nyv = (x1 - x0) / d; dots.push(M([x1 - nxv * 3.8, y1 - nyv * 3.8])); }
    }
    tl.fx(40, (ctx, p, _, pal) => {
      ctx.fillStyle = pal.sky;
      const n = Math.ceil(dots.length * p);
      for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.arc(dots[i][0], dots[i][1], 2.2, 0, TAU); ctx.fill(); }
    }, { tag: "p:rer" });
    if (k === 3) tl.wait(20);
  });
  // 10 · smooth ER: three tubes, no ribosomes
  const serLines = [];
  for (const c of SER) for (const o of [-2.8, 2.8]) serLines.push(MP(c.map(([x, y]) => [x, y + o])));
  seq(tl, serLines, 300, { w: 1.6, c: "skyL", tag: "p:ser" });
  // 11 · Golgi: five cisternae, vesicles budding off the convex side
  GOLGI.forEach((c) => S(tl, MP(c), 70, { w: 3.8, c: "sun", tag: "p:golgi" }));
  VESICLES.forEach(([x, y]) => S(tl, MP(ellipse(x, y, 5, 5, { n: 14, turn: 1 })), 25, { w: 1.6, c: "sun", fill: "fSun", tag: "p:golgi" }));
  // 12 · free ribosomes
  const rP = ribo.map(M);
  tl.fx(300, (ctx, p, _, pal) => {
    ctx.fillStyle = pal.fInk;
    const n = Math.ceil(rP.length * p);
    for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.arc(rP[i][0], rP[i][1], 3, 0, TAU); ctx.fill(); }
  }, { tag: "p:ribo" });
  // 13 · peroxisomes
  for (const [x, y] of CELL.per) {
    S(tl, MP(ellipse(x, y, 12, 12, { n: 24, turn: 1 })), 70, { w: 2, c: "mint", fill: "fMint", tag: "p:perox" });
    const c = M([x, y]);
    tl.fx(30, (ctx, p, _, pal) => { ctx.globalAlpha = p; ctx.fillStyle = pal.mint; ctx.beginPath(); ctx.arc(c[0], c[1], 4, 0, TAU); ctx.fill(); }, { tag: "p:perox" });
  }
  // 14 · plasmodesmata: each gap bridged by two thin parallel channels
  const bridges = [];
  for (const [gx, gy] of CELL.gapsO) {
    if (gy === 170 || gy === 730) { const y0 = gy === 170 ? 163 : 707, y1 = y0 + 30; bridges.push(seg(gx - 4, y0, gx - 4, y1, 4), seg(gx + 4, y0, gx + 4, y1, 4)); }
    else { const x0 = gx === 420 ? 413 : 1157, x1 = x0 + 30; bridges.push(seg(x0, gy - 4, x1, gy - 4, 4), seg(x0, gy + 4, x1, gy + 4, 4)); }
  }
  seq(tl, bridges.map(MP), 260, { w: 1.5, c: "green", tag: "p:plasmo" });
  tl.wait(120);
  // 15 · labels: columns chosen by where each part is, left then right
  // Each part offers a few anchor points on itself; the column search picks
  // the ones whose leaders cross nothing.
  const LC = (id, at, cand) => ({ ...lab(id, at), cand: [at, ...cand] });
  const left = [
    LC("rer", RER[3][4], [RER[3][8], RER[3][2], RER[2][5]]), LC("envelope", ENV_AT, [envAt(-2.7), envAt(-1.9), envAt(2.6)]),
    LC("nucleolus", [600, 350], [[590, 344], [582, 352]]), LC("nucleus", [556, 388], [[530, 360], [548, 300], [540, 395]]), LC("perox", [480, 400], []),
    LC("ser", SER_AT, [[560, 438], [600, 452]]), LC("membrane", [451, 530], [[451, 300], [451, 600], [451, 380]])
  ];
  const right = [
    LC("golgi", [790, 262], [[772, 252], [794, 276]]), LC("wall", [1171, 330], [[1171, 560], [1171, 600], [1171, 380]]), LC("chloro", [1080, 300], [[1100, 300], [1095, 612], [1020, 262]]),
    LC("mito", [1106, 415], [[1100, 400], [1112, 430]]), LC("plasmo", [1180, 450], []), LC("ribo", CELL.ribo, [[1124, 528]]), LC("vacuole", [1000, 540], [[1040, 470], [1060, 520], [980, 560]]), LC("cyto", CELL.cyto, [[930, 660], [960, 640]]),
  ];
  const obstacles = [
    ellipse(585, 340, 84, 74, { n: 48, turn: 1 }), ellipse(CELL.vac[0], CELL.vac[1], CELL.vac[2] + 3, CELL.vac[3] + 3, { rot: CELL.vac[4], n: 64, turn: 1 }),
    ...CELL.chl.map(([x, y, r]) => lens(x, y, CELL.chlL + 6, CELL.chlW + 6, r, 24)), ...CELL.mit.map(([x, y, r]) => capsule(x, y, CELL.mitL + 6, CELL.mitW + 6, r, 6)),
    ...CELL.per.map(([x, y]) => ellipse(x, y, 16, 16, { n: 16, turn: 1 })), [[722, 244], [800, 244], [800, 322], [722, 322], [722, 244]],
    [...RER[3], ...RER[0].slice().reverse(), RER[3][0]], [[540, 420], [664, 420], [664, 492], [540, 492], [540, 420]],
  ];
  let legend = null;
  if (portrait) legend = calloutLabels(tl, [...left, ...right], { center: M([800, 450]), M });
  else {
    columnLabels(tl, "cell", left, "L", { colX: 330, y0: 220, y1: 680, lang, obstacles });
    columnLabels(tl, "cell", right, "R", { colX: 1270, y0: 200, y1: 740, lang, obstacles });
  }
  // Hit tests in landscape ink space (portrait points are mapped back first).
  const chlP = CELL.chl.map(([x, y, r]) => lens(x, y, chlL + 2, chlW + 2, r)), mitP = CELL.mit.map(([x, y, r]) => capsule(x, y, mitL + 2, mitW + 2, r));
  const hit = [
    ["nucleolus", (x, y) => inEll(x, y, 600, 350, 25, 22) <= 1, [600, 350]],
    ["envelope", (x, y) => { const e = inEll(x, y, nx, ny, nrx, nry); return e > 0.76 && e < 1.16; }, ENV_AT],
    ["nucleus", (x, y) => inEll(x, y, nx, ny, nrx, nry) <= 0.76, [556, 388]],
    ["perox", (x, y) => CELL.per.some(([u, v]) => Math.hypot(x - u, y - v) < 16), CELL.per[1]],
    ["ribo", (x, y) => ribo.some(([u, v]) => Math.hypot(x - u, y - v) < 8), CELL.ribo],
    ["mito", (x, y) => mitP.some((p) => inPoly(x, y, p)), [1106, 415]],
    ["chloro", (x, y) => chlP.some((p) => inPoly(x, y, p)), [1080, 300]],
    ["golgi", (x, y) => x > 720 && x < 802 && y > 242 && y < 320, [760, 284]],
    ["rer", (x, y) => RER.some((a) => distPoly(x, y, a) < 7), RER_AT],
    ["ser", (x, y) => SER.some((a) => distPoly(x, y, a) < 8), SER_AT],
    ["vacuole", (x, y) => inEll(x, y, vx, vy, vrx, vry, vr) <= 1, [1000, 540]],
    ["plasmo", (x, y) => CELL.gapsO.some(([u, v]) => Math.hypot(x - u, y - v) < 17), [1180, 450]],
    ["wall", (x, y) => !inPoly(x, y, inner) && (inPoly(x, y, outer) || distPoly(x, y, outer) < 6), [1171, 330]],
    ["membrane", (x, y) => distPoly(x, y, mem) < 7, [451, 530]],
    ["cyto", (x, y) => inPoly(x, y, mem), CELL.cyto],
  ].map(([id, test, at]) => ({ id, en: CELL_INFO[id][0], bn: CELL_INFO[id][1], tip: CELL_INFO[id][2], test, at: M(at) }));
  const inv = portrait ? ([x, y]) => [x - PORT_DX, y - PORT_DY] : (p) => p;
  return { kind: "cell", tl, hit, inv, legend };
}

// -------------------------------------------------- preset · human heart ---
const HEART_INFO = {
  ra: ["Right atrium", "ডান অলিন্দ", "Receives deoxygenated blood from the body."],
  rv: ["Right ventricle", "ডান নিলয়", "Pumps blood to the lungs."],
  la: ["Left atrium", "বাম অলিন্দ", "Receives oxygenated blood from the lungs."],
  lv: ["Left ventricle", "বাম নিলয়", "Pumps oxygenated blood to the whole body; its wall is the thickest."],
  sep: ["Septum", "সেপটাম", "The wall that keeps the two sides of the heart apart."],
  ao: ["Aorta", "মহাধমনী", "The largest artery: carries oxygenated blood to the body."],
  pa: ["Pulmonary artery", "ফুসফুসীয় ধমনী", "Carries deoxygenated blood to the lungs."],
  pv: ["Pulmonary veins", "ফুসফুসীয় শিরা", "Bring oxygenated blood back from the lungs."],
  svc: ["Superior vena cava", "ঊর্ধ্ব মহাশিরা", "Brings blood from the head and arms."],
  ivc: ["Inferior vena cava", "নিম্ন মহাশিরা", "Brings blood from the lower body."],
};
const closedCurve = (pts, k = 7) => { const s = smooth([...pts, pts[0], pts[1]], k); return s.slice(0, s.length - k); };
function tubeOf(center, w) {
  const c = smooth(center, 6), L = [], Rr = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    L.push([c[i][0] - (dy / d) * (w / 2), c[i][1] + (dx / d) * (w / 2)]);
    Rr.push([c[i][0] + (dy / d) * (w / 2), c[i][1] - (dx / d) * (w / 2)]);
  }
  return { L, R: Rr, poly: L.concat(Rr.slice().reverse()) };
}
function buildHeart(lang, portrait) {
  const tl = new Timeline(), kw = 1;
  const M = portrait ? ([x, y]) => [x + PORT_DX, y + PORT_DY] : (p) => p;
  const MP = (pts) => pts.map(M);
  title(tl, lang, portrait, "Human heart", "মানব হৃৎপিণ্ড", "front view: the heart's left is on your right", "সামনে থেকে: হৃৎপিণ্ডের বাম দিক আপনার ডানে");
  tl.wait(140);
  const vessel = (center, w, c, fillKey, dur, tag) => {
    const t = tubeOf(center, w), poly = MP(t.poly), t0 = tl.t;
    fxAt(tl, t0 + dur * 0.55, 260, (ctx, p, _, pal) => {
      ctx.globalAlpha = p; ctx.fillStyle = pal.board; pathOf(ctx, poly, true); ctx.fill(); ctx.fillStyle = pal[fillKey]; ctx.fill();
    }, tag);
    S(tl, MP(t.L), dur / 2, { w: 2.2 * kw, c, tag });
    S(tl, MP(t.R), dur / 2, { w: 2.2 * kw, c, tag });
    return t;
  };
  // Behind the heart first: right pulmonary artery, inferior vena cava.
  vessel([[838, 268], [790, 262], [745, 262], [700, 268]], 24, "sky", "fSky", 240, "h:pa");
  vessel([[612, 452], [588, 520], [574, 600], [570, 668]], 32, "sky", "fSky", 260, "h:ivc");
  // Myocardium and chambers.
  const outline = closedCurve([[700, 318], [650, 330], [612, 372], [598, 440], [606, 520], [640, 590], [700, 650], [780, 700], [860, 735], [905, 742], [945, 715], [975, 650], [992, 560], [990, 470], [968, 400], [925, 352], [870, 325], [800, 312]]);
  const oP = MP(outline);
  fxAt(tl, tl.t + 500, 300, (ctx, p, _, pal) => { ctx.globalAlpha = p; ctx.fillStyle = pal.board; pathOf(ctx, oP, true); ctx.fill(); ctx.fillStyle = rgba(pal.coral, pal.dark ? 0.1 : 0.07); ctx.fill(); }, "h:wall");
  S(tl, MP(wobble(outline, 1.2, 5)), 800, { w: 3.2 * kw, tag: "h:wall" });
  const chamber = (pts, c, fill, tag) => S(tl, MP(wobble(closedCurve(pts), 0.8, pts[0][0])), 330, { w: 2 * kw, c, fill, tag });
  chamber([[640, 360], [700, 345], [770, 352], [790, 400], [785, 455], [700, 468], [628, 458], [615, 410]], "sky", "fSky", "h:ra");
  chamber([[630, 488], [700, 480], [785, 478], [792, 560], [800, 650], [760, 660], [700, 628], [650, 570]], "sky", "fSky", "h:rv");
  chamber([[822, 362], [900, 354], [955, 382], [970, 430], [958, 462], [880, 466], [817, 455], [812, 405]], "coral", "fCoral", "h:la");
  chamber([[840, 496], [895, 490], [930, 506], [938, 570], [920, 640], [895, 688], [868, 655], [850, 580]], "coral", "fCoral", "h:lv");
  // Valves: tricuspid (three cusps), mitral (two).
  const cusps = [[665, 680, 695], [700, 712, 725], [730, 744, 758]].map(([a, b, c]) => [[a, 467], [b, 494], [c, 467]]);
  seq(tl, cusps.map(MP), 240, { w: 1.6 * kw, c: "sky", tag: "h:rv" });
  seq(tl, [[[845, 463], [862, 490], [880, 464]], [[885, 464], [902, 490], [918, 463]]].map(MP), 180, { w: 1.6 * kw, c: "coral", tag: "h:lv" });
  // Great vessels: aorta with its three arch branches, then (in front) SVC, pulmonary trunk and left PA, pulmonary veins.
  vessel([[868, 470], [862, 400], [852, 320], [848, 250], [862, 195], [905, 170], [950, 178], [978, 210], [988, 262], [990, 330]], 40, "coral", "fCoral", 620, "h:ao");
  for (const [x0, y0, x1, y1] of [[880, 180, 874, 128], [906, 168, 906, 116], [932, 172, 940, 122]]) vessel([[x0, y0], [(x0 + x1) / 2, (y0 + y1) / 2], [x1, y1]], 14, "coral", "fCoral", 90, "h:ao");
  vessel([[690, 150], [690, 250], [694, 345]], 34, "sky", "fSky", 260, "h:svc");
  vessel([[760, 478], [775, 420], [792, 350], [815, 290], [842, 262]], 36, "sky", "fSky", 340, "h:pa");
  vessel([[838, 262], [890, 262], [940, 272], [1000, 285], [1040, 290]], 26, "sky", "fSky", 260, "h:pa");
  vessel([[966, 395], [1010, 388], [1050, 380]], 18, "coral", "fCoral", 140, "h:pv");
  vessel([[966, 440], [1010, 446], [1050, 452]], 18, "coral", "fCoral", 140, "h:pv");
  // Flow arrows: deoxygenated sky, oxygenated coral.
  const flows = [[690, 205, 0, 1, "sky"], [571, 610, 0, -1, "sky"], [708, 512, 0, 1, "sky"], [784, 410, 0.3, -1, "sky"], [1010, 286, 1, 0.12, "sky"], [1034, 383, -1, 0.15, "coral"], [1034, 449, -1, -0.15, "coral"], [882, 512, 0, 1, "coral"], [858, 420, -0.1, -1, "coral"], [989, 305, 0, 1, "coral"]];
  for (const [x, y, dx, dy, c] of flows) { const [shaft, head] = arrowPts(x, y, dx, dy, 26, 8); S(tl, MP(shaft), 40, { w: 2 * kw, c, tag: "h:flow" }); S(tl, MP(head), 30, { w: 2 * kw, c, tag: "h:flow" }); }
  tl.wait(120);
  const L = (id, at) => ({ id, en: HEART_INFO[id][0], bn: HEART_INFO[id][1], at });
  const left = [L("svc", [690, 210]), L("ra", [690, 410]), L("ivc", [578, 630]), L("rv", [712, 585]), L("pa", [800, 330])];
  const right = [L("ao", [950, 178]), L("pv", [1036, 446]), L("la", [900, 410]), L("lv", [896, 600]), L("sep", [818, 600])];
  let legend = null;
  if (portrait) legend = calloutLabels(tl, [...left, ...right], { center: M([800, 470]), M });
  else {
    columnLabels(tl, "heart", left, "L", { colX: 330, y0: 180, y1: 720, lang });
    columnLabels(tl, "heart", right, "R", { colX: 1270, y0: 180, y1: 720, lang });
  }
  const hit = [
    ["pv", (x, y) => x > 960 && x < 1056 && ((y > 370 && y < 405) || (y > 430 && y < 462)), [1036, 446]],
    ["ao", (x, y) => (y < 340 && x > 830 && distPoly(x, y, [[862, 400], [852, 320], [848, 250], [862, 195], [905, 170], [950, 178], [978, 210], [988, 262], [990, 330]]) < 22), [950, 178]],
    ["svc", (x, y) => Math.abs(x - 691) < 18 && y > 145 && y < 345, [690, 210]],
    ["ivc", (x, y) => distPoly(x, y, [[612, 452], [588, 520], [574, 600], [570, 668]]) < 17, [578, 630]],
    ["pa", (x, y) => distPoly(x, y, [[760, 478], [775, 420], [792, 350], [815, 290], [842, 262], [890, 262], [940, 272], [1000, 285], [1040, 290]]) < 18, [800, 330]],
    ["sep", (x, y) => x > 798 && x < 846 && y > 480 && y < 700, [818, 600]],
    ["ra", (x, y) => x > 610 && x < 795 && y > 340 && y < 470, [690, 410]],
    ["la", (x, y) => x > 808 && x < 975 && y > 350 && y < 468, [900, 410]],
    ["rv", (x, y) => x > 600 && x < 805 && y >= 470 && y < 700, [712, 585]],
    ["lv", (x, y) => x > 840 && x < 995 && y >= 470 && y < 745, [896, 600]],
  ].map(([id, test, at]) => ({ id, en: HEART_INFO[id][0], bn: HEART_INFO[id][1], tip: HEART_INFO[id][2], test, at: M(at) }));
  const inv = portrait ? ([x, y]) => [x - PORT_DX, y - PORT_DY] : (p) => p;
  return { kind: "heart", tl, hit, inv, legend };
}

// ------------------------------------------------- preset · solar system ---
const PLANETS = [
  ["Mercury", "বুধ", "The closest planet to the Sun.", 330, 7, "muted", "fInk"],
  ["Venus", "শুক্র", "The hottest planet.", 410, 12, "sun", "fSun"],
  ["Earth", "পৃথিবী", "The only planet known to have life.", 495, 13, "sky", "fSky"],
  ["Mars", "মঙ্গল", "The red planet.", 585, 9, "coral", "fCoral"],
  ["Jupiter", "বৃহস্পতি", "The largest planet.", 760, 38, "mito", "fMito"],
  ["Saturn", "শনি", "Famous for its bright rings.", 950, 31, "sun", "fSun"],
  ["Uranus", "ইউরেনাস", "It spins on its side.", 1160, 21, "skyL", "fSky"],
  ["Neptune", "নেপচুন", "The farthest planet from the Sun.", 1380, 20, "sky", "fSky"],
];
function buildSolar(lang, portrait) {
  const tl = new Timeline(), T = portrait ? ([x, y]) => [y, x] : (p) => p, TP = (pts) => pts.map(T), k = portrait ? 1.3 : 1;
  title(tl, lang, portrait, "Solar system", "সৌরজগৎ", "the eight planets in order", "আটটি গ্রহ, ক্রমানুসারে");
  tl.wait(140);
  const C = [-60, 450];
  const sunArc = Array.from({ length: 61 }, (_, i) => { const a = -1.25 + (2.5 * i) / 60; return [C[0] + Math.cos(a) * 250, C[1] + Math.sin(a) * 250]; });
  const sunDisk = TP(Array.from({ length: 73 }, (_, i) => { const a = (i / 72) * TAU; return [C[0] + Math.cos(a) * 250, C[1] + Math.sin(a) * 250]; }));
  fxAt(tl, tl.t + 200, 500, (ctx, p, _, pal) => { ctx.globalAlpha = p; ctx.fillStyle = pal.fSun; pathOf(ctx, sunDisk, true); ctx.fill(); }, "s:sun");
  S(tl, TP(sunArc), 500, { w: 3 * k, c: "sun", tag: "s:sun" });
  const rays = Array.from({ length: 13 }, (_, i) => { const a = -1.1 + (2.2 * i) / 12; return TP(seg(C[0] + Math.cos(a) * 264, C[1] + Math.sin(a) * 264, C[0] + Math.cos(a) * 284, C[1] + Math.sin(a) * 284, 2)); });
  seq(tl, rays, 300, { w: 2 * k, c: "sun", tag: "s:sun" });
  const placed = [];
  PLANETS.forEach(([, , , r], i) => {
    const amax = Math.min(Math.asin(Math.min(1, 405 / r)), 1.3);
    S(tl, TP(Array.from({ length: 49 }, (_, j) => { const a = -amax + (2 * amax * j) / 48; return [C[0] + Math.cos(a) * r, C[1] + Math.sin(a) * r]; })), 110, { w: 1.1 * k, c: "muted", tag: "s:orbit" });
    const sgn = i % 2 ? -1 : 1, a = sgn * 0.16;
    placed.push({ p: [C[0] + Math.cos(a) * r, C[1] + Math.sin(a) * r], sgn });
  });
  PLANETS.forEach(([en, bn, , , rad, c, fill], i) => {
    const { p, sgn } = placed[i], q = T(p), rr = rad * (portrait ? 1.15 : 1);
    S(tl, ellipse(q[0], q[1], rr, rr, { n: Math.max(16, Math.round(rr * 1.6)), turn: 1 }), 90, { w: 2 * k, c, fill, fillAlpha: 1, tag: "s:" + en });
    if (en === "Earth") seq(tl, [ellipse(q[0] - 3, q[1] - 3, 4, 3, { n: 10 }), ellipse(q[0] + 4, q[1] + 4, 3, 2, { n: 8 })], 60, { w: 2, c: "mint", tag: "s:" + en });
    if (en === "Jupiter") seq(tl, [-12, -3, 8].map((dy) => { const h = Math.sqrt(rr * rr - dy * dy) * 0.92; return seg(q[0] - h, q[1] + dy, q[0] + h, q[1] + dy, 8); }), 120, { w: 2.2, c: "sun", tag: "s:" + en });
    if (en === "Saturn") S(tl, ellipse(q[0], q[1], rr * 1.9, rr * 0.45, { rot: -0.25, n: 48 }), 120, { w: 2.2, c: "ink", tag: "s:" + en });
    const dir = portrait ? [sgn, 0] : [0, sgn];
    inlineLabel(tl, q, dir, rr + (en === "Saturn" && !portrait ? 18 : 14) + (portrait ? 8 : 0), en, bn, lang, { k: portrait ? 1.25 : 1 });
  });
  tl.text(lang === "bn" ? "মাপ অনুযায়ী নয় · Not to scale" : "Not to scale · মাপ অনুযায়ী নয়", portrait ? 860 : 1560, portrait ? 1560 : 860, { font: scaleFont('500 18px Jost, "Hind Siliguri", sans-serif', k), c: "muted", align: "right", dur: 200, tag: "label" });
  const hit = PLANETS.map(([en, bn, tipText, , rad], i) => ({ id: en, en, bn, tip: tipText, at: T(placed[i].p), test: (x, y) => Math.hypot(x - placed[i].p[0], y - placed[i].p[1]) < rad + 12 }));
  hit.push({ id: "Sun", en: "Sun", bn: "সূর্য", tip: "The star at the centre of the solar system.", at: T([120, 450]), test: (x, y) => Math.hypot(x - C[0], y - C[1]) < 262 });
  return { kind: "solar", tl, hit, inv: T };
}

// ------------------------------------------------ preset · simple circuit ---
function buildCircuit(lang, portrait) {
  const tl = new Timeline(), T = portrait ? ([x, y]) => [y, x] : (p) => p, TP = (pts) => pts.map(T), k = portrait ? 1.3 : 1, w = 3 * k;
  title(tl, lang, portrait, "Simple circuit", "সরল বর্তনী", "Class 9 Physics · a series circuit", "নবম শ্রেণি, পদার্থবিজ্ঞান · শ্রেণি বর্তনী");
  tl.wait(140);
  const W = (pts, dur = 160, tag = "c:wire") => S(tl, TP(pts), dur, { w, tag });
  // Cell on the left side: long plate (+) above, short thick plate (−) below.
  W(seg(520, 436, 520, 250, 12));
  W(seg(520, 250, 670, 250, 10));
  S(tl, TP(seg(490, 436, 550, 436, 6)), 80, { w: 3 * k, tag: "c:cell" });
  S(tl, TP(seg(506, 462, 534, 462, 4)), 70, { w: 7 * k, tag: "c:cell" });
  tl.text("+", ...T([566, 446]), { font: scaleFont("600 28px Jost, sans-serif", k), dur: 60, tag: "c:cell", align: "center" });
  tl.text("−", ...T([552, 482]), { font: scaleFont("600 28px Jost, sans-serif", k), dur: 60, tag: "c:cell", align: "center" });
  // Switch (closed) on the top side.
  for (const x of [670, 740]) S(tl, TP(ellipse(x, 250, 4.5, 4.5, { n: 14, turn: 1 })), 40, { w: 2.2 * k, fill: "ink", tag: "c:switch" });
  S(tl, TP(seg(670, 250, 738, 243, 6)), 90, { w: 3 * k, tag: "c:switch" });
  W(seg(740, 250, 1080, 250, 20));
  // Resistor (zigzag) on the right side.
  W(seg(1080, 250, 1080, 380, 10));
  const zz = [[1080, 380]];
  for (let i = 0; i < 7; i++) zz.push([1080 + (i % 2 ? -15 : 15), 390 + i * 18.5]);
  zz.push([1080, 520]);
  S(tl, TP(zz), 220, { w, c: "ink", tag: "c:res" });
  W(seg(1080, 520, 1080, 650, 10));
  // Bulb on the bottom side.
  W(seg(1080, 650, 830, 650, 14));
  S(tl, TP(ellipse(800, 650, 30, 30, { n: 40, turn: 1.02 })), 160, { w, c: "sun", fill: "fSun", tag: "c:bulb" });
  seq(tl, [seg(779, 629, 821, 671, 4), seg(821, 629, 779, 671, 4)].map(TP), 90, { w: 2.4 * k, c: "sun", tag: "c:bulb" });
  W(seg(770, 650, 520, 650, 14));
  W(seg(520, 650, 520, 462, 10));
  // Conventional current: out of +, round the circuit, back into −.
  for (const [x, y, dx, dy] of [[502, 330, 0, -1], [900, 232, 1, 0], [1098, 588, 0, 1], [650, 668, -1, 0]]) {
    const [shaft, head] = arrowPts(x, y, dx, dy, 50, 11);
    S(tl, TP(shaft), 60, { w: 2.6 * k, c: "coral", tag: "c:current" });
    S(tl, TP(head), 40, { w: 2.6 * k, c: "coral", tag: "c:current" });
  }
  tl.wait(100);
  const lbl = (at, dir, d, en, bn, c) => inlineLabel(tl, T(at), portrait ? [dir[1], dir[0]] : dir, d * (portrait ? 1.2 : 1), en, bn, lang, { c, k: portrait ? 1.25 : 1 });
  lbl([490, 449], [-1, 0], 22, "Cell", "কোষ");
  lbl([705, 247], [0, -1], 22, "Switch", "সুইচ");
  lbl([1095, 450], [1, 0], 26, "Resistor", "রোধ");
  lbl([800, 680], [0, 1], 16, "Bulb", "বাল্ব");
  lbl([900, 226], [0, -1], 18, "Current", "তড়িৎপ্রবাহ", "coral");
  const loop = [[520, 250], [1080, 250], [1080, 650], [520, 650], [520, 250]];
  const hit = [
    ["cell", "Cell", "কোষ", "Pushes charge round the circuit: the long plate is +, the short plate −.", (x, y) => x > 482 && x < 572 && y > 422 && y < 486, [520, 449]],
    ["switch", "Switch", "সুইচ", "Opens or closes the circuit.", (x, y) => x > 660 && x < 750 && y > 232 && y < 262, [705, 247]],
    ["res", "Resistor", "রোধ", "Limits the current.", (x, y) => Math.abs(x - 1080) < 24 && y > 376 && y < 524, [1080, 450]],
    ["bulb", "Bulb", "বাল্ব", "Turns electrical energy into light.", (x, y) => Math.hypot(x - 800, y - 650) < 36, [800, 650]],
    ["current", "Current", "তড়িৎপ্রবাহ", "Conventional current flows from + to − through the circuit.", (x, y) => distPoly(x, y, loop) < 22, [900, 250]],
  ].map(([id, en, bn, tipText, test, at]) => ({ id, en, bn, tip: tipText, test, at: T(at) }));
  return { kind: "circuit", tl, hit, inv: T };
}
const PRESETS = { cell: buildCell, heart: buildHeart, solar: buildSolar, circuit: buildCircuit };

// ------------------------------------------------ P2 · the creative question ---
// Given data is held together with no-break spaces, so a line never ends on "(g =".
const NB = "\u00a0";
// The board writes Bangla only on the Bangla page; rupok.app/ is English only.
const Q_LINES = document.documentElement.lang.startsWith("bn") ? [
  `একটি বলকে 19.6${NB}m${NB}s⁻¹ বেগে খাড়া উপরের দিকে নিক্ষেপ করা হলো। (g${NB}=${NB}9.8${NB}m${NB}s⁻²)`,
  "গ. বলটি সর্বোচ্চ কত উচ্চতায় উঠবে?",
  "ঘ. নিক্ষেপের 3 s পর বলটির বেগ ও অবস্থান নির্ণয় করো।",
] : [
  `A ball is thrown straight up at 19.6${NB}m${NB}s⁻¹. (g${NB}=${NB}9.8${NB}m${NB}s⁻²)`,
  "(c) How high does the ball rise?",
  "(d) Find its velocity and position 3 s after it is thrown.",
];
const WORK_GA = ["v² = u² − 2gh", "0 = (19.6)² − 2 × 9.8 × h", "h = 384.16 ÷ 19.6", "h = 19.6 m"];
const WORK_GHA = [`v = u − gt = 19.6 − 9.8 × 3 = −9.8${NB}m${NB}s⁻¹`, `(moving down at 9.8${NB}m${NB}s⁻¹)`, "h = ut − ½gt² = 19.6 × 3 − ½ × 9.8 × 3²", "h = 58.8 − 44.1 = 14.7 m"];
const P2_NONWORK = new Set(["q", "scrawl", "lasso", "conv", "head"]);

function layoutFor(portrait) {
  return portrait
    ? { W: 900, H: 1600, q: { x: 60, y: 130, maxW: 790, lh: 50 }, scrawl: { x: 470 }, ga: { x: 60, maxX: 870 }, gha: { x: 60, maxX: 870 }, formula: { x: 60, y: 120 }, graph: { ox: 130, oy: 700, w: 680, h: 460 }, stage: { x0: 60, x1: 840, y0: 840, y1: 1540 } }
    : { W: 1600, H: 900, q: { x: 100, y: 128, maxW: 1060, lh: 52 }, scrawl: { x: 1214, y: 150 }, ga: { x: 100, y: 372, maxX: 800 }, gha: { x: 880, y: 372, maxX: 1566 }, formula: { x: 110, y: 120 }, graph: { ox: 180, oy: 760, w: 600, h: 500 }, stage: { x0: 880, x1: 1520, y0: 190, y1: 720 } };
}
function wrapWords(str, font, maxW, size = 31) {
  const words = str.split(" "), lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (cur && measureRuns(font, size, next) > maxW) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}
/** Superscripts on the board: "Hind Siliguri" has no ⁻ (U+207B), so "m s⁻¹" would fall
 * back to a raised hyphen. Split a line into runs and set superscripts in
 * Jost 600 at 0.6 size, raised, with a true minus. */
const SUP = { "⁻": "−", "¹": "1", "²": "2", "³": "3" };
function runsOf(str, font, size) {
  const sup = `600 ${Math.round(size * 0.6)}px Jost, system-ui, sans-serif`, out = [];
  let cur = "", isSup = false;
  const push = () => { if (cur) out.push({ s: cur, sup: isSup, font: isSup ? sup : font }); cur = ""; };
  for (const ch of str) { const k = ch in SUP; if (k !== isSup) { push(); isSup = k; } cur += k ? SUP[ch] : ch; }
  push();
  let x = 0;
  for (const r of out) { r.x = x; r.w = measure(r.font, r.s) + (r.sup ? 1 : 0); x += r.w; }
  return { runs: out, w: x, rise: size * 0.42 };
}
const measureRuns = (font, size, s) => runsOf(s, font, size).w;
function fillRuns(ctx, R, x, y) {
  for (const r of R.runs) { ctx.font = r.font; ctx.fillText(r.s, x + r.x + (r.sup ? 0.5 : 0), r.sup ? y - R.rise : y); }
}
/** Bangla typeset line revealed left to right; the headline bar (মাত্রা) of
 * each Bangla word is held back and drawn last, word by word, like a stroke. */
function bnLine(tl, str, x, y, font, size, tag, c = "ink") {
  const words = [], matra = matraOf(font, size), band = Math.max(1.6, size * 0.055), R = runsOf(str, font, size);
  let acc = 0;
  const sp = measure(font, " ");
  for (const w of str.split(" ")) {
    const ww = measureRuns(font, size, w);
    words.push({ x: x + acc, w: ww, bn: HAS_BN.test(w) });
    acc += ww + sp;
  }
  const W = R.w, bt = y - matra - band, bb = y - matra + band, dur = 320 + W * 0.85;
  tl.fx(dur, (ctx, p, _, pal) => {
    const p1 = clamp(p / 0.74), p2 = clamp((p - 0.74) / 0.26), sweep = x - 4 + (W + 8) * p1;
    ctx.fillStyle = pal[c] ?? c; ctx.textAlign = "left";
    ctx.save(); ctx.beginPath();
    for (const wd of words) {
      const r = Math.min(wd.x + wd.w + 2, sweep);
      if (r <= wd.x - 2) continue;
      if (wd.bn) { ctx.rect(wd.x - 2, y - size * 1.4, r - wd.x + 2, bt - (y - size * 1.4)); ctx.rect(wd.x - 2, bb, r - wd.x + 2, size * 0.9); }
      else ctx.rect(wd.x - 2, y - size * 1.4, r - wd.x + 2, size * 2.3);
    }
    ctx.clip(); fillRuns(ctx, R, x, y); ctx.restore();
    if (p2 > 0) {
      const bw = words.filter((w) => w.bn), n = bw.length;
      ctx.save(); ctx.beginPath();
      bw.forEach((wd, i) => { const q = clamp(p2 * n - i); if (q > 0) ctx.rect(wd.x - 2, bt - 0.5, (wd.w + 4) * q, bb - bt + 1); });
      ctx.clip(); fillRuns(ctx, R, x, y); ctx.restore();
    }
  }, { tag });
  tl.items.at(-1).type = true;
  return { x0: x, x1: x + W, y0: y - size, y1: y + size * 0.3 };
}
/** The selection lasso: a dashed mint loop that draws itself, then fades. */
function lassoFx(tl, b, hold, tag) {
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, rx = (b.x1 - b.x0) / 2 + 30, ry = (b.y1 - b.y0) / 2 + 20;
  const pts = wobble(ellipse(cx, cy, rx, ry, { n: 96, turn: 1.07, a0: -2.5 }), 2.4, Math.round(cx + cy));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum.at(-1);
  tl.fx(620, (ctx, p, tms, pal) => {
    ctx.globalAlpha = tms > hold - 280 ? clamp((hold - tms) / 280) : 1;
    ctx.strokeStyle = pal.mint; ctx.lineWidth = 2.6 * (pal.kw ?? 1); ctx.setLineDash([11, 8]); ctx.lineCap = "round";
    const L = total * p;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length && cum[i - 1] < L; i++) {
      if (cum[i] <= L) ctx.lineTo(pts[i][0], pts[i][1]);
      else { const f = (L - cum[i - 1]) / (cum[i] - cum[i - 1]); ctx.lineTo(lerp(pts[i - 1][0], pts[i][0], f), lerp(pts[i - 1][1], pts[i][1], f)); }
    }
    ctx.stroke(); ctx.setLineDash([]);
  }, { tag, until: hold });
  tl.items.at(-1).type = true;
  return { x0: cx - rx, y0: cy - ry, x1: cx + rx, y1: cy + ry };
}
// h = ut − ½gt² set in Jost italic 600: a stacked ½ and a superscript 2.
function typesetLayout(x, y) {
  const f = FONT.math, sp = measure(f, " ") * 0.85, out = [];
  let cx = x;
  for (const [s, pad, kind] of [["h"], ["=", 1], ["u"], ["t"], ["−", 1], ["½", 0, "frac"], ["g"], ["t"], ["2", 0, "sup"]]) {
    if (pad) cx += sp;
    const w = kind === "frac" ? measure(FONT.mathS, "2") + 12 : kind === "sup" ? measure(FONT.mathS, "2") + 2 : measure(f, s);
    out.push({ s, kind, x: cx, w, cx: cx + w / 2, cy: y - 18 });
    cx += w + (pad ? sp : kind === "frac" ? 4 : 0);
  }
  return { toks: out, x0: x, x1: cx, y };
}
function drawTok(ctx, tok, x, y, pal) {
  ctx.fillStyle = pal.inkS;
  if (tok.kind === "frac") {
    ctx.font = FONT.mathS; ctx.textAlign = "center";
    ctx.fillText("1", x + tok.w / 2, y - 25); ctx.fillText("2", x + tok.w / 2, y + 11);
    ctx.fillRect(x + 2, y - 19, tok.w - 4, 2.6);
  } else if (tok.kind === "sup") { ctx.font = FONT.mathS; ctx.textAlign = "left"; ctx.fillText("2", x + 1, y - 25); }
  else { ctx.font = FONT.math; ctx.textAlign = "left"; ctx.fillText(tok.s, x, y); }
  ctx.textAlign = "left";
}
/** Convert to maths: each handwritten glyph shrinks to its centroid while its
 * typeset twin grows from there and flies home; staggered 40 ms outward from
 * "=", then a mint underline sweeps under the result. Under reduced motion it
 * cross-fades in place. */
function convertFx(tl, glyphs, ts, reduce, ticks, w) {
  const n = Math.min(glyphs.length, ts.toks.length), eq = 1, each = 520, dur = each + 40 * (n - 1 - eq) + 40;
  const t0 = tl.t;
  for (let i = 0; i < n; i++) ticks.push(t0 + Math.abs(i - eq) * 40 + each * 0.55);
  tl.fx(dur, (ctx, p, tms, pal) => {
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (let i = 0; i < n; i++) {
      const g = glyphs[i], tok = ts.toks[i], q = clamp((tms - Math.abs(i - eq) * 40) / each), e = inOut3(q);
      if (e < 0.999) {
        ctx.save();
        if (reduce) ctx.globalAlpha = 1 - q;
        else { ctx.translate(g.cx, g.cy); ctx.scale(1 - e, 1 - e); ctx.translate(-g.cx, -g.cy); }
        ctx.strokeStyle = pal.ink; ctx.lineWidth = w * (pal.kw ?? 1);
        for (const s of g.strokes) pathOf(ctx, s), ctx.stroke();
        ctx.restore();
      }
      if (e > 0.001) {
        ctx.save();
        if (reduce) { ctx.globalAlpha = q; drawTok(ctx, tok, tok.x, ts.y, pal); }
        else { ctx.translate(lerp(g.cx, tok.cx, e), lerp(g.cy, tok.cy, e)); ctx.scale(e, e); drawTok(ctx, tok, -tok.w / 2, 18, pal); }
        ctx.restore();
      }
    }
  }, { tag: "conv" });
  tl.items.at(-1).type = true;
  const r = { t0, t1: tl.t };
  // The AI's answer is marked: a mint rule sweeps under it.
  tl.fx(320, (ctx, p, _, pal) => {
    ctx.strokeStyle = pal.mint; ctx.lineWidth = 3 * (pal.kw ?? 1); ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(ts.x0 - 4, ts.y + 22); ctx.lineTo(ts.x0 - 4 + (ts.x1 - ts.x0 + 8) * outCubic(p), ts.y + 22); ctx.stroke();
  }, { tag: "conv" });
  tl.items.at(-1).type = true;
  return r;
}
function underline(tl, line, tag) {
  const x0 = line.x - 4, x1 = line.x + line.w + 2;
  S(tl, wobble(seg(x0, line.y + 13, x1, line.y + 12, 20), 1, 3), 160, { w: 3, c: "mint", tag });
  S(tl, wobble(seg(x0 + 6, line.y + 21, x1 + 4, line.y + 20, 20), 1, 4), 140, { w: 3, c: "mint", tag });
}

function buildP2(lay, style, reduce) {
  const tl = new Timeline(), m = { ticks: [], menus: [] }, portrait = lay.H > lay.W;
  tl.wait(150);
  // The question, typeset (Bangla first-class; মাত্রা last).
  let y = lay.q.y;
  const para = Q_LINES.map((txt) => {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const line of wrapWords(txt, FONT.q, lay.q.maxW)) {
      const r = bnLine(tl, line, lay.q.x, y, FONT.q, 32, "q");
      b.x0 = Math.min(b.x0, r.x0); b.x1 = Math.max(b.x1, r.x1); b.y0 = Math.min(b.y0, r.y0); b.y1 = Math.max(b.y1, r.y1);
      y += lay.q.lh;
      tl.wait(60);
    }
    return b;
  });
  m.q1 = tl.t; m.qBottom = y;
  // The teacher's margin scrawl: rushed joined-up hand, letters touching.
  tl.wait(250);
  const sx = lay.scrawl.x, sy = portrait ? y + 46 : lay.scrawl.y + 48;
  const scrW = 3.8;
  const scr = writeHand(tl, "h = ut − ½gt²", sx, sy, { style: "cursive", size: 44, wob: 0.12, seed: 7, slant: 15, track: 0.74, jit: 0.14, drift: 6, w: scrW, speed: 0.95, tag: "scrawl" })[0];
  m.s1 = tl.t;
  // Lasso → AI ▾ → Convert to maths.
  tl.wait(200);
  const sb = bbox(scr.glyphs.flatMap((g) => g.strokes));
  const ts = typesetLayout(sx, sy);
  const hold1 = 620 + 900 + 900;
  m.menus.push({ id: "convert", box: lassoFx(tl, sb, hold1, "lasso"), t0: tl.t, t1: tl.t + 900 });
  tl.wait(900);
  m.c = convertFx(tl, scr.glyphs, ts, reduce, m.ticks, scrW);
  m.formula = { x0: ts.x0, x1: ts.x1, y: sy };
  tl.wait(350);
  // Solve this (গ): lasso the part, then the working, in handwriting, in its column.
  const gaTop = portrait ? sy + 80 : lay.ga.y;
  const hold2 = 620 + 850 + 500;
  m.menus.push({ id: "solve-ga", box: lassoFx(tl, para[1], hold2, "lasso"), t0: tl.t, t1: tl.t + 850 });
  tl.wait(850);
  const head = (txt, x, yy) => { tl.text(txt, x, yy, { font: '700 26px "Hind Siliguri", "Hind Siliguri", sans-serif', c: "mint", dur: 120, gap: 40, tag: "head" }); };
  const hand = { style, size: 38, w: 4, speed: 1.1, tag: "work", wob: 0.018, lineH: 64, indent: 0, taper: true };
  m.ga0 = tl.t;
  head("গ.", lay.ga.x, gaTop);
  let wy = gaTop + 58, last = null;
  WORK_GA.forEach((s2, i) => {
    const ls = writeHand(tl, s2, lay.ga.x, wy, { ...hand, seed: 31 + i * 13, maxX: lay.ga.maxX, w: i === 3 ? 4.6 : 4 });
    wy += 64 * ls.length; last = ls.at(-1); tl.wait(110);
  });
  underline(tl, last, "work");
  m.ga1 = tl.t; m.gaBottom = wy;
  m.answerGa = { x: last.x, y: last.y, w: last.w };
  tl.wait(400);
  // Solve this (ঘ), in the right-hand column; a chalk rule divides the board.
  m.menus.push({ id: "solve-gha", box: lassoFx(tl, para[2], hold2, "lasso"), t0: tl.t, t1: tl.t + 850 });
  tl.wait(850);
  m.gha0 = tl.t;
  const ghaTop = portrait ? wy + 40 : lay.gha.y;
  if (!portrait) S(tl, wobble(seg(840, ghaTop - 20, 842, 790, 30), 1.2, 9), 260, { w: 1.6, c: "lead", tag: "work" });
  head("ঘ.", lay.gha.x, ghaTop);
  wy = ghaTop + 58;
  WORK_GHA.forEach((s2, i) => {
    const small = i === 1;
    const ls = writeHand(tl, s2, lay.gha.x + (small ? 8 : 0), small ? wy - 16 : wy, { ...hand, size: small ? 24 : 38, w: small ? 2.4 : i === 3 ? 4.6 : 4, lineH: 64, seed: 77 + i * 11, maxX: lay.gha.maxX, indent: 0 });
    wy += small ? 44 : 64 * ls.length; last = ls.at(-1); tl.wait(110);
  });
  underline(tl, last, "work");
  m.gha1 = tl.t; m.bottom = wy;
  return { kind: "p2", tl, m, style };
}

// ------------------------------------------------------- P3 · the graph ---
const fmt = (v) => { const s = (Math.round(v * 10) / 10).toFixed(1); return s.endsWith(".0") ? s.slice(0, -2) : s; };
function niceStep(v) {
  const raw = Math.max(v, 1e-6) / 4, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
function graphFrame(view, u, th) {
  const g = 9.8, s = Math.sin(th * DEG), T = (2 * u * s) / g, H = (u * s) ** 2 / (2 * g), R = (u * u * Math.sin(2 * th * DEG)) / g, ht = th >= 89.95;
  const xRaw = ht ? T : R, xs = niceStep(xRaw), xMax = Math.max(xs, Math.ceil(xRaw / xs - 1e-9) * xs);
  const ys = niceStep(H), yMax = Math.max(ys, Math.ceil(H / ys - 1e-9) * ys);
  return { ...view, u, th, T, H, R, ht, xRaw, xMax, yMax, xs, ys, cs: Math.cos(th * DEG), sn: s, X: (v) => view.ox + (v * view.w) / xMax, Y: (v) => view.oy - (v * view.h) / yMax };
}
function graphPoint(G, t, out) {
  const y = G.u * G.sn * t - 4.9 * t * t;
  out[0] = G.X(G.ht ? t : G.u * G.cs * t); out[1] = G.Y(Math.max(0, y));
  return out;
}
const GP = [0, 0];
const GFONT = '500 18px Jost, "Hind Siliguri", system-ui, sans-serif';
function drawAxes(ctx, G, pal, p) {
  const a = clamp(p / 0.45), b = clamp((p - 0.3) / 0.45), c = clamp((p - 0.6) / 0.4);
  ctx.strokeStyle = pal.ink; ctx.lineWidth = 2.4; ctx.lineCap = "round";
  const xe = G.ox + (G.w + 34) * a, ye = G.oy - (G.h + 34) * b;
  ctx.beginPath(); ctx.moveTo(G.ox - 6, G.oy); ctx.lineTo(xe, G.oy); ctx.stroke();
  if (b > 0) { ctx.beginPath(); ctx.moveTo(G.ox, G.oy + 6); ctx.lineTo(G.ox, ye); ctx.stroke(); }
  if (a >= 1) { ctx.beginPath(); ctx.moveTo(xe - 10, G.oy - 6); ctx.lineTo(xe, G.oy); ctx.lineTo(xe - 10, G.oy + 6); ctx.stroke(); }
  if (b >= 1) { ctx.beginPath(); ctx.moveTo(G.ox - 6, ye + 10); ctx.lineTo(G.ox, ye); ctx.lineTo(G.ox + 6, ye + 10); ctx.stroke(); }
  if (c <= 0) return;
  ctx.globalAlpha = c; ctx.font = GFONT; ctx.fillStyle = pal.muted; ctx.lineWidth = 1.6;
  ctx.textAlign = "center";
  for (let v = G.xs; v <= G.xMax + 1e-9; v += G.xs) { const x = G.X(v); ctx.beginPath(); ctx.moveTo(x, G.oy - 6); ctx.lineTo(x, G.oy + 6); ctx.stroke(); ctx.fillText(fmt(v), x, G.oy + 28); }
  ctx.textAlign = "right";
  for (let v = G.ys; v <= G.yMax + 1e-9; v += G.ys) { const y = G.Y(v); ctx.beginPath(); ctx.moveTo(G.ox - 6, y); ctx.lineTo(G.ox + 6, y); ctx.stroke(); ctx.fillText(fmt(v), G.ox - 12, y + 6); }
  ctx.fillText("0", G.ox - 10, G.oy + 24);
  ctx.fillStyle = pal.ink; ctx.font = "600 19px Jost, system-ui, sans-serif";
  ctx.textAlign = "left"; ctx.fillText(G.ht ? "t (s)" : "x (m)", G.ox + G.w + 22, G.oy + 30);
  ctx.textAlign = "center"; ctx.fillText(G.ht ? "h (m)" : "y (m)", G.ox, G.oy - G.h - 46);
  ctx.textAlign = "left"; ctx.globalAlpha = 1;
}
function drawCurve(ctx, G, pal, p) {
  const n = Math.max(2, Math.round(G.T / 0.02)), m = Math.round(n * p);
  if (m < 1) return;
  ctx.strokeStyle = pal.mint; ctx.lineWidth = 3.4; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath();
  for (let i = 0; i <= m; i++) { graphPoint(G, (G.T * i) / n, GP); i ? ctx.lineTo(GP[0], GP[1]) : ctx.moveTo(GP[0], GP[1]); }
  ctx.stroke();
}
function dot(ctx, x, y, r, fill, ring) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = fill; ctx.fill();
  if (ring) { ctx.lineWidth = 2; ctx.strokeStyle = ring; ctx.stroke(); }
}
function drawMarks(ctx, G, pal, p, question) {
  const a = clamp(p / 0.4), b = clamp((p - 0.3) / 0.4), c = clamp((p - 0.6) / 0.4);
  ctx.font = GFONT; ctx.lineWidth = 1.4;
  if (a > 0) {
    const tp = G.T / 2; graphPoint(G, tp, GP);
    const px = GP[0], py = GP[1];
    ctx.globalAlpha = a; ctx.strokeStyle = pal.muted; ctx.setLineDash([6, 7]);
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, G.oy); ctx.moveTo(px, py); ctx.lineTo(G.ox, py); ctx.stroke(); ctx.setLineDash([]);
    dot(ctx, px, py, 6.5, pal.sun);
    ctx.fillStyle = pal.ink; ctx.textAlign = "center"; ctx.font = "600 19px Jost, system-ui, sans-serif";
    ctx.fillText("maximum height", px, py - 36);
    ctx.font = GFONT; ctx.fillStyle = pal.muted;
    ctx.fillText(G.ht ? `(${fmt(tp)} s, ${fmt(G.H)} m)` : `(${fmt(G.R / 2)} m, ${fmt(G.H)} m)`, px, py - 14);
  }
  if (b > 0 && question && G.ht && G.T > 3) {
    graphPoint(G, 3, GP);
    ctx.globalAlpha = b; dot(ctx, GP[0], GP[1], 6.5, pal.coral);
    ctx.textAlign = "left"; ctx.fillStyle = pal.ink; ctx.font = '600 19px Jost, "Hind Siliguri", system-ui, sans-serif';
    ctx.fillText("part ঘ", GP[0] + 14, GP[1] - 6);
    ctx.font = GFONT; ctx.fillStyle = pal.muted; ctx.fillText(`(3 s, ${fmt(G.u * 3 - 4.9 * 9)} m)`, GP[0] + 14, GP[1] + 16);
  }
  if (c > 0) {
    const x = G.X(G.xRaw);
    ctx.globalAlpha = c; dot(ctx, x, G.oy, 6, pal.mint);
    ctx.textAlign = "left"; ctx.fillStyle = pal.ink; ctx.font = "600 19px Jost, system-ui, sans-serif";
    ctx.fillText(G.ht ? `lands at t = ${fmt(G.T)} s` : `R = ${fmt(G.R)} m`, x + 10, G.oy - 14);
  }
  ctx.globalAlpha = 1; ctx.textAlign = "left";
}
function drawFormula(ctx, x, y, pal, p) {
  const parts = [["h = 19.6", FONT.math, 0], ["t", FONT.math, 0], [" − 4.9", FONT.math, 0], ["t", FONT.math, 0], ["2", FONT.mathS, -25]];
  let W = 0;
  for (const [s, f] of parts) W += measure(f, s) + (f === FONT.mathS ? 2 : 0);
  ctx.save(); ctx.beginPath(); ctx.rect(x - 6, y - 60, (W + 12) * p, 90); ctx.clip();
  ctx.fillStyle = pal.inkS; ctx.textAlign = "left";
  let cx = x;
  for (const [s, f, dy] of parts) { ctx.font = f; ctx.fillText(s, cx + (dy ? 1 : 0), y + dy); cx += measure(f, s) + (dy ? 2 : 0); }
  ctx.restore();
  return W;
}
function buildP3(lay) {
  const tl = new Timeline(), m = { menus: [] };
  tl.wait(150);
  const fxp = lay.formula;
  tl.fx(500, (ctx, p, _, pal) => drawFormula(ctx, fxp.x, fxp.y, pal, p), { tag: "formula" });
  tl.items.at(-1).type = true;
  let fw = 0;
  { const c = document.createElement("canvas").getContext("2d"); fw = drawFormula(c, 0, 0, PALS.dark ?? palette("dark"), 0); }
  tl.wait(300);
  const holdG = 620 + 850 + 900;
  m.menus.push({ id: "graph", box: lassoFx(tl, { x0: fxp.x, y0: fxp.y - 40, x1: fxp.x + fw, y1: fxp.y + 10 }, holdG, "lasso"), t0: tl.t, t1: tl.t + 850 });
  tl.wait(850);
  m.g0 = tl.t;
  const G = graphFrame(lay.graph, 19.6, 90);
  tl.fx(900, (ctx, p, _, pal) => drawAxes(ctx, G, pal, p), { tag: "graph" });
  tl.items.at(-1).type = true;
  tl.fx(1700, (ctx, p, _, pal) => drawCurve(ctx, G, pal, p), { tag: "graph" });
  tl.items.at(-1).pen = (p) => graphPoint(G, G.T * p, [0, 0]);
  tl.items.at(-1).type = true;
  tl.fx(800, (ctx, p, _, pal) => drawMarks(ctx, G, pal, p, true), { tag: "graph" });
  tl.items.at(-1).type = true;
  m.g1 = tl.t;
  tl.wait(350);
  const holdV = 620 + 850 + 400;
  m.menus.push({ id: "visualize", box: lassoFx(tl, { x0: G.ox - 50, y0: G.oy - G.h - 50, x1: G.ox + G.w + 60, y1: G.oy + 36 }, holdV, "lasso"), t0: tl.t, t1: tl.t + 850 });
  tl.wait(850);
  m.v = tl.t;
  return { kind: "p3", tl, m, G };
}
/** The magic pen's tip, including fx items that declare a pen path. An item
 * counts as being written only strictly before its end, so a page whose ink
 * time rests exactly on its last item lets the pen go. */
function penTip(tl, t) {
  for (const it of tl.items) {
    if (it.pen && t >= it.t0 && t < it.t1) { const [x, y] = it.pen((t - it.t0) / (it.t1 - it.t0)); return { x, y, active: true }; }
  }
  const r = tip(tl, t);
  if (r?.active) {
    let end = -Infinity;
    for (const it of tl.items) if ((it.kind === "stroke" || it.kind === "text") && it.t0 <= t && it.t1 > end) end = it.t1;
    if (t >= end - 1e-6) return { ...r, active: false, end };
  }
  return r;
}

// ------------------------------------------------- procedural textures ---
// Generated once per page load (idle chunks) and cached at module scope, so a
// remount reuses them; each mount still disposes its GPU copies.
const TEX = { normal: null, normalJob: null, rough: null, contact: null, rulerd: null, rulerl: null, keys: null };
function slateNormal(onDone) {
  if (TEX.normal) { onDone(TEX.normal); return () => {}; }
  const N = 1024, hgt = new Float32Array(N * N), data = new Uint8Array(N * N * 4), rows = new Float32Array(N), R = rng(77);
  for (let i = 0; i < N; i++) rows[i] = R();
  for (let pass = 0; pass < 4; pass++) for (let i = 0; i < N; i++) rows[i] = (rows[(i + N - 1) % N] + rows[i] * 2 + rows[(i + 1) % N]) / 4;
  let y = 0, stage = 0, id = 0, dead = false;
  const work = () => {
    if (dead) return;
    const t0 = performance.now();
    while (performance.now() - t0 < 7) {
      if (stage === 0) {
        for (let x = 0; x < N; x++) {
          const brush = rows[(y + (x >> 3)) & (N - 1)] * 0.9, fine = ih(x, y) * 0.32, pit = ih(x >> 1, (y >> 1) ^ 0x55) < 0.0045 ? -1.3 : 0;
          hgt[y * N + x] = brush + fine + pit;
        }
        if (++y === N) { y = 0; stage = 1; }
      } else {
        const ym = ((y + N - 1) & (N - 1)) * N, yp = ((y + 1) & (N - 1)) * N, yr = y * N;
        for (let x = 0; x < N; x++) {
          const nx = (hgt[yr + ((x + N - 1) & (N - 1))] - hgt[yr + ((x + 1) & (N - 1))]) * 1.1, ny = (hgt[yp + x] - hgt[ym + x]) * 1.1, inv = 1 / Math.sqrt(nx * nx + ny * ny + 1), o = (yr + x) * 4;
          data[o] = (nx * inv * 0.5 + 0.5) * 255; data[o + 1] = (ny * inv * 0.5 + 0.5) * 255; data[o + 2] = (inv * 0.5 + 0.5) * 255; data[o + 3] = 255;
        }
        if (++y === N) {
          const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
          t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
          TEX.normal = t; onDone(t); return;
        }
      }
    }
    id = idle(work);
  };
  id = idle(work);
  return () => { dead = true; cancelIdle(id); };
}
function slateRough() {
  if (TEX.rough) return TEX.rough;
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d"), R = rng(5);
  g.fillStyle = "rgb(219,219,219)"; g.fillRect(0, 0, 512, 512); g.lineCap = "round";
  // The ghost of old wiped chalk: broad, low-contrast duster swirls.
  for (let i = 0; i < 34; i++) {
    const cx = R() * 512, cy = R() * 512, r = 50 + R() * 170, a0 = R() * TAU, span = 0.8 + R() * 2.2;
    g.strokeStyle = `rgba(255,255,255,${0.035 + R() * 0.05})`; g.lineWidth = 18 + R() * 60;
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { g.beginPath(); g.arc(cx + ox, cy + oy, r, a0, a0 + span); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (TEX.rough = t);
}
function contactTex() {
  if (TEX.contact) return TEX.contact;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(0,0,0,0.55)"); r.addColorStop(0.55, "rgba(0,0,0,0.22)"); r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (TEX.contact = t);
}
/** Ruler: 0–20 m, ink-coloured ticks on a neutral blade (no warm wood). */
function rulerTex(dark) {
  const key = "ruler" + (dark ? "d" : "l");
  if (TEX[key]) return TEX[key];
  const c = document.createElement("canvas"); c.width = 160; c.height = 1024;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 160, 0); grd.addColorStop(0, dark ? "#41474e" : "#e3e6e0"); grd.addColorStop(1, dark ? "#33383e" : "#cfd3cc");
  g.fillStyle = grd; g.fillRect(0, 0, 160, 1024);
  g.fillStyle = dark ? "#eef0f2" : "#1d2125"; g.font = "700 40px Jost, system-ui, sans-serif"; g.textAlign = "left";
  for (let m = 0; m <= 20; m++) {
    const y = 1024 - 8 - (m / 20) * 1000, long = m % 5 === 0;
    g.fillRect(0, y - 2, long ? 64 : 36, 4);
    if (long) g.fillText(String(m), 72, y + (m === 0 ? -6 : m === 20 ? 34 : 14));
  }
  g.fillStyle = dark ? "#20c997" : "#0ca678"; g.font = "600 30px Jost, system-ui, sans-serif"; g.fillText("m", 108, 60);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (TEX[key] = t);
}
/** The clicker's key caps: ◀ in the left half, ▶ in the right. */
function keyTex() {
  if (TEX.keys) return TEX.keys;
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "#e9ecef";
  for (const [x, d] of [[64, -1], [192, 1]]) { g.beginPath(); g.moveTo(x + 26 * d, 64); g.lineTo(x - 18 * d, 36); g.lineTo(x - 18 * d, 92); g.closePath(); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (TEX.keys = t);
}
/** The stage's glass: one texture tile = 5 m × 5 m, minor lines every metre,
 * a major line every 5 m (offset in updateStage so one runs through the
 * launch point and the ground). */
const GRID = {};
function gridTex(dark) {
  if (GRID[dark]) return GRID[dark];
  const N = 512, c = document.createElement("canvas"); c.width = c.height = N;
  const g = c.getContext("2d");
  g.fillStyle = dark ? "#121619" : "#f3f6f4"; g.fillRect(0, 0, N, N);
  const line = (a) => (dark ? `rgba(110,235,190,${a})` : `rgba(8,110,75,${a})`);
  g.fillStyle = line(dark ? 0.2 : 0.16);
  for (let i = 1; i < 5; i++) { g.fillRect((i * N) / 5 - 1, 0, 2, N); g.fillRect(0, (i * N) / 5 - 1, N, 2); }
  g.fillStyle = line(dark ? 0.55 : 0.42);
  g.fillRect(0, 0, 3, N); g.fillRect(N - 2, 0, 2, N); g.fillRect(0, 0, N, 2); g.fillRect(0, N - 3, N, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return (GRID[dark] = t);
}

// ----------------------------------------------- Smart Object: the cell ---
// A textbook cutaway, like the classic half-cell teaching model: the cell is a
// rounded cellulose slab sliced open at the front. The slice shows the wall's
// layers and the cytoplasm; every organelle stands out of the jelly exactly
// where the pen drew it (1 unit = 100 ink px, centred on the cell) and is cut
// flat by the same section, so its inside shows: the nucleus with chromatin
// and nucleolus, chloroplasts with grana, mitochondria with cristae. The rise
// is a pure z scale, so the drawing and the model register at the hand-off.
const CELL_D = 1.15;
const CELLTEX = {};
const cvs = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
function texOf(c, { repeat = null, mip = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  if (repeat) { t.repeat.set(repeat[0], repeat[1]); t.offset.set(0.5, 0.5); }
  return t;
}
/** Value noise in [0, 1], tiling period f over the canvas. */
function vnoise(x, y, f, N, o) {
  const X = (x * f) / N, Y = (y * f) / N, x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const h = (i, j) => ih((((i % f) + f) % f) + o, (((j % f) + f) % f) + 131 * o);
  return lerp(lerp(h(x0, y0), h(x0 + 1, y0), sx), lerp(h(x0, y0 + 1), h(x0 + 1, y0 + 1), sx), sy);
}
/** Section caps: what the cut shows inside each organelle (one canvas each,
 * drawn to the organelle's own aspect so nothing stretches). */
function capCanvas(kind) {
  const R = rng({ nuc: 5, chl: 7, mit: 9, per: 11 }[kind]);
  if (kind === "nuc") {
    const W = 512, H = 450, c = cvs(W, H), g = c.getContext("2d");
    const gr = g.createRadialGradient(W * 0.45, H * 0.42, 10, W / 2, H / 2, W * 0.55);
    gr.addColorStop(0, "#f7c2bc"); gr.addColorStop(0.7, "#ee958c"); gr.addColorStop(1, "#d9665e");
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // Chromatin: a loose tangle of dark threads, denser (heterochromatin) at the rim.
    g.lineCap = "round"; g.lineJoin = "round";
    for (let k = 0; k < 26; k++) {
      let a = R() * TAU, rr = 0.15 + R() * 0.7, x = W / 2 + Math.cos(a) * rr * W * 0.42, y = H / 2 + Math.sin(a) * rr * H * 0.42, h = R() * TAU;
      g.strokeStyle = `rgba(150,24,60,${0.35 + R() * 0.35})`; g.lineWidth = 4 + R() * 4;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 9; s++) { h += (R() - 0.5) * 1.5; x += Math.cos(h) * 18; y += Math.sin(h) * 18; g.lineTo(x, y); }
      g.stroke();
    }
    for (let k = 0; k < 18; k++) { const a = R() * TAU; g.fillStyle = "rgba(140,20,56,.45)"; g.beginPath(); g.ellipse(W / 2 + Math.cos(a) * W * 0.4, H / 2 + Math.sin(a) * H * 0.4, 10 + R() * 14, 6 + R() * 8, a, 0, TAU); g.fill(); }
    // Nucleolus where the pen drew it: a dense, granular body.
    const nx = W / 2 + (15 / 65.6) * (W / 2), ny = H / 2 + (10 / 57.6) * (H / 2), rx = (22 / 65.6) * (W / 2), ry = (19 / 57.6) * (H / 2);
    const ng = g.createRadialGradient(nx - rx * 0.3, ny - ry * 0.3, 2, nx, ny, rx);
    ng.addColorStop(0, "#c2255c"); ng.addColorStop(1, "#7a0f35");
    g.fillStyle = ng; g.beginPath(); g.ellipse(nx, ny, rx, ry, 0, 0, TAU); g.fill();
    for (let k = 0; k < 40; k++) { const a = R() * TAU, r = Math.sqrt(R()); g.fillStyle = "rgba(255,190,200,.35)"; g.beginPath(); g.arc(nx + Math.cos(a) * r * rx * 0.85, ny + Math.sin(a) * r * ry * 0.85, 3, 0, TAU); g.fill(); }
    // Nuclear envelope: a double membrane broken by pores.
    for (const [k, w, col] of [[0.985, 9, "#b02a37"], [0.93, 6, "#c92a2a"]]) {
      g.strokeStyle = col; g.lineWidth = w; g.setLineDash([46, 12]); g.lineDashOffset = k * 31;
      g.beginPath(); g.ellipse(W / 2, H / 2, (W / 2) * k - w / 2, (H / 2) * k - w / 2, 0, 0, TAU); g.stroke();
    }
    g.setLineDash([]);
    return c;
  }
  if (kind === "chl") {
    const W = 512, H = 232, c = cvs(W, H), g = c.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#b8e994"); gr.addColorStop(1, "#8fd16d");
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 220; k++) { g.fillStyle = `rgba(255,255,230,${R() * 0.25})`; g.beginPath(); g.arc(R() * W, R() * H, 1.5 + R() * 2, 0, TAU); g.fill(); }
    // Stroma lamellae joining the grana, then the grana: stacks of thylakoid discs.
    g.strokeStyle = "#2f9e44"; g.lineWidth = 4;
    for (const dy of [-26, 0, 26]) { g.beginPath(); g.moveTo(W * 0.1, H / 2 + dy); g.bezierCurveTo(W * 0.35, H / 2 + dy - 14, W * 0.65, H / 2 + dy + 14, W * 0.9, H / 2 + dy); g.stroke(); }
    for (const gx of [0.22, 0.4, 0.6, 0.78]) {
      const n = gx === 0.4 || gx === 0.6 ? 6 : 5, x = W * gx, h0 = H / 2 - (n * 15) / 2;
      for (let i = 0; i < n; i++) {
        const y = h0 + i * 15 + 4;
        g.fillStyle = i % 2 ? "#237a37" : "#2b8a3e"; g.beginPath(); g.roundRect(x - 38, y, 76, 10, 5); g.fill();
        g.fillStyle = "rgba(200,255,200,.35)"; g.fillRect(x - 32, y + 1, 64, 2);
      }
    }
    for (const [x, y] of [[0.3, 0.72], [0.7, 0.28], [0.5, 0.8]]) { g.fillStyle = "rgba(255,250,220,.8)"; g.beginPath(); g.ellipse(W * x, H * y, 12, 8, 0, 0, TAU); g.fill(); }
    g.strokeStyle = "#2b8a3e"; g.lineWidth = 8; g.beginPath(); g.ellipse(W / 2, H / 2, W / 2 - 6, H / 2 - 6, 0, 0, TAU); g.stroke();
    g.strokeStyle = "#69db7c"; g.lineWidth = 4; g.beginPath(); g.ellipse(W / 2, H / 2, W / 2 - 16, H / 2 - 15, 0, 0, TAU); g.stroke();
    return c;
  }
  if (kind === "mit") {
    const W = 512, H = 228, c = cvs(W, H), g = c.getContext("2d");
    const gr = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, W / 2); gr.addColorStop(0, "#ffd8a8"); gr.addColorStop(1, "#ffa94d");
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // The inner membrane folds into cristae: a closed cream zigzag.
    const pts = [];
    const n = 9;
    for (let i = 0; i <= n; i++) { const x = W * (0.14 + (0.72 * i) / n); pts.push([x, i % 2 ? H * 0.2 : H * 0.8]); }
    g.lineJoin = "round"; g.lineCap = "round";
    g.strokeStyle = "#e8590c"; g.lineWidth = 22; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    g.strokeStyle = "#fff4e6"; g.lineWidth = 11; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    for (let k = 0; k < 30; k++) { g.fillStyle = "rgba(201,74,10,.5)"; g.beginPath(); g.arc(W * (0.15 + R() * 0.7), H * (0.25 + R() * 0.5), 2.5, 0, TAU); g.fill(); }
    g.strokeStyle = "#d9480f"; g.lineWidth = 9; g.beginPath(); g.ellipse(W / 2, H / 2, W / 2 - 6, H / 2 - 6, 0, 0, TAU); g.stroke();
    g.strokeStyle = "#ffe8cc"; g.lineWidth = 5; g.beginPath(); g.ellipse(W / 2, H / 2, W / 2 - 18, H / 2 - 17, 0, 0, TAU); g.stroke();
    return c;
  }
  const W = 128, H = 128, c = cvs(W, H), g = c.getContext("2d");
  const gr = g.createRadialGradient(W / 2, H / 2, 4, W / 2, H / 2, W / 2); gr.addColorStop(0, "#96f2d7"); gr.addColorStop(1, "#38d9a9");
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.save(); g.translate(W / 2, H / 2); g.rotate(0.5); g.fillStyle = "#087f5b"; g.fillRect(-18, -14, 36, 28); g.restore();
  g.strokeStyle = "#0ca678"; g.lineWidth = 7; g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 4, 0, TAU); g.stroke();
  return c;
}
/** The cytoplasm's cut face, mapped over the whole cell (not tiled): mottled
 * jelly, fine granules, a soft occlusion along the membrane and under every
 * organelle so nothing looks pasted on. */
function gelCanvas(dark) {
  const W = 1024, H = 732, c = cvs(W, H), g = c.getContext("2d"), im = g.createImageData(W, H), k = W / 700;
  const c0 = dark ? [22, 52, 39] : [190, 226, 202], c1 = dark ? [52, 100, 74] : [146, 204, 170];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = clamp(0.55 * vnoise(x, y, 7, W, 3) + 0.3 * vnoise(x, y, 19, W, 5) + 0.15 * vnoise(x, y, 53, W, 9)), o = (y * W + x) * 4, t = sstep(0.25, 0.8, n);
    for (let i = 0; i < 3; i++) im.data[o + i] = Math.round(lerp(c0[i], c1[i], t));
    im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  const R = rng(17), X = (x) => (x - 450) * k, Y = (y) => (y - 200) * k;
  for (let i = 0; i < 2600; i++) { g.fillStyle = dark ? `rgba(200,255,220,${R() * 0.16})` : `rgba(10,90,60,${R() * 0.14})`; g.beginPath(); g.arc(R() * W, R() * H, 0.8 + R() * 1.6, 0, TAU); g.fill(); }
  // Faint cytoskeleton fibres.
  g.lineWidth = 1.2;
  for (let i = 0; i < 60; i++) {
    let x = R() * W, y = R() * H, h = R() * TAU;
    g.strokeStyle = dark ? "rgba(190,240,210,.07)" : "rgba(10,90,60,.07)"; g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 12; s++) { h += (R() - 0.5) * 0.5; x += Math.cos(h) * 16; y += Math.sin(h) * 16; g.lineTo(x, y); }
    g.stroke();
  }
  // Occlusion: along the membrane, and a soft pool under each organelle.
  const ao = (x, y, rx, ry, rot, a) => {
    g.save(); g.translate(X(x), Y(y)); g.rotate(rot); g.scale(1, ry / rx);
    const gr = g.createRadialGradient(0, 0, rx * k * 0.6, 0, 0, rx * k * 1.45);
    gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx * k * 1.5, 0, TAU); g.fill(); g.restore();
  };
  const A = dark ? 0.5 : 0.22;
  ao(585, 340, 82, 72, 0, A); ao(CELL.vac[0], CELL.vac[1], CELL.vac[2], CELL.vac[3], CELL.vac[4], A * 0.7);
  CELL.chl.forEach(([x, y, r]) => ao(x, y, CELL.chlL / 2, CELL.chlW / 2, r, A));
  CELL.mit.forEach(([x, y, r]) => ao(x, y, CELL.mitL / 2, CELL.mitW / 2, r, A));
  CELL.per.forEach(([x, y]) => ao(x, y, 12, 12, 0, A));
  ao(760, 290, 40, 30, 0, A * 0.6);
  const mem = rrect(...CELL.mem);
  g.save(); g.beginPath(); mem.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.clip();
  g.shadowColor = `rgba(0,0,0,${dark ? 0.85 : 0.4})`; g.shadowBlur = 26; g.lineWidth = 30; g.strokeStyle = "rgba(0,0,0,1)";
  g.beginPath(); rrect(CELL.mem[0] - 14, CELL.mem[1] - 14, CELL.mem[2] + 28, CELL.mem[3] + 28, CELL.mem[4] + 14).forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.stroke();
  g.restore();
  return c;
}
/** The wall's cut face: cellulose in fine layers, the middle lamella (the
 * pectin glue shared with the next cell) along the outside, and the
 * plasmodesmata channels running through. */
function wallCanvas(dark) {
  const W = 1024, H = 755, c = cvs(W, H), g = c.getContext("2d"), k = W / 760;
  const X = (x) => (x - 420) * k, Y = (y) => (y - 170) * k, R = rng(23);
  const path = (r) => { g.beginPath(); rrect(...r).forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); };
  g.fillStyle = dark ? "#73a85f" : "#86bd6f"; g.fillRect(0, 0, W, H);
  // Cellulose microfibril layers, each a slightly different green.
  for (let i = 0; i < 26; i++) {
    const t = i / 25, ins = 18 * t;
    g.strokeStyle = (i % 2 ? "rgba(255,255,230," : "rgba(30,70,20,") + (0.05 + R() * 0.12) + ")"; g.lineWidth = 1 + R() * 2.2;
    path([420 + ins, 170 + ins, 760 - 2 * ins, 560 - 2 * ins, 120 - ins]); g.stroke();
  }
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(240,255,220,${R() * 0.12})`; g.fillRect(R() * W, R() * H, 6 + R() * 16, 1); }
  // Middle lamella: the dark seam on the outside of the wall.
  g.strokeStyle = dark ? "#35522a" : "#4a6e38"; g.lineWidth = 3.2 * k; path([421.5, 171.5, 757, 557, 118.5]); g.stroke();
  // Plasmodesmata: paired channels across the wall at the gaps.
  g.strokeStyle = dark ? "#24391c" : "#355228"; g.lineWidth = 2.4;
  for (const [gx, gy] of CELL.gapsO) {
    const v = gy === 170 || gy === 730;
    for (const o of [-4, 4]) { g.beginPath(); if (v) { g.moveTo(X(gx + o), Y(gy === 170 ? 168 : 712)); g.lineTo(X(gx + o), Y(gy === 170 ? 190 : 734)); } else { g.moveTo(X(gx === 420 ? 418 : 1160), Y(gy + o)); g.lineTo(X(gx === 420 ? 440 : 1182), Y(gy + o)); } g.stroke(); }
  }
  return c;
}
function cellTex(key, make) { return (CELLTEX[key] ??= make()); }
function buildCellModel(tier, dark) {
  const g = new THREE.Group(), own = [], parts = [];
  const keep = (x) => (own.push(x), x);
  const U = (x, y) => new THREE.Vector2((x - 800) / 100, (450 - y) / 100);
  const P = (x, y, z = 0) => new THREE.Vector3((x - 800) / 100, (450 - y) / 100, z);
  const D = CELL_D, hi = tier === "high";
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), col = new THREE.Color();
  const add = (mesh, delay, part) => { g.add(mesh); parts.push({ mesh, delay }); mesh.userData.part = part; return mesh; };
  const shapeOf = (pts) => new THREE.Shape(pts.slice(0, -1).map(([x, y]) => U(x, y)));
  const pathOf2 = (pts) => new THREE.Path(pts.slice(0, -1).map(([x, y]) => U(x, y)));
  const outer = rrect(...CELL.outer, 14), inner = rrect(...CELL.inner, 14), mem = rrect(...CELL.mem, 14);
  const th = dark ? "d" : "l";
  // Cell wall: the rounded cellulose ring; its cut face shows the layers.
  const wallShape = shapeOf(outer); wallShape.holes.push(pathOf2(inner));
  const wallGeo = keep(new THREE.ExtrudeGeometry(wallShape, { depth: D + 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 3, curveSegments: 8 }));
  wallGeo.translate(0, 0, -D);
  const wallT = cellTex("wall" + th, () => texOf(wallCanvas(dark), { repeat: [1 / 7.6, 1 / 5.6] }));
  const wallSide = keep(new THREE.MeshPhysicalMaterial({ color: dark ? 0x4f8a3f : 0x5c9c49, roughness: 0.7, sheen: 0.6, sheenColor: new THREE.Color(0xd8f5c0), sheenRoughness: 0.6 }));
  const wallCut = keep(new THREE.MeshPhysicalMaterial({ map: wallT, bumpMap: wallT, bumpScale: 1.2, roughness: 0.66, sheen: 0.35, sheenColor: new THREE.Color(0xf4ffe8), sheenRoughness: 0.7 }));
  add(new THREE.Mesh(wallGeo, [wallCut, wallSide]), 0, "wall");
  // Membrane: a thin lining pressed against the wall, 0.04 proud of the jelly.
  const memShape = shapeOf(inner); memShape.holes.push(pathOf2(mem));
  const memGeo = keep(new THREE.ExtrudeGeometry(memShape, { depth: D + 0.03, bevelEnabled: false, curveSegments: 8 }));
  memGeo.translate(0, 0, -D);
  add(new THREE.Mesh(memGeo, keep(new THREE.MeshPhysicalMaterial({ color: dark ? 0x63e6be : 0x20c997, emissive: 0x20c997, emissiveIntensity: dark ? 0.05 : 0, roughness: 0.35, clearcoat: 0.6 }))), 0.04, "membrane");
  // Cytoplasm: the jelly's cut face (one painted map over the whole cell).
  const gelGeo = keep(new THREE.ExtrudeGeometry(shapeOf(mem), { depth: D - 0.01, bevelEnabled: false, curveSegments: 8 }));
  gelGeo.translate(0, 0, -D);
  const gelT = cellTex("gel" + th, () => texOf(gelCanvas(dark), { repeat: [1 / 7, 1 / 5] }));
  add(new THREE.Mesh(gelGeo, keep(new THREE.MeshPhysicalMaterial({ map: gelT, roughness: 0.4, clearcoat: 0.75, clearcoatRoughness: 0.25, sheen: 0.2, sheenColor: new THREE.Color(0xd8f5e0) }))), 0.04, "cyto");
  // Organelles: domes cut flat at 0.6 of their height (radius 0.8 there).
  const T0 = Math.acos(0.6);
  const band = keep(new THREE.SphereGeometry(1, 48, 10, 0, TAU, T0, Math.PI / 2 - T0)); band.rotateX(Math.PI / 2);
  const capGeo = keep(new THREE.CircleGeometry(0.8, 48)); capGeo.translate(0, 0, 0.6);
  const capMat = (key) => { const t = cellTex("cap" + key, () => texOf(capCanvas(key))); return keep(new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.48, clearcoat: 0.55, clearcoatRoughness: 0.3, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: dark ? 0.12 : 0.02 })); };
  // Vacuole: a big clear dome of cell sap; real transmission on the high tier.
  const vacMat = keep(hi
    ? new THREE.MeshPhysicalMaterial({ color: 0xa5d8ff, transmission: 0.8, thickness: 0.8, roughness: 0.22, ior: 1.33, attenuationColor: new THREE.Color(0x339af0), attenuationDistance: 1.4, clearcoat: 0.5, clearcoatRoughness: 0.1, envMapIntensity: 0.5 })
    : new THREE.MeshPhysicalMaterial({ color: 0x74c0fc, roughness: 0.25, transparent: true, opacity: 0.55, depthWrite: false, clearcoat: 0.5, envMapIntensity: 0.5 }));
  const hemi = keep(new THREE.SphereGeometry(1, 56, 18, 0, TAU, 0, Math.PI / 2)); hemi.rotateX(Math.PI / 2);
  const [vx, vy, vrx, vry, vr] = CELL.vac, VH = 0.42;
  const vac = add(new THREE.Mesh(hemi, vacMat), 0.2, "vacuole");
  vac.position.copy(P(vx, vy, 0)); vac.scale.set(vrx / 100, vry / 100, VH); vac.rotation.z = -vr;
  // Nucleus: a coral dome, cut to show chromatin, nucleolus and the porous envelope.
  const [nx, ny, nrx, nry] = CELL.nuc, NH = 0.66;
  const nucSide = keep(new THREE.MeshPhysicalMaterial({ color: 0xe8736a, roughness: 0.4, sheen: 0.6, sheenColor: new THREE.Color(0xffd0c8), sheenRoughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.3 }));
  const nuc = add(new THREE.Mesh(band, nucSide), 0.25, "nucleus");
  nuc.position.copy(P(nx, ny, 0)); nuc.scale.set(nrx / 100, nry / 100, NH);
  const nucCap = add(new THREE.Mesh(capGeo, capMat("nuc")), 0.25, "nucleus");
  nucCap.position.copy(nuc.position); nucCap.scale.copy(nuc.scale);
  // Chloroplasts, mitochondria, peroxisomes: instanced cut domes and caps.
  const { chlL, chlW, mitL, mitW } = CELL, CH = 0.3, MH = 0.26, PH = 0.16;
  const sideMat = keep(new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.25, sheen: 0.5, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.5 }));
  const domes = add(new THREE.InstancedMesh(band, sideMat, 12), 0.35, "dome");
  let di = 0;
  const place = (im, i, x, y, rot, a, b, h) => { e.set(0, 0, -rot); q.setFromEuler(e); m4.compose(P(x, y, 0), q, s.set(a, b, h)); im.setMatrixAt(i, m4); };
  const chlCap = add(new THREE.InstancedMesh(capGeo, capMat("chl"), CELL.chl.length), 0.35, "chloro");
  const mitCap = add(new THREE.InstancedMesh(capGeo, capMat("mit"), CELL.mit.length), 0.35, "mito");
  const perCap = add(new THREE.InstancedMesh(capGeo, capMat("per"), CELL.per.length), 0.35, "perox");
  CELL.chl.forEach(([x, y, r], i) => { place(domes, di, x, y, r, chlL / 200, chlW / 200, CH); domes.setColorAt(di++, col.set(0x37b24d)); place(chlCap, i, x, y, r, chlL / 200, chlW / 200, CH); });
  CELL.mit.forEach(([x, y, r], i) => { place(domes, di, x, y, r, mitL / 200, mitW / 200, MH); domes.setColorAt(di++, col.set(0xfd7e14)); place(mitCap, i, x, y, r, mitL / 200, mitW / 200, MH); });
  CELL.per.forEach(([x, y], i) => { place(domes, di, x, y, 0, 0.13, 0.13, PH); domes.setColorAt(di++, col.set(0x20c997)); place(perCap, i, x, y, 0, 0.13, 0.13, PH); });
  domes.count = di;
  // Golgi vesicles: small whole domes.
  const ves = add(new THREE.InstancedMesh(hemi, keep(new THREE.MeshPhysicalMaterial({ color: 0xfab005, roughness: 0.35, clearcoat: 0.6 })), VESICLES.length), 0.5, "golgi");
  VESICLES.forEach(([x, y], i) => place(ves, i, x, y, 0, 0.055, 0.055, 0.07));
  // Membranes as ribbons (one merged mesh, vertex colours): rough ER sheets
  // and Golgi cisternae are flattened sacs; smooth ER tubes; the tonoplast rim.
  const geos = [];
  const colorize = (geo, c, part) => {
    const n = geo.attributes.position.count, a = new Float32Array(n * 3), cc = new THREE.Color(c);
    for (let i = 0; i < n; i++) a.set([cc.r, cc.g, cc.b], i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(a, 3)); geo.userData.part = part; geos.push(geo);
  };
  const ribbon = (pts, w, depth, c, part, z0 = -0.01) => {
    const L = [], Rr = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
      const ww = w * (0.75 + 0.25 * Math.sin((Math.PI * i) / (pts.length - 1)));
      L.push(U(pts[i][0] - (dy / d) * ww * 50, pts[i][1] + (dx / d) * ww * 50)); Rr.push(U(pts[i][0] + (dy / d) * ww * 50, pts[i][1] - (dx / d) * ww * 50));
    }
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape([...L, ...Rr.reverse()]), { depth, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 2, curveSegments: 4 });
    geo.translate(0, 0, z0);
    colorize(geo, c, part);
  };
  const tube = (pts3, r, c, part, seg = 48) => colorize(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3), seg, r, 8).toNonIndexed(), c, part);
  RER.forEach((arc) => ribbon(arc.filter((_, i) => i % 2 === 0), 0.05, 0.07, 0x4dabf7, "rer"));
  SER.forEach((c) => tube(c.filter((_, i) => i % 2 === 0).map(([x, y]) => P(x, y, 0.035)), 0.034, 0x91d0ff, "ser"));
  GOLGI.forEach((c, i) => ribbon(c, 0.062 - i * 0.004, 0.09 - i * 0.008, i % 2 ? 0xfcc419 : 0xfab005, "golgi"));
  tube(Array.from({ length: 97 }, (_, i) => { const a = (i / 96) * TAU, cx = Math.cos(a) * (vrx + 1), cy = Math.sin(a) * (vry + 1); return P(vx + cx * Math.cos(vr) - cy * Math.sin(vr), vy + cx * Math.sin(vr) + cy * Math.cos(vr), 0.03); }), 0.03, 0x74c0fc, "vacuole", 160);
  const merged = keep(mergeGeometries(geos));
  const ranges = [];
  { let off = 0; for (const gg of geos) { const n = gg.attributes.position.count; ranges.push([off / 3, (off + n) / 3, gg.userData.part]); off += n; } }
  geos.forEach((x) => x.dispose());
  const memb = add(new THREE.Mesh(merged, keep(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.2, sheen: 0.3, sheenColor: new THREE.Color(0xffffff) }))), 0.4, "memb");
  memb.userData.ranges = ranges;
  // Ribosomes: on the outer face of the rough ER, and free where the pen dotted them.
  const { ribo: free } = cellDots();
  const N_RIBO = 190;
  const ribo = add(new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(1, 1)), keep(new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.55 })), N_RIBO), 0.55, "ribo");
  let n = 0;
  for (const [x, y] of free) { m4.compose(P(x, y, 0.02), q.identity(), s.setScalar(0.03)); ribo.setMatrixAt(n++, m4); }
  for (let k = 0; n < N_RIBO; k++) {
    const arc = RER[k % 4], i = 1 + ((k * 7) % (arc.length - 2)), [x0, y0] = arc[i - 1], [x1, y1] = arc[i + 1], dd = Math.hypot(x1 - x0, y1 - y0) || 1, [x, y] = arc[i];
    const nxv = -(y1 - y0) / dd, nyv = (x1 - x0) / dd;
    m4.compose(P(x - nxv * 5.4, y - nyv * 5.4, 0.035 + ((k * 13) % 5) * 0.008), q.identity(), s.setScalar(0.021)); ribo.setMatrixAt(n++, m4);
  }
  for (const im of [domes, chlCap, mitCap, perCap, ves, ribo]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); }
  // Contact shadow on the board under the standing cell.
  const shadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({ map: contactTex(), transparent: true, depthWrite: false, opacity: 0, color: 0x000000 })));
  shadow.renderOrder = -1;
  // Label anchors on the parts' surfaces (model space).
  const capZ = (h) => 0.6 * h + 0.004;
  const anchors = [
    ["wall", P(1171, 360, 0.14)], ["membrane", P(447, 560, 0.03)], ["nucleus", P(548, 372, capZ(NH))],
    ["vacuole", P(960, 540, VH * 0.86)], ["chloro", P(1080, 300, capZ(CH))], ["mito", P(1106, 415, capZ(MH))],
    ["rer", P(RER[3][6][0], RER[3][6][1], 0.08)], ["golgi", P(786, 262, 0.09)], ["ribo", P(CELL.ribo[0], CELL.ribo[1], 0.05)],
  ];
  const domeIds = [...CELL.chl.map(() => "chloro"), ...CELL.mit.map(() => "mito"), ...CELL.per.map(() => "perox")];
  /** What a ray hit: mesh (+ instance, + model-space point) → part id. */
  const partAt = (obj, inst, local) => {
    const p = obj.userData.part, ix = local.x * 100 + 800, iy = 450 - local.y * 100;
    if (p === "dome") return domeIds[inst] ?? null;
    if (p === "memb") { const r = obj.userData.ranges.find(([a, b]) => inst >= a && inst < b); return r?.[2] ?? null; }
    if (p === "nucleus") { if (inEll(ix, iy, 600, 350, 24, 21) <= 1) return "nucleolus"; return inEll(ix, iy, nx, ny, nrx, nry) > 0.6 ? "envelope" : "nucleus"; }
    if (p === "cyto") return free.some(([u, w]) => Math.hypot(u - ix, w - iy) < 9) ? "ribo" : "cyto";
    if (p === "wall") return CELL.gapsO.some(([u, w]) => Math.hypot(u - ix, w - iy) < 20) ? "plasmo" : "wall";
    return p;
  };
  return { group: g, shadow, parts, anchors, partAt, dark, dispose: () => { g.traverse((o) => o.isInstancedMesh && o.dispose()); own.forEach((x) => x.dispose()); } };
}

// ------------------------------- Smart Object: the projectile stage ---
// A product-shot object, not a window: a graphite plinth with a smoked-glass
// sheet standing on it (the metre grid printed on the glass, its zero at the
// launch point), the launcher pad, the ball flying just in front of the glass,
// a ruler standing in the ball's own plane (so 20 m on the ruler is 20 m in
// flight, no parallax) and a presenter's clicker lying on the plinth.
function buildStage(lay, dark) {
  const g = new THREE.Group(), own = [], keep = (x) => (own.push(x), x);
  const L = (x, y) => [(x - lay.W / 2) / 100, (lay.H / 2 - y) / 100];
  const [x0, y1] = L(lay.stage.x0, lay.stage.y0), [x1, y0] = L(lay.stage.x1, lay.stage.y1);
  const sw = x1 - x0, sh = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  // Plinth.
  const PH = 0.16, PD = 1.15, ledgeTop = y0 + PH, zg = 0.3, zp = zg + 0.27;
  const plinth = new THREE.Mesh(keep(new RoundedBoxGeometry(sw + 0.36, PH, PD, 4, 0.045)), keep(new THREE.MeshPhysicalMaterial({ color: dark ? 0x24282d : 0xc9ced3, roughness: 0.38, metalness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.25 })));
  plinth.position.set(cx, y0 + PH / 2, PD / 2);
  // A mint inlay line along the plinth's front edge.
  const inlay = new THREE.Mesh(keep(new RoundedBoxGeometry(sw + 0.2, 0.018, 0.02, 2, 0.008)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.6, 1.05), toneMapped: false })));
  inlay.position.set(cx, y0 + PH * 0.55, PD + 0.004);
  // The glass sheet with the metre grid.
  const gridT = gridTex(dark);
  const GH = sh - PH - 0.06;
  const glass = new THREE.Mesh(keep(new RoundedBoxGeometry(sw, GH, 0.05, 3, 0.02)), keep(new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: gridT, emissive: 0xffffff, emissiveMap: gridT, emissiveIntensity: dark ? 0.55 : 0.32, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 1 })));
  glass.position.set(cx, ledgeTop + GH / 2, zg);
  const e = 0.022, fr = [new RoundedBoxGeometry(sw + e, e, 0.06, 2, 0.01), new RoundedBoxGeometry(e, GH, 0.06, 2, 0.01), new RoundedBoxGeometry(e, GH, 0.06, 2, 0.01)];
  fr[0].translate(cx, ledgeTop + GH, zg); fr[1].translate(x0, ledgeTop + GH / 2, zg); fr[2].translate(x1, ledgeTop + GH / 2, zg);
  const frame = new THREE.Mesh(keep(mergeGeometries(fr)), keep(new THREE.MeshPhysicalMaterial({ color: 0x20c997, emissive: 0x20c997, emissiveIntensity: dark ? 0.7 : 0.25, roughness: 0.25, clearcoat: 1 })));
  fr.forEach((x) => x.dispose());
  // Launcher: a low cupped pad; the ball (r 0.2) rests on its floor, so
  // heights, the trail and the ruler's 0 m start at LH (the ball's centre).
  const LH = 0.064 + 0.2;
  const O = new THREE.Vector3(x0 + 1.25, ledgeTop, zp);
  const prof = [[0, 0], [0.19, 0], [0.205, 0.015], [0.205, 0.085], [0.19, 0.1], [0.135, 0.1], [0.135, 0.04], [0, 0.04]].map(([a, b]) => new THREE.Vector2(a * 1.6, b * 1.6));
  const launcher = new THREE.Group(); launcher.position.copy(O);
  const body = new THREE.Mesh(keep(new THREE.LatheGeometry(prof, 48)), keep(new THREE.MeshPhysicalMaterial({ color: 0x2b2f34, roughness: 0.3, metalness: 0.6, clearcoat: 0.6 })));
  const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(0.33, 0.02, 10, 56)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 2.2, 1.45), toneMapped: false })));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.08;
  launcher.add(body, ring);
  const arrowMat = keep(new THREE.MeshStandardMaterial({ color: 0x3ee6b0, emissive: 0x20c997, emissiveIntensity: 1.2, roughness: 0.3 }));
  const shaftGeo = keep(new THREE.CylinderGeometry(0.034, 0.034, 1, 12)); shaftGeo.translate(0, 0.5, 0);
  const shaft = new THREE.Mesh(shaftGeo, arrowMat), head = new THREE.Mesh(keep(new THREE.ConeGeometry(0.1, 0.26, 20)), arrowMat);
  const arrow = new THREE.Group(); arrow.add(shaft, head); arrow.position.copy(O); arrow.position.y += LH;
  const ball = new THREE.Mesh(keep(new THREE.SphereGeometry(0.2, 48, 32)), keep(new THREE.MeshPhysicalMaterial({ color: 0xff5f4a, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.3, sheenColor: new THREE.Color(0xffd0c0) })));
  // Ruler: stands on the plinth in the ball's plane, left of the launcher.
  const rgeo = keep(new RoundedBoxGeometry(0.4, 1, 0.045, 2, 0.012)); rgeo.translate(0, 0.5, 0);
  const ruler = new THREE.Mesh(rgeo, keep(new THREE.MeshStandardMaterial({ map: rulerTex(dark), roughness: 0.5, metalness: 0.1 })));
  ruler.position.set(O.x - 0.78, ledgeTop, zp - 0.06);
  const trail = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.042, 10, 8)), keep(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })), 64);
  const tc = new THREE.Color();
  for (let i = 0; i < 64; i++) trail.setColorAt(i, dark ? tc.setRGB(0.24, 1.6, 1.1) : tc.setRGB(0.03, 0.55, 0.38));
  trail.count = 0; trail.frustumCulled = false;
  const vx = new THREE.Group();
  { const s2 = new THREE.Mesh(shaftGeo, keep(new THREE.MeshStandardMaterial({ color: 0x74c0fc, emissive: 0x1c7ed6, emissiveIntensity: 1.1 }))); s2.rotation.z = -Math.PI / 2; s2.scale.y = 0.8; const h2 = new THREE.Mesh(head.geometry, s2.material); h2.rotation.z = -Math.PI / 2; h2.position.x = 0.9; vx.add(s2, h2); vx.visible = false; }
  // Presenter's clicker: a graphite wand, two keys with ◀ ▶, a mint LED.
  const clicker = new THREE.Group();
  const cBody = new THREE.Mesh(keep(new RoundedBoxGeometry(0.3, 0.085, 1.0, 4, 0.042)), keep(new THREE.MeshPhysicalMaterial({ color: 0x2b2f34, roughness: 0.42, metalness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.2 })));
  const keyGeo = [0, 1].map((i) => { const k = new RoundedBoxGeometry(0.2, 0.03, 0.2, 2, 0.012); k.translate(0, 0.05, i ? 0.12 : -0.12); return k; });
  const keys = new THREE.Mesh(keep(mergeGeometries(keyGeo)), keep(new THREE.MeshPhysicalMaterial({ color: 0x3a3f45, roughness: 0.5, clearcoat: 0.3 })));
  keyGeo.forEach((x) => x.dispose());
  const glyphGeo = [0, 1].map((i) => { const p = new THREE.PlaneGeometry(0.14, 0.14); p.rotateX(-Math.PI / 2); p.translate(0, 0.0665, i ? 0.12 : -0.12); const uv = p.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * 0.5 + (i ? 0.5 : 0)); return p; });
  const glyphs = new THREE.Mesh(keep(mergeGeometries(glyphGeo)), keep(new THREE.MeshBasicMaterial({ map: keyTex(), transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(1.2, 1.25, 1.3) })));
  glyphGeo.forEach((x) => x.dispose());
  const led = new THREE.Mesh(keep(new THREE.SphereGeometry(0.026, 12, 8)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 4, 2.6), toneMapped: false })));
  led.position.set(0, 0.04, -0.44);
  clicker.add(cBody, keys, glyphs, led); clicker.scale.setScalar(1.25);
  clicker.position.set(x0 + 0.42, ledgeTop + 0.055, PD - 0.4); clicker.rotation.set(0, -0.95, 0);
  // Contact shadows: under the plinth on the board, and on the plinth.
  const sh2 = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({ map: contactTex(), transparent: true, depthWrite: false, color: 0x000000, opacity: dark ? 0.85 : 0.4 })), 5);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), s = new THREE.Vector3(), p = new THREE.Vector3();
  const setShadow = (i, x, z, w, d) => { m4.compose(p.set(x, ledgeTop + 0.004, z), q, s.set(w, d, 1)); sh2.setMatrixAt(i, m4); };
  setShadow(0, O.x, O.z, 0.95, 0.95); setShadow(1, clicker.position.x, clicker.position.z, 1.2, 1.2); setShadow(2, ruler.position.x, ruler.position.z, 0.7, 0.22); setShadow(3, O.x, O.z, 0.5, 0.5); setShadow(4, cx, zg + 0.04, sw * 1.02, 0.3);
  sh2.instanceMatrix.needsUpdate = true; sh2.frustumCulled = false;
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({ map: contactTex(), transparent: true, depthWrite: false, color: 0x000000, opacity: dark ? 0.9 : 0.45 })));
  floor.position.set(cx, cy - 0.2, -0.05); floor.scale.set(sw * 1.5, sh * 1.35, 1); floor.renderOrder = -1;
  const props = new THREE.Group();
  props.add(launcher, arrow, ball, ruler, trail, vx, clicker, sh2);
  g.add(floor, plinth, inlay, glass, frame, props);
  return {
    group: g, props, O, LH, ledgeTop, ball, launcher, arrow, shaft, head, ruler, trail, vx, clicker, led, sh2, setShadow, gridT, glassMat: glass.material,
    panel: { x0, y0: ledgeTop, w: sw, h: GH },
    room: { w: x1 - 0.4 - O.x, h: ledgeTop + GH - 0.35 - ledgeTop - LH },
    plot: { x: (lay.graph.ox + lay.graph.w / 2 - lay.W / 2) / 100, y: (lay.H / 2 - (lay.graph.oy - lay.graph.h / 2)) / 100 },
    centre: new THREE.Vector3(cx, cy, 0), size: [sw, sh],
    dispose: () => { g.traverse((o) => o.isInstancedMesh && o.dispose()); own.forEach((x) => x.dispose()); },
  };
}

// ------------------------------------------------------- the magic pen ---
// A real pen, not clip art: a lathed mint barrel with clearcoat, a graphite
// nib and a lit mint ring at the grip, leaning toward the viewer like a pen in
// a right hand, with a soft contact shadow cast away from the key light.
function buildPen3D() {
  const g = new THREE.Group(), own = [], keep = (x) => (own.push(x), x);
  const V = (r, y) => new THREE.Vector2(r, y);
  const nib = new THREE.Mesh(keep(new THREE.LatheGeometry([V(0, 0), V(0.006, 0.006), V(0.016, 0.04), V(0.026, 0.09), V(0.036, 0.15), V(0.041, 0.17)], 28)), keep(new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.32, metalness: 0.6 })));
  const barrel = new THREE.Mesh(keep(new THREE.LatheGeometry([V(0.041, 0.17), V(0.05, 0.2), V(0.054, 0.26), V(0.056, 0.9), V(0.058, 1.28), V(0.054, 1.34), V(0.04, 1.37), V(0, 1.38)], 32)), keep(new THREE.MeshPhysicalMaterial({ color: 0x20c997, emissive: 0x20c997, emissiveIntensity: 0.28, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.2 })));
  const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(0.052, 0.009, 8, 32)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 3.2, 2.2), toneMapped: false })));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.215;
  const clip = new THREE.Mesh(keep(new RoundedBoxGeometry(0.03, 0.42, 0.03, 2, 0.012)), keep(new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.25, metalness: 0.9 })));
  clip.position.set(0, 1.05, 0.066);
  const body = new THREE.Group(); body.add(nib, barrel, ring, clip);
  // Lean: the barrel's +y axis points up-right and toward the camera.
  body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.5, 0.42, 0.76).normalize());
  const shadow = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.MeshBasicMaterial({ map: contactTex(), transparent: true, depthWrite: false, color: 0x000000, opacity: 0.5 })));
  shadow.renderOrder = 3;
  g.add(body); g.visible = false; shadow.visible = false;
  return { group: g, body, shadow, ring, dispose: () => own.forEach((x) => x.dispose()) };
}

/** The same pen in 2D, for the Blank Board door and the no-WebGL board: tip at
 * (x, y), barrel rising to the upper right at 40° exactly as the 3D pen
 * projects at the cover pose (same mint, graphite nib, lit ring, silver clip),
 * so the swap to WebGL shows one object, not two. len = projected length. */
const PEN_ANG = -40 * DEG;
function paintPen2D(g, x, y, len, { alpha = 1, lift = 0 } = {}) {
  const r = len * 0.062, capsule = (x0, x1, rr) => { g.beginPath(); g.moveTo(x0, -rr); g.lineTo(x1 - rr, -rr); g.arc(x1 - rr, 0, rr, -Math.PI / 2, Math.PI / 2); g.lineTo(x0, rr); g.closePath(); };
  g.save();
  g.globalAlpha = alpha;
  // Contact shadow, cast down-right away from the key light.
  g.save(); g.translate(x + len * 0.1 + lift * 0.6, y + len * 0.08 + lift * 0.4); g.rotate(PEN_ANG + 0.12);
  g.filter = `blur(${(len * 0.05).toFixed(1)}px)`; g.fillStyle = `rgba(0,0,0,${0.5 * (1 - lift / (len * 0.5))})`;
  capsule(len * 0.08, len * 0.98, r * 1.1); g.fill(); g.filter = "none"; g.restore();
  g.translate(x, y - lift); g.rotate(PEN_ANG);
  // Graphite nib.
  const ng = g.createLinearGradient(0, -r, 0, r); ng.addColorStop(0, "#5c636b"); ng.addColorStop(0.45, "#2b2f34"); ng.addColorStop(1, "#16191c");
  g.fillStyle = ng; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.13, -r * 0.8); g.lineTo(len * 0.13, r * 0.8); g.closePath(); g.fill();
  // Mint barrel, lit from above-left: darker edges, a specular streak.
  const bg = g.createLinearGradient(0, -r, 0, r); bg.addColorStop(0, "#63e6be"); bg.addColorStop(0.35, "#20c997"); bg.addColorStop(1, "#087f5b");
  g.fillStyle = bg; capsule(len * 0.125, len, r); g.fill();
  g.fillStyle = "rgba(230,255,247,.75)"; g.fillRect(len * 0.2, -r * 0.55, len * 0.72, Math.max(1, r * 0.22));
  // Lit grip ring.
  g.shadowColor = "rgba(62,230,176,.9)"; g.shadowBlur = len * 0.08;
  g.fillStyle = "#c3fae8"; g.fillRect(len * 0.155, -r * 1.02, len * 0.022, r * 2.04);
  g.shadowBlur = 0;
  // Clip.
  g.fillStyle = "#dfe3e6"; g.fillRect(len * 0.68, -r * 0.95, len * 0.26, r * 0.42);
  g.restore();
}

// ------------------------------------------------------------------ CSS ---
const CSS = `
.rk-board{position:relative;display:block}
.rk-board .stage{position:sticky;top:0;height:100svh;overflow:hidden;contain:strict;background:var(--bg,#0d0f11);color:var(--fg,#eef0f2);font-family:var(--font-body,"Jost","Hind Siliguri",system-ui,sans-serif);touch-action:pan-y;-webkit-tap-highlight-color:transparent;--band:120px;--gut:clamp(16px,4vw,56px)}
.rk-board .stage canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.rk-board .gl{opacity:0;transition:opacity .12s linear}
.rk-board .gl.on{opacity:1}
.rk-board .gl.cut{opacity:0!important;transition:opacity .1s linear}
.rk-board .flat{opacity:0;pointer-events:none;transition:opacity .12s linear}
.rk-board .flat.on{opacity:1}
.rk-board.m2d .flat.framed{opacity:1;left:5vw;top:5svh;right:auto;bottom:auto;width:calc(100% - 10vw);height:calc(100% - var(--band) - 7svh);border-radius:16px;box-shadow:0 0 0 9px #1f2328,0 0 0 10px #3a4048,0 50px 90px -40px rgba(0,0,0,.65);transform:perspective(1200px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));transition:opacity .2s linear}
.rk-board .sheen{position:absolute;left:5vw;top:5svh;width:calc(100% - 10vw);height:calc(100% - var(--band) - 7svh);border-radius:16px;pointer-events:none;opacity:0;background:linear-gradient(115deg,rgba(255,255,255,.07),rgba(255,255,255,0) 38%,rgba(255,255,255,0) 70%,rgba(255,255,255,.04));transform:perspective(1200px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg))}
.rk-board.m2d .sheen.on{opacity:1}
.rk-board .pen{pointer-events:none}
.rk-board .layers2d{position:absolute;left:5vw;top:5svh;width:calc(100% - 10vw);height:calc(100% - var(--band) - 7svh);perspective:1100px;pointer-events:none;opacity:0;visibility:hidden;transition:opacity .3s,visibility 0s .3s}
.rk-board .layers2d.on{opacity:1;visibility:visible;transition:opacity .3s}
.rk-board .layers2d .box{position:absolute;inset:0;transform-style:preserve-3d}
.rk-board .layers2d canvas{position:absolute;inset:0;width:100%;height:100%}
.rk-board .scrim{position:absolute;left:0;right:0;bottom:0;height:min(34svh,calc(var(--band) + 40px));pointer-events:none;opacity:0;transition:opacity .45s ease;background:linear-gradient(to top,color-mix(in srgb,var(--bg,#0d0f11) 72%,transparent),color-mix(in srgb,var(--bg,#0d0f11) 30%,transparent) 70%,transparent)}
.rk-board .scrim.on{opacity:1}
/* Inside the board: the app's Classic toolbar along the bottom of the board, above the captions (toolbar.js). */
.rk-board .stage canvas.tbar{inset:auto 0 var(--band) 0;height:auto;aspect-ratio:24/1;opacity:0;pointer-events:none}
.rk-board.m2d .stage canvas.tbar{left:5vw;right:auto;width:calc(100% - 10vw);bottom:calc(var(--band) + 2svh)}
.rk-board .stage.portrait canvas.tbar{display:none}
.rk-board .copy{position:absolute;inset:0;pointer-events:none}
.rk-board .sr{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
/* Captions are a lower third in the band under the board: copy and art never share pixels. */
.rk-board .cap{position:absolute;left:var(--gut);right:var(--gut);bottom:0;height:var(--band);box-sizing:border-box;padding-bottom:clamp(6px,1.6svh,16px);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:clamp(20px,4vw,72px);align-items:center;opacity:0;visibility:hidden;transform:translateY(10px);transition:opacity .35s ease,transform .6s cubic-bezier(.2,.7,.2,1),visibility 0s linear .35s}
.rk-board .cap.on{opacity:1;visibility:visible;transform:none;transition:opacity .35s ease,transform .6s cubic-bezier(.2,.7,.2,1),visibility 0s}
.rk-board .cap .l{min-width:0}
.rk-board .cap .r{min-width:0;align-self:center}
.rk-board .cap.solo{grid-template-columns:minmax(0,1fr) minmax(0,1.15fr)}
.rk-board .kicker{display:block;font:600 11.5px/1.2 var(--font-body,system-ui);letter-spacing:.09em;text-transform:uppercase;color:var(--mint-ink,#3ee6b0);margin:0 0 8px}
.rk-board .cap h2,.rk-board .cap h3{font-family:var(--font-display,Jost,system-ui,sans-serif);font-weight:650;font-size:clamp(26px,2.5vw,36px);line-height:1.04;letter-spacing:-.02em;font-variation-settings:"opsz" 72;margin:0;text-wrap:balance}
.rk-board .cap h3{font-weight:620;font-size:clamp(23px,2.1vw,30px)}
.rk-board .cap .l2{display:block;font-family:"Hind Siliguri",var(--font-display,serif);font-weight:700;font-size:.7em;letter-spacing:0;line-height:1.3;margin-top:.2em;color:color-mix(in srgb,var(--fg,#eef0f2) 80%,transparent)}
.rk-board .cap .l2:lang(en){font-family:var(--font-display,Jost,serif);font-weight:600}
.rk-board .cap p{font:400 clamp(14px,1.05vw,16px)/1.5 var(--font-body,system-ui);margin:0 0 6px;color:color-mix(in srgb,var(--fg,#eef0f2) 88%,transparent);text-wrap:pretty}
.rk-board .cap p:lang(bn){font-family:"Hind Siliguri",var(--font-body,system-ui);line-height:1.65}
.rk-board .cap .gloss{font-style:italic;color:var(--muted,#8b939e);font-size:14px}
.rk-board .cap .gloss:lang(bn){font-style:normal}
.rk-board sup{font-size:.62em;line-height:0;vertical-align:.55em}
.rk-board sub{font-size:.62em;line-height:0;vertical-align:-.2em}
.rk-board .cap .mute{color:var(--muted,#8b939e);font-size:13.5px}
.rk-board .demo{font:500 12px/1.4 var(--font-body,system-ui);color:var(--muted,#8b939e);margin:4px 0 0;display:flex;gap:8px;align-items:center}
.rk-board .demo::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--mint,#20c997);flex:none}
.rk-board .ui,.rk-board .pins{position:absolute;inset:0;pointer-events:none}
.rk-board .ui>*,.rk-board .pins>.hit{pointer-events:auto}
.rk-board .hide{opacity:0!important;visibility:hidden!important;pointer-events:none!important}
.rk-board .fade{transition:opacity .3s ease,visibility 0s linear .3s,transform .45s cubic-bezier(.2,.7,.2,1)}
.rk-board .fade:not(.hide){transition:opacity .3s ease,visibility 0s,transform .45s cubic-bezier(.2,.7,.2,1)}
.rk-board button,.rk-board input{font:inherit;color:inherit}
.rk-board button{cursor:pointer;border:1px solid var(--line,#2a2f35);background:color-mix(in srgb,var(--bg,#0d0f11) 70%,var(--fg,#eef0f2) 6%);border-radius:999px;padding:8px 14px;font:500 14px/1 var(--font-body,system-ui);transition:background .2s,border-color .2s,color .2s,transform .12s}
.rk-board button:hover{border-color:color-mix(in srgb,var(--mint,#20c997) 55%,var(--line,#2a2f35))}
.rk-board button:active{transform:scale(.97)}
.rk-board button[aria-pressed=true]{background:var(--mint,#20c997);border-color:var(--mint,#20c997);color:#04241b}
.rk-board :focus-visible{outline:2px solid var(--mint,#20c997);outline-offset:2px}
.rk-board kbd{font:600 11px/1 var(--font-body,system-ui);padding:2px 5px;border:1px solid currentColor;border-radius:5px;opacity:.7;margin-left:6px}
.rk-board .panel{background:color-mix(in srgb,var(--bg,#0d0f11) 90%,transparent);border:1px solid var(--line,#2a2f35);border-radius:18px;box-shadow:0 24px 60px -28px rgba(0,0,0,.55);padding:12px}
.rk-board .chip-prompt{position:absolute;left:50%;bottom:11svh;transform:translateX(-50%);padding:12px 20px 12px 16px;border-radius:999px;background:color-mix(in srgb,var(--bg) 82%,transparent);border:1px solid var(--line);font:600 17px/1 var(--font-body);color:var(--fg);display:flex;gap:10px;align-items:center;white-space:nowrap;transition:opacity .35s ease,visibility 0s linear .35s}
.rk-board .chip-prompt:not(.hide){transition:opacity .35s ease,visibility 0s}
.rk-board .mic{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--mint,#20c997);flex:none;animation:rk-pulse 1.2s ease-in-out infinite alternate}
@keyframes rk-pulse{from{transform:scale(1)}to{transform:scale(1.35)}}
@keyframes rk-pulse-o{from{opacity:1}to{opacity:.45}}
.rk-board.rd .mic{animation-name:rk-pulse-o}
/* Try it: two rows in the band. */
.rk-board .try{position:absolute;left:50%;bottom:clamp(10px,2svh,18px);transform:translateX(-50%);width:min(900px,calc(100vw - 32px));display:flex;flex-direction:column;gap:8px;padding:10px 12px}
.rk-board .try .row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center}
.rk-board .try .row2{display:grid;grid-template-columns:minmax(260px,380px) minmax(0,1fr);gap:14px;align-items:center}
.rk-board .try .lab{font:600 11.5px/1 var(--font-body,system-ui);letter-spacing:.08em;text-transform:uppercase;color:var(--muted,#8b939e);margin:0 4px 0 2px}
.rk-board .try .gap{width:10px}
.rk-board .try .ctlnote{margin:0;font:400 12.5px/1.4 var(--font-body,system-ui);color:var(--muted,#8b939e)}
.rk-board .try .reply{color:var(--mint-ink,#3ee6b0);font-weight:500}
.rk-board .try .reply:empty{display:none}
.rk-board .try .x{display:none}
.rk-board .say{display:flex;align-items:center;gap:8px;border:1px solid var(--line,#2a2f35);border-radius:999px;padding:4px 4px 4px 14px;background:color-mix(in srgb,var(--bg,#0d0f11) 92%,transparent);min-width:0}
.rk-board .say input{flex:1;border:0;background:transparent;outline:none;font:400 14px/1.2 var(--font-body,system-ui);min-width:0;padding:6px 0}
.rk-board .say.boxed{position:absolute;z-index:3;box-shadow:0 18px 40px -18px rgba(0,0,0,.6)}
.rk-board .tryopen{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);height:44px;padding:0 20px;font-weight:600;display:none}
.rk-board .boxsel{position:absolute;border:2px dashed var(--mint,#20c997);border-radius:10px;pointer-events:none;background:color-mix(in srgb,var(--mint,#20c997) 8%,transparent)}
.rk-board .paused{position:absolute;left:50%;top:clamp(16px,3svh,28px);transform:translateX(-50%);display:flex;gap:10px;align-items:center;padding:6px 6px 6px 16px;font:500 14px/1 var(--font-body,system-ui)}
.rk-board .play{position:absolute;right:var(--gut);bottom:calc(var(--band) + 10px)}
/* Handwriting styles: in the band, right of the caption. */
.rk-board .styles{position:absolute;right:var(--gut);bottom:0;height:var(--band);display:flex;flex-wrap:wrap;gap:6px;align-items:center;align-content:center;justify-content:flex-end;max-width:min(560px,48vw)}
.rk-board .styles .lab{font:600 11.5px/1 var(--font-body,system-ui);letter-spacing:.08em;text-transform:uppercase;color:var(--muted,#8b939e);margin-right:4px}
.rk-board .styles .note,.rk-board .styles .sound{flex-basis:100%;text-align:right;margin:2px 2px 0;font:400 12.5px/1.4 var(--font-body,system-ui);color:var(--muted,#8b939e)}
.rk-board .styles .sound b{font-weight:600;color:var(--fg,#eef0f2)}
/* The live simulation's controls: one compact card in the band. */
.rk-board .sim{position:absolute;right:var(--gut);bottom:clamp(8px,1.6svh,14px);width:min(620px,52vw);display:grid;grid-template-columns:1fr 1fr auto;gap:6px 14px;align-items:center;font:400 13px/1.35 var(--font-body,system-ui);padding:10px 14px}
.rk-board .sim .read{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:2px 14px;font-variant-numeric:tabular-nums}
.rk-board .sim .read output{display:block}
.rk-board .sim .read output:first-child{font-weight:600}
.rk-board .sim .read output:empty{display:none}
.rk-board .sim label{display:flex;align-items:center;gap:8px;font-weight:600}
.rk-board .sim input[type=range]{flex:1;accent-color:var(--mint,#20c997);min-width:0}
.rk-board .sim .steps{display:flex;align-items:center;gap:6px}
.rk-board .sim .stepname{grid-column:1/-1;color:var(--muted,#8b939e);font-size:12.5px}
.rk-board .sim .hint{grid-column:1/-1;margin:0;color:var(--mint-ink,#3ee6b0);font-weight:500}
/* AI ▾: one card anchored to the lasso by a mint connector. */
.rk-board .aimenu{position:absolute;left:0;top:0;width:212px;padding:0;overflow:visible;transform-origin:0 0}
.rk-board .aimenu .conn{position:absolute;top:22px;height:1.5px;width:26px;left:-26px;background:var(--mint,#20c997)}
.rk-board .aimenu.below .conn{left:22px;top:-26px;width:1.5px;height:26px}
.rk-board .aimenu .head{display:flex;align-items:center;gap:8px;font:700 12px/1 var(--font-body,system-ui);letter-spacing:.06em;color:var(--mint-ink,#3ee6b0);padding:12px 14px 8px}
.rk-board .aimenu .head i{width:7px;height:7px;border-radius:50%;background:var(--mint,#20c997)}
.rk-board .aimenu .items{display:flex;flex-direction:column;padding:0 6px 6px}
.rk-board .aimenu button{display:block;width:100%;text-align:left;border:0;border-radius:10px;background:transparent;padding:0 10px;height:31px;font:500 13.5px/31px var(--font-body,system-ui);color:color-mix(in srgb,var(--fg,#eef0f2) 62%,transparent);border-top:1px solid var(--line,#2a2f35);opacity:0;transform:translateY(-4px);transition:opacity .25s ease calc(var(--i)*30ms),transform .35s cubic-bezier(.2,.8,.2,1) calc(var(--i)*30ms),background .15s,color .15s}
.rk-board .aimenu button:first-child{border-top-color:transparent}
.rk-board .aimenu.open button{opacity:1;transform:none}
.rk-board .aimenu button.lit{background:var(--mint,#20c997);color:#04241b;font-weight:600;border-top-color:transparent}
.rk-board .aimenu button.lit+button{border-top-color:transparent}
.rk-board .aimenu button.press{transform:scale(.97)}
.rk-board .aimenu .say2{font:500 12px/1.35 var(--font-body,system-ui);color:var(--mint-ink,#3ee6b0);margin:0 14px 10px}
.rk-board .aimenu .say2:empty{display:none}
.rk-board .tip{position:absolute;left:0;top:0;max-width:260px;padding:10px 14px;font:400 13.5px/1.45 var(--font-body,system-ui);transform:translate(-50%,calc(-100% - 14px))}
.rk-board .tip b{display:block;font-weight:600;margin-bottom:2px}
.rk-board .tip b span{font-family:"Hind Siliguri",sans-serif;font-weight:700;color:var(--muted,#8b939e);margin-left:6px}
/* 3D labels: two columns with elbow leaders (SVG), like the drawing. */
.rk-board .leads{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;transition:opacity .3s}
.rk-board .leads polyline{fill:none;stroke:color-mix(in srgb,var(--fg,#eef0f2) 62%,transparent);stroke-width:1.3}
.rk-board .leads circle{fill:var(--fg,#eef0f2);stroke:color-mix(in srgb,var(--bg,#0d0f11) 75%,transparent);stroke-width:3;paint-order:stroke}
.rk-board .lab3d{position:absolute;left:0;top:0;font:600 17px/1.15 var(--font-body,system-ui);white-space:nowrap;text-shadow:0 1px 12px var(--bg,#0d0f11),0 0 2px var(--bg,#0d0f11)}
.rk-board .lab3d small{font:700 14.5px/1.3 "Hind Siliguri",sans-serif;color:color-mix(in srgb,var(--fg,#eef0f2) 80%,transparent);display:block}
.rk-board .num3d{position:absolute;left:0;top:0;width:22px;height:22px;border-radius:50%;background:var(--fg,#eef0f2);color:var(--bg,#0d0f11);font:700 12px/22px var(--font-body,system-ui);text-align:center;box-shadow:0 0 0 2.5px color-mix(in srgb,var(--bg,#0d0f11) 80%,transparent),0 4px 10px rgba(0,0,0,.35)}
.rk-board .c3dt{position:absolute;left:var(--gut);top:clamp(14px,3.6svh,36px);display:flex;flex-direction:column;gap:4px}
.rk-board .c3dt b{font:600 clamp(24px,2.5vw,36px)/1.05 var(--font-display,Jost,serif);letter-spacing:-.02em;font-variation-settings:"opsz" 72}
.rk-board .c3dt b:lang(bn){font-family:"Hind Siliguri",serif;font-weight:700;font-size:clamp(21px,2.1vw,30px)}
.rk-board .c3dt span{font:600 clamp(13px,1.15vw,17px)/1.2 var(--font-body,system-ui);color:var(--muted,#8b939e)}
.rk-board .cap .row3{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px}
.rk-board .cap .b-lab3{pointer-events:auto;padding:6px 12px;font-size:13px}
.rk-board .lab3d.r{text-align:right}
.rk-board .legend{position:absolute;left:16px;right:16px;display:grid;grid-template-columns:1fr 1fr;gap:3px 12px;margin:0;padding:0;list-style:none;font:500 12px/1.3 var(--font-body,system-ui)}
.rk-board .legend li{display:flex;gap:6px;align-items:baseline;min-width:0}
.rk-board .legend b{flex:none;width:18px;height:18px;border-radius:50%;background:var(--fg,#eef0f2);color:var(--bg,#0d0f11);font:700 11px/18px var(--font-body,system-ui);text-align:center}
.rk-board .legend span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rk-board .legend small{font:700 11.5px/1.2 "Hind Siliguri",sans-serif;color:var(--muted,#8b939e);margin-left:4px}
.rk-board .pin{position:absolute;left:0;top:0;padding:7px 11px;font:500 13px/1.35 var(--font-body,system-ui);white-space:nowrap;transform:translate(-50%,calc(-100% - 16px));border-radius:12px;font-variant-numeric:tabular-nums}
.rk-board .pins .fade{transition:opacity .25s ease,visibility 0s linear .25s}
.rk-board .pins .fade:not(.hide){transition:opacity .25s ease,visibility 0s}
.rk-board.rd .cap,.rk-board.rd .cap.on{transform:none;transition:opacity .2s linear,visibility 0s linear .2s}
.rk-board.rd .cap.on{transition:opacity .2s linear,visibility 0s}
.rk-board.rd .aimenu button,.rk-board.rd .aimenu.open button{transform:none;transition:opacity .2s linear,background .2s,color .2s}
.rk-board.rd button:active{transform:none}
.rk-board .dbg{position:absolute;left:8px;top:8px;font:12px/1.4 ui-monospace,monospace;background:rgba(0,0,0,.6);color:#fff;padding:6px 8px;border-radius:6px;pointer-events:none;white-space:pre}
@media (max-width:760px){
  .rk-board .stage{--gut:16px}
  .rk-board .cap,.rk-board .cap.solo{grid-template-columns:1fr;align-content:start;align-items:start;padding-top:12px;row-gap:8px}
  .rk-board .cap h2,.rk-board .cap h3{font-size:25px}
  .rk-board .cap p{font-size:14px}
  .rk-board .cap .r .demo{margin-top:2px}
  .rk-board .cap.compact .r{display:none}
  .rk-board .styles{left:16px;right:16px;bottom:auto;top:calc(100% - var(--band) + 108px);height:auto;max-width:none;justify-content:flex-start}
  .rk-board .styles .note{text-align:left}
  .rk-board .styles .sound{display:none}
  .rk-board .sim{left:12px;right:12px;width:auto;grid-template-columns:1fr 1fr;gap:4px 10px;padding:10px;font-size:12.5px}
  .rk-board .sim .steps{grid-column:1/-1;justify-content:space-between}
  .rk-board .try{bottom:12px;padding:10px}
  .rk-board .try .row2{grid-template-columns:1fr}
  .rk-board .try .presets{flex-wrap:nowrap;overflow-x:auto;justify-content:flex-start;scrollbar-width:none;padding-bottom:2px}
  .rk-board .try .presets button{flex:none}
  .rk-board .try .x{display:inline-block;margin-left:auto}
  .rk-board .tryopen{display:block}
  .rk-board .chip-prompt{font-size:15px}
  .rk-board .aimenu{width:186px}
}
`;

// ------------------------------------------------------------------ copy ---
const T_EN = {
  k03: "03 · 08:40 · Period 2, Biology", k04: "04 · 09:10 · Period 3, Physics",
  h03: "It understands what you say.", h04: "It understands what you write.",
  p03: "Say “draw a plant cell”, or drag a box and type. The magic pen draws it in front of the class: the outline first, then each part, then the labels.",
  ctl03: "Esc stops the pen. One Undo removes the drawing.",
  tap: "Tap any part to learn what it does.",
  d3: "Then put a 3D model the class can turn on the slide: a Smart Object.", drag: "Drag to turn it. Tap any part to learn what it does.", simHow: "Drag the arrow to change the speed and angle. → or the clicker steps it.",
  p04: "Select anything and open AI ▾. Turn a scrawl into typed maths. Solve a problem step by step, in handwriting, under the question.",
  styles: "In the hand you choose: Print, Joined, Cursive or your own.",
  sound: "Turn the sound on: the chalk gets louder as the pen moves faster.", soundWhere: "Sound: top right ↗",
  vis: "Make a graph plots it. Visualize this turns it into a live simulation on the slide, stepped with a clicker.",
  demo: "Recorded demo. In Rupok, your own AI does this live.",
};
const T_BN = {
  k03: "০৩ · ০৮:৪০ · ২য় পিরিয়ড, জীববিজ্ঞান", k04: "০৪ · ০৯:১০ · ৩য় পিরিয়ড, পদার্থবিজ্ঞান",
  h03: "যা বলেন, বোঝে।", h04: "যা লেখেন, বোঝে।",
  p03: "“উদ্ভিদ কোষ আঁকো” বলুন, বা একটা বক্স টেনে লিখুন। ম্যাজিক পেন ক্লাসের সামনেই আঁকে: আগে বাইরের রেখা, তারপর প্রতিটি অংশ, শেষে লেবেল।",
  ctl03: "Esc চাপলে পেন থামে। একবার Undo করলেই পুরো আঁকাটা মুছে যায়।",
  tap: "যেকোনো অংশে ট্যাপ করলে জানবেন সেটা কী করে।",
  d3: "তারপর স্লাইডে বসিয়ে দিন ঘোরানো যায় এমন 3D মডেল: একটি স্মার্ট অবজেক্ট।", drag: "টেনে ঘুরিয়ে দেখুন। যেকোনো অংশে ট্যাপ করলে জানবেন সেটা কী করে।", simHow: "তীর টেনে বেগ ও কোণ বদলান। → বা ক্লিকারে ধাপে ধাপে চলে।",
  p04: "বোর্ডের যেকোনো কিছু সিলেক্ট করে AI ▾ খুলুন। হাতের লেখা গণিতকে টাইপ করা গণিতে বদলান। প্রশ্নের নিচেই হাতের লেখায় ধাপে ধাপে সমাধান লিখিয়ে নিন।",
  styles: "যে হাতের লেখা চান: Print, Joined, Cursive, বা আপনার নিজের।",
  sound: "সাউন্ড চালু করুন: কলম যত দ্রুত চলে, চকের শব্দ তত জোরে।", soundWhere: "সাউন্ড: উপরে ডানে ↗",
  vis: "Make a graph দিয়ে গ্রাফ, আর Visualize this দিয়ে স্লাইডেই চলমান সিমুলেশন, ক্লিকারে ধাপে ধাপে।",
  demo: "রেকর্ড করা ডেমো। Rupok-এ আপনার নিজের AI এটা লাইভ করে।",
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function headingHTML(tag, en, bn, lang) {
  return lang === "bn"
    ? `<${tag}><span lang="bn">${esc(bn)}</span><span class="l2" lang="en">${esc(en)}</span></${tag}>`
    : `<${tag}><span>${esc(en)}</span><span class="l2" lang="bn">${esc(bn)}</span></${tag}>`;
}
function templateHTML(lang) {
  const T = lang === "bn" ? T_BN : T_EN, L = lang === "bn" ? ' lang="bn"' : "";
  const cap = (id, a, b, inner, solo = false) => `<section class="cap${solo ? " solo" : ""}" data-id="${id}" data-a="${a}" data-b="${b}">${inner}</section>`;
  const p = (s, cls = "") => `<p${cls ? ` class="${cls}"` : ""}${L}>${esc(s)}</p>`;
  const alt = (en) => `<p class="sr">${esc(en)}</p>`;
  const demo = `<p class="demo"${L}>${esc(T.demo)}</p>`;
  const kick = (k) => `<span class="kicker"${L}>${esc(k)}</span>`;
  // Glosses translate the Bangla question for English readers; on /bn/ the board already says it.
  const gloss = (en, bn) => (lang === "bn" ? (bn ? `<p class="gloss" lang="bn">${bn}</p>` : "") : `<p class="gloss">${en}</p>`);
  const ms = "m&#8239;s<sup>−1</sup>", ms2 = "m&#8239;s<sup>−2</sup>";
  return `
<div class="stage">
  <canvas class="gl" aria-hidden="true"></canvas>
  <canvas class="flat" aria-hidden="true"></canvas>
  <div class="sheen" aria-hidden="true"></div>
  <div class="layers2d" aria-hidden="true"><div class="box"></div></div>
  <canvas class="pen" aria-hidden="true"></canvas>
  <div class="scrim" aria-hidden="true"></div>
  <canvas class="tbar" aria-hidden="true"></canvas>
  <div class="copy">
    ${cap("say", 0.05, 0.22, `<div class="l">${kick(T.k03)}${headingHTML("h2", T_EN.h03, T_BN.h03, lang)}</div><div class="r">${p(T.p03)}${demo}${alt("The magic pen draws a labelled plant cell: wall, membrane, vacuole, nucleus, chloroplasts, mitochondria, ER, Golgi, ribosomes and more.")}</div>`)}
    ${cap("smart", 0.3, 0.4, `<div class="l">${headingHTML("h3", "A Smart Object", "স্মার্ট অবজেক্ট", lang)}</div><div class="r">${p(T.d3)}<p class="mute row3"${L}>${esc(T.drag)} <button class="b-lab3" aria-pressed="false">Hide labels</button></p>${alt("A 3D cross-section of the plant cell stands up from the drawing: wall, membrane, nucleus, vacuole, chloroplasts, mitochondria, ER, Golgi and ribosomes.")}</div>`)}
    ${cap("write", 0.42, 0.5, `<div class="l">${kick(T.k04)}${headingHTML("h2", T_EN.h04, T_BN.h04, lang)}</div><div class="r">${p(T.p04)}${gloss(`A ball is thrown straight up at 19.6&nbsp;${ms} (g = 9.8&nbsp;${ms2}). (c) How high does it rise? (d) Find its velocity and position after 3&nbsp;s.`)}${demo}${alt("Convert to maths: the scrawl becomes h = ut − ½gt².")}</div>`)}
    ${cap("ga", 0.5, 0.565, `<div class="l">${headingHTML("h3", "Solve this · part (c)", "সমাধান · গ", lang)}</div><div class="r">${gloss("(c) How high does it rise? Written step by step, under the question.", "(গ) বলটি কত উঁচুতে উঠবে? প্রশ্নের নিচেই ধাপে ধাপে লেখা।")}${alt("The working: v² = u² − 2gh, so 19.6h = 384.16 and h = 19.6 m.")}</div>`)}
    ${cap("styles", 0.61, 0.72, `<div class="l">${headingHTML("h3", "Handwriting styles", "হাতের লেখার ধরন", lang)}${p(T.styles)}</div>`, true)}
    ${cap("gha", 0.565, 0.61, `<div class="l">${headingHTML("h3", "Solve this · part (d)", "সমাধান · ঘ", lang)}${gloss("(d) Velocity and position after 3&nbsp;s.", "(ঘ) ৩ সেকেন্ড পর বেগ ও অবস্থান।")}${alt("After 3 s: v = −9.8 m per s (moving down at 9.8 m per s) and h = 58.8 − 44.1 = 14.7 m.")}</div>`, true)}
    ${cap("graph", 0.76, 0.84, `<div class="l">${headingHTML("h3", "Make a graph", "গ্রাফ বানাও", lang)}</div><div class="r">${p(T.vis)}${alt("h = 19.6t − 4.9t²: maximum height 19.6 m at 2 s; part (d) at (3 s, 14.7 m); lands at 4 s.")}</div>`)}
    ${cap("vis", 0.84, 0.94, `<div class="l">${headingHTML("h3", "Visualize this", "ভিজ্যুয়ালাইজ", lang)}${p(T.simHow, "mute")}${alt("A live projectile simulation: change the speed and the angle, then step it with the clicker or the arrow keys.")}</div>`, true)}
  </div>
  <div class="pins">
    <svg class="leads hide fade" aria-hidden="true"></svg>
    <div class="aimenu panel hit hide fade" role="menu" aria-label="AI menu">
      <span class="conn" aria-hidden="true"></span>
      <div class="head" aria-hidden="true"><i></i>AI ▾</div>
      <div class="items">${[["solve", "Solve this"], ["convert", "Convert to maths"], ["fix", "Fix this"], ["visualize", "Visualize this"], ["graph", "Make a graph"], ["diagram", "Make a diagram"], ["own", "✎ Your own words"]].map(([a, t], i) => `<button role="menuitem" data-act="${a}" style="--i:${i}">${t}</button>`).join("")}</div>
      <p class="say2" aria-live="polite"></p>
    </div>
    <div class="tip panel hit hide fade" role="status"><b></b><span class="tt"></span></div>
    <div class="c3dt hide fade" aria-hidden="true">${lang === "bn" ? `<b lang="bn">উদ্ভিদ কোষ · ত্রিমাত্রিক মডেল</b><span>Plant cell · 3D model</span>` : `<b>Plant cell · 3D model</b><span lang="bn">উদ্ভিদ কোষ · ত্রিমাত্রিক মডেল</span>`}</div>
    <div class="vlab pin panel hide fade" aria-hidden="true"></div>
    <div class="rlab pin panel hide fade" aria-hidden="true"></div>
  </div>
  <div class="ui">
    <div class="chip-prompt hide" aria-hidden="true"><i class="mic"></i><span lang="bn">উদ্ভিদ কোষ আঁকো</span> · <span>Draw a plant cell</span></div>
    <ol class="legend hide fade" aria-label="Labels"></ol>
    <div class="try panel hide fade" role="group" aria-label="Try the magic pen">
      <div class="row presets">
        <span class="lab" aria-hidden="true">Try it</span>
        <button data-preset="cell" aria-pressed="true">Plant cell</button><button data-preset="heart" aria-pressed="false">Human heart</button><button data-preset="solar" aria-pressed="false">Solar system</button><button data-preset="circuit" aria-pressed="false">Simple circuit</button>
        <span class="gap" aria-hidden="true"></span>
        <button class="b-stop" aria-pressed="false">Stop<kbd>Esc</kbd></button><button class="b-undo">Undo</button><button class="b-lab" aria-pressed="false">Hide labels</button>
        <button class="x" aria-label="Close Try it">✕</button>
      </div>
      <div class="row2">
        <form class="say"><i class="mic" aria-hidden="true"></i><input type="text" enterkeyhint="go" autocomplete="off" aria-label="Say or type what to draw" placeholder="Say or type… “draw a heart”"><button type="submit">Draw</button></form>
        <p class="ctlnote"${L}><span class="reply" aria-live="polite"></span> ${esc(T.ctl03)} ${esc(T.tap)}</p>
      </div>
    </div>
    <button class="tryopen hide fade" aria-expanded="false">Try it ▸</button>
    <div class="paused panel hide fade" role="status"><span>The pen is stopped.</span><button class="b-cont2">Continue</button></div>
    <div class="styles hide fade" role="group" aria-label="Handwriting style">
      <span class="lab">Handwriting</span>
      <button data-style="print" aria-pressed="true">Print</button><button data-style="joined" aria-pressed="false">Joined</button><button data-style="cursive" aria-pressed="false">Cursive</button><button data-style="mine" aria-pressed="false">My handwriting</button>
      <p class="note hide">Sample hand. In Rupok you draw your letters once in Settings.</p>
      <p class="sound"${L}>${esc(T.sound)} <b>${esc(T.soundWhere)}</b></p>
    </div>
    <div class="sim panel hide fade" role="group" aria-label="Projectile simulation">
      <div class="read" aria-live="polite"><output class="r1"></output><output class="r2"></output><output class="r3"></output><output class="r4"></output></div>
      <label>u <input class="in-u" type="range" min="5" max="25" step="0.1" value="19.6" aria-label="Launch speed u, metres per second"></label>
      <label>θ <input class="in-th" type="range" min="15" max="90" step="1" value="90" aria-label="Launch angle theta, degrees"></label>
      <div class="steps"><button class="b-back" aria-label="Step back (left arrow)">←</button><button class="b-next" aria-label="Next step (right arrow or Space)">Next →</button></div>
      <span class="stepname" aria-live="polite"></span>
      <p class="hint hide"></p>
    </div>
    <button class="play hide fade" aria-label="Play this drawing">▶ Play</button>
  </div>
  <div class="dbg" hidden></div>
</div>`;
}

// ------------------------------------------------------------ scroll map ---
// Beats in "desktop p" (the table in specs/board.md); the phone map scales the
// same order between its own seams.
const BEATS = [
  ["in", 0, 0.04], ["door", 0.04, 0.08], ["draw", 0.08, 0.22], ["try", 0.22, 0.3], ["cell", 0.3, 0.4], ["track1", 0.4, 0.44],
  ["convert", 0.44, 0.5], ["ga", 0.5, 0.565], ["gha", 0.565, 0.61], ["styles", 0.61, 0.72], ["track2", 0.72, 0.76],
  ["graph", 0.76, 0.82], ["vis", 0.82, 0.94], ["track3", 0.94, 0.96], ["out", 0.96, 1.0001],
];
const RESTS = [0.26, 0.36, 0.495, 0.56, 0.605, 0.648, 0.675, 0.705, 0.815, 0.88];
const DRAW_BEATS = new Set(["draw", "convert", "ga", "gha", "graph", "vis"]);
function toP(p, s) {
  if (p <= s) return 0.04 * (p / s);
  if (p >= 1 - s) return 0.96 + 0.04 * ((p - (1 - s)) / s);
  return 0.04 + (0.92 * (p - s)) / (1 - 2 * s);
}
function fromP(P, s) {
  if (P <= 0.04) return (P / 0.04) * s;
  if (P >= 0.96) return 1 - s + ((P - 0.96) / 0.04) * s;
  return s + ((P - 0.04) / 0.92) * (1 - 2 * s);
}
function beatOf(P) { for (let i = 0; i < BEATS.length; i++) if (P < BEATS[i][2]) return BEATS[i]; return BEATS[BEATS.length - 1]; }
const cellE = (P, reduce) => (reduce ? (P >= 0.3 && P < 0.4 ? 1 : 0) : sstep(0.3, 0.34, P) * (1 - sstep(0.38, 0.4, P)));
const stageE = (P, reduce) => (reduce ? (P >= 0.84 && P < 0.95 ? 1 : 0) : sstep(0.83, 0.87, P));
function pageC(P) {
  if (P < 0.4) return 0;
  if (P < 0.44) return inOut2((P - 0.4) / 0.04);
  if (P < 0.72) return 1;
  if (P < 0.76) return 1 + inOut2((P - 0.72) / 0.04);
  if (P < 0.94) return 2;
  if (P < 0.96) return 2 + inOut2((P - 0.94) / 0.02);
  return 3;
}
/** Reduced motion: the rest pose each stretch of scroll cuts to. */
function reduceP(P) {
  if (P < 0.04) return 0;
  if (P < 0.3) return 0.26;
  if (P < 0.4) return 0.36;
  if (P < 0.42) return 0.26;
  if (P < 0.74) return 0.6;
  if (P < 0.84) return 0.79;
  if (P < 0.95) return 0.88;
  return 1;
}
function evalKeys(keys, P) {
  if (P <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (P <= keys[i][0]) { const [a, va] = keys[i - 1], [b, vb] = keys[i]; return lerp(va, vb, (P - a) / (b - a || 1)); }
  return keys.at(-1)[1];
}
const CLOCK = {
  "03": { time: "08:40", label: "Period 2, Biology", labelBn: "২য় পিরিয়ড, জীববিজ্ঞান", chapter: "03" },
  "04": { time: "09:10", label: "Period 3, Physics", labelBn: "৩য় পিরিয়ড, পদার্থবিজ্ঞান", chapter: "04" },
};
const REDUCE_MENU = { convert: "convert", ga: "solve-ga", gha: "solve-gha", graph: "graph" };
const SCRIPTED = { convert: ["convert", 0.495], "solve-ga": ["solve", 0.56], "solve-gha": ["solve", 0.605], graph: ["graph", 0.815], visualize: ["visualize", 0.88] };
const ACT_NAME = { solve: "Solve this", convert: "Convert to maths", fix: "Fix this", visualize: "Visualize this", graph: "Make a graph", diagram: "Make a diagram", own: "Your own words" };
function matchPrompt(s) {
  const t = s.toLowerCase();
  if (/heart|হৃৎপিণ্ড|হৃদপিণ্ড/.test(t)) return "heart";
  if (/solar|planet|সৌর|গ্রহ/.test(t)) return "solar";
  if (/circuit|বর্তনী/.test(t)) return "circuit";
  if (/plant|cell|উদ্ভিদ|কোষ/.test(t)) return "cell";
  return null;
}
const PRESET_NAME = { cell: ["Plant cell", "উদ্ভিদ কোষ"], heart: ["Human heart", "মানব হৃৎপিণ্ড"], solar: ["Solar system", "সৌরজগৎ"], circuit: ["Simple circuit", "সরল বর্তনী"] };
// The layered 2D model (no WebGL): labels sit mid-stack so their leaders stay
// on their parts as it turns; ribosomes lie in the jelly.
const CELL_LAYERS = [["p:wall", "p:plasmo"], ["p:membrane", "p:cyto", "p:ribo"], ["p:vacuole", "p:ser", "p:rer"], ["label"], ["p:golgi", "p:perox"], ["p:nucleus", "p:nucleolus"], ["p:chloro", "p:mito"]];
const LABEL_LAYER = CELL_LAYERS.findIndex((l) => l.includes("label"));
const ALL_CELL_TAGS = new Set(CELL_LAYERS.flat());
const H_NONE = new Set(), H_LABEL = new Set(["label"]), H_SCR = new Set(["scrawl"]), H_WORK = new Set(["work"]), H_SCR_WORK = new Set(["scrawl", "work"]), H_GRAPH = new Set(["graph", "lasso"]);
const H_LAYER = CELL_LAYERS.map((keep) => new Set([...ALL_CELL_TAGS, "title"].filter((t) => !keep.includes(t))));
const FINAL_SHADER = {
  uniforms: { tDiffuse: { value: null }, tBB: { value: null }, uTime: { value: 0 }, uCover: { value: 0 }, uVig: { value: 0 }, uGrain: { value: 0.02 }, uRes: { value: new THREE.Vector2(1, 1) }, uBase: { value: new THREE.Vector3() }, uBBk: { value: 1 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tBB; uniform float uTime, uCover, uVig, uGrain, uBBk; uniform vec2 uRes; uniform vec3 uBase; varying vec2 vUv;
float h(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
void main(){
  vec4 c = texture2D(tDiffuse, vUv);
  vec3 bb = texture2D(tBB, vUv).rgb;
  // The Blank Board's own light (its key glow and vignette) lives in screen
  // space, added as a small offset: the slab itself is one flat colour, so
  // pages meet without a step and every frame carries the door's light.
  c.rgb += (bb - uBase) * uBBk;
  vec2 d = vUv - 0.5;
  c.rgb *= 1.0 - smoothstep(0.38, 0.95, length(d * vec2(1.0, 0.86))) * uVig;
  c.rgb += (h(floor(vUv * uRes) + fract(uTime) * 61.0) - 0.5) * uGrain;
  c.rgb = mix(c.rgb, bb, uCover);
  gl_FragColor = vec4(c.rgb, 1.0);
}`,
};
const INK_GLOW = { dark: 0.55, light: 0.25 };
// Scratch objects for the frame loop (allocation-free).
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q0 = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), C1 = new THREE.Color();
const PC = { x: 0, y: 0 }, PT = [0, 0], PT2 = [0, 0], DB = new THREE.Vector2();

// ------------------------------------------------- the lit board surface ---
// The slate must render as exactly the Blank Board the seams cross-fade to.
// NeutralToneMapping crushes the darks (out ≈ 6.25·x² below 0.08), so the
// slab's emissive map is solved backwards: for every texel, the linear input
// that the tone curve turns into the Blank Board's own colour there (its
// key-light glow at (0.18W, −0.1H) and its vignette), minus what the lights add.
function toneFwd(c, ex) {
  let r = c[0] * ex, g = c[1] * ex, b = c[2] * ex;
  const x = Math.min(r, g, b), off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  r -= off; g -= off; b -= off;
  const pk = Math.max(r, g, b);
  if (pk < 0.76) return [r, g, b];
  const d = 0.24, np = 1 - (d * d) / (pk + d - 0.76), k = np / pk, gg = 1 - 1 / (0.15 * (pk - np) + 1);
  return [lerp(r * k, np, gg), lerp(g * k, np, gg), lerp(b * k, np, gg)];
}
function toneInv(t, ex) {
  const c = t.slice();
  for (let i = 0; i < 48; i++) { const f = toneFwd(c, ex); for (let k = 0; k < 3; k++) c[k] = Math.max(0, c[k] + (t[k] - f[k]) * 1.6); }
  return c;
}
const s2l = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
// What the key, fill and environment add on top of the emissive (linear), per theme.
const BOARD_LIT = { dark: [0.0093, 0.0094, 0.0095], light: [0.05, 0.05, 0.05] }, BOARD_ALBEDO = { dark: 0x111214, light: 0x7c7e7c };
const SLAB_W = 17.2, SLAB_H = 20;
const EMI = {};
function boardEmissive(theme, portrait) {
  const key = theme + portrait;
  if (EMI[key]) return EMI[key];
  const dark = theme === "dark", ex = dark ? 1 : 2 ** 0.35, lit = BOARD_LIT[theme];
  const sw = portrait ? SLAB_H : SLAB_W, sh = portrait ? SLAB_W : SLAB_H, pw = portrait ? 9 : 16, ph = portrait ? 16 : 9, W = portrait ? 900 : 1600, H = portrait ? 1600 : 900;
  const tw = Math.round(sw * 15), th = Math.round(sh * 15), data = new Uint8Array(tw * th * 4), lin = new Float32Array(tw * th * 3);
  // The slab is the Blank Board's flat colour; its glow and vignette are added
  // in screen space by the final pass (FINAL_SHADER), so tiles never step.
  const base = dark ? [23, 25, 28] : [246, 247, 245], glow = [255, 255, 255], ga = 0, va = 0, vc = [0, 0, 0], grain = 0;
  const R = Math.hypot(W, H), kx = W * 0.18, ky = -H * 0.1, r0 = Math.min(W, H) * 0.45, r1 = R * 0.62;
  let mx = 1e-6;
  // The tone solve is 48 iterations per texel; with the glow and vignette in
  // screen space only a handful of distinct targets remain (the flat colour
  // and the gutter ledge), so each is solved once (was ~0.4 s on every mount).
  const solved = new Map();
  for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
    const X = ((i + 0.5) / tw - 0.5) * sw, Y = ((j + 0.5) / th - 0.5) * sh, px = ((X + pw / 2) / pw) * W, py = ((ph / 2 - Y) / ph) * H;
    const a1 = ga * clamp(1 - Math.hypot(px - kx, py - ky) / (R * 0.9)), a2 = va * clamp((Math.hypot(px - W / 2, py - H / 2) - r0) / (r1 - r0));
    // The seam between two pages: a hairline groove at the slab edge.
    // The gutter between two pages: a faint ledge (lighter line), not a crack.
    const edge = portrait ? Math.min(j, th - 1 - j) : Math.min(i, tw - 1 - i), seam = edge === 0 ? (dark ? 1.12 : 0.985) : 1;
    const t = [0, 1, 2].map((k) => s2l(clamp(((base[k] * (1 - a1) + glow[k] * a1) * (1 - a2) + vc[k] * a2 + grain) * seam, 0, 255)));
    const tk = t[0] + "," + t[1] + "," + t[2];
    let e = solved.get(tk);
    if (!e) solved.set(tk, (e = toneInv(t, ex)));
    const o = (j * tw + i) * 3;
    for (let k = 0; k < 3; k++) { const v = Math.max(0, e[k] - lit[k]); lin[o + k] = v; if (v > mx) mx = v; }
  }
  for (let n = 0; n < tw * th; n++) { for (let k = 0; k < 3; k++) data[n * 4 + k] = Math.round((lin[n * 3 + k] / mx) * 255); data[n * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(data, tw, th, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  return (EMI[key] = { tex, k: mx });
}

/** The 3D cell's leader order on one side: routed (over the nucleus) first,
 * farthest anchor highest; the rest top to bottom. */
function labOrder(a, b, side) { return a.route !== b.route ? (a.route ? -1 : 1) : a.route ? (b.x - a.x) * -side : a.y - b.y; }
function throughNuc(ax, ay, bx, by, ncx, ncy, nrx, nry) {
  for (let k = 1; k < 15; k++) { const t = k / 15, x = ax + (bx - ax) * t, y = ay + (by - ay) * t; if (((x - ncx) / nrx) ** 2 + ((y - ncy) / nry) ** 2 < 1) return true; }
  return false;
}

// ----------------------------------------------------------------- mount ---
export function mount(container, opts = {}) {
  const mq = (q) => matchMedia(q).matches;
  const S = {
    tier: ["high", "mid", "low", "none"].includes(opts.tier) ? opts.tier : detectTier(),
    reduce: typeof opts.reduce === "boolean" ? opts.reduce : mq("(prefers-reduced-motion: reduce)"),
    theme: opts.theme === "light" || opts.theme === "dark" ? opts.theme : mq("(prefers-color-scheme: dark)") ? "dark" : "light",
    lang: opts.lang === "bn" ? "bn" : "en",
    shared: opts.shared ?? { strokes: [], audio: null, soundOn: false },
    first: !!opts.first, last: !!opts.last, seam: opts.seam ?? 40, phone: mq("(max-width: 760px)"),
    // ?emi0 renders the slate with its emissive off: how BOARD_LIT was measured.
    debug: /[?&]debug\b/.test(location.search), emi0: /[?&]emi0\b/.test(location.search),
    p: 0, P: 0, beat: null, chapter: "", dead: false, ready: false, mode2d: false, err: false,
    W: 1, H: 1, portrait: false, lay: null, dprCap: 2, step: 0,
    pages: [0, 1, 2, 3].map(() => ({ d: null, inkT: 0, ver: 0, keys: [[0, 0]] })), tiles: [],
    preset: null, presetT: 0, paused: false, undo: 0, undone: false, hideLabels: false, inTry: false, play: null,
    style: "print", rewrite: null, box: null, tipPart: null, menuId: null,
    sim: { u: 19.6, th: 90, step: 0, t: 0, tT: 0, k: 0.25, kT: 0.25, anim: false, tried: [], T: 4, H: 19.6, R: 0, flash: 0, drag: false },
    rot: { yaw: 0, pitch: 0, vy: 0, vp: 0, drag: null, last: -1e9 },
    cam: { x: 0, y: 0, z: 0.072, d: 30, yaw: 0, pitch: 0 }, camT: { x: 0, y: 0, z: 0.072, d: 30, yaw: 0, pitch: 0 }, band: 120, bandPx: -1, trySheet: false,
    par: { x: 0, y: 0, tx: 0, ty: 0 }, tilt: { x: 0, y: 0, tx: 0, ty: 0 },
    flatMode: "?", visible: false, running: false, dirty: true, glShown: false, glHalt: false, outT0: 0, cover: 0, lowBB: false,
    doorT0: 0, swapped: false, flip: null, qKey: -1, lastC: -1, layersOn: false, ready2d: false,
    pen: { on: false, x: 0, y: 0, lx: NaN, ly: NaN, rect: null, key: null, k: null },
    gov: { n: 0, vs: new Float32Array(30), vsync: 1000 / 60, frames: 0, miss: 0, t0: 0, calm: 0, rises: 0, bloomOff: false, fps: 0 },
  };
  S.pal = palette(S.theme);
  {
    const want = opts.preset ?? new URLSearchParams(location.search).get("preset");
    if (want && PRESETS[want] && want !== "cell") { S.preset = want; S.presetT = 1e9; }
  }
  const Lsvh = Math.round((S.phone ? L_PHONE : L_DESK) * (opts.pace ?? 1)), sP = S.seam / (Lsvh - 100);
  const STEPS = [1, 0.85, 0.7, 0.55];
  try { const v = localStorage.getItem("rupok.v2.q." + MODULE); if (v != null && +v >= 0 && +v < 4) S.step = +v; } catch {}
  // Board type turns soft below 1× (1.25× on phones): the governor sheds bloom and
  // particles before it goes under that floor.
  const dprNow = () => { const dev = devicePixelRatio || 1, floor = Math.min(dev, S.phone ? 1.25 : 1); return Math.max(floor, Math.min(dev, S.dprCap) * STEPS[S.step]); };

  // ------------------------------------------------------------- DOM ---
  const prevHeight = container.style.height;
  container.classList.add("rk-board");
  if (S.reduce) container.classList.add("rd");
  container.style.height = Lsvh + "svh";
  const styleEl = document.createElement("style");
  styleEl.textContent = CSS + ".rk-board .flat.cut{opacity:0!important;transition:opacity .1s linear}";
  container.appendChild(styleEl);
  const holder = document.createElement("div");
  holder.innerHTML = templateHTML(S.lang);
  const stageEl = holder.firstElementChild;
  container.appendChild(stageEl);
  const $ = (q) => stageEl.querySelector(q), $$ = (q) => [...stageEl.querySelectorAll(q)];
  const el = {
    gl: $(".gl"), flat: $(".flat"), tbar: $(".tbar"), pen: $(".pen"), sheen: $(".sheen"), layers: $(".layers2d"), lbox: $(".layers2d .box"), scrim: $(".scrim"),
    caps: $$(".cap"), menu: $(".aimenu"), menuSay: $(".aimenu .say2"), menuBtns: $$(".aimenu button"), tip: $(".tip"), tipB: $(".tip b"), tipT: $(".tip .tt"), vlab: $(".vlab"), rlab: $(".rlab"), pins: $(".pins"), leads: $(".leads"),
    chip: $(".chip-prompt"), c3dt: $(".c3dt"), lab3: $(".b-lab3"), try: $(".try"), tryOpen: $(".tryopen"), legend: $(".legend"), stop: $(".b-stop"), presetBtns: $$(".try [data-preset]"), say: $(".say"), sayIn: $(".say input"), reply: $(".reply"), lab: $(".b-lab"),
    paused: $(".paused"), styles: $(".styles"), styleBtns: $$(".styles [data-style]"), note: $(".styles .note"),
    sim: $(".sim"), r: $$(".sim output"), inU: $(".in-u"), inTh: $(".in-th"), stepName: $(".stepname"), hint: $(".sim .hint"), play: $(".play"), dbg: $(".dbg"),
  };
  if (S.debug) el.dbg.hidden = false;
  const capById = Object.fromEntries(el.caps.map((c) => [c.dataset.id, c]));
  const offs = [], timers = new Set(), blips = new Set();
  const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); offs.push(() => t.removeEventListener(ev, fn, o)); };
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (!S.dead) fn(); }, ms); timers.add(id); };
  const show = (node, yes) => { if (node._v !== yes) { node._v = yes; node.classList.toggle("hide", !yes); } };
  const setText = (node, s) => { if (node._t !== s) { node._t = s; node.textContent = s; } };
  const setHTML = (node, s) => { if (node._t !== s) { node._t = s; node.innerHTML = s; } };
  // The say field opens at a dragged box. .try is transformed (a containing
  // block), so while boxed the form lives in .ui, in stage coordinates.
  const sayParent = el.say.parentElement, sayHome = el.say.nextElementSibling, uiEl = $(".ui");
  function boxSay(x, y, w) {
    uiEl.appendChild(el.say); el.say.classList.add("boxed");
    Object.assign(el.say.style, { left: x + "px", top: y + "px", width: w + "px" });
  }
  function unboxSay() {
    if (!el.say.classList.contains("boxed")) return;
    el.say.classList.remove("boxed"); el.say.style.cssText = "";
    sayParent.insertBefore(el.say, sayHome);
  }

  // ---------------------------------------------------------- layout ---
  function measureStage() {
    S.W = Math.max(1, stageEl.clientWidth || innerWidth);
    S.H = Math.max(1, stageEl.clientHeight || innerHeight);
    S.dprCap = S.tier === "low" ? 1.25 : mq("(pointer: coarse)") ? 1.5 : 2;
    const portrait = S.H > S.W * 1.05, changed = portrait !== S.portrait || !S.lay;
    S.portrait = portrait;
    stageEl.classList.toggle("portrait", portrait);
    if (changed) S.lay = layoutFor(portrait);
    return changed;
  }
  function sizeCanvas(c, w, h) {
    const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
    if (c.width === W && c.height === H) return false;
    c.width = W; c.height = H;
    return true;
  }
  const pageCenter = (j, out) => { out.x = S.portrait ? 0 : j * 17.2; out.y = S.portrait ? -j * 17.2 : 0; return out; };
  function inkSize() {
    const [w, h] = S.tier === "high" ? [1600, 900] : S.tier === "mid" ? [1200, 675] : [800, 450];
    return S.portrait ? [h, w] : [w, h];
  }

  // ---------------------------------------------------------- drawings ---
  function rekey(j) {
    const pg = S.pages[j], d = pg.d;
    if (j === 0) pg.keys = [[0.08, 0], [0.205, d.tl.t]];
    else if (j === 1) { const m = d.m; pg.keys = [[0.44, 0], [0.488, m.c.t1], [0.5, m.c.t1 + 350], [0.553, m.ga1], [0.565, m.ga1], [0.57, m.ga1 + 400], [0.598, m.gha1]]; }
    else if (j === 2) { const m = d.m; pg.keys = [[0.76, 0], [0.808, m.g1], [0.82, m.g1 + 350], [0.84, m.v]]; }
    else pg.keys = [[0, 0]];
    pg.first = d.tl.items.find((it) => it.kind === "stroke")?.pts[0] ?? [S.lay.W / 2, S.lay.H / 2];
    if (j === 0) d.labelT0 = d.tl.items.find((it) => it.tag === "label")?.t0 ?? Infinity;
  }
  function buildAll() {
    S.pages[0].d = PRESETS[S.preset ?? "cell"](S.lang, S.portrait);
    S.pages[1].d = buildP2(S.lay, S.style, S.reduce);
    S.pages[2].d = buildP3(S.lay);
    S.pages[3].d = { kind: "blank", tl: new Timeline() };
    S.pages.forEach((pg, j) => { rekey(j); pg.ver++; });
    S.rewrite = null;
    simDerive();
  }
  function drawP1(ctx, t, now, pass) {
    if (S.undone) return;
    const d = S.pages[0].d;
    let hidden = S.hideLabels ? H_LABEL : H_NONE;
    if (S.mode2d && S.layersOn && d.kind === "cell") hidden = ALL_CELL_TAGS;
    if (S.mode2d && S.undo) { const u = clamp((now - S.undo) / 400); ctx.globalAlpha = 1 - u; ctx.translate(0, -10 * u); }
    renderTL(ctx, d.tl, t, S.pal, hidden, pass);
    ctx.globalAlpha = 1;
  }
  function rewriteTime(now) {
    const rw = S.rewrite, m = S.pages[1].d.m, e = now - rw.t0;
    return lerp(m.ga0, Math.min(S.pages[1].inkT, m.gha1), clamp((e - 300) / rw.dur));
  }
  function drawP2(ctx, t, now, pass) {
    const d = S.pages[1].d, m = d.m, conv = t >= m.c.t0;
    if (!S.rewrite) { renderTL(ctx, d.tl, t, S.pal, conv ? H_SCR : H_NONE, pass); return; }
    const rw = S.rewrite, e = now - rw.t0;
    renderTL(ctx, d.tl, t, S.pal, conv ? H_SCR_WORK : H_WORK, pass);
    if (pass === 2) return;
    if (e < 300) {
      const f = 1 - e / 300;
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const it of rw.old.tl.items) if (it.kind === "stroke" && it.tag === "work" && t >= it.t0) strokeRange(ctx, it, 0, Math.min(1, (t - it.t0) / (it.t1 - it.t0)) * f, S.pal[it.c] ?? it.c, it.w * (S.pal.kw ?? 1));
    } else renderTL(ctx, d.tl, rewriteTime(now), S.pal, P2_NONWORK, pass);
  }
  function simGraph() { return (S.sim.G ??= graphFrame(S.lay.graph, S.sim.u, S.sim.th)); }
  function drawP3(ctx, t, pass) {
    const d = S.pages[2].d, live = S.P >= 0.835;
    renderTL(ctx, d.tl, t, S.pal, live ? H_GRAPH : H_NONE, pass);
    if (pass === 1) return;
    if (live) {
      const G = simGraph(), s = S.sim, q = Math.abs(s.u - 19.6) < 0.01 && s.th === 90;
      drawAxes(ctx, G, S.pal, 1); drawCurve(ctx, G, S.pal, 1); drawMarks(ctx, G, S.pal, 1, q);
      if (s.step > 0) { graphPoint(G, Math.min(s.t, G.T), PT); dot(ctx, PT[0], PT[1], 8, S.pal.coral, S.pal.board); }
    }
    if (S.mode2d) { const e = stageE(S.P, S.reduce); if (e > 0) { ctx.globalAlpha = e; drawSim2D(ctx); ctx.globalAlpha = 1; } }
  }
  function strokeRange(ctx, it, fa, fb, color, w) {
    if (fb <= fa) return;
    const cum = it.cum, L = cum.at(-1), La = L * fa, Lb = L * fb, pts = it.pts;
    ctx.strokeStyle = color; ctx.lineWidth = w;
    ctx.beginPath();
    let started = false;
    for (let i = 1; i < pts.length; i++) {
      if (cum[i] < La) continue;
      const a = pts[i - 1], b = pts[i], seg0 = cum[i - 1], segL = cum[i] - seg0 || 1;
      if (!started) { const f = clamp((La - seg0) / segL); ctx.moveTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); started = true; }
      if (cum[i] >= Lb) { const f = clamp((Lb - seg0) / segL); ctx.lineTo(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); break; }
      ctx.lineTo(b[0], b[1]);
    }
    ctx.stroke();
  }
  function drawPage(ctx, j, t, now, pass) {
    if (j === 0) drawP1(ctx, t, now, pass); else if (j === 1) drawP2(ctx, t, now, pass); else if (j === 2) drawP3(ctx, t, pass);
  }
  function paintPage(tile, j, t, now) {
    const { ctx, canvas } = tile;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const pg = S.pages[j];
    if (!pg?.d) return;
    const kx = canvas.width / S.lay.W, ky = canvas.height / S.lay.H;
    // Pass 1, the hand: chalk strokes, then the tooth knocked out of them.
    ctx.setTransform(kx, 0, 0, ky, 0, 0); ctx.lineCap = "round"; ctx.lineJoin = "round";
    drawPage(ctx, j, t, now, 1);
    if (S.pal.dark) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = tile.tooth ??= ctx.createPattern(chalkTooth(), "repeat");
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "source-over";
    }
    // Pass 2, type: set crisp, no tooth (Bangla hairlines and conjuncts intact).
    ctx.setTransform(kx, 0, 0, ky, 0, 0); ctx.lineCap = "round"; ctx.lineJoin = "round";
    drawPage(ctx, j, t, now, 2);
    ctx.globalAlpha = 1;
  }
  /** Fresh magic-pen ink, drawn into a small additive layer so it blooms,
   * then dries by age (alpha falls over 650 ms after the stroke ends). */
  function paintWet(tile, j, t, active) {
    const g = tile.wctx, cw = tile.wet.width, ch = tile.wet.height, pg = S.pages[j];
    if (!active || !pg?.d || (j === 1 && S.rewrite) || (j === 0 && (S.undone || S.undo))) {
      if (tile.wetOn) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cw, ch); tile.wtex.needsUpdate = true; tile.wetOn = false; }
      return;
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cw, ch);
    g.setTransform(cw / S.lay.W, 0, 0, ch / S.lay.H, 0, 0);
    g.lineCap = "round"; g.lineJoin = "round";
    let any = false;
    const dark = S.pal.dark, hideLab = j === 0 && S.hideLabels, scr = j === 1 && t >= pg.d.m.s1;
    for (const it of pg.d.tl.items) {
      if (it.kind !== "stroke" || t < it.t0 || t > it.t1 + 650) continue;
      if ((hideLab && it.tag === "label") || (scr && it.tag === "scrawl")) continue;
      const d = it.t1 - it.t0 || 1;
      g.globalAlpha = clamp(1 - (t - it.t1) / 650);
      strokeRange(g, it, clamp((t - 400 - it.t0) / d), clamp((t - it.t0) / d), dark ? S.pal[it.c] ?? it.c : "#ffffff", it.w * (dark ? 1.1 : 0.7));
      any = true;
    }
    g.globalAlpha = 1;
    tile.wtex.needsUpdate = true; tile.wetOn = any;
  }

  // ---------------------------------------------------------- tiles ---
  function makeTile() {
    const [cw, ch] = inkSize(), canvas = document.createElement("canvas");
    canvas.width = cw; canvas.height = ch;
    // CPU-backed: the texture upload then always reads a finished picture.
    const tile = { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true }), page: -99, ver: -1, inkT: -1, theme: "", tooth: null, wetOn: false };
    if (!S.mode2d && G3.scene) {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.anisotropy = 4;
      const wet = document.createElement("canvas");
      wet.width = S.portrait ? 360 : 640; wet.height = S.portrait ? 640 : 360;
      const wtex = new THREE.CanvasTexture(wet);
      wtex.colorSpace = THREE.SRGBColorSpace; wtex.generateMipmaps = false; wtex.minFilter = THREE.LinearFilter;
      const dark = S.theme === "dark";
      // A grazing 12° key alone leaves chalk mid-grey, so the ink also carries
      // its own colour as an emissive floor; the bump relief rides on top.
      const inkMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: dark ? INK_GLOW.dark : INK_GLOW.light, transparent: true, depthWrite: false, roughness: dark ? 0.92 : 0.5, metalness: 0 });
      const wetMat = new THREE.MeshBasicMaterial({ map: wtex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, color: new THREE.Color().setScalar(dark ? 1.5 : 0.3) });
      const group = new THREE.Group(), slab = new THREE.Mesh(G3.slabGeo, dark ? G3.matDark : G3.matLight);
      const ink = new THREE.Mesh(G3.inkGeo, inkMat), wetM = new THREE.Mesh(G3.inkGeo, wetMat);
      slab.position.z = 0; ink.position.z = 0.072; ink.renderOrder = 1; wetM.position.z = 0.076; wetM.renderOrder = 2;
      group.add(slab, ink, wetM);
      G3.scene.add(group);
      Object.assign(tile, { tex, wet, wctx: wet.getContext("2d", { willReadFrequently: true }), wtex, inkMat, wetMat, group, slab, ink, wetM });
    }
    return tile;
  }
  function disposeTiles() {
    for (const t of S.tiles) {
      if (t.group) { G3.scene.remove(t.group); t.tex.dispose(); t.wtex.dispose(); t.inkMat.dispose(); t.wetMat.dispose(); }
      t.canvas.width = t.canvas.height = 1;
    }
    S.tiles = [];
  }
  function syncTiles(c) {
    const base = Math.round(c);
    for (let j = base - 1; j <= base + 1; j++) {
      const t = S.tiles[((j % 3) + 3) % 3];
      if (t && t.page !== j) {
        t.page = j; t.ver = -1;
        if (t.group) { pageCenter(j, PC); t.group.position.set(PC.x, PC.y, 0); t.group.visible = true; }
      }
    }
  }
  const tileFor = (j) => S.tiles[((j % 3) + 3) % 3];
  function redrawTile(tile, now, curPage) {
    const j = tile.page, pg = S.pages[j], ver = pg ? pg.ver : -2, t = pg ? pg.inkT : 0;
    const live = (j === 1 && !!S.rewrite) || (j === 2 && S.P >= 0.835 && S.sim.anim) || (j === 0 && !!S.undo && S.mode2d);
    if (tile.ver === ver && tile.inkT === t && tile.theme === S.theme && !live) {
      // Fresh ink dries in wall-clock time, even when the pen has stopped.
      if (tile.wetOn && tile.group && now - tile.inkAt > 650) { paintWet(tile, j, t, false); return true; }
      return false;
    }
    if (tile.inkT !== t) tile.inkAt = now;
    tile.ver = ver; tile.inkT = t; tile.theme = S.theme;
    paintPage(tile, j, t, now);
    if (tile.tex) { tile.tex.needsUpdate = true; paintWet(tile, j, t, j === curPage && !S.paused && !S.reduce); }
    return true;
  }

  // ----------------------------------------------------------- WebGL ---
  const G3 = {};
  async function initGL() {
    const r = (G3.renderer = new THREE.WebGLRenderer({ canvas: el.gl, antialias: false, alpha: false, stencil: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true }));
    const gl = r.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|software|basic render/i.test(name)) throw new Error("software renderer: " + name);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = S.theme === "light" ? 2 ** 0.35 : 1;
    r.info.autoReset = false;
    r.setPixelRatio(dprNow());
    r.setSize(S.W, S.H, false);
    on(el.gl, "webglcontextlost", (e) => { e.preventDefault(); toMode2D(); });
    const scene = (G3.scene = new THREE.Scene()), fog = S.theme === "dark" ? 0x0e1012 : 0xeef0ec;
    scene.background = new THREE.Color(fog);
    scene.fog = new THREE.FogExp2(fog, 0.006);
    const pmrem = new THREE.PMREMGenerator(r), room = new RoomEnvironment();
    G3.envRT = pmrem.fromScene(room, 0.04);
    room.dispose(); pmrem.dispose();
    scene.environment = G3.envRT.texture;
    scene.environmentIntensity = 0.25;
    G3.camera = new THREE.PerspectiveCamera(40, S.W / S.H, 0.1, 400);
    // Grazing morning key from the left, 12° above the board; cool fill; the pen-tip light.
    G3.key = new THREE.DirectionalLight(0xffdcbf, 2.6);
    G3.keyDir = new THREE.Vector3(-Math.cos(12 * DEG), 0.12, Math.sin(12 * DEG)).normalize();
    scene.add(G3.key, G3.key.target);
    scene.add(new THREE.HemisphereLight(0xd2dfff, 0x1a1c20, 0.35));
    G3.tipLight = new THREE.PointLight(0x3ee6b0, 0, 0.8, 2);
    scene.add(G3.tipLight);
    // The cell's product lights (only while the Smart Object stands).
    G3.objKey = new THREE.DirectionalLight(0xffdcbf, 0); G3.objRim = new THREE.DirectionalLight(0xd2dfff, 0);
    scene.add(G3.objKey, G3.objKey.target, G3.objRim, G3.objRim.target);
    // Board surfaces: slate (dark) and enamel (light), one continuous mural.
    const rough = slateRough();
    G3.matDark = new THREE.MeshPhysicalMaterial({ color: BOARD_ALBEDO.dark, emissive: 0xffffff, roughness: 0.9, metalness: 0, roughnessMap: rough, normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 0.5, specularIntensity: 0.35 });
    G3.matLight = new THREE.MeshPhysicalMaterial({ color: BOARD_ALBEDO.light, emissive: 0xffffff, roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, normalScale: new THREE.Vector2(0.06, 0.06) });
    G3.cancelNormal = slateNormal((t) => {
      if (S.dead || !G3.matDark) return;
      setRepeat();
      G3.matDark.normalMap = t; G3.matLight.normalMap = t;
      G3.matDark.needsUpdate = G3.matLight.needsUpdate = true; S.dirty = true;
    });
    G3.pen = buildPen3D();
    scene.add(G3.pen.group, G3.pen.shadow);
    buildTileGeo();
    S.tiles = [0, 1, 2].map(makeTile);
    if (S.tier !== "low") {
      const size = r.getDrawingBufferSize(new THREE.Vector2());
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: S.tier === "high" ? 4 : 0 });
      const comp = (G3.composer = new EffectComposer(r, rt));
      comp.setPixelRatio(r.getPixelRatio()); comp.setSize(S.W, S.H);
      G3.passes = [new RenderPass(scene, G3.camera), (G3.bloom = new UnrealBloomPass(new THREE.Vector2(S.W / 2, S.H / 2), S.tier === "high" ? 0.7 : 0.85, 0.35, 1.0)), new OutputPass(), (G3.final = new ShaderPass(FINAL_SHADER))];
      G3.passes.forEach((p) => comp.addPass(p));
      G3.bbCanvas = document.createElement("canvas");
      G3.bbTex = new THREE.CanvasTexture(G3.bbCanvas);
      G3.bbTex.generateMipmaps = false; G3.bbTex.minFilter = THREE.LinearFilter;
      G3.final.uniforms.tBB.value = G3.bbTex;
      setBase(S.theme);
      G3.bloom.enabled = !S.gov.bloomOff;
      // The enamel's clearcoat mirrors the room's light panels; a slightly
      // higher threshold on the white board keeps that from blooming as glare
      // while the LED, trail and pen tip (all well above it) still glow.
      G3.bloom.threshold = S.theme === "dark" ? 1.0 : 1.25;
    }
    resizeGL();
    if (G3.composer) r.setRenderTarget(G3.composer.readBuffer); // three picks the shader variant from the target
    const compiling = r.compileAsync(scene, G3.camera);
    r.setRenderTarget(null);
    await compiling;
    for (const t of S.tiles) { r.initTexture(t.tex); r.initTexture(t.wtex); }
  }
  function setBase(th) {
    if (!G3.final) return;
    const b = th === "dark" ? [23, 25, 28] : [246, 247, 245];
    G3.final.uniforms.uBase.value.set(b[0] / 255, b[1] / 255, b[2] / 255);
  }
  function buildTileGeo() {
    const pw = S.portrait ? 9 : 16, ph = S.portrait ? 16 : 9;
    G3.slabGeo?.dispose(); G3.inkGeo?.dispose();
    // Slabs meet edge to edge (one endless board); each spans its page plus
    // half of each gutter, and reaches far above and below the frame.
    G3.slabGeo = new THREE.BoxGeometry(S.portrait ? SLAB_H : SLAB_W, S.portrait ? SLAB_W : SLAB_H, 0.12);
    G3.inkGeo = new THREE.PlaneGeometry(pw, ph);
    for (const [m, th] of [[G3.matDark, "dark"], [G3.matLight, "light"]]) { const em = boardEmissive(th, S.portrait); m.emissiveMap = em.tex; m.emissiveIntensity = S.emi0 ? 0 : em.k; m.needsUpdate = true; }
    setRepeat();
  }
  function setRepeat() {
    // Whole repeats along the mural, so the slate grain runs on across gutters.
    const rx = S.portrait ? 2.5 : 4, ry = S.portrait ? 4 : 5;
    TEX.rough?.repeat.set(S.portrait ? 1.25 : 2, S.portrait ? 2 : 2.5);
    TEX.normal?.repeat.set(rx, ry);
  }
  function resizeGL() {
    const r = G3.renderer;
    if (!r) return;
    r.setPixelRatio(dprNow());
    r.setSize(S.W, S.H, false);
    if (G3.composer) {
      G3.composer.setPixelRatio(r.getPixelRatio()); G3.composer.setSize(S.W, S.H);
      const b = r.getDrawingBufferSize(DB);
      G3.final.uniforms.uRes.value.set(b.x, b.y);
      sizeCanvas(G3.bbCanvas, b.x, b.y); paintBoard(G3.bbCanvas.getContext("2d"), G3.bbCanvas.width, G3.bbCanvas.height, S.theme); G3.bbTex.needsUpdate = true;
    }
    const hf = 38 * DEG, aspect = S.W / S.H, vf = 2 * Math.atan(Math.tan(hf / 2) / aspect), th = Math.tan(hf / 2), tv = Math.tan(vf / 2);
    G3.camera.fov = vf / DEG; G3.camera.aspect = aspect; G3.camera.updateProjectionMatrix();
    const pw = S.portrait ? 9 : 16, ph = S.portrait ? 16 : 9;
    S.dCover = Math.min(pw / (2 * th), ph / (2 * tv)) * 0.985;
    S.tv = tv;
    S.dirty = true;
  }
  // ------------------------------------------------------ framing ---
  // Each beat fits an ink rectangle of its page into the part of the viewport
  // the copy leaves free (a band along the bottom): copy and art never share
  // pixels, on a laptop or a phone.
  const FR = { a: {}, b: {}, c: {} };
  // Panel sizes the framing needs, kept current by a ResizeObserver: the frame
  // loop writes styles, so reading offsetHeight there would force a layout.
  const UIS = { tryH: 0, simH: 0, menuW: 0, menuH: 0 };
  function measureUI() {
    UIS.tryH = el.try.offsetHeight; UIS.simH = el.sim.offsetHeight; UIS.menuW = el.menu.offsetWidth; UIS.menuH = el.menu.offsetHeight;
    S.dirty = true;
  }
  const roUI = new ResizeObserver(measureUI);
  for (const n of [el.try, el.sim, el.menu]) roUI.observe(n);
  function bandMin(kind) {
    const H = S.H;
    if (S.portrait) return kind === "try" ? Math.max(200, (UIS.tryH || 150) + 24) : kind === "sim" ? Math.max(200, (UIS.simH || 170) + 20) : 190;
    const cap = clamp(H * 0.175, 108, 176);
    if (kind === "try") return Math.max(cap, (UIS.tryH || 104) + 44);
    if (kind === "sim") return Math.max(cap, (UIS.simH || 120) + 22);
    if (kind === "styles") return cap + 12;
    return cap;
  }
  function fitRect(j, r, kind, out) {
    const W = S.W, H = S.H, top = S.portrait ? 54 : Math.max(18, H * 0.04), side = S.portrait ? 12 : W * 0.03, bm = kind === "cell3d" ? (S.portrait ? 250 : bandMin("cap")) : bandMin(kind);
    const lw = S.lay.W, lh = S.lay.H, rw = (r[2] - r[0]) / 100, rh = (r[3] - r[1]) / 100;
    const tb = S.portrait ? 0 : W * TOOLBAR_ASPECT; // the Classic toolbar sits on top of the band
    const s = Math.min((W - 2 * side) / rw, (H - top - bm - tb) / rh);
    const fill = S.portrait && kind !== "cell3d", band = fill ? Math.max(bm, H - top - rh * s - 6) : bm;
    const sy = fill ? top + (rh * s) / 2 : top + (H - top - band - tb) / 2;
    pageCenter(j, PC);
    out.x = PC.x + ((r[0] + r[2]) / 2 - lw / 2) / 100;
    out.y = PC.y + (lh / 2 - (r[1] + r[3]) / 2) / 100 + (sy - H / 2) / s;
    out.d = H / (2 * S.tv * s); out.band = band;
    return out;
  }
  function coverPose(j, out) { pageCenter(j, PC); out.x = PC.x; out.y = PC.y; out.d = S.dCover; out.band = bandMin("cap"); return out; }
  const mixF = (a, b, f, out) => { out.x = lerp(a.x, b.x, f); out.y = lerp(a.y, b.y, f); out.d = lerp(a.d, b.d, f); out.band = lerp(a.band, b.band, f); return out; };
  // Ink rectangles each beat frames (fixed ones shared, dynamic ones filled in
  // place: the framing runs every frame and allocates nothing).
  const RP = { p1: [[40, 36, 1560, 802], [30, 56, 870, 880]], cell: [[140, 120, 1460, 790], [30, 260, 870, 860]], p3: [[20, 40, 960, 806], [30, 50, 870, 640]], p3v: [[110, 52, 1610, 800], [30, 150, 870, 1280]] };
  const RP2 = [0, 0, 0, 0], RP2T = [0, 0, 0, 0];
  const r4 = (o, a, b, c, d) => { o[0] = a; o[1] = b; o[2] = c; o[3] = d; return o; };
  function rectP1() { return RP.p1[S.portrait ? 1 : 0]; }
  function rectCell() { return RP.cell[S.portrait ? 1 : 0]; }
  // Phone: while part গ is written, frame only down to it (ঘ comes later, below).
  function rectP2() { const m = S.pages[1].d?.m; return S.portrait ? r4(RP2, 30, 70, 870, Math.min(1580, ((!S.reduce && S.P < 0.565 ? m?.gaBottom : m?.bottom) ?? 1300) + 30)) : r4(RP2, 70, 72, 1580, Math.max(800, Math.min(900, (m?.bottom ?? 760) + 10))); }
  // Convert to maths: the question and the scrawl a little larger, with room
  // under the lasso for the AI ▾ card.
  function rectP2Top() { const m = S.pages[1].d?.m; return S.portrait ? r4(RP2T, 30, 70, 870, Math.min(1500, (m?.formula?.y ?? 500) + 420)) : r4(RP2T, 70, 60, 1580, 600); }
  function rectP3(vis) { return (vis ? RP.p3v : RP.p3)[S.portrait ? 1 : 0]; }
  function frameAt(P, out) {
    const { a, b, c } = FR;
    if (P < 0.08) { const f = S.reduce ? (P < 0.04 ? 0 : 1) : inOut2(clamp((P - 0.04) / 0.04)); return mixF(coverPose(0, a), fitRect(0, rectP1(), "cap", b), f, out); }
    if (P < 0.4) {
      fitRect(0, rectP1(), "cap", a);
      const ft = sstep(0.214, 0.226, P) * (1 - sstep(0.296, 0.304, P));
      if (ft > 0) mixF(a, fitRect(0, rectP1(), "try", b), ft, a);
      const ce = cellE(P, S.reduce);
      if (ce > 0) mixF(a, fitRect(0, rectCell(), "cell3d", c), ce, a);
      return Object.assign(out, a);
    }
    if (P < 0.44) { const f = S.reduce ? (P < 0.42 ? 0 : 1) : inOut2((P - 0.4) / 0.04); return mixF(fitRect(0, rectP1(), "cap", a), fitRect(1, rectP2Top(), "cap", b), f, out); }
    if (P < 0.52) { const f = S.reduce ? 1 : sstep(0.498, 0.516, P); return mixF(fitRect(1, rectP2Top(), "cap", a), fitRect(1, rectP2(), "cap", b), f, out); }
    if (P < 0.72) { const f = sstep(0.595, 0.605, P); return f > 0 ? mixF(fitRect(1, rectP2(), "cap", a), fitRect(1, rectP2(), "styles", b), f, out) : fitRect(1, rectP2(), "cap", out); }
    if (P < 0.76) { const f = S.reduce ? (P < 0.74 ? 0 : 1) : inOut2((P - 0.72) / 0.04); return mixF(fitRect(1, rectP2(), "styles", a), fitRect(2, rectP3(false), "cap", b), f, out); }
    if (P < 0.94) { const se = stageE(P, S.reduce); fitRect(2, rectP3(false), "cap", a); return se > 0 ? mixF(a, fitRect(2, rectP3(true), "sim", b), se, out) : Object.assign(out, a); }
    const f = S.reduce ? (P >= 0.95 ? 1 : 0) : inOut2(clamp((P - 0.94) / 0.02));
    return mixF(fitRect(2, rectP3(true), "sim", a), coverPose(3, b), f, out);
  }
  const FRM = {};
  function camTarget(P, out) {
    frameAt(P, FRM);
    // Rest poses are square to the board (maths must not lean); tilt only in motion.
    let yaw = 0, pitch = 0;
    if (P < 0.22 && !S.reduce) { const k = sstep(0.04, 0.09, P) * (1 - sstep(0.15, 0.21, P)); yaw = 3 * k; pitch = 2 * k; }
    const c = pageC(P), frac = c - Math.floor(c);
    if (!S.reduce && frac > 0.001 && frac < 0.999) { const b = 2 * Math.sin(Math.PI * frac); if (S.portrait) pitch += b; else yaw += b; }
    out.x = FRM.x; out.y = FRM.y; out.z = 0.072; out.d = FRM.d; out.yaw = yaw; out.pitch = pitch;
    S.band = FRM.band;
  }
  const lastCam = new Float64Array(6).fill(NaN);
  function applyCamera(dt) {
    const c = S.cam, t = S.camT;
    if (S.reduce) Object.assign(c, t);
    else {
      // A long jump (a fast scroll across pages) closes most of the gap at once.
      if (Math.hypot(t.x - c.x, t.y - c.y) > 3) { c.x += (t.x - c.x) * 0.7; c.y += (t.y - c.y) * 0.7; c.d += (t.d - c.d) * 0.7; }
      c.x = damp(c.x, t.x, 0.16, dt); c.y = damp(c.y, t.y, 0.16, dt); c.z = damp(c.z, t.z, 0.16, dt); c.d = damp(c.d, t.d, 0.16, dt);
      c.yaw += clamp(damp(c.yaw, t.yaw, 0.16, dt) - c.yaw, -25 * dt, 25 * dt);
      c.pitch += clamp(damp(c.pitch, t.pitch, 0.16, dt) - c.pitch, -25 * dt, 25 * dt);
    }
    const coverish = 1 - sstep(0.04, 0.08, S.P) + sstep(0.94, 0.96, S.P);
    S.par.x = damp(S.par.x, S.par.tx * (1 - clamp(coverish)), 0.3, dt); S.par.y = damp(S.par.y, S.par.ty * (1 - clamp(coverish)), 0.3, dt);
    const yaw = (c.yaw + S.par.x) * DEG, pitch = (c.pitch + S.par.y) * DEG, cam = G3.camera;
    cam.position.set(c.x + c.d * Math.sin(yaw) * Math.cos(pitch), c.y - c.d * Math.sin(pitch), c.z + c.d * Math.cos(yaw) * Math.cos(pitch));
    cam.lookAt(c.x, c.y, c.z);
    cam.updateMatrixWorld();
    let moved = false;
    for (let i = 0; i < 6; i++) {
      const v = i === 0 ? cam.position.x : i === 1 ? cam.position.y : i === 2 ? cam.position.z : i === 3 ? c.x : i === 4 ? c.y : c.z;
      if (!(Math.abs(v - lastCam[i]) < 1e-5)) { moved = true; lastCam[i] = v; }
    }
    G3.key.target.position.set(c.x, c.y, 0);
    G3.key.position.copy(G3.keyDir).multiplyScalar(30).add(G3.key.target.position);
    return moved;
  }
  function renderGL(now) {
    const r = G3.renderer;
    S.rendered = true;
    r.info.reset();
    if (G3.composer) {
      G3.final.uniforms.uTime.value = (now * 0.001) % 1000;
      G3.final.uniforms.uCover.value = S.cover;
      // At the cover pose the slab already carries the Blank Board's own vignette.
      G3.final.uniforms.uVig.value = 0;
      G3.composer.render();
    } else r.render(G3.scene, G3.camera);
  }
  function projectWorld(v, out) {
    V2.copy(v).project(G3.camera);
    out[0] = ((V2.x + 1) / 2) * S.W; out[1] = ((1 - V2.y) / 2) * S.H;
    return V2.z < 1;
  }
  function inkToScreen(j, x, y, out) {
    if (S.mode2d) {
      if (!S.fit) fit2d();
      const f = S.fit, c = S.lastC < 0 ? 0 : S.lastC, off = (j - c) * (S.portrait ? f.h : f.w);
      out[0] = f.left + f.ox + (S.portrait ? 0 : off) + x * f.s; out[1] = f.top + f.oy + (S.portrait ? off : 0) + y * f.s;
      return true;
    }
    pageCenter(j, PC);
    V1.set(PC.x + (x - S.lay.W / 2) / 100, PC.y + (S.lay.H / 2 - y) / 100, 0.072);
    return projectWorld(V1, out);
  }
  const RC = new THREE.Raycaster(), PL = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.072), NDC = new THREE.Vector2(), HIT = new THREE.Vector3();
  function screenToInk(j, sx, sy, out) {
    if (S.mode2d) {
      if (!S.fit) fit2d();
      const f = S.fit, c = S.lastC < 0 ? 0 : S.lastC, off = (j - c) * (S.portrait ? f.h : f.w);
      out[0] = (sx - f.left - f.ox - (S.portrait ? 0 : off)) / f.s; out[1] = (sy - f.top - f.oy - (S.portrait ? off : 0)) / f.s;
      return out;
    }
    NDC.set((sx / S.W) * 2 - 1, -(sy / S.H) * 2 + 1);
    RC.setFromCamera(NDC, G3.camera);
    if (!RC.ray.intersectPlane(PL, HIT)) return null;
    pageCenter(j, PC);
    out[0] = (HIT.x - PC.x) * 100 + S.lay.W / 2; out[1] = S.lay.H / 2 - (HIT.y - PC.y) * 100;
    return out;
  }

  // --------------------------------------------------- the 3D cell ---
  const labEls = [];
  function ensureCell(P) {
    const want = P > 0.24 && P < 0.44 && !G3.stage && !S.mode2d;
    if (want && !G3.cell && !G3.cellJob) {
      const job = (G3.cellJob = { id: 0 });
      job.id = idle(async () => {
        if (S.dead || !G3.renderer || G3.cellJob !== job) return;
        const c = buildCellModel(S.tier, S.theme === "dark");
        c.pivot = new THREE.Group(); c.pivot.add(c.group); c.pivot.visible = false; c.shadow.visible = false;
        for (const p of c.parts) { p.pz = p.mesh.position.z; p.sz = p.mesh.scale.z; }
        G3.scene.add(c.pivot, c.shadow);
        try { await G3.renderer.compileAsync(c.pivot, G3.camera, G3.scene); } catch {}
        // Superseded (scrolled away, rebuilt or destroyed) while compiling.
        if (S.dead || !G3.scene || G3.cellJob !== job) { G3.scene?.remove(c.pivot, c.shadow); c.dispose(); return; }
        G3.cellJob = 0;
        G3.cell = c; makeCellLabels(c); S.dirty = true;
      });
    }
    if (!want && (G3.cell || G3.cellJob)) disposeCell();
  }
  function disposeCell() {
    if (G3.cellJob) { cancelIdle(G3.cellJob.id); G3.cellJob = 0; }
    const c = G3.cell;
    if (!c) return;
    G3.scene?.remove(c.pivot, c.shadow);
    c.dispose();
    G3.cell = null;
    labEls.forEach((n) => n.remove()); labEls.length = 0;
    el.leads.replaceChildren(); show(el.leads, false);
    if (G3.objKey) { G3.objKey.intensity = 0; G3.objRim.intensity = 0; }
  }
  // Desktop: two label columns with leaders, like the drawing. Phone: numbered
  // discs on the parts and the legend under the model (crisp, never on the cell).
  function makeCellLabels(c) {
    const ns = "http://www.w3.org/2000/svg";
    c.legend = []; c.recs = [];
    c.anchors.forEach(([id, at], i) => {
      const n = document.createElement("div"), [en, bn] = CELL_INFO[id];
      const q = { n, id, at, x: 0, y: 0, w: 130, h: 40, sy: 0, route: false, lx: 0, ex: 0, side: 1, right: null, pl: null, ci: null, last: new Float64Array(4).fill(NaN) };
      if (S.portrait) {
        n.className = "num3d hide fade"; n.textContent = S.lang === "bn" ? bnNum(i + 1) : String(i + 1);
        c.legend.push({ n: i + 1, en, bn });
      } else {
        n.className = "lab3d hide fade";
        n.innerHTML = S.lang === "bn" ? `<span lang="bn">${esc(bn)}</span><small lang="en" style="font-family:var(--font-body)">${esc(en)}</small>` : `${esc(en)}<small lang="bn">${esc(bn)}</small>`;
        q.pl = document.createElementNS(ns, "polyline"); q.ci = document.createElementNS(ns, "circle");
        q.ci.setAttribute("r", "3.8");
        el.leads.append(q.pl, q.ci);
      }
      el.pins.appendChild(n); labEls.push(n); c.recs.push(q);
    });
    measureLabs(c);
  }
  /** Label boxes, read once here (an idle callback), never in the frame loop. */
  function measureLabs(c) {
    for (const q of c.recs) { q.w = q.n.offsetWidth || 130; q.h = q.n.offsetHeight || 40; q.last[0] = NaN; }
  }
  /** The standing cell's screen box (its wall's 8 corners). */
  const CB = { x0: 0, x1: 0, y0: 0, y1: 0 };
  function cellBox(c) {
    CB.x0 = CB.y0 = Infinity; CB.x1 = CB.y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      V1.set((i & 4 ? 1 : -1) * 3.8, (i & 2 ? 1 : -1) * 2.8, i & 1 ? 0.14 : -CELL_D).applyMatrix4(c.group.matrixWorld); projectWorld(V1, PT);
      CB.x0 = Math.min(CB.x0, PT[0]); CB.x1 = Math.max(CB.x1, PT[0]); CB.y0 = Math.min(CB.y0, PT[1]); CB.y1 = Math.max(CB.y1, PT[1]);
    }
    return CB;
  }
  // Runs every frame while the cell stands: no arrays, closures or layout reads.
  const SIDE_L = new Array(16).fill(null), SIDE_R = new Array(16).fill(null), NUCB = { x0: 0, x1: 0, y0: 0, y1: 0 };
  function placeCellLabels(c) {
    const recs = c.recs, n = recs.length;
    for (let i = 0; i < n; i++) { const q = recs[i]; V1.copy(q.at).applyMatrix4(c.group.matrixWorld); projectWorld(V1, PT); q.x = PT[0]; q.y = PT[1]; }
    if (S.portrait) {
      for (let i = 0; i < n; i++) {
        const q = recs[i], tx = Math.round(q.x * 10) / 10, ty = Math.round(q.y * 10) / 10;
        if (tx !== q.last[0] || ty !== q.last[1]) { q.last[0] = tx; q.last[1] = ty; q.n.style.transform = `translate(${tx}px,${ty}px) translate(-50%,-50%)`; }
      }
      return;
    }
    // Screen box of the model (its wall), and of the nucleus (leaders route over it).
    cellBox(c);
    const x0 = CB.x0, x1 = CB.x1, y0 = CB.y0, y1 = CB.y1;
    NUCB.x0 = NUCB.y0 = Infinity; NUCB.x1 = NUCB.y1 = -Infinity;
    for (let i = 0; i < NUC_RIM.length; i++) {
      const r = NUC_RIM[i];
      V1.set(r[0], r[1], r[2]).applyMatrix4(c.group.matrixWorld); projectWorld(V1, PT);
      NUCB.x0 = Math.min(NUCB.x0, PT[0]); NUCB.x1 = Math.max(NUCB.x1, PT[0]); NUCB.y0 = Math.min(NUCB.y0, PT[1]); NUCB.y1 = Math.max(NUCB.y1, PT[1]);
    }
    const ncx = (NUCB.x0 + NUCB.x1) / 2, ncy = (NUCB.y0 + NUCB.y1) / 2, nrx = (NUCB.x1 - NUCB.x0) / 2 + 6, nry = (NUCB.y1 - NUCB.y0) / 2 + 6, ny0 = NUCB.y0;
    const cx = (x0 + x1) / 2;
    for (let s = 0; s < 2; s++) {
      const side = s ? 1 : -1, list = s ? SIDE_R : SIDE_L;
      let m = 0;
      for (let i = 0; i < n; i++) if ((recs[i].x < cx) === (side < 0)) list[m++] = recs[i];
      const ex = side < 0 ? x0 - 18 : x1 + 18, lx = side < 0 ? x0 - 30 : x1 + 30;
      // Leaders that would cross the nucleus run above it instead; they take
      // the top slots (the farthest anchor highest, so the runs nest).
      for (let i = 0; i < m; i++) { const q = list[i]; q.route = q.id !== "nucleus" && q.x * -side > ncx * -side && throughNuc(ex, Math.min(q.y, ny0 + 4), q.x, q.y, ncx, ncy, nrx, nry); }
      for (let a = 1; a < m; a++) {
        const v = list[a];
        let b = a - 1;
        while (b >= 0 && labOrder(v, list[b], side) < 0) { list[b + 1] = list[b]; b--; }
        list[b + 1] = v;
      }
      const gap = 52, lo = y0 + 6, hi = y1 - 6;
      let nr = 0;
      for (let i = 0; i < m; i++) { list[i].sy = list[i].y; if (list[i].route) nr++; }
      // Routed leaders stack upward from just above the nucleus.
      for (let i = 0, ri = 0; i < m; i++) if (list[i].route) { list[i].sy = ny0 - 16 - (nr - 1 - ri) * gap; ri++; }
      // Relax the rest downward, then pull everything inside the model's box.
      for (let it = 0; it < 6; it++) {
        for (let i = 1; i < m; i++) if (list[i].sy - list[i - 1].sy < gap) list[i].sy = list[i - 1].sy + gap;
        const over = m ? list[m - 1].sy - hi : 0;
        if (over > 0) for (let i = 0; i < m; i++) list[i].sy -= over;
        if (m && list[0].sy < lo) { const d = lo - list[0].sy; for (let i = 0; i < m; i++) list[i].sy += d; }
      }
      // Any two plain leaders that still cross trade slots.
      for (let pass = 0; pass < 20; pass++) {
        let sw = false;
        for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
          const A = list[i], B = list[j];
          if (A.route || B.route) continue;
          if (segX4(ex, A.sy, A.x, A.y, ex, B.sy, B.x, B.y)) { const t = A.sy; A.sy = B.sy; B.sy = t; sw = true; }
        }
        if (!sw) break;
      }
      for (let i = 0; i < m; i++) { const q = list[i]; q.lx = lx; q.ex = ex; q.side = side; list[i] = null; }
    }
    // DOM writes only for labels that moved (strings are built only then).
    for (let i = 0; i < n; i++) {
      const q = recs[i], right = q.side > 0, L = q.last;
      const tx = Math.round((right ? q.lx : q.lx - q.w) * 10) / 10, ty = Math.round((q.sy - 12) * 10) / 10;
      const ax = Math.round(q.x * 10) / 10, ay = Math.round(q.y * 10) / 10;
      if (tx === L[0] && ty === L[1] && ax === L[2] && ay === L[3] && q.right === right) continue;
      L[0] = tx; L[1] = ty; L[2] = ax; L[3] = ay;
      if (q.right !== right) { q.right = right; q.n.classList.toggle("r", !right); }
      q.n.style.transform = `translate(${tx}px,${ty}px)`;
      const sy = q.sy.toFixed(1), bx = (q.lx + (right ? -6 : 6)).toFixed(1);
      const mid = q.route ? ` ${(q.x + q.side * 22).toFixed(1)},${sy}` : "";
      q.pl.setAttribute("points", `${bx},${sy} ${q.ex.toFixed(1)},${sy}${mid} ${ax},${ay}`);
      q.ci.setAttribute("cx", String(ax)); q.ci.setAttribute("cy", String(ay));
    }
  }
  const NUC_RIM = Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * TAU; return [[(585 + 82 * Math.cos(a) - 800) / 100, (450 - 340 - 72 * Math.sin(a)) / 100, 0], [(585 + 66 * Math.cos(a) - 800) / 100, (450 - 340 - 58 * Math.sin(a)) / 100, 0.4]]; }).flat();
  function updateCell(P, dt, now) {
    ensureCell(P);
    const c = G3.cell;
    if (!c) return false;
    const e = cellE(P, S.reduce), vis = e > 0.001;
    const was = c.pivot.visible;
    c.pivot.visible = vis; c.shadow.visible = vis;
    G3.objKey.intensity = 2.4 * e; G3.objRim.intensity = 1.6 * e;
    show(el.c3dt, e > 0.9);
    if (!vis) { if (was) { labEls.forEach((n) => show(n, false)); show(el.leads, false); } return was; }
    const r = S.rot;
    if (!r.drag) {
      r.yaw += r.vy * dt; r.pitch += r.vp * dt;
      const f = Math.exp(-dt * 3.5); r.vy *= f; r.vp *= f;
      if (!S.reduce && now - r.last > 4000) { r.yaw = damp(r.yaw, 0.16 * Math.sin(now * 0.00035), 1.2, dt); r.pitch = damp(r.pitch, 0, 1.2, dt); }
    }
    r.yaw = clamp(r.yaw, -46 * DEG, 46 * DEG); r.pitch = clamp(r.pitch, -14 * DEG, 14 * DEG);
    pageCenter(0, PC);
    const y0 = S.portrait ? (S.lay.H / 2 - (450 + PORT_DY)) / 100 : 0;
    // A confident three-quarter view: turned 24°, seen from 12° above. It is
    // pulled off the slide far enough that its far corner never meets the board.
    const ya = (-24 * DEG + r.yaw) * e, pa = (12 * DEG + r.pitch) * e;
    const k = lerp(1, S.portrait ? 0.86 : 0.8, e), lift = 0.25 + k * (3.86 * Math.abs(Math.sin(ya)) + 2.86 * Math.abs(Math.sin(pa)) + CELL_D * Math.cos(ya) * Math.cos(pa));
    // Turning about the cut face swings the back to one side: re-centre the silhouette.
    c.pivot.position.set(PC.x + (CELL_D / 2) * Math.sin(ya) * k, PC.y + y0, 0.075 + lift * e);
    c.pivot.scale.setScalar(k);
    c.group.rotation.set(pa, ya, 0);
    for (const p of c.parts) {
      const f = S.reduce ? 1 : Math.max(0.02, outCubic(clamp((e - p.delay * 0.55) / 0.45)));
      p.mesh.position.z = p.pz * f; p.mesh.scale.z = p.sz * f;
    }
    // Product lighting: warm key from the upper left, cool rim from behind right.
    G3.objKey.position.set(PC.x - 5, PC.y + 6, 7); G3.objKey.target.position.set(PC.x, PC.y + y0, 1);
    G3.objRim.position.set(PC.x + 6, PC.y + 3, -3); G3.objRim.target.position.set(PC.x, PC.y + y0, 1);
    c.shadow.position.set(PC.x + 0.7 * e, PC.y + y0 - 0.7 * e, 0.074);
    c.shadow.scale.set(7.6 * (1 + 0.5 * e), 5.6 * (1 + 0.6 * e), 1);
    c.shadow.material.opacity = (S.theme === "dark" ? 0.95 : 0.5) * e;
    c.pivot.updateMatrixWorld(true);
    const showLabs = e > 0.9 && !S.hideLabels;
    for (const n of labEls) show(n, showLabs);
    show(el.leads, showLabs && !S.portrait);
    if (showLabs) placeCellLabels(c);
    return true;
  }

  // --------------------------------------------- the projectile stage ---
  function ensureStage(P) {
    const want = P > 0.74 && P < 0.985 && !S.mode2d;
    if (want && !G3.stage && !G3.stageJob && !G3.cell && !G3.cellJob) {
      const job = (G3.stageJob = { id: 0 });
      job.id = idle(async () => {
        if (S.dead || !G3.renderer || G3.stageJob !== job) return;
        const st = buildStage(S.lay, S.theme === "dark");
        st.pivot = new THREE.Group(); st.pivot.add(st.group); st.pivot.visible = false;
        st.ruler.position.z = 0.13;
        st.setShadow(2, st.ruler.position.x, 0.2, 0.001, 0.001);
        st.glassMat = st.group.children[0].material;
        G3.scene.add(st.pivot);
        try { await G3.renderer.compileAsync(st.pivot, G3.camera, G3.scene); } catch {}
        if (S.dead || !G3.scene || G3.stageJob !== job) { G3.scene?.remove(st.pivot); st.dispose(); return; }
        G3.stageJob = 0;
        G3.stage = st;
        G3.stageInfo = { x: st.centre.x, y: st.centre.y };
        S.sim.room = st.room; simDerive(); S.sim.k = S.sim.kT;
        st.lastT = -1; st.lastK = -1; st.lastE = -1;
        S.dirty = true;
      });
    }
    if (!want && (G3.stage || G3.stageJob)) disposeStage();
  }
  function disposeStage() {
    if (G3.stageJob) { cancelIdle(G3.stageJob.id); G3.stageJob = 0; }
    const st = G3.stage;
    if (!st) return;
    G3.scene?.remove(st.pivot);
    st.dispose();
    G3.stage = null; G3.stageInfo = null;
  }
  function ballLocal(st, t, out) {
    const s = S.sim, x = s.u * Math.cos(s.th * DEG) * t, y = Math.max(0, s.u * Math.sin(s.th * DEG) * t - 4.9 * t * t);
    return out.set(st.O.x + x * s.k, st.O.y + st.LH + y * s.k, st.O.z);
  }
  function updateStage(P, dt) {
    ensureStage(P);
    const st = G3.stage;
    if (!st) return false;
    const e = stageE(P, S.reduce), s = S.sim, vis = e > 0.001;
    const was = st.pivot.visible;
    st.pivot.visible = vis;
    if (!vis) return was;
    if (st.lastE === e && st.lastT === s.t && st.lastK === s.k && st.lastStep === s.step && st.lastU === s.u && st.lastTh === s.th && !s.flash) return false;
    st.lastE = e; st.lastT = s.t; st.lastK = s.k; st.lastStep = s.step; st.lastU = s.u; st.lastTh = s.th;
    pageCenter(2, PC);
    const { x: cx, y: cy } = st.centre;
    st.pivot.position.set(PC.x + lerp(st.plot.x, cx, e), PC.y + lerp(st.plot.y, cy, e), 0.06 + 0.55 * e);
    const sc = lerp(0.55, 1, e);
    st.pivot.scale.set(sc, sc, Math.max(0.02, e));
    st.pivot.rotation.set(0.05 * e, -0.1 * e, 0);
    st.group.position.set(-cx, -cy, 0);
    st.glassMat.opacity = e;
    // The back panel's grid is in metres: one texture tile = 5 m, a major line
    // through the launch point and the ground.
    const gw = st.panel.w / (5 * s.k), gh = st.panel.h / (5 * s.k);
    st.gridT.repeat.set(gw, gh);
    st.gridT.offset.set(-(((st.O.x - st.panel.x0) / st.panel.w) * gw % 1), -(((st.O.y + st.LH - st.panel.y0) / st.panel.h) * gh % 1));
    // Launcher, arrow and ruler follow the visitor's u and θ.
    const tilt = (s.th - 90) * DEG, len = 0.6 + s.u * 0.06;
    // The pad stays flat on the ledge (tilting it about its base would sink its
    // rim into the ledge at low angles); the arrow shows the aim.
    ballLocal(st, 0, V1);
    st.arrow.position.copy(V1); st.arrow.rotation.z = tilt;
    st.shaft.scale.y = len; st.head.position.y = len + 0.13;
    st.arrow.visible = s.step === 0 || s.drag;
    // Ruler: base on the ledge, 0 m at the launch height, 1 m = k units
    // (texture: mark m at v = (8 + 50m) / 1024; offset/repeat line it up).
    const Hr = st.LH + 20.3 * s.k, rmap = st.ruler.material.map;
    st.ruler.scale.y = Hr; st.ruler.position.y = st.O.y;
    rmap.repeat.y = (50 * Hr) / (1024 * s.k); rmap.offset.y = 8 / 1024 - (50 * st.LH) / (1024 * s.k);
    // Ball and its 64-dot trail.
    ballLocal(st, s.t, V2);
    st.ball.position.copy(V2);
    const n = s.step > 0 ? 64 : 0;
    st.trail.count = n;
    for (let i = 0; i < n; i++) { ballLocal(st, (s.t * i) / 63, V1); M4.compose(V1, Q0, S1); st.trail.setMatrixAt(i, M4); }
    if (n) st.trail.instanceMatrix.needsUpdate = true;
    const hgt = V2.y - st.O.y - st.LH, w = 0.1 + 0.42 * (1 - clamp(hgt / 3));
    st.setShadow(3, V2.x, st.O.z, w, w);
    st.sh2.instanceMatrix.needsUpdate = true;
    // vₓ at the top (step 2).
    const showVx = s.step === 2 && s.th < 89.95;
    st.vx.visible = showVx;
    if (showVx) { st.vx.position.set(V2.x + 0.24, V2.y, V2.z + 0.05); st.vx.scale.setScalar(clamp((s.u * Math.cos(s.th * DEG)) / 12, 0.5, 1.4)); }
    const glow = 1 + 2.5 * s.flash;
    st.led.material.color.setRGB(0.5 * glow, 4 * glow, 2.6 * glow);
    st.pivot.updateMatrixWorld(true);
    return true;
  }
  function stageWorld(local, out) { return out.copy(local).applyMatrix4(G3.stage.group.matrixWorld); }

  // ------------------------------------------------------- simulation ---
  function simDerive() {
    const s = S.sim, sn = Math.sin(s.th * DEG);
    s.T = (2 * s.u * sn) / 9.8; s.H = (s.u * sn) ** 2 / 19.6; s.R = (s.u * s.u * Math.sin(2 * s.th * DEG)) / 9.8; s.G = null;
    const room = s.room ?? { w: 5.2, h: 4.3 };
    s.kT = Math.min(0.25, (room.h * 0.96) / Math.max(s.H, 1), s.th < 89.95 ? (room.w * 0.96) / Math.max(s.R, 1) : 9);
    if (!s.kInit) { s.k = s.kT; s.kInit = true; }
  }
  const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  function updateReadouts() {
    const s = S.sim, r = el.r;
    setHTML(r[0], `u = ${f1(s.u)} m&#8239;s<sup>−1</sup> · θ = ${s.th}°`);
    setText(r[1], `maximum height = u² sin²θ / 2g = ${f1(s.H)} m`);
    setText(r[2], `time of flight = 2u sinθ / g = ${f1(s.T)} s`);
    setText(r[3], s.th < 90 ? `range R = u² sin 2θ / g = ${f1(s.R)} m` : "");
    if (+el.inU.value !== s.u) el.inU.value = String(s.u);
    if (+el.inTh.value !== s.th) el.inTh.value = String(s.th);
    const a = s.tried.find((x) => x.th === 30), b = a && s.tried.find((x) => x.th === 60 && Math.abs(x.u - a.u) < 0.05);
    if (b) setText(el.hint, `30° and 60° land at the same place: R ≈ ${f1((a.u * a.u * Math.sin(60 * DEG)) / 9.8)} m.`);
    show(el.hint, !!b);
    setText(el.stepName, ["Ready. Drag the arrow, then press →", "1 · Launched", "2 · At the top: v = 0 upward", "3 · Landed"][s.step]);
  }
  function setSim(u, th, snap = false) {
    const s = S.sim;
    th = Math.round(clamp(th, 15, 90));
    if (snap) for (const a of [30, 45, 60, 90]) if (Math.abs(th - a) <= 1.5) th = a;
    u = Math.round(clamp(u, 5, 25) * 10) / 10;
    if (u === s.u && th === s.th) return;
    s.u = u; s.th = th; s.step = 0; s.t = s.tT = 0;
    s.tried.push({ u, th }); if (s.tried.length > 40) s.tried.shift();
    simDerive(); updateReadouts();
    S.pages[2].ver++; S.dirty = true;
  }
  function simStep(dir) {
    const s = S.sim;
    if (dir > 0) {
      if (s.step >= 3) { s.step = 0; s.t = s.tT = 0; }
      else {
        s.step++;
        if (s.step === 1) { s.t = 0; s.tT = s.T / 2; blip("thump"); }
        else if (s.step === 2) { s.t = s.tT = s.T / 2; }
        else { s.tT = s.T; s.landed = false; }
      }
    } else {
      if (s.step === 0) return;
      s.step--;
      if (s.step === 0) s.t = s.tT = 0; else s.t = s.tT = s.T / 2;
    }
    s.flash = 1;
    blip("snap"); updateReadouts();
    S.pages[2].ver++; S.dirty = true;
  }
  function updateSim(dt) {
    const s = S.sim;
    s.anim = false;
    if (s.t < s.tT) {
      s.t = Math.min(s.tT, s.t + dt); s.anim = true;
      if (s.step === 3 && s.t >= s.tT && !s.landed) { s.landed = true; blip("tap"); }
    }
    if (Math.abs(s.k - s.kT) > 1e-4) { s.k = damp(s.k, s.kT, 0.25, dt); s.anim = true; } else s.k = s.kT;
    if (s.flash > 0) { s.flash = Math.max(0, s.flash - dt * 4); s.anim = true; }
    if (s.anim) S.pages[2].ver++;
  }
  function drawSim2D(ctx) {
    const st = S.lay.stage, s = S.sim, pal = S.pal, gy = st.y1 - 44, ox = st.x0 + 130;
    const k = Math.min(22, (gy - st.y0 - 50) / Math.max(s.H, 1), s.th < 89.95 ? (st.x1 - ox - 40) / Math.max(s.R, 1) : 99);
    ctx.save();
    ctx.fillStyle = rgba(pal.mint, 0.06); ctx.strokeStyle = rgba(pal.mint, 0.6); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect?.(st.x0, st.y0, st.x1 - st.x0, st.y1 - st.y0, 18); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = pal.ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(st.x0 + 20, gy); ctx.lineTo(st.x1 - 20, gy); ctx.stroke();
    ctx.strokeStyle = pal.muted; ctx.fillStyle = pal.muted; ctx.lineWidth = 1.5; ctx.font = "500 15px Jost, sans-serif"; ctx.textAlign = "right";
    for (let m = 0; m <= 20; m++) { const y = gy - 12 - m * k, long = m % 5 === 0; ctx.beginPath(); ctx.moveTo(ox - 60, y); ctx.lineTo(ox - 60 + (long ? 16 : 9), y); ctx.stroke(); if (long) ctx.fillText(String(m), ox - 66, y + 5); }
    const bx = (t) => ox + s.u * Math.cos(s.th * DEG) * t * k, by = (t) => gy - 12 - Math.max(0, s.u * Math.sin(s.th * DEG) * t - 4.9 * t * t) * k;
    if (s.step > 0) { ctx.fillStyle = pal.mint; for (let i = 0; i < 64; i++) { const t = (s.t * i) / 63; ctx.beginPath(); ctx.arc(bx(t), by(t), 3, 0, TAU); ctx.fill(); } }
    ctx.fillStyle = pal.ink; ctx.beginPath(); ctx.roundRect?.(ox - 18, gy - 10, 36, 10, 4); ctx.fill();
    dot(ctx, bx(s.t), by(s.t), 12, pal.coral, pal.board);
    if (s.step === 0) {
      const a = s.th * DEG, L = 40 + s.u * 5, tx = ox + Math.cos(a) * L, ty = gy - 12 - Math.sin(a) * L;
      ctx.strokeStyle = pal.mint; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(ox, gy - 12); ctx.lineTo(tx, ty); ctx.stroke();
      dot(ctx, tx, ty, 11, pal.mint, pal.board);
      S.sim.handle2d = [tx, ty];
    }
    ctx.restore();
  }

  // ---------------------------------------------------------- 2D mode ---
  function toMode2D() {
    if (S.mode2d) return;
    S.mode2d = true;
    container.classList.add("m2d");
    el.gl.classList.remove("on");
    cleanupGL();
    S.tiles = [0, 1, 2].map(makeTile);
    S.flatMode = "?"; S.lastC = -1; S.dirty = true;
    if (S.ready && !S.ready2d) later(() => announceReady(), 0);
  }
  function fit2d() {
    const d = Math.min(devicePixelRatio || 1, S.dprCap), f = el.flat;
    const w = f.offsetWidth || S.W, h = f.offsetHeight || S.H;
    sizeCanvas(f, w * d, h * d);
    const s = Math.min(w / S.lay.W, h / S.lay.H);
    S.fit = { left: f.offsetLeft, top: f.offsetTop, w, h, s, ox: (w - S.lay.W * s) / 2, oy: (h - S.lay.H * s) / 2, d };
  }
  function composite2D(c) {
    const f = S.fit, ctx = el.flat.getContext("2d"), W = el.flat.width, H = el.flat.height;
    paintBoard(ctx, W, H, S.theme);
    const base = Math.floor(c + 1e-6), frac = c - base;
    ctx.setTransform(f.d, 0, 0, f.d, 0, 0);
    for (let j = base, jn = frac > 1e-3 ? base + 1 : base; j <= jn; j++) {
      const t = tileFor(j);
      if (!t || t.page !== j) continue;
      const off = (j - c) * (S.portrait ? f.h : f.w);
      ctx.drawImage(t.canvas, f.ox + (S.portrait ? 0 : off), f.oy + (S.portrait ? off : 0), S.lay.W * f.s, S.lay.H * f.s);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }
  const layerCanvases = [];
  function updateLayers2D(e, dt, now) {
    const want = e > 0.5 && S.pages[0].d?.kind === "cell" && !S.undone, toggled = want !== S.layersOn;
    if (toggled) {
      S.layersOn = want; S.pages[0].ver++; S.lboxX = NaN;
      el.layers.classList.toggle("on", want);
      if (want && !layerCanvases.length) {
        const f = S.fit;
        CELL_LAYERS.forEach((_, i) => {
          const c = document.createElement("canvas");
          c.width = Math.round(f.w * f.d); c.height = Math.round(f.h * f.d);
          c.style.transform = `translateZ(${(i - LABEL_LAYER) * 18}px)`;
          el.lbox.appendChild(c); layerCanvases.push(c);
        });
      }
      if (want) {
        const f = S.fit, d = S.pages[0].d, T = d.tl.t;
        layerCanvases.forEach((c, i) => {
          const g = c.getContext("2d");
          g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
          g.setTransform(f.s * f.d, 0, 0, f.s * f.d, f.ox * f.d, f.oy * f.d); g.lineCap = "round"; g.lineJoin = "round";
          render(g, d.tl, T, S.pal, S.hideLabels && i === LABEL_LAYER ? ALL_CELL_TAGS : H_LAYER[i]);
        });
      }
    }
    if (!want) return false;
    const r = S.rot;
    if (!r.drag) {
      r.yaw += r.vy * dt; r.pitch += r.vp * dt; const k = Math.exp(-dt * 3.5); r.vy *= k; r.vp *= k;
      if (!S.reduce && now - r.last > 4000) r.yaw = damp(r.yaw, 0.35 * Math.sin(now * 0.00035), 1.2, dt);
    }
    r.yaw = clamp(r.yaw, -40 * DEG, 40 * DEG); r.pitch = clamp(r.pitch, -20 * DEG, 20 * DEG);
    // At rest the layered model sits turned (12°) and tipped (6°), so it reads as layers before any drag.
    const ax = Math.round((-r.pitch + 6 * DEG) * 1e4) / 1e4, ay = Math.round((r.yaw - 12 * DEG) * 1e4) / 1e4;
    // The layers turn by CSS transform alone: the flat board under them needs no repaint.
    if (ax !== S.lboxX || ay !== S.lboxY) { S.lboxX = ax; S.lboxY = ay; el.lbox.style.transform = `rotateX(${ax}rad) rotateY(${ay}rad)`; }
    return toggled;
  }
  function frame2D(P, now, dt) {
    const mode = !S.first && P < 0.04 ? "in" : !S.last && P >= 0.96 ? "out" : "";
    setFlatMode(mode);
    stageFade(mode);
    if (mode) { if (!S.ready2d) announceReady(); return false; }
    if (!S.fit) fit2d();
    const qP = S.reduce ? reduceP(P) : P, c = pageC(qP);
    if (S.reduce && qP !== S.qKey) { if (S.qKey >= 0) cutFade(); S.qKey = qP; }
    syncTiles(c);
    const cur = Math.round(c);
    let changed = false;
    for (const t of S.tiles) changed = redrawTile(t, now, cur) || changed;
    changed = updateLayers2D(cellE(P, S.reduce), dt, now) || changed;
    if (!S.reduce) {
      S.tilt.x = damp(S.tilt.x, S.tilt.tx, 0.25, dt); S.tilt.y = damp(S.tilt.y, S.tilt.ty, 0.25, dt);
      if (Math.abs(S.tilt.x - (S.tilt.lx ?? 0)) > 0.01 || Math.abs(S.tilt.y - (S.tilt.ly ?? 0)) > 0.01) {
        S.tilt.lx = S.tilt.x; S.tilt.ly = S.tilt.y;
        stageEl.style.setProperty("--rx", `${(-S.tilt.y).toFixed(2)}deg`); stageEl.style.setProperty("--ry", `${S.tilt.x.toFixed(2)}deg`);
      }
    }
    if (changed || S.dirty || c !== S.lastC) { S.lastC = c; S.dirty = false; composite2D(c); if (!S.ready2d) announceReady(); return true; }
    return false;
  }

  // ------------------------------------------------- seams and the door ---
  /** Device pixels per CSS px of the door frames (C5): the same in every module. */
  const flatDpr = () => Math.min(devicePixelRatio || 1, 2);
  /** Projected length (CSS px) of the 3D pen at the cover pose. */
  function coverPenLen() {
    const th = Math.tan(19 * DEG), tv = th / (S.W / S.H), pw = S.portrait ? 9 : 16, ph = S.portrait ? 16 : 9;
    const dC = Math.min(pw / (2 * th), ph / (2 * tv)) * 0.985;
    return (0.9 * S.W) / (2 * th * dC) * 1.04;
  }
  /** The contract's door pen, tip at (x, y) in device px. */
  function doorPen(g, x, y, d, a) {
    g.setTransform(1.6 * d, 0, 0, 1.6 * d, x, y);
    g.globalAlpha = a;
    drawPen(g, 0, 0, S.pal, { magic: true, down: true });
    g.globalAlpha = 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  /** The door frame (C5), pixel for pixel what the neighbouring modules paint:
   * BB at min(dpr, 2) device pixels and, for dawn → board, the contract's own
   * magic pen (drawPen ×1.6 at the centre). The WebGL board then dissolves that
   * pen into the 3D one as the cover lifts (updatePen). */
  function paintBB(withPen) {
    const d = flatDpr();
    el.flat.style.cssText = "";
    sizeCanvas(el.flat, S.W * d, S.H * d);
    const ctx = el.flat.getContext("2d"), W = el.flat.width, H = el.flat.height;
    paintBoard(ctx, W, H, S.theme);
    if (withPen) doorPen(ctx, W / 2, H / 2, d, 1);
  }
  /** C5: across the seam out, the stage fades 1 → 0 linearly with scroll. */
  function stageFade(mode) {
    const o = mode === "out" ? Math.round(clamp(1 - (S.p - (1 - sP)) / sP) * 1000) / 1000 : 1;
    if (o !== S.stageO) { S.stageO = o; stageEl.style.opacity = o === 1 ? "" : String(o); }
  }
  function setFlatMode(mode) {
    if (mode === S.flatMode) return;
    S.flatMode = mode;
    if (mode) {
      el.flat.classList.remove("framed"); el.sheen.classList.remove("on");
      paintBB(mode === "in"); el.flat.classList.add("on");
      S.lowBB = false;
      if (mode === "out") S.outT0 = performance.now(); else S.inT0 = performance.now();
      S.dirty = true;
      if (S.mode2d) el.layers.classList.remove("on");
    } else if (S.mode2d) {
      el.flat.classList.add("framed", "on"); el.sheen.classList.add("on");
      S.fit = null; S.lastC = -1; S.dirty = true;
      requestAnimationFrame(() => { if (!S.dead) { fit2d(); S.dirty = true; } });
    } else if (S.glShown) { el.flat.classList.remove("on"); el.gl.classList.add("on"); S.dirty = true; }
  }
  function seamsGL(P, now) {
    const mode = !S.first && P < 0.04 ? "in" : !S.last && P >= 0.96 ? "out" : "";
    setFlatMode(mode);
    // Back into the door: the WebGL frame there is already exactly BB (cover 1),
    // so it stays under the flat while that fades in (no dip to the stage colour).
    if (mode === "in") { S.glHalt = S.glShown && now - S.inT0 > 140; S.swapped = false; }
    else if (mode === "out") { S.glHalt = now - S.outT0 > 140; }
    else {
      S.glHalt = false;
      if (S.glShown && !el.gl.classList.contains("on")) { el.gl.classList.add("on"); el.flat.classList.remove("on"); }
      if (S.glShown && !S.swapped) { S.swapped = true; S.doorT0 = now; }
      if (!G3.composer) {
        if (S.cover > 0.002) { if (!S.lowBB) { paintBB(false); S.lowBB = true; el.flat.classList.add("on"); } el.flat.style.opacity = String(S.cover); }
        else if (S.lowBB) { S.lowBB = false; el.flat.style.opacity = ""; el.flat.classList.remove("on"); }
      }
    }
    stageFade(mode);
  }

  // ------------------------------------------------------------ frame ---
  function frameGL(P, now, dt) {
    if (!G3.renderer) return false;
    const qP = S.reduce ? reduceP(P) : P;
    camTarget(qP, S.camT);
    if (S.reduce && qP !== S.qKey) { if (S.qKey >= 0) cutFade(); S.qKey = qP; }
    if (!S.camInit) { Object.assign(S.cam, S.camT); S.camInit = true; }
    let changed = applyCamera(dt);
    const c = pageC(qP), cur = Math.round(c);
    syncTiles(c);
    for (const t of S.tiles) changed = redrawTile(t, now, cur) || changed;
    // Ink layer per tile: the cell's drawing ghosts while its parts stand up;
    // Undo lifts the strokes 1 cm and fades them over 400 ms.
    const u = S.undo ? clamp((now - S.undo) / 400) : 0, ce = cellE(P, S.reduce);
    for (const t of S.tiles) {
      if (!t.ink) continue;
      // Neighbouring pages are blank slate at rest; their ink shows only while
      // the camera tracks along the board.
      const p0 = t.page === 0, z = 0.072 + (p0 ? 0.08 * u : 0), o = (p0 ? (1 - ce) * (1 - u) : 1) * (1 - sstep(0.35, 0.65, Math.abs(c - t.page)));
      if (t.ink.position.z !== z || t.inkMat.opacity !== o) { t.ink.position.z = z; t.inkMat.opacity = o; t.wetMat.opacity = o; changed = true; }
    }
    changed = updateCell(P, dt, now) || changed;
    changed = updateStage(P, dt) || changed;
    S.cover = (!S.first ? 1 - sstep(0.04, 0.06, P) : 0) + (!S.last ? sstep(0.945, 0.96, P) : 0);
    seamsGL(P, now);
    if (S.flip || S.dirty) { changed = true; S.dirty = false; }
    if (S.glHalt) return false;
    if (changed || !S.glShown) {
      renderGL(now);
      if (!S.glShown) {
        S.glShown = true;
        if (S.flatMode === "") { el.gl.classList.add("on"); el.flat.classList.remove("on"); }
        announceReady();
      }
    }
    return changed;
  }
  function cutFade() {
    const n = S.mode2d ? el.flat : el.gl;
    n.classList.add("cut");
    later(() => { n.classList.remove("cut"); S.dirty = true; }, 110);
  }
  function announceReady() {
    if (S.ready2d) return;
    S.ready2d = true;
    try { opts.onReady?.(); } catch {}
    window.dispatchEvent(new CustomEvent("rupok:ready", { detail: { module: MODULE } }));
  }
  function advanceInk(P, dtms, now) {
    const qc = Math.round(pageC(S.reduce ? reduceP(P) : P)), bEnd = beatOf(P)[2];
    for (let j = 0; j < 3; j++) {
      const pg = S.pages[j];
      if (!pg.d) continue;
      if (j === 0 && S.inTry && S.preset) { if (!S.paused) S.presetT = Math.min(pg.d.tl.t, S.presetT + dtms); pg.inkT = S.presetT; continue; }
      if (S.play && S.play.j === j) {
        if (!S.paused) S.play.t = Math.min(S.play.to, S.play.t + dtms);
        pg.inkT = S.play.t;
        if (S.play.t >= S.play.to) S.play = null;
        continue;
      }
      if (S.paused && j === qc) continue;
      const target = evalKeys(pg.keys, S.reduce ? Math.min(1, bEnd) : P);
      if (S.reduce) { pg.inkT = target; continue; }
      // The pen never jumps and normally writes at most 4× real time; a visitor
      // who scrolls far ahead finds the page all but done (only the last 1.5 s
      // is written live), so no rest frame waits on half a stroke.
      const gap = target - pg.inkT;
      if (Math.abs(gap) > 4000) pg.inkT = target - Math.sign(gap) * 1500;
      else pg.inkT += clamp(gap, -(Math.abs(gap) > 2500 ? 12 : 4) * dtms, (Math.abs(gap) > 2500 ? 12 : 4) * dtms);
    }
    // Glass ticks as glyphs land in Convert to maths.
    const t2 = S.pages[1].inkT, prev = S.prevT2 ?? t2;
    if (t2 > prev && S.pages[1].d) for (const tk of S.pages[1].d.m.ticks) if (tk > prev && tk <= t2) blip("glass");
    S.prevT2 = t2;
  }
  function onBeat(b) {
    const prev = S.beat;
    S.beat = b;
    const ch = b[1] < 0.4 ? "03" : "04";
    if (ch !== S.chapter) { S.chapter = ch; window.dispatchEvent(new CustomEvent("rupok:clock", { detail: { ...CLOCK[ch] } })); }
    if (S.play) S.play = null;
    if (prev && S.paused && !S.inTry && Math.round(pageC(prev[1])) !== Math.round(pageC(b[1]))) S.paused = false;
    if (S.tipPart && (b[1] >= 0.3 || b[2] <= 0.08)) hideTip();
  }
  function setTry(inTry, P) {
    S.inTry = inTry;
    if (inTry) return;
    if (S.preset || S.undone || S.undo) {
      S.preset = null; S.undone = false; S.undo = 0;
      S.pages[0].d = buildCell(S.lang, S.portrait); rekey(0); S.pages[0].ver++;
      if (P >= 0.3) S.pages[0].inkT = S.pages[0].d.tl.t;
    }
    S.paused = false; S.box = null; S.trySheet = false;
    unboxSay();
    presetButtons(); hideTip(); setText(el.reply, "");
  }
  function frame(now, dtms) {
    // Last on the page (no seam out): hold the live simulation to the end
    // rather than tracking on to the blank door page.
    const dt = dtms / 1000, P = (S.P = S.last ? Math.min(toP(S.p, sP), 0.935) : toP(S.p, sP));
    governor(dtms, now);
    S.rendered = false;
    const b = beatOf(P);
    if (b !== S.beat) onBeat(b);
    const inTry = P >= 0.22 && P < 0.3;
    if (inTry !== S.inTry) setTry(inTry, P);
    if (S.undo && now - S.undo >= 400) { S.undo = 0; S.undone = true; S.pages[0].ver++; }
    autoStyle(P);
    advanceInk(P, dtms, now);
    if (S.rewrite && now - S.rewrite.t0 > 300 + S.rewrite.dur) { S.rewrite = null; S.pages[1].ver++; }
    updateSim(dt);
    const moved = S.mode2d ? frame2D(P, now, dt) : frameGL(P, now, dt);
    updateUI(P, now, moved);
    updatePen(P, now, dtms);
    if (S.debug) debugOut(now);
  }
  function tick(time, deltaMs) {
    if (S.dead || !S.ready) return;
    try { frame(performance.now(), Math.min(250, deltaMs || 16.7)); }
    catch (err) { if (!S.err) { S.err = true; console.error("[board]", err); } }
  }
  /** Governor (C7): learns the refresh interval from the first 30 ticks, then
   * counts rendered frames that took longer than 1.5 vsync (render on demand:
   * idle ticks say nothing about the GPU). Steps DPR down fast (a bad second)
   * and up slowly (three calm windows, at most twice), then sheds bloom. */
  function governor(dtms, now) {
    const g = S.gov;
    if (g.n < 30) {
      if (dtms > 2) g.vs[g.n++] = Math.min(dtms, 60);
      if (g.n === 30) { g.vs.sort(); g.vsync = clamp(g.vs[8], 4, 34); }
      return;
    }
    if (!g.t0) g.t0 = now;
    // This tick's dt carries the cost of the last tick (S.rendered is reset after this call).
    if (S.rendered) { g.frames++; if (dtms > 1.5 * g.vsync) g.miss++; }
    const span = now - g.t0;
    // Decide after one busy second (fast down) or a two-second window.
    if (span < 1000 || (span < 2000 && g.frames < 45)) return;
    g.fps = g.frames ? (g.frames * 1000) / span : 0;
    if (G3.renderer && g.frames >= 20) {
      if (g.miss / g.frames > 0.12) {
        g.calm = 0;
        if (S.step < STEPS.length - 1) { S.step++; resizeAll(); }
        else if (!g.bloomOff && G3.bloom) { g.bloomOff = true; G3.bloom.enabled = false; S.dirty = true; }
      } else if (g.miss === 0 && ++g.calm >= 3 && S.step > 0 && g.rises < 2) { g.calm = 0; g.rises++; S.step--; resizeAll(); }
      if (g.saved !== S.step) { g.saved = S.step; try { localStorage.setItem("rupok.v2.q." + MODULE, String(S.step)); } catch {} }
    }
    g.frames = 0; g.miss = 0; g.t0 = now;
  }
  function debugOut(now) {
    if (now - (S.dbgT ?? 0) < 250) return;
    S.dbgT = now;
    const i = G3.renderer?.info.render;
    el.dbg.textContent = `fps ${S.gov.fps.toFixed(0)}  dpr step ${S.step} (${dprNow().toFixed(2)})\nP ${S.P.toFixed(3)} ${S.beat?.[0]}  ${S.mode2d ? "2D" : `calls ${i?.calls ?? 0}  tris ${i?.triangles ?? 0}`}`;
  }

  // --------------------------------------------------------- the pen ---
  function updatePen(P, now, dtms) {
    const pen = S.pen, c = pageC(S.reduce ? reduceP(P) : P), cur = Math.round(c);
    let x = 0, y = 0, down = false, alpha = 0;
    // Re-entering the door: the flat's pen fades in over the overlay's (120 ms).
    const doorIn = S.flatMode === "in" && !S.mode2d && !S.glHalt;
    if (doorIn) { x = S.lay.W / 2; y = S.lay.H / 2; alpha = 1; }
    else if (!S.flatMode && (S.mode2d || S.swapped) && Math.abs(c - cur) < 0.02 && cellE(P, S.reduce) < 0.1) {
      const pg = S.pages[cur];
      if (cur === 0 && pg.inkT <= 0 && P < 0.12 && !S.preset) {
        const f = outCubic(clamp((now - S.doorT0) / 200)), a = pg.first;
        x = lerp(S.lay.W / 2, a[0], f); y = lerp(S.lay.H / 2, a[1], f); alpha = 1; down = false;
      } else if (pg?.d && !(cur === 0 && (S.undone || S.undo))) {
        const tm = cur === 1 && S.rewrite ? rewriteTime(now) : pg.inkT, tp = penTip(pg.d.tl, tm);
        // Once the pen has nothing left to write it lifts and goes, on the
        // wall clock (it never waits on a still ink time).
        if (tp?.active) pen.lastOn = now;
        const idle = tp && !tp.active ? Math.max(tm - tp.end, now - (pen.lastOn ?? -1e9)) : 0;
        if (tp?.active) { x = tp.x; y = tp.y; down = !S.paused; alpha = 1; }
        else if (tp && idle < 650) {
          // Done: the pen lifts and glides off the drawing to the board's
          // bottom-right corner (clear of both label columns), then fades.
          const f = inOut2(clamp(idle / 400)), px = S.portrait ? 840 : 1530, py = S.portrait ? 1560 : 850;
          x = lerp(tp.x, px, f); y = lerp(tp.y, py, f); down = false; alpha = idle < 400 ? 1 : 1 - (idle - 400) / 250;
        }
      }
    }
    // Writing voice: louder as the pen moves faster (ink px per ms).
    let speed = 0;
    if (down && dtms > 0 && !Number.isNaN(pen.lx)) speed = Math.hypot(x - pen.lx, y - pen.ly) / dtms;
    pen.lx = alpha > 0 ? x : NaN; pen.ly = y;
    writeGain(down ? speed : 0);
    if (G3.tipLight) {
      const want = down && !S.mode2d && S.pal.dark ? 1.4 : 0;
      if (want) { pageCenter(cur, PC); G3.tipLight.position.set(PC.x + (x - S.lay.W / 2) / 100, PC.y + (S.lay.H / 2 - y) / 100, 0.1); }
      if (G3.tipLight.intensity !== want) { G3.tipLight.intensity = want; S.dirty = true; }
    }
    // WebGL: the real pen stands on the board at the tip, its shadow beside it.
    // In the door it is under the cover (the final pass shows BB there), so the
    // 2D canvas carries the door's own pen and the two dissolve as it lifts.
    let a2 = alpha, door = false;
    if (G3.pen) {
      const pn = G3.pen, on3 = alpha > 0.04 && !doorIn;
      if (pn.group.visible !== on3) { pn.group.visible = pn.shadow.visible = on3; S.dirty = true; }
      if (on3) {
        pageCenter(cur, PC);
        const wx = PC.x + (x - S.lay.W / 2) / 100, wy = PC.y + (S.lay.H / 2 - y) / 100, lift = down ? 0 : 0.09, sc = 0.82 + 0.18 * alpha;
        if (pn.group.position.x !== wx || pn.group.position.y !== wy || pn.lift !== lift || pn.sc !== sc) {
          pn.lift = lift; pn.sc = sc;
          pn.group.position.set(wx, wy, 0.078 + lift); pn.group.scale.setScalar(sc);
          const len = 0.95 * sc, ang = Math.atan2(-0.36, 0.62);
          pn.shadow.position.set(wx + Math.cos(ang) * len * 0.5 + lift * 0.6, wy + Math.sin(ang) * len * 0.5 - lift * 0.3, 0.075);
          pn.shadow.rotation.z = ang; pn.shadow.scale.set(len * 1.1, 0.16 + lift, 1);
          pn.shadow.material.opacity = (S.pal.dark ? 0.6 : 0.32) * (1 - lift * 3);
          S.dirty = true;
        }
      }
      door = !S.first && (doorIn || (P < 0.08 && S.cover > 0.002));
      a2 = door ? alpha * (doorIn ? 1 : S.cover) : 0;
    }
    const cv = el.pen, d = flatDpr();
    const vis = a2 > 0.001 && inkToScreen(cur, x, y, PT);
    if (!vis && !pen.on) return; // nothing drawn and nothing to clear (no backing store in WebGL)
    if (sizeCanvas(cv, S.W * d, S.H * d)) pen.on = false;
    const g = cv.getContext("2d");
    // Repaint only when the drawn pen would change (no per-frame strings).
    // The door pen turns from the contract's flat pen into the 3D pen's own 2D
    // twin (same angle and size as it projects) while it glides, so the scroll
    // dissolve into the 3D pen shows one pen, not two.
    const morph = door && !doorIn ? clamp((now - S.doorT0) / 200) : 0;
    const k = pen.k ??= { vis: false, x: NaN, y: NaN, down: false, a: -1, theme: "", door: false, m: -1 };
    if (pen.key !== null && k.vis === vis && (!vis || (Math.abs(k.x - PT[0]) < 0.05 && Math.abs(k.y - PT[1]) < 0.05 && k.down === down && Math.abs(k.a - a2) < 0.005 && k.theme === S.theme && k.door === door && k.m === morph))) return;
    pen.key = 1; k.vis = vis; k.x = PT[0]; k.y = PT[1]; k.down = down; k.a = a2; k.theme = S.theme; k.door = door; k.m = morph;
    const R = (pen.rect ??= new Float64Array(4));
    if (pen.on) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(R[0], R[1], R[2], R[3]); pen.on = false; }
    if (!vis) {
      // WebGL: the 2D pen canvas only serves the door; free its backing store after.
      if (G3.pen) { cv.width = cv.height = 0; pen.key = null; }
      return;
    }
    const sx = PT[0] * d, sy = PT[1] * d;
    if (door) {
      const len = coverPenLen() * d, r = Math.max(110 * d, len * 1.35);
      R[0] = sx - r; R[1] = sy - r; R[2] = R[3] = 2 * r; pen.on = true;
      if (morph < 1) doorPen(g, sx, sy, d, a2 * (1 - morph));
      if (morph > 0) { g.setTransform(1, 0, 0, 1, 0, 0); paintPen2D(g, sx, sy, len, { alpha: a2 * morph }); g.globalAlpha = 1; }
      return;
    }
    const len = 96 * (S.fit?.s ?? 1) * d, r = len * 1.3;
    R[0] = sx - r; R[1] = sy - r; R[2] = R[3] = 2 * r; pen.on = true;
    g.setTransform(1, 0, 0, 1, 0, 0);
    paintPen2D(g, sx, sy, len, { alpha: a2, lift: down ? 0 : len * 0.07 });
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------- UI ---
  let lastCap = null;
  const capSpans = el.caps.map((c) => ({ c, a: +c.dataset.a, b: +c.dataset.b }));
  function bandKind(P) { return P >= 0.22 && P < 0.3 ? "try" : P >= 0.84 && P < 0.95 ? "sim" : P >= 0.6 && P < 0.72 ? "styles" : "cap"; }
  function syncLegend(list) {
    if (el.legend._d === list) return;
    el.legend._d = list;
    el.legend.innerHTML = (list ?? []).map((it) => S.lang === "bn"
      ? `<li><b>${bnNum(it.n)}</b><span lang="bn">${esc(it.bn)}<small lang="en" style="font-family:var(--font-body)">${esc(it.en)}</small></span></li>`
      : `<li><b>${it.n}</b><span>${esc(it.en)}<small lang="bn">${esc(it.bn)}</small></span></li>`).join("");
  }
  /** The Classic toolbar (toolbar.js): repainted for its size and theme; on with the board, off in the doors. */
  function updateToolbar(P) {
    const c = el.tbar;
    if (S.portrait) return;
    const d = Math.min(devicePixelRatio || 1, 2), w = Math.round((c.clientWidth || S.W) * d), h = Math.ceil(w * TOOLBAR_ASPECT);
    const pg = clamp(Math.round(pageC(P)), 0, 2) + 1; // the board's three pages
    const sig = `${w}|${S.theme}|${pg}`;
    if (c._sig !== sig) {
      c._sig = sig; c.width = w; c.height = h;
      const g = c.getContext("2d");
      g.clearRect(0, 0, w, h);
      drawToolbar(g, 0, 0, w, h, S.theme === "dark", { page: `${S.lang === "bn" ? bnNum(pg) : pg} / ${S.lang === "bn" ? "৩" : "3"}` });
    }
    const op = (1 - clamp(S.cover, 0, 1)) * sstep(0.05, 0.07, P) * (1 - sstep(0.935, 0.95, P) * (S.last ? 0 : 1));
    const o = op.toFixed(3);
    if (c._o !== o) { c._o = o; c.style.opacity = o; }
  }
  function updateUI(P, now, moved) {
    updateToolbar(P);
    if (S.mode2d) S.band = bandMin(bandKind(P));
    if (Math.abs(S.band - S.bandPx) > 0.5) { S.bandPx = S.band; stageEl.style.setProperty("--band", S.band.toFixed(1) + "px"); if (S.mode2d) { S.fit = null; S.dirty = true; } }
    let cap = null;
    for (const k of capSpans) if (P >= k.a && P < k.b) { cap = k.c; break; }
    if (S.inTry) cap = null;
    if (cap !== lastCap) {
      lastCap?.classList.remove("on"); cap?.classList.add("on"); lastCap = cap;
    }
    // Phone: the numbered legend sits in the band once the labels are drawn.
    const d0 = S.pages[0].d, leg2 = S.portrait && !!d0?.legend && P >= 0.08 && P < 0.3 && !S.undone && !S.undo && !S.hideLabels && S.pages[0].inkT >= (d0.labelT0 ?? Infinity);
    const leg3 = S.portrait && !!G3.cell?.legend && cellE(P, S.reduce) > 0.9 && !S.hideLabels, phoneLeg = leg2 || leg3;
    if (phoneLeg) syncLegend(leg3 ? G3.cell.legend : d0.legend);
    show(el.legend, phoneLeg);
    if (phoneLeg) { const lt = Math.round(S.H - S.band + 10); if (el.legend._b !== lt) { el.legend._b = lt; el.legend.style.top = lt + "px"; } }
    lastCap?.classList.toggle("compact", phoneLeg);
    el.scrim.classList.toggle("on", !!cap || S.inTry || (P >= 0.6 && P < 0.72) || phoneLeg);
    show(el.chip, P < 0.1);
    show(el.try, S.inTry && (!S.portrait || S.trySheet));
    show(el.tryOpen, S.inTry && S.portrait && !S.trySheet);
    show(el.paused, S.paused && !S.inTry && P >= 0.08);
    show(el.styles, P >= 0.6 && P < 0.72);
    show(el.sim, P >= 0.845 && P < 0.94);
    show(el.play, S.reduce && DRAW_BEATS.has(S.beat?.[0]) && !S.play);
    if (el.stop._p !== S.paused) { el.stop._p = S.paused; el.stop.setAttribute("aria-pressed", String(S.paused)); el.stop.innerHTML = S.paused ? "Continue" : "Stop<kbd>Esc</kbd>"; }
    // AI ▾ menu, pinned to the lasso by a short mint connector.
    const cur = Math.round(pageC(S.reduce ? reduceP(P) : P)), pg = S.pages[cur];
    let menu = null;
    if ((cur === 1 || cur === 2) && pg.d?.m) {
      const t = pg.inkT, list = pg.d.m.menus;
      const bk = S.beat?.[0], id = S.reduce ? (bk === "vis" ? (P < 0.86 ? "visualize" : null) : REDUCE_MENU[bk] ?? null) : null;
      for (let i = 0; i < list.length && !menu; i++) {
        const m = list[i];
        if (S.reduce ? m.id === id : t >= m.t0 && t <= m.t1 + 650) menu = m;
      }
      if (P >= 0.835 && cur === 2) menu = null;
    }
    const mid = menu?.id ?? null;
    if (mid !== S.menuId) {
      S.menuId = mid;
      setText(el.menuSay, "");
      el.menuBtns.forEach((b) => b.classList.remove("lit", "press"));
      if (mid) {
        const act = SCRIPTED[mid][0], btn = el.menuBtns.find((b) => b.dataset.act === act);
        // The pointer reaches the item, it lights, then it is pressed.
        later(() => { if (S.menuId === mid) { btn?.classList.add("lit"); blip("snap"); } }, S.reduce ? 0 : 300);
        later(() => { if (S.menuId === mid) btn?.classList.add("press"); }, S.reduce ? 0 : 560);
        later(() => btn?.classList.remove("press"), S.reduce ? 0 : 700);
      }
      el.menu.classList.toggle("open", !!mid);
      show(el.menu, !!mid);
    }
    if (menu && (moved || S.menuMoved !== menu)) {
      S.menuMoved = menu;
      const mw = UIS.menuW || 212, mh = UIS.menuH || 300;
      // Right of the lasso; if the board edge is too close, under it (where the
      // working will go), so the card never sits on the question.
      inkToScreen(cur, menu.box.x1, menu.box.y0, PT);
      let x = PT[0] + 28, y = PT[1] - 6, below = false;
      if (x + mw > S.W - 12) { inkToScreen(cur, menu.box.x0, menu.box.y1, PT2); x = PT2[0] + 18; y = PT2[1] + 26; below = true; }
      y = clamp(y, 12, S.H - S.band - mh - 10);
      el.menu.classList.toggle("below", below);
      el.menu.style.transform = `translate(${clamp(x, 8, S.W - mw - 8).toFixed(1)}px,${y.toFixed(1)}px)`;
    }
    // Tooltip pinned to the tapped part.
    if (S.tipPart && moved) placeTip();
    // Simulation pins.
    const s = S.sim, simOn = P >= 0.845 && P < 0.94;
    const vOn = simOn && s.step === 2, rOn = simOn && s.step === 3 && s.t >= s.T - 1e-6;
    show(el.vlab, vOn); show(el.rlab, rOn);
    if (vOn || rOn) {
      if (S.pinU !== s.u || S.pinTh !== s.th) {
        S.pinU = s.u; S.pinTh = s.th;
        setHTML(el.vlab, s.th >= 90 ? `v = 0 at the top: h = ${f1(s.H)} m` : `v<sub>y</sub> = 0 · v<sub>x</sub> = u cos θ = ${f1(s.u * Math.cos(s.th * DEG))} m&#8239;s<sup>−1</sup>`);
        setText(el.rlab, s.th >= 90 ? `Back down at t = ${f1(s.T)} s` : `R = ${f1(s.R)} m`);
      }
      pinSim(vOn ? el.vlab : el.rlab, vOn ? s.T / 2 : s.T);
    }
  }
  function pinSim(node, t) {
    if (S.mode2d) {
      const st = S.lay.stage, s = S.sim, gy = st.y1 - 44, ox = st.x0 + 130;
      const k = Math.min(22, (gy - st.y0 - 50) / Math.max(s.H, 1), s.th < 89.95 ? (st.x1 - ox - 40) / Math.max(s.R, 1) : 99);
      inkToScreen(2, ox + s.u * Math.cos(s.th * DEG) * t * k, gy - 12 - Math.max(0, s.u * Math.sin(s.th * DEG) * t - 4.9 * t * t) * k - 16, PT);
    } else if (G3.stage) { ballLocal(G3.stage, t, V1); stageWorld(V1, V1); V1.y += 0.18; projectWorld(V1, PT); }
    else return;
    const x = Math.round(PT[0] * 10) / 10, y = Math.round(PT[1] * 10) / 10;
    if (node._px === x && node._py === y) return;
    node._px = x; node._py = y;
    node.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
  }
  function placeTip() {
    const p = S.tipPart;
    if (p?.screen) { PT[0] = p.screen[0]; PT[1] = p.screen[1]; }
    else if (!p || !inkToScreen(0, p.at[0], p.at[1], PT)) return;
    el.tip.style.transform = `translate(${clamp(PT[0], 140, S.W - 140).toFixed(1)}px,${PT[1].toFixed(1)}px) translate(-50%,calc(-100% - 14px))`;
  }
  function showTip(part) {
    S.tipPart = part;
    el.tipB.innerHTML = S.lang === "bn" ? `<span lang="bn" style="margin:0;color:inherit">${esc(part.bn)}</span> <span>${esc(part.en)}</span>` : `${esc(part.en)}<span lang="bn">${esc(part.bn)}</span>`;
    setText(el.tipT, part.tip);
    show(el.tip, true); placeTip();
  }
  function hideTip() { S.tipPart = null; show(el.tip, false); }
  function presetButtons() {
    const k = S.preset ?? "cell";
    el.presetBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.preset === k)));
  }
  function choosePreset(kind) {
    S.preset = kind; S.presetT = 0; S.undone = false; S.undo = 0; S.paused = false;
    S.pages[0].d = PRESETS[kind](S.lang, S.portrait); rekey(0); S.pages[0].ver++; S.pages[0].inkT = 0;
    presetButtons(); hideTip(); S.dirty = true;
  }
  function setStyle(style) {
    if (style === S.style) return;
    const old = S.pages[1].d;
    S.style = style;
    el.styleBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.style === style)));
    show(el.note, style === "mine");
    S.pages[1].d = buildP2(S.lay, style, S.reduce); rekey(1); S.pages[1].ver++;
    // The new hand has its own timings: re-seat the ink time on the new keys.
    const t = (S.pages[1].inkT = evalKeys(S.pages[1].keys, S.reduce ? Math.min(1, beatOf(S.P)[2]) : S.P)), m = S.pages[1].d.m;
    S.prevT2 = t;
    const sections = (t > m.ga0 ? 1 : 0) + (t > m.gha0 ? 1 : 0);
    S.rewrite = !S.reduce && sections ? { t0: performance.now(), old, dur: 1200 * sections } : null;
    S.dirty = true;
  }
  /** Scrolling through the styles beat shows every hand (Print → Joined →
   * Cursive → My handwriting) unless the visitor has picked one. */
  function autoStyle(P) {
    if (S.userStyle || !S.pages[1].d) return;
    const want = P < 0.635 ? "print" : P < 0.66 ? "joined" : P < 0.69 ? "cursive" : P < 0.76 ? "mine" : null;
    if (want && want !== S.style) setStyle(want);
  }
  function undo() {
    if (!S.inTry || S.undone || S.undo) return;
    S.undo = performance.now(); S.paused = false; hideTip(); blip("swish");
  }
  function scrollToP(P) {
    const top = container.getBoundingClientRect().top + scrollY, span = container.offsetHeight - innerHeight;
    window.scrollTo({ top: top + fromP(P, sP) * span, behavior: S.reduce ? "auto" : "smooth" });
  }
  function playBeat() {
    const b = S.beat;
    if (!b) return;
    const j = Math.round(pageC(reduceP(S.P))), pg = S.pages[j];
    if (!pg?.d) return;
    const from = evalKeys(pg.keys, b[1]), to = evalKeys(pg.keys, Math.min(1, b[2]));
    if (to > from) S.play = { j, t: from, to };
  }

  // ------------------------------------------------------------ sound ---
  const snd = { nodes: null };
  const audioOK = () => !!(S.shared.soundOn && S.shared.audio && S.shared.audio.state !== "closed");
  function voiceKind() { snd.nodes?.wv.kind(S.theme === "dark" ? "chalk" : "marker"); }
  function ensureVoice() {
    if (snd.nodes) return snd.nodes;
    const ac = S.shared.audio, len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    snd.nodes = { ac, buf, wv: writeVoice(ac, ac.destination, buf), cur: 0 };
    voiceKind();
    return snd.nodes;
  }
  function writeGain(speed) {
    const target = writeLevel(speed);
    if (!audioOK()) { if (snd.nodes?.cur) { snd.nodes.wv.speed(0); snd.nodes.cur = 0; } return; }
    if (!target && !snd.nodes) return;
    const n = ensureVoice();
    if (Math.abs(target - n.cur) < 0.004) return;
    n.wv.speed(speed);
    n.cur = target;
  }
  function blip(kind) {
    if (!audioOK()) return;
    const ac = S.shared.audio, t = ac.currentTime, vr = 1 + (Math.random() - 0.5) * 0.12, g = ac.createGain();
    g.connect(ac.destination);
    let src;
    if (kind === "swish") {
      const len = Math.round(ac.sampleRate * 0.6), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
      src = ac.createBufferSource(); src.buffer = buf; src.playbackRate.value = vr;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    } else {
      src = ac.createOscillator();
      const spec = { glass: ["sine", 2600, 0.06, 0.004, 0.12], snap: ["triangle", 1800, 0.035, 0.002, 0.04], thump: ["sine", 120, 0.3, 0.005, 0.3], tap: ["triangle", 900, 0.12, 0.002, 0.09] }[kind] ?? ["sine", 1000, 0.03, 0.002, 0.05];
      src.type = spec[0]; src.frequency.setValueAtTime(spec[1] * vr, t);
      if (kind === "thump") src.frequency.exponentialRampToValueAtTime(48, t + 0.22);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(spec[2], t + spec[3]); g.gain.exponentialRampToValueAtTime(0.0001, t + spec[4]);
    }
    src.connect(g); src.start(t); src.stop(t + 0.7);
    const rec = { src, g };
    blips.add(rec);
    src.onended = () => { blips.delete(rec); try { src.disconnect(); g.disconnect(); } catch {} };
  }
  function silence() { if (snd.nodes) { snd.nodes.wv.speed(0); snd.nodes.cur = 0; } }

  // ------------------------------------------------------------ theme ---
  function applyTheme(th) {
    S.theme = th; S.pal = palette(th);
    if (G3.renderer) {
      const dark = th === "dark", fog = dark ? 0x0e1012 : 0xeef0ec;
      G3.scene.background.setHex(fog); G3.scene.fog.color.setHex(fog);
      G3.renderer.toneMappingExposure = dark ? 1 : 2 ** 0.35;
      if (G3.bloom) G3.bloom.threshold = dark ? 1.0 : 1.25;
      for (const t of S.tiles) {
        t.slab.material = dark ? G3.matDark : G3.matLight;
        t.inkMat.roughness = dark ? 0.92 : 0.5; t.inkMat.emissiveIntensity = dark ? INK_GLOW.dark : INK_GLOW.light;
        t.wetMat.color.setScalar(dark ? 1.5 : 0.3);
      }
      // The Smart Objects carry theme colours: rebuild them on the next frame.
      disposeCell(); disposeStage();
      if (G3.pen) G3.pen.lift = NaN;
      if (G3.bbCanvas) { paintBoard(G3.bbCanvas.getContext("2d"), G3.bbCanvas.width, G3.bbCanvas.height, th); G3.bbTex.needsUpdate = true; }
      setBase(th);
    }
    voiceKind();
    if (S.flatMode === "in" || S.flatMode === "out") paintBB(S.flatMode === "in");
    if (S.lowBB) paintBB(false);
    layerCanvases.forEach((c) => c.remove()); layerCanvases.length = 0; if (S.layersOn) { S.layersOn = false; }
    S.dirty = true;
  }
  function flipTo(th) {
    if (th === S.theme) return;
    if (S.mode2d || !G3.renderer || S.reduce) { cutFade(); later(() => applyTheme(th), 100); return; }
    S.flip?.kill();
    const o = { f: 0 };
    let swapped = false;
    S.flip = gsap.to(o, {
      f: 1, duration: 0.7, ease: "expo.inOut",
      onUpdate: () => {
        const a = o.f < 0.5 ? o.f * Math.PI : (o.f - 1) * Math.PI;
        for (const t of S.tiles) if (t.group) t.group.rotation.x = a;
        if (!swapped && o.f >= 0.5) { swapped = true; applyTheme(th); }
        S.dirty = true;
      },
      onComplete: () => { for (const t of S.tiles) if (t.group) t.group.rotation.x = 0; S.flip = null; S.dirty = true; },
    });
  }

  // ------------------------------------------------------ interaction ---
  const ptr = { id: -1, kind: "", x0: 0, y0: 0, x: 0, y: 0, t0: 0, moved: false, boxEl: null };
  const localXY = (e) => { const r = stageEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function nearScreen(j, x, y, sx, sy, r) { return inkToScreen(j, x, y, PT2) && Math.hypot(PT2[0] - sx, PT2[1] - sy) < r; }
  on(stageEl, "pointerdown", (e) => {
    if (!S.ready || e.button > 0 || e.target.closest("button, input, form, .aimenu, .tip, .sim, .styles, .try")) return;
    const [sx, sy] = localXY(e), P = S.P;
    Object.assign(ptr, { id: e.pointerId, x0: sx, y0: sy, x: sx, y: sy, t0: performance.now(), moved: false, kind: "" });
    if (cellE(P, S.reduce) > 0.5) { ptr.kind = "rot"; S.rot.drag = { x: sx, y: sy }; S.rot.vy = S.rot.vp = 0; S.rot.last = ptr.t0; hideTip(); }
    else if (P >= 0.845 && P < 0.94) {
      const s = S.sim;
      let handle = false, click = false;
      if (S.mode2d) { handle = s.step === 0 && s.handle2d && nearScreen(2, s.handle2d[0], s.handle2d[1], sx, sy, 34); }
      else if (G3.stage) {
        const st = G3.stage;
        if (s.step === 0) { V1.set(0, st.shaft.scale.y + 0.13, 0).applyMatrix4(st.arrow.matrixWorld); projectWorld(V1, PT2); handle = Math.hypot(PT2[0] - sx, PT2[1] - sy) < 34; }
        stageWorld(st.clicker.position, V1); projectWorld(V1, PT2); click = Math.hypot(PT2[0] - sx, PT2[1] - sy) < 46;
      }
      if (handle) { ptr.kind = "arrow"; s.drag = true; }
      else if (click) { simStep(1); return; }
      else return;
    } else if (S.inTry) ptr.kind = e.pointerType === "touch" ? "tap" : "box";
    else if (P >= 0.08 && P < 0.3) ptr.kind = "tap";
    else return;
    try { stageEl.setPointerCapture(e.pointerId); } catch {}
  });
  on(stageEl, "pointermove", (e) => {
    if (e.pointerId !== ptr.id || !ptr.kind) return;
    const [sx, sy] = localXY(e), dx = sx - ptr.x, dy = sy - ptr.y;
    ptr.x = sx; ptr.y = sy;
    if (Math.hypot(sx - ptr.x0, sy - ptr.y0) > 6) ptr.moved = true;
    if (ptr.kind === "rot") {
      const r = S.rot, k = 0.006, now = performance.now(), dtm = Math.max(8, now - r.last);
      r.yaw += dx * k; r.pitch += (e.pointerType === "touch" ? 0 : dy * k);
      r.vy = ((dx * k) / dtm) * 1000; r.vp = e.pointerType === "touch" ? 0 : ((dy * k) / dtm) * 1000; r.last = now; S.dirty = true;
    } else if (ptr.kind === "arrow") dragArrow(sx, sy);
    else if (ptr.kind === "box" && ptr.moved) {
      if (!ptr.boxEl) { ptr.boxEl = document.createElement("div"); ptr.boxEl.className = "boxsel"; el.pins.appendChild(ptr.boxEl); }
      const x = Math.min(sx, ptr.x0), y = Math.min(sy, ptr.y0);
      Object.assign(ptr.boxEl.style, { left: x + "px", top: y + "px", width: Math.abs(sx - ptr.x0) + "px", height: Math.abs(sy - ptr.y0) + "px" });
    }
  });
  const endPtr = (e) => {
    if (e.pointerId !== ptr.id) return;
    const kind = ptr.kind;
    ptr.id = -1; ptr.kind = "";
    if (kind === "rot") { S.rot.drag = null; S.rot.last = performance.now(); if (!ptr.moved) tap3D(ptr.x, ptr.y); }
    else if (kind === "arrow") { S.sim.drag = false; S.dirty = true; }
    else if (kind === "box" && ptr.moved && ptr.boxEl) {
      const x = Math.min(ptr.x, ptr.x0), y = Math.min(ptr.y, ptr.y0), w = Math.abs(ptr.x - ptr.x0), h = Math.abs(ptr.y - ptr.y0);
      ptr.boxEl.remove(); ptr.boxEl = null;
      if (w > 24 && h > 16) {
        const fw = Math.min(Math.max(300, Math.min(w, 460)), S.W - 16);
        boxSay(clamp(x, 8, Math.max(8, S.W - fw - 8)), clamp(y + h + 8, 60, S.H - 60), fw);
        el.sayIn.focus({ preventScroll: true });
      }
    } else if ((kind === "tap" || kind === "box") && !ptr.moved) tapAt(ptr.x, ptr.y);
    if (ptr.boxEl) { ptr.boxEl.remove(); ptr.boxEl = null; }
  };
  on(stageEl, "pointerup", endPtr);
  on(stageEl, "pointercancel", endPtr);
  function tapAt(sx, sy) {
    const d = S.pages[0].d;
    if (S.undone || !d || !screenToInk(0, sx, sy, PT)) return;
    const [lx, ly] = d.inv(PT);
    const part = d.hit.find((p) => p.test(lx, ly));
    if (part) showTip(part); else hideTip();
  }
  /** Tap the 3D cell: a ray finds the part (instance or ribbon range), and the
   * same one-line tip as the drawing pins to where the finger landed. */
  function tap3D(sx, sy) {
    const c = G3.cell;
    if (S.mode2d) { tapAt(sx, sy); return; }
    if (!c) return;
    NDC.set((sx / S.W) * 2 - 1, -(sy / S.H) * 2 + 1);
    RC.setFromCamera(NDC, G3.camera);
    const hit = RC.intersectObject(c.group, true).find((h) => h.object.userData.part);
    if (!hit) { hideTip(); return; }
    const local = c.group.worldToLocal(hit.point.clone());
    const id = c.partAt(hit.object, hit.instanceId ?? hit.faceIndex, local);
    if (!id || !CELL_INFO[id]) { hideTip(); return; }
    const [en, bn, tipText] = CELL_INFO[id];
    showTip({ id, en, bn, tip: tipText, screen: [sx, sy] });
  }
  function dragArrow(sx, sy) {
    const s = S.sim;
    let dx, dy;
    if (S.mode2d) {
      const st = S.lay.stage, ox = st.x0 + 130, gy = st.y1 - 44 - 12;
      if (!screenToInk(2, sx, sy, PT)) return;
      dx = PT[0] - ox; dy = gy - PT[1];
      setSim((Math.hypot(dx, dy) - 40) / 5, Math.atan2(dy, Math.max(0.001, dx)) / DEG, true);
      return;
    }
    const st = G3.stage;
    if (!st) return;
    ballLocal(st, 0, V1); stageWorld(V1, V1);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -V1.z);
    NDC.set((sx / S.W) * 2 - 1, -(sy / S.H) * 2 + 1);
    RC.setFromCamera(NDC, G3.camera);
    if (!RC.ray.intersectPlane(plane, HIT)) return;
    const sc = st.pivot.scale.x || 1;
    dx = (HIT.x - V1.x) / sc; dy = (HIT.y - V1.y) / sc;
    setSim((Math.hypot(dx, dy) - 0.6) / 0.06, Math.atan2(dy, Math.max(0.001, dx)) / DEG, true);
  }
  // Buttons.
  el.presetBtns.forEach((b) => on(b, "click", () => choosePreset(b.dataset.preset)));
  on(el.stop, "click", () => { S.paused = !S.paused; });
  on(el.tryOpen, "click", () => { S.trySheet = true; el.tryOpen.setAttribute("aria-expanded", "true"); later(() => el.presetBtns[0]?.focus({ preventScroll: true }), 50); });
  on($(".try .x"), "click", () => { S.trySheet = false; el.tryOpen.setAttribute("aria-expanded", "false"); });
  on($(".b-cont2"), "click", () => { S.paused = false; });
  on($(".b-undo"), "click", undo);
  const toggleLabels = () => { S.hideLabels = !S.hideLabels; for (const b of [el.lab, el.lab3]) { b.setAttribute("aria-pressed", String(S.hideLabels)); b.textContent = S.hideLabels ? "Show labels" : "Hide labels"; } S.pages[0].ver++; S.dirty = true; };
  on(el.lab, "click", toggleLabels);
  on(el.lab3, "click", toggleLabels);
  on(el.say, "submit", (e) => {
    e.preventDefault();
    const v = el.sayIn.value.trim();
    if (!v) return;
    const k = matchPrompt(v);
    if (k) { choosePreset(k); setText(el.reply, S.lang === "bn" ? `আঁকছি: ${PRESET_NAME[k][1]}` : `Drawing: ${PRESET_NAME[k][0]}`); }
    else setText(el.reply, "This demo has four recorded drawings. In Rupok, your own AI draws what you ask.");
    unboxSay(); el.sayIn.value = "";
  });
  el.styleBtns.forEach((b) => on(b, "click", () => { S.userStyle = true; setStyle(b.dataset.style); }));
  el.menuBtns.forEach((b) => on(b, "click", () => {
    const sc = S.menuId && SCRIPTED[S.menuId];
    if (sc && sc[0] === b.dataset.act) scrollToP(sc[1]);
    else setText(el.menuSay, `Recorded demo: this step shows ${ACT_NAME[sc ? sc[0] : "solve"]}.`);
  }));
  on(el.inU, "input", () => setSim(+el.inU.value, S.sim.th));
  on(el.inTh, "input", () => setSim(S.sim.u, +el.inTh.value));
  on($(".b-next"), "click", () => simStep(1));
  on($(".b-back"), "click", () => simStep(-1));
  on(el.play, "click", playBeat);
  // Keyboard (only while the stage is in view).
  on(document, "keydown", (e) => {
    if (!S.visible || !S.ready) return;
    const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable]");
    if (e.key === "Escape") {
      unboxSay();
      if (DRAW_BEATS.has(S.beat?.[0]) || S.inTry) S.paused = true;
      hideTip();
      return;
    }
    if (typing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && S.inTry) { e.preventDefault(); undo(); return; }
    if (S.P >= 0.845 && S.P < 0.94 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === " " && e.target instanceof Element && e.target.closest("button, a, select, summary")) return;
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); simStep(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); simStep(-1); }
    }
  });
  on(window, "pointermove", (e) => {
    if (S.reduce || e.pointerType === "touch") return;
    const nx = (e.clientX / innerWidth - 0.5) * 2, ny = (e.clientY / innerHeight - 0.5) * 2;
    S.par.tx = nx * 1.5; S.par.ty = -ny * 1.5;
    S.tilt.tx = nx * 6; S.tilt.ty = ny * 6;
  }, { passive: true });
  on(window, "rupok:theme", (e) => { const th = e.detail?.theme; if (th === "dark" || th === "light") flipTo(th); });
  on(window, "rupok:sound", (e) => { if (!e.detail?.on) silence(); });
  on(document, "visibilitychange", () => { updateRunning(); if (document.visibilityState !== "visible") silence(); });

  // ---------------------------------------------- scroll, visibility ---
  const st = ScrollTrigger.create({
    trigger: container, start: "top top", end: "bottom bottom",
    onUpdate: (s) => { S.p = s.progress; },
    ...(!S.reduce && ScrollTrigger.isTouch !== 1 && mq("(pointer: fine)")
      ? { snap: { snapTo: RESTS.map((P) => fromP(P, sP)), duration: { min: 0.3, max: 0.7 }, delay: 0.12, ease: "power2.inOut", directional: true } }
      : {}),
  });
  {
    const r = container.getBoundingClientRect(), span = r.height - innerHeight;
    S.p = span > 0 ? clamp(-r.top / span) : 0;
  }
  function updateRunning() {
    const want = S.visible && document.visibilityState === "visible" && !S.dead;
    if (want && !S.running) { gsap.ticker.add(tick); S.running = true; S.dirty = true; }
    else if (!want && S.running) { gsap.ticker.remove(tick); S.running = false; silence(); }
  }
  const io = new IntersectionObserver(([en]) => { S.visible = en.isIntersecting; updateRunning(); }, { threshold: 0 });
  io.observe(stageEl);
  function resizeAll() {
    if (S.dead) return;
    const orient = measureStage();
    if (orient && S.ready) {
      buildAll();
      disposeCell(); disposeStage();
      if (!S.mode2d && G3.renderer) { disposeTiles(); buildTileGeo(); S.tiles = [0, 1, 2].map(makeTile); }
      else if (S.mode2d) { S.tiles = [0, 1, 2].map(makeTile); layerCanvases.forEach((c) => c.remove()); layerCanvases.length = 0; S.layersOn = false; }
    }
    if (G3.renderer) resizeGL();
    if (S.mode2d) {
      S.fit = null; S.lastC = -1;
      // The layered cell is painted at the stage's pixel size: redo it at the new one.
      layerCanvases.forEach((c) => { c.width = c.height = 0; c.remove(); }); layerCanvases.length = 0; S.layersOn = false; el.layers.classList.remove("on");
    }
    if (S.flatMode === "in" || S.flatMode === "out") paintBB(S.flatMode === "in");
    S.pen.key = null; S.dirty = true;
  }
  let roT = 0;
  const ro = new ResizeObserver(() => { cancelAnimationFrame(roT); roT = requestAnimationFrame(resizeAll); });
  ro.observe(stageEl);

  // ------------------------------------------------------------- boot ---
  measureStage();
  measureUI();
  if (!S.first && toP(S.p, sP) < 0.04) setFlatMode("in");
  else { paintBB(false); el.flat.classList.add("on"); }
  show(el.chip, toP(S.p, sP) < 0.1);
  show(el.chip, toP(S.p, sP) < 0.1);
  (async () => {
    await loadFonts();
    if (S.dead) return;
    measureStage();
    S.fontsAtBuild = document.fonts?.status === "loaded";
    buildAll();
    updateReadouts();
    if (S.tier === "none") toMode2D();
    else {
      try { await initGL(); }
      catch (err) { console.warn("[board] WebGL unavailable, using the 2D board:", err?.message ?? err); toMode2D(); }
    }
    if (S.dead) return;
    S.ready = true; S.dirty = true;
    updateRunning();
    // Fonts that arrive after the first build change the measured layout
    // (line wraps, Bangla মাত্রা height): rebuild the drawings once.
    document.fonts?.ready?.then(() => {
      if (S.dead || S.fontsRebuilt) return;
      S.fontsRebuilt = true;
      if (G3.cell) measureLabs(G3.cell);
      measureUI();
      const w0 = measure(FONT.q, Q_LINES[0]);
      MATRA.clear();
      if (Math.abs(measure(FONT.q, Q_LINES[0]) - w0) > 0.5 || !S.fontsAtBuild) { buildAll(); S.pages.forEach((pg) => pg.ver++); S.dirty = true; }
    });
  })();

  // ----------------------------------------------------------- destroy ---
  function cleanupGL() {
    if (!G3.renderer) return;
    G3.cancelNormal?.();
    disposeCell(); disposeStage(); disposeTiles();
    G3.slabGeo?.dispose(); G3.inkGeo?.dispose();
    G3.matDark?.dispose(); G3.matLight?.dispose();
    G3.envRT?.dispose();
    G3.passes?.forEach((p) => p.dispose?.());
    G3.composer?.dispose();
    G3.bbTex?.dispose();
    for (const k of ["normal", "rough", "contact", "rulerd", "rulerl", "keys"]) TEX[k]?.dispose();
    for (const t of [...Object.values(CELLTEX), ...Object.values(GRID)]) t.dispose();
    // GPU copies only: the solved maps stay cached and re-upload on the next renderer.
    for (const k of Object.keys(EMI)) EMI[k].tex.dispose();
    G3.pen?.dispose();
    if (G3.scene) { G3.scene.environment = null; G3.scene.clear(); }
    G3.renderer.dispose();
    try { G3.renderer.forceContextLoss(); } catch {}
    for (const k of Object.keys(G3)) delete G3[k];
  }
  function destroy() {
    if (S.dead) return;
    S.dead = true;
    if (S.running) gsap.ticker.remove(tick);
    S.running = false;
    st.kill(); io.disconnect(); ro.disconnect(); roUI.disconnect(); cancelAnimationFrame(roT);
    offs.forEach((f) => f()); offs.length = 0;
    timers.forEach((id) => clearTimeout(id)); timers.clear();
    S.flip?.kill();
    if (G3.renderer) cleanupGL();
    if (S.mode2d) disposeTiles();
    if (snd.nodes) { snd.nodes.wv.stop(); snd.nodes = null; }
    blips.forEach(({ src, g }) => { try { src.stop(); } catch {} try { src.disconnect(); g.disconnect(); } catch {} });
    blips.clear();
    // Release the canvases' backing stores now, not whenever the closure is collected.
    for (const c of [...stageEl.querySelectorAll("canvas"), ...layerCanvases]) { c.width = c.height = 0; }
    layerCanvases.length = 0;
    stageEl.remove(); styleEl.remove();
    container.classList.remove("rk-board", "rd", "m2d");
    container.style.height = prevHeight;
  }
  return { destroy };
}
