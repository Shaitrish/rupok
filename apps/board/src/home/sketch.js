// sketch.js: Rupok v2, chapter 05 "It understands what you sketch."
//
// Inside the board, continued. A rough convex-lens ray diagram peels off the
// board stroke by stroke as 3D ribbons, straightens in the air and lands clean
// (Fix this); smart shapes snap on a spring, offline; the visitor draws a shape
// and it snaps; the teacher's own words fill a table.
//
// One file, no build. mount(container, opts) -> { destroy() }.
// Everything visible is a pure function of the scroll progress p, so a remount
// at any scroll position gives the same picture.

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger.js";
import { Timeline, render, tip, drawPen, wobble } from "./ink.js";
import { CHALK } from "./scenes.js";

gsap.registerPlugin(ScrollTrigger);

// ------------------------------------------------------------- constants ---
const MOD = "sketch";
const L_DESK = 800, L_PHONE = 700;           // svh
const NP = 64;                               // points per ribbon
const MAXR = 128;                            // ribbon slots (uniform arrays hold 128)
const USER_SLOTS = 8;
const PAGE_W = 16, PAGE_H = 9;                // world units (1 unit = 10 cm)
// Gutters between pages: wide enough that a rest never shows a slice of the neighbour's writing.
const GUTTER_L = 2.2, GUTTER_P = 3.2;
const PX = 0.01;                             // world units per ink px
const Z_INK = 0.02;                          // ink layer 2 mm above the board
const LIFT = 1.1;                            // Fix this peel height (11 cm: unmistakable parallax at a grazing angle)
const LIFT_LABEL = 0.55;                     // letters lift less: many small ribbons must not read as confetti
const POP = 0.02;                            // smart-shape pop, 2 mm
const CELL_POP = 0.06;                       // S3 cell pop, 6 mm
const WET_MS = 160;                          // fresh ink stays "wet" this long
const BLOOM = 0.18;
const BLOOM_THRESHOLD = 1.25;                // only the mint dot, the pen tip and airborne chalk ever bloom
// Board albedo gain over the map: the lighting is a product shot, the board still reads as #17191c slate.
const BOARD_GAIN = { dark: 1.05, light: 1.08 };
const WALL = { dark: 0x252320, light: 0xe7e2da };
const SPOT_K = { dark: 2.0, light: 0.7 };     // spot intensity per unit distance (decay 1)
const KEY_ELEV = 12 * Math.PI / 180;         // key light 12° above the surface
const REST_PITCH = 6, REST_YAW = 4, PARALLAX = 1.5;
const RESTS = [0.30, 0.65, 0.86];
// Pages along the mural: S1 (Fix this), S2 (smart shapes), Try it, S3 (own words), the exit blank.
const PG_S1 = 0, PG_S2 = 1, PG_TRY = 2, PG_S3 = 3, PG_EXIT = 4;
const INK_PAGES = 4, BOARD_PAGES = 5;
// Scroll map of the chapter (p in 0..1).
const P_S1_INK = 0.065, P_S1_END = 0.34, P_S2 = 0.38, P_MONEY = 0.585, P_S2_END = 0.605, P_TRY = 0.625, P_TRY_END = 0.70, P_S3 = 0.74, P_S3_END = 0.90;

const LIGHT = {
  board: "#f6f7f5", ink: "#1d2125", mint: "#0ca678", coral: "#e03131", sky: "#1c7ed6", sun: "#f08c00", muted: "#6b7480",
  paper: "#f6f7f5", edge: "#1d2125", mint50: "rgba(12,166,120,.14)", sky50: "rgba(28,126,214,.12)",
  coral50: "rgba(224,49,49,.12)", surface: "#e9ecef", line: "#ced4da", onMint: "#ffffff",
};
const PAL_KEYS = ["ink", "mint", "coral", "sky", "sun", "muted", "board", "line"];
const CI = Object.fromEntries(PAL_KEYS.map((k, i) => [k, i]));
// Bangla labels on the board: "Hind Siliguri" 700 at 80 % of the ink colour.
// The ink layer blends in linear light, where a few per cent of colour over the dark slate already reads
// strong: the dark board's washes are lighter than CHALK's so fills look like tinted chalk, not paint.
const PAL = {
  dark: { ...CHALK, bnInk: "rgba(238,240,242,.8)", sky50: "rgba(116,192,252,.055)", coral50: "rgba(255,135,135,.07)", mint50: "rgba(62,230,176,.07)", meet: "rgba(62,230,176,.10)", row: "rgba(62,230,176,.11)", glassK: 0.5 },
  light: { ...LIGHT, bnInk: "rgba(29,33,37,.8)", meet: "rgba(12,166,120,.22)", row: "rgba(12,166,120,.14)", glassK: 1 },
};
const palOf = (theme) => (theme === "dark" ? PAL.dark : PAL.light);

const F_LABEL = (s) => `600 ${s}px Geist, "Inter Variable", Inter, system-ui, sans-serif`;
const F_BN = (s) => `700 ${s}px "Hind Siliguri", "Hind Siliguri", system-ui, sans-serif`;
const F_BN_TITLE = (s) => `700 ${s}px "Hind Siliguri", "Hind Siliguri", serif`;

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bnNum = (s) => String(s).replace(/[0-9]/g, (d) => BN_DIGITS[+d]);

// ------------------------------------------------------------ tiny maths ---
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const inOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const D2R = Math.PI / 180;

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function polyLen(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return L;
}

/** n points evenly spaced along the polyline. */
function resampleUniform(pts, n) {
  if (pts.length === 1) return Array.from({ length: n }, () => [pts[0][0], pts[0][1]]);
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + dist(pts[i - 1], pts[i]));
  const L = c[c.length - 1];
  const out = [];
  let i = 1;
  for (let k = 0; k < n; k++) {
    const d = (L * k) / (n - 1);
    while (i < c.length - 1 && c[i] < d) i++;
    const f = (d - c[i - 1]) / (c[i] - c[i - 1] || 1);
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
  }
  return out;
}

/** n points along a polyline, keeping every original vertex (sharp corners stay sharp). */
function resampleKeep(pts, n) {
  if (pts.length < 2) return resampleUniform(pts, n);
  if (pts.length > n * 0.5) return resampleUniform(pts, n);
  const segs = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) { const l = dist(pts[i - 1], pts[i]); segs.push(l); total += l; }
  const extra = n - pts.length;
  const raw = segs.map((l) => (total ? (l / total) * extra : extra / segs.length));
  const alloc = raw.map(Math.floor);
  let left = extra - alloc.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - alloc[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { alloc[i]++; left--; } });
  const out = [];
  for (let i = 0; i < segs.length; i++) {
    const a = pts[i], b = pts[i + 1];
    out.push([a[0], a[1]]);
    for (let k = 1; k <= alloc[i]; k++) { const f = k / (alloc[i] + 1); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
  }
  const z = pts[pts.length - 1];
  out.push([z[0], z[1]]);
  return out;
}

/** Pack sub-strokes (pen lifts between them) into exactly n points.
 * Returns { pts, starts } where starts[i] = 1 when point i begins a sub-stroke. */
function pack(subs, n = NP) {
  const k = subs.length;
  const lens = subs.map((s) => Math.max(1, polyLen(s)));
  const total = lens.reduce((a, b) => a + b, 0);
  const free = n - 2 * k;
  const raw = lens.map((l) => (l / total) * free);
  const alloc = raw.map(Math.floor);
  let left = free - alloc.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - alloc[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { alloc[i]++; left--; } });
  const pts = [], starts = [];
  subs.forEach((s, i) => {
    const r = resampleKeep(s.length > 1 ? s : [s[0], [s[0][0] + 0.01, s[0][1]]], alloc[i] + 2);
    r.forEach((p, j) => { pts.push(p); starts.push(j === 0 ? 1 : 0); });
  });
  return { pts, starts };
}

/** Split packed points back into sub-strokes. */
function unpack(pts, starts) {
  const out = [];
  pts.forEach((p, i) => { if (starts[i] || !out.length) out.push([]); out[out.length - 1].push(p); });
  return out;
}

const segPts = (x0, y0, x1, y1) => [[x0, y0], [x1, y1]];
const arcPts = (cx, cy, r, a0, a1, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
const quadPts = (a, c, b, n = 24) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; });
const closePoly = (pts) => [...pts, [pts[0][0], pts[0][1]]];
function rrectPts(x, y, w, h, r, n = 8) {
  const out = [];
  const arc = (cx, cy, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (Math.PI / 2) * (i / n); out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  out.push([x + r, y]);
  arc(x + w - r, y + r, -Math.PI / 2);
  arc(x + w - r, y + h - r, 0);
  arc(x + r, y + h - r, Math.PI / 2);
  arc(x + r, y + r, Math.PI);
  out.push([x + r, y]);
  return out;
}
/** A chevron arrowhead with its tip at (x, y) pointing along (dx, dy). */
function headPts(x, y, dx, dy, s = 12, spread = 0.5) {
  const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
  const c = Math.cos(spread), si = Math.sin(spread);
  const bx = -ux, by = -uy;
  return [
    [x + (bx * c - by * si) * s, y + (bx * si + by * c) * s],
    [x, y],
    [x + (bx * c + by * si) * s, y + (-bx * si + by * c) * s],
  ];
}

/** Rough version of packed points: a hand's wobble per sub-stroke plus a custom bend. */
function roughen(pts, starts, { amp = 7, seed = 1, bend = null } = {}) {
  const subs = unpack(pts, starts);
  const out = [];
  let idx = 0;
  subs.forEach((s, si) => {
    const w = wobble(s, amp, seed * 31 + si * 7);
    w.forEach((p, j) => {
      let q = p;
      if (bend) q = bend(p[0], p[1], j / Math.max(1, s.length - 1), si, idx);
      out.push([q[0], q[1]]);
      idx++;
    });
  });
  return out;
}

// --------------------------------------------------------------- Hershey ---
// Roman simplex glyphs (futural.jhf), ASCII 32..126, copied from
// crates/rupok-ink/src/write/font.rs (the vertex count dropped); decoder after
// scripts/demo-hershey.mjs.
//
// Acknowledgements required by the Hershey Fonts licence:
//  - The Hershey Fonts were originally created by Dr. A. V. Hershey while
//    working at the U. S. National Bureau of Standards.
//  - The format of the Font data in this distribution was originally created
//    by James Hurt, Cognition, Inc., 900 Technology Park Drive, Billerica,
//    MA 01821 (mit-eddie!ci-dandelion!hurt).
//
// Format: the first two characters are the left and right bounds; then
// coordinate pairs, each character minus "R" (y grows downwards, baseline
// y = 9, capitals reach -12); " R" lifts the pen.
const FUTURAL = ["JZ","MWRFRT RRYQZR[SZRY","JZNFNM RVFVM","H]SBLb RYBRb RLOZO RKUYU","H\\PBP_ RTBT_ RYIWGTFPFMGKIKKLMMNOOUQWRXSYUYXWZT[P[MZKX","F^[FI[ RNFPHPJOLMMKMIKIIJGLFNFPGSHVHYG[F RWTUUTWTYV[X[ZZ[X[VYTWT","E_\\O\\N[MZMYNXPVUTXRZP[L[JZIYHWHUISJRQNRMSKSIRGPFNGMIMKNNPQUXWZY[[[\\Z\\Y","MWRHQGRFSGSIRKQL","KYVBTDRGPKOPOTPYR]T`Vb","KYNBPDRGTKUPUTTYR]P`Nb","JZRLRX RMOWU RWOMU","E_RIR[ RIR[R","NVSWRXQWRVSWSYQ[","E_IR[R","NVRVQWRXSWRV","G][BIb","H\\QFNGLJKOKRLWNZQ[S[VZXWYRYOXJVGSFQF","H\\NJPISFS[","H\\LKLJMHNGPFTFVGWHXJXLWNUQK[Y[","H\\MFXFRNUNWOXPYSYUXXVZS[P[MZLYKW","H\\UFKTZT RUFU[","H\\WFMFLOMNPMSMVNXPYSYUXXVZS[P[MZLYKW","H\\XIWGTFRFOGMJLOLTMXOZR[S[VZXXYUYTXQVOSNRNOOMQLT","H\\YFO[ RKFYF","H\\PFMGLILKMMONSOVPXRYTYWXYWZT[P[MZLYKWKTLRNPQOUNWMXKXIWGTFPF","H\\XMWPURRSQSNRLPKMKLLINGQFRFUGWIXMXRWWUZR[P[MZLX","NVROQPRQSPRO RRVQWRXSWRV","NVROQPRQSPRO RSWRXQWRVSWSYQ[","F^ZIJRZ[","E_IO[O RIU[U","F^JIZRJ[","I[LKLJMHNGPFTFVGWHXJXLWNVORQRT RRYQZR[SZRY","E`WNVLTKQKOLNMMPMSNUPVSVUUVS RQKOMNPNSOUPV RWKVSVUXVZV\\T]Q]O\\L[JYHWGTFQFNGLHJJILHOHRIUJWLYNZQ[T[WZYYZX RXKWSWUXV","I[RFJ[ RRFZ[ RMTWT","G\\KFK[ RKFTFWGXHYJYLXNWOTP RKPTPWQXRYTYWXYWZT[K[","H]ZKYIWGUFQFOGMILKKNKSLVMXOZQ[U[WZYXZV","G\\KFK[ RKFRFUGWIXKYNYSXVWXUZR[K[","H[LFL[ RLFYF RLPTP RL[Y[","HZLFL[ RLFYF RLPTP","H]ZKYIWGUFQFOGMILKKNKSLVMXOZQ[U[WZYXZVZS RUSZS","G]KFK[ RYFY[ RKPYP","NVRFR[","JZVFVVUYTZR[P[NZMYLVLT","G\\KFK[ RYFKT RPOY[","HYLFL[ RL[X[","F^JFJ[ RJFR[ RZFR[ RZFZ[","G]KFK[ RKFY[ RYFY[","G]PFNGLIKKJNJSKVLXNZP[T[VZXXYVZSZNYKXIVGTFPF","G\\KFK[ RKFTFWGXHYJYMXOWPTQKQ","G]PFNGLIKKJNJSKVLXNZP[T[VZXXYVZSZNYKXIVGTFPF RSWY]","G\\KFK[ RKFTFWGXHYJYLXNWOTPKP RRPY[","H\\YIWGTFPFMGKIKKLMMNOOUQWRXSYUYXWZT[P[MZKX","JZRFR[ RKFYF","G]KFKULXNZQ[S[VZXXYUYF","I[JFR[ RZFR[","F^HFM[ RRFM[ RRFW[ R\\FW[","H\\KFY[ RYFK[","I[JFRPR[ RZFRP","H\\YFK[ RKFYF RK[Y[","KYOBOb RPBPb ROBVB RObVb","KYKFY^","KYTBTb RUBUb RNBUB RNbUb","JZRDJR RRDZR","I[Ib[b","NVSKQMQORPSORNQO","I\\XMX[ RXPVNTMQMONMPLSLUMXOZQ[T[VZXX","H[LFL[ RLPNNPMSMUNWPXSXUWXUZS[P[NZLX","I[XPVNTMQMONMPLSLUMXOZQ[T[VZXX","I\\XFX[ RXPVNTMQMONMPLSLUMXOZQ[T[VZXX","I[LSXSXQWOVNTMQMONMPLSLUMXOZQ[T[VZXX","MYWFUFSGRJR[ ROMVM","I\\XMX]W`VaTbQbOa RXPVNTMQMONMPLSLUMXOZQ[T[VZXX","I\\MFM[ RMQPNRMUMWNXQX[","NVQFRGSFREQF RRMR[","MWRFSGTFSERF RSMS^RaPbNb","IZMFM[ RWMMW RQSX[","NVRFR[","CaGMG[ RGQJNLMOMQNRQR[ RRQUNWMZM\\N]Q][","I\\MMM[ RMQPNRMUMWNXQX[","I\\QMONMPLSLUMXOZQ[T[VZXXYUYSXPVNTMQM","H[LMLb RLPNNPMSMUNWPXSXUWXUZS[P[NZLX","I\\XMXb RXPVNTMQMONMPLSLUMXOZQ[T[VZXX","KXOMO[ ROSPPRNTMWM","J[XPWNTMQMNNMPNRPSUTWUXWXXWZT[Q[NZMX","MYRFRWSZU[W[ ROMVM","I\\MMMWNZP[S[UZXW RXMX[","JZLMR[ RXMR[","G]JMN[ RRMN[ RRMV[ RZMV[","J[MMX[ RXMM[","JZLMR[ RXMR[P_NaLbKb","J[XMM[ RMMXM RM[X[","KYTBRCQDPFPHQJRKSMSOQQ RRCQEQGRISJTLTNSPORSTTVTXSZR[Q]Q_Ra RQSSUSWRYQZP\\P^Q`RaTb","NVRBRb","KYPBRCSDTFTHSJRKQMQOSQ RRCSESGRIQJPLPNQPURQTPVPXQZR[S]S_Ra RSSQUQWRYSZT\\T^S`RaPb","F^IUISJPLONOPPTSVTXTZS[Q RISJQLPNPPQTTVUXUZT[Q[O"];

const HR = 82; // "R"
const GLYPHS = new Map();
// Signs Roman simplex lacks, built from strokes in the same units (maths axis y = 0).
const SYMBOLS = {
  "⊕": () => ({ strokes: [arcPts(13, 0, 8, -Math.PI / 2, Math.PI * 1.5, 28), [[13, -8], [13, 8]], [[5, 0], [21, 0]]], adv: 26 }),
  "·": () => ({ strokes: [arcPts(5, 0, 1.3, 0, Math.PI * 2, 8)], adv: 10 }),
  "∩": () => ({ strokes: [[[5, 9], ...arcPts(12, 1, 7, Math.PI, Math.PI * 2, 16), [19, 9]]], adv: 24 }),
  "≤": () => ({ strokes: [[[20, -9], [4, -2], [20, 5]], [[4, 9], [20, 9]]], adv: 24 }),
};
function glyph(ch) {
  let g = GLYPHS.get(ch);
  if (g) return g;
  if (SYMBOLS[ch]) g = SYMBOLS[ch]();
  else {
    const rec = FUTURAL[ch.charCodeAt(0) - 32] ?? FUTURAL[0];
    const left = rec.charCodeAt(0) - HR, right = rec.charCodeAt(1) - HR;
    const strokes = [];
    let cur = [];
    for (let i = 2; i + 1 < rec.length; i += 2) {
      if (rec[i] === " " && rec[i + 1] === "R") { if (cur.length) strokes.push(cur); cur = []; continue; }
      cur.push([rec.charCodeAt(i) - HR - left, rec.charCodeAt(i + 1) - HR]);
    }
    if (cur.length) strokes.push(cur);
    g = { strokes, adv: right - left };
  }
  GLYPHS.set(ch, g);
  return g;
}
const normText = (s) => s.replace(/…/g, "...").replace(/−/g, "-");

/** Print handwriting (Hershey Roman simplex). Returns one entry per glyph, strokes in ink px. */
function hershey(str, x, base, cap, { align = "left", centers = null, slant = 0 } = {}) {
  const s = cap / 21;
  const chars = [...normText(str)];
  const width = chars.reduce((w, ch) => w + glyph(ch).adv * s, 0);
  let pen = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
  const out = [];
  chars.forEach((ch, i) => {
    const g = glyph(ch);
    const ox = centers ? centers[i] - (g.adv * s) / 2 : pen;
    if (ch !== " " && g.strokes.length) {
      out.push({
        ch,
        cx: ox + (g.adv * s) / 2,
        strokes: g.strokes.map((st) => st.map(([gx, gy]) => [ox + gx * s - (gy - 9) * s * slant, base + (gy - 9) * s])),
      });
    }
    pen += g.adv * s;
  });
  return { glyphs: out, width };
}
/** Densify a polyline so a wobble can bend it. */
function densify(pts, step = 3) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}

// ------------------------------------------------- the Blank Board frame ---
// Copied verbatim from the common contract (C5); every module paints BB with it.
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

// ----------------------------------------------------------------- tiers ---
function detectTier() {
  try {
    const n = navigator, c = n.hardwareConcurrency || 4, m = n.deviceMemory || 8;
    if (n.connection?.saveData || c <= 2 || m <= 2) return "low";
    if (matchMedia("(pointer: coarse)").matches || c <= 4 || m <= 4) return "mid";
  } catch { /* ignore */ }
  return "high";
}

// ----------------------------------------------------- procedural maps ---
// Cached at module scope, so a remount reuses them.
const CACHE = { slate: {}, ghost: {}, rough: {}, grain: null };

function hash2(i, j, s) {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Tileable value noise: x, y in lattice units, periods gx, gy. */
function vnoise(x, y, gx, gy, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = (i, p) => ((i % p) + p) % p;
  const a = hash2(w(ix, gx), w(iy, gy), s), b = hash2(w(ix + 1, gx), w(iy, gy), s);
  const c = hash2(w(ix, gx), w(iy + 1, gy), s), d = hash2(w(ix + 1, gx), w(iy + 1, gy), s);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

/** Slate-grain normal map: fine pits, soft fBm and a directional brush. Filled in idle chunks. */
function slateNormal(size) {
  if (CACHE.slate[size]) return CACHE.slate[size];
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) { data[i * 4] = 128; data[i * 4 + 1] = 128; data[i * 4 + 2] = 255; data[i * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.repeat.set(4, 2.25);
  tex.needsUpdate = true;
  const entry = { tex, ready: false, users: 0 };
  CACHE.slate[size] = entry;
  const hgt = new Float32Array(size * size);
  let row = 0, phase = 0;
  const idle = window.requestIdleCallback ?? ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 16));
  const step = (dl) => {
    const until = performance.now() + Math.max(4, Math.min(10, dl?.timeRemaining?.() ?? 8));
    while (performance.now() < until && phase < 2) {
      for (let r = 0; r < 8 && row < size; r++, row++) {
        const y = row;
        for (let x = 0; x < size; x++) {
          const i = y * size + x;
          if (phase === 0) {
            const nx = x / size, ny = y / size;
            let h = 0.5 * vnoise(nx * 8, ny * 8, 8, 8, 11) + 0.25 * vnoise(nx * 24, ny * 24, 24, 24, 12) + 0.14 * vnoise(nx * 64, ny * 64, 64, 64, 13);
            h += 0.05 * vnoise(nx * 10, ny * 40, 10, 40, 14);         // a faint directional brush
            if (hash2(x, y, 15) > 0.986) h -= 0.55;                   // fine pits
            hgt[i] = h;
          } else {
            const xl = (x - 1 + size) % size, xr = (x + 1) % size, yu = (y - 1 + size) % size, yd = (y + 1) % size;
            const dx = (hgt[y * size + xr] - hgt[y * size + xl]) * 2.2, dy = (hgt[yd * size + x] - hgt[yu * size + x]) * 2.2;
            const l = Math.hypot(dx, dy, 1);
            data[i * 4] = Math.round((-dx / l * 0.5 + 0.5) * 255);
            data[i * 4 + 1] = Math.round((dy / l * 0.5 + 0.5) * 255);
            data[i * 4 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255);
          }
        }
      }
      if (row >= size) { row = 0; phase++; }
    }
    if (phase < 2) idle(step);
    else { tex.needsUpdate = true; entry.ready = true; entry.onReady?.(); }
  };
  idle(step);
  return entry;
}

/** Board colour map: a faint, periodic haze of old wiped chalk (dark) or marker (light), from tileable noise.
 * (Drawn canvas strokes read as a repeating motif under the raking key, so the haze is noise only.) */
function ghostMap(theme) {
  if (CACHE.ghost[theme]) return CACHE.ghost[theme];
  const dark = theme === "dark", S = 256, d = new Uint8Array(S * S * 4);
  const base = dark ? [23, 25, 28] : [246, 247, 245], amp = dark ? 3.2 : -3;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // Broad smears, stretched sideways like duster strokes, plus a little fine dust.
    const sm = vnoise(x / 64, y / 26, 4, 10, dark ? 41 : 42), sm2 = vnoise(x / 23, y / 12, 11, 21, 43), dust = hash2(x, y, 44);
    const h = clamp((sm * 0.7 + sm2 * 0.3 - 0.45) * 2.2, 0, 1);
    const v = h * h * amp + (dust - 0.5) * (dark ? 1.4 : 1);
    const i = (y * S + x) * 4;
    d[i] = clamp(Math.round(base[0] + v), 0, 255); d[i + 1] = clamp(Math.round(base[1] + v), 0, 255); d[i + 2] = clamp(Math.round(base[2] + v), 0, 255); d[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return (CACHE.ghost[theme] = tex);
}

/** Roughness map: soft low-frequency variation only. Any drawn motif shows up in the key's sheen and repeats. */
function roughMap(theme) {
  if (CACHE.rough[theme]) return CACHE.rough[theme];
  const dark = theme === "dark", S = 128, d = new Uint8Array(S * S * 4);
  const base = dark ? 0.84 : 0.26, amp = dark ? 0.05 : 0.04;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = 0.65 * vnoise(x / 32, y / 32, 4, 4, dark ? 31 : 32) + 0.35 * vnoise(x / 11, y / 11, S / 11 | 0 || 1, S / 11 | 0 || 1, 33);
    const v = Math.round(clamp(base + (n - 0.5) * 2 * amp, 0, 1) * 255), i = (y * S + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  const tex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return (CACHE.rough[theme] = tex);
}

/** Small tiling grain for the chalk modulation of light inks. */
function chalkGrain() {
  if (CACHE.grain) return CACHE.grain;
  const S = 128, d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const n = 0.55 * vnoise(x / 4, y / 4, S / 4, S / 4, 21) + 0.45 * hash2(x, y, 22);
    const i = (y * S + x) * 4;
    d[i] = d[i + 1] = d[i + 2] = Math.round(n * 255); d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return (CACHE.grain = t);
}

// ------------------------------------------------------------ recogniser ---
// The try-it box knows four shapes. Thresholds as specified: line (max distance
// from the chord < 6 % of its length), circle (closed, least-squares fit, radial
// RMS < 8 % of r), triangle / rectangle (closed, RDP with eps = 4 % of the
// perimeter, 3 or 4 corners; rectangle angles within 12° of 90°). Anything else
// stays as drawn.
function bbox(P) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of P) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}
function distToSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2, 0, 1) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
function rdp(P, eps) {
  if (P.length < 3) return P.slice();
  let md = 0, mi = 0;
  for (let i = 1; i < P.length - 1; i++) { const d = distToSeg(P[i], P[0], P[P.length - 1]); if (d > md) { md = d; mi = i; } }
  if (md <= eps) return [P[0], P[P.length - 1]];
  const a = rdp(P.slice(0, mi + 1), eps), b = rdp(P.slice(mi), eps);
  return [...a.slice(0, -1), ...b];
}
function fitCircle(P) {
  // Kåsa: minimise sum (x² + y² + D x + E y + F)²
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  const n = P.length;
  for (const [x, y] of P) { const z = x * x + y * y; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z; }
  const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]], B = [-sxz, -syz, -sz];
  const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(A);
  if (Math.abs(d) < 1e-9) return null;
  const col = (k) => A.map((r, i) => r.map((v, j) => (j === k ? B[i] : v)));
  const D = det(col(0)) / d, E = det(col(1)) / d, F = det(col(2)) / d;
  const cx = -D / 2, cy = -E / 2, r2 = cx * cx + cy * cy - F;
  if (r2 <= 0) return null;
  const r = Math.sqrt(r2);
  let e = 0;
  for (const p of P) { const q = Math.hypot(p[0] - cx, p[1] - cy) - r; e += q * q; }
  return { cx, cy, r, rms: Math.sqrt(e / n) };
}
function signedArea(P) {
  let a = 0;
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
const angleAt = (u, v, w) => {
  const a = Math.atan2(u[1] - v[1], u[0] - v[0]), b = Math.atan2(w[1] - v[1], w[0] - v[0]);
  let d = Math.abs(a - b);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d / D2R;
};
function closedCorners(P, eps) {
  let far = 0, fd = 0;
  for (let i = 1; i < P.length; i++) { const d = dist(P[0], P[i]); if (d > fd) { fd = d; far = i; } }
  const a = rdp(P.slice(0, far + 1), eps), b = rdp([...P.slice(far), P[0]], eps);
  let C = [...a.slice(0, -1), ...b.slice(0, -1)];
  // Drop near-duplicates and near-straight vertices until stable.
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    for (let i = 0; i < C.length && C.length > 3; i++) {
      const u = C[(i - 1 + C.length) % C.length], v = C[i], w = C[(i + 1) % C.length];
      if (angleAt(u, v, w) > 155 || dist(u, v) < eps * 0.8) { C.splice(i, 1); changed = true; i--; }
    }
    if (!changed) break;
  }
  return C;
}
/** The closed polygon re-started at the point nearest `p0`, in the user's direction. */
function polyFrom(corners, p0, ccw) {
  let C = corners.slice();
  if (signedArea(C) > 0 !== ccw) C.reverse();
  let best = 0, bd = Infinity, bt = 0;
  for (let i = 0; i < C.length; i++) {
    const a = C[i], b = C[(i + 1) % C.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1;
    const t = clamp(((p0[0] - a[0]) * dx + (p0[1] - a[1]) * dy) / l2, 0, 1);
    const d = Math.hypot(p0[0] - a[0] - dx * t, p0[1] - a[1] - dy * t);
    if (d < bd) { bd = d; best = i; bt = t; }
  }
  const a = C[best], b = C[(best + 1) % C.length];
  const s = [a[0] + (b[0] - a[0]) * bt, a[1] + (b[1] - a[1]) * bt];
  const out = [s];
  for (let k = 1; k <= C.length; k++) out.push(C[(best + k) % C.length]);
  out.push(s);
  return out;
}
function recognise(raw) {
  if (raw.length < 5) return null;
  const P = resampleUniform(raw, 96);
  const len = polyLen(P), bb = bbox(P), diag = Math.hypot(bb.w, bb.h);
  if (diag < 36 || len < 40) return null;
  const a = P[0], b = P[P.length - 1], chord = dist(a, b);
  // Line
  if (chord > 0.6 * diag) {
    let md = 0;
    for (const p of P) md = Math.max(md, distToSeg(p, a, b));
    if (md < 0.06 * chord && len < 1.15 * chord) {
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const snap = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
      if (Math.abs(ang - snap) < 6 * D2R && Math.round(snap / (Math.PI / 4)) % 2 === 0) ang = snap;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, h = chord / 2;
      return { kind: "line", clean: [[mx - Math.cos(ang) * h, my - Math.sin(ang) * h], [mx + Math.cos(ang) * h, my + Math.sin(ang) * h]] };
    }
    return null;
  }
  // Closed shapes
  if (chord > Math.max(0.22 * diag, 20)) return null;
  const ccw = signedArea(P) > 0;
  const c = fitCircle(P);
  // A polygon of straight edges (a pentagon, say) is not a circle: it survives a tight RDP with few vertices.
  const straightEdged = closedCorners(P, 0.015 * len).length <= 6;
  if (c && !straightEdged && c.rms < 0.08 * c.r && len > 2 * Math.PI * c.r * 0.82 && len < 2 * Math.PI * c.r * 1.3) {
    const a0 = Math.atan2(a[1] - c.cy, a[0] - c.cx), dir = ccw ? 1 : -1;
    return { kind: "circle", clean: Array.from({ length: 97 }, (_, i) => { const t = a0 + dir * (i / 96) * Math.PI * 2; return [c.cx + Math.cos(t) * c.r, c.cy + Math.sin(t) * c.r]; }) };
  }
  const C = closedCorners(P, 0.04 * len);
  const per = polyLen(closePoly(C));
  if (per < 0.8 * len || per > 1.22 * len) return null;
  if (C.length === 3) {
    const angs = C.map((v, i) => angleAt(C[(i + 2) % 3], v, C[(i + 1) % 3]));
    if (Math.min(...angs) < 14) return null;
    return { kind: "triangle", clean: polyFrom(C, a, ccw) };
  }
  if (C.length === 4) {
    const angs = C.map((v, i) => angleAt(C[(i + 3) % 4], v, C[(i + 1) % 4]));
    if (angs.some((g) => Math.abs(g - 90) > 12)) return null;
    // Fit a rectangle: mean edge direction (mod 90°), centre, half extents.
    let sx = 0, sy = 0;
    for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4], t = Math.atan2(q[1] - p[1], q[0] - p[0]) * 4; sx += Math.cos(t); sy += Math.sin(t); }
    let th = Math.atan2(sy, sx) / 4;
    if (Math.abs(th) < 8 * D2R) th = 0;
    const cx = C.reduce((s, p) => s + p[0], 0) / 4, cy = C.reduce((s, p) => s + p[1], 0) / 4;
    const ux = Math.cos(th), uy = Math.sin(th), vx = -uy, vy = ux;
    let hw = 0, hh = 0;
    for (const p of C) { hw += Math.abs((p[0] - cx) * ux + (p[1] - cy) * uy) / 4; hh += Math.abs((p[0] - cx) * vx + (p[1] - cy) * vy) / 4; }
    const R = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [cx + ux * hw * i + vx * hh * j, cy + uy * hw * i + vy * hh * j]);
    return { kind: "rectangle", clean: polyFrom(R, a, ccw) };
  }
  return null;
}

// ----------------------------------------------------------------- sound ---
function makeVoice(ac) {
  const out = ac.createGain();
  out.gain.value = 0.8;
  out.connect(ac.destination);
  const buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf; src.loop = true;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  const g = ac.createGain();
  g.gain.value = 0;
  src.connect(bp); bp.connect(g); g.connect(out);
  src.start();
  const nodes = [out, src, bp, g];
  const burst = (freq, q, dur, peak, rate = 1) => {
    const s = ac.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = rate;
    const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q;
    const e = ac.createGain(); const t = ac.currentTime;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(peak, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(e); e.connect(out);
    s.start(t, Math.random() * 0.5, dur + 0.02);
    s.onended = () => { s.disconnect(); f.disconnect(); e.disconnect(); };
  };
  let lastKind = "", lastV = -1;
  return {
    // Called every frame: schedule automation only on a change, so the event list stays short.
    write(speed, kind) {
      const t = ac.currentTime;
      if (kind !== lastKind) {
        lastKind = kind;
        const f = kind === "marker" ? 1600 : kind === "pencil" ? 4000 : 2800, q = kind === "marker" ? 1.4 : kind === "pencil" ? 1.2 : 0.9;
        bp.frequency.setTargetAtTime(f, t, 0.02);
        bp.Q.setTargetAtTime(q, t, 0.02);
      }
      const v = clamp(speed * 0.5, 0, 0.35);
      if (Math.abs(v - lastV) < 0.004) return;
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(v, t, v > lastV ? 0.01 / 3 : 0.06 / 3);
      lastV = v;
    },
    tap(len = 300, dark = true) {
      const r = 1 + (Math.random() - 0.5) * 0.12;
      burst(dark ? 2200 * clamp(500 / (len + 200), 0.6, 1.6) : 1300, 1.8, 0.07, 0.22, r);
    },
    tick() { burst(4200 * (1 + (Math.random() - 0.5) * 0.12), 6, 0.035, 0.3); },
    stop() {
      try { src.stop(); } catch { /* already stopped */ }
      nodes.forEach((n) => n.disconnect());
    },
  };
}

// ------------------------------------------------------------ ink style ---
/** One polyline in the board's hand: chalk (two passes) on the blackboard, marker on the whiteboard. */
function strokePoly(ctx, pts, w, color, chalk, upto = pts.length) {
  if (pts.length < 2 || upto < 2) return;
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < upto; k++) ctx.lineTo(pts[k][0], pts[k][1]);
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  const a = ctx.globalAlpha;
  if (chalk) {
    ctx.globalAlpha = a * 0.35; ctx.lineWidth = w * 1.6; path(); ctx.stroke();
    ctx.globalAlpha = a * 0.9; ctx.lineWidth = w * 0.8; ctx.setLineDash([w * 2.2, w * 0.5]); path(); ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.lineWidth = w; path(); ctx.stroke();
  }
  ctx.globalAlpha = a;
}

let MEASURE = null;
const measureCtx = () => (MEASURE ??= document.createElement("canvas").getContext("2d"));
function textW(font, s) { const g = measureCtx(); g.font = font; return g.measureText(s).width; }

/** Where the মাত্রা (headline) of a Bangla face sits, as a fraction of the size above the baseline. */
const HEADLINE = new Map();
function headlineRatio(fontFn) {
  const key = fontFn(100);
  if (HEADLINE.has(key)) return HEADLINE.get(key);
  const c = document.createElement("canvas"); c.width = 320; c.height = 200;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.font = key; g.fillStyle = "#000"; g.fillText("কখগমন", 10, 150);
  const d = g.getImageData(0, 0, 320, 200).data;
  let best = -1, br = 82;
  for (let y = 20; y < 150; y++) {
    let n = 0;
    for (let x = 0; x < 320; x++) if (d[(y * 320 + x) * 4 + 3] > 128) n++;
    if (n > best) { best = n; br = y; }
  }
  const r = best > 0 ? (150 - br) / 100 : 0.66;
  HEADLINE.set(key, r);
  return r;
}

/** Bangla typeset label: the body is revealed left to right, then each word's headline bar last. */
function bnReveal(str, x, y, size, align, fontFn, color = "ink") {
  return (ctx, p, el, pal) => {
    const font = fontFn(size);
    ctx.font = font;
    const w = ctx.measureText(str).width;
    const left = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
    const hl = y - headlineRatio(fontFn) * size, band = Math.max(1.5, size * 0.085);
    const pb = clamp(p / 0.7, 0, 1), pr = clamp((p - 0.7) / 0.3, 0, 1);
    ctx.fillStyle = pal[color] ?? color;
    ctx.textAlign = "left";
    ctx.save();
    ctx.beginPath();
    ctx.rect(left - 3, y - size * 1.5, (w + 6) * pb, hl - band - (y - size * 1.5));
    ctx.rect(left - 3, hl + band, (w + 6) * pb, y + size * 0.7 - (hl + band));
    ctx.clip();
    ctx.fillText(str, left, y);
    ctx.restore();
    if (pr > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(left - 3, hl - band, (w + 6) * pr, band * 2);
      ctx.clip();
      ctx.fillText(str, left, y);
      ctx.restore();
    }
  };
}

// -------------------------------------------------------- page builders ---
// Each page is a Timeline (ink.js) of rough strokes plus clean "fx" items that
// appear when their ribbon lands. Ribbons carry the rough and clean versions of
// a stroke, 64 points each, for the instanced ribbon mesh.
const fxItem = (t0, dur, draw, tag = null, until = Infinity) => ({ kind: "fx", draw, t0, t1: t0 + Math.max(1, dur), until, tag });

/** Where the pen is in a timeline without allocating: −1 while a stroke or text is being written,
 * else the end time of the last finished one (NaN before the first). tip() is asked only when the pen shows. */
function penEnd(tl, T) {
  let end = NaN;
  const its = tl.items;
  for (let k = 0; k < its.length; k++) {
    const it = its[k];
    if (it.kind !== "stroke" && it.kind !== "text") continue;
    if (T < it.t0) break;
    if (T <= it.t1) return -1;
    end = it.t1;
  }
  return end;
}
class Page {
  constructor(index, ribbons, env) {
    this.index = index;
    this.R = ribbons;        // global ribbon list
    this.env = env;          // { dark: () => bool }
    this.tl = new Timeline();
    this.mine = [];          // ribbon ids of this page
    this.lands = [];
  }
  /** A stroke that will morph. clean: sub-strokes (ink px). */
  ribbon(clean, { rough = null, amp = 6, seed = 1, bend = null, w = 3, c = "ink", rc = "ink", lift = LIFT, fill = null, fillA = 1, label = null } = {}) {
    const cp = pack(clean);
    let rp;
    if (rough) {
      // Same allocation as the clean version, so point i matches point i.
      const counts = unpack(cp.pts, cp.starts).map((s) => s.length);
      const pts = [];
      rough.forEach((s, i) => resampleKeep(s, counts[i]).forEach((p) => pts.push(p)));
      rp = roughen(pts, cp.starts, { amp, seed, bend });
    } else rp = roughen(cp.pts, cp.starts, { amp, seed, bend });
    const id = this.R.length;
    const rec = { id, page: this.index, clean: cp.pts, rough: rp, starts: cp.starts, w, c, rc, lift, fill, fillA, label, tStart: Infinity, dur: 700, kind: "fix", len: polyLen(cp.pts) };
    this.R.push(rec);
    this.mine.push(id);
    return rec;
  }
  /** Write the rough version on the board. */
  write(rec, { speed = 2, gap = 50, sub = 12 } = {}) {
    const subs = unpack(rec.rough, rec.starts);
    subs.forEach((s, i) => this.tl.stroke(s, { w: rec.w * 1.05, c: rec.rc, chalk: this.env.dark(), speed, gap: i === subs.length - 1 ? gap : sub, tag: "r" + rec.id }));
    return this;
  }
  /** Morph a list of ribbons, staggered; the clean versions appear on the canvas as they land. */
  morph(recs, { stagger = 60, dur = 700, kind = "fix", gaps = null } = {}) {
    let t = this.tl.t, last = t;
    recs.forEach((rec, i) => {
      rec.tStart = t;
      rec.dur = dur;
      rec.kind = kind;
      rec.land = t + dur;
      last = Math.max(last, rec.land);
      this.lands.push(rec.land);
      if (typeof rec.fill === "function") {
        const pts = rec.clean, fill = rec.fill;
        this.tl.items.push(fxItem(rec.land, 320, (ctx, p, el, pal) => fill(ctx, pts, pal, p), "c" + rec.id));
      } else if (rec.fill) {
        const pts = rec.clean, fill = rec.fill, fa = rec.fillA;
        this.tl.items.push(fxItem(rec.land, 320, (ctx, p, el, pal) => {
          ctx.globalAlpha = p * fa;
          ctx.fillStyle = pal[fill] ?? fill;
          ctx.beginPath();
          pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
          ctx.closePath();
          ctx.fill();
        }, "c" + rec.id));
      }
      const subs = unpack(rec.clean, rec.starts);
      const lab = rec.label;
      this.tl.items.push(fxItem(rec.land, lab ? 260 : 1, lab
        ? (ctx, p, el, pal) => {
          // the straightened Hershey letter settles into type
          if (p < 1) { ctx.globalAlpha = 1 - p; subs.forEach((s) => strokePoly(ctx, s, rec.w, pal[rec.c], this.env.dark())); }
          ctx.globalAlpha = p;
          ctx.font = lab.font; ctx.fillStyle = pal[lab.color ?? "ink"]; ctx.textAlign = "left";
          ctx.fillText(lab.ch, lab.x, lab.y);
          ctx.globalAlpha = 1;
        }
        : (ctx, p, el, pal) => subs.forEach((s) => strokePoly(ctx, s, rec.w, pal[rec.c], this.env.dark())),
      "c" + rec.id));
      t += gaps ? gaps[i] ?? stagger : stagger;
    });
    this.tl.t = last;
    return this;
  }
  /** Handwriting that stays as written (Hershey Print). */
  hand(str, x, y, cap, { align = "left", c = "ink", w = 2.4, speed = 1.4, seed = 5, amp = 0.9, tag = null } = {}) {
    const { glyphs } = hershey(str, x, y, cap, { align, slant: 0.04 });
    glyphs.forEach((g, gi) => g.strokes.forEach((s, si) => {
      const pts = s.length > 1 ? wobble(densify(s, 4), amp, seed * 13 + gi * 5 + si) : s;
      this.tl.stroke(pts, { w, c, chalk: this.env.dark(), speed, gap: si === g.strokes.length - 1 ? 26 : 8, tag });
    }));
    return this;
  }
  fx(dur, draw, { until = Infinity, tag = null, gap = 0 } = {}) {
    this.tl.items.push(fxItem(this.tl.t, dur, draw, tag, until === Infinity ? Infinity : this.tl.t + until));
    this.tl.t += dur + gap;
    return this;
  }
  wait(ms) { this.tl.wait(ms); return this; }
}

/** Per-letter ribbons for a label: scribbled Hershey letters that straighten and settle into Geist. */
function labelRibbons(pg, str, x, y, size, align, { seed = 1, color = "ink", w = 2.2 } = {}) {
  const font = F_LABEL(size);
  const total = textW(font, str);
  const left = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  const chars = [...str];
  const lefts = [], centers = [];
  let acc = "";
  chars.forEach((ch) => {
    const a = textW(font, acc), b = textW(font, acc + ch);
    lefts.push(left + a); centers.push(left + (a + b) / 2);
    acc += ch;
  });
  const cap = size * 0.7;
  const { glyphs } = hershey(str, 0, y, cap, { centers });
  const r = rng(seed * 977);
  const out = [];
  let gi = 0;
  chars.forEach((ch, i) => {
    if (ch === " ") return;
    const g = glyphs[gi++];
    if (!g) return;
    // Scribbled: each letter shifted, tilted and resized a little, on a drifting baseline.
    const dx = (r() - 0.5) * size * 0.3, dy = (r() - 0.5) * size * 0.32 + Math.sin(i * 0.9 + seed) * size * 0.1;
    const rot = (r() - 0.5) * 0.3, sc = 0.9 + r() * 0.32, cx = g.cx, cy = y - cap / 2;
    const rough = g.strokes.map((s) => densify(s, 2.5).map(([px, py]) => {
      const qx = (px - cx) * sc, qy = (py - cy) * sc;
      return [cx + dx + qx * Math.cos(rot) - qy * Math.sin(rot) - qy * 0.18, cy + dy + qx * Math.sin(rot) + qy * Math.cos(rot)];
    }));
    out.push(pg.ribbon(g.strokes, { rough, amp: size * 0.09, seed: seed * 7 + i, w, c: color, rc: "ink", lift: LIFT_LABEL, label: { ch, x: lefts[i], y, font, color } }));
  });
  return out;
}

// --------------------------------------------------------------- S1 page ---
// Convex lens, f = 200 px: F at 600 / 1000, 2F at 400 / 1200, O at (800, 450).
// Object at u = 300 (between F and 2F), 120 tall. 1/f = 1/v + 1/u (real-is-positive)
// gives v = 600, so the image is at x = 1400; m = -v/u = -2: inverted, 240 tall,
// tip at (1400, 690). Ray 1: parallel, then through F'. Ray 2: through O.
// Ray 3: through F, then parallel. All three meet at (1400, 690).
// 10 ink px = 1 cm, so f = 20 cm, u = 30 cm, v = 60 cm.
const LENS = { axisY: 450, x: 800, f: 200, objX: 500, objH: 120, imgX: 1400, imgH: 240, tip: [1400, 690] };
/** The diagram's tight bounds in design px (landscape), labels included. */
const S1_BOX = { x: 270, y: 196, w: 1260, h: 612 };
const S1_BOX_PORTRAIT = { x: 270, y: 196, w: 1260, h: 760 };
const S1_K = 0.78, S1_AT = [1046, 418];   // landscape placement of the design box centre (900, 502)

/** Image facts for an object distance u (design px), by 1/f = 1/v + 1/u, real-is-positive. */
function lensSolve(u, f = LENS.f) {
  if (Math.abs(u - f) < 0.5) return { kind: "inf", v: Infinity, m: -Infinity };
  const v = (u * f) / (u - f), m = -v / u;
  const kind = v < 0 ? "virtual" : Math.abs(u - 2 * f) < 0.5 ? "same" : u > 2 * f ? "dim" : "mag";
  return { kind, v, m };
}
const LENS_TEXT = {
  dim: ["Image: real, inverted, diminished", "real, inverted, diminished", "প্রতিবিম্ব: বাস্তব, উল্টো, খর্বিত"],
  same: ["Image: real, inverted, same size", "real, inverted, same size", "প্রতিবিম্ব: বাস্তব, উল্টো, সমান আকার"],
  mag: ["Image: real, inverted, magnified", "real, inverted, magnified", "প্রতিবিম্ব: বাস্তব, উল্টো, বিবর্ধিত"],
  inf: ["Image at infinity: the rays leave parallel", "at infinity: rays leave parallel", "প্রতিবিম্ব অসীমে: রশ্মিগুলো সমান্তরাল"],
  virtual: ["Image: virtual, upright, magnified", "virtual, upright, magnified", "প্রতিবিম্ব: অবাস্তব, সোজা, বিবর্ধিত"],
};
const fmtCm = (x) => { if (!isFinite(x)) return "∞"; const r = Math.round(x * 10) / 10; return (r < 0 ? "−" : "") + String(Math.abs(r)); };
const hexA = (hex, a) => {
  const h = hex.replace("#", ""), n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
/** Thick glass: a sky wash that is densest on the optical axis of the lens (the centre). */
function lensGlass(ctx, pts, pal, p) {
  let x0 = Infinity, x1 = -Infinity;
  for (const [x] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  const grd = ctx.createLinearGradient(x0, 0, x1, 0);
  const sky = pal.sky.startsWith("#") ? pal.sky : "#1c7ed6";
  const k = pal.glassK ?? 1;
  grd.addColorStop(0, hexA(sky, 0.03 * k)); grd.addColorStop(0.5, hexA(sky, 0.3 * k)); grd.addColorStop(1, hexA(sky, 0.03 * k));
  ctx.globalAlpha = p;
  ctx.fillStyle = grd;
  ctx.beginPath();
  pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

function buildS1(pg, X, lang) {
  const P = (pts) => pts.map(([x, y]) => X.pt(x, y));
  const kw = Math.max(X.k, 0.8), ks = X.k;
  const bn = lang === "bn";
  const order = [];
  const g = (clean, o) => { const r = pg.ribbon(clean.map(P), { ...o, amp: (o.amp ?? 6) * ks, w: (o.w ?? 3.2) * kw }); order.push(r); return r; };
  const th = Math.asin(210 / 750);
  const lensClean = [
    ...arcPts(1520, 450, 750, Math.PI + th, Math.PI - th, 40),           // left surface, top to bottom
    ...arcPts(80, 450, 750, th, -th, 40).slice(1),                        // right surface, bottom to top
  ];
  const lensRough = [
    ...arcPts(1544, 452, 786, Math.PI + 0.262, Math.PI - 0.262, 40),
    ...arcPts(60, 446, 790, 0.272, -0.276, 40).slice(1),
  ];
  const ax0 = X.portrait ? 330 : 300;
  const axis = g([segPts(ax0, 450, 1480, 450)], { c: "muted", amp: 6, seed: 3, bend: (x, y, u) => [x, y + 14 * ks * Math.sin(Math.PI * u)] });
  const lens = g([lensClean], { rough: [lensRough].map(P), c: "sky", amp: 7, seed: 5, fill: lensGlass, w: 3.4 });
  const plane = g([segPts(800, 228, 800, 672)], { rough: [segPts(804, 236, 795, 664)].map(P), c: "sky", amp: 3, seed: 7, w: 1.8 });
  const ticks = g([400, 600, 1000, 1200].map((x) => segPts(x, 438, x, 462)), {
    rough: [[407, 434, 405, 462], [591, 441, 593, 467], [1006, 436, 1003, 460], [1189, 439, 1192, 469]].map(([a, b, c, d]) => P(segPts(a, b, c, d))),
    c: "ink", amp: 1.5, seed: 9, w: 3,
  });
  pg.write(axis, { speed: 2.4 }).write(lens, { speed: 1.8 }).write(plane, { speed: 2.4 }).write(ticks, { speed: 1.2, sub: 40 });
  const T = (s) => s * X.tk;
  const lensIds = [];
  const L = (str, x, y, align, seed, live = false, size = 24, color = "ink") => {
    const [px, py] = X.pt(x, y);
    const rs = labelRibbons(pg, str, px, py, T(size), align, { seed, color, w: 2.3 * Math.max(X.tk * X.k, 0.8) * (size / 24) });
    rs.forEach((r) => pg.write(r, { speed: 0.9, gap: 6, sub: 6 }));
    order.push(...rs);
    if (live) lensIds.push(...rs.map((r) => r.id));
    return rs;
  };
  // Label sizes in design px (labels grow relative to the drawing on a phone), and where they sit.
  const eff = (24 * X.tk) / X.k, yTick = 470 + eff * 1.25;
  // On Bangla pages the Bangla line leads ("Hind Siliguri" 24) and the English follows small (Geist 18).
  const enS = bn ? 18 : 24, bnS = bn ? 24 : 21, enC = bn ? "bnInk" : "ink", bnC = bn ? "ink" : "bnInk";
  // "O" sits below and left of the optical centre, clear of the lens glass and of ray 2.
  const oPos = X.portrait ? [878, yTick + eff * 0.1] : [770, yTick];
  L("2F", 400, yTick, "center", 11); L("F", 600, yTick, "center", 12); L("F", 1000, yTick, "center", 14); L("2F", 1200, yTick, "center", 15);
  L("O", oPos[0], oPos[1], "center", 13, true);
  pg.wait(120);
  const obj = g([segPts(500, 450, 500, 330), headPts(500, 330, 0, -1, 16)], { rough: [segPts(503, 452, 497, 336), headPts(497, 337, -0.1, -1, 19, 0.66)].map(P), c: "coral", amp: 2.5, seed: 17, w: 4 });
  pg.write(obj, { speed: 1.6 });
  // The object's name: left of the arrow on a wide board; above its tip on a phone (the grip owns the arrow).
  const effS = (s) => (s * X.tk) / X.k;
  const objLab = X.portrait
    ? { x: 500, align: "center", y1: 330 - 26 - effS(bn ? enS : bnS) * 1.12, y2: 330 - 26 }
    : { x: 482, align: "right", y1: 400 - (eff - 24) * 0.8, y2: 400 - (eff - 24) * 0.8 + effS(bn ? 24 : 24) * 1.17 };
  // Bangla first: the typeset বস্তু takes line 1 and the English letters line 2.
  const enObjY = bn ? objLab.y2 : objLab.y1, bnObjY = bn ? objLab.y1 : objLab.y2;
  L("Object", objLab.x, enObjY, objLab.align, 21, true, enS, enC);
  pg.wait(150);
  const ray1 = g([[[500, 330], [800, 330], [1400, 690]], headPts(650, 330, 1, 0, 13), headPts(1100, 510, 600, 360, 13)], {
    rough: [[[500, 331], [652, 327], [803, 335], [1102, 505], [1412, 668]], headPts(648, 329, 1, 0.05, 15, 0.62), headPts(1097, 503, 600, 330, 15, 0.58)].map(P),
    c: "mint", amp: 6, seed: 23, w: 3,
  });
  const ray2 = g([[[500, 330], [1400, 690]], headPts(950, 510, 900, 360, 13)], {
    rough: [[[500, 330], [946, 512], [1384, 707]], headPts(944, 513, 900, 390, 15, 0.6)].map(P),
    c: "mint", amp: 7, seed: 29, w: 3,
  });
  const ray3 = g([[[500, 330], [800, 690], [1400, 690]], headPts(650, 510, 300, 360, 13), headPts(1100, 690, 1, 0, 13)], {
    rough: [[[500, 330], [646, 503], [797, 684], [1105, 697], [1418, 712]], headPts(645, 502, 300, 340, 15, 0.6), headPts(1103, 697, 1, 0.05, 15, 0.62)].map(P),
    c: "mint", amp: 7, seed: 31, w: 3,
  });
  pg.write(ray1, { speed: 2.2 }).write(ray2, { speed: 2.2 }).write(ray3, { speed: 2.2 });
  const img = g([segPts(1400, 450, 1400, 690), headPts(1400, 690, 0, 1, 16)], { rough: [segPts(1396, 448, 1408, 676), headPts(1408, 677, 0.1, 1, 18, 0.7)].map(P), c: "coral", amp: 3, seed: 37, w: 4 });
  pg.write(img, { speed: 1.6 });
  lensIds.push(obj.id, ray1.id, ray2.id, ray3.id, img.id);
  // The image label: one line on a landscape board, two lines (right-aligned) on a phone; one English line in Bangla mode.
  const lineGap = (T(24) * 1.32) / X.k;
  const imgLab = X.portrait
    ? { x: 1470, y: 760, align: "right", lines: bn ? [LENS_TEXT.mag[0]] : ["Image:", LENS_TEXT.mag[1]] }
    : { x: 1382, y: 690 + eff * 1.3, align: "right", lines: [LENS_TEXT.mag[0]] };
  const enGap = (T(enS) * 1.3) / X.k;
  // Line positions: English lines then Bangla (en), or Bangla then English (bn).
  const ib = bn ? [imgLab.x, imgLab.y] : X.portrait ? [imgLab.x, imgLab.y + 2 * lineGap - lineGap * 0.12] : [imgLab.x, imgLab.y + lineGap * 0.95];
  const enY0 = bn ? imgLab.y + (T(bnS) * 1.25) / X.k : imgLab.y;
  imgLab.lines.forEach((ln, i) => L(ln, imgLab.x, enY0 + i * enGap, imgLab.align, 41 + i * 3, true, enS, enC));
  const Tw = pg.tl.t;
  pg.wait(150);
  // Lasso: a dashed mint loop drawn around the sketch, tight to the diagram.
  const box = X.portrait ? S1_BOX_PORTRAIT : S1_BOX;
  const lasso = wobble(rrectPts(box.x, box.y, box.w, box.h, 54, 10), 5, 51).map(([x, y]) => X.pt(x, y));
  const lassoLen = polyLen(lasso);
  const fixAt = { t: 0 }, lassoT0 = pg.tl.t;
  pg.fx(650, (ctx, p, el, pal) => {
    const fade = clamp(1 - (el - (fixAt.t - lassoT0)) / 320, 0, 1);
    if (fade <= 0) return;
    ctx.globalAlpha = fade;
    ctx.strokeStyle = pal.mint;
    ctx.lineWidth = 2.6 * kw;
    ctx.setLineDash([12 * kw, 10 * kw]);
    ctx.lineDashOffset = -el * 0.02;
    ctx.beginPath();
    let acc = 0;
    const lim = lassoLen * clamp(p, 0, 1);
    ctx.moveTo(lasso[0][0], lasso[0][1]);
    for (let i = 1; i < lasso.length && acc < lim; i++) { acc += dist(lasso[i - 1], lasso[i]); ctx.lineTo(lasso[i][0], lasso[i][1]); }
    ctx.stroke();
    ctx.setLineDash([]);
  }, { tag: "lasso" });
  const Tl = pg.tl.t;
  pg.wait(1000);
  const Tm = pg.tl.t;
  fixAt.t = Tm;
  // Fix this sweeps across the drawing left to right, a wave: behind it the clean diagram, under it strokes
  // in the air, ahead of it the rough sketch. Geometry 90 ms apart, letters of one label 22 ms apart.
  const mid = (r) => { let a = 0; for (const q of r.clean) a += q[0]; return a / r.clean.length; };
  const wave = order.map((r, i) => [mid(r) + i * 1e-3, r]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  const gaps = wave.map((r, i) => (wave[i + 1]?.label && r.label ? 22 : 90));
  pg.morph(wave, { stagger: 90, dur: 820, kind: "fix", gaps });
  const Tfix = pg.tl.t + 80;
  pg.tl.t = Tfix;
  // Where the rays meet: a small mint dot (a dot, not a glow).
  const [dx, dy] = X.pt(1400, 690);
  pg.tl.items.push(fxItem(Tfix - 200, 260, (ctx, p, el, pal) => {
    ctx.globalAlpha = p;
    ctx.fillStyle = pal.mint;
    ctx.beginPath(); ctx.arc(dx, dy, 5.5 * kw, 0, Math.PI * 2); ctx.fill();
  }, "dot"));
  const [ox, oy] = X.pt(objLab.x, bnObjY);
  const [ix, iy] = X.pt(ib[0], ib[1]);
  pg.fx(520, bnReveal("বস্তু", ox, oy, T(bnS), objLab.align, F_BN, bnC), { tag: "bnObj" });
  pg.fx(900, bnReveal(LENS_TEXT.mag[2], ix, iy, T(bnS), imgLab.align, F_BN, bnC), { tag: "bnImg" });
  const Tend = pg.tl.t;
  pg.marks = { Tw, Tl, Tm, Tfix, Tend };
  pg.map = [[P_S1_INK, 0], [0.17, Tw], [0.195, Tl], [0.225, Tm], [0.28, Tfix], [0.30, Tend + 600]];
  const bb = [X.pt(box.x, box.y), X.pt(box.x + box.w, box.y + box.h)];
  pg.focus = { s1: { x: bb[0][0], y: bb[0][1], w: bb[1][0] - bb[0][0], h: bb[1][1] - bb[0][1] } };
  pg.lassoBox = pg.focus.s1;
  pg.lens = { ids: lensIds, X, imgLab, lineGap, objLab, enObjY, bnObjY, ib, enY0, enGap, enS, bnS, enC, bnC, bn, eff, yTick, oPos, ax0 };
  pg.end = Tend + 600;
}

// --------------------------------------------------------------- S2 page ---
// Each group is authored in its own rectangle (SRC) and placed on a 3 × 2 grid
// (landscape) or a stacked column (portrait). The lower left stays clear: the
// caption sits there when the camera pulls back to the whole page.
const S2_SRC = {
  adder: { x: 40, y: 88, w: 530, h: 330 },
  line: { x: 40, y: 622, w: 532, h: 140 },
  flow: { x: 628, y: 44, w: 364, h: 492 },
  table: { x: 1070, y: 132, w: 480, h: 256 },
  venn: { x: 596, y: 536, w: 448, h: 312 },
};
const S2_LAND = {
  adder: { x: 56, y: 96, w: 480, h: 300 },
  line: { x: 56, y: 470, w: 480, h: 130 },
  flow: { x: 590, y: 150, w: 430, h: 600 },
  table: { x: 1080, y: 100, w: 470, h: 251 },
  venn: { x: 1080, y: 420, w: 470, h: 327 },
};
const S2_PORTRAIT = {
  adder: { x: 30, y: 60, w: 840, h: 420 },
  line: { x: 40, y: 500, w: 820, h: 190 },
  flow: { x: 30, y: 720, w: 420, h: 560 },
  table: { x: 470, y: 740, w: 410, h: 250 },
  venn: { x: 470, y: 1010, w: 410, h: 290 },
};
// Scroll spans of the groups, in drawing order (the camera visits them in this order).
const S2_SPANS = { adder: [P_S2, 0.43], line: [0.43, 0.465], flow: [0.465, 0.51], table: [0.51, 0.55], venn: [0.55, P_MONEY - 0.008] };
function groupX(name, portrait) {
  const a = S2_SRC[name], b = (portrait ? S2_PORTRAIT : S2_LAND)[name];
  const k = Math.min(b.w / a.w, b.h / a.h, 1.25);
  const ox = b.x + (b.w - a.w * k) / 2, oy = b.y + (b.h - a.h * k) / 2;
  return { pt: (x, y) => [ox + (x - a.x) * k, oy + (y - a.y) * k], k, rect: { x: ox, y: oy, w: a.w * k, h: a.h * k } };
}

function buildS2(pg, portrait, lang, dark) {
  const map = [[P_S2, 0]];
  const focus = [];
  // Coloured outlines a little heavier on the whiteboard, where thin marker lines read pale.
  const cw = (c) => (!dark && (c === "sky" || c === "coral") ? 1.2 : 1);
  const mk = (name) => {
    const G = groupX(name, portrait);
    if (focus.length) focus[focus.length - 1].i1 = pg.tl.items.length;
    const P = (pts) => pts.map(([x, y]) => G.pt(x, y));
    const rib = (clean, o = {}) => pg.ribbon(clean.map(P), { ...o, rough: o.rough?.map(P), amp: (o.amp ?? 5) * G.k, w: (o.w ?? 3) * G.k * cw(o.c), lift: POP, bend: o.bend ? (x, y, u, si) => o.bend(x, y, u, si, G.k) : null });
    const hand = (s, x, y, cap, o = {}) => { const [px, py] = G.pt(x, y); pg.hand(s, px, py, cap * G.k, { ...o, w: (o.w ?? 2.3) * Math.max(G.k, 0.8) }); };
    // The ink waits while the camera moves to this group.
    const [s0, s1] = S2_SPANS[name];
    map.push([s0 + 0.01, pg.tl.t]);
    focus.push({ s: s0, e: s1, rect: G.rect, name, i0: pg.tl.items.length, i1: Infinity });
    return { G, P, rib, hand, s1 };
  };
  const snap = (recs) => { pg.wait(160); pg.morph(recs, { stagger: 40, dur: 600, kind: "snap" }); pg.wait(120); };
  const writeAll = (recs, speed = 2.6) => recs.forEach((r) => pg.write(r, { speed, gap: 36 }));

  // Half adder: XOR gives the sum S = A ⊕ B, AND gives the carry C = A · B.
  {
    const { rib, hand, G, P, s1 } = mk("adder");
    const xorBody = [...quadPts([230, 180], [250, 140], [230, 100], 10), ...quadPts([230, 100], [285, 100], [310, 140], 14).slice(1), ...quadPts([310, 140], [285, 180], [230, 180], 14).slice(1)];
    const andBody = [[232, 230], [270, 230], ...arcPts(270, 270, 40, -Math.PI / 2, Math.PI / 2, 24).slice(1), [232, 310], [232, 230]];
    const wires = [
      rib([segPts(80, 120, 237, 120)], { seed: 61 }),
      rib([segPts(80, 160, 237, 160)], { seed: 62 }),
      rib([[[120, 120], [120, 250], [232, 250]]], { seed: 63 }),
      rib([[[150, 160], [150, 290], [232, 290]]], { seed: 64 }),
    ];
    const gates = [
      rib([xorBody], { seed: 65, amp: 6, c: "sky" }),
      rib([quadPts([218, 100], [238, 140], [218, 180], 12)], { seed: 66, amp: 4, c: "sky" }),
      rib([andBody], { seed: 67, amp: 6, c: "sky" }),
    ];
    const outs = [rib([segPts(310, 140, 352, 140)], { seed: 68 }), rib([segPts(310, 270, 352, 270)], { seed: 69 })];
    const all = [...wires, ...gates, ...outs];
    writeAll(all);
    snap(all);
    const dots = P([[120, 120], [150, 160]]);
    pg.fx(200, (ctx, p, el, pal) => { ctx.fillStyle = pal.ink; dots.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 4.5 * G.k * p, 0, Math.PI * 2); ctx.fill(); }); });
    // The outputs in mint, like their columns in the truth table.
    hand("A", 58, 127, 18); hand("B", 58, 167, 18); hand("S", 360, 147, 18, { c: "mint" }); hand("C", 360, 277, 18, { c: "mint" });
    hand("S = A ⊕ B", 58, 372, 20, { seed: 8 }); hand("C = A · B", 58, 410, 20, { seed: 9 });
    map.push([lerp(S2_SPANS.adder[0], s1, 0.62), pg.tl.t]);
    // Truth table
    const grid = [
      rib([closePoly([[400, 95], [565, 95], [565, 270], [400, 270]])], { seed: 71, amp: 5 }),
      rib([segPts(400, 130, 565, 130)], { seed: 72, bend: (x, y, u, si, k) => [x, y + (u - 0.5) * 9 * k] }),
      rib([segPts(482, 95, 482, 270)], { seed: 73, bend: (x, y, u, si, k) => [x + (u - 0.5) * 10 * k, y] }),
    ];
    writeAll(grid, 2.2);
    snap(grid);
    const cols = [422, 458, 506, 542];
    ["A", "B", "S", "C"].forEach((h, i) => hand(h, cols[i], 121, 16, { align: "center", seed: 20 + i, c: i > 1 ? "mint" : "ink" }));
    [[0, 0, 0, 0], [0, 1, 1, 0], [1, 0, 1, 0], [1, 1, 0, 1]].forEach((row, r) => row.forEach((v, i) => hand(String(v), cols[i], 162 + r * 32, 16, { align: "center", seed: 30 + r * 4 + i, speed: 1.8 })));
    map.push([s1, pg.tl.t]);
    pg.adder = { pt: G.pt, k: G.k, done: pg.tl.t, rect: G.rect, cols };
  }

  // Number line: the solution set of -1 < x ≤ 3.
  {
    const { rib, hand, s1 } = mk("line");
    const xs = [-3, -2, -1, 0, 1, 2, 3].map((v) => 300 + v * 70);
    const axis = rib([segPts(60, 700, 552, 700), headPts(552, 700, 1, 0, 12), headPts(60, 700, -1, 0, 12)], { seed: 101, bend: (x, y, u, si, k) => [x, y + (si === 0 ? Math.sin(u * Math.PI) * 9 * k : 0)] });
    const ticks = rib(xs.map((x) => segPts(x, 690, x, 710)), { seed: 102, amp: 1.5, bend: (x, y, u, si, k) => [x + ((si * 37) % 11 - 5) * k, y + ((si * 13) % 7 - 3) * k] });
    const band = rib([segPts(238, 700, 502, 700)], { c: "mint", rc: "mint", w: 7, seed: 103, amp: 5 });
    const open = rib([arcPts(230, 700, 8, -Math.PI / 2, Math.PI * 1.5, 24)], { c: "mint", rc: "mint", seed: 104, amp: 2.5, w: 3, fill: "board" });
    const shut = rib([arcPts(510, 700, 8, -Math.PI / 2, Math.PI * 1.5, 24)], { c: "mint", rc: "mint", seed: 105, amp: 2.5, w: 3, fill: "mint" });
    const all = [axis, ticks, band, open, shut];
    writeAll(all, 2.2);
    snap(all);
    [-3, -2, -1, 0, 1, 2, 3].forEach((v, i) => hand(String(v), xs[i] - (v < 0 ? 5 : 0), 740, 15, { align: "center", seed: 110 + i, speed: 1.8 }));
    hand("-1 < x ≤ 3", 300, 656, 22, { align: "center", seed: 117 });
    map.push([s1, pg.tl.t]);
  }

  // Flowchart: is n even or odd?
  {
    const { rib, hand, s1 } = mk("flow");
    const shapes = [
      rib([rrectPts(745, 52, 130, 46, 23)], { c: "sky", seed: 81 }),
      rib([closePoly([[742, 137], [895, 137], [878, 183], [725, 183]])], { c: "sky", seed: 82 }),
      rib([closePoly([[810, 225], [930, 280], [810, 335], [690, 280]])], { c: "sun", seed: 83, amp: 6 }),
      rib([closePoly([[635, 387], [745, 387], [745, 433], [635, 433]])], { c: "sky", seed: 84 }),
      rib([closePoly([[875, 387], [985, 387], [985, 433], [875, 433]])], { c: "sky", seed: 85 }),
      rib([rrectPts(745, 482, 130, 46, 23)], { c: "sky", seed: 86 }),
    ];
    const arrow = (line, hx, hy, dx, dy, seed) => rib([line, headPts(hx, hy, dx, dy, 10)], { seed, amp: 3.5, bend: (x, y, u, si, k) => [x + Math.sin(u * 3 + seed) * 3 * k, y] });
    const arrows = [
      arrow(segPts(810, 98, 810, 135), 810, 135, 0, 1, 91),
      arrow(segPts(810, 183, 810, 223), 810, 223, 0, 1, 92),
      arrow(segPts(690, 280, 690, 385), 690, 385, 0, 1, 93),
      arrow(segPts(930, 280, 930, 385), 930, 385, 0, 1, 94),
      arrow([[690, 433], [690, 505], [743, 505]], 743, 505, 1, 0, 95),
      arrow([[930, 433], [930, 505], [877, 505]], 877, 505, -1, 0, 96),
    ];
    const seq = [shapes[0], arrows[0], shapes[1], arrows[1], shapes[2], arrows[2], arrows[3], shapes[3], shapes[4], arrows[4], arrows[5], shapes[5]];
    writeAll(seq, 2.8);
    snap(seq);
    const o = { align: "center", w: 2.1 };
    hand("Start", 810, 81, 15, o); hand("Input n", 810, 166, 15, o); hand("n mod 2 = 0?", 810, 286, 14, o);
    hand("Even", 690, 416, 15, o); hand("Odd", 930, 416, 15, o); hand("End", 810, 511, 15, o);
    hand("Yes", 680, 345, 13, { align: "right", c: "muted" }); hand("No", 940, 345, 13, { c: "muted" });
    map.push([s1, pg.tl.t]);
  }

  // A wobbly 4 × 3 table straightens, then the teacher fills it (SSC chemistry).
  {
    const { rib, hand, G, P, s1 } = mk("table");
    const XS = [1080, 1210, 1320, 1430, 1540], YS = [140, 220, 300, 380];
    const lines = [];
    YS.forEach((y, i) => lines.push(rib([segPts(XS[0], y, XS[4], y)], { seed: 150 + i, amp: 4, bend: (x, yy, u, si, k) => [x + (i % 2 ? 8 : -6) * k * (1 - u), yy + ((u - 0.5) * (i % 2 ? 14 : -11) + Math.sin(Math.PI * u) * (i % 2 ? -7 : 8)) * k] })));
    XS.forEach((x, i) => lines.push(rib([segPts(x, YS[0], x, YS[3])], { seed: 160 + i, amp: 4, bend: (xx, y, u, si, k) => [xx + ((u - 0.5) * (i % 2 ? -12 : 10) + Math.sin(Math.PI * u) * 6) * k, y + (i % 2 ? 7 : -5) * k * u] })));
    writeAll(lines, 3);
    snap(lines);
    const hdr = P([[XS[0], YS[0]], [XS[4], YS[0]], [XS[4], YS[1]], [XS[0], YS[1]]]);
    pg.fx(320, (ctx, p, el, pal) => { ctx.globalAlpha = p; ctx.fillStyle = pal.sky50; ctx.beginPath(); hdr.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill(); });
    map.push([lerp(S2_SPANS.table[0], s1, 0.45), pg.tl.t]);
    const cx = XS.slice(0, 4).map((x, i) => (x + XS[i + 1]) / 2);
    const ho = { align: "center", c: "sky" };
    hand("Element", cx[0], 188, 17, { ...ho, seed: 171 }); hand("Symbol", cx[1], 188, 17, { ...ho, seed: 172 });
    hand("Atomic", cx[2], 174, 17, { ...ho, seed: 173 }); hand("no.", cx[2], 202, 17, { ...ho, seed: 174 });
    hand("Valency", cx[3], 188, 17, { ...ho, seed: 175 });
    [["Sodium", "Na", "11", "1"], ["Chlorine", "Cl", "17", "1"]].forEach((row, r) => row.forEach((v, i) => hand(v, cx[i], 271 + r * 80, 19, { align: "center", seed: 180 + r * 4 + i, speed: 1.6 })));
    map.push([s1, pg.tl.t]);
  }

  // Venn: U = {1, ..., 10}, A = {2, 4, 6, 8}, B = {3, 6, 9}; A ∩ B = {6}.
  {
    const { rib, hand, s1, G } = mk("venn");
    const rect = rib([closePoly([[600, 540], [1040, 540], [1040, 800], [600, 800]])], { seed: 121, amp: 6 });
    // Only A ∩ B is filled (mint, clipped to both circles): the one region the diagram exists to show.
    const [acx, acy] = G.pt(760, 680), [bcx, bcy] = G.pt(880, 680), cr = 100 * G.k;
    const meet = (ctx, pts, pal, p) => {
      ctx.save();
      ctx.beginPath(); ctx.arc(acx, acy, cr, 0, Math.PI * 2); ctx.clip();
      ctx.beginPath(); ctx.arc(bcx, bcy, cr, 0, Math.PI * 2);
      ctx.globalAlpha = p;
      ctx.fillStyle = pal.meet ?? pal.mint50;
      ctx.fill();
      ctx.restore();
    };
    const A = rib([arcPts(760, 680, 100, -Math.PI / 2, Math.PI * 1.5, 48)], { c: "coral", seed: 122, amp: 7 });
    const B = rib([arcPts(880, 680, 100, -Math.PI / 2, Math.PI * 1.5, 48)], { c: "sky", seed: 123, amp: 7, fill: meet });
    writeAll([rect, A, B], 2.4);
    snap([rect, A, B]);
    hand("U", 612, 562, 16, { seed: 124 }); hand("A", 700, 572, 18, { align: "center", c: "coral", seed: 125 }); hand("B", 940, 572, 18, { align: "center", c: "sky", seed: 126 });
    // Every element in its region (checked against both circles in VENN_CHECK).
    VENN_PLACES.forEach(([n, x, y], i) => hand(String(n), x, y + 9, 18, { align: "center", seed: 130 + i, speed: 1.8 }));
    hand("U = {1, 2, ..., 10}", 606, 838, 15, { seed: 141 });
    hand("A ∩ B = {6}", 1040, 838, 15, { align: "right", seed: 142 });
    map.push([s1, pg.tl.t]);
  }
  focus[focus.length - 1].i1 = pg.tl.items.length;
  // The pen lifts away before the money shot: nothing may ever park on "{6}".
  pg.wait(700);
  map.push([P_MONEY, pg.tl.t]);
  pg.map = map;
  pg.focusSeq = focus;
  for (const f of focus) {
    f.items = { items: pg.tl.items.slice(f.i0, f.i1) };
    f.rest = { items: pg.tl.items.filter((_, k) => k < f.i0 || k >= f.i1) };
  }
  // On a phone the S2 rest frames the table and the Venn diagram together: they keep the spotlight.
  { const a = focus.find((f) => f.name === "table"), b = focus.find((f) => f.name === "venn");
    pg.pairFocus = { name: "pair", items: { items: pg.tl.items.slice(a.i0, b.i1) }, rest: { items: pg.tl.items.filter((_, k) => k < a.i0 || k >= b.i1) } }; }
  pg.end = pg.tl.t;
}

/** The try-it page: no script, only the visitor's shapes. The box is DOM. */
function buildTry(pg, portrait) {
  pg.map = [[0, 0]];
  pg.end = 0;
  // (portrait: narrow enough that a phone frame stays inside the page, so no bezel or ledge shows)
  const r = portrait ? { x: 130, y: 200, w: 640, h: 800 } : { x: 600, y: 210, w: 840, h: 470 };
  pg.tryRect = r;
  pg.tryBox = { x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h };
}

const VENN_PLACES = [[2, 715, 640], [4, 700, 700], [8, 735, 745], [6, 820, 680], [3, 925, 650], [9, 915, 725], [1, 632, 772], [5, 1005, 600], [7, 1008, 768], [10, 642, 612]];
// Acceptance check, run once in dev: A only, B only, both, neither.
const VENN_CHECK = VENN_PLACES.every(([n, x, y]) => {
  const inA = Math.hypot(x - 760, y - 680) < 88, outA = Math.hypot(x - 760, y - 680) > 112;
  const inB = Math.hypot(x - 880, y - 680) < 88, outB = Math.hypot(x - 880, y - 680) > 112;
  const a = [2, 4, 6, 8].includes(n), b = [3, 6, 9].includes(n);
  return (a ? inA : outA) && (b ? inB : outB);
});

// --------------------------------------------------------------- S3 page ---
function buildS3(pg, portrait) {
  // An empty table drawn by the magic pen: 2 × 5 with 150 × 110 cells on a wide board, 5 × 2 with
  // 200 × 118 cells on a phone (the same ten cells, standing up, so the digits are big in a tall frame).
  const R = portrait ? 5 : 2, Cn = portrait ? 2 : 5, cw = portrait ? 200 : 150, ch = portrait ? 118 : 110;
  const cx = portrait ? 450 : 800, cy = portrait ? 700 : 470;
  const tw = Cn * cw, th = R * ch, x0 = cx - tw / 2, y0 = cy - th / 2;
  const dark = pg.env.dark();
  for (let r = 0; r <= R; r++) pg.tl.stroke(wobble(densify(segPts(x0, y0 + r * ch, x0 + tw, y0 + r * ch), 12), 0.8, 200 + r), { w: 3, c: "ink", chalk: dark, speed: 1.5, gap: 60 });
  for (let c = 0; c <= Cn; c++) pg.tl.stroke(wobble(densify(segPts(x0 + c * cw, y0, x0 + c * cw, y0 + th), 12), 0.8, 210 + c), { w: 3, c: "ink", chalk: dark, speed: 1.5, gap: 50 });
  const Tgrid = pg.tl.t;
  pg.wait(200);
  // Select it: the same lasso and AI ▾ grammar as Fix this.
  const box = { x: x0 - 34, y: y0 - 34, w: tw + 68, h: th + 68 };
  const lasso = wobble(rrectPts(box.x, box.y, box.w, box.h, 34, 8), 3.5, 77);
  const lassoLen = polyLen(lasso);
  pg.fx(600, (ctx, p, el, pal) => {
    ctx.strokeStyle = pal.mint;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -el * 0.02;
    ctx.beginPath();
    let acc = 0;
    const lim = lassoLen * clamp(p, 0, 1);
    ctx.moveTo(lasso[0][0], lasso[0][1]);
    for (let i = 1; i < lasso.length && acc < lim; i++) { acc += dist(lasso[i - 1], lasso[i]); ctx.lineTo(lasso[i][0], lasso[i][1]); }
    ctx.stroke();
    ctx.setLineDash([]);
  }, { tag: "lasso3" });
  const Tl = pg.tl.t;
  pg.wait(900);
  const Tm = pg.tl.t;
  pg.wait(1500);
  const Tprompt = pg.tl.t;
  const pops = [];
  for (let r = 0; r < R; r++) for (let c = 0; c < Cn; c++) {
    const n = 2 * (Cn * r + c) + 1, s = String(n);
    const adv = [...s].reduce((w, ch) => w + (ch === "1" ? 0.5 : 0.7), 0) * 56;
    const ccx = x0 + cw / 2 + c * cw, ccy = y0 + ch / 2 + r * ch;
    const first = pg.tl.items.length;
    pg.tl.hand(s, ccx - adv / 2 + (s[0] === "1" ? -4 : 6), ccy + 28, 56, { c: "ink", w: 4, speed: 0.95, seed: 300 + n, gap: 30 });
    // The cell pops when the digit's first stroke is down, not before.
    pops.push({ t: pg.tl.items[first].t1, x: ccx, y: ccy });
    pg.tl.t += 140;
  }
  // Chalk flag for the handwritten digits follows the theme.
  pg.tl.items.forEach((it) => { if (it.kind === "stroke") it.chalk = dark; });
  const Tfill = pg.tl.t;
  // The lasso lets go once the table is full.
  const lit = pg.tl.items.find((it) => it.tag === "lasso3");
  lit.until = Tfill + 300;
  pg.pops = pops;
  pg.marks = { Tgrid, Tl, Tm, Tprompt, Tfill };
  pg.map = [[P_S3, 0], [0.765, Tgrid], [0.775, Tl], [0.79, Tm], [0.805, Tprompt], [0.86, Tfill + 700]];
  pg.tableRect = { x: box.x, y: box.y, w: box.w, h: box.h };
  pg.cell = [cw, ch];
  pg.lassoBox = pg.tableRect;
  pg.end = Tfill + 700;
}

/** Piecewise-linear p -> ink time. */
function mapP(map, p) {
  if (p <= map[0][0]) return map[0][1];
  for (let i = 1; i < map.length; i++) {
    if (p <= map[i][0]) { const [p0, t0] = map[i - 1], [p1, t1] = map[i]; return lerp(t0, t1, (p - p0) / (p1 - p0)); }
  }
  return map[map.length - 1][1];
}

/** Largest p at which the page's ink target is at most T: the camera never frames ink that has not started. */
function invMapP(map, T) {
  const n = map.length;
  if (T >= map[n - 1][1]) return Infinity;
  for (let i = n - 1; i >= 1; i--) {
    const [p0, t0] = map[i - 1], [p1, t1] = map[i];
    if (T >= t0) return t1 > t0 ? p0 + ((T - t0) / (t1 - t0)) * (p1 - p0) : p1;
  }
  return map[0][0];
}

/** Build every page for an orientation. */
function buildContent(portrait, lang, dark) {
  const ribbons = [];
  const env = { dark: () => dark };
  const inkW = portrait ? 900 : 1600, inkH = portrait ? 1600 : 900;
  const pages = Array.from({ length: INK_PAGES }, (_, i) => new Page(i, ribbons, env));
  // Portrait: the diagram (design x 270..1530) scaled 0.62 about its own centre, near the top of the page.
  const X1 = portrait
    ? { pt: (x, y) => [450 + (x - 900) * 0.62, 640 + (y - 500) * 0.62], k: 0.62, tk: 1.3, portrait: true }
    // Landscape: the diagram at 0.78 in the upper right of the page, so a rest fills the frame with board
    // (no wall, no bezel) and the caption sits on clean slate in the lower left.
    : { pt: (x, y) => [S1_AT[0] + (x - 900) * S1_K, S1_AT[1] + (y - 502) * S1_K], k: S1_K, tk: 1, portrait: false };
  buildS1(pages[PG_S1], X1, lang);
  buildS2(pages[PG_S2], portrait, lang, dark);
  buildTry(pages[PG_TRY], portrait);
  buildS3(pages[PG_S3], portrait);
  return { pages, ribbons, inkW, inkH, portrait };
}

// ------------------------------------------------------------------ copy ---
const COPY = {
  en: {
    h2: "It understands what you sketch.",
    p: "Fix this redraws a rough sketch clean, in its place. Here, a convex lens: the image lands where the optics put it.",
    alt0: "On the board: an object between F and 2F of a convex lens; the three rays meet beyond 2F, where the image is real, inverted and twice the size.",
    h3a: "Smart shapes, even offline",
    shapes: "Draw a gate, a box, an arrow or a circle by hand: it snaps clean, even with no internet. Logic gates, flowcharts, number lines, tables and Venn diagrams.",
    alt1: "Half adder: S = A ⊕ B, C = A · B. Number line: −1 < x ≤ 3. Venn diagram: A ∩ B = {6}.",
    h3b: "Try it",
    try: "Draw a circle, a triangle, a rectangle or a line here.",
    h3c: "Your own words",
    words: "Or just say it. Type or speak an instruction, like \u201cfill this table with odd numbers\u201d, and it writes the answer in your handwriting.",
    alt3: "The table fills with the odd numbers 1 to 19.",
    demo: "Recorded demo. In Rupok, your own AI does this live.",
    prompt: "fill this table with odd numbers",
    fail: "This demo knows four shapes. Rupok's shape tool knows many more.",
    snapped: { line: "Snapped: a line.", circle: "Snapped: a circle.", triangle: "Snapped: a triangle.", rectangle: "Snapped: a rectangle." },
    undo: "Undo", drawArea: "Drawing area: draw a circle, a triangle, a rectangle or a line",
    fixBtn: "Fix this", roughBtn: "Show the rough sketch", showRough: "Show the rough version", showClean: "Show the clean version", play: "▶ Play",
    menuNote: (s) => `Recorded demo: this step shows Fix this, not ${s}.`,
    menuNote3: (s) => `Recorded demo: this step shows your own words, not ${s}.`,
    drawHere: "Draw here", offline: "Works offline", dragObj: "Drag the object", lensLabel: "Object distance u, in centimetres",
    hideRough: "Show the clean sketch",
    try2F: "Now try 2F", adderHint: "Tap A or B", inA: "Input A", inB: "Input B",
  },
  bn: {
    h2: "যা আঁকেন, বোঝে।",
    p: "Fix this এলোমেলো স্কেচকে জায়গাতেই পরিষ্কার করে আঁকে। এখানে উত্তল লেন্স: প্রতিবিম্ব ঠিক সেখানেই, যেখানে আলো তাকে নিয়ে যায়।",
    alt0: "বোর্ডে: উত্তল লেন্সের F ও 2F-এর মাঝে বস্তু; তিনটি রশ্মি 2F-এর পরে মেলে, প্রতিবিম্ব বাস্তব, উল্টো, দ্বিগুণ বড়।",
    h3a: "স্মার্ট শেপ, ইন্টারনেট ছাড়াও",
    shapes: "হাতে একটা গেট, বাক্স, তীর বা বৃত্ত আঁকুন: ইন্টারনেট ছাড়াও তা পরিষ্কার হয়ে যায়। লজিক গেট, ফ্লোচার্ট, সংখ্যারেখা, টেবিল আর ভেনচিত্র।",
    alt1: "হাফ অ্যাডার: S = A ⊕ B, C = A · B। সংখ্যারেখা: −1 < x ≤ 3। ভেনচিত্র: A ∩ B = {6}।",
    h3b: "নিজে আঁকুন",
    try: "এখানে একটা বৃত্ত, ত্রিভুজ, আয়ত বা রেখা আঁকুন।",
    h3c: "নিজের ভাষায়",
    words: "অথবা শুধু বলুন। লিখে বা মুখে নির্দেশ দিন, যেমন \u201cটেবিলটা বিজোড় সংখ্যা দিয়ে ভরো\u201d, আর উত্তর আপনার হাতের লেখায় চলে আসে।",
    alt3: "টেবিলে বসে ১ থেকে ১৯ পর্যন্ত বিজোড় সংখ্যা।",
    demo: "রেকর্ড করা ডেমো। রূপকে আপনার নিজের AI এটা লাইভ করে।",
    prompt: "এই টেবিলটা বিজোড় সংখ্যা দিয়ে ভরো",
    fail: "এই ডেমো চারটি আকার চেনে। রূপকের শেপ টুল আরও অনেক চেনে।",
    snapped: { line: "ঠিক হলো: রেখা।", circle: "ঠিক হলো: বৃত্ত।", triangle: "ঠিক হলো: ত্রিভুজ।", rectangle: "ঠিক হলো: আয়ত।" },
    undo: "Undo", drawArea: "আঁকার জায়গা: বৃত্ত, ত্রিভুজ, আয়ত বা রেখা আঁকুন",
    fixBtn: "Fix this", roughBtn: "এলোমেলো স্কেচ দেখুন", showRough: "আগের রূপ দেখুন", showClean: "পরিষ্কার রূপ দেখুন", play: "▶ চালান",
    menuNote: (s) => `রেকর্ড করা ডেমো: এই ধাপে Fix this দেখানো হচ্ছে, ${s} নয়।`,
    menuNote3: (s) => `রেকর্ড করা ডেমো: এই ধাপে নিজের ভাষা দেখানো হচ্ছে, ${s} নয়।`,
    drawHere: "এখানে আঁকুন", offline: "অফলাইনেও চলে", dragObj: "বস্তুটি টেনে সরান", lensLabel: "বস্তুর দূরত্ব u, সেন্টিমিটারে",
    hideRough: "পরিষ্কার স্কেচ দেখুন",
    try2F: "এবার 2F-এ রাখুন", adderHint: "A বা B চাপুন", inA: "ইনপুট A", inB: "ইনপুট B",
  },
};
const MENU = ["Solve this", "Convert to maths", "Fix this", "Visualize this", "Make a graph", "Make a diagram", "✎ Your own words"];

const CSS = `
.rk-sketch{position:relative;display:block}
.rk-sketch .stage{position:sticky;top:0;height:100svh;overflow:hidden;contain:strict;background:var(--bg,#0d0f11);color:var(--fg,#eef0f2)}
.rk-sketch canvas.gl,.rk-sketch canvas.flat{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.rk-sketch canvas.gl{opacity:0;transition:opacity .2s linear}
.rk-sketch canvas.gl.on{opacity:1}
.rk-sketch canvas.gl.dip{opacity:0;transition-duration:.1s}
.rk-sketch canvas.flat{opacity:1;transition:opacity .12s linear;transform-origin:50% 50%;will-change:transform}
.rk-sketch canvas.flat.off{opacity:0}
.rk-sketch canvas.flat.framed{border-radius:22px;box-shadow:0 0 0 10px #1b1e22,0 0 0 11px rgba(255,255,255,.07),0 50px 90px -30px rgba(0,0,0,.55)}
.rk-sketch .copy{position:absolute;inset:0;pointer-events:none}
.rk-sketch .scrim{position:absolute;left:0;bottom:0;width:min(100%,780px);height:62svh;background:radial-gradient(120% 100% at 0% 100%,color-mix(in srgb,var(--bg,#0d0f11) 88%,transparent) 0%,color-mix(in srgb,var(--bg,#0d0f11) 62%,transparent) 40%,transparent 74%);opacity:0;transition:opacity .45s ease}
.rk-sketch .scrim.on{opacity:1}
.rk-sketch .scrim.right{left:auto;right:0;background:radial-gradient(120% 100% at 100% 100%,color-mix(in srgb,var(--bg,#0d0f11) 88%,transparent) 0%,color-mix(in srgb,var(--bg,#0d0f11) 62%,transparent) 40%,transparent 74%)}
.rk-sketch .cap.right{left:auto;right:clamp(16px,4.5vw,64px);text-align:right}
.rk-sketch .cap.right p{margin-left:auto}
.rk-sketch .cap{position:absolute;left:clamp(16px,4.5vw,64px);bottom:clamp(20px,7svh,72px);width:min(460px,calc(100% - 32px));opacity:0;visibility:hidden;transform:translate3d(0,12px,0);transition:opacity .45s ease,transform .45s ease,visibility 0s linear .45s}
.rk-sketch .cap.on{opacity:1;visibility:visible;transform:none;transition:opacity .45s ease,transform .45s ease,visibility 0s}
.rk-sketch .cap h2{font-family:var(--font-display);font-weight:650;font-size:clamp(30px,3.9vw,54px);line-height:1.04;letter-spacing:-.02em;font-variation-settings:"opsz" 72;margin:0 0 .32em;color:var(--fg,#eef0f2);text-wrap:balance}
.rk-sketch .cap h3{font-family:var(--font-display);font-weight:620;font-size:clamp(24px,2.6vw,36px);line-height:1.08;letter-spacing:-.015em;font-variation-settings:"opsz" 60;margin:0 0 .35em;color:var(--fg,#eef0f2)}
.rk-sketch .cap .l2{display:block;font-family:"Hind Siliguri",var(--font-display);font-weight:700;font-size:.78em;letter-spacing:0;margin-top:.16em;color:color-mix(in srgb,var(--fg,#eef0f2) 82%,var(--mint,#20c997))}
.rk-sketch .cap .l2:lang(en){font-family:var(--font-display);font-weight:600}
.rk-sketch .cap p{font-family:var(--font-body);font-size:clamp(15px,1.15vw,18px);line-height:1.55;margin:0 0 .55em;color:var(--fg,#eef0f2);max-width:44ch;text-wrap:pretty}
.rk-sketch .cap p.msg{min-height:1.5em;color:var(--mint-ink,#3ee6b0);font-weight:600}
.rk-sketch .cap button,.rk-sketch .ui button{pointer-events:auto}
.rk-sketch .ui{position:absolute;inset:0;pointer-events:none}
.rk-sketch .btn{font:600 14px/1 var(--font-body);color:var(--fg,#eef0f2);background:color-mix(in srgb,var(--bg,#0d0f11) 86%,transparent);border:1px solid var(--line,#2a2f35);border-radius:999px;padding:10px 16px;cursor:pointer;margin:6px 8px 0 0;transition:background-color .2s,border-color .2s,color .2s}
.rk-sketch .btn:hover{border-color:var(--mint,#20c997)}
.rk-sketch .btn.mint,.rk-sketch .btn[aria-pressed="true"]{background:var(--mint,#20c997);color:#04241b;border-color:transparent}
.rk-sketch .btn.pill{font-size:13px;padding:8px 13px;display:inline-flex;gap:8px;align-items:center}
.rk-sketch .btn.pill i{width:14px;height:9px;border-radius:3px;border:1.5px dashed currentColor;opacity:.8}
.rk-sketch :focus-visible{outline:2px solid var(--mint,#20c997);outline-offset:2px}
/* AI ▾: one row of pills over the selection */
.rk-sketch .ai-wrap{position:absolute;left:0;top:0;max-width:calc(100% - 24px);opacity:0;visibility:hidden;transition:opacity .25s ease,visibility 0s linear .25s;pointer-events:auto}
.rk-sketch .ai-wrap.on{opacity:1;visibility:visible;transition:opacity .25s ease,visibility 0s}
.rk-sketch .ai-menu{display:flex;flex-wrap:nowrap;align-items:center;gap:4px;padding:5px;border-radius:999px;overflow-x:auto;scrollbar-width:none;background:color-mix(in srgb,var(--bg,#0d0f11) 86%,transparent);border:1px solid var(--line,#2a2f35);box-shadow:0 22px 44px -22px rgba(0,0,0,.6)}
.rk-sketch .ai-menu::-webkit-scrollbar{display:none}
.rk-sketch .ai-menu .head{flex:none;font:700 13px/1 var(--font-body);padding:9px 12px;border-radius:999px;background:var(--fg,#eef0f2);color:var(--bg,#0d0f11)}
.rk-sketch .ai-menu button{flex:none;white-space:nowrap;font:500 13px/1 var(--font-body);color:var(--fg,#eef0f2);background:transparent;border:1px solid transparent;border-radius:999px;padding:9px 12px;cursor:pointer;opacity:0;transform:translate3d(0,5px,0);transition:transform .35s cubic-bezier(.2,.8,.2,1),opacity .3s ease,background-color .2s,color .2s,border-color .2s}
.rk-sketch .ai-wrap.on .ai-menu button{opacity:1;transform:none}
.rk-sketch .ai-menu button:hover{border-color:var(--line,#2a2f35)}
.rk-sketch .ai-wrap.on .ai-menu button:nth-of-type(2){transition-delay:.03s}.rk-sketch .ai-wrap.on .ai-menu button:nth-of-type(3){transition-delay:.06s}.rk-sketch .ai-wrap.on .ai-menu button:nth-of-type(4){transition-delay:.09s}.rk-sketch .ai-wrap.on .ai-menu button:nth-of-type(5){transition-delay:.12s}.rk-sketch .ai-wrap.on .ai-menu button:nth-of-type(6){transition-delay:.15s}.rk-sketch .ai-wrap.on .ai-menu button:nth-of-type(7){transition-delay:.18s}
.rk-sketch .ai-menu button.lit{background:var(--mint,#20c997);color:#04241b;border-color:transparent;font-weight:600}
.rk-sketch .ai-wrap .note{position:absolute;left:8px;top:calc(100% + 8px);font:500 12.5px/1.35 var(--font-body);color:var(--muted,#8b939e);max-width:420px}
/* Try it: the box is DOM, so it is there the moment the beat starts */
.rk-sketch .trybox{position:absolute;left:0;top:0;width:100px;height:100px;touch-action:none;cursor:crosshair;pointer-events:none;opacity:0;visibility:hidden;transition:opacity .35s ease,visibility 0s linear .35s}
.rk-sketch .trybox.on{opacity:1;visibility:visible;pointer-events:auto;transition:opacity .35s ease,visibility 0s}
.rk-sketch .trybox svg.frame{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.rk-sketch .trybox svg.frame rect{fill:color-mix(in srgb,var(--mint,#20c997) 4%,transparent);stroke:color-mix(in srgb,var(--fg,#eef0f2) 42%,transparent);stroke-width:2;stroke-dasharray:10 9}
.rk-sketch .trybox .ghosts{position:absolute;left:50%;top:45%;width:min(74%,500px);transform:translate(-50%,-50%);color:var(--fg,#eef0f2);opacity:.16;transition:opacity .45s ease}
.rk-sketch .trybox .ghosts svg{display:block;width:100%;height:auto;overflow:visible}
.rk-sketch .trybox .hint{position:absolute;left:0;right:0;top:calc(42% + min(24vw,96px) + 24px);text-align:center;font:600 clamp(16px,1.5vw,20px)/1.2 var(--font-body);color:var(--muted,#8b939e);transition:opacity .45s ease}
.rk-sketch .trybox.used .ghosts,.rk-sketch .trybox.used .hint{opacity:0}
.rk-sketch .trybox .undo{position:absolute;right:12px;top:12px;margin:0;display:none;cursor:pointer}
.rk-sketch .trybox .undo.on{display:inline-block}
/* The live lens */
.rk-sketch .lens-grip{position:absolute;left:0;top:0;width:48px;height:100px;touch-action:none;cursor:ew-resize;pointer-events:none;opacity:0;visibility:hidden;transition:opacity .3s ease,visibility 0s linear .3s;border-radius:24px}
.rk-sketch .lens-grip.on{opacity:1;visibility:visible;pointer-events:auto;transition:opacity .3s ease,visibility 0s}
.rk-sketch .lens-grip::after{content:"";position:absolute;left:50%;bottom:-9px;width:18px;height:18px;margin-left:-9px;border-radius:50%;box-sizing:border-box;border:2.5px solid var(--mint,#20c997);background:color-mix(in srgb,var(--bg,#0d0f11) 50%,transparent);box-shadow:0 0 0 5px color-mix(in srgb,var(--mint,#20c997) 16%,transparent);transition:background-color .2s,transform .2s}
.rk-sketch .lens-grip:hover::after,.rk-sketch .lens-grip.drag::after{background:var(--mint,#20c997);transform:scale(1.12)}
.rk-sketch .lens-hint{position:absolute;left:0;top:0;white-space:nowrap;font:600 12.5px/1 var(--font-body);color:var(--mint-ink,#3ee6b0);opacity:0;visibility:hidden;transition:opacity .3s ease,visibility 0s linear .3s;pointer-events:none}
.rk-sketch .lens-hint.on{opacity:1;visibility:visible;transition:opacity .3s ease,visibility 0s}
.rk-sketch .adder-ui{position:absolute;inset:0;pointer-events:none;opacity:0;visibility:hidden;transition:opacity .35s ease,visibility 0s linear .35s}
.rk-sketch .adder-ui.on{opacity:1;visibility:visible;transition:opacity .35s ease,visibility 0s}
.rk-sketch .adt{position:absolute;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;padding:0;border-radius:50%;border:1.5px solid color-mix(in srgb,var(--fg,#eef0f2) 55%,transparent);background:color-mix(in srgb,var(--bg,#0d0f11) 70%,transparent);color:var(--fg,#eef0f2);font:600 12px/1 var(--font-body);font-variant-numeric:tabular-nums;cursor:pointer;pointer-events:auto;transition:background-color .18s,border-color .18s,color .18s,transform .18s}
.rk-sketch .adt:hover{border-color:var(--mint,#20c997);transform:scale(1.08)}
.rk-sketch .adt[aria-pressed="true"]{background:var(--mint,#20c997);border-color:transparent;color:#04241b}
.rk-sketch .adder-hint{position:absolute;left:0;top:0;white-space:nowrap;font:600 12.5px/1 var(--font-body);color:var(--mint-ink,#3ee6b0);transition:opacity .3s}
.rk-sketch .adder-ui.used .adder-hint{opacity:0}
.rk-sketch .trybox.demo .ghosts{opacity:0}
.rk-sketch .demo-inline{display:none}
.rk-sketch .lens-read{position:absolute;left:0;top:0;font:600 clamp(13px,1.25vw,17px)/1 var(--font-body);font-variant-numeric:tabular-nums;white-space:nowrap;padding:9px 15px;border-radius:999px;border:1px solid var(--line,#2a2f35);background:color-mix(in srgb,var(--bg,#0d0f11) 84%,transparent);color:var(--fg,#eef0f2);opacity:0;visibility:hidden;transition:opacity .35s ease,visibility 0s linear .35s}
.rk-sketch .lens-read.on{opacity:1;visibility:visible;transition:opacity .35s ease,visibility 0s}
.rk-sketch .lens-read b{color:var(--mint-ink,#3ee6b0);font-weight:600}
.rk-sketch .lens-read .sep{color:var(--muted,#8b939e);margin:0 .5em}
/* Works offline */
.rk-sketch .chip-off{position:absolute;right:clamp(16px,2.4vw,28px);top:calc(var(--nav-h,56px) + 44px);display:flex;gap:9px;align-items:center;font:600 13px/1 var(--font-body);padding:8px 14px 8px 10px;border-radius:999px;border:1px solid var(--line,#2a2f35);background:color-mix(in srgb,var(--bg,#0d0f11) 84%,transparent);color:var(--fg,#eef0f2);opacity:0;visibility:hidden;transform:translate3d(0,-4px,0);transition:opacity .35s ease,transform .35s ease,visibility 0s linear .35s}
.rk-sketch .chip-off.on{opacity:1;visibility:visible;transform:none;transition:opacity .35s ease,transform .35s ease,visibility 0s}
.rk-sketch .chip-off svg,.rk-sketch .chip-in svg{width:18px;height:18px;flex:none}
/* Works offline rides in the smart-shapes caption, so it never sits on a drawing. */
.rk-sketch .chip-off{display:none}
.rk-sketch .chip-in{display:inline-flex;gap:8px;align-items:center;font:600 13px/1 var(--font-body);padding:7px 12px 7px 9px;border-radius:999px;border:1px solid var(--line,#2a2f35);background:color-mix(in srgb,var(--bg,#0d0f11) 70%,transparent);margin-bottom:12px;color:var(--fg,#eef0f2)}
.rk-sketch .chip-in svg{color:var(--muted,#8b939e)}
.rk-sketch .prompt-bar{position:absolute;left:0;top:0;display:flex;gap:10px;align-items:center;padding:12px 20px 12px 16px;border-radius:999px;background:color-mix(in srgb,var(--bg,#0d0f11) 86%,transparent);border:1px solid var(--line,#2a2f35);box-shadow:0 22px 44px -22px rgba(0,0,0,.6);font:600 17px/1 var(--font-body);color:var(--fg,#eef0f2);opacity:0;visibility:hidden;transition:opacity .3s ease,visibility 0s linear .3s;white-space:nowrap;max-width:calc(100% - 32px)}
.rk-sketch .prompt-bar.on{opacity:1;visibility:visible;transition:opacity .3s ease,visibility 0s}
.rk-sketch .prompt-bar .pt{display:inline-block;clip-path:inset(0 100% 0 0);overflow:hidden;text-overflow:clip}
.rk-sketch .prompt-bar .via{font-weight:500;font-size:13px;color:var(--muted,#8b939e)}
.rk-sketch.light .prompt-bar,.rk-sketch.light .ai-menu,.rk-sketch.light .lens-read,.rk-sketch.light .chip-off{box-shadow:0 8px 24px -12px rgba(0,0,0,.25)}
.rk-sketch .mic{width:10px;height:10px;border-radius:50%;background:var(--mint,#20c997);display:inline-block;flex:none;animation:rk-sk-pulse 1.2s ease-in-out infinite alternate}
@keyframes rk-sk-pulse{from{transform:scale(1)}to{transform:scale(1.35)}}
@keyframes rk-sk-pulse-o{from{opacity:1}to{opacity:.45}}
.rk-sketch.reduce .mic{animation-name:rk-sk-pulse-o}
.rk-sketch.reduce .cap{transform:none;transition:opacity .2s linear,visibility 0s linear .2s}
.rk-sketch.reduce .cap.on{transition:opacity .2s linear,visibility 0s}
.rk-sketch .demo-label{position:absolute;right:16px;bottom:16px;font:500 12px/1.3 var(--font-body);color:var(--muted,#8b939e);padding:6px 11px;border-radius:999px;border:1px solid var(--line,#2a2f35);background:color-mix(in srgb,var(--bg,#0d0f11) 80%,transparent);opacity:0;visibility:hidden;transition:opacity .4s ease,visibility 0s linear .4s;max-width:min(420px,calc(100% - 32px))}
.rk-sketch .demo-label.on{opacity:1;visibility:visible;transition:opacity .4s ease,visibility 0s}
.rk-sketch .dbg{position:absolute;right:8px;top:8px;font:500 11px/1.4 ui-monospace,monospace;background:rgba(0,0,0,.6);color:#9fe;padding:6px 8px;border-radius:6px;white-space:pre;pointer-events:none}
.rk-sketch .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;margin:0;padding:0}
@media (max-width:760px){
  .rk-sketch .cap{left:16px;right:16px;width:auto;bottom:16px}
  .rk-sketch .cap h2{font-size:clamp(28px,8vw,36px)}
  .rk-sketch .cap h3{font-size:clamp(22px,6.4vw,28px)}
  .rk-sketch .cap p{font-size:15px;line-height:1.5}
  .rk-sketch .scrim{width:100%;height:56svh;background:linear-gradient(to top,color-mix(in srgb,var(--bg,#0d0f11) 86%,transparent) 0%,color-mix(in srgb,var(--bg,#0d0f11) 55%,transparent) 55%,transparent)}
  .rk-sketch .demo-label{display:none}
  .rk-sketch .cap .demo-inline{display:block;font:500 11px/1.35 var(--font-body);color:var(--muted,#8b939e);margin:2px 0 0}
  .rk-sketch .prompt-bar{font-size:15px;padding:10px 14px 10px 12px}
  .rk-sketch .chip-in{font-size:12.5px;margin-bottom:10px}
}
@media (max-width:440px){
  .rk-sketch .prompt-bar .via{display:none}
}
`;

// ----------------------------------------------------------------- mount ---
export function mount(container, opts = {}) {
  const mm = (q) => { try { return matchMedia(q).matches; } catch { return false; } };
  const o = {
    tier: opts.tier ?? detectTier(),
    reduce: opts.reduce ?? mm("(prefers-reduced-motion: reduce)"),
    theme: opts.theme ?? (mm("(prefers-color-scheme: dark)") ? "dark" : "light"),
    lang: opts.lang === "bn" ? "bn" : "en",
    shared: opts.shared ?? { strokes: [], audio: null, soundOn: false },
    seam: opts.seam ?? 40,
    first: !!opts.first,
    last: !!opts.last,
    onReady: opts.onReady,
  };
  const C = COPY[o.lang];
  const debug = /[?&]debug\b/.test(location.search);
  const ELASTIC = gsap.parseEase("elastic.out(1,0.5)");
  const EXPO = gsap.parseEase("expo.inOut");

  const S = {
    alive: true, p: 0, pT: 0, theme: o.theme, dark: o.theme === "dark",
    mode3d: false, ready: false, inView: false, visible: document.visibilityState === "visible", running: false,
    dirty: true, beat: -1, portrait: false, L: L_DESK, sIn: 0, sOut: 1,
    fixK: 0, showRough: false, play: false, playT: 0, playStart: 0,
    drag: null, shapes: [], live: null, shapeVer: 0,
    flip: null, ptr: [0, 0], ptrS: [0, 0], drawing: false, fs: 1, tilt: [0, 0], reducePose: null, renderedOnce: false, so: 1,
    cam: null, camT: null, lastTap: 0, flatOn: true, flatKey: "",
    lensU: 300, lensDrag: null, roughK: 0,
    adder: { a: 0, b: 0 }, adderOn: false, tryTouched: false, demoStart: 0, demoShapes: null, lensHint: 0,
  };
  // Capture/debug only: ?lensu=<cm> starts the live lens at that object distance.
  { const m = /[?&]lensu=(\d+)/.exec(location.search); if (m) S.lensU = clamp(+m[1], 9, 70) * 10; }
  { const m = /[?&]adder=([01])([01])/.exec(location.search); if (m) S.adder = { a: +m[1], b: +m[2] }; }
  const off = [];
  const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); off.push(() => t.removeEventListener(ev, fn, opt)); };

  // ---------------------------------------------------------------- DOM ---
  container.classList.add("rk-sketch");
  if (o.reduce) container.classList.add("reduce");
  const style = document.createElement("style");
  style.textContent = CSS;
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const stage = el("div", "stage");
  const glCanvas = el("canvas", "gl"); glCanvas.setAttribute("aria-hidden", "true");
  const flat = el("canvas", "flat"); flat.setAttribute("aria-hidden", "true");
  const copy = el("div", "copy");
  const ui = el("div", "ui");
  stage.append(glCanvas, flat, copy, ui);
  container.append(style, stage);

  const both = (en, bn) => (o.lang === "bn"
    ? `<span lang="bn">${bn}</span><span class="l2" lang="en">${en}</span>`
    : `<span>${en}</span><span class="l2" lang="bn">${bn}</span>`);
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const L1 = (k) => (o.lang === "bn" ? `<span lang="bn">${esc(COPY.bn[k])}</span>` : esc(COPY.en[k]));
  const scrim = el("div", "scrim"), scrimR = el("div", "scrim right");
  const caps = [
    el("section", "cap", `<h2>${both(COPY.en.h2, COPY.bn.h2)}</h2><p>${L1("p")}</p><p class="sr">${L1("alt0")}</p><div class="rm rm0"></div>`),
    el("section", "cap", `<span class="chip-in"></span><h3>${both(COPY.en.h3a, COPY.bn.h3a)}</h3><p>${L1("shapes")}</p><p class="sr">${L1("alt1")}</p><div class="rm rm1"></div>`),
    el("section", "cap", `<h3>${both(COPY.en.h3b, COPY.bn.h3b)}</h3><p>${L1("try")}</p><p class="msg" aria-live="polite"></p>`),
    el("section", "cap", `<h3>${both(COPY.en.h3c, COPY.bn.h3c)}</h3><p>${L1("words")}</p><p class="sr">${L1("alt3")}</p><div class="rm rm3"></div>`),
    // The smart-shapes caption again, on the right, while the camera is on the left of the page.
    el("section", "cap right", `<span class="chip-in"></span><h3>${both(COPY.en.h3a, COPY.bn.h3a)}</h3><p>${L1("shapes")}</p>`),
  ];
  caps[4].setAttribute("aria-hidden", "true");
  copy.append(scrim, scrimR, ...caps);
  const msg = caps[2].querySelector(".msg");
  const T1 = (k) => (o.lang === "bn" ? `<span lang="bn">${C[k]}</span>` : C[k]);

  // AI ▾ menu (DOM, one row over the selection, keyboard reachable)
  const menuWrap = el("div", "ai-wrap");
  const menu = el("div", "ai-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "AI");
  menu.append(el("div", "head", "AI ▾"));
  const menuNote = el("div", "note");
  menuNote.setAttribute("aria-live", "polite");
  const menuBtns = MENU.map((label) => {
    const b = el("button", "", label);
    b.type = "button";
    b.setAttribute("role", "menuitem");
    b.tabIndex = -1;
    menu.append(b);
    return b;
  });
  menuWrap.append(menu, menuNote);
  const fixBtnMenu = menuBtns[2], ownBtnMenu = menuBtns[6];

  // Try it: a dashed box with the four shapes it knows, ghosted.
  const trybox = el("div", "trybox", `<svg class="frame" aria-hidden="true"><rect x="0" y="0" width="100%" height="100%" rx="18" ry="18"/></svg>
<div class="ghosts" aria-hidden="true"><svg viewBox="0 0 540 130" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="62" cy="65" r="56"/><path d="M162 121 L222 9 L282 121 Z"/><rect x="322" y="17" width="104" height="96"/><path d="M466 117 L534 13"/></svg></div>
<div class="hint">${T1("drawHere")}</div>`);
  trybox.setAttribute("role", "img");
  trybox.setAttribute("aria-label", C.drawArea);
  const undoBtn = el("button", "btn pill undo", C.undo);
  undoBtn.type = "button";
  trybox.append(undoBtn);

  // The live lens: a grip on the object and a readout.
  const grip = el("div", "lens-grip");
  const lensHint = el("div", "lens-hint", `${T1("dragObj")} ↔`);
  lensHint.setAttribute("aria-hidden", "true");
  grip.setAttribute("role", "slider");
  grip.setAttribute("aria-label", C.lensLabel);
  grip.setAttribute("aria-valuemin", "9");
  grip.setAttribute("aria-valuemax", "70");
  grip.setAttribute("aria-valuenow", "30");
  grip.tabIndex = -1;
  const lensRead = el("div", "lens-read");
  lensRead.setAttribute("aria-live", "polite");

  const chipOff = el("div", "chip-off", `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><path d="M1.5 9a15 15 0 0 1 21 0" opacity=".55"/><circle cx="12" cy="19.5" r="1.2" fill="currentColor" stroke="none"/><path d="M3 3l18 18" stroke-width="2.2"/></svg><span>${T1("offline")}</span>`);

  // On a phone the chip rides in the caption, clear of the drawing.
  caps[1].querySelector(".chip-in").innerHTML = chipOff.innerHTML;
  caps[4].querySelector(".chip-in").innerHTML = chipOff.innerHTML;
  if (!o.reduce) trybox.classList.add("demo");
  const prompt = el("div", "prompt-bar", `<i class="mic"></i><span class="pt"${o.lang === "bn" ? ' lang="bn"' : ""}>${C.prompt}</span><span class="via">${o.lang === "bn" ? "লেখা বা বলা" : "typed or spoken"}</span>`);
  const promptText = prompt.querySelector(".pt");
  const demo = el("div", "demo-label", o.lang === "bn" ? `<span lang="bn">${C.demo}</span>` : C.demo);
  // The live half adder: two switches pinned to the A and B inputs, and a hint.
  const adderUI = el("div", "adder-ui");
  const adderBtns = ["a", "b"].map((k) => {
    const b = el("button", "adt", String(S.adder[k]));
    b.type = "button";
    b.setAttribute("aria-pressed", String(!!S.adder[k]));
    b.setAttribute("aria-label", k === "a" ? C.inA : C.inB);
    b.tabIndex = -1;
    adderUI.append(b);
    return b;
  });
  const adderHint = el("div", "adder-hint", T1("adderHint"));
  adderUI.append(adderHint);
  ui.append(trybox, grip, lensHint, lensRead, menuWrap, prompt, chipOff, demo, adderUI);
  for (const k of [0, 3]) { const d = el("p", "demo-inline", o.lang === "bn" ? `<span lang="bn">${C.demo}</span>` : C.demo); caps[k].append(d); }
  let dbg = null;
  if (debug) { dbg = el("div", "dbg"); ui.append(dbg); }
  if (o.theme === "light") container.classList.add("light");

  // "Show the rough sketch": a toggle in the S1 caption (also the reduced-motion Fix this button).
  const roughPill = el("button", "btn pill", `<i></i>${T1("roughBtn")}`);
  roughPill.type = "button";
  roughPill.setAttribute("aria-pressed", "false");
  if (!o.reduce) caps[0].querySelector(".rm0").append(roughPill);

  // Reduced-motion controls
  let rmFix = null, rmRough = null, rmPlay = null;
  if (o.reduce) {
    rmFix = el("button", "btn mint", C.fixBtn); rmFix.type = "button";
    caps[0].querySelector(".rm0").append(rmFix);
    rmRough = el("button", "btn", C.showRough); rmRough.type = "button";
    caps[1].querySelector(".rm1").append(rmRough);
    rmPlay = el("button", "btn", C.play); rmPlay.type = "button";
    caps[3].querySelector(".rm3").append(rmPlay);
  }

  // ------------------------------------------------------------ geometry ---
  // The stage size is measured on mount and on resize only: no layout reads in the tick.
  const measure = () => { S.W = stage.clientWidth || innerWidth; S.H = stage.clientHeight || innerHeight; };
  const vh = () => S.H;
  const vw = () => S.W;
  measure();
  function setLength() {
    S.L = Math.round((phoneMQ() ? L_PHONE : L_DESK) * (opts.pace ?? 1));
    container.style.height = `${S.L}svh`;
    const s = o.seam / (S.L - 100);
    S.sIn = o.first ? 0 : s;
    S.sOut = o.last ? 1 : 1 - s;
  }
  function phoneMQ() { return mm("(max-width: 760px)"); }
  setLength();

  // ------------------------------------------------------------- content ---
  let content = null, USER_BASE = 0;
  const pagesRT = [];
  const texSize = () => {
    // The 2D fallback (tier none) shows the page canvas near 1:1 on a laptop: 800 px read as blur there.
    const [w, h] = o.tier === "high" ? [1600, 900] : o.tier === "mid" || o.tier === "none" ? [1200, 675] : [800, 450];
    return S.portrait ? [h, w] : [w, h];
  };
  function buildAll() {
    content = buildContent(S.portrait, o.lang, S.dark);
    // The shader's uniform arrays hold MAXR slots: content plus the visitor's shapes must fit.
    if (content.ribbons.length + USER_SLOTS > MAXR) throw new Error(`${MOD}: ${content.ribbons.length} ribbons exceed ${MAXR - USER_SLOTS}`);
    USER_BASE = content.ribbons.length;
    const lasso = content.pages[PG_S1].tl.items.find((it) => it.tag === "lasso");
    if (lasso) lasso.until = content.pages[PG_S1].marks.Tm + 420;
    const [tw, th] = texSize();
    const wetW = S.portrait ? 180 : 320, wetH = S.portrait ? 320 : 180;
    for (let i = 0; i < INK_PAGES; i++) {
      let rt = pagesRT[i];
      if (!rt) {
        rt = pagesRT[i] = { canvas: document.createElement("canvas"), wet: document.createElement("canvas"), tmp: null, inkT: 0, prevT: 0, sig: "", wetSig: "", tex: null, wetTex: null };
        rt.ctx = rt.canvas.getContext("2d");
        rt.wctx = rt.wet.getContext("2d");
      }
      if (rt.canvas.width !== tw || rt.canvas.height !== th) { rt.canvas.width = tw; rt.canvas.height = th; rt.tmp = null; }
      if (rt.wet.width !== wetW) { rt.wet.width = wetW; rt.wet.height = wetH; }
      rt.sc = tw / content.inkW;
      rt.wsc = wetW / content.inkW;
      rt.sig = "";
      rt.wetSig = "";
      rt.inkT = rt.prevT = inkTarget(i);
    }
  }

  function inkTarget(i) {
    const pg = content.pages[i];
    if (o.reduce) {
      if (i === PG_S3 && S.play) return S.playT;
      return pg.end;
    }
    return mapP(pg.map, S.pT);
  }
  /** How much of the clean S1 shows: the reduced-motion Fix this, or the "Show the rough sketch" toggle. */
  const fixAmt = () => (o.reduce ? S.fixK : 1 - S.roughK);
  function pageMode(i) {
    if (i === PG_S1) {
      const k = fixAmt();
      if (!o.reduce && k >= 1) return "normal";
      return k <= 0 ? "rough" : k >= 1 ? "clean" : "xfade";
    }
    if (i === PG_S2 && o.reduce) return S.showRough ? "rough" : "normal";
    return "normal";
  }
  /** The live lens is on once the visitor has moved the object. */
  const lensLive = () => S.lensU !== 300 || !!S.lensDrag;
  function hiddenFor(i, mode) {
    const pg = content.pages[i], T = pagesRT[i].inkT, H = new Set();
    for (const id of pg.mine) {
      const r = content.ribbons[id];
      if (mode === "rough") H.add("c" + id);
      else if (mode === "clean") H.add("r" + id);
      else if (T >= r.tStart) H.add("r" + id);
      if (S.drag && S.drag.id === id) H.add("c" + id);
    }
    if (mode === "rough") { H.add("bnObj"); H.add("bnImg"); H.add("dot"); }
    if (mode !== "normal") H.add("lasso");
    if (i === PG_S1 && mode !== "rough" && lensLive()) {
      for (const id of pg.lens.ids) H.add("c" + id);
      H.add("bnObj"); H.add("bnImg"); H.add("dot");
    }
    return H;
  }
  function pageSig(i) {
    const pg = content.pages[i], rt = pagesRT[i], T = rt.inkT;
    let n = 0, active = false;
    for (const it of pg.tl.items) {
      if (T >= it.t0) {
        n++;
        if (T < it.t1 || (it.kind === "fx" && it.until !== Infinity && T <= it.until)) active = true;
      }
    }
    const pe = penEnd(pg.tl, T);
    if (pe < 0 || T - pe < 420) active = true;   // the pen lifts away over 320 ms
    if (i === PG_S1 && pg.marks && T >= pg.marks.Tm && T <= pg.marks.Tfix + 1300) active = true;   // the rough ghost fades
    const mode = pageMode(i);
    const cur = i === Math.round(S.cam?.page ?? 0) ? "c" : "";
    let extra = "";
    if (i === PG_S2) { const f = mode === "normal" ? s2Focus() : null; extra = (f ? f.f.name + f.k.toFixed(3) : "-") + (S.adderOn ? `A${S.adder.a}${S.adder.b}` : ""); }
    if (i === PG_TRY && tryDemoOn()) extra = "d" + S.demoF;
    return `${S.theme}|${mode}|${mode === "xfade" ? fixAmt().toFixed(3) : ""}|${S.drag?.id ?? ""}|${i === PG_TRY ? S.shapeVer : ""}|${i === PG_S1 ? S.lensU + (lensLive() ? "L" : "") : ""}|${active ? "a" + T.toFixed(1) : "n" + n}|${cur}|${extra}`;
  }

  /** S2 spotlight: while the camera frames one group, the others step back (0 = all equal, 1 = full spotlight). */
  function s2Focus() {
    const pg = content.pages[PG_S2];
    if (o.reduce || !pg.focusSeq) return null;
    const pc = camP(S.pT);
    if (pc < P_S2 || (pc > P_MONEY + 0.02 && !isPhone())) return null;
    if (isPhone() && pc >= S2_SPANS.venn[1] - 0.002) return { f: pg.pairFocus, k: 1 };
    const f = pg.focusSeq.find((g) => pc < g.e + 0.006) ?? pg.focusSeq[pg.focusSeq.length - 1];
    const k = sstep(f.s, f.s + 0.01, pc) * (1 - sstep(P_MONEY - 0.007, P_MONEY + 0.006, pc));
    return k > 0.004 ? { f, k: Math.round(k * 24) / 24 } : null;
  }
  /** The half adder is live at the S2 rest: A and B switch, the wires and the outputs follow. */
  const adderLive = () => S.beat === 2 && !isPhone() && content && pagesRT[PG_S2].inkT >= content.pages[PG_S2].end - 1 && (o.reduce || camP(S.pT) >= P_MONEY - 0.004) && !S.flip;
  function drawAdder(g, pg, pal) {
    const A = pg.adder, P = (pts) => pts.map(([x, y]) => A.pt(x, y)), a = S.adder.a, b = S.adder.b, s = a ^ b, c = a & b, k = A.k, dark = S.dark;
    const wire = (pts, w = 4) => strokePoly(g, P(pts), w * k, pal.mint, dark);
    if (a) { wire([[80, 120], [237, 120]]); wire([[120, 120], [120, 250], [232, 250]]); }
    if (b) { wire([[80, 160], [237, 160]]); wire([[150, 160], [150, 290], [232, 290]]); }
    if (s) wire([[310, 140], [352, 140]]);
    if (c) wire([[310, 270], [352, 270]]);
    // The matching truth-table row.
    const r = a * 2 + b, base = 162 + r * 32;
    const [x0, y0] = A.pt(403, base - 24), [x1, y1] = A.pt(563, base + 8);
    g.fillStyle = pal.row; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    // Each output's value rides on its wire, like a logic probe: mint when 1, muted when 0.
    g.font = F_LABEL(21 * k); g.textAlign = "center";
    const [sx, sy] = A.pt(331, 131), [cx, cy] = A.pt(331, 261);
    g.fillStyle = s ? pal.mint : pal.muted; g.fillText(String(s), sx, sy);
    g.fillStyle = c ? pal.mint : pal.muted; g.fillText(String(c), cx, cy);
    g.textAlign = "left";
  }
  /** Try it, before the visitor touches it: a ghost hand draws a wobbly shape, it snaps, holds and fades. */
  const DEMO_MS = 3300;
  const tryDemoOn = () => !o.reduce && !S.tryTouched && S.beat === 3 && S.ready;
  function demoShapes() {
    if (S.demoShapes && S.demoShapes.key === content.inkW) return S.demoShapes;
    const r = content.pages[PG_TRY].tryRect, cx = r.x + r.w / 2, cy = r.y + r.h * 0.42, R = Math.min(r.w, r.h) * 0.2;
    const circC = arcPts(cx, cy, R, -Math.PI / 2, Math.PI * 1.5, 63);
    const circR = wobble(arcPts(cx + 6, cy - 3, R * 1.04, -Math.PI / 2 - 0.1, Math.PI * 1.5 + 0.22, 63).map(([x, y]) => [x + (y - cy) * 0.08, y + Math.sin(x * 0.03) * 3]), 7, 91);
    const tri = [[cx, cy - R * 1.05], [cx + R * 1.1, cy + R * 0.85], [cx - R * 1.1, cy + R * 0.85]];
    const triC = resampleUniform(closePoly(tri), 64);
    const triR = wobble(resampleUniform([[cx + 8, cy - R * 1.12], [cx + R * 1.2, cy + R * 0.78], [cx - R * 1.04, cy + R * 0.95], [cx - 4, cy - R * 0.96]], 64), 6, 93);
    return (S.demoShapes = { key: content.inkW, list: [[resampleUniform(circR, 64), circC], [triR, triC]] });
  }
  function drawTryDemo(g, pal) {
    const now = performance.now();
    if (!S.demoStart) S.demoStart = now;
    const el = now - S.demoStart, idx = Math.floor(el / DEMO_MS) % 2, t = el % DEMO_MS;
    const [R, C] = demoShapes().list[idx];
    const draw = 1100, snap = 600, hold = 1000, fade = 450;
    let pts, a = 0.62, pen = null;
    if (t < draw) {
      const n = Math.max(2, Math.round((t / draw) * R.length));
      pts = R.slice(0, n); pen = { x: pts[n - 1][0], y: pts[n - 1][1], down: true };
    } else if (t < draw + 120) { pts = R; pen = { x: R[R.length - 1][0], y: R[R.length - 1][1] - 6, down: false }; }
    else {
      const u = clamp((t - draw - 120) / snap, 0, 1), e = ELASTIC(u);
      pts = R.map((p, j) => [lerp(p[0], C[j][0], e), lerp(p[1], C[j][1], e)]);
      const tf = t - draw - 120 - snap - hold;
      if (tf > 0) a *= clamp(1 - tf / fade, 0, 1);
    }
    if (a <= 0) return;
    g.save();
    g.globalAlpha = a;
    strokePoly(g, pts, 3.6, pal.ink, S.dark);
    if (pen) { g.globalAlpha = a; drawPen(g, pen.x, pen.y, pal, { magic: false, down: pen.down }); }
    g.restore();
  }

  /** Paint one page's ink canvas (strokes only; the board itself is 3D or drawn by the 2D view). */
  function paintPage(i) {
    const pg = content.pages[i], rt = pagesRT[i], T = rt.inkT, pal = palOf(S.theme);
    const g = rt.ctx, W = rt.canvas.width, H = rt.canvas.height;
    const mode = pageMode(i);
    const tmp = () => {
      if (!rt.tmp) { rt.tmp = document.createElement("canvas"); rt.tmp.width = W; rt.tmp.height = H; }
      return rt.tmp.getContext("2d");
    };
    const drawMode = (ctx, m, clear = true, tl = pg.tl) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (clear) ctx.clearRect(0, 0, W, H);
      ctx.setTransform(rt.sc, 0, 0, rt.sc, 0, 0);
      ctx.globalAlpha = 1;
      render(ctx, tl, T, pal, hiddenFor(i, m));
      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
    };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    const foc = i === PG_S2 && mode === "normal" ? s2Focus() : null;
    if (mode === "xfade") {
      const t = tmp(), k = fixAmt();
      drawMode(t, "rough");
      g.globalAlpha = 1 - k; g.drawImage(rt.tmp, 0, 0);
      drawMode(t, o.reduce ? "clean" : "normal");
      g.globalAlpha = k; g.drawImage(rt.tmp, 0, 0);
      g.globalAlpha = 1;
    } else if (foc) {
      // The groups the camera is not on step back to a third, so the caption never sits on live writing.
      const t = tmp();
      drawMode(t, mode, true, foc.f.rest);
      g.globalAlpha = 1 - 0.68 * foc.k; g.drawImage(rt.tmp, 0, 0); g.globalAlpha = 1;
      drawMode(g, mode, false, foc.f.items);
    } else drawMode(g, mode, false);
    g.setTransform(rt.sc, 0, 0, rt.sc, 0, 0);
    if (i === PG_S1 && mode !== "rough" && lensLive()) drawLiveLens(g, pg, pal, mode === "xfade" ? fixAmt() : 1);
    if (i === PG_S2 && S.adderOn && pg.adder) drawAdder(g, pg, pal);
    if (i === PG_TRY) {
      for (const sh of S.shapes) {
        if (sh.state === "raw") strokePoly(g, sh.raw, 3.6, pal.ink, S.dark);
        else if (sh.state === "clean") strokePoly(g, sh.cleanPts, 3.6, pal.ink, S.dark);
      }
      if (S.live && S.live.length > 1) strokePoly(g, S.live, 3.6, pal.ink, S.dark);
      if (tryDemoOn()) drawTryDemo(g, pal);
    }
    // The pen: only on the page in view, only once its timeline has started, gone 320 ms after the last stroke.
    if ((!o.reduce || (i === PG_S3 && S.play)) && T > 0 && i === Math.round(S.cam?.page ?? 0)) {
      const pe = penEnd(pg.tl, T), tp = pe < 0 || (T - pe >= 0 && T - pe < 320) ? tip(pg.tl, T) : null;
      if (tp && (tp.active || (T - tp.end >= 0 && T - tp.end < 320))) {
        g.globalAlpha = tp.active ? 1 : 1 - (T - tp.end) / 320;
        drawPen(g, tp.x, tp.y, pal, { magic: i === PG_S3, down: tp.active });
        g.globalAlpha = 1;
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** The lens diagram for the visitor's object distance: rays, image and labels by 1/f = 1/v + 1/u. */
  function drawLiveLens(g, pg, pal, alpha) {
    const Ls = pg.lens, X = Ls.X;
    const P = (x, y) => X.pt(x, y);
    const kw = Math.max(X.k, 0.8), u = S.lensU, ox = LENS.x - u, ay = LENS.axisY, top = ay - LENS.objH;
    const sol = lensSolve(u);
    const dark = S.dark;
    const T = (s) => s * X.tk;
    // The right edge of the page in design px: anything past it is "beyond the board".
    const EDGE = (content.inkW - 18 - X.pt(0, 0)[0]) / X.k;
    const segs = [];
    g.save();
    g.globalAlpha = alpha;
    g.lineCap = g.lineJoin = "round";
    const line = (pts, c, w = 3, dash = null) => {
      for (let k = 1; k < pts.length; k++) segs.push([pts[k - 1], pts[k]]);
      const q = pts.map(([x, y]) => P(x, y));
      if (dash) { g.save(); g.setLineDash(dash.map((d) => d * kw)); g.strokeStyle = pal[c]; g.lineWidth = w * kw * 0.8; g.globalAlpha = alpha * 0.85; g.beginPath(); q.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.restore(); }
      else strokePoly(g, q, w * kw, pal[c], dark);
    };
    const head = (x, y, dx, dy, c, s = 13) => { const q = headPts(x, y, dx, dy, s).map(([a, b]) => P(a, b)); strokePoly(g, q, 3 * kw, pal[c], dark); };
    const far = (x0, y0, dx, dy) => { const t = (1700 - x0) / dx; return [x0 + dx * t, y0 + dy * t]; };
    // A ray leaving the board gets an arrowhead at the edge, so it reads as "and on it goes".
    const edgeHead = (x0, y0, dx, dy) => { const t = (EDGE - 10 - x0) / dx; if (t > 0) head(x0 + dx * t, y0 + dy * t, dx, dy, "mint"); };
    // The axis reaches the object wherever it is.
    if (ox < Ls.ax0 + 30) line([[ox - 50, ay], [Ls.ax0, ay]], "muted", 3.2);
    // Object
    line([[ox, ay], [ox, top]], "coral", 4); head(ox, top, 0, -1, "coral", 16);
    // Ray 1: parallel, then through F'.
    line([[ox, top], [LENS.x, top], far(LENS.x, top, LENS.f, LENS.objH)], "mint");
    head((ox + LENS.x) / 2, top, 1, 0, "mint");
    // Ray 2: straight through O.
    line([[ox, top], far(ox, top, u, LENS.objH)], "mint");
    const ix = LENS.x + sol.v, iy = ay - LENS.objH * sol.m;
    const beyond = sol.kind === "inf" || (sol.kind !== "virtual" && ix > EDGE - 20);
    // Ray 3 (real images): through F, then parallel.
    let y3 = null;
    if (sol.kind !== "virtual" && sol.kind !== "inf") {
      y3 = top + (LENS.objH * u) / (u - LENS.f);
      if (y3 < 880) { line([[ox, top], [LENS.x, y3], [1700, y3]], "mint"); head(LENS.x + 150, y3, 1, 0, "mint"); } else y3 = null;
    }
    if (beyond) {
      edgeHead(LENS.x, top, LENS.f, LENS.objH);
      edgeHead(ox, top, u, LENS.objH);
      if (y3 !== null) edgeHead(LENS.x, y3, 1, 0);
    }
    let anchor = null;
    if (sol.kind === "virtual") {
      // Virtual: the rays diverge; traced back, they meet on the object's side.
      const vx = LENS.x + sol.v, vy = ay - LENS.objH * sol.m;
      line([[LENS.x, top], [vx, vy]], "mint", 2.4, [9, 9]);
      line([[ox, top], [vx, vy]], "mint", 2.4, [9, 9]);
      line([[vx, ay], [vx, vy]], "coral", 4, [12, 9]);
      head(vx, vy, 0, -1, "coral", 16);
      const [dx, dy] = P(vx, vy);
      g.fillStyle = pal.mint; g.beginPath(); g.arc(dx, dy, 5.5 * kw, 0, Math.PI * 2); g.fill();
      anchor = { x: vx - 22, y: Math.max(vy - Ls.eff * 0.9, 130), align: "right" };
    } else if (!beyond) {
      line([[ix, ay], [ix, iy]], "coral", 4); head(ix, iy, 0, Math.sign(iy - ay) || 1, "coral", 16);
      const [dx, dy] = P(ix, iy);
      g.fillStyle = pal.mint; g.beginPath(); g.arc(dx, dy, 5.5 * kw, 0, Math.PI * 2); g.fill();
      // Three places under the image (left of it, centred, right of it): the one fewest rays cross wins.
      anchor = X.portrait ? { x: ix, y: iy + Ls.eff * 1.45, align: "center" } : null;
      if (!anchor) {
        const txt0 = LENS_TEXT[sol.kind];
        g.font = F_LABEL(T(Ls.enS)); const w1 = g.measureText(txt0[0]).width;
        g.font = F_BN(T(Ls.bnS)); const w2 = g.measureText(txt0[2]).width;
        const wd = Math.max(w1, w2) / X.k, hd = Ls.eff * 2.6;
        const cands = [{ x: ix - 18, y: iy + Ls.eff * 1.3, align: "right" }, { x: ix, y: iy + Ls.eff * 1.45, align: "center" }, { x: ix + 18, y: iy + Ls.eff * 1.3, align: "left" }];
        const obst = [...segs, [[LENS.x, 230], [LENS.x, 670]], [[LENS.x - 26, 300], [LENS.x - 26, 600]], [[LENS.x + 26, 300], [LENS.x + 26, 600]]];
        let best = 1e9;
        for (const c of cands) {
          const x0 = c.align === "right" ? c.x - wd : c.align === "center" ? c.x - wd / 2 : c.x, y0 = c.y - Ls.eff;
          const edgeX = (content.inkW - 70 - X.pt(0, 0)[0]) / X.k;
          let hits = x0 + wd > edgeX ? 6 : 0;
          for (const [a, b] of obst) for (let k = 0; k <= 40; k++) { const qx = lerp(a[0], b[0], k / 40), qy = lerp(a[1], b[1], k / 40); if (qx > x0 && qx < x0 + wd && qy > y0 && qy < y0 + hd) hits++; }
          if (hits < best) { best = hits; anchor = c; }
        }
      }
    }
    // Labels: Geist for the words, "Hind Siliguri" for the Bangla, as when the drawing landed.
    g.textAlign = "left";
    const boxes = [];
    const text = (str, x, y, size, align, font, color, clampX = true) => {
      g.font = font(size);
      const w = g.measureText(str).width;
      let lx = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
      // (inside the page and inside a rest frame, which overscans the page by about 4 %)
      if (clampX) lx = clamp(lx, 70, content.inkW - 70 - w);
      // A board-coloured halo, so a ray crossing a label never makes it unreadable.
      g.save(); g.globalAlpha = alpha * 0.6; g.strokeStyle = pal.board; g.lineWidth = size * 0.24; g.lineJoin = "round"; g.strokeText(str, lx, y); g.restore();
      g.fillStyle = color;
      g.fillText(str, lx, y);
      boxes.push([lx, y - size, lx + w, y]);
    };
    const enF = (sz) => F_LABEL(sz), C2 = (k) => pal[k] ?? k;
    // Object, with its Bangla (order by language).
    const dxo = ox - 500;
    { const [ex, ey] = P(Ls.objLab.x + dxo, Ls.enObjY), [bx, by] = P(Ls.objLab.x + dxo, Ls.bnObjY);
      text("Object", ex, ey, T(Ls.enS), Ls.objLab.align, enF, C2(Ls.enC));
      text("বস্তু", bx, by, T(Ls.bnS), Ls.objLab.align, F_BN, C2(Ls.bnC)); }
    // O: below the optical centre on whichever side no ray crosses.
    {
      const sc = Ls.eff / 30, cands = X.portrait ? [[878, Ls.oPos[1]], [722, Ls.oPos[1]]] : [[770, Ls.yTick], [832, Ls.yTick]];
      let best = cands[0], bd = -1;
      for (const c of cands) {
        let m = Infinity;
        for (const [a, b] of segs) for (const dy of [-14 * sc, 0]) m = Math.min(m, distToSeg([c[0], c[1] + dy], a, b));
        if (m > bd + 4) { bd = m; best = c; }
      }
      const [qx, qy] = P(best[0], best[1]);
      text("O", qx, qy, T(24), "center", enF, pal.ink, false);
    }
    // The image: its words follow the image; past the edge of the board they say where it went.
    const txt = LENS_TEXT[sol.kind];
    const vcm = fmtCm(sol.v / 10);
    let enLines, bnLine;
    if (beyond && sol.kind !== "inf") {
      enLines = X.portrait && !Ls.bn ? ["Image beyond the board:", `v = ${vcm} cm`] : [`Image beyond the board: v = ${vcm} cm`];
      bnLine = `প্রতিবিম্ব বোর্ডের বাইরে: v = ${bnNum(vcm)} সেমি`;
    } else {
      enLines = X.portrait && !Ls.bn ? ["Image:", txt[1]] : [txt[0]];
      bnLine = txt[2];
    }
    const a = anchor ?? { x: Ls.imgLab.x, y: Ls.imgLab.y, align: Ls.imgLab.align };
    // Keep the words on the board: never below the page, never off its right edge.
    const maxY = (content.inkH - 30 - X.pt(0, 0)[1]) / X.k - (Ls.enGap * (enLines.length - 1) + Ls.eff * 1.3);
    const ay0 = Math.min(a.y, maxY);
    const enY0 = Ls.bn ? ay0 + (T(Ls.bnS) * 1.25) / X.k : ay0;
    const bnY = Ls.bn ? ay0 : ay0 + Ls.enGap * (enLines.length - 1) + (T(Ls.enS) * 1.25) / X.k;
    enLines.forEach((ln, k) => { const [lx, ly] = P(a.x, enY0 + k * Ls.enGap); text(ln, lx, ly, T(Ls.enS), a.align, enF, C2(Ls.enC)); });
    { const [bx, by] = P(a.x, bnY); text(bnLine, bx, by, T(Ls.bnS), a.align, F_BN, C2(Ls.bnC)); }
    g.restore();
  }

  /** Fresh ink (younger than 160 ms) for the wet layer: a faint lift in the dark, gloss in the light. */
  function paintWet(i) {
    const pg = content.pages[i], rt = pagesRT[i], T = rt.inkT, pal = palOf(S.theme);
    const g = rt.wctx, W = rt.wet.width, H = rt.wet.height;
    let any = false;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.setTransform(rt.wsc, 0, 0, rt.wsc, 0, 0);
    g.lineCap = g.lineJoin = "round";
    for (const it of pg.tl.items) {
      if (it.kind !== "stroke" || T < it.t0 || T > it.t1 + WET_MS) continue;
      const span = it.t1 - it.t0 || 1, Ltot = it.cum[it.cum.length - 1];
      for (let k = 0; k < 4; k++) {
        const a = clamp((T - WET_MS + (k * WET_MS) / 4 - it.t0) / span, 0, 1), b = clamp((T - (WET_MS * 3) / 4 + (k * WET_MS) / 4 - it.t0) / span, 0, 1);
        if (b <= a) continue;
        const la = a * Ltot, lb = b * Ltot;
        g.globalAlpha = 0.25 + k * 0.25;
        g.strokeStyle = pal[it.c] ?? it.c;
        g.lineWidth = it.w * 1.3;
        g.beginPath();
        let started = false;
        for (let j = 0; j < it.pts.length; j++) {
          const d = it.cum[j];
          if (d < la) continue;
          if (d > lb) break;
          if (!started) { g.moveTo(it.pts[j][0], it.pts[j][1]); started = true; } else g.lineTo(it.pts[j][0], it.pts[j][1]);
        }
        if (started) { g.stroke(); any = true; }
      }
    }
    g.globalAlpha = 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    return any;
  }

  // ------------------------------------------------------------ the BB ---
  const bb = document.createElement("canvas");
  let flatDpr = 1;
  function paintBB() {
    const W = Math.max(1, Math.round(vw() * flatDpr)), H = Math.max(1, Math.round(vh() * flatDpr));
    const resized = bb.width !== W || bb.height !== H;
    if (resized) { bb.width = W; bb.height = H; }
    paintBoard(bb.getContext("2d"), W, H, S.theme);
    S.flatKey = "";
    if (G?.bbTex) {
      if (resized && G.door) { G.bbTex.dispose(); G.bbTex = G.canvasTex(bb); G.door.material.uniforms.map.value = G.bbTex; }
      else G.bbTex.needsUpdate = true;
    }
  }

  // -------------------------------------------------------------- camera ---
  // A frame is a rectangle on a page (ink px) and how to look at it.
  let KEYS = [];
  // Landscape: 30° vertical. Portrait (A7): horizontal FOV 50°, vertical capped at 80°,
  // which also keeps the ribbons' lift readable on a phone (a long lens flattens it).
  const VFOV = () => (S.portrait ? Math.min(80, (2 * Math.atan(Math.tan(25 * D2R) * (S.H / Math.max(1, S.W)))) / D2R) : 30);
  const pageDims = () => (S.portrait ? [PAGE_H, PAGE_W] : [PAGE_W, PAGE_H]);
  function pageCenter(i) {
    const [W, H] = pageDims();
    return S.portrait ? [0, -i * (H + GUTTER_P)] : [i * (W + GUTTER_L), 0];
  }
  function inkToWorld(i, x, y) {
    const [W, H] = pageDims(), [cx, cy] = pageCenter(i);
    return [cx - W / 2 + x * PX, cy + H / 2 - y * PX];
  }
  const lerpRect = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });
  const padRect = (r, k) => ({ x: r.x - (r.w * (k - 1)) / 2, y: r.y - (r.h * (k - 1)) / 2, w: r.w * k, h: r.h * k });
  const isPhone = () => S.portrait || vw() <= 760;
  /** Where a subject sits on screen (centre and the share of the viewport it may fill). The caption
   * owns the lower left on wide screens and the bottom on phones, so subjects sit clear of it. */
  function shotBox(kind) {
    if (isPhone()) {
      // Subjects own the top 60 % of a phone; the caption starts at about 66 %.
      if (kind === "money" || kind === "pair") return { cx: 0.5, cy: 0.35, fw: 0.94, fh: 0.54 };
      if (kind === "s3") return { cx: 0.5, cy: 0.42, fw: 0.9, fh: 0.52 };
      if (kind === "s1") return { cx: 0.5, cy: 0.35, fw: 0.96, fh: 0.52 };
      if (kind === "try") return { cx: 0.5, cy: 0.37, fw: 0.94, fh: 0.58 };
      return { cx: 0.5, cy: 0.34, fw: 0.94, fh: 0.52 };
    }
    switch (kind) {
      case "s1": return { cx: 0.635, cy: 0.47, fw: 0.6, fh: 0.64 };
      case "group": return { cx: 0.7, cy: 0.45, fw: 0.5, fh: 0.62 };
      case "groupL": return { cx: 0.33, cy: 0.45, fw: 0.5, fh: 0.62 };
      case "tall": return { cx: 0.68, cy: 0.47, fw: 0.48, fh: 0.78 };
      case "money": return { cx: 0.52, cy: 0.43, fw: 0.86, fh: 0.7 };
      case "try": return { cx: 0.64, cy: 0.47, fw: 0.6, fh: 0.66 };
      case "s3": return { cx: 0.6, cy: 0.44, fw: 0.7, fh: 0.56 };
      default: return { cx: 0.5, cy: 0.5, fw: 0.92, fh: 0.92 };
    }
  }
  /** Which side of the page a smart-shape group sits on (the caption takes the other side). */
  const groupSide = (f) => (!isPhone() && f.rect.x + f.rect.w / 2 < content.inkW * 0.42 ? "left" : "right");
  function buildKeys() {
    const P = { x: 0, y: 0, w: content.inkW, h: content.inkH };
    const s1p = content.pages[PG_S1], s2p = content.pages[PG_S2], tp = content.pages[PG_TRY], s3p = content.pages[PG_S3];
    const rest = (page, rect, kind, extra = {}) => ({ page, rect, box: shotBox(kind), pitch: REST_PITCH, yaw: REST_YAW, ...extra });
    const cover = (page) => ({ page, rect: P, cover: true, pitch: 0, yaw: 0 });
    // Wide screens: S1 rests inside the page (the board fills the frame); phones frame the diagram.
    const s1 = isPhone() ? rest(PG_S1, s1p.focus.s1, "s1") : rest(PG_S1, s1p.focus.s1, "s1", { fit: 0.92, yaw: 3, pitch: 5 });
    const K = [];
    K.push([0, o.first ? s1 : cover(PG_S1)]);
    if (!o.first) K.push([S.sIn, cover(PG_S1)]);
    K.push([Math.max(0.10, S.sIn + 0.035), s1]);
    K.push([0.19, s1]);
    // The camera swings low and close across the board so the strokes visibly peel up: a grazing angle sells height.
    const swingBox = isPhone() ? { ...s1.box, fw: 0.9, fh: 0.5 } : { cx: 0.5, cy: 0.5, fw: 0.86, fh: 0.86 };
    const swing = { ...s1, fit: 0, box: swingBox };
    K.push([0.235, { ...swing, pitch: isPhone() ? 18 : 22, yaw: isPhone() ? 16 : 28 }]);
    K.push([0.272, { ...swing, pitch: isPhone() ? 15 : 18, yaw: isPhone() ? 13 : 23 }]);
    K.push([0.30, s1]);
    K.push([P_S1_END, s1]);
    // S2: each group framed tight as it snaps, then the whole page.
    s2p.focusSeq.forEach((f, i) => {
      const kind = f.rect.h > f.rect.w * 1.1 ? "tall" : groupSide(f) === "left" ? "groupL" : "group";
      const fr = rest(PG_S2, padRect(f.rect, 1.05), kind, { pitch: 5, yaw: 3 + (i % 2 ? -1 : 1) * 1.5 });
      K.push([f.s + 0.008, fr]);
      K.push([f.e, fr]);
    });
    // The money shot: the whole spread on a wide screen; on a phone, the last two groups at a readable size.
    const pairRect = () => { const a = s2p.focusSeq.find((f) => f.name === "table").rect, b = s2p.focusSeq.find((f) => f.name === "venn").rect; const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return padRect({ x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }, 1.06); };
    const money = isPhone() ? rest(PG_S2, pairRect(), "pair", { pitch: 4, yaw: 2 }) : rest(PG_S2, P, "money", { pitch: 4, yaw: 3 });
    K.push([P_MONEY + 0.012, money]);
    K.push([P_S2_END, money]);
    const tryF = rest(PG_TRY, padRect(tp.tryRect, 1.04), "try", { pitch: 2.5, yaw: 2 });
    K.push([P_TRY, tryF]);
    K.push([P_TRY_END, tryF]);
    const s3 = rest(PG_S3, s3p.tableRect, "s3", { pitch: 4, yaw: 3 });
    K.push([P_S3, s3]);
    K.push([P_S3_END, s3]);
    if (!o.last) { K.push([S.sOut, cover(PG_EXIT)]); K.push([1, cover(PG_EXIT)]); } else K.push([1, s3]);
    KEYS = K;
  }
  // Poses are plain records written in place: the camera path allocates nothing per frame.
  const newPose = () => ({ x: 0, y: 0, sx: 0, sy: 0, d: 1, pitch: 0, yaw: 0, page: 0 });
  const setPose = (o2, x, y, sx, sy, d, pitch, yaw, page) => { o2.x = x; o2.y = y; o2.sx = sx; o2.sy = sy; o2.d = d; o2.pitch = pitch; o2.yaw = yaw; o2.page = page; return o2; };
  const copyPose = (dst, s) => setPose(dst, s.x, s.y, s.sx, s.sy, s.d, s.pitch, s.yaw, s.page);
  const _fa = newPose(), _fb = newPose(), _pose = newPose(), _tgt = newPose(), _prev = newPose();
  function resolveFrame(f, out = newPose()) {
    // Scalars only (no [x, y] pairs): this runs twice a frame while the camera moves.
    const pw = S.portrait ? PAGE_H : PAGE_W, ph = S.portrait ? PAGE_W : PAGE_H;
    const pcx = S.portrait ? 0 : f.page * (PAGE_W + GUTTER_L), pcy = S.portrait ? -f.page * (PAGE_W + GUTTER_P) : 0;
    const cx = pcx - pw / 2 + (f.rect.x + f.rect.w / 2) * PX, cy = pcy + ph / 2 - (f.rect.y + f.rect.h / 2) * PX;
    const w = f.rect.w * PX, h = f.rect.h * PX;
    const tv = Math.tan((VFOV() * D2R) / 2), th = tv * (vw() / vh());
    if (f.cover) return setPose(out, cx, cy, cx, cy, Math.min(w / (2 * th), h / (2 * tv)) * 0.985, f.pitch, f.yaw, f.page);
    const b = f.box ?? (f.box = { cx: 0.5, cy: 0.5, fw: f.fill ?? 0.92, fh: f.fill ?? 0.92 });
    let d = Math.max(w / (2 * th * b.fw), h / (2 * tv * b.fh));
    let x = cx - (b.cx - 0.5) * 2 * d * th, y = cy + (b.cy - 0.5) * 2 * d * tv;
    if (f.fit) {
      // Inside the board: the page fills the frame with overscan, and the subject keeps its place on the page.
      d = Math.max(Math.min((pw * f.fit) / (2 * th), (ph * f.fit) / (2 * tv)), w / (2 * th * 0.96), h / (2 * tv * 0.92));
      x = clamp(cx, pcx - pw / 2 + d * th, pcx + pw / 2 - d * th);
      y = clamp(cy, pcy - ph / 2 + d * tv, pcy + ph / 2 - d * tv);
      if (d * th * 2 > pw) x = pcx;
      if (d * tv * 2 > ph) y = pcy;
      return setPose(out, x, y, cx, cy, d, f.pitch, f.yaw, f.page);
    }
    // A close shot stays on its own board: no slice of the gutter or the neighbour's writing at the edge.
    const hw = d * th * 1.04, hh = d * tv * 1.04;
    if (2 * hw < pw) x = clamp(x, pcx - pw / 2 + hw, pcx + pw / 2 - hw);
    if (2 * hh < ph) y = clamp(y, pcy - ph / 2 + hh, pcy + ph / 2 - hh);
    return setPose(out, x, y, cx, cy, d, f.pitch, f.yaw, f.page);
  }
  /** The camera follows the ink, not only the scroll: it never frames a group whose ink has not started. */
  function camP(p) {
    if (o.reduce || !content) return p;
    const pg = p > P_S1_INK && p <= P_S1_END ? PG_S1 : p > P_S2 && p <= P_S2_END ? PG_S2 : p > P_S3 && p <= P_S3_END ? PG_S3 : -1;
    if (pg < 0) return p;
    return Math.min(p, invMapP(content.pages[pg].map, pagesRT[pg].inkT + 1));
  }
  function poseAt(p, out = _pose) {
    let i = 1;
    while (i < KEYS.length - 1 && KEYS[i][0] < p) i++;
    const ka = KEYS[i - 1], kb = KEYS[i], pa = ka[0], pb = kb[0];
    const a = resolveFrame(ka[1], _fa), b = resolveFrame(kb[1], _fb);
    const t = pb > pa ? inOut(clamp((p - pa) / (pb - pa), 0, 1)) : 1;
    const bump = a.page !== b.page ? 1 + 0.12 * Math.sin(Math.PI * t) : 1;
    return setPose(out, lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.sx, b.sx, t), lerp(a.sy, b.sy, t),
      Math.exp(lerp(Math.log(a.d), Math.log(b.d), t)) * bump, lerp(a.pitch, b.pitch, t), lerp(a.yaw, b.yaw, t), lerp(a.page, b.page, t));
  }
  /** Reduced motion: no flights, the rest pose of the beat. */
  function restPoseFor(beat) {
    const P = { x: 0, y: 0, w: content.inkW, h: content.inkH };
    const rest = (page, rect, kind, extra = {}) => resolveFrame({ page, rect, box: shotBox(kind), pitch: REST_PITCH, yaw: REST_YAW, ...extra });
    const s3 = () => rest(PG_S3, content.pages[PG_S3].tableRect, "s3", { pitch: 4, yaw: 3 });
    switch (beat) {
      case 0: return o.first ? rest(PG_S1, content.pages[PG_S1].focus.s1, "s1") : resolveFrame({ page: PG_S1, rect: P, cover: true, pitch: 0, yaw: 0 });
      case 1: return KEYS.find(([pp]) => pp >= 0.3)?.[1] ? resolveFrame(KEYS.find(([pp]) => pp >= 0.3)[1]) : rest(PG_S1, content.pages[PG_S1].focus.s1, "s1");
      case 2: return KEYS.find(([pp]) => pp >= P_S2_END)?.[1] ? resolveFrame(KEYS.find(([pp]) => pp >= P_S2_END)[1]) : rest(PG_S2, P, "money", { pitch: 4, yaw: 3 });
      case 3: return rest(PG_TRY, padRect(content.pages[PG_TRY].tryRect, 1.04), "try", { pitch: 2.5, yaw: 2 });
      case 4: return s3();
      default: return o.last ? s3() : resolveFrame({ page: PG_EXIT, rect: P, cover: true, pitch: 0, yaw: 0 });
    }
  }
  /** Beats: 0 seam/entry, 1 S1, 2 S2, 3 try it, 4 S3, 5 exit. */
  function beatAt(p) {
    if (p < Math.max(0.06, S.sIn)) return 0;
    if (p < P_S1_END) return 1;
    if (p < P_S2_END + 0.005) return 2;
    if (p < P_TRY_END) return 3;
    if (p < 0.92 || o.last) return 4;   // mounted last: the table and its caption hold to the end
    return 5;
  }
  // Mounted first (no seam), the chapter title holds the clean board before the sketch starts: never an empty frame.
  const capFor = (p) => ((p >= P_S1_INK || o.first) && p < P_S1_END ? 0 : p >= P_S2 + 0.005 && p < P_S2_END ? 1 : p >= P_S2_END + 0.01 && p < P_TRY_END ? 2 : p >= P_S3 + 0.005 && (p < P_S3_END || o.last) ? 3 : -1);

  // ------------------------------------------------- screen <-> ink maps ---
  let G = null; // the 3D world, when there is one
  const _v = new THREE.Vector3();
  const _is = [0, 0], _fc = new Float64Array(5);
  /** Ink px on page i to stage px. (Returns a shared pair: destructure it before the next call.) */
  function inkToScreen(i, x, y) {
    const pw = S.portrait ? PAGE_H : PAGE_W, ph = S.portrait ? PAGE_W : PAGE_H;
    const wx = (S.portrait ? 0 : i * (PAGE_W + GUTTER_L)) - pw / 2 + x * PX, wy = (S.portrait ? -i * (PAGE_W + GUTTER_P) : 0) + ph / 2 - y * PX;
    if (S.mode3d && G) {
      _v.set(wx, wy, Z_INK).project(G.camera);
      _is[0] = ((_v.x + 1) / 2) * vw(); _is[1] = ((1 - _v.y) / 2) * vh();
      return _is;
    }
    const c = S.cam ?? poseAt(S.p), k = vh() / (2 * c.d * Math.tan((VFOV() * D2R) / 2));
    flatFwd((wx - c.x) * k, -(wy - c.y) * k);
    _is[0] += vw() / 2; _is[1] += vh() / 2;
    return _is;
  }
  // The 2D board canvas carries a CSS transform (perspective 1200px, the pointer tilt, the frame scale) about
  // its centre. The DOM overlays (lens grip, adder switches, try box, menus) and the pointer must go through
  // the same transform, or they drift off the ink by up to ~20 px as the board tilts.
  // For a point (x, y, 0) about the centre: S(s), then rotateY(b), rotateX(a), then w = 1 − z/1200.
  function flatCoef() {
    const a = (S.tfRX ?? 0) * D2R, b = (S.tfRY ?? 0) * D2R, sc = S.fs ?? 1, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    // x1 = A x, y1 = C x + D y, z1 = E x + F y
    _fc[0] = cb * sc; _fc[1] = sa * sb * sc; _fc[2] = ca * sc; _fc[3] = -ca * sb * sc; _fc[4] = sa * sc;
    return _fc;
  }
  function flatFwd(x, y) {
    const f = flatCoef(), w = 1 - (f[3] * x + f[4] * y) / 1200;
    _is[0] = (f[0] * x) / w; _is[1] = (f[1] * x + f[2] * y) / w;
    return _is;
  }
  function flatInv(X, Y) {
    // X·w = A x, Y·w = C x + D y, with w = 1 − (E x + F y)/P: a 2 × 2 linear solve.
    const f = flatCoef(), P = 1200;
    const a11 = f[0] + (X * f[3]) / P, a12 = (X * f[4]) / P, a21 = f[1] + (Y * f[3]) / P, a22 = f[2] + (Y * f[4]) / P;
    const det = a11 * a22 - a12 * a21 || 1e-9;
    _is[0] = (X * a22 - a12 * Y) / det; _is[1] = (a11 * Y - a21 * X) / det;
    return _is;
  }
  function screenToInk(i, sx, sy) {
    let wx, wy;
    if (S.mode3d && G) {
      const cam = G.camera;
      _v.set((sx / vw()) * 2 - 1, -(sy / vh()) * 2 + 1, 0.5).unproject(cam).sub(cam.position).normalize();
      const t = (Z_INK - cam.position.z) / _v.z;
      wx = cam.position.x + _v.x * t; wy = cam.position.y + _v.y * t;
    } else {
      const v = view2D(), q = flatInv(sx - vw() / 2, sy - vh() / 2);
      wx = v.x + q[0] / v.k; wy = v.y - q[1] / v.k;
    }
    const [W, H] = pageDims(), [cx, cy] = pageCenter(i);
    return [(wx - (cx - W / 2)) / PX, (cy + H / 2 - wy) / PX];
  }
  function view2D() {
    const c = S.cam ?? poseAt(S.p);
    const viewH = 2 * c.d * Math.tan((VFOV() * D2R) / 2);
    return { x: c.x, y: c.y, k: vh() / viewH, fs: S.fs ?? 1 };
  }

  // ------------------------------------------------------- user ribbons ---
  const userRecs = [];   // slot k -> { rough, clean, starts, w, c, rc, lift, page, shape }

  // ----------------------------------------------------------- 3D world ---
  let glR = null;   // the renderer, from creation until G owns it (so a failed start never leaks a context)
  async function init3D() {
    let renderer;
    try {
      renderer = glR = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, alpha: false, stencil: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
    } catch { return false; }
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      if (/swiftshader|llvmpipe|software|basic render/i.test(name)) { glR = null; renderer.dispose(); renderer.forceContextLoss(); return false; }
    } catch { /* keep going */ }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;   // the whiteboard is lifted through its albedo, not by exposure
    renderer.shadowMap.enabled = o.tier !== "low";
    renderer.shadowMap.type = THREE.PCFShadowMap;   // r187: PCFSoftShadowMap was folded into PCF
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.info.autoReset = false;   // the composer renders several times a frame; count the whole frame

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(VFOV(), vw() / vh(), 0.05, 300);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    room.dispose();
    scene.environment = envRT.texture;
    scene.environmentIntensity = S.dark ? 0.45 : 0.7;
    scene.fog = new THREE.FogExp2(S.dark ? 0x0e1012 : 0xeef0ec, 0.012);
    scene.background = new THREE.Color(S.dark ? 0x0e1012 : 0xeef0ec);

    // Key light: 5,000 K, from the left, 12° above the surface, so chalk relief rakes.
    const key = new THREE.DirectionalLight(0xffe2c9, 3.4);
    const kd = new THREE.Vector3(-Math.cos(KEY_ELEV) * Math.cos(10 * D2R), Math.cos(KEY_ELEV) * Math.sin(10 * D2R), Math.sin(KEY_ELEV)).normalize();
    key.castShadow = o.tier !== "low";
    key.shadow.mapSize.set(o.tier === "high" ? 2048 : 1024, o.tier === "high" ? 2048 : 1024);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 4;
    scene.add(key, key.target);
    const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x2a2622, 0.35);
    scene.add(hemi);
    // A soft key pool that follows the subject of every shot, from the upper left: lit centre, falling-off corners.
    const spot = new THREE.SpotLight(0xffeedd, 10, 0, 0.5, 1, 1);
    spot.castShadow = false;
    scene.add(spot, spot.target);

    // The wall the boards hang on: warm plaster that takes the pool and the boards' long raking shadows.
    const wallMat = new THREE.MeshStandardMaterial({ color: S.dark ? WALL.dark : WALL.light, roughness: 0.92, metalness: 0 });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(420, 260), wallMat);
    wall.position.z = -0.75;
    wall.receiveShadow = true;
    scene.add(wall);

    // Boards: slate (dark) and enamel (light).
    const tierSize = o.tier === "high" ? 1024 : 512;
    const slate = slateNormal(tierSize);
    slate.users++;
    slate.onReady = () => { S.dirty = true; };
    const frameMat = new THREE.MeshStandardMaterial({ color: S.dark ? 0x23272c : 0xbfc3c8, metalness: 0.85, roughness: S.dark ? 0.42 : 0.32 });
    const boardMats = {
      dark: new THREE.MeshStandardMaterial({ color: new THREE.Color().setScalar(BOARD_GAIN.dark), map: ghostMap("dark"), roughness: 1, roughnessMap: roughMap("dark"), metalness: 0, normalMap: slate.tex, normalScale: new THREE.Vector2(0.7, 0.7) }),
      light: new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setScalar(BOARD_GAIN.light), map: ghostMap("light"), roughness: 1, roughnessMap: roughMap("light"), metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.12, normalMap: slate.tex, normalScale: new THREE.Vector2(0.06, 0.06) }),
    };

    // Ink: map + bump from the same canvas; chalk grain in the dark, wet gloss in the light.
    const inkU = { uChalk: { value: S.dark ? 1 : 0 }, uGloss: { value: S.dark ? 0 : 1 }, uUnlit: { value: S.dark ? 0 : 1 }, uExpo: { value: 1 }, uGrainRep: { value: new THREE.Vector2(40, 22.5) } };
    const grain = chalkGrain();
    function inkMaterial(tex, wetTex) {
      // Chalk keeps its relief (a low bump, fully rough, no specular: no glints under the pool). Marker on the
      // whiteboard is drawn unlit at its exact sRGB value, pre-compensated for the output tone curve.
      const m = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: S.dark ? 0.22 : 0.15, transparent: true, depthWrite: false, roughness: 1, metalness: 0 });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uChalk = inkU.uChalk;
        sh.uniforms.uGloss = inkU.uGloss;
        sh.uniforms.uUnlit = inkU.uUnlit;
        sh.uniforms.uExpo = inkU.uExpo;
        sh.uniforms.uGrainRep = inkU.uGrainRep;
        sh.uniforms.uGrain = { value: grain };
        sh.uniforms.uWet = { value: wetTex };
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", `#include <common>
uniform sampler2D uGrain;
uniform sampler2D uWet;
uniform float uChalk;
uniform float uGloss;
uniform float uUnlit;
uniform float uExpo;
uniform vec2 uGrainRep;
vec3 rkInvNeutral(vec3 c) {
  const float S = 0.76;
  const float d = 0.24;
  float np = max(c.r, max(c.g, c.b));
  if (np >= S) { float n2 = min(np, 0.996); float peak = d * d / (1.0 - n2) - d + S; c *= peak / max(np, 1e-5); }
  float m = min(c.r, min(c.g, c.b));
  float off = m < 0.04 ? 0.4 * sqrt(max(m, 0.0)) - m : 0.04;
  return (c + off) / uExpo;
}`)
          .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
  reflectedLight.directSpecular *= 0.0;
  reflectedLight.indirectSpecular *= 0.0;`)
          .replace("#include <opaque_fragment>", `outgoingLight = mix(outgoingLight, rkInvNeutral(diffuseColor.rgb) + vec3(0.1) * uGloss * texture2D(uWet, vMapUv).a, uUnlit);
#include <opaque_fragment>`)
          .replace("#include <map_fragment>", `#include <map_fragment>
  {
    float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    float gr = texture2D(uGrain, vMapUv * uGrainRep).r;
    diffuseColor.a *= mix(1.0, smoothstep(0.16, 0.6, gr + 0.1), uChalk * smoothstep(0.3, 0.75, lum));
  }`)
          .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.06, uGloss * texture2D(uWet, vMapUv).a);`);
      };
      m.customProgramCacheKey = () => "rk-sketch-ink";
      return m;
    }
    const canvasTex = (c) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      t.magFilter = THREE.LinearFilter;
      return t;
    };

    G = {
      renderer, scene, camera, pmrem, envRT, key, kd, hemi, spot, wall, wallMat, slate, boardMats, frameMat, inkU, inkMaterial, canvasTex,
      groups: [], pageObjs: [], composer: null, bloom: null, grainPass: null, rib: null, shadow: null, pops: null, door: null, bbTex: null,
      uT: new Float32Array(MAXR), uA: new Float32Array(MAXR), uPal: new Float32Array(24), uOrigin: Array.from({ length: BOARD_PAGES }, () => new THREE.Vector3()),
      lastRender: 0, gov: null, popSig: "",
    };
    buildPages3D();
    buildRibbons3D();
    buildDoor3D();

    if (o.tier !== "low") {
      const w = vw(), h = vh();
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: o.tier === "high" ? 4 : 0 });
      const composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      // Chalk is matte: only fresh magic-pen ink and the pen tip may glow, and only a little.
      const bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), BLOOM, 0.2, BLOOM_THRESHOLD);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      const grainPass = new ShaderPass({
        uniforms: { tDiffuse: { value: null }, uAmt: { value: 0.02 }, uVig: { value: S.dark ? 0.6 : 0.2 }, uTone: { value: S.dark ? 1 : 0 } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        // Grade: a whisper of split tone on the blackboard (cool shadows, warm light), 2 % grain, vignette.
        fragmentShader: `uniform sampler2D tDiffuse; uniform float uAmt; uniform float uVig; uniform float uTone; varying vec2 vUv;
          float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          void main(){ vec4 c = texture2D(tDiffuse, vUv); float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
            c.rgb += mix(vec3(-0.003, 0.0, 0.004), vec3(0.008, 0.003, -0.005), smoothstep(0.06, 0.35, l)) * uTone;
            c.rgb += (h(gl_FragCoord.xy) - 0.5) * uAmt; vec2 d = vUv - 0.5; c.rgb *= mix(1.0, 1.0 - dot(d, d) * 0.9, uVig); gl_FragColor = c; }`,
      });
      composer.addPass(grainPass);
      G.composer = composer; G.bloom = bloom; G.grainPass = grainPass;
    }
    G.gov = loadGov();
    resize3D();
    apply3DTheme();

    on(glCanvas, "webglcontextlost", (e) => {
      e.preventDefault();
      stop();
      S.mode3d = false;
      glCanvas.classList.remove("on");
      enter2D();
      start();
    });

    // Compile both board looks and upload the big textures before the first visible frame.
    const alt = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), S.dark ? boardMats.light : boardMats.dark);
    alt.position.set(0, 0, -50);
    scene.add(alt);
    S.mode3d = true;
    updateCamera(1 / 60, true);
    try { await renderer.compileAsync(scene, camera); } catch { /* compile lazily */ }
    scene.remove(alt);
    alt.geometry.dispose();
    if (!S.alive) return true;
    for (const po of G.pageObjs) { if (po.tex) renderer.initTexture(po.tex); }
    renderer.initTexture(slate.tex);
    return true;
  }

  function loadGov() {
    let step = 0;
    try { step = clamp(parseInt(localStorage.getItem(`rupok.v2.q.${MOD}`) ?? "0", 10) || 0, 0, 3); } catch { /* storage blocked */ }
    return { step, misses: 0, frames: 0, good: 0, rises: 0, bloomOff: false, learn: 0, samples: new Float32Array(30), vs: 1000 / 60 };
  }
  const DPR_STEPS = [1, 0.85, 0.7, 0.55];
  function baseDpr() {
    const cap = o.tier === "low" ? 1.25 : o.tier === "mid" || mm("(pointer: coarse)") ? 1.5 : 2;   // A7: mid caps at 1.5
    return Math.min(devicePixelRatio || 1, cap);
  }
  function resize3D() {
    if (!G) return;
    const w = vw(), h = vh(), dpr = baseDpr() * DPR_STEPS[G.gov?.step ?? 0];
    G.renderer.setPixelRatio(dpr);
    G.renderer.setSize(w, h, false);
    if (G.composer) { G.composer.setPixelRatio(dpr); G.composer.setSize(w, h); }
    G.camera.aspect = w / h;
    G.camera.fov = VFOV();
    G.camera.updateProjectionMatrix();
    sizeDoor();
    S.dirty = true;
  }

  function disposePages3D() {
    for (const grp of G.groups) {
      grp.traverse((m) => {
        if (m.isMesh) {
          if (m.userData.ownGeo) m.geometry.dispose();
          if (m.userData.ownMat) m.material.dispose();
        }
      });
      G.scene.remove(grp);
    }
    G.pops?.dispose();
    G.pops = null;
    if (G.frames) { G.scene.remove(G.frames); G.frames.geometry.dispose(); G.frames.dispose(); G.frames = null; }
    G.inkGeo?.dispose(); G.popGeo?.dispose(); G.popMat?.dispose();
    for (const po of G.pageObjs) { po.tex?.dispose(); po.wetTex?.dispose(); }
    G.groups = []; G.pageObjs = [];
  }
  function buildPages3D() {
    if (G.groups.length) disposePages3D();
    const [W, H] = pageDims();
    const boardGeo = new RoundedBoxGeometry(W, H, 0.16, 4, 0.02);
    G.inkGeo = new THREE.PlaneGeometry(W, H);
    const rep = S.portrait ? [2.8, 5] : [5, 2.8], grep = S.portrait ? [1.125, 2] : [2, 1.125];
    for (const t of [roughMap("dark"), roughMap("light")]) t.repeat.set(rep[0], rep[1]);
    for (const t of [ghostMap("dark"), ghostMap("light")]) t.repeat.set(grep[0], grep[1]);
    G.slate.tex.repeat.set(S.portrait ? 3.375 : 6, S.portrait ? 6 : 3.375);
    G.inkU.uGrainRep.value.set(S.portrait ? 22.5 : 40, S.portrait ? 40 : 22.5);
    for (let i = 0; i < BOARD_PAGES; i++) {
      const grp = new THREE.Group();
      const [cx, cy] = pageCenter(i);
      grp.position.set(cx, cy, 0);
      // Each page its own UV offset, so no two pages show the same wiped haze.
      const geo = boardGeo.clone();
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) + i * 0.37, uv.getY(k) + i * 0.21);
      const board = new THREE.Mesh(geo, S.dark ? G.boardMats.dark : G.boardMats.light);
      board.userData.ownGeo = true;
      board.position.z = -0.08;
      board.castShadow = true;
      grp.add(board);
      const po = { grp, board };
      if (i < INK_PAGES) {
        const rt = pagesRT[i];
        po.tex = G.canvasTex(rt.canvas);
        po.wetTex = G.canvasTex(rt.wet);
        const ink = new THREE.Mesh(G.inkGeo, G.inkMaterial(po.tex, po.wetTex));
        ink.position.z = Z_INK;
        ink.renderOrder = 2;
        ink.userData.ownMat = true;
        grp.add(ink);
        po.ink = ink;
        if (i !== PG_TRY) {
          const wet = new THREE.Mesh(G.inkGeo, new THREE.MeshBasicMaterial({ map: po.wetTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
          wet.material.color.setScalar(0.22);
          wet.position.z = Z_INK + 0.002;
          wet.renderOrder = 3;
          wet.userData.ownMat = true;
          grp.add(wet);
          po.wet = wet;
        }
        rt.sig = ""; rt.wetSig = "";
      }
      if (i === PG_S3) {
        // Cell pops: a transient highlight per cell (per-instance fade), not a resting green block.
        const [pcw, pch] = content.pages[PG_S3].cell;
        G.popGeo = new RoundedBoxGeometry((pcw - 14) * PX, (pch - 14) * PX, 0.014, 2, 0.006);
        G.popFade = new THREE.InstancedBufferAttribute(new Float32Array(10), 1);
        G.popGeo.setAttribute("aFade", G.popFade);
        // Unlit: a lit, glossy quad at 4 % alpha still carries an HDR highlight that reads as a solid block.
        G.popMat = new THREE.MeshBasicMaterial({ color: palOf(S.theme).mint, transparent: true, opacity: 1, depthWrite: false });
        G.popMat.onBeforeCompile = (sh) => {
          sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float aFade;\nvarying float vFade;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFade = aFade;");
          sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFade;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= vFade;");
        };
        G.popMat.customProgramCacheKey = () => "rk-sketch-pop";
        const pops = new THREE.InstancedMesh(G.popGeo, G.popMat, 10);
        pops.renderOrder = 4;
        pops.frustumCulled = false;
        grp.add(pops);
        G.pops = pops;
        G.popSig = "";
      }
      G.scene.add(grp);
      G.groups.push(grp);
      G.pageObjs.push(po);
      G.uOrigin[i].set(cx - W / 2, cy + H / 2, 0);
    }
    boardGeo.dispose();
    // An anodised frame around every board (one instanced mesh): the edge catches the key, so the board reads as an object.
    {
      const fw = 0.13, fd = 0.2, bars = [];
      const bar = (w, h, x, y) => { const g = new RoundedBoxGeometry(w, h, fd, 2, 0.035); g.translate(x, y, -0.06); return g; };
      bars.push(bar(W + 2 * fw, fw, 0, H / 2 + fw / 2), bar(W + 2 * fw, fw, 0, -H / 2 - fw / 2), bar(fw, H, -W / 2 - fw / 2, 0), bar(fw, H, W / 2 + fw / 2, 0));
      // The chalk ledge (marker tray) under each board.
      const ledge = new RoundedBoxGeometry(W + 2 * fw + 0.3, 0.14, 0.62, 2, 0.04);
      ledge.translate(0, -H / 2 - fw - 0.03, 0.17);
      bars.push(ledge);
      const geo = mergeGeometries(bars.map((g) => (g.index ? g.toNonIndexed() : g)));
      bars.forEach((g) => g.dispose());
      const frames = new THREE.InstancedMesh(geo, G.frameMat, BOARD_PAGES);
      const m = new THREE.Matrix4();
      for (let i = 0; i < BOARD_PAGES; i++) { const [cx, cy] = pageCenter(i); m.makeTranslation(cx, cy, 0); frames.setMatrixAt(i, m); }
      frames.castShadow = true;
      frames.receiveShadow = true;
      // The frame stays put when a theme change flips the panel inside it.
      G.scene.add(frames);
      G.frames = frames;
    }
    buildProps3D(W, H);
    // Key light aimed at the middle of the mural; the shadow box covers every page.
    const [mx, my] = pageCenter((BOARD_PAGES - 1) / 2);
    G.key.target.position.set(mx, my, 0);
    G.key.position.set(mx + G.kd.x * 60, my + G.kd.y * 60, G.kd.z * 60);
    const sc = G.key.shadow.camera, ext = S.portrait ? 48 : 12;
    sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 1; sc.far = 160;
    sc.updateProjectionMatrix();
    G.renderer.shadowMap.needsUpdate = true;
  }

  /** On the ledges: chalk (markers on the whiteboard) and a duster. Real objects at real scale, so the
   * pulled-back shots read as a classroom wall, not a screen in a void. */
  function buildProps3D(W, H) {
    if (G.props) { G.scene.remove(G.props.sticks, G.props.body, G.props.felt); G.props.chalkGeo.dispose(); G.props.markerGeo.dispose(); G.props.body.geometry.dispose(); G.props.felt.geometry.dispose(); G.props.stickMat.dispose(); G.props.bodyMat.dispose(); G.props.feltMat.dispose(); G.props.sticks.dispose(); G.props = null; }
    const yT = -H / 2 - 0.13 + 0.04;   // the ledge's top face
    const chalkGeo = new THREE.CapsuleGeometry(0.05, 0.62, 4, 10); chalkGeo.rotateZ(Math.PI / 2);
    const markerGeo = new THREE.CapsuleGeometry(0.085, 1.1, 4, 12); markerGeo.rotateZ(Math.PI / 2);
    // [page, x from the page centre (fraction of the half width), colour, yaw]
    // (kept clear of the lower-left caption and of the ends a neighbouring shot can see)
    const sticks = [[0, -0.42, "ink", 0.12], [0, -0.3, "mint", -0.08], [0, -0.2, "coral", 0.2], [1, 0.22, "ink", -0.1], [1, 0.33, "sky", 0.15], [1, 0.62, "mint", 0.05], [2, 0.4, "ink", 0.1], [3, 0.3, "ink", -0.14], [3, 0.42, "sun", 0.1]];
    const stickMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: S.dark ? 0.98 : 0.38, metalness: 0 });
    const inst = new THREE.InstancedMesh(S.dark ? chalkGeo : markerGeo, stickMat, sticks.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), cc = new THREE.Color(), pal = palOf(S.theme);
    sticks.forEach(([pg, fx, col, yaw], n) => {
      const [cx, cy] = pageCenter(pg);
      v.set(cx + fx * W / 2, cy + yT + (S.dark ? 0.05 : 0.085), 0.2 + (n % 3) * 0.06);
      q.setFromEuler(e.set(0, yaw, 0));
      m.compose(v, q, one);
      inst.setMatrixAt(n, m);
      inst.setColorAt(n, cc.set(pal[col]));
    });
    inst.castShadow = true;
    const bodyGeo = new RoundedBoxGeometry(1.25, 0.3, 0.5, 3, 0.07), feltGeo = new RoundedBoxGeometry(1.22, 0.1, 0.48, 2, 0.03);
    const bodyMat = new THREE.MeshStandardMaterial({ color: S.dark ? 0x5b3d26 : 0x22262b, roughness: S.dark ? 0.62 : 0.4, metalness: 0 });
    const feltMat = new THREE.MeshStandardMaterial({ color: S.dark ? 0x3b3f45 : 0x9aa0a7, roughness: 1, metalness: 0 });
    const body = new THREE.Mesh(bodyGeo, bodyMat), felt = new THREE.Mesh(feltGeo, feltMat);
    const [dx, dy] = pageCenter(0);
    body.position.set(dx - W / 2 + 1.6, dy + yT + 0.1 + 0.15, 0.2); body.rotation.y = 0.1;
    felt.position.set(dx - W / 2 + 1.6, dy + yT + 0.05, 0.2); felt.rotation.y = 0.1;
    body.castShadow = felt.castShadow = true;
    G.scene.add(inst, body, felt);
    G.props = { sticks: inst, body, felt, chalkGeo, markerGeo, stickMat, bodyMat, feltMat, cols: sticks.map((s) => s[2]) };
  }

  const RIBBON_VS = `
uniform vec4 uT[32];
uniform vec4 uA[32];
uniform vec3 uOrigin[5];
uniform vec3 uPal[8];
uniform float uPx;
uniform float uZ;
uniform float uDragId;
uniform vec2 uDrag;
uniform float uGrabS;
uniform float uDragLift;
uniform float uHide;
uniform vec2 uShadowDir;
uniform float uLiftMax;
uniform vec2 uLightDir;
attribute vec4 aR;
attribute vec4 aRP;
attribute vec4 aRN;
attribute vec4 aMeta;
attribute vec4 aStyle;
varying vec3 vCol;
varying float vSide;
varying float vS;
varying float vLift;
varying float vA;
varying float vEdgeL;
flat varying float vVis;
void main() {
  int id = int(aMeta.z + 0.5);
  float t = uT[id >> 2][id & 3];
  float a = uA[id >> 2][id & 3] * uHide;
  float tc = clamp(t, 0.0, 1.0);
  vec2 p = mix(aR.xy, aR.zw, t);
  vec2 pp = mix(aRP.xy, aRP.zw, t);
  vec2 pn = mix(aRN.xy, aRN.zw, t);
  float g = 0.0;
  if (abs(aMeta.z - uDragId) < 0.5) {
    float gd = (aMeta.y - uGrabS) / 150.0;   // pow() of a negative base is undefined in GLSL
    g = exp(-gd * gd);
    vec2 d = uDrag * g;
    p += d; pp += d; pn += d;
  }
  vec2 tg = pn - pp;
  float tl = length(tg);
  tg = tl > 1e-4 ? tg / tl : vec2(1.0, 0.0);
  vec2 nrm = vec2(-tg.y, tg.x);
  // The curve is biased so a ribbon hangs at the top of its flight, then lands.
  float lift = aStyle.z * pow(sin(3.14159265 * tc), 0.7) + uDragLift * g;
  float air = clamp(lift / uLiftMax, 0.0, 1.0);
  float w = aStyle.x * (1.0 + 0.5 * air);
#ifdef SHADOW
  // A soft contact shadow cast by the key pool (60 degrees above the board, upper left): it slides
  // down and right as the ribbon rises and spreads, never a detached blot.
  w = aStyle.x * (1.0 + 2.5 * lift) + lift * 16.0;
  p += uShadowDir * lift / uPx;
  float z = uZ - 0.006;
  a *= step(0.8 * uLiftMax, aStyle.z);   // letters lift without a shadow: forty small shadows read as dirt
#else
  float z = uZ + lift;
#endif
  vec2 q = p + nrm * aMeta.x * w * 0.5;
  vec3 o = uOrigin[int(aStyle.w + 0.5)];
  vec3 world = vec3(o.x + q.x * uPx, o.y - q.y * uPx, o.z + z);
  float cc = floor(aStyle.y / 16.0 + 0.001);
  float ci = aStyle.y - cc * 16.0;
  vCol = mix(uPal[int(ci + 0.5)], uPal[int(cc + 0.5)], smoothstep(0.3, 0.85, tc));
  vSide = aMeta.x;
  vS = aMeta.y;
  vLift = lift;
  vA = a;
  vEdgeL = aMeta.x * dot(nrm, uLightDir);
  vVis = 1.0 - aMeta.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;
  const RIBBON_FS = `
uniform float uChalk;
uniform float uGlow;
uniform float uShadowA;
uniform float uLiftMax;
uniform vec3 uKeyCol;
varying float vEdgeL;
varying vec3 vCol;
varying float vSide;
varying float vS;
varying float vLift;
varying float vA;
flat varying float vVis;
float hsh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hsh(i), hsh(i + vec2(1.0, 0.0)), f.x), mix(hsh(i + vec2(0.0, 1.0)), hsh(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  if (vVis < 0.5 || vA < 0.003) discard;
  float e = abs(vSide);
#ifdef SHADOW
  float k = smoothstep(0.004, 0.05, vLift) * (1.0 - 0.5 * clamp(vLift / uLiftMax, 0.0, 1.0));
  gl_FragColor = vec4(0.0, 0.0, 0.0, (1.0 - e) * (1.0 - e) * k * uShadowA * vA);
#else
  float alpha = 1.0 - smoothstep(0.6, 1.0, e);
  float n = vn(vec2(vS * 0.5, vSide * 1.6)) * 0.6 + vn(vec2(vS * 2.1, vSide * 4.0 + 7.0)) * 0.4;
  alpha *= mix(1.0, 0.25 + 0.75 * smoothstep(0.25, 0.62, n), uChalk);
  float air = clamp(vLift / uLiftMax, 0.0, 1.0);
  vec3 col = vCol;
  col *= mix(1.0, 0.82 + 0.18 * (1.0 - smoothstep(0.35, 1.0, e)), 1.0 - uChalk);
  col = mix(col, vec3(1.0), (1.0 - uChalk) * 0.35 * air * pow(1.0 - e, 6.0));
  // Airborne, the strip is a body: the edge that faces the key catches it, the other falls into shade.
  float lit = clamp(vEdgeL, 0.0, 1.0) * smoothstep(0.15, 0.95, e), shade = clamp(-vEdgeL, 0.0, 1.0) * smoothstep(0.2, 1.0, e);
  col = col * (1.0 - 0.35 * air * shade) + uKeyCol * (0.55 * air * lit);
  alpha = max(alpha, air * lit * 0.85 * (1.0 - smoothstep(0.85, 1.0, e)));
  col *= 1.0 + uGlow * air;
  gl_FragColor = vec4(col, alpha * vA);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

  function buildRibbons3D() {
    const V = MAXR * NP * 2;
    const geo = new THREE.BufferGeometry();
    const attr = (n) => new THREE.BufferAttribute(new Float32Array(V * n), n);
    geo.setAttribute("position", attr(3));
    for (const nm of ["aR", "aRP", "aRN", "aMeta", "aStyle"]) geo.setAttribute(nm, attr(4));
    const idx = new Uint16Array(MAXR * (NP - 1) * 6);
    let k = 0;
    for (let s = 0; s < MAXR; s++) for (let j = 0; j < NP - 1; j++) {
      const a = (s * NP + j) * 2, b = a + 1, c = a + 2, d = a + 3;
      // The last vertex of both triangles is (j + 1, left): the provoking vertex for the flat pen-lift flag.
      idx[k++] = a; idx[k++] = b; idx[k++] = c;
      idx[k++] = b; idx[k++] = d; idx[k++] = c;
    }
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    const uniforms = {
      uT: { value: G.uT }, uA: { value: G.uA }, uOrigin: { value: G.uOrigin }, uPal: { value: G.uPal },
      uPx: { value: PX }, uZ: { value: Z_INK + 0.003 }, uDragId: { value: -1 }, uDrag: { value: new THREE.Vector2() },
      uGrabS: { value: 0 }, uDragLift: { value: 0 }, uHide: { value: 1 }, uShadowDir: { value: new THREE.Vector2(0.49, 0.35) },
      uLiftMax: { value: LIFT }, uLightDir: { value: new THREE.Vector2(-0.81, -0.58) }, uKeyCol: { value: new THREE.Color(0xffe6cc) },
      uChalk: { value: S.dark ? 1 : 0 }, uGlow: { value: S.dark ? 0.35 : 0 }, uShadowA: { value: S.dark ? 0.55 : 0.3 },
    };
    const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS, transparent: true, depthWrite: false });
    const smat = new THREE.ShaderMaterial({ uniforms, vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS, transparent: true, depthWrite: false, defines: { SHADOW: 1 } });
    const rib = new THREE.Mesh(geo, mat), shadow = new THREE.Mesh(geo, smat);
    rib.frustumCulled = shadow.frustumCulled = false;
    rib.renderOrder = 6; shadow.renderOrder = 5;
    G.scene.add(shadow, rib);
    G.rib = rib; G.shadow = shadow; G.ribU = uniforms;
    writeAllRibbons();
  }
  /** Write one ribbon's 64 points (both sides) into the shared buffers. */
  function writeRibbon(slot, rec) {
    const g = G.rib.geometry, A = g.attributes;
    const R = rec.rough, Cl = rec.clean, st = rec.starts;
    const ci = CI[rec.rc] ?? 0, cc = CI[rec.c] ?? 0;
    if (!rec.cum) { rec.cum = [0]; for (let j = 1; j < NP; j++) rec.cum.push(rec.cum[j - 1] + (st[j] ? 0 : dist(Cl[j - 1], Cl[j]))); }
    for (let j = 0; j < NP; j++) {
      const pj = st[j] ? j : j - 1, nj = j + 1 < NP && !st[j + 1] ? j + 1 : j;
      for (let side = 0; side < 2; side++) {
        const v = (slot * NP + j) * 2 + side;
        A.aR.setXYZW(v, R[j][0], R[j][1], Cl[j][0], Cl[j][1]);
        A.aRP.setXYZW(v, R[pj][0], R[pj][1], Cl[pj][0], Cl[pj][1]);
        A.aRN.setXYZW(v, R[nj][0], R[nj][1], Cl[nj][0], Cl[nj][1]);
        A.aMeta.setXYZW(v, side ? 1 : -1, rec.cum[j], slot, st[j]);
        A.aStyle.setXYZW(v, rec.w, ci + cc * 16, rec.lift, rec.page);
      }
    }
  }
  function writeAllRibbons() {
    if (!G?.rib) return;
    for (const rec of content.ribbons) writeRibbon(rec.id, rec);
    for (let k = 0; k < USER_SLOTS; k++) if (userRecs[k]) writeRibbon(USER_BASE + k, userRecs[k]);
    const A = G.rib.geometry.attributes;
    for (const nm of ["aR", "aRP", "aRN", "aMeta", "aStyle"]) { A[nm].clearUpdateRanges(); A[nm].needsUpdate = true; }
    G.rib.geometry.setDrawRange(0, (USER_BASE + USER_SLOTS) * (NP - 1) * 6);
  }
  function writeUserSlot(k) {
    if (!G?.rib) return;
    const slot = USER_BASE + k;
    writeRibbon(slot, userRecs[k]);
    const A = G.rib.geometry.attributes;
    for (const nm of ["aR", "aRP", "aRN", "aMeta", "aStyle"]) {
      A[nm].clearUpdateRanges();
      A[nm].addUpdateRange(slot * NP * 2 * 4, NP * 2 * 4);
      A[nm].needsUpdate = true;
    }
  }

  const DOOR_FS = `
uniform sampler2D map;
uniform float uOpacity;
uniform float uExposure;
varying vec2 vUv;
// Pre-invert NeutralToneMapping (and exposure) so the board frame lands on screen exactly as painted.
vec3 invNeutral(vec3 c) {
  const float S = 0.76;
  const float d = 0.24;
  float np = max(c.r, max(c.g, c.b));
  if (np >= S) { float n2 = min(np, 0.996); float peak = d * d / (1.0 - n2) - d + S; c *= peak / max(np, 1e-5); }
  float m = min(c.r, min(c.g, c.b));
  float off = m < 0.04 ? 0.4 * sqrt(max(m, 0.0)) - m : 0.04;
  return (c + off) / uExposure;
}
void main() {
  gl_FragColor = vec4(invNeutral(texture2D(map, vUv).rgb), uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
  function buildDoor3D() {
    G.bbTex = G.canvasTex(bb);
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: G.bbTex }, uOpacity: { value: 1 }, uExposure: { value: 1 } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: DOOR_FS, transparent: true, depthTest: false, depthWrite: false,
    });
    G.door = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    G.door.renderOrder = 20;
    G.door.frustumCulled = false;
    G.scene.add(G.door);
    sizeDoor();
  }
  /** The door covers exactly the frustum at the cover distance of its page. */
  function sizeDoor() {
    if (!G?.door) return;
    const f = resolveFrame({ page: 0, rect: { x: 0, y: 0, w: content.inkW, h: content.inkH }, cover: true, pitch: 0, yaw: 0 });
    const dz = Z_INK + 0.01, dd = f.d - dz;
    const tv = Math.tan((VFOV() * D2R) / 2), th = tv * (vw() / vh());
    G.door.scale.set(2 * dd * th, 2 * dd * tv, 1);
    G.door.position.z = dz;
  }

  function apply3DTheme() {
    if (!G) return;
    const dark = S.dark, pal = palOf(S.theme);
    G.renderer.toneMappingExposure = 1;
    G.inkU.uExpo.value = 1;
    G.inkU.uUnlit.value = dark ? 0 : 1;
    G.scene.environmentIntensity = dark ? 0.45 : 0.7;
    if (G.grainPass) G.grainPass.uniforms.uVig.value = dark ? 0.6 : 0.2;
    const fogC = dark ? 0x0e1012 : 0xeef0ec;
    G.scene.fog.color.set(fogC);
    G.scene.background.set(fogC);
    G.wallMat.color.set(dark ? WALL.dark : WALL.light);
    if (G.props) {
      const pal = palOf(S.theme), cc = new THREE.Color();
      G.props.sticks.geometry = dark ? G.props.chalkGeo : G.props.markerGeo;
      G.props.stickMat.roughness = dark ? 0.98 : 0.38;
      G.props.cols.forEach((k, n) => { cc.set(pal[k]); G.props.sticks.setColorAt(n, cc); });
      G.props.sticks.instanceColor.needsUpdate = true;
      G.props.bodyMat.color.set(dark ? 0x5b3d26 : 0x22262b);
      G.props.bodyMat.roughness = dark ? 0.62 : 0.4;
      G.props.feltMat.color.set(dark ? 0x3b3f45 : 0x9aa0a7);
    }
    G.frameMat.color.set(dark ? 0x23272c : 0xbfc3c8);
    G.frameMat.roughness = dark ? 0.42 : 0.32;
    for (const po of G.pageObjs) {
      po.board.material = dark ? G.boardMats.dark : G.boardMats.light;
      if (po.ink) {
        po.ink.material.bumpScale = dark ? 0.22 : 0.15;
        po.ink.material.roughness = 1;
        if (po.wet) po.wet.visible = dark;
      }
    }
    G.inkU.uChalk.value = dark ? 1 : 0;
    G.inkU.uGloss.value = dark ? 0 : 1;
    if (G.popMat) G.popMat.color.set(pal.mint);
    const c = new THREE.Color();
    PAL_KEYS.forEach((k, i) => { c.set(pal[k]); G.uPal[i * 3] = c.r; G.uPal[i * 3 + 1] = c.g; G.uPal[i * 3 + 2] = c.b; });
    G.ribU.uChalk.value = dark ? 1 : 0;
    G.ribU.uGlow.value = dark ? 0.35 : 0;
    G.ribU.uShadowA.value = dark ? 0.55 : 0.3;
    G.door.material.uniforms.uExposure.value = G.renderer.toneMappingExposure;
    G.renderer.shadowMap.needsUpdate = true;
    S.dirty = true;
  }

  // ------------------------------------------------------------- 2D mode ---
  function enter2D() {
    S.mode3d = false;
    glCanvas.style.display = "none";
    flat.classList.remove("off");
    S.fs = 1;
    S.tilt = [0, 0];
    S.dirty = true;
  }
  function render2D(p, redraw = true) {
    const g = flat.getContext("2d"), W = flat.width, H = flat.height, dpr = flatDpr;
    const seam = (!o.first && p <= S.sIn) || (!o.last && p >= S.sOut);
    // CSS frame: full-bleed BB in the seams, a tilted board frame otherwise.
    // In a seam the BB is full bleed at once (the content cuts to BB in the same frame), so it matches the neighbour exactly.
    const fsT = seam ? 1 : 0.92;
    S.fs = seam ? 1 : S.fs + (fsT - S.fs) * 0.18;
    if (Math.abs(S.fs - fsT) < 0.001) S.fs = fsT;
    const tiltOK = !seam && !o.reduce && S.beat !== 3 && S.drawing === false && !S.drag;   // pointerId can be 0 (Firefox mouse)
    const tx = tiltOK ? S.ptr[0] * 6 : 0, ty = tiltOK ? -S.ptr[1] * 4 : 0;
    if (seam) { S.tilt[0] = S.tilt[1] = 0; } else { S.tilt[0] += (tx - S.tilt[0]) * 0.12; S.tilt[1] += (ty - S.tilt[1]) * 0.12; }
    const fl = S.flip ? (S.flip.t < 0.5 ? S.flip.t * 180 : (S.flip.t - 1) * 180) : 0;
    S.tfRX = +(S.tilt[1] + fl).toFixed(2); S.tfRY = +S.tilt[0].toFixed(2);   // the overlays map through the same numbers
    const tf = `perspective(1200px) rotateX(${S.tfRX}deg) rotateY(${S.tfRY}deg) scale(${S.fs.toFixed(4)})`;
    if (tf !== S.lastTf) { flat.style.transform = tf; S.lastTf = tf; }
    flat.classList.toggle("framed", !seam);
    if (seam) {
      const k = `bb|${W}|${H}|${S.theme}`;
      if (S.flatKey !== k) { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bb, 0, 0, W, H); S.flatKey = k; }
      return;
    }
    if (!redraw && S.flatKey === "board") return;   // only the CSS frame moved
    S.flatKey = "board";
    const pal = palOf(S.theme), v = view2D();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = S.dark ? "#0e1012" : "#eef0ec";
    g.fillRect(0, 0, W, H);
    const [PW, PH] = pageDims();
    const toS = (wx, wy) => [(vw() / 2 + (wx - v.x) * v.k) * dpr, (vh() / 2 - (wy - v.y) * v.k) * dpr];
    for (let i = 0; i < BOARD_PAGES; i++) {
      const [cx, cy] = pageCenter(i);
      const [x0, y0] = toS(cx - PW / 2, cy + PH / 2), [x1, y1] = toS(cx + PW / 2, cy - PH / 2);
      if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) continue;
      g.save();
      g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = 30 * dpr; g.shadowOffsetX = 14 * dpr; g.shadowOffsetY = 6 * dpr;
      g.fillStyle = pal.board;
      g.beginPath(); g.roundRect(x0, y0, x1 - x0, y1 - y0, 6 * dpr); g.fill();
      g.restore();
      const kg = g.createRadialGradient(x0 + (x1 - x0) * 0.18, y0 - (y1 - y0) * 0.1, 0, x0 + (x1 - x0) * 0.18, y0 - (y1 - y0) * 0.1, Math.hypot(x1 - x0, y1 - y0) * 0.9);
      kg.addColorStop(0, S.dark ? "rgba(255,244,226,0.07)" : "rgba(255,255,255,0.5)"); kg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = kg; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      if (i < INK_PAGES) g.drawImage(pagesRT[i].canvas, x0, y0, x1 - x0, y1 - y0);
      if (i === PG_S3) drawPops2D(g, toS, i);
    }
    // Ribbons in 2D: interpolated points; a drop shadow that grows mid-morph suggests the lift.
    const pxS = v.k * PX * dpr;
    eachRibbon((rec, t, a, page) => {
      if (a <= 0) return;
      const tc = clamp(t, 0, 1), lift = rec.lift * Math.pow(Math.sin(Math.PI * tc), 0.7), L = clamp(lift / LIFT, 0, 1) + (rec.lift < LIFT_LABEL ? Math.sin(Math.PI * tc) * 0.25 : 0);
      const drag = S.drag && S.drag.id === rec.id ? S.drag : null;
      const pts = rec.rough.map((r, j) => {
        let x = lerp(r[0], rec.clean[j][0], t), y = lerp(r[1], rec.clean[j][1], t);
        if (drag) { const gd = ((rec.cum?.[j] ?? 0) - drag.s) / 150, gg = Math.exp(-gd * gd); x += drag.dx * gg; y += drag.dy * gg; }
        const [wx, wy] = inkToWorld(page, x, y);
        return toS(wx, wy);
      });
      g.save();
      g.shadowColor = `rgba(0,0,0,${(0.5 * L).toFixed(3)})`;
      g.shadowBlur = 26 * L * dpr; g.shadowOffsetX = 22 * L * dpr; g.shadowOffsetY = 8 * L * dpr;
      const col = pal[tc > 0.55 ? rec.c : rec.rc];
      unpack(pts, rec.starts).forEach((s) => strokePoly(g, s, rec.w * pxS * (1 + 0.5 * L), col, S.dark));
      g.restore();
    });
  }
  /** A cell's highlight: a quick flash from the digit's first stroke that settles to a faint wash on the newest
   * cell, then to plain chalk. Blending is linear: on the dark board a few per cent already reads as a strong tint. */
  function popFade(pg, k, T) {
    const pp = pg.pops[k], u = (T - pp.t) / 360;
    if (u < 0) return 0;
    const peak = S.dark ? 0.07 : 0.2, rest = S.dark ? 0.012 : 0.04;
    let a = u < 0.25 ? peak * (u / 0.25) : u < 1 ? lerp(peak, rest, (u - 0.25) / 0.75) : rest * clamp(1 - (u - 1) / 3, 0, 1);
    const next = pg.pops[k + 1]?.t ?? Infinity;
    if (T > next) a *= clamp(1 - (T - next) / 300, 0, 1);
    return a;
  }
  function drawPops2D(g, toS, i) {
    const pg = content.pages[PG_S3], T = pagesRT[PG_S3].inkT, pal = palOf(S.theme);
    pg.pops.forEach((pop, k) => {
      const a = popFade(pg, k, T);
      if (a <= 0.002) return;
      const u = clamp((T - pop.t) / 360, 0, 1), z = Math.sin(Math.PI * u);
      const [hw, hh] = [pg.cell[0] / 2 - 7, pg.cell[1] / 2 - 7];
      const [ax, ay] = inkToWorld(i, pop.x - hw, pop.y - hh), [bx, by] = inkToWorld(i, pop.x + hw, pop.y + hh);
      const [x0, y0] = toS(ax, ay), [x1, y1] = toS(bx, by);
      g.save();
      g.globalAlpha = a;
      g.shadowColor = "rgba(0,0,0,0.4)"; g.shadowBlur = 18 * z; g.shadowOffsetX = 10 * z;
      g.fillStyle = pal.mint;
      g.beginPath(); g.roundRect(x0 - z * 3, y0 - z * 3, x1 - x0, y1 - y0, 4); g.fill();
      g.restore();
    });
  }

  // ------------------------------------------------------- ribbon state ---
  function eachRibbon(fn) {
    for (const rec of content.ribbons) fn(rec, G?.uT ? G.uT[rec.id] : rec._t ?? 0, G?.uA ? G.uA[rec.id] : rec._a ?? 0, rec.page);
    for (let k = 0; k < USER_SLOTS; k++) { const r = userRecs[k]; if (r) fn(r, r._t ?? 0, r._a ?? 0, PG_TRY); }
  }
  /** Per-ribbon t and visibility from the page ink times: the only per-frame work for the morphs. */
  function updateRibbons() {
    let any = false;
    for (const rec of content.ribbons) {
      const T = pagesRT[rec.page].inkT;
      let t = 0, a = 0;
      if (!o.reduce && isFinite(rec.tStart)) {
        const u = (T - rec.tStart) / rec.dur;
        if (u >= 0 && u < 1 + 50 / rec.dur) { a = 1; t = rec.kind === "snap" ? ELASTIC(clamp(u, 0, 1)) : inOut(clamp(u, 0, 1)); }
      }
      if (S.drag && S.drag.id === rec.id) { a = 1; t = 1; }
      if (S.flip) a = 0;
      rec._t = t; rec._a = a;
      if (a > 0) any = true;
      if (G) { G.uT[rec.id] = t; G.uA[rec.id] = a; }
    }
    for (let k = 0; k < USER_SLOTS; k++) {
      const r = userRecs[k];
      let t = 0, a = 0;
      if (r && r.shape && r.shape.state === "snapping" && S.shapes.includes(r.shape) && !S.flip) { t = r.shape.t; a = 1; any = true; }
      if (r) { r._t = t; r._a = a; }
      if (G) { G.uT[USER_BASE + k] = t; G.uA[USER_BASE + k] = a; }
    }
    if (G?.ribU) {
      const d = S.drag;
      G.ribU.uDragId.value = d ? d.id : -1;
      if (d) { G.ribU.uDrag.value.set(d.dx, d.dy); G.ribU.uGrabS.value = d.s; G.ribU.uDragLift.value = d.lift; }
      G.ribU.uHide.value = S.flip ? 0 : 1;
    }
    return any || !!S.drag;
  }

  // --------------------------------------------------------------- input ---
  function scrollToP(p) {
    const r = container.getBoundingClientRect();
    const top = r.top + scrollY + p * (container.offsetHeight - innerHeight);
    window.scrollTo({ top, behavior: o.reduce ? "auto" : "smooth" });
  }
  menuBtns.forEach((b, i) => on(b, "click", () => {
    const s3 = S.beat === 4;
    const scripted = s3 ? 6 : 2;
    if (i === scripted) { menuNote.textContent = ""; if (!s3) scrollToP(0.292); else scrollToP(0.86); return; }
    const t = (s3 ? C.menuNote3 : C.menuNote)(MENU[i]);
    menuNote.innerHTML = o.lang === "bn" ? `<span lang="bn">${t}</span>` : t;
  }));
  on(menu, "keydown", (e) => {
    const i = menuBtns.indexOf(document.activeElement);
    const k = e.key;
    if (k === "ArrowRight" || k === "ArrowLeft" || k === "ArrowDown" || k === "ArrowUp") {
      e.preventDefault();
      const n = (i + (k === "ArrowRight" || k === "ArrowDown" ? 1 : -1) + menuBtns.length) % menuBtns.length;
      menuBtns[n].focus();
    }
  });

  if (rmFix) on(rmFix, "click", () => {
    const to = S.fixK >= 0.5 ? 0 : 1;
    gsap.to(S, { fixK: to, duration: 0.2, ease: "none", onUpdate: () => { S.dirty = true; } });
    rmFix.textContent = to ? C.roughBtn : C.fixBtn;
    rmFix.classList.toggle("mint", !to);
  });
  if (rmRough) on(rmRough, "click", () => { S.showRough = !S.showRough; rmRough.textContent = S.showRough ? C.showClean : C.showRough; S.dirty = true; });
  if (rmPlay) on(rmPlay, "click", () => { S.play = true; S.playStart = performance.now(); S.playT = content.pages[PG_S3].marks.Tgrid; S.dirty = true; });
  // The before, on request: a 200 ms crossfade to the rough sketch and back.
  on(roughPill, "click", () => {
    const to = S.roughK >= 0.5 ? 0 : 1;
    gsap.killTweensOf(S, "roughK");
    gsap.to(S, { roughK: to, duration: 0.22, ease: "power1.inOut", onUpdate: () => { S.dirty = true; } });
    roughPill.setAttribute("aria-pressed", String(!!to));
    roughPill.innerHTML = `<i></i>${T1(to ? "hideRough" : "roughBtn")}`;
  });

  // The live lens: drag the object along the axis (or use the arrow keys); the image follows the optics.
  const setLensU = (u) => {
    let cm = clamp(Math.round(u / 10), 9, 70);
    // Magnetic detents at F and 2F (the special cases are worth finding).
    for (const dct of [20, 40]) if (Math.abs(u / 10 - dct) <= 1.5) cm = dct;
    if (cm * 10 === S.lensU) return;
    S.lensU = cm * 10;
    // Hint: "Drag the object" until the first move, then "Now try 2F" until 2F is found.
    if (S.lensHint === 0) S.lensHint = 1;
    if (S.lensHint === 1 && cm === 40) S.lensHint = 2;
    grip.setAttribute("aria-valuenow", String(cm));
    grip.setAttribute("aria-valuetext", `u = ${cm} cm`);
    grip.classList.add("used");
    S.dirty = true;
    if (voice && performance.now() - S.lastTap > 60) { S.lastTap = performance.now(); voice.tick(); }
    if (lensHint.dataset.k !== String(S.lensHint)) { lensHint.dataset.k = String(S.lensHint); lensHint.innerHTML = S.lensHint === 1 ? T1("try2F") : `${T1("dragObj")} ↔`; S.hintW = 0; }
  };
  const gripInk = (e) => {
    const r = stage.getBoundingClientRect();
    const [x] = screenToInk(PG_S1, e.clientX - r.left, e.clientY - r.top);
    const X = content.pages[PG_S1].lens.X;
    // Ink x back to design x (X.pt is a scale about a fixed centre).
    const [ax] = X.pt(0, 0), [bx] = X.pt(1000, 0);
    return ((x - ax) / (bx - ax)) * 1000;
  };
  on(grip, "pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    try { grip.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    S.lensDrag = { pid: e.pointerId, off: (LENS.x - S.lensU) - gripInk(e) };
    grip.classList.add("drag");
    S.dirty = true;
  });
  on(grip, "pointermove", (e) => {
    const d = S.lensDrag;
    if (!d || e.pointerId !== d.pid) return;
    setLensU(LENS.x - (gripInk(e) + d.off));
  });
  const gripUp = (e) => {
    const d = S.lensDrag;
    if (!d || e.pointerId !== d.pid) return;
    S.lensDrag = null;
    grip.classList.remove("drag");
    S.dirty = true;
  };
  on(grip, "pointerup", gripUp);
  on(grip, "pointercancel", gripUp);
  on(grip, "keydown", (e) => {
    const step = { ArrowLeft: 10, ArrowDown: 10, ArrowRight: -10, ArrowUp: -10, PageUp: -50, PageDown: 50 }[e.key];
    if (step) { e.preventDefault(); setLensU(S.lensU + step); }
    else if (e.key === "Home") { e.preventDefault(); setLensU(700); }
    else if (e.key === "End") { e.preventDefault(); setLensU(90); }
  });

  adderBtns.forEach((b, n) => on(b, "click", () => {
    const k = n ? "b" : "a";
    S.adder[k] ^= 1;
    b.textContent = String(S.adder[k]);
    b.setAttribute("aria-pressed", String(!!S.adder[k]));
    adderUI.classList.add("used");
    voice?.tick();
    S.dirty = true;
  }));
  on(trybox, "pointerenter", () => { if (!S.tryTouched) { S.tryTouched = true; trybox.classList.remove("demo"); S.shapeVer++; S.dirty = true; } });

  // Pull a stroke like a spring (S1 rest, fine pointers).
  on(stage, "pointerdown", (e) => {
    if (o.reduce || e.pointerType === "touch" || S.beat !== 1 || e.button !== 0) return;
    if (e.target.closest?.("button, .ai-wrap, .trybox, .lens-grip, a, input")) return;
    if (!content || pagesRT[PG_S1].inkT < content.pages[PG_S1].marks.Tfix || lensLive() || S.roughK > 0) return;
    const r = stage.getBoundingClientRect();
    const [ix, iy] = screenToInk(PG_S1, e.clientX - r.left, e.clientY - r.top);
    const tol = 22 / (S.portrait ? 0.7 : 1);
    let best = null, bd = tol, bj = 0;
    for (const id of content.pages[PG_S1].mine) {
      const rec = content.ribbons[id];
      rec.clean.forEach((q, j) => { const d = Math.hypot(q[0] - ix, q[1] - iy); if (d < bd) { bd = d; best = rec; bj = j; } });
    }
    if (!best) return;
    if (!best.cum) { best.cum = [0]; for (let j = 1; j < NP; j++) best.cum.push(best.cum[j - 1] + (best.starts[j] ? 0 : dist(best.clean[j - 1], best.clean[j]))); }
    e.preventDefault();
    if (S.drag) gsap.killTweensOf(S.drag);
    S.drag = { id: best.id, s: best.cum[bj], start: [ix, iy], dx: 0, dy: 0, lift: 0, pid: e.pointerId, held: true };
    try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    S.dirty = true;
  });
  on(stage, "pointermove", (e) => {
    const d = S.drag;
    if (!d || !d.held || e.pointerId !== d.pid) return;
    const r = stage.getBoundingClientRect();
    const [ix, iy] = screenToInk(PG_S1, e.clientX - r.left, e.clientY - r.top);
    let dx = ix - d.start[0], dy = iy - d.start[1];
    const m = Math.hypot(dx, dy);
    if (m > 600) { dx *= 600 / m; dy *= 600 / m; }
    d.dx = dx * 0.3; d.dy = dy * 0.3;   // it resists: 1 px of drag moves the stroke 0.3 px
    d.lift = Math.min(0.1, Math.hypot(d.dx, d.dy) * 0.0012);
    S.dirty = true;
  });
  const release = (e) => {
    const d = S.drag;
    if (!d || !d.held || e.pointerId !== d.pid) return;
    d.held = false;
    voice?.tap(300, S.dark);
    // The spring decides when the stroke is home: ending on the shorter lift tween cut the spring off mid-swing.
    gsap.to(d, { lift: 0, duration: 0.5, ease: "power2.out" });
    gsap.to(d, { dx: 0, dy: 0, duration: 0.9, ease: "elastic.out(1,0.35)", onUpdate: () => { S.dirty = true; }, onComplete: () => { if (S.drag === d) { S.drag = null; S.dirty = true; } } });
  };
  on(stage, "pointerup", release);
  on(stage, "pointercancel", release);

  // Try it: draw in the box; a known shape snaps on a spring.
  let userCount = 0;
  const tryPt = (e) => {
    const r = stage.getBoundingClientRect();
    const [x, y] = screenToInk(PG_TRY, e.clientX - r.left, e.clientY - r.top);
    const b = content.pages[PG_TRY].tryBox;
    return [clamp(x, b.x0 + 4, b.x1 - 4), clamp(y, b.y0 + 4, b.y1 - 4)];
  };
  const syncUndo = () => undoBtn.classList.toggle("on", S.shapes.length > 0);
  on(trybox, "pointerdown", (e) => {
    if (S.beat !== 3 || e.target.closest?.("button")) return;
    e.preventDefault();
    if (!S.tryTouched) { S.tryTouched = true; trybox.classList.remove("demo"); }
    try { trybox.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    trybox.classList.add("used");
    S.live = [tryPt(e)];
    S.drawing = e.pointerId;
    msg.textContent = "";
    S.shapeVer++;
    S.dirty = true;
  });
  on(trybox, "pointermove", (e) => {
    if (S.drawing !== e.pointerId || !S.live) return;
    const q = tryPt(e), last = S.live[S.live.length - 1];
    if (dist(q, last) >= 2) { S.live.push(q); S.shapeVer++; S.dirty = true; }
  });
  const finishTry = (e) => {
    if (S.drawing !== e.pointerId) return;
    S.drawing = false;
    const raw = S.live;
    S.live = null;
    S.shapeVer++;
    S.dirty = true;
    if (!raw || raw.length < 3 || polyLen(raw) < 12) return;
    const res = recognise(raw);
    const sh = { raw, state: "raw", t: 0 };
    if (res) {
      const k = userCount++ % USER_SLOTS;
      const rp = pack([raw]), cp = pack([res.clean]);
      userRecs[k] = { rough: rp.pts, clean: cp.pts, starts: cp.starts, w: 3.6, c: "ink", rc: "ink", lift: POP * 3, page: PG_TRY, shape: sh };
      sh.cleanPts = res.clean;
      sh.slot = k;
      writeUserSlot(k);
      voice?.tick();
      if (o.reduce) { sh.state = "clean"; sh.t = 1; }
      else {
        sh.state = "snapping";
        gsap.to(sh, { t: 1, duration: 0.6, ease: "elastic.out(1,0.5)", onUpdate: () => { S.dirty = true; }, onComplete: () => { sh.state = "clean"; S.shapeVer++; S.dirty = true; } });
      }
      msg.innerHTML = o.lang === "bn" ? `<span lang="bn">${C.snapped[res.kind]}</span>` : C.snapped[res.kind];
    } else msg.innerHTML = o.lang === "bn" ? `<span lang="bn">${C.fail}</span>` : C.fail;
    S.shapes.push(sh);
    syncUndo();
  };
  on(trybox, "pointerup", finishTry);
  on(trybox, "pointercancel", finishTry);
  const undo = () => {
    const sh = S.shapes.pop();
    if (!sh) return;
    gsap.killTweensOf(sh);
    sh.state = "gone";
    msg.textContent = "";
    S.shapeVer++;
    S.dirty = true;
    syncUndo();
    if (!S.shapes.length) trybox.classList.remove("used");
  };
  on(undoBtn, "click", (e) => { e.stopPropagation(); undo(); });
  on(undoBtn, "pointerdown", (e) => e.stopPropagation());
  on(document, "keydown", (e) => {
    if (!S.inView) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && S.beat === 3 && S.shapes.length) { e.preventDefault(); undo(); }
  });
  on(window, "pointermove", (e) => {
    if (e.pointerType === "touch") return;
    S.ptr[0] = clamp((e.clientX / innerWidth - 0.5) * 2, -1, 1);
    S.ptr[1] = clamp((e.clientY / innerHeight - 0.5) * 2, -1, 1);
  }, { passive: true });

  // --------------------------------------------------------------- sound ---
  let voice = null;
  function syncVoice() {
    const want = !!(o.shared?.soundOn && o.shared?.audio);
    if (want && !voice) { try { voice = makeVoice(o.shared.audio); } catch { voice = null; } }
    if (!want && voice) { voice.stop(); voice = null; }
  }
  on(window, "rupok:sound", (e) => {
    if (e.detail && typeof e.detail === "object") {
      if ("on" in e.detail) o.shared.soundOn = !!e.detail.on;
      if ("soundOn" in e.detail) o.shared.soundOn = !!e.detail.soundOn;
      if (e.detail.audio) o.shared.audio = e.detail.audio;
    }
    syncVoice();
  });
  syncVoice();

  // --------------------------------------------------------------- theme ---
  function applyTheme(theme) {
    S.theme = theme;
    S.dark = theme === "dark";
    container.classList.toggle("light", !S.dark);
    const keep = pagesRT.map((rt) => rt.inkT);
    buildAll();
    pagesRT.forEach((rt, i) => { rt.inkT = rt.prevT = keep[i] ?? rt.inkT; });
    writeAllRibbons();
    paintBB();
    apply3DTheme();
    S.dirty = true;
  }
  on(window, "rupok:theme", (e) => {
    const theme = e.detail?.theme === "light" ? "light" : e.detail?.theme === "dark" ? "dark" : null;
    if (!theme || theme === (S.flip?.to ?? S.theme)) return;
    if (!content) {   // still waiting for fonts: remember it, so the first build uses it
      S.theme = theme; S.dark = theme === "dark";
      paintBB();
      const g = flat.getContext("2d"); g.drawImage(bb, 0, 0, flat.width, flat.height); S.flatKey = `bb|${flat.width}|${flat.height}|${S.theme}`;
      return;
    }
    if (!S.ready || !S.inView) { applyTheme(theme); return; }
    if (o.reduce) {
      glCanvas.classList.add("dip");
      flat.style.opacity = "0";
      setTimeout(() => { if (!S.alive) return; applyTheme(theme); glCanvas.classList.remove("dip"); flat.style.opacity = ""; }, 100);
      return;
    }
    // A theme change is a moment: every visible board flips about its horizontal axis.
    if (S.flip) gsap.killTweensOf(S.flip);
    const f = (S.flip = { t: 0, swapped: false, to: theme });
    gsap.to(f, {
      t: 1, duration: 0.7, ease: "expo.inOut",
      onUpdate: () => { if (!f.swapped && f.t >= 0.5) { f.swapped = true; applyTheme(theme); } S.dirty = true; },
      onComplete: () => { if (!f.swapped) applyTheme(theme); if (S.flip === f) S.flip = null; S.dirty = true; },
    });
  });

  // ------------------------------------------------------------- the loop ---
  function updateCamera(dt, snap = false) {
    const p = S.pT;
    const tgt = copyPose(_tgt, o.reduce ? (S.reducePose ?? (S.reducePose = restPoseFor(beatAt(p)))) : poseAt(camP(p)));
    const seam = (!o.first && p <= S.sIn) || (!o.last && p >= S.sOut);
    const nearSeam = (!o.first && p <= S.sIn + 0.03) || (!o.last && p >= S.sOut - 0.03);
    const k2 = 1 - Math.exp(-dt / 0.2);
    const pk = S.mode3d && !o.reduce && !nearSeam && S.drawing === false && !S.drag ? 1 : 0;
    S.ptrS[0] += (S.ptr[0] * pk - S.ptrS[0]) * k2;
    S.ptrS[1] += (S.ptr[1] * pk - S.ptrS[1]) * k2;
    if (!seam) {   // the cover pose is exact: no parallax inside a seam
      tgt.yaw += S.ptrS[0] * PARALLAX;
      tgt.pitch -= S.ptrS[1] * PARALLAX;
    }
    const prev = S.cam ? copyPose(_prev, S.cam) : null;
    if (!S.cam) S.cam = newPose();
    if (!prev || snap || o.reduce || seam) copyPose(S.cam, tgt);
    else {
      const c = S.cam, k = 1 - Math.exp(-dt / 0.16), cap = 25 * dt;
      c.x += (tgt.x - c.x) * k; c.y += (tgt.y - c.y) * k;
      c.sx += (tgt.sx - c.sx) * k; c.sy += (tgt.sy - c.sy) * k;
      c.d = Math.exp(Math.log(c.d) + (Math.log(tgt.d) - Math.log(c.d)) * k);
      c.yaw += clamp((tgt.yaw - c.yaw) * k, -cap, cap);
      c.pitch += clamp((tgt.pitch - c.pitch) * k, -cap, cap);
      c.page += (tgt.page - c.page) * k;
    }
    const c = S.cam;
    const moved = !prev || Math.abs(c.x - prev.x) + Math.abs(c.y - prev.y) + Math.abs(c.d - prev.d) * 0.2 + (Math.abs(c.yaw - prev.yaw) + Math.abs(c.pitch - prev.pitch)) * 0.02 > 1e-5;
    if (S.mode3d && G) {
      const cam = G.camera, yw = c.yaw * D2R, pt = c.pitch * D2R;
      cam.position.set(c.x + c.d * Math.sin(yw) * Math.cos(pt), c.y + c.d * Math.sin(pt), c.d * Math.cos(yw) * Math.cos(pt));
      cam.lookAt(c.x, c.y, 0);
      cam.updateMatrixWorld();
      // The key pool rides with the subject: from the upper left, about 60° above the board, aimed so the
      // pool's centre lands on the subject (a low light slides its hot spot toward itself, off the subject).
      const sd = clamp(c.d * 0.55, 5, 14);
      G.spot.position.set(c.sx - sd * 0.42, c.sy + sd * 0.3, sd * 0.86);
      G.spot.target.position.set(c.sx + c.d * 0.06, c.sy - c.d * 0.04, 0);
      G.spot.intensity = SPOT_K[S.dark ? "dark" : "light"] * sd;
      G.spot.angle = clamp(0.28 + 0.018 * c.d, 0.36, 0.6);
      G.spot.target.updateMatrixWorld();
    }
    return moved;
  }

  /** The screen rectangle of an ink rectangle on a page. */
  const _sr = { x: 0, y: 0, w: 0, h: 0 };
  /** (Returns a shared record: read it before the next call.) */
  function screenRect(page, r) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < 4; k++) {
      const q = inkToScreen(page, k === 1 || k === 2 ? r.x + r.w : r.x, k >= 2 ? r.y + r.h : r.y), qx = q[0], qy = q[1];
      if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy;
    }
    _sr.x = x0; _sr.y = y0; _sr.w = x1 - x0; _sr.h = y1 - y0;
    return _sr;
  }
  const setTf = (elm, x, y) => { const tf = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; if (elm.style.transform !== tf) elm.style.transform = tf; };
  const setWH = (elm, w, h) => { const W = `${Math.round(w)}px`, H = `${Math.round(h)}px`; if (elm.style.width !== W) elm.style.width = W; if (elm.style.height !== H) elm.style.height = H; };
  const fmt = (x, dp = 1) => { if (!isFinite(x)) return "∞"; const k = 10 ** dp, r = Math.round(x * k) / k; return (r < 0 ? "−" : "") + String(Math.abs(r)); };
  const TOP_SAFE = 64;   // below the shell's top bar
  function updateDom(p) {
    // captions
    let ci = capFor(p);
    if (ci === 1) {
      const pc = camP(p), f = content.pages[PG_S2].focusSeq.find((g) => pc < g.e + 0.008);
      if (f && pc < P_MONEY && groupSide(f) === "left") ci = 4;
    }
    for (let i = 0; i < caps.length; i++) caps[i].classList.toggle("on", i === ci);
    scrim.classList.toggle("on", ci >= 0 && ci !== 4);
    scrimR.classList.toggle("on", ci === 4);
    demo.classList.toggle("on", (S.beat === 1 && p >= 0.18) || (S.beat === 4 && p >= 0.77));
    chipOff.classList.toggle("on", S.beat === 2 && p >= P_S2 + 0.005);

    // AI ▾ menu, one row centred over the selection: Fix this on S1, your own words on S3.
    const pg0 = content.pages[PG_S1], T0 = pagesRT[PG_S1].inkT, mk = pg0.marks;
    const pg3 = content.pages[PG_S3], T3 = pagesRT[PG_S3].inkT, m3 = pg3.marks;
    const on1 = !o.reduce && S.beat === 1 && T0 >= mk.Tl - 80 && T0 < mk.Tm + 320;
    const on3 = !o.reduce && S.beat === 4 && T3 >= m3.Tl - 80 && T3 < m3.Tm + 260;
    const menuOn = on1 || on3;
    if (menuOn) {
      const r = on1 ? screenRect(PG_S1, pg0.lassoBox) : screenRect(PG_S3, pg3.lassoBox);
      if (!S.menuWH) S.menuWH = [menuWrap.offsetWidth || 760, menuWrap.offsetHeight || 46];
      const [mw, mh] = S.menuWH;
      setTf(menuWrap, clamp(r.x + r.w / 2 - mw / 2, 16, vw() - mw - 16), Math.max(TOP_SAFE, r.y - mh - 14));
    }
    if (menuWrap.classList.contains("on") !== menuOn || S.menuFor !== (on3 ? 3 : 1)) {
      menuWrap.classList.toggle("on", menuOn);
      menuBtns.forEach((b) => { b.tabIndex = menuOn ? 0 : -1; });
      if (!menuOn) menuNote.textContent = "";
      S.menuFor = on3 ? 3 : 1;
      if (menuOn && menu.scrollWidth > menu.clientWidth + 2) {
        const b = on3 ? ownBtnMenu : fixBtnMenu;
        menu.scrollLeft = Math.max(0, b.offsetLeft - (menu.clientWidth - b.offsetWidth) / 2);
      }
    }
    fixBtnMenu.classList.toggle("lit", on1 && T0 >= mk.Tm - 420);
    ownBtnMenu.classList.toggle("lit", on3 && T3 >= m3.Tm - 380);

    // Try it: the box is on screen for the whole beat.
    const tryOn = S.beat === 3 && S.ready;
    trybox.classList.toggle("on", tryOn);
    if (tryOn) {
      const r = screenRect(PG_TRY, content.pages[PG_TRY].tryRect);
      setTf(trybox, r.x, r.y);
      setWH(trybox, r.w, r.h);
    }

    // The live lens: the grip on the object and the readout under the diagram.
    const lensOn = S.ready && S.beat === 1 && T0 >= mk.Tfix && fixAmt() >= 1 && !S.flip;
    grip.classList.toggle("on", lensOn);
    lensRead.classList.toggle("on", lensOn);
    roughPill.style.visibility = S.beat === 1 && T0 >= mk.Tfix ? "" : "hidden";
    if (grip.tabIndex !== (lensOn ? 0 : -1)) grip.tabIndex = lensOn ? 0 : -1;
    if (lensOn) {
      const X = pg0.lens.X, ox = LENS.x - S.lensU;
      const [tx, ty] = X.pt(ox, LENS.axisY - LENS.objH - 14), [fx, fy] = X.pt(ox, LENS.axisY);
      const [ax, ay] = inkToScreen(PG_S1, tx, ty), [bx, by] = inkToScreen(PG_S1, fx, fy);
      setTf(grip, (ax + bx) / 2 - 24, ay);
      setWH(grip, 48, Math.max(40, by - ay));
      const sol = lensSolve(S.lensU), u = S.lensU / 10;
      const key = `${S.lensU}`;
      if (lensRead.dataset.k !== key) {
        lensRead.dataset.k = key;
        const sep = '<span class="sep">·</span>';
        lensRead.innerHTML = `u = <b>${fmt(u)} cm</b>${sep}v = <b>${sol.kind === "inf" ? "∞" : fmt(sol.v / 10) + " cm"}</b>${sep}m = <b>${sol.kind === "inf" ? "∞" : (sol.m > 0 ? "+" : "") + fmt(sol.m, 2)}</b>`;
        S.readW = 0;
      }
      if (!S.readW) S.readW = lensRead.offsetWidth || 260;
      const r = screenRect(PG_S1, pg0.lassoBox);
      setTf(lensRead, clamp(r.x + r.w / 2 - S.readW / 2, 12, vw() - S.readW - 12), Math.min(r.y + r.h + 12, vh() - 56));
      // The hint is pinned under the axis, below the grip, clear of the rays.
      const Ls = pg0.lens, [hx, hy] = X.pt(ox, LENS.axisY + Ls.eff * 2.9), [sx, sy] = inkToScreen(PG_S1, hx, hy);
      if (!S.hintW) S.hintW = lensHint.offsetWidth || 130;
      setTf(lensHint, clamp(sx - S.hintW / 2, 12, vw() - S.hintW - 12), sy - 8);
    }
    lensHint.classList.toggle("on", lensOn && S.lensHint < 2);

    // The live half adder (switched on in syncAdder, before the pages paint).
    if (S.adderOn) {
      const A = content.pages[PG_S2].adder;
      for (let n = 0; n < 2; n++) { const [ix, iy] = A.pt(30, n ? 160 : 120), [sx, sy] = inkToScreen(PG_S2, ix, iy); setTf(adderBtns[n], sx, sy); }
      const [hx, hy] = A.pt(58, 446), [sx, sy] = inkToScreen(PG_S2, hx, hy);
      setTf(adderHint, sx, sy);
    }

    // S3: the prompt bar attaches to the selection and types itself (a clip, so Bangla is never split).
    const promptOn = S.beat === 4 && (o.reduce || T3 >= m3.Tm - 60);
    prompt.classList.toggle("on", promptOn);
    if (promptOn) {
      const r = screenRect(PG_S3, pg3.lassoBox);
      if (!S.promptWH) S.promptWH = [prompt.offsetWidth || 420, prompt.offsetHeight || 44];
      const [pw, ph] = S.promptWH;
      setTf(prompt, clamp(r.x + r.w / 2 - pw / 2, 16, vw() - pw - 16), Math.max(TOP_SAFE, r.y - ph - 14));
      const f = o.reduce ? 1 : clamp((T3 - m3.Tm) / (m3.Tprompt - m3.Tm - 250), 0, 1);
      const cp = `inset(0 ${((1 - f) * 100).toFixed(1)}% 0 0)`;
      if (promptText.style.clipPath !== cp) promptText.style.clipPath = cp;
    }
  }

  function landings(i, a, b) {
    if (!voice || b <= a || b - a > 1500) return;
    const now = performance.now();
    for (const id of content.pages[i].mine) {
      const r = content.ribbons[id];
      if (r.land > a && r.land <= b && now - S.lastTap > 28) {
        S.lastTap = now;
        if (r.kind === "snap") voice.tick(); else voice.tap(r.len, S.dark);
      }
    }
  }

  const _pm = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _ps = new THREE.Vector3(), _pv = new THREE.Vector3();
  function updatePops() {
    if (!G?.pops) return false;
    const pg = content.pages[PG_S3], T = pagesRT[PG_S3].inkT;
    // Outside [first pop, last pop + 1.5 s] nothing changes.
    const lo = clamp(T, pg.pops[0].t - 1, pg.pops[pg.pops.length - 1].t + 1500);
    if (lo === G.popSig) return false;
    G.popSig = lo;
    const [W, H] = pageDims();
    const m = _pm, q = _pq, s = _ps, v = _pv;
    pg.pops.forEach((pp, k) => {
      const u = (T - pp.t) / 360;
      const shown = u >= 0;
      v.set(-W / 2 + pp.x * PX, H / 2 - pp.y * PX, Z_INK + 0.008 + CELL_POP * Math.sin(Math.PI * clamp(u, 0, 1)));
      s.setScalar(shown ? 1 : 0.0001);
      m.compose(v, q, s);
      G.pops.setMatrixAt(k, m);
      G.popFade.setX(k, popFade(pg, k, T));
    });
    G.pops.instanceMatrix.needsUpdate = true;
    G.popFade.needsUpdate = true;
    return true;
  }

  /** Runs before the page paint, so the adder's wires are drawn in the same frame its switches appear. */
  function syncAdder() {
    const adOn = !!content.pages[PG_S2].adder && adderLive() && S.ready;
    if (adOn !== S.adderOn) { S.adderOn = adOn; adderUI.classList.toggle("on", adOn); adderBtns.forEach((b) => { b.tabIndex = adOn ? 0 : -1; }); S.dirty = true; }
  }
  const lastTip = { ok: false, i: -1, T: -1, x: 0, y: 0 };
  function tick() {
    if (!S.alive || !content) return;
    const now = performance.now();
    const dtMs = S.lastNow ? Math.min(100, now - S.lastNow) : 16.7;
    // Ink keeps real time on a slow device (a long frame must not stall the writing); the ticker stops when hidden.
    const dtInk = S.lastNow ? Math.min(250, now - S.lastNow) : 16.7;
    S.lastNow = now;
    const dt = dtMs / 1000;
    const p = S.pT;
    S.p = p;

    // beats: clock, reduced-motion cuts
    const beat = beatAt(p);
    if (beat !== S.beat) {
      const was = S.beat;
      S.beat = beat;
      window.dispatchEvent(new CustomEvent("rupok:clock", { detail: { time: "10:20", timeBn: bnNum("10:20"), label: "Period 4", labelBn: "৪র্থ পিরিয়ড", chapter: "05", module: MOD } }));
      if (o.reduce) {
        if (was < 0) S.reducePose = restPoseFor(beat);
        else {
          glCanvas.classList.add("dip");
          clearTimeout(S.dipT);
          S.dipT = setTimeout(() => { S.reducePose = restPoseFor(S.beat); glCanvas.classList.remove("dip"); S.dirty = true; }, 100);
        }
      }
      S.dirty = true;
    }
    if (S.play) {
      S.playT = content.pages[PG_S3].marks.Tgrid + (now - S.playStart);
      if (S.playT >= content.pages[PG_S3].end) { S.play = false; }
    }

    // Ink times chase their targets: at least 4× real time, faster when far behind (an exponential
    // catch-up, τ 280 ms), so the pen never jumps and never trails the scroll by more than a moment.
    const moved = updateCamera(dt);
    if (G?.gov?.pendingResize && !moved) { G.gov.pendingResize = false; resize3D(); }   // quality steps land at rests
    const pagef = S.cam.page;
    let inkChanged = false;
    // Neighbour pages step back, so a pulled-back shot never shows a slice of someone else's writing.
    if (G) for (let i = 0; i < INK_PAGES; i++) {
      const po = G.pageObjs[i], op = 1 - 0.9 * sstep(0.5, 0.85, Math.abs(i - pagef));
      if (po?.ink && Math.abs(po.ink.material.opacity - op) > 0.002) { po.ink.material.opacity = op; S.dirty = true; }
    }
    if (tryDemoOn()) { const f = Math.floor(now / 33); if (f !== S.demoF) { S.demoF = f; S.dirty = true; } }   // the ghost hand runs at 30 fps
    syncAdder();
    for (let i = 0; i < INK_PAGES; i++) {
      const rt = pagesRT[i], tgt = inkTarget(i);
      if (o.reduce || Math.abs(i - pagef) > 1.2) rt.inkT = tgt;
      else {
        const gap = tgt - rt.inkT, rate = Math.max(4 * dtInk, Math.abs(gap) * (1 - Math.exp(-dtInk / 280)));
        rt.inkT += clamp(gap, -rate, rate);
      }
      if (rt.inkT !== rt.prevT) { if (Math.abs(i - pagef) < 0.6) landings(i, rt.prevT, rt.inkT); rt.prevT = rt.inkT; inkChanged = true; }
    }
    const ribAnim = updateRibbons();

    // repaint the ink canvases that changed (and only those near the camera)
    // (the signature only depends on ink time and state that sets S.dirty, so it is skipped when
    // neither moved; uploads are capped at 60 a second, as on a 120 Hz screen this ran 120×)
    for (let i = 0; i < INK_PAGES; i++) {
      if (Math.abs(i - pagef) > 1.05 && S.mode3d) continue;
      const rt = pagesRT[i];
      if (!S.dirty && rt.inkT === rt.sigT && rt.sig) continue;
      if (now - (rt.paintAt ?? 0) < 15.5) { S.pendingPaint = true; continue; }
      const sig = pageSig(i);
      rt.sigT = rt.inkT;
      if (sig !== rt.sig) {
        rt.sig = sig;
        rt.paintAt = now;
        paintPage(i);
        const po = G?.pageObjs?.[i];
        if (po?.tex) po.tex.needsUpdate = true;
        S.dirty = true;
        if (S.mode3d) {
          const any = paintWet(i);
          const ws = any ? sig : "empty";
          if (ws !== rt.wetSig) { rt.wetSig = ws; if (po?.wetTex) po.wetTex.needsUpdate = true; }
        }
      }
    }

    // writing voice: speed of the pen on the page in view
    if (voice) {
      // tip() walks the timeline and allocates: only ask it when this page's ink time moved.
      const i = clamp(Math.round(pagef), 0, INK_PAGES - 1), T = pagesRT[i].inkT;
      let speed = 0;
      if (lastTip.i !== i || lastTip.T !== T) {
        const tp = penEnd(content.pages[i].tl, T) < 0 ? tip(content.pages[i].tl, T) : null;
        if (tp && tp.active && lastTip.ok && lastTip.i === i) speed = Math.hypot(tp.x - lastTip.x, tp.y - lastTip.y) / Math.max(1, dtMs);
        lastTip.ok = !!tp; lastTip.i = i; lastTip.T = T;
        if (tp) { lastTip.x = tp.x; lastTip.y = tp.y; }
      }
      voice.write(speed, S.dark ? "chalk" : "marker");
    }

    updateDom(p);
    const popsChanged = updatePops();
    // leaving: the stage fades out across the outgoing seam
    const so = !o.last && p >= S.sOut ? clamp(1 - (p - S.sOut) / (1 - S.sOut), 0, 1) : 1;
    if (so !== S.so) { stage.style.opacity = so === 1 ? "" : so.toFixed(3); S.so = so; }

    if (S.mode3d && G) render3D(p, dtMs, moved || inkChanged || ribAnim || popsChanged || !!S.flip || S.dirty);
    else render2D(p, moved || inkChanged || ribAnim || S.dirty || !!S.flip);
    S.dirty = !!S.pendingPaint;   // a deferred page paint keeps the next frame dirty
    S.pendingPaint = false;
    if (dbg && now - (S.dbgT ?? 0) > 400) {
      S.dbgT = now;
      const inf = G?.renderer?.info?.render;
      dbg.textContent = `${MOD} p ${p.toFixed(3)} beat ${S.beat}\nfps ${(1000 / dtMs).toFixed(0)}  dpr step ${G?.gov?.step ?? "-"}${G?.gov?.bloomOff ? " (no bloom)" : ""}\ncalls ${inf?.calls ?? "-"}  tris ${inf?.triangles ?? "-"}\n${S.mode3d ? "webgl" : "2d"}  venn ok ${VENN_CHECK}\nT3 ${pagesRT[PG_S3].inkT.toFixed(0)} end ${content.pages[PG_S3].end.toFixed(0)} pop9 ${content.pages[PG_S3].pops[9].t.toFixed(0)} fade ${G?.popFade ? Array.from(G.popFade.array).map((v) => v.toFixed(2)).join(",") : "-"}`;
    }
  }

  function render3D(p, dtMs, needed) {
    const seamIn = !o.first && p <= S.sIn, seamOut = !o.last && p >= S.sOut;
    // door: the Blank Board on the screen being entered or left
    const din = !o.first ? 1 - sstep(S.sIn, S.sIn + 0.025, p) : 0;
    const dout = !o.last ? sstep(S.sOut - 0.02, S.sOut, p) : 0;
    const door = Math.max(din, dout);
    const dp = p < 0.5 ? PG_S1 : PG_EXIT;
    G.door.position.x = S.portrait ? 0 : dp * (PAGE_W + GUTTER_L);
    G.door.position.y = S.portrait ? -dp * (PAGE_W + GUTTER_P) : 0;
    G.door.visible = door > 0.001;
    G.door.material.uniforms.uOpacity.value = door;
    if (G.composer) {
      // The inverse-tone-mapped whiteboard door is HDR (about 1.24 at the paper white), so bloom must
      // be gone well before the door is: a linear fade gave the light-theme seam a white halo.
      G.bloom.strength = G.gov.bloomOff ? 0 : BLOOM * Math.pow(1 - door, 3);
      G.bloom.enabled = !G.gov.bloomOff && S.dark;   // the whiteboard is HDR white: bloom there only greys the ink
      G.grainPass.uniforms.uAmt.value = 0.02 * (1 - door);
      G.grainPass.uniforms.uVig.value = (S.dark ? 0.6 : 0.2) * (1 - door);
      G.grainPass.uniforms.uTone.value = (S.dark ? 1 : 0) * (1 - door);
    }
    // theme flip
    const fl = S.flip ? (S.flip.t < 0.5 ? S.flip.t * Math.PI : (S.flip.t - 1) * Math.PI) : 0;
    for (const grp of G.groups) if (grp.rotation.x !== fl) { grp.rotation.x = fl; G.flipShadowT = (G.flipShadowT ?? 0) + 1; }
    if (S.flip && performance.now() - (G.lastShadow ?? 0) > 33) { G.renderer.shadowMap.needsUpdate = true; G.lastShadow = performance.now(); }
    if (!S.flip && fl === 0 && G.flipShadowT) { G.flipShadowT = 0; G.renderer.shadowMap.needsUpdate = true; }

    // seams: the flat BB takes over at the cover pose
    const wantFlat = seamIn || seamOut;
    if (wantFlat) {
      const k = `bb|${flat.width}|${flat.height}|${S.theme}`;
      if (S.flatKey !== k) { const g = flat.getContext("2d"); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bb, 0, 0, flat.width, flat.height); S.flatKey = k; }
      if (!S.flatOn) { flat.classList.remove("off"); S.flatOn = true; S.flatAt = performance.now(); }
    }
    const glHidden = wantFlat && S.flatOn && performance.now() - (S.flatAt ?? 0) > 160;
    let rendered = false;
    if (!glHidden && (needed || !S.renderedOnce)) {
      G.renderer.info.reset();
      if (G.composer) G.composer.render();
      else G.renderer.render(G.scene, G.camera);
      S.renderedOnce = true;
      rendered = true;
      // Only back-to-back rendered frames say anything about the GPU: with render on demand,
      // the gap after an idle frame is not a missed vsync.
      if (G.renderedPrev) governor(dtMs);
      if (!wantFlat && S.flatOn && S.ready) { flat.classList.add("off"); S.flatOn = false; }
    }
    G.renderedPrev = rendered;
  }

  /** Learns the refresh interval from the first 30 frames, then counts frames slower than 1.5 vsync. */
  function governor(dtMs) {
    const g = G.gov;
    if (dtMs > 100) return;
    if (g.learn < 30) {
      g.samples[g.learn++] = dtMs;
      if (g.learn === 30) { const s = Array.from(g.samples).sort((a, b) => a - b); g.vs = clamp(s[7], 1000 / 165, 1000 / 30); }
      return;
    }
    g.frames++;
    if (dtMs > g.vs * 1.5 + 1) g.misses++;
    if (g.frames < 60) return;
    const was = g.step, wasBloom = g.bloomOff;
    if (g.misses > 6) {
      if (g.step < DPR_STEPS.length - 1) { g.step++; g.pendingResize = true; }
      else if (!g.bloomOff) g.bloomOff = true;
      g.good = 0;
    } else if (g.misses === 0) {
      g.good++;
      if (g.good >= 4 && g.rises < 2 && g.step > 0) { g.step--; g.rises++; g.good = 0; g.pendingResize = true; }
    }
    g.frames = 0; g.misses = 0;
    if (g.step !== was || g.bloomOff !== wasBloom) {
      try { localStorage.setItem(`rupok.v2.q.${MOD}`, String(g.step)); } catch { /* storage blocked */ }
    }
  }

  function start() {
    if (S.running || !S.alive || !S.inView || !S.visible || !content) return;
    S.running = true;
    S.lastNow = 0;
    gsap.ticker.add(tick);
  }
  function stop() {
    if (!S.running) return;
    S.running = false;
    gsap.ticker.remove(tick);
    voice?.write(0, "chalk");
  }

  // ------------------------------------------------------------- sizing ---
  function sizeFlat() {
    flatDpr = Math.min(devicePixelRatio || 1, 2);
    const W = Math.max(1, Math.round(vw() * flatDpr)), H = Math.max(1, Math.round(vh() * flatDpr));
    if (flat.width !== W || flat.height !== H) { flat.width = W; flat.height = H; S.flatKey = ""; }
  }
  function onResize() {
    if (!S.alive) return;
    measure();
    const L0 = S.L;
    setLength();
    if (L0 !== S.L) ScrollTrigger.refresh();
    sizeFlat();
    paintBB();
    const portrait = vh() > vw();
    if (content && portrait !== S.portrait) {
      S.portrait = portrait;
      // A phone rotation keeps the visitor's shapes: re-placed in the new try box at the same scale.
      const orr = content.pages[PG_TRY].tryRect;
      buildAll();
      const nrr = content.pages[PG_TRY].tryRect, sc = Math.min(nrr.w / orr.w, nrr.h / orr.h);
      const mp = ([x, y]) => [nrr.x + nrr.w / 2 + (x - orr.x - orr.w / 2) * sc, nrr.y + nrr.h / 2 + (y - orr.y - orr.h / 2) * sc];
      S.shapes.forEach((sh) => { sh.raw = sh.raw.map(mp); if (sh.cleanPts) sh.cleanPts = sh.cleanPts.map(mp); });
      userRecs.forEach((r) => { if (r) { r.rough = r.rough.map(mp); r.clean = r.clean.map(mp); r.cum = null; } });
      S.demoShapes = null;
      buildKeys();
      if (G) { buildPages3D(); writeAllRibbons(); apply3DTheme(); }
    } else if (content) buildKeys();
    S.reducePose = o.reduce && content ? restPoseFor(beatAt(S.pT)) : S.reducePose;
    resize3D();
    S.cam = null;
    S.menuWH = null; S.promptWH = null; S.readW = 0;
    S.dirty = true;
  }

  // ---------------------------------------------------------- lifecycle ---
  const st = ScrollTrigger.create({
    trigger: container, start: "top top", end: "bottom bottom",
    onUpdate: (s) => { S.pT = s.progress; S.dirty = true; },
    ...(!o.reduce && ScrollTrigger.isTouch !== 1 && !mm("(pointer: coarse)")
      // Snap only near a rest. An array with directional snapping would always pick a rest:
      // stopping in the exit seam (p 0.95) pulled the reader back to 0.86, and stopping in
      // the entry seam pushed them past the whole S1 sketch to 0.30.
      ? { snap: { snapTo: (v) => { for (const r of RESTS) if (Math.abs(v - r) < 0.035) return r; return v; }, duration: { min: 0.3, max: 0.7 }, delay: 0.12, ease: "power2.inOut" } }
      : {}),
  });
  S.pT = S.p = st.progress || 0;
  S.portrait = vh() > vw();

  const io = new IntersectionObserver(([e]) => { S.inView = e.isIntersecting; if (S.inView) start(); else stop(); }, { threshold: 0 });
  io.observe(stage);
  const ro = new ResizeObserver(() => onResize());
  on(document, "visibilitychange", () => { S.visible = document.visibilityState === "visible"; if (S.visible) start(); else stop(); });

  sizeFlat();
  paintBB();
  { const g = flat.getContext("2d"); g.drawImage(bb, 0, 0, flat.width, flat.height); S.flatKey = `bb|${flat.width}|${flat.height}|${S.theme}`; }

  (async () => {
    const faces = ['600 20px Geist', 'italic 600 20px Geist', '600 20px Geist', '700 20px "Hind Siliguri"', '700 20px "Hind Siliguri"'];
    let late = false;
    try { await Promise.race([Promise.all(faces.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(() => { late = true; r(); }, 2500))]); } catch { /* fonts optional */ }
    if (!S.alive) return;
    buildAll();
    buildKeys();
    S.reducePose = o.reduce ? restPoseFor(beatAt(S.pT)) : null;
    let ok = false;
    if (o.tier !== "none") { try { ok = await init3D(); } catch (err) { if (debug) console.warn(err); ok = false; } }
    if (!S.alive) return;
    if (!ok) {
      try { if (G) disposeGL(); else if (glR) { glR.dispose(); glR.forceContextLoss(); } } catch { G = null; }
      glR = null;
      enter2D();
    }
    ro.observe(stage);
    // First frame, then reveal.
    S.beat = -1;
    S.ready = true;
    tick();
    if (S.mode3d) {
      if (!((!o.first && S.pT <= S.sIn) || (!o.last && S.pT >= S.sOut))) { flat.classList.add("off"); S.flatOn = false; }
      glCanvas.classList.add("on");
    }
    o.onReady?.();
    window.dispatchEvent(new CustomEvent("rupok:ready", { detail: { module: MOD } }));
    start();
    // Built with fallback metrics (slow font load)? Rebuild once the real faces arrive, so the
    // per-letter Geist labels and the Bangla headline bars sit where the real fonts put them.
    if (late && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!S.alive || !content || S.flip) return;
        HEADLINE.clear();
        applyTheme(S.theme);
      });
    }
  })();

  /** Release every GPU object and the context (destroy, and a 3D start that failed half way). */
  function disposeGL() {
    if (!G) return;
    const tex = new Set();
    G.scene.traverse((m) => {
      if (m.geometry) m.geometry.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of mats) {
        for (const k of ["map", "bumpMap", "normalMap", "roughnessMap"]) if (mat[k]) tex.add(mat[k]);
        mat.dispose();
      }
    });
    G.boardMats.dark.dispose(); G.boardMats.light.dispose();
    G.props?.chalkGeo.dispose(); G.props?.markerGeo.dispose();
    G.boardGeo?.dispose(); G.inkGeo?.dispose(); G.popGeo?.dispose();
    for (const po of G.pageObjs) { po.tex?.dispose(); po.wetTex?.dispose(); }
    tex.forEach((t) => t.dispose());
    G.bbTex?.dispose();
    G.slate.users--;
    G.slate.onReady = null;
    G.envRT.dispose();
    G.pmrem.dispose();
    G.composer?.passes.forEach((pass) => pass.dispose?.());
    G.composer?.dispose();
    G.renderer.dispose();
    G.renderer.forceContextLoss();
    G = null;
    glR = null;
  }

  function destroy() {
    if (!S.alive) return;
    S.alive = false;
    stop();
    st.kill();
    io.disconnect();
    ro.disconnect();
    off.forEach((f) => f());
    clearTimeout(S.dipT);
    gsap.killTweensOf(S);
    if (S.flip) gsap.killTweensOf(S.flip);
    if (S.drag) gsap.killTweensOf(S.drag);
    S.shapes.forEach((sh) => gsap.killTweensOf(sh));
    voice?.stop();
    voice = null;
    disposeGL();
    style.remove();
    stage.remove();
    container.classList.remove("rk-sketch", "reduce", "light");
    container.style.height = "";
  }

  return { destroy };
}
