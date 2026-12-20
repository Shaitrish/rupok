// Rupok landing page v2 · classroom.js
// The Bangladeshi classroom, in two acts.
//   dawn     : loader → hero at 06:58 (the panel writes the tagline, the visitor
//              writes too) → bell, fans → a chalk lesson → the duster wipes it →
//              analytic chalk dust hangs in the window beams, then lands back in
//              written order ("Rupok keeps every stroke") → the prompt → dolly-zoom
//              → the dive into the panel, handing off on the Blank Board frame.
//   tomorrow : out of the panel at blue hour → the roadmap in pencil (coming, not
//              shipped) → sunrise back to the opening frame → the visitor's own
//              strokes replayed → the tagline and the mark → the close.
//
// One module, mounted twice. Imports: three, three/addons, gsap, ../ink.js,
// ../scenes.js. Everything else (renderer, governor, paintBoard, Hershey subset,
// sound, posters, 2D fallback) lives in this file.
//
// Hershey acknowledgement (required by the Hershey Fonts licence; the glyph data
// below is copied from the futural.jhf records in crates/rupok-ink):
//  - The Hershey Fonts were originally created by Dr. A. V. Hershey while
//    working at the U. S. National Bureau of Standards.
//  - The format of the Font data in this distribution was originally created
//    by James Hurt, Cognition, Inc., 900 Technology Park Drive, Billerica,
//    MA 01821 (mit-eddie!ci-dandelion!hurt).

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger.js";
import { detectPlatform, bakedRelease, latestRelease, MAIN_ASSET } from "../release";
import { Timeline, render, tip, drawPen, wobble, smooth, ellipse, seg, rrect, writeLevel, writeVoice } from "./ink.js";
import { CHALK, logoForm } from "./scenes.js";
import { drawToolbar } from "./toolbar.js";

gsap.registerPlugin(ScrollTrigger);

const MODULE = "classroom";
const DBG = new Set((() => { try { return new URLSearchParams(location.search).getAll("dbg"); } catch { return []; } })());

// ------------------------------------------------------------------ utils ---
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const range = (p, a, b) => clamp((p - a) / (b - a));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const expoIO = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2);
const damp = (x, t, tau, dt) => x + (t - x) * (1 - Math.exp(-dt / tau));
const DEG = Math.PI / 180;
function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ss = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); } catch {} } };
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
// Hands the main thread back once a slice has used its 10 ms. Not requestIdleCallback: while
// the loader animates the browser is never idle, so ~70 chunks each waited out the timeout.
let sliceEnd = 0;
const nextTurn = globalThis.scheduler?.postTask ? (f) => scheduler.postTask(f) : (f) => setTimeout(f, 0);
const idle = () => performance.now() < sliceEnd ? null : new Promise((res) => nextTurn(() => { sliceEnd = performance.now() + 10; res(); }));
const mm = (q) => { try { return matchMedia(q).matches; } catch { return false; } };

function detectTier() {
  const n = navigator, cores = n.hardwareConcurrency || 4, mem = n.deviceMemory || 8;
  if (n.connection?.saveData || cores <= 2 || mem <= 2) return "low";
  if (mm("(pointer: coarse)") || cores <= 4 || mem <= 4) return "mid";
  return "high";
}

// ------------------------------------------------------------- palettes ---
const LIGHT = { board: "#f6f7f5", ink: "#1d2125", mint: "#0ca678", coral: "#e03131", sky: "#1c7ed6", sun: "#f08c00", muted: "#6b7480", paper: "#f6f7f5", edge: "#1d2125", mint50: "rgba(12,166,120,.14)", sky50: "rgba(28,126,214,.12)", coral50: "rgba(224,49,49,.12)", surface: "#e9ecef", line: "#ced4da", onMint: "#ffffff" };
const palOf = (theme) => (theme === "dark" ? CHALK : LIGHT);
const PENCIL = { dark: "#c3cad2", light: "#6b7480" };

// Kelvin → sRGB (from the storyboard's table).
const KELVIN = [[2200, 0xff9329], [2400, 0xff9b3c], [2700, 0xffa757], [3000, 0xffb16e], [3600, 0xffc392], [4200, 0xffd3af], [4600, 0xffdcbf], [5200, 0xffe8d5], [5800, 0xfff3e7], [6500, 0xfffefa], [9000, 0xd2dfff]];
const _kc = [new THREE.Color(), new THREE.Color()];
const _blueSky = new THREE.Color(0x9fb4e8), _blueGround = new THREE.Color(0x2b2f38), _ground = new THREE.Color(0x5e5a52), _dawnBand = new THREE.Color(0xf2c9a0);
function kelvin(K, out) {
  let i = 0;
  while (i < KELVIN.length - 2 && KELVIN[i + 1][0] < K) i++;
  const [k0, c0] = KELVIN[i], [k1, c1] = KELVIN[i + 1];
  _kc[0].setHex(c0); _kc[1].setHex(c1);
  return out.copy(_kc[0]).lerp(_kc[1], clamp((K - k0) / (k1 - k0)));
}

// Story time in minutes. Sun: elevation / azimuth (degrees from the window
// normal), colour temperature, intensity; plus the fill and environment.
const hm = (h, m) => h * 60 + m;
const SUN = [
  { t: hm(5, 50), el: -4, az: 32, K: 5200, I: 0.0, hemi: 0.55, env: 0.18, sky: 9000 },
  { t: hm(6, 30), el: 2, az: 30, K: 5400, I: 1.6, hemi: 0.38, env: 0.28, sky: 7500 },
  { t: hm(6, 58), el: 6, az: 25, K: 5600, I: 2.4, hemi: 0.32, env: 0.34, sky: 7500 },
  { t: hm(7, 40), el: 14, az: 20, K: 5800, I: 3.0, hemi: 0.62, env: 0.5, sky: 6500 },
  { t: hm(8, 25), el: 20, az: 16, K: 6000, I: 3.4, hemi: 0.78, env: 0.62, sky: 6500 },
  { t: hm(8, 40), el: 22, az: 15, K: 6200, I: 3.5, hemi: 0.82, env: 0.66, sky: 6500 },
];
function sunAt(min, out) {
  let i = 0;
  while (i < SUN.length - 2 && SUN[i + 1].t < min) i++;
  const a = SUN[i], b = SUN[i + 1], f = clamp((min - a.t) / (b.t - a.t));
  for (const k of ["el", "az", "K", "I", "hemi", "env", "sky"]) out[k] = lerp(a[k], b[k], f);
  return out;
}

// ------------------------------------------------------------------ copy ---
const COPY = {
  heroEyebrow: ["06:58 · Before the first bell", "০৬:৫৮ · প্রথম ঘণ্টার আগে"],
  h1: ["The board that <em>understands</em>.", "যে বোর্ড বোঝে।"],
  heroLine: ["Rupok is smartboard software that understands you. Say it and it draws. Write it and it solves. Sketch it and it redraws clean. Live, on any board.", "রূপক একটি ফ্রি স্মার্টবোর্ড সফটওয়্যার। যা চান, ক্লাসের সামনেই এঁকে দেয়। প্রতিটি আঁচড় রেখে দেয়, আর চলে যেকোনো বোর্ডে।"],
  open: ["Open in browser", "ব্রাউজারে খুলুন"],
  download: ["Download", "ডাউনলোড"],
  hint: ["Write on the board.", "বোর্ডে লিখে দেখুন।"],
  backRow: ["Sized for the back row. Rupok knows the screen's size, so AI writing stays readable from the last bench.", "পেছনের বেঞ্চ থেকেও পড়া যায়। স্ক্রিনের মাপ বুঝে রূপক AI-এর লেখা বড় করে।"],
  small: ["Free · Open core · Any board · Made in Bangladesh", "ফ্রি · ওপেন কোর · যেকোনো বোর্ড · বাংলাদেশে তৈরি"],
  honesty: ["Recorded demo. In Rupok, your own AI does this live.", "রেকর্ড করা ডেমো। রূপকে আপনার নিজের AI এটা লাইভ করে।"],
  write: ["Write", "লিখুন"],
  lessonEyebrow: ["08:20 · Physics, Class 9", "০৮:২০ · পদার্থবিজ্ঞান, নবম শ্রেণি"],
  wipedEyebrow: ["08:24 · Physics, Class 9", "০৮:২৪ · পদার্থবিজ্ঞান, নবম শ্রেণি"],
  wipedH: ["Other boards save what you write. <em>Rupok understands it.</em>", "অন্য বোর্ড আপনার লেখা সেভ করে। <em>রূপক তা বোঝে।</em>"],
  wipedP: ["It reads your handwriting, your sketches and your voice, then answers on the board, live: it solves, redraws, labels and explains.", "আপনার হাতের লেখা, স্কেচ আর কণ্ঠ বোঝে, তারপর বোর্ডেই উত্তর দেয়: সমাধান করে, পরিষ্কার করে আঁকে, লেবেল দেয়, বুঝিয়ে দেয়।"],
  keptH: ["Rupok keeps every stroke.", "রূপক প্রতিটি আঁচড় রেখে দেয়।"],
  keptP: ["Every stroke is saved with its timing. Undo the wipe, or replay the whole class at 1× to 8×.", "প্রতিটি আঁচড় সময়সহ সেভ হয়। মোছাটা Undo করুন, অথবা পুরো ক্লাস 1× থেকে 8× গতিতে আবার দেখুন।"],
  keptAlt: ["The lesson, a 2 kg box pushed with 10 N against 4 N of friction, so a = 3 m/s², is written back stroke by stroke.", "পাঠটি, ২ kg-এর বাক্সে ১০ N বল আর ৪ N ঘর্ষণ, তাই a = 3 m/s², আঁচড় ধরে আবার লেখা হয়।"],
  sayEyebrow: ["08:40 · Period 2, Biology", "০৮:৪০ · ২য় পিরিয়ড, জীববিজ্ঞান"],
  sayH: ["It understands what you say.", "যা বলেন, বোঝে।"],
  sayP: ["Say \u201cdraw a plant cell\u201d, or drag a box and type. The magic pen draws it in front of the class: the outline first, then each part, then the labels.", "\u201cউদ্ভিদ কোষ আঁকো\u201d বলুন, বা একটা বক্স টেনে লিখুন। ম্যাজিক পেন ক্লাসের সামনেই আঁকে: আগে বাইরের রেখা, তারপর প্রতিটি অংশ, শেষে লেবেল।"],
  replay: ["Replay", "রিপ্লে"],
  wipe: ["Wipe", "মুছুন"],
  play: ["Play", "চালান"],
  nextEyebrow: ["05:50 · Tomorrow", "০৫:৫০ · আগামীকাল"],
  nextH: ["What's next for the board.", "বোর্ডে সামনে যা আসছে।"],
  nextP: ["Ink is what ships today. Pencil is what's coming.", "কালি মানে আজই আছে। পেনসিল মানে আসছে।"],
  coming: ["Coming", "আসছে"],
  closeH: ["The board that <em>understands</em>.", "যে বোর্ড বোঝে।"],
  closeLine: ["It understands what you say, what you write, what you sketch, your hand and your screen.", "আপনি যা বলেন, যা লেখেন, যা আঁকেন, আপনার হাত আর আপনার স্ক্রিন: সব বোঝে।"],
  yoursH: ["Your strokes, kept.", "আপনার আঁচড়, রেখে দেওয়া।"],
  yourStrokes: ["Your strokes from the top of this page, kept.", "এই পেজের শুরুতে আপনার আঁকা আঁচড়, রেখে দেওয়া।"],
  replayYours: ["Replay your strokes", "আপনার আঁচড় আবার দেখুন"],
  yourNone: ["The opening line, replayed. Write on the board at the top of the page and your own strokes come back here.", "শুরুর লাইনটি, আবার। পেজের শুরুতে বোর্ডে লিখলে আপনার নিজের আঁচড় এখানে ফিরে আসবে।"],
  replayLine: ["Replay the line", "লাইনটি আবার দেখুন"],
  dlAll: ["Download for Windows, macOS, Linux", "Windows, macOS, Linux-এর জন্য ডাউনলোড"],
  dlWindows: ["Download for Windows", "Windows-এর জন্য ডাউনলোড"],
  dlMac: ["Download for Mac", "Mac-এর জন্য ডাউনলোড"],
  dlLinux: ["Download for Linux", "Linux-এর জন্য ডাউনলোড"],
  dlOther: ["Windows, Mac and Linux", "Windows, Mac ও Linux"],
  source: ["Read the source", "সোর্স কোড পড়ুন"],
  schools: ["Schools, universities and platforms: rupok@shaitrish.com", "স্কুল, বিশ্ববিদ্যালয় ও প্ল্যাটফর্ম: rupok@shaitrish.com"],
  closeSmall: ["Free · Open core · Made by Shaitrish in Bangladesh", "ফ্রি · ওপেন কোর · বাংলাদেশে শাইত্রিশের তৈরি"],
};
// The roadmap, in the order it is drawn. `at` = where its chip is pinned:
// ink-space point on the panel, or a world point for the 3D pencil objects.
const ROADMAP = [
  { en: "Bangla handwriting recognition", bn: "বাংলা হাতের লেখা চেনা", line: "Bangla handwriting recognition: read handwritten Bangla the way English is read today.", cap: "Read handwritten Bangla the way English is read today.", ink: [526, 196] },
  { en: "Bangla interface", bn: "বাংলা ইন্টারফেস", line: "Bangla interface: every menu and button in Bangla.", cap: "Every menu and button in Bangla.", ink: [1010, 196] },
  { en: "Replay with the teacher's voice", bn: "শিক্ষকের কণ্ঠসহ রিপ্লে", line: "Replay with the teacher's voice: hear the class, not only see it.", cap: "Hear the class, not only see it.", ink: [1514, 196] },
  { en: "Live classes from a plain Rupok link, without a school system", bn: "স্কুল সিস্টেম ছাড়াই সাধারণ রূপক লিংকে লাইভ ক্লাস", line: "Live classes from a plain Rupok link, without a school system.", cap: "Live classes from a plain Rupok link, without a school system.", ink: [660, 506] },
  { en: "A Claude connector", bn: "Claude কানেক্টর", line: "A Claude connector.", cap: "", ink: [1414, 548] },
  { en: "Subject tools: ruler, protractor, compass", bn: "বিষয়ভিত্তিক টুল: রুলার, চাঁদা, কম্পাস", line: "Subject tools: a ruler, a protractor and a compass on the board.", title: true, world: [-1.12, 2.16, -4.49] },
  { en: "An Android app", bn: "Android অ্যাপ", line: "An Android app.", title: true, world: [1.64, 0.99, -3.45] },
  { en: "Lesson sync across devices with Rupok Cloud", bn: "রূপক ক্লাউডে সব ডিভাইসে লেসন সিঙ্ক", line: "Lesson sync across devices with Rupok Cloud.", title: true, world: [2.12, 1.12, -3.62] },
];

// ------------------------------------------- the Blank Board frame (C5) ---
// Copied verbatim from the common contract: every module paints the same door.
const ITEM_NAMES = Array.from({ length: 8 }, (_, i) => "item" + i);
const CAPS_HERO = ["hero"], CAPS_LESSON = ["wiped", "kept"], CAPS_SAY = ["say"], CAPS_NEXT = ["next"], CAPS_ITEMS = ITEM_NAMES.slice(0, 5), CAPS_YOURS = ["yours"], CAPS_CLOSE = ["close"];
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

// Hershey Roman Simplex (futural.jhf), ASCII 32..126, glyph count stripped.
const FUTURAL = [
  "JZ", "MWRFRT RRYQZR[SZRY", "JZNFNM RVFVM", "H]SBLb RYBRb RLOZO RKUYU",
  "H\\PBP_ RTBT_ RYIWGTFPFMGKIKKLMMNOOUQWRXSYUYXWZT[P[MZKX", "F^[FI[ RNFPHPJOLMMKMIKIIJGLFNFPGSHVHYG[F RWTUUTWTYV[X[ZZ[X[VYTWT", "E_\\O\\N[MZMYNXPVUTXRZP[L[JZIYHWHUISJRQNRMSKSIRGPFNGMIMKNNPQUXWZY[[[\\Z\\Y", "MWRHQGRFSGSIRKQL",
  "KYVBTDRGPKOPOTPYR]T`Vb", "KYNBPDRGTKUPUTTYR]P`Nb", "JZRLRX RMOWU RWOMU", "E_RIR[ RIR[R",
  "NVSWRXQWRVSWSYQ[", "E_IR[R", "NVRVQWRXSWRV", "G][BIb",
  "H\\QFNGLJKOKRLWNZQ[S[VZXWYRYOXJVGSFQF", "H\\NJPISFS[", "H\\LKLJMHNGPFTFVGWHXJXLWNUQK[Y[", "H\\MFXFRNUNWOXPYSYUXXVZS[P[MZLYKW",
  "H\\UFKTZT RUFU[", "H\\WFMFLOMNPMSMVNXPYSYUXXVZS[P[MZLYKW", "H\\XIWGTFRFOGMJLOLTMXOZR[S[VZXXYUYTXQVOSNRNOOMQLT", "H\\YFO[ RKFYF",
  "H\\PFMGLILKMMONSOVPXRYTYWXYWZT[P[MZLYKWKTLRNPQOUNWMXKXIWGTFPF", "H\\XMWPURRSQSNRLPKMKLLINGQFRFUGWIXMXRWWUZR[P[MZLX", "NVROQPRQSPRO RRVQWRXSWRV", "NVROQPRQSPRO RSWRXQWRVSWSYQ[",
  "F^ZIJRZ[", "E_IO[O RIU[U", "F^JIZRJ[", "I[LKLJMHNGPFTFVGWHXJXLWNVORQRT RRYQZR[SZRY",
  "E`WNVLTKQKOLNMMPMSNUPVSVUUVS RQKOMNPNSOUPV RWKVSVUXVZV\\T]Q]O\\L[JYHWGTFQFNGLHJJILHOHRIUJWLYNZQ[T[WZYYZX RXKWSWUXV", "I[RFJ[ RRFZ[ RMTWT", "G\\KFK[ RKFTFWGXHYJYLXNWOTP RKPTPWQXRYTYWXYWZT[K[", "H]ZKYIWGUFQFOGMILKKNKSLVMXOZQ[U[WZYXZV",
  "G\\KFK[ RKFRFUGWIXKYNYSXVWXUZR[K[", "H[LFL[ RLFYF RLPTP RL[Y[", "HZLFL[ RLFYF RLPTP", "H]ZKYIWGUFQFOGMILKKNKSLVMXOZQ[U[WZYXZVZS RUSZS",
  "G]KFK[ RYFY[ RKPYP", "NVRFR[", "JZVFVVUYTZR[P[NZMYLVLT", "G\\KFK[ RYFKT RPOY[",
  "HYLFL[ RL[X[", "F^JFJ[ RJFR[ RZFR[ RZFZ[", "G]KFK[ RKFY[ RYFY[", "G]PFNGLIKKJNJSKVLXNZP[T[VZXXYVZSZNYKXIVGTFPF",
  "G\\KFK[ RKFTFWGXHYJYMXOWPTQKQ", "G]PFNGLIKKJNJSKVLXNZP[T[VZXXYVZSZNYKXIVGTFPF RSWY]", "G\\KFK[ RKFTFWGXHYJYLXNWOTPKP RRPY[", "H\\YIWGTFPFMGKIKKLMMNOOUQWRXSYUYXWZT[P[MZKX",
  "JZRFR[ RKFYF", "G]KFKULXNZQ[S[VZXXYUYF", "I[JFR[ RZFR[", "F^HFM[ RRFM[ RRFW[ R\\FW[",
  "H\\KFY[ RYFK[", "I[JFRPR[ RZFRP", "H\\YFK[ RKFYF RK[Y[", "KYOBOb RPBPb ROBVB RObVb",
  "KYKFY^", "KYTBTb RUBUb RNBUB RNbUb", "JZRDJR RRDZR", "I[Ib[b",
  "NVSKQMQORPSORNQO", "I\\XMX[ RXPVNTMQMONMPLSLUMXOZQ[T[VZXX", "H[LFL[ RLPNNPMSMUNWPXSXUWXUZS[P[NZLX", "I[XPVNTMQMONMPLSLUMXOZQ[T[VZXX",
  "I\\XFX[ RXPVNTMQMONMPLSLUMXOZQ[T[VZXX", "I[LSXSXQWOVNTMQMONMPLSLUMXOZQ[T[VZXX", "MYWFUFSGRJR[ ROMVM", "I\\XMX]W`VaTbQbOa RXPVNTMQMONMPLSLUMXOZQ[T[VZXX",
  "I\\MFM[ RMQPNRMUMWNXQX[", "NVQFRGSFREQF RRMR[", "MWRFSGTFSERF RSMS^RaPbNb", "IZMFM[ RWMMW RQSX[",
  "NVRFR[", "CaGMG[ RGQJNLMOMQNRQR[ RRQUNWMZM\\N]Q][", "I\\MMM[ RMQPNRMUMWNXQX[", "I\\QMONMPLSLUMXOZQ[T[VZXXYUYSXPVNTMQM",
  "H[LMLb RLPNNPMSMUNWPXSXUWXUZS[P[NZLX", "I\\XMXb RXPVNTMQMONMPLSLUMXOZQ[T[VZXX", "KXOMO[ ROSPPRNTMWM", "J[XPWNTMQMNNMPNRPSUTWUXWXXWZT[Q[NZMX",
  "MYRFRWSZU[W[ ROMVM", "I\\MMMWNZP[S[UZXW RXMX[", "JZLMR[ RXMR[", "G]JMN[ RRMN[ RRMV[ RZMV[",
  "J[MMX[ RXMM[", "JZLMR[ RXMR[P_NaLbKb", "J[XMM[ RMMXM RM[X[", "KYTBRCQDPFPHQJRKSMSOQQ RRCQEQGRISJTLTNSPORSTTVTXSZR[Q]Q_Ra RQSSUSWRYQZP\\P^Q`RaTb",
  "NVRBRb", "KYPBRCSDTFTHSJRKQMQOSQ RRCSESGRIQJPLPNQPURQTPVPXQZR[S]S_Ra RSSQUQWRYSZT\\T^S`RaPb", "F^IUISJPLONOPPTSVTXTZS[Q RISJQLPNPPQTTVUXUZT[Q[O",
];

// Hershey Script Simplex (scripts.jhf), ASCII 32..126: the Cursive hand.
const SCRIPTS = [
  "JZ", "MXUFTGRS RUGRS RUFVGRS RPYOZP[QZPY", "I[PFNM RQFNM RYFWM RZFWM", "H]SBLb RYBRb RLOZO RKUYU",
  "H]TBL_ RYBQ_ RZJYKZL[K[JZHYGVFRFOGMIMKNMONVRXT RMKOMVQWRXTXWWYVZS[O[LZKYJWJVKULVKW", "F^[FI[ RNFPHPJOLMMKMIKIIJGLFNFPGSHVHYG[F RWTUUTWTYV[X[ZZ[X[VYTWT", "E_\\N[O\\P]O]N\\M[MYNWPRXPZN[K[HZGXGVHTISKRPPROTMUKUITGRFPGOIOLPRQUSXUZW[Y[ZYZX RK[IZHXHVITJSPP ROLPQQTSWUYWZYZZY", "MXUHTGUFVGVHUJSL",
  "KZZBVESHQKOONTNXO]P`Qb RVESIQMPPOUOZP_Qb", "JYSBTDUGVLVPUUSYQ\\N_Jb RSBTEUJUOTTSWQ[N_", "J[TFTR ROIYO RYIOO", "E_RIR[ RIR[R",
  "MXP[OZPYQZQ[P]N_", "E_IR[R", "MWRYQZR[SZRY", "G]_BEb",
  "H]TFQGOIMLLOKSKVLYMZO[Q[TZVXXUYRZNZKYHXGVFTF RTFRGPINLMOLSLVMYO[ RQ[SZUXWUXRYNYKXHVF", "H]TJO[ RVFP[ RVFSIPKNL RUIQKNL", "H]OJPKOLNKNJOHPGSFVFYGZIZKYMWOTQPSMUKWI[ RVFXGYIYKXMVOPS RJYKXMXRZUZWYXW RMXR[U[WZXW", "H]OJPKOLNKNJOHPGSFVFYGZIZKYMVOSP RVFXGYIYKXMVO RQPSPVQWRXTXWWYVZS[O[LZKYJWJVKULVKW RSPUQVRWTWWVYUZS[",
  "H]XGR[ RYFS[ RYFJUZU", "H]QFLP RQF[F RQGVG[F RLPMOPNSNVOWPXRXUWXUZR[O[LZKYJWJVKULVKW RSNUOVPWRWUVXTZR[", "H]YIXJYKZJZIYGWFTFQGOIMLLOKSKWLYMZO[R[UZWXXVXSWQVPTOQOOPMRLT RTFRGPINLMOLSLXMZ RR[TZVXWVWRVP", "H]NFLL R[FZIXLSRQUPWO[ RXLRRPUOWN[ RMIPFRFWI RNHPGRGWIYIZH[F",
  "H]SFPGOHNJNMOOQPTPXOYNZLZIYGVFSF RSFQGPHOJOMPOQP RTPWOXNYLYIXGVF RQPMQKSJUJXKZN[R[VZWYXWXTWRVQTP RQPNQLSKUKXLZN[ RR[UZVYWWWSVQ", "H]YMXOVQTRQROQNPMNMKNIPGSFVFXGYHZJZNYRXUVXTZQ[N[LZKXKWLVMWLX ROQNONKOIQGSF RXGYIYNXRWUUXSZQ[", "MXSMRNSOTNSM RPYOZP[QZ", "MXSMRNSOTNSM RP[OZPYQZQ[P]N_",
  "F^ZIJRZ[", "E_IO[O RIU[U", "F^JIZRJ[", "H]OJPKOLNKNJOHPGSFWFZG[I[KZMYNSPQQQSRTTT RWFYGZIZKYMXNVO RPYOZP[QZPY",
  "E`WNVLTKQKOLNMMPMSNUPVSVUUVS RQKOMNPNSOUPV RWKVSVUXVZV\\T]Q]O\\L[JYHWGTFQFNGLHJJILHOHRIUJWLYNZQ[T[WZYYZX RXKWSWUXV", "G[G[IZLWOSSLVFV[UXSUQSNQLQKRKTLVNXQZT[Y[", "F]SHTITLSPRSQUOXMZK[J[IZIWJRKOLMNJPHRGUFXFZG[I[KZMYNWOTP RSPTPWQXRYTYWXYWZU[R[PZOX", "H\\TLTMUNWNYMZKZIYGWFTFQGOIMLLNKRKVLYMZO[Q[TZVXWV",
  "G^TFRGQIPMOSNVMXKZI[G[FZFXGWIWKXMZP[S[VZXXZT[O[KZHYGWFTFRHRJSMUPWRZT\\U", "H\\VJVKWLYLZKZIYGVFRFOGNINLONPOSPPPMQLRKTKWLYMZP[S[VZXXYV", "H\\RLPLNKMINGQFTFXG[G]F RXGVNTTRXPZN[L[JZIXIVJULUNV RQPZP", "G^G[IZMVPQQNRJRGQFPFOGNINLONQOUOXNYMZKZQYVXXVZS[O[LZJXIVIT",
  "F^MMKLJJJIKGMFNFPGQIQKPONULYJ[H[GZGX RMRVOXN[L]J^H^G]F\\FZHXLVRUWUZV[W[YZZY\\V", "IZWVUTSQROQLQIRGSFUFVGWIWLVQTVSXQZO[M[KZJXJVKUMUOV", "JYT^R[PVOPOJPGRFTFUGVJVMURR[PaOdNfLgKfKdLaN^P\\SZWX", "F^MMKLJJJIKGMFNFPGQIQKPONULYJ[H[GZGX R^I^G]F\\FZGXIVLTNROPO RROSQSXTZU[V[XZYY[V",
  "I\\MRORSQVOXMYKYHXFVFUGTISNRSQVPXNZL[J[IZIXJWLWNXQZT[V[YZ[X", "@aEMCLBJBICGEFFFHGIIIKHPGTE[ RGTJLLHMGOFPFRGSISKRPQTO[ RQTTLVHWGYFZF\\G]I]K\\PZWZZ[[\\[^Z_YaV", "E]JMHLGJGIHGJFKFMGNINKMPLTJ[ RLTOLQHRGTFVFXGYIYKXPVWVZW[X[ZZ[Y]V", "H]TFQGOIMLLNKRKVLYMZO[Q[TZVXXUYSZOZKYHXGVFTFRHRKSNUQWSZU\\V",
  "F_SHTITLSPRSQUOXMZK[J[IZIWJRKOLMNJPHRGUFZF\\G]H^J^M]O\\PZQWQUPTO", "H^ULTNSOQPOPNNNLOIQGTFWFYGZIZMYPWSSWPYNZK[I[HZHXIWKWMXPZS[V[YZ[X", "F_SHTITLSPRSQUOXMZK[J[IZIWJRKOLMNJPHRGUFYF[G\\H]J]M\\O[PYQVQSPTQUSUXVZX[ZZ[Y]V", "H\\H[JZLXOTQQSMTJTGSFRFQGPIPKQMSOVQXSYUYWXYWZT[P[MZKXJVJT",
  "H[RLPLNKMINGQFTFXG[G]F RXGVNTTRXPZN[L[JZIXIVJULUNV", "E]JMHLGJGIHGJFKFMGNINKMOLRKVKXLZN[P[RZSYUUXMZF RXMWQVWVZW[X[ZZ[Y]V", "F]KMILHJHIIGKFLFNGOIOKNOMRLVLYM[O[QZTWVTXPYMZIZGYFXFWGVIVKWNYP[Q", "C_HMFLEJEIFGHFIFKGLILLK[ RUFK[ RUFS[ RaF_G\\JYNVTS[",
  "F^NLLLKKKILGNFPFRGSISLQUQXRZT[V[XZYXYVXUVU R]I]G\\FZFXGVITLPUNXLZJ[H[GZGX", "F]KMILHJHIIGKFLFNGOIOKNOMRLVLXMZN[P[RZTXVUWSYM R[FYMVWT]RbPfNgMfMdNaP^S[VY[V", "H]ULTNSOQPOPNNNLOIQGTFWFYGZIZMYPWTTWPZN[K[JZJXKWNWPXQYR[R^QaPcNfLgKfKdLaN^Q[TYZV", "KYOBOb RPBPb ROBVB RObVb",
  "KYKFY^", "KYTBTb RUBUb RNBUB RNbUb", "JZPLRITL RMORJWO RRJR[", "JZJ]Z]",
  "MXVFTHSJSKTLUKTJ", "L\\UUTSRRPRNSMTLVLXMZO[Q[SZTXVRUWUZV[W[YZZY\\V", "M[MVOSRNSLTITGSFQGPIOMNTNZO[P[RZTXUUURVVWWYW[V", "MXTTTSSRQROSNTMVMXNZP[S[VYXV",
  "L\\UUTSRRPRNSMTLVLXMZO[Q[SZTXZF RVRUWUZV[W[YZZY\\V", "NXOYQXRWSUSSRRQROSNUNXOZQ[S[UZVYXV", "OWOVSQUNVLWIWGVFTGSIQQNZKaJdJfKgMfNcOZP[R[TZUYWV", "L[UUTSRRPRNSMTLVLXMZO[Q[SZTY RVRTYPdOfMgLfLdMaP^S\\U[XY[V",
  "M\\MVOSRNSLTITGSFQGPIOMNSM[ RM[NXOVQSSRURVSVUUXUZV[W[YZZY\\V", "PWSMSNTNTMSM RPVRRPXPZQ[R[TZUYWV", "PWSMSNTNTMSM RPVRRLdKfIgHfHdIaL^O\\Q[TYWV", "M[MVOSRNSLTITGSFQGPIOMNSM[ RM[NXOVQSSRURVSVUTVQV RQVSWTZU[V[XZYY[V",
  "OWOVQSTNULVIVGUFSGRIQMPTPZQ[R[TZUYWV", "E^EVGSIRJSJTIXH[ RIXJVLSNRPRQSQTPXO[ RPXQVSSURWRXSXUWXWZX[Y[[Z\\Y^V", "J\\JVLSNROSOTNXM[ RNXOVQSSRURVSVUUXUZV[W[YZZY\\V", "LZRRPRNSMTLVLXMZO[Q[SZTYUWUUTSRRQSQURWTXWXYWZV",
  "KZKVMSNQMUGg RMUNSPRRRTSUUUWTYSZQ[ RMZO[R[UZWYZV", "L[UUTSRRPRNSMTLVLXMZO[Q[SZ RVRUUSZPaOdOfPgRfScS\\U[XY[V", "MZMVOSPQPSSSTTTVSYSZT[U[WZXYZV", "NYNVPSQQQSSVTXTZR[ RNZP[T[VZWYYV",
  "OXOVQSSO RVFPXPZQ[S[UZVYXV RPNWN", "L[LVNRLXLZM[O[QZSXUU RVRTXTZU[V[XZYY[V", "L[LVNRMWMZN[O[RZTXUUUR RURVVWWYW[V", "I^LRJTIWIYJ[L[NZPX RRRPXPZQ[S[UZWXXUXR RXRYVZW\\W^V",
  "JZJVLSNRPRQSQZR[U[XYZV RWSVRTRSSOZN[L[KZ", "L[LVNRLXLZM[O[QZSXUU RVRPdOfMgLfLdMaP^S\\U[XY[V", "LZLVNSPRRRTTTVSXQZN[P\\Q^QaPdOfMgLfLdMaP^S\\WYZV", "KYTBRCQDPFPHQJRKSMSOQQ RRCQEQGRISJTLTNSPORSTTVTXSZR[Q]Q_Ra RQSSUSWRYQZP\\P^Q`RaTb",
  "NVRBRb", "KYPBRCSDTFTHSJRKQMQOSQ RRCSESGRIQJPLPNQPURQTPVPXQZR[S]S_Ra RSSQUQWRYSZT\\T^S`RaPb", "F^IUISJPLONOPPTSVTXTZS[Q RISJQLPNPPQTTVUXUZT[Q[O",
];

// Decoder after scripts/demo-hershey.mjs: each coordinate is a character whose
// offset from "R" is the value; the first pair holds the left and right bounds;
// " R" lifts the pen. y grows downwards; baseline 9, x-height −5, caps −12.
const R0 = 82;
const GLYPH_CACHE = new Map();
function glyph(ch, font = "print") {
  const key = font + ch;
  let g = GLYPH_CACHE.get(key);
  if (g) return g;
  const TAB = font === "script" ? SCRIPTS : FUTURAL;
  const rec = TAB[ch.charCodeAt(0) - 32] || TAB[0];
  const left = rec.charCodeAt(0) - R0, right = rec.charCodeAt(1) - R0;
  const strokes = [];
  let cur = [];
  for (let i = 2; i + 1 < rec.length; i += 2) {
    if (rec[i] === " " && rec[i + 1] === "R") { if (cur.length) strokes.push(cur); cur = []; continue; }
    cur.push([rec.charCodeAt(i) - R0 - left, rec.charCodeAt(i + 1) - R0]);
  }
  if (cur.length) strokes.push(cur);
  g = { strokes, adv: right - left };
  GLYPH_CACHE.set(key, g);
  return g;
}

/** Lays out `text` as single-line strokes in ink space.
 * size = cap height in px; (x, y) = left (or centre) of the baseline.
 * joined: lowercase letters in a word are joined when the horizontal gap from
 * one letter's last stroke to the next letter's first stroke is under 0.6
 * x-height, with a smooth 3-point curve, so the pen does not lift. */
function hersheyStrokes(text, { x = 0, y = 0, size = 40, joined = false, align = "left", slant = 0, seed = 7, font = "print" } = {}) {
  const s = size / 21, XH = 14;
  let pen = 0;
  const letters = [];
  for (const ch of text) {
    const g = glyph(ch, font);
    letters.push({ ch, strokes: g.strokes.map((st) => st.map(([gx, gy]) => [pen + gx, gy])) });
    pen += g.adv;
  }
  const width = pen * s;
  const ox = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
  const out = [];
  const lower = (c) => c >= "a" && c <= "z";
  let open = null; // the stroke still under the pen (for joins)
  for (let i = 0; i < letters.length; i++) {
    const L = letters[i];
    if (!L.strokes.length) { open = null; continue; }
    let strokes = L.strokes.map((st) => st.slice());
    const prev = letters[i - 1];
    if (joined && open && prev && lower(prev.ch) && lower(L.ch)) {
      const a = open[open.length - 1], b = strokes[0][0];
      if (Math.abs(b[0] - a[0]) < 0.6 * XH) {
        const mid = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 1.2];
        open.push(mid, ...strokes[0]);
        strokes = strokes.slice(1);
      }
    }
    for (const st of strokes) out.push(st);
    open = out[out.length - 1];
  }
  const r = rng(seed);
  const toInk = (st, k) => {
    const pts = st.map(([gx, gy]) => [ox + (gx - slant * (gy - 9)) * s, y + (gy - 9) * s]);
    const sm = pts.length > 2 ? smooth(pts, 4) : pts.length === 2 ? seg(pts[0][0], pts[0][1], pts[1][0], pts[1][1], 6) : [pts[0], [pts[0][0] + 0.6, pts[0][1] + 0.6]];
    return wobble(sm, size * 0.012, 11 + k * 7 + Math.floor(r() * 100));
  };
  return { strokes: out.map(toInk), width };
}

const polyLen = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; };

/** Adds Hershey strokes to a timeline so the whole line takes about `dur` ms. */
function writeHershey(tl, text, { dur = 2000, gap = 26, w = 4, c = "ink", tag = null, chalk = false, ...lay } = {}) {
  const { strokes, width } = hersheyStrokes(text, lay);
  const total = strokes.reduce((a, st) => a + polyLen(st), 0);
  const speed = Math.max(0.05, total / Math.max(200, dur - gap * strokes.length));
  for (const st of strokes) tl.stroke(st, { w, c, speed, gap, tag, chalk });
  return width;
}

// ------------------------------------------------- procedural textures ---
// Canvases only (seeded, deterministic); cached at module scope so a remount,
// or the second act, reuses them. Large pixel loops yield to the browser.
const CANVAS_CACHE = new Map();
const mkCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

function valueNoise(seed) {
  const P = new Uint8Array(512), r = rng(seed);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  const V = new Float32Array(256).map(() => r());
  const f = (t) => t * t * (3 - 2 * t);
  return (x, y, wrap = 256) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = f(x - xi), yf = f(y - yi);
    const X0 = ((xi % wrap) + wrap) % wrap, Y0 = ((yi % wrap) + wrap) % wrap, X1 = (X0 + 1) % wrap, Y1 = (Y0 + 1) % wrap;
    const v = (X, Y) => V[P[(P[X & 255] + Y) & 511]];
    return lerp(lerp(v(X0, Y0), v(X1, Y0), xf), lerp(v(X0, Y1), v(X1, Y1), xf), yf);
  };
}

/** Resolves once the GPU has run everything queued so far (or the context is lost). */
async function gpuDone(gl) {
  const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!s) return;
  gl.flush();
  // Not clientWaitSync: even with no timeout it waits for the GPU process to answer.
  while (!gl.isContextLost() && gl.getSyncParameter(s, gl.SYNC_STATUS) !== gl.SIGNALED) await new Promise((r) => setTimeout(r, 4));
  gl.deleteSync(s);
}

/** Fills RGBA pixels with fn(x, y) → [r, g, b, a], in idle-sized row chunks. */
async function pixels(c, fn, rows = 96) {
  const g = c.getContext("2d"), W = c.width, H = c.height;
  const im = g.createImageData(W, H), d = im.data, px = [0, 0, 0, 255];
  for (let y0 = 0; y0 < H; y0 += rows) {
    const y1 = Math.min(H, y0 + rows);
    for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
      fn(x, y, px);
      const i = (y * W + x) * 4;
      d[i] = px[0]; d[i + 1] = px[1]; d[i + 2] = px[2]; d[i + 3] = px[3];
    }
    await idle();
  }
  g.putImageData(im, 0, 0);
  return c;
}

async function cached(key, make) {
  if (CANVAS_CACHE.has(key)) return CANVAS_CACHE.get(key);
  const p = make();
  CANVAS_CACHE.set(key, p);
  return p;
}

// Polished cement floor: two-octave mottling, trowel arcs, brass divider
// strips every tile. One tile of the texture = 2 m of floor.
const floorMaps = (S) => cached("floor" + S, async () => {
  const n = valueNoise(31), col = mkCanvas(S, S), rough = mkCanvas(S, S);
  const k1 = 8 / S, k2 = 29 / S, wrap1 = 8, wrap2 = 29;
  await pixels(col, (x, y, o) => {
    const m = n(x * k1, y * k1, wrap1) * 0.65 + n(x * k2 + 50, y * k2 + 50, wrap2) * 0.35;
    const v = 128 + (m - 0.5) * 46;
    o[0] = v + 14; o[1] = v + 10; o[2] = v + 2; o[3] = 255;
  });
  const g = col.getContext("2d"), r = rng(5);
  g.lineCap = "round";
  for (let i = 0; i < 90; i++) {
    const cx = r() * S, cy = r() * S, rad = S * (0.06 + r() * 0.16), a0 = r() * 6.28;
    g.strokeStyle = r() < 0.5 ? "rgba(255,255,250,0.05)" : "rgba(40,34,26,0.045)";
    g.lineWidth = S * (0.004 + r() * 0.01);
    g.beginPath(); g.arc(cx, cy, rad, a0, a0 + 0.6 + r() * 1.2); g.stroke();
  }
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(30,26,20,${0.05 + r() * 0.08})`; g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2); }
  g.fillStyle = "rgba(168,132,72,0.55)"; g.fillRect(0, 0, S, Math.max(1, S / 512)); g.fillRect(0, 0, Math.max(1, S / 512), S);
  const rg = rough.getContext("2d");
  await pixels(rough, (x, y, o) => { const v = 128 + n(x * k1 + 9, y * k1 + 3, wrap1) * 30; o[0] = o[1] = o[2] = v; o[3] = 255; });
  rg.globalAlpha = 0.5; rg.drawImage(col, 0, 0); // arcs read as slightly smoother paths
  return { col, rough };
});

// Lime-washed wall over a sea-green oil-paint dado to 1.05 m, a 4 cm skirting,
// corner darkening baked at every edge. u runs along the wall, v up it (3.4 m).
const wallMaps = (S) => cached("wall" + S, async () => {
  const W = S, H = S / 2, n = valueNoise(77), col = mkCanvas(W, H), rough = mkCanvas(W, H);
  const dadoY = H * (1 - 1.05 / 3.4), skirtY = H * (1 - 0.04 / 3.4);
  await pixels(col, (x, y, o) => {
    const streak = n(x * 0.09, 3.3, 256) * 0.5 + n(x * 0.023, y * 0.004, 256) * 0.5;
    const blot = n(x * 0.012 + 4, y * 0.02 + 9, 256);
    let r, g, b;
    if (y < dadoY) { const v = (streak - 0.5) * 12 + (blot - 0.5) * 16; r = 218 + v; g = 210 + v; b = 192 + v * 1.1; }
    else if (y < skirtY) { const v = (n(x * 0.05, y * 0.05, 256) - 0.5) * 10; r = 63 + v; g = 127 + v; b = 110 + v; }
    else { r = 44; g = 92; b = 79; }
    o[0] = r; o[1] = g; o[2] = b; o[3] = 255;
  });
  const g = col.getContext("2d");
  g.fillStyle = "rgba(20,48,40,0.55)"; g.fillRect(0, dadoY - 1, W, Math.max(2, H / 256)); // the painted edge
  const edge = (x0, y0, x1, y1, a) => { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, `rgba(40,30,20,${a})`); gr.addColorStop(1, "rgba(40,30,20,0)"); g.fillStyle = gr; };
  const cy = H * (0.25 / 3.4), cx = W * (0.25 / 8);
  edge(0, 0, 0, cy, 0.22); g.fillRect(0, 0, W, cy);
  edge(0, H, 0, H - cy, 0.3); g.fillRect(0, H - cy, W, cy);
  edge(0, 0, cx, 0, 0.2); g.fillRect(0, 0, cx, H);
  edge(W, 0, W - cx, 0, 0.2); g.fillRect(W - cx, 0, cx, H);
  const r = rng(9);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(30,40,30,${0.04 + r() * 0.05})`; g.beginPath(); g.ellipse(r() * W, dadoY + r() * (H - dadoY) * 0.8, 3 + r() * 14, 1 + r() * 3, 0, 0, 6.28); g.fill(); } // scuffs
  const rgc = rough.getContext("2d");
  rgc.fillStyle = "rgb(235,235,235)"; rgc.fillRect(0, 0, W, dadoY);
  rgc.fillStyle = "rgb(115,115,115)"; rgc.fillRect(0, dadoY, W, H - dadoY);
  return { col, rough };
});

// The front wall: the same lime-wash, plus the ghost of the old blackboard the
// panel replaced: a 3.6 × 1.25 m rectangle of cleaner, less yellowed paint
// with four filled screw holes, and the scar of the chalk tray under it.
const frontWallMaps = (S) => cached("front" + S, async () => {
  const base = await wallMaps(S), W = S, H = S / 2;
  const col = mkCanvas(W, H), g = col.getContext("2d");
  g.drawImage(base.col, 0, 0);
  const u = (x) => ((x + ROOM.w / 2) / ROOM.w) * W, v = (y) => (1 - y / ROOM.h) * H;
  const x0 = u(-1.8), x1 = u(1.8), y0 = v(2.295), y1 = v(1.065);
  g.save(); g.filter = `blur(${Math.max(2, W / 170)}px)`;
  g.fillStyle = "rgba(246,244,236,0.30)"; g.fillRect(x0, y0, x1 - x0, y1 - y0);
  g.fillStyle = "rgba(120,104,80,0.10)"; g.fillRect(x0 - 2, y1, x1 - x0 + 4, Math.max(2, H / 300)); // the tray's scar
  g.restore();
  g.strokeStyle = "rgba(90,80,66,0.10)"; g.lineWidth = Math.max(1, W / 1024); g.strokeRect(x0, y0, x1 - x0, y1 - y0);
  for (const [x, y] of [[x0 + W * 0.006, y0 + H * 0.012], [x1 - W * 0.006, y0 + H * 0.012], [x0 + W * 0.006, y1 - H * 0.012], [x1 - W * 0.006, y1 - H * 0.012]]) {
    g.fillStyle = "rgba(70,62,52,0.35)"; g.beginPath(); g.arc(x, y, Math.max(1.5, W / 520), 0, 6.28); g.fill();
    g.fillStyle = "rgba(250,248,240,0.7)"; g.beginPath(); g.arc(x - 0.4, y - 0.4, Math.max(1, W / 800), 0, 6.28); g.fill();
  }
  return { col, rough: base.rough };
});

// Wood with ring grain, greyscale-warm so one canvas serves sheesham and teak
// (tinted by the material). The desk variant carries pale elbow bands.
const woodMaps = (S, worn) => cached("wood" + S + worn, async () => {
  const W = S, H = S / 4, n = valueNoise(worn ? 18 : 17), col = mkCanvas(W, H), rough = mkCanvas(W, H);
  await pixels(col, (x, y, o) => {
    const u = x / W, v = y / H;
    const ring = Math.sin((v * 34 + n(u * 6, v * 3, 256) * 5.5 + n(u * 40, v * 9, 256) * 0.6) * Math.PI);
    const fine = n(x * 0.9, y * 0.09, 256);
    let L = 150 + ring * 34 + (fine - 0.5) * 30;
    if (worn) L += 10 * sstep(0.78, 0.84, v) * (1 - sstep(0.95, 0.99, v)) * (0.6 + 0.4 * n(u * 5 + 3, 7.7, 256));
    o[0] = L * 1.0; o[1] = L * 0.86; o[2] = L * 0.74; o[3] = 255;
  });
  const g = col.getContext("2d"), r = rng(worn ? 4 : 3);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(30,16,8,${0.15 + r() * 0.25})`; g.fillRect(r() * W, r() * H, 2 + r() * 6, 1); } // pores
  if (worn) for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,236,214,${0.05 + r() * 0.07})`; g.fillRect(r() * W, H * (0.8 + r() * 0.16), 8 + r() * 40, 1); } // scratches
  await pixels(rough, (x, y, o) => {
    const u = x / W, v = y / H;
    let R = 150 + (n(x * 0.2, y * 0.2, 256) - 0.5) * 30;
    if (worn) R -= 22 * sstep(0.78, 0.84, v) * (1 - sstep(0.95, 0.99, v)) * (0.6 + 0.4 * n(u * 5 + 3, 7.7, 256));
    o[0] = o[1] = o[2] = R; o[3] = 255;
  }, 128);
  return { col, rough };
});

// The window as light sees it: white where light passes, dark bars: frame,
// 7 vertical round bars Ø16 mm, a lozenge band at 2/3 height. 1.40 × 1.60 m.
const grillCookie = () => cached("cookie", async () => {
  const S = 256, c = mkCanvas(S, S), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, S, S);
  g.fillStyle = "#000"; g.strokeStyle = "#000";
  const fx = S * (0.05 / 1.4), fy = S * (0.05 / 1.6);
  g.fillRect(0, 0, S, fy); g.fillRect(0, S - fy, S, fy); g.fillRect(0, 0, fx, S); g.fillRect(S - fx, 0, fx, S);
  const bw = Math.max(2.5, S * (0.016 / 1.4));
  for (let i = 1; i <= 7; i++) g.fillRect(S * (i / 8) - bw / 2, 0, bw, S);
  const yb = S * (1 - 2 / 3), hb = S * (0.16 / 1.6), fl = S * (0.022 / 1.6);
  g.fillRect(0, yb - hb / 2, S, fl); g.fillRect(0, yb + hb / 2 - fl, S, fl);
  g.lineWidth = bw * 0.9; g.beginPath();
  const n = 8, w = S / n;
  for (let i = 0; i < n; i++) {
    const x0 = i * w;
    g.moveTo(x0, yb); g.lineTo(x0 + w / 2, yb - hb / 2 + fl); g.lineTo(x0 + w, yb); g.lineTo(x0 + w / 2, yb + hb / 2 - fl); g.closePath();
  }
  g.stroke();
  return c;
});

// Outside the windows: trees and a far building line, pre-blurred.
const outsideCanvas = () => cached("outside", async () => {
  const c = mkCanvas(1024, 256), g = c.getContext("2d"), r = rng(42);
  g.filter = "blur(2px)";
  g.fillStyle = "rgba(60,72,70,0.9)";
  let x = 0;
  while (x < 1024) { const w = 40 + r() * 120, h = 30 + r() * 70; g.fillRect(x, 256 - 90 - h, w, h + 90); x += w + r() * 30; }
  g.fillStyle = "rgba(34,58,40,0.97)";
  for (let i = 0; i < 70; i++) { const cx = r() * 1024, cy = 120 + r() * 80, rr = 18 + r() * 46; g.beginPath(); g.arc(cx, cy, rr, 0, 6.28); g.fill(); }
  g.fillRect(0, 190, 1024, 66);
  g.fillStyle = "rgba(28,40,30,1)";
  for (let i = 0; i < 9; i++) g.fillRect(r() * 1024, 150 + r() * 40, 4 + r() * 5, 120);
  return c;
});

const hexCanvas = () => cached("hex", async () => {
  const c = mkCanvas(512, 32), g = c.getContext("2d");
  g.fillStyle = "#808080"; g.fillRect(0, 0, 512, 32);
  g.fillStyle = "#000";
  for (let row = 0; row < 4; row++) for (let i = 0; i < 86; i++) { g.beginPath(); g.arc(4 + i * 6 + (row % 2) * 3, 5 + row * 7.4, 2, 0, 6.28); g.fill(); }
  return c;
});

// Paper atlas: the periodic-table chart (left), a class routine and a notice
// (right), cork (bottom left). English only, like the rest of rupok.app/.
const paperAtlas = () => cached("paper", async () => {
  const c = mkCanvas(1024, 1024), g = c.getContext("2d"), r = rng(12);
  // Chart 512 × 768.
  g.fillStyle = "#f4ecd8"; g.fillRect(0, 0, 512, 768);
  g.fillStyle = "#c8452e"; g.fillRect(0, 0, 512, 110);
  g.fillStyle = "#fff8ea"; g.font = '700 54px "Jost", system-ui, sans-serif'; g.textAlign = "center";
  g.fillText("Elements", 256, 76);
  const letters = ["H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne", "Na"];
  const hues = ["#2f6b4f", "#c8452e", "#1c5d99", "#b07a12", "#2f6b4f", "#c8452e", "#1c5d99", "#b07a12", "#2f6b4f", "#c8452e", "#1c5d99"];
  letters.forEach((L, i) => {
    const col = i % 3, row = Math.floor(i / 3), x = 30 + col * 156, y = 135 + row * 152;
    g.fillStyle = "rgba(255,255,255,0.7)"; g.fillRect(x, y, 140, 136);
    g.strokeStyle = hues[i]; g.lineWidth = 4; g.strokeRect(x + 2, y + 2, 136, 132);
    g.fillStyle = hues[i]; g.font = '700 76px "Jost", system-ui, sans-serif'; g.fillText(L, x + 70, y + 96);
  });
  // Routine 512 × 512.
  g.fillStyle = "#fbfaf4"; g.fillRect(512, 0, 512, 512);
  g.fillStyle = "#1d2125"; g.font = '700 38px "Jost", system-ui, sans-serif'; g.fillText("Class routine", 768, 64);
  g.strokeStyle = "#5f6670"; g.lineWidth = 2;
  for (let i = 0; i <= 6; i++) { g.beginPath(); g.moveTo(540, 100 + i * 64); g.lineTo(996, 100 + i * 64); g.stroke(); }
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(540 + i * 114, 100); g.lineTo(540 + i * 114, 484); g.stroke(); }
  g.fillStyle = "#3a4048"; g.font = '600 20px "Jost", system-ui, sans-serif';
  const subj = ["Bangla", "English", "Maths", "Science", "Physics", "ICT"];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) g.fillText(subj[(i + j) % 6], 597 + j * 114, 141 + i * 64);
  // Notice 512 × 512: ruled lines like handwriting.
  g.fillStyle = "#eef3f8"; g.fillRect(512, 512, 512, 512);
  g.strokeStyle = "rgba(28,126,214,0.35)";
  for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(540, 580 + i * 34); g.lineTo(990, 580 + i * 34); g.stroke(); }
  g.strokeStyle = "rgba(29,33,37,0.75)"; g.lineWidth = 2.4;
  for (let i = 0; i < 9; i++) { g.beginPath(); let x = 552; g.moveTo(x, 572 + i * 34); while (x < 960 - r() * 200) { x += 6 + r() * 10; g.lineTo(x, 572 + i * 34 - r() * 8); } g.stroke(); }
  // Cork 512 × 256.
  for (let i = 0; i < 9000; i++) { const v = 120 + r() * 70; g.fillStyle = `rgb(${v + 40},${v},${v - 40})`; g.fillRect(r() * 512, 768 + r() * 256, 2 + r() * 2, 2 + r() * 2); }
  // Paper grain over everything.
  g.globalAlpha = 0.06; for (let i = 0; i < 6000; i++) { g.fillStyle = r() < 0.5 ? "#000" : "#fff"; g.fillRect(r() * 1024, r() * 768, 1, 1); }
  return c;
});

// The old blackboard around the panel: slate with chalk ghosts of years.
const slateCanvas = () => cached("slate", async () => {
  const c = mkCanvas(1024, 384), g = c.getContext("2d"), r = rng(23);
  g.fillStyle = "#26302c"; g.fillRect(0, 0, 1024, 384);
  g.globalAlpha = 0.05; g.fillStyle = "#e8ece6";
  for (let i = 0; i < 60; i++) { g.beginPath(); g.ellipse(r() * 1024, r() * 384, 40 + r() * 160, 8 + r() * 30, (r() - 0.5) * 0.4, 0, 6.28); g.fill(); }
  g.globalAlpha = 0.07; g.strokeStyle = "#e8ece6"; g.lineWidth = 2;
  for (let i = 0; i < 40; i++) { g.beginPath(); const x = r() * 1024, y = r() * 384; g.moveTo(x, y); for (let k = 0; k < 6; k++) g.lineTo(x + k * 10 + r() * 6, y + (r() - 0.5) * 12); g.stroke(); }
  return c;
});

// A flat hand seen from the class side, fingers up: the palm wipes the glass.
// Pre-blurred (it is 4 cm in front of the focus plane).
const palmCanvas = () => cached("palm", async () => {
  const c = mkCanvas(256, 332), g = c.getContext("2d");
  g.filter = "blur(9px)"; g.fillStyle = "#fff";
  g.beginPath(); g.ellipse(132, 222, 64, 78, 0.05, 0, 6.28); g.fill(); // palm
  g.beginPath(); g.ellipse(132, 300, 44, 40, 0, 0, 6.28); g.fill(); // wrist
  const finger = (x, y, len, w, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.roundRect(-w / 2, -len, w, len + 10, w / 2); g.fill(); g.restore(); };
  finger(88, 168, 92, 30, -0.16); finger(118, 156, 112, 31, -0.05); finger(148, 156, 106, 30, 0.05); finger(176, 170, 84, 27, 0.16);
  finger(196, 236, 84, 34, 0.95); // thumb
  return c;
});

const contactCanvas = () => cached("contact", async () => {
  const c = mkCanvas(128, 128), g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(0,0,0,0.85)"); gr.addColorStop(0.45, "rgba(0,0,0,0.42)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return c;
});

const feltCanvas = () => cached("felt", async () => {
  const c = mkCanvas(128, 64), g = c.getContext("2d"), r = rng(8);
  g.fillStyle = "#6f7377"; g.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 2400; i++) { const v = 90 + r() * 60; g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.5)`; g.fillRect(r() * 128, r() * 64, 1, 1); }
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, "rgba(240,240,236,0.55)"); gr.addColorStop(0.25, "rgba(240,240,236,0)"); gr.addColorStop(0.75, "rgba(240,240,236,0)"); gr.addColorStop(1, "rgba(240,240,236,0.55)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 64);
  return c;
});

function texFrom(canvas, { srgb = true, repeat = false, mip = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  return t;
}

// ------------------------------------------------------------- the set ---
// Metres; origin on the floor at the room centre; front wall at z = −4.5.
const ROOM = { w: 7.0, d: 9.0, h: 3.4 };
const WIN = { x: -3.5, w: 1.4, h: 1.6, sill: 0.85, zs: [-2.6, 0, 2.6] };
const PANEL = { c: new THREE.Vector3(0, 1.62, -4.454), sw: 1.9, sh: 1.069, bw: 1.95, bh: 1.119, bd: 0.032 };
const SZ = PANEL.c.z + PANEL.bd / 2 + 0.0015; // the glass plane
const BENCH_X = [-1.55, 1.55], BENCH_Z = [-2.7, -1.6, -0.5, 0.6, 1.7, 2.8];
const FANS = [[-1.5, 3.12, -1.6], [1.5, 3.12, -1.6], [0, 3.12, 1.9]];
const TABLE = { x: 1.9, z: -3.6, w: 1.2, d: 0.6, h: 0.76 };
const TRAY = { y: PANEL.c.y - PANEL.bh / 2 - 0.04, z: -4.45 };
// School bags on the benches: bottle green, brick, khaki (x, row z, colour, yaw).
const BAGS = [[-2.15, -0.5, 0x2f5a3a, 0.15], [0.95, 1.7, 0x8a3b2a, -0.2], [-2.15, 1.7, 0x8c7a52, 0.08]];

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v3 = new THREE.Vector3(), _s3 = new THREE.Vector3();
const mat = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** Non-indexed copy with exactly position/normal/uv (+ colour), transformed. */
function prep(g, m, color) {
  const src = g.index ? g.toNonIndexed() : g.clone();
  if (g !== src) g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", src.getAttribute("position"));
  out.setAttribute("normal", src.getAttribute("normal") ?? new THREE.Float32BufferAttribute(new Float32Array(src.getAttribute("position").count * 3), 3));
  out.setAttribute("uv", src.getAttribute("uv") ?? new THREE.Float32BufferAttribute(new Float32Array(src.getAttribute("position").count * 2), 2));
  if (!src.getAttribute("normal")) out.computeVertexNormals();
  if (m) out.applyMatrix4(m);
  if (color !== undefined) {
    const c = new THREE.Color(color), n = out.getAttribute("position").count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    out.setAttribute("color", new THREE.Float32BufferAttribute(a, 3));
  }
  return out;
}
const merge = (list) => { const g = mergeGeometries(list, false); list.forEach((x) => x.dispose()); return g; };
const rbox = (w, h, d, r = 0.004, segs = 1) => new RoundedBoxGeometry(w, h, d, segs, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
function uvRect(g, u0, v0, u1, v1) { // remaps a plane's 0..1 uvs into an atlas rect
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}
function uvConst(g, u, v) { const uv = g.getAttribute("uv"); for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v); return g; }

/** Builds the classroom. Returns the root group and everything that animates. */
async function buildSet(T, tier, disposables) {
  const hi = tier === "high", lowT = tier === "low";
  const S = hi ? 1024 : 512;
  const track = (x) => (disposables.push(x), x);
  const root = new THREE.Group();
  const add = (o, cast = false, recv = true) => { o.castShadow = cast; o.receiveShadow = recv; if (o.geometry && !disposables.includes(o.geometry)) track(o.geometry); root.add(o); return o; };

  const [floorC, wallC, deskC, woodC, cookieC, outsideC, hexC, paperC, frontC, contactC, feltC, palmC] = await Promise.all([
    floorMaps(S), wallMaps(S), woodMaps(S, true), woodMaps(S, false), grillCookie(), outsideCanvas(), hexCanvas(), paperAtlas(), frontWallMaps(S), contactCanvas(), feltCanvas(), palmCanvas(),
  ]);
  const tex = (c, o) => track(texFrom(c, o));

  // Materials (C8: standard / physical, lit by the room environment).
  const M = {
    wall: new THREE.MeshStandardMaterial({ map: tex(wallC.col), roughnessMap: tex(wallC.rough, { srgb: false }), roughness: 1, metalness: 0 }),
    front: new THREE.MeshStandardMaterial({ map: tex(frontC.col), roughnessMap: tex(frontC.rough, { srgb: false }), roughness: 1, metalness: 0 }),
    floor: new THREE.MeshStandardMaterial({ map: tex(floorC.col, { repeat: true, aniso: 8 }), roughnessMap: tex(floorC.rough, { srgb: false, repeat: true }), roughness: 1, metalness: 0, envMapIntensity: 1.25 }),
    ceil: new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.95 }),
    teak: new THREE.MeshPhysicalMaterial({ map: tex(woodC.col, { repeat: true }), color: 0x6a4630, roughness: 0.62, clearcoat: lowT ? 0 : 0.12, clearcoatRoughness: 0.68, vertexColors: true, envMapIntensity: 0.7 }),
    desk: new THREE.MeshPhysicalMaterial({ map: tex(deskC.col), roughnessMap: tex(deskC.rough, { srgb: false }), color: 0x3d2a20, roughness: 1, clearcoat: lowT ? 0 : 0.12, clearcoatRoughness: 0.68, envMapIntensity: 0.6 }),
    wood: new THREE.MeshPhysicalMaterial({ map: tex(woodC.col, { repeat: true }), roughnessMap: tex(woodC.rough, { srgb: false, repeat: true }), color: 0x33241c, roughness: 1, clearcoat: lowT ? 0 : 0.12, clearcoatRoughness: 0.68, envMapIntensity: 0.6 }),
    grill: new THREE.MeshStandardMaterial({ color: 0x2f6b4f, roughness: 0.5, metalness: 0.2 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 1, vertexColors: true }),
    fabric: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, vertexColors: true }),
    paper: new THREE.MeshStandardMaterial({ map: tex(paperC), roughness: 0.9 }),
    enamel: new THREE.MeshPhysicalMaterial({ color: 0xf2efe6, roughness: 0.38, clearcoat: lowT ? 0 : 0.4, clearcoatRoughness: 0.3 }),
    blade: new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.42, transparent: true, opacity: 1 }),
    bezel: new THREE.MeshPhysicalMaterial({ color: 0x16181b, metalness: 0.9, roughness: 0.28, anisotropy: hi ? 0.6 : 0, anisotropyRotation: 0 }),
    chamfer: new THREE.MeshStandardMaterial({ color: 0x8a9097, metalness: 1, roughness: 0.18 }),
    palm: new THREE.MeshBasicMaterial({ color: 0x1a1410, alphaMap: tex(palmC, { srgb: false }), transparent: true, opacity: 0, depthWrite: false }),
    speaker: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6, metalness: 0.6, bumpMap: tex(hexC, { srgb: false }), bumpScale: 2.0 }),
    led: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    felt: new THREE.MeshStandardMaterial({ map: tex(feltC), roughness: 1 }),
    contact: new THREE.MeshBasicMaterial({ map: tex(contactC), transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
  M.palmShadow = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: M.palm.alphaMap, transparent: true, opacity: 0, depthWrite: false });
  M.desk.map.wrapS = THREE.ClampToEdgeWrapping;
  Object.values(M).forEach(track);

  // --- room shell -----------------------------------------------------
  const floorG = new THREE.PlaneGeometry(ROOM.w, ROOM.d);
  uvRect(floorG, 0, 0, ROOM.w / 2, ROOM.d / 2);
  const floor = add(new THREE.Mesh(prep(floorG, mat(0, 0, 0, -Math.PI / 2)), M.floor));
  const ceil = add(new THREE.Mesh(prep(new THREE.PlaneGeometry(ROOM.w, ROOM.d), mat(0, ROOM.h, 0, Math.PI / 2)), M.ceil), true, true);

  const walls = [];
  add(new THREE.Mesh(prep(new THREE.PlaneGeometry(ROOM.w, ROOM.h), mat(0, ROOM.h / 2, -ROOM.d / 2)), M.front), true, true).material.shadowSide = THREE.DoubleSide;
  walls.push(prep(new THREE.PlaneGeometry(ROOM.w, ROOM.h), mat(0, ROOM.h / 2, ROOM.d / 2, 0, Math.PI)));
  walls.push(prep(new THREE.PlaneGeometry(ROOM.d, ROOM.h), mat(ROOM.w / 2, ROOM.h / 2, 0, 0, -Math.PI / 2)));
  // Left wall with three window openings (shape x = −world z).
  const shape = new THREE.Shape();
  shape.moveTo(-ROOM.d / 2, 0); shape.lineTo(ROOM.d / 2, 0); shape.lineTo(ROOM.d / 2, ROOM.h); shape.lineTo(-ROOM.d / 2, ROOM.h); shape.closePath();
  for (const z of WIN.zs) {
    const h = new THREE.Path(), s0 = -z - WIN.w / 2, s1 = -z + WIN.w / 2;
    h.moveTo(s0, WIN.sill); h.lineTo(s0, WIN.sill + WIN.h); h.lineTo(s1, WIN.sill + WIN.h); h.lineTo(s1, WIN.sill); h.closePath();
    shape.holes.push(h);
  }
  const lw = new THREE.ShapeGeometry(shape);
  { const p = lw.getAttribute("position"), uv = lw.getAttribute("uv"); for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + ROOM.d / 2) / ROOM.d, p.getY(i) / ROOM.h); }
  walls.push(prep(lw, mat(WIN.x, 0, 0, 0, Math.PI / 2)));
  for (const z of WIN.zs) { // reveals, 0.24 m deep
    const dx = -0.12, y0 = WIN.sill, y1 = WIN.sill + WIN.h;
    walls.push(prep(uvConst(new THREE.PlaneGeometry(0.24, WIN.w), 0.5, 0.8), mat(WIN.x + dx, y1, z, Math.PI / 2, 0, 0)));
    walls.push(prep(uvConst(new THREE.PlaneGeometry(0.24, WIN.w), 0.5, 0.8), mat(WIN.x + dx, y0, z, -Math.PI / 2, 0, 0)));
    walls.push(prep(uvConst(new THREE.PlaneGeometry(0.24, WIN.h), 0.5, 0.8), mat(WIN.x + dx, (y0 + y1) / 2, z - WIN.w / 2, 0, 0)));
    walls.push(prep(uvConst(new THREE.PlaneGeometry(0.24, WIN.h), 0.5, 0.8), mat(WIN.x + dx, (y0 + y1) / 2, z + WIN.w / 2, 0, Math.PI)));
  }
  const wallMesh = add(new THREE.Mesh(merge(walls), M.wall), true, true);
  wallMesh.material.shadowSide = THREE.DoubleSide;
  ceil.material.shadowSide = THREE.DoubleSide;

  // --- outside: graded sky + trees and a far building line ---------------
  const skyMat = track(new THREE.ShaderMaterial({
    uniforms: { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uOut: { value: tex(outsideC) }, uLum: { value: 1 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform vec3 uTop, uHor; uniform sampler2D uOut; uniform float uLum; varying vec2 vUv;
      void main(){ vec3 sky = mix(uHor, uTop, smoothstep(0.25, 1.0, vUv.y));
        vec4 o = texture2D(uOut, vec2(fract(vUv.x * 1.6), clamp(vUv.y * 1.35 - 0.06, 0.0, 1.0)));
        vec3 sil = o.rgb * (0.35 + 0.65 * uHor);
        gl_FragColor = vec4(mix(sky, sil, o.a * 0.92) * uLum, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    fog: false,
  }));
  const sky = add(new THREE.Mesh(new THREE.PlaneGeometry(ROOM.d + 4, ROOM.h + 1.2), skyMat), false, false);
  sky.position.set(WIN.x - 1.6, ROOM.h / 2 + 0.3, 0); sky.rotation.y = Math.PI / 2;
  track(sky.geometry);

  // --- grills: frame, 7 round bars Ø16 mm, a lozenge band; one geometry ----
  const grillParts = [];
  for (const z of WIN.zs) {
    const x = WIN.x - 0.05, y0 = WIN.sill, yc = WIN.sill + WIN.h / 2;
    for (const [w, h, d, px, py, pz] of [[0.03, WIN.h, 0.04, x, yc, z - WIN.w / 2 + 0.02], [0.03, WIN.h, 0.04, x, yc, z + WIN.w / 2 - 0.02], [0.03, 0.04, WIN.w, x, y0 + 0.02, z], [0.03, 0.04, WIN.w, x, y0 + WIN.h - 0.02, z]])
      grillParts.push(prep(rbox(w, h, d, 0.004), mat(px, py, pz)));
    for (let i = 1; i <= 7; i++) grillParts.push(prep(new THREE.CylinderGeometry(0.008, 0.008, WIN.h, 8, 1), mat(x, yc, z - WIN.w / 2 + (WIN.w * i) / 8)));
    const yb = y0 + (WIN.h * 2) / 3, hb = 0.16;
    grillParts.push(prep(rbox(0.012, 0.022, WIN.w, 0.003), mat(x, yb - hb / 2, z)), prep(rbox(0.012, 0.022, WIN.w, 0.003), mat(x, yb + hb / 2, z)));
    // Lozenges: four rods per diamond, in the window plane (rotation about x).
    const n = 8, w = WIN.w / n, hh = hb / 2 - 0.011, L = Math.hypot(w / 2, hh) + 0.008, phi = Math.atan2(w / 2, hh);
    for (let i = 0; i < n; i++) {
      const z0 = z - WIN.w / 2 + i * w;
      for (const [dy, dz, sg] of [[1, 1, 1], [1, 3, -1], [-1, 1, -1], [-1, 3, 1]])
        grillParts.push(prep(new THREE.CylinderGeometry(0.006, 0.006, L, 6, 1), mat(x, yb + (dy * hh) / 2, z0 + (dz * w) / 4, sg * phi, 0, 0)));
    }
  }
  add(new THREE.Mesh(merge(grillParts), M.grill), true, true);

  // --- front wall: the panel (the old blackboard is only a ghost in the paint) ---
  const teak = [];
  // Teacher's table and chair.
  const tY = TABLE.h;
  teak.push(prep(rbox(TABLE.w, 0.035, TABLE.d, 0.008, 2), mat(TABLE.x, tY - 0.0175, TABLE.z), 0xffffff));
  teak.push(prep(rbox(TABLE.w - 0.1, 0.12, 0.02, 0.004), mat(TABLE.x, tY - 0.1, TABLE.z + TABLE.d / 2 - 0.05), 0xe8dccf));
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) teak.push(prep(rbox(0.045, tY - 0.035, 0.045, 0.006), mat(TABLE.x + dx * (TABLE.w / 2 - 0.05), (tY - 0.035) / 2, TABLE.z + dz * (TABLE.d / 2 - 0.05)), 0xffffff));
  const ch = { x: TABLE.x - 0.1, z: TABLE.z - 0.55 };
  teak.push(prep(rbox(0.42, 0.03, 0.4, 0.008), mat(ch.x, 0.46, ch.z), 0xffffff));
  teak.push(prep(rbox(0.42, 0.42, 0.03, 0.008), mat(ch.x, 0.7, ch.z - 0.2, 0.08), 0xffffff));
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) teak.push(prep(rbox(0.035, 0.45, 0.035, 0.005), mat(ch.x + dx * 0.18, 0.225, ch.z + dz * 0.17), 0xffffff));
  // Door (front right), notice board frame, chart rail.
  teak.push(prep(rbox(0.05, 2.1, 0.95, 0.01, 2), mat(ROOM.w / 2 - 0.02, 1.05, -2.3), 0xd8cfc4));
  for (const [y, z, w, h] of [[2.12, -2.3, 1.12, 0.06], [1.05, -2.3 - 0.535, 0.06, 2.1], [1.05, -2.3 + 0.535, 0.06, 2.1]]) teak.push(prep(rbox(0.04, h, w, 0.005), mat(ROOM.w / 2 - 0.03, y, z), 0xffffff));
  teak.push(prep(rbox(0.03, 0.92, 1.24, 0.008), mat(ROOM.w / 2 - 0.016, 1.55, 2.2), 0xffffff));
  teak.push(prep(new THREE.CylinderGeometry(0.008, 0.008, 0.66, 8), mat(ROOM.w / 2 - 0.03, 2.16, 0.3, Math.PI / 2), 0xffffff));
  add(new THREE.Mesh(merge(teak), M.teak), true, true);


  // Paper: স্বরবর্ণ chart, routine and notice on cork.
  const paper = [];
  paper.push(prep(uvRect(new THREE.PlaneGeometry(0.6, 0.9), 0, 0.25, 0.5, 1), mat(ROOM.w / 2 - 0.012, 1.7, 0.3, 0, -Math.PI / 2)));
  paper.push(prep(uvRect(new THREE.PlaneGeometry(1.18, 0.86), 0, 0, 0.5, 0.25), mat(ROOM.w / 2 - 0.034, 1.55, 2.2, 0, -Math.PI / 2)));
  paper.push(prep(uvRect(new THREE.PlaneGeometry(0.42, 0.42), 0.5, 0.5, 1, 1), mat(ROOM.w / 2 - 0.038, 1.68, 1.9, 0, -Math.PI / 2, 0.03)));
  paper.push(prep(uvRect(new THREE.PlaneGeometry(0.36, 0.36), 0.5, 0, 1, 0.5), mat(ROOM.w / 2 - 0.038, 1.5, 2.45, 0, -Math.PI / 2, -0.05)));
  add(new THREE.Mesh(merge(paper), M.paper));

  // The panel (86", 16:9). Bezel: slim, rounded, anodised graphite, 25 mm
  // borders, 32 mm deep; a polished chamfer ring shows only at its outer edge.
  const bezel = add(new THREE.Mesh(track(new RoundedBoxGeometry(PANEL.bw, PANEL.bh, PANEL.bd, 4, 0.006)), M.bezel), true, true);
  bezel.position.copy(PANEL.c);
  const cham = add(new THREE.Mesh(track(new RoundedBoxGeometry(PANEL.bw + 0.004, PANEL.bh + 0.004, PANEL.bd - 0.006, 3, 0.006)), M.chamfer), false, false);
  cham.position.copy(PANEL.c); cham.position.z -= 0.0045;
  const BB = PANEL.c.y - PANEL.sh / 2 - (PANEL.bh - PANEL.sh) / 4, BT = PANEL.c.y + PANEL.sh / 2 + (PANEL.bh - PANEL.sh) / 4; // bezel band centres
  const spk = add(new THREE.Mesh(track(new THREE.PlaneGeometry(0.62, 0.009)), M.speaker));
  spk.position.set(0, BB, SZ - 0.0005);
  // Lens, status LED, power LED: one emissive geometry; the lens body is metal.
  const leds = [];
  leds.push(prep(new THREE.CircleGeometry(0.0045, 16), mat(0, BT, SZ + 0.0008), 0x05070a));
  leds.push(prep(new THREE.CircleGeometry(0.0015, 10), mat(0.0012, BT + 0.0013, SZ + 0.001), 0x5a6a80));
  leds.push(prep(new THREE.CircleGeometry(0.0011, 10), mat(0.014, BT, SZ + 0.001), new THREE.Color(0x3ee6b0).multiplyScalar(3)));
  leds.push(prep(new THREE.CircleGeometry(0.0013, 10), mat(PANEL.sw / 2 - 0.02, BB, SZ + 0.001), new THREE.Color(0x3ee6b0).multiplyScalar(2)));
  add(new THREE.Mesh(merge(leds), M.led), false, false);

  // Metal: lens ring, ledge, styluses, bottles, tiffin carrier, clock rim.
  const metal = [];
  metal.push(prep(new THREE.TorusGeometry(0.0062, 0.0014, 8, 24), mat(0, BT, SZ), 0x2a2e33));
  // A slim anodised pen tray under the panel, two styluses on it.
  const ledgeY = TRAY.y, tz = TRAY.z;
  metal.push(prep(rbox(1.2, 0.014, 0.07, 0.004, 2), mat(0, ledgeY, tz), 0x2a2d31));
  metal.push(prep(rbox(1.2, 0.022, 0.005, 0.002), mat(0, ledgeY + 0.009, tz + 0.034), 0x2a2d31));
  for (const [x, c] of [[0.22, 0x1d2024], [0.31, 0xdfe3e7]]) metal.push(prep(new THREE.CapsuleGeometry(0.0055, 0.15, 4, 12), mat(x, ledgeY + 0.013, tz + 0.012, 0, 0, Math.PI / 2), c));
  const bottleProfile = [[0, 0], [0.034, 0], [0.036, 0.006], [0.036, 0.19], [0.03, 0.215], [0.016, 0.23], [0.016, 0.255], [0.0175, 0.258], [0.0175, 0.275], [0, 0.278]].map(([x, y]) => new THREE.Vector2(x, y));
  const deskTopY = (z) => 0.74 + 0.0175;
  metal.push(prep(new THREE.LatheGeometry(bottleProfile, 24), mat(-1.0, deskTopY() + 0.01, -1.6 - 0.05), 0xc7ccd1));
  metal.push(prep(new THREE.LatheGeometry(bottleProfile, 24), mat(2.3, deskTopY() + 0.01, 0.6 - 0.02), 0xb8c0c8));
  for (let i = 0; i < 3; i++) metal.push(prep(new THREE.CylinderGeometry(0.075, 0.072, 0.062, 28), mat(TABLE.x + 0.38, tY + 0.032 + i * 0.066, TABLE.z + 0.1), 0xd3d7db));
  metal.push(prep(new THREE.TorusGeometry(0.05, 0.006, 6, 20, Math.PI), mat(TABLE.x + 0.38, tY + 0.2, TABLE.z + 0.1), 0xc0c5ca));
  metal.push(prep(new THREE.TorusGeometry(0.17, 0.012, 10, 48), mat(0, 2.72, -4.47), 0x111316));
  add(new THREE.Mesh(merge(metal), M.metal), true, true);

  // Fabric: three school bags on the benches.
  const fabric = [];
  for (const [x, z, c, r] of BAGS) {
    const y = 0.45 + 0.0175;
    fabric.push(prep(rbox(0.3, 0.36, 0.13, 0.04, 2), mat(x, y + 0.18, z + 0.5, -0.12, r), c));
    fabric.push(prep(rbox(0.24, 0.16, 0.05, 0.02, 2), mat(x + Math.sin(r) * 0.08, y + 0.12, z + 0.5 + 0.075, -0.12, r), c));
    fabric.push(prep(new THREE.TorusGeometry(0.06, 0.012, 6, 16, Math.PI), mat(x, y + 0.36, z + 0.5, -0.12, r), 0x1d2125));
  }
  add(new THREE.Mesh(merge(fabric), M.fabric), true, true);

  // --- benches: one InstancedMesh per part ---------------------------------
  const pairs = [];
  for (const z of BENCH_Z) for (const x of BENCH_X) pairs.push([x, z]);
  const inst = (geo, material, n, fill) => {
    const m = new THREE.InstancedMesh(geo, material, n);
    track(geo);
    for (let i = 0; i < n; i++) m.setMatrixAt(i, fill(i));
    m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere();
    return add(m, true, true);
  };
  const tilt = 8 * DEG;
  inst(prep(rbox(2.1, 0.035, 0.42, 0.006, 2)), M.desk, 12, (i) => mat(pairs[i][0], 0.74, pairs[i][1], tilt));
  inst(prep(rbox(2.1, 0.035, 0.3, 0.006, 2)), M.wood, 12, (i) => mat(pairs[i][0], 0.45, pairs[i][1] + 0.5));
  inst(prep(rbox(2.02, 0.018, 0.3, 0.004)), M.wood, 12, (i) => mat(pairs[i][0], 0.57, pairs[i][1] + 0.02));
  inst(prep(new THREE.CylinderGeometry(0.018, 0.018, 2.02, 10)), M.wood, 12, (i) => mat(pairs[i][0], 0.12, pairs[i][1] + 0.2, 0, 0, Math.PI / 2));
  const frameParts = [];
  const leg = (h, z) => prep(rbox(0.045, h, 0.045, 0.005), mat(0, h / 2, z));
  frameParts.push(leg(0.72, -0.17), leg(0.7, 0.17), leg(0.43, 0.39), leg(0.43, 0.61));
  frameParts.push(prep(rbox(0.045, 0.06, 0.86, 0.006), mat(0, 0.05, 0.22)));
  frameParts.push(prep(rbox(0.05, 0.05, 0.46, 0.006), mat(0, 0.7, 0, tilt)));
  frameParts.push(prep(rbox(0.05, 0.045, 0.32, 0.006), mat(0, 0.41, 0.5)));
  frameParts.push(prep(rbox(0.04, 0.03, 0.36, 0.005), mat(0, 0.545, 0.02)));
  for (const z of [-0.17, 0.17, 0.39, 0.61]) frameParts.push(prep(rbox(0.06, 0.075, 0.06, 0.006), mat(0, 0.055, z)));
  const frameGeo = merge(frameParts);
  inst(frameGeo, M.wood, 36, (i) => { const [x, z] = pairs[Math.floor(i / 3)]; return mat(x + ((i % 3) - 1) * 0.99, 0, z); });

  // --- fans -----------------------------------------------------------------
  const hubProfile = [[0, -0.05], [0.07, -0.05], [0.105, -0.035], [0.12, -0.012], [0.12, 0.012], [0.095, 0.035], [0.03, 0.05], [0.012, 0.06], [0.012, 0.33], [0.05, 0.34], [0.06, 0.37], [0, 0.375]].map(([x, y]) => new THREE.Vector2(x, y));
  const hubGeo = prep(new THREE.LatheGeometry(hubProfile, 28));
  const hubs = inst(hubGeo, M.enamel, 3, (i) => mat(FANS[i][0], FANS[i][1] - 0.04, FANS[i][2]));
  hubs.castShadow = false;
  // Blades taper from 0.13 m at the root to 0.095 m, rounded tip, 12° pitch, 3° droop.
  const bs = new THREE.Shape();
  bs.moveTo(0, -0.065); bs.lineTo(0.56, -0.0475); bs.quadraticCurveTo(0.6, -0.04, 0.6, 0); bs.quadraticCurveTo(0.6, 0.04, 0.56, 0.0475); bs.lineTo(0, 0.065); bs.closePath();
  const bex = new THREE.ExtrudeGeometry(bs, { depth: 0.002, bevelEnabled: false, curveSegments: 6 });
  const bladeGeo = merge([prep(bex, mat(0.16, 0.001, 0, Math.PI / 2 + 12 * DEG, 0, -3 * DEG).multiply(new THREE.Matrix4())), prep(rbox(0.12, 0.006, 0.022, 0.002), mat(0.1, 0.004, 0, 0, 0, -3 * DEG))]);
  const blades = new THREE.InstancedMesh(bladeGeo, M.blade, 9);
  track(bladeGeo); blades.frustumCulled = false; add(blades, false, true);
  const discC = mkCanvas(256, 256); {
    const g = discC.getContext("2d"), gr = g.createRadialGradient(128, 128, 30, 128, 128, 128);
    gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.18, "rgba(255,255,255,0.5)"); gr.addColorStop(0.85, "rgba(255,255,255,0.32)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  }
  const discMat = track(new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.6, alphaMap: tex(discC, { srgb: false }), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  const discs = inst(prep(new THREE.CircleGeometry(0.74, 48), mat(0, 0, 0, -Math.PI / 2)), discMat, 3, (i) => mat(FANS[i][0], FANS[i][1] - 0.075, FANS[i][2]));
  discs.castShadow = false;
  const fan = { angle: 0, speed: 0, blades, discMat, set(rate, dt) {
    this.speed = rate; this.angle += rate * Math.PI * 2 * dt;
    for (let f = 0; f < 3; f++) for (let k = 0; k < 3; k++) {
      _m4.compose(_v3.set(FANS[f][0], FANS[f][1] - 0.075, FANS[f][2]), _q.setFromEuler(_e.set(0, this.angle + (k * 2 * Math.PI) / 3 + f * 0.7, 0)), _s3.set(1, 1, 1));
      blades.setMatrixAt(f * 3 + k, _m4);
    }
    blades.instanceMatrix.needsUpdate = true;
    const blur = sstep(1.2, 2.6, rate);
    M.blade.opacity = 1 - blur * 0.82; discMat.opacity = blur * 0.55;
  } };
  fan.set(0, 0);

  // --- contact shadows ---------------------------------------------------------
  const contacts = [];
  for (const [x, z] of pairs) for (let k = -1; k <= 1; k++) contacts.push(mat(x + k * 0.99, 0.003, z + 0.22, -Math.PI / 2, 0, 0, 0.22, 1.05, 1));
  contacts.push(mat(TABLE.x, 0.003, TABLE.z, -Math.PI / 2, 0, 0, 1.45, 0.85, 1), mat(ch.x, 0.003, ch.z, -Math.PI / 2, 0, 0, 0.6, 0.6, 1));
  contacts.push(mat(TABLE.x + 0.38, tY + 0.002, TABLE.z + 0.1, -Math.PI / 2, 0, 0, 0.26, 0.26, 1));
  contacts.push(mat(-1.0, 0.765, -1.65, -Math.PI / 2 + tilt, 0, 0, 0.12, 0.12, 1), mat(2.3, 0.765, 0.58, -Math.PI / 2 + tilt, 0, 0, 0.12, 0.12, 1));
  for (const [x, z] of BAGS) contacts.push(mat(x, 0.47, z + 0.5, -Math.PI / 2, 0, 0, 0.42, 0.24, 1));
  contacts.push(mat(0, PANEL.c.y - 0.01, -4.4985, 0, 0, 0, 2.1, 1.3, 1)); // the panel's shadow gap on the wall
  contacts.push(mat(0, 2.72, -4.495, 0, 0, 0, 0.5, 0.5, 1));
  inst(prep(new THREE.PlaneGeometry(1, 1)), M.contact, contacts.length, (i) => contacts[i]).castShadow = false;

  // --- clock face: hands are drawn into its canvas ----------------------------
  const clockC = mkCanvas(256, 256);
  const clockTex = tex(clockC, { mip: true });
  const clockMat = track(new THREE.MeshStandardMaterial({ map: clockTex, roughness: 0.6 }));
  const clockFace = add(new THREE.Mesh(track(new THREE.CircleGeometry(0.165, 48)), clockMat));
  clockFace.position.set(0, 2.72, -4.462);
  let clockMin = -1;
  const setClock = (min) => {
    const m = Math.floor(min);
    if (m === clockMin) return false;
    clockMin = m;
    const g = clockC.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#fbfaf6"; g.fillRect(0, 0, 256, 256);
    g.translate(128, 128);
    g.fillStyle = "#15181b"; g.font = '700 30px "Jost", system-ui, sans-serif'; g.textAlign = "center"; g.textBaseline = "middle";
    for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillText(String(i), Math.sin(a) * 98, -Math.cos(a) * 98); }
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, r0 = i % 5 ? 118 : 112; g.lineWidth = i % 5 ? 1.5 : 3; g.strokeStyle = "#15181b"; g.beginPath(); g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); g.lineTo(Math.sin(a) * 124, -Math.cos(a) * 124); g.stroke(); }
    const hand = (a, len, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(-Math.sin(a) * 14, Math.cos(a) * 14); g.lineTo(Math.sin(a) * len, -Math.cos(a) * len); g.stroke(); };
    hand((((m / 60) % 12) / 12) * Math.PI * 2, 62, 9, "#15181b");
    hand(((m % 60) / 60) * Math.PI * 2, 92, 6, "#15181b");
    g.fillStyle = "#c8452e"; g.beginPath(); g.arc(0, 0, 5, 0, 6.28); g.fill();
    clockTex.needsUpdate = true;
    return true;
  };

  // --- the felt duster, a prop on the tray (felt down) ---------------------------
  const duster = new THREE.Group();
  const dBack = new THREE.Mesh(track(rbox(0.15, 0.038, 0.06, 0.008, 2)), M.teak);
  dBack.position.y = 0.012 + 0.019;
  const dFelt = new THREE.Mesh(track(rbox(0.15, 0.012, 0.06, 0.003)), M.felt);
  dFelt.position.y = 0.006;
  duster.add(dBack, dFelt);
  dBack.castShadow = true;
  duster.position.set(-0.42, TRAY.y + 0.007, TRAY.z - 0.004); duster.rotation.y = 0.05;
  duster.visible = false; // the palm wipes the glass; the ledge carries only the two styluses
  root.add(duster);
  // --- the palm that wipes (Rupok's palm duster): a soft, out-of-focus hand in
  // front of the glass, and its shadow on the glass. ---------------------------------
  const palmGeo = track(new THREE.PlaneGeometry(0.2, 0.26));
  const palm = new THREE.Mesh(palmGeo, M.palm), palmSh = new THREE.Mesh(palmGeo, M.palmShadow);
  palm.renderOrder = 9; palmSh.renderOrder = 4; palm.visible = palmSh.visible = false;
  root.add(palm, palmSh);

  return { root, M, fan, duster, palm, palmSh, setClock, skyMat, bezel, floor, wallMesh, textures: { cookieC } };
}

// --------------------------------------------------------- the panel's ink ---
const IW = 1600, IH = 900; // ink space
const LX = (w, s) => `${w} ${s}px "Jost", "Hind Siliguri", system-ui, sans-serif`;
const BNF = (w, s, serif = true) => `${w} ${s}px ${serif ? '"Hind Siliguri", "Hind Siliguri"' : '"Hind Siliguri", "Hind Siliguri"'}, serif`;
const FACES = ['700 118px "Hind Siliguri"', '600 40px "Jost"', '700 40px "Jost"', '800 46px "Jost"', '700 40px "Hind Siliguri"', '600 72px "Jost"', 'italic 600 72px "Jost"', '600 40px "Inter Variable"'];
const loadFonts = () => Promise.race([
  Promise.all(FACES.map((f) => (document.fonts?.load ? document.fonts.load(f).catch(() => null) : null))),
  new Promise((r) => setTimeout(r, 2500)),
]);
let _mctx;
const measure = (s, font) => { _mctx ??= document.createElement("canvas").getContext("2d"); _mctx.font = font; return _mctx.measureText(s).width; };

/** The Bangla tagline, typeset and revealed left to right, the মাত্রা (headline
 * bar) of each word held back and drawn last as a stroke in the ink colour. */
function banglaLine(tl, text, { x = 800, y = 330, size = 118, dur = 1400, c = "ink" } = {}) {
  const font = BNF(700, size);
  _mctx ??= document.createElement("canvas").getContext("2d");
  _mctx.font = font;
  const m = _mctx.measureText(text);
  const w = Math.ceil(m.width), asc = Math.ceil(m.actualBoundingBoxAscent || size * 0.95), desc = Math.ceil(m.actualBoundingBoxDescent || size * 0.35);
  const pad = 10, cw = w + pad * 2, chh = asc + desc + pad * 2;
  const sc = mkCanvas(cw, chh), g = sc.getContext("2d", { willReadFrequently: true });
  g.font = font; g.fillStyle = "#000"; g.fillText(text, pad, pad + asc);
  const d = g.getImageData(0, 0, cw, chh).data;
  const cov = new Float32Array(chh);
  for (let r = 0; r < chh; r++) { let n = 0; for (let q = 0; q < cw; q++) if (d[(r * cw + q) * 4 + 3] > 128) n++; cov[r] = n; }
  let best = 0; for (let r = 1; r < chh; r++) if (cov[r] > cov[best]) best = r;
  let r0 = best, r1 = best;
  while (r0 > 0 && cov[r0 - 1] > cov[best] * 0.6) r0--;
  while (r1 < chh - 1 && cov[r1 + 1] > cov[best] * 0.6) r1++;
  const left = x - w / 2, base = y + (asc - desc) / 2, top = base - asc - 4, bottom = base + desc + 4;
  const bandTop = base - asc + (r0 - pad) - 1.5, bandBot = base - asc + (r1 - pad) + 1.5, bandMid = (bandTop + bandBot) / 2, thick = bandBot - bandTop;
  const segs = [];
  { const row = Math.round((r0 + r1) / 2); let s = -1, gap = 0;
    for (let q = 0; q <= cw; q++) {
      const on = q < cw && d[(row * cw + q) * 4 + 3] > 128;
      if (on) { if (s < 0) s = q; gap = 0; } else if (s >= 0 && ++gap > 5) { const e = q - gap; if (e - s > size * 0.18) segs.push([s, e]); s = -1; gap = 0; }
    } }
  const t0 = tl.t;
  let matraEnd = Infinity;
  // The line is set once into its own canvas per colour; each frame shows it
  // through a feathered edge (a pen's soft leading edge, not a scissor cut),
  // with the মাত্রা band held back until its stroke is drawn.
  const FE = 18, bmps = {}, scr = mkCanvas(cw + FE * 2, chh), sg = scr.getContext("2d");
  const bmpOf = (col) => bmps[col] ??= (() => { const b = mkCanvas(cw + FE * 2, chh), bg = b.getContext("2d"); bg.font = font; bg.fillStyle = col; bg.fillText(text, pad + FE, pad + asc); return b; })();
  const draw = (ctx, p, el, pal) => {
    const col = pal[c] ?? c, ox = left - pad - FE, oy = base - asc - pad;
    if (t0 + el >= matraEnd) { ctx.drawImage(bmpOf(col), ox, oy); return; }
    sg.globalCompositeOperation = "source-over"; sg.clearRect(0, 0, scr.width, scr.height); sg.drawImage(bmpOf(col), 0, 0);
    sg.globalCompositeOperation = "destination-in";
    const xr = pad + FE + w * p, gr = sg.createLinearGradient(xr - FE, 0, xr + 2, 0);
    gr.addColorStop(0, "#000"); gr.addColorStop(1, "rgba(0,0,0,0)");
    sg.fillStyle = gr; sg.fillRect(0, 0, scr.width, scr.height);
    sg.globalCompositeOperation = "destination-out"; sg.fillRect(0, bandTop - oy, scr.width, bandBot - bandTop);
    sg.globalCompositeOperation = "source-over";
    ctx.drawImage(scr, ox, oy);
  };
  tl.fx(dur, draw, { gap: 140 });
  const fx = tl.items[tl.items.length - 1];
  fx.penFn = (p) => ({ x: left + w * p, y: bandMid + thick * 2 });
  fx.fresh = (ctx, p0, p1, pal) => { ctx.save(); ctx.beginPath(); ctx.rect(left + w * p0, top, Math.max(0, w * (p1 - p0)), bottom - top); ctx.clip(); ctx.font = font; ctx.fillStyle = pal[c] ?? c; ctx.fillText(text, left, base); ctx.restore(); };
  for (const [s, e] of segs) tl.stroke(seg(left + s - pad - 1, bandMid, left + e - pad + 1, bandMid, 12), { w: thick, c, speed: 1.4, gap: 50 });
  matraEnd = tl.t;
  return { left, w, base };
}

/** Where the magic pen is: strokes and text (ink.tip) or a revealing fx. */
function penAt(tl, t) {
  const a = tip(tl, t);
  let b = null;
  for (const it of tl.items) {
    if (!it.penFn || t < it.t0) continue;
    b = t <= it.t1 ? { ...it.penFn((t - it.t0) / (it.t1 - it.t0)), active: true } : { ...it.penFn(1), active: false, end: it.t1 };
  }
  if (b?.active) return b;
  if (a?.active || !b) return a;
  return (a?.end ?? -1) >= b.end ? a : b;
}

/** Ink younger than `win` ms, for the additive glow layer. */
function renderFresh(ctx, tl, t, pal, win = 400) {
  ctx.lineCap = ctx.lineJoin = "round";
  for (const it of tl.items) {
    if (it.t0 > t || it.t1 < t - win) continue;
    const span = it.t1 - it.t0 || 1, p0 = clamp((t - win - it.t0) / span), p1 = clamp((t - it.t0) / span);
    if (p1 <= p0) continue;
    if (it.kind === "stroke") {
      const L = it.cum[it.cum.length - 1], a = L * p0, b = L * p1;
      ctx.strokeStyle = pal[it.c] ?? it.c; ctx.lineWidth = it.w * 1.25; ctx.beginPath();
      let started = false;
      for (let i = 0; i < it.pts.length; i++) {
        if (it.cum[i] < a) continue;
        if (it.cum[i] > b) break;
        started ? ctx.lineTo(it.pts[i][0], it.pts[i][1]) : (ctx.moveTo(it.pts[i][0], it.pts[i][1]), (started = true));
      }
      if (started) ctx.stroke();
    } else if (it.fresh) it.fresh(ctx, p0, p1, pal);
  }
}

// Builds every timeline the module draws (deterministic; once per mount).
function buildTimelines(lang = "en") {
  // The hero: the board writes the line in Rupok's cursive hand, big enough
  // for the back row, then the magic pen underlines it in one mint stroke.
  // English on both pages: the board's writing is never Bangla on rupok.app/.
  const hero = new Timeline();
  hero.wait(80);
  {
    // The Cursive hand (Hershey Script), joined, as Rupok's AI writes it.
    writeHershey(hero, "The board that", { x: 800, y: 390, size: 104, joined: true, align: "center", dur: 1700, w: 8.5, gap: 24, seed: 21, slant: 0.08, font: "script" });
    const uw = writeHershey(hero, "understands.", { x: 800, y: 590, size: 104, joined: true, align: "center", dur: 1500, w: 8.5, gap: 24, seed: 23, slant: 0.08, font: "script" });
    hero.wait(160);
    hero.stroke(wobble(smooth([[800 - uw / 2 - 10, 640], [800, 652], [800 + uw / 2 + 20, 634]].flatMap((q, i, a) => (i ? seg(a[i - 1][0], a[i - 1][1], q[0], q[1], 14).slice(1) : [q])), 6), 1.2, 4), { w: 8, c: "mint", speed: 1.5, gap: 60 });
  }

  // The lesson, every character a chalk stroke: a free-body diagram of a 2 kg
  // box (applied force, friction, weight, normal, the acceleration), then the
  // worked solution F_net = 10 − 4 = 6 N, a = 6 / 2 = 3 m/s², boxed. Class 9.
  const lesson = new Timeline();
  const C = (text, x, y, size, o = {}) => writeHershey(lesson, text, { x, y, size, chalk: true, w: Math.max(3.4, size * 0.125), dur: 120 + text.length * 70, gap: 30, seed: Math.round(x + y), ...o });
  // Bangla on the chalkboard is typeset in "Hind Siliguri" 700 and written left to right.
  const B = (text, x, y, size, c = "ink") => { const f = BNF(700, size, false); lesson.text(text, x, y, { font: f, c, dur: 160 + text.length * 55, gap: 40 }); return measure(text, f); };
  const run = (parts, x, y, o = {}) => { // [text, size, dy] runs on one baseline
    let cx = x;
    for (const [t, sz, dy = 0] of parts) cx += C(t, cx, y + dy, sz, o) + sz * 0.12;
    return cx;
  };
  const arrow = (x0, y0, x1, y1, c, w = 6) => {
    lesson.stroke(wobble(seg(x0, y0, x1, y1, 24), 1.2, Math.round(x0 + y1)), { chalk: true, w, c, speed: 1.1, gap: 40 });
    const a = Math.atan2(y1 - y0, x1 - x0), L = 26, s1 = 0.45;
    lesson.stroke([[x1 - L * Math.cos(a - s1), y1 - L * Math.sin(a - s1)], [x1, y1], [x1 - L * Math.cos(a + s1), y1 - L * Math.sin(a + s1)]], { chalk: true, w, c, speed: 0.7, gap: 60 });
  };
  // The title as a Bangla-medium Class 9 board has it, the English under it,
  // chalk double-struck (a faint second pass just off the first).
  const bw = B("নিউটনের গতির দ্বিতীয় সূত্র", 92, 96, 54);
  const tw = C("Newton's second law", 94, 156, 32, { w: 4 });
  writeHershey(lesson, "Newton's second law", { x: 96, y: 157.6, size: 32, chalk: true, w: 2.4, c: "ghost", dur: 400, gap: 20, seed: 250 });
  lesson.stroke(wobble(seg(86, 178, 92 + Math.max(bw, tw) + 6, 176, 40), 1.4, 2), { chalk: true, w: 5, c: "sun", speed: 1.4, gap: 120 });
  // Axes (dashed), the floor with hatching, the box.
  for (let i = 0; i < 5; i++) lesson.stroke(seg(130 + i * 22, 330, 142 + i * 22, 330, 3), { chalk: true, w: 2.6, c: "muted", speed: 1.2, gap: 12 });
  for (let i = 0; i < 4; i++) lesson.stroke(seg(130, 330 - i * 22, 130, 318 - i * 22, 3), { chalk: true, w: 2.6, c: "muted", speed: 1.2, gap: 12 });
  C("x", 246, 338, 22, { c: "muted", w: 2.6 }); C("y", 120, 232, 22, { c: "muted", w: 2.6 });
  lesson.stroke(wobble(seg(116, 640, 850, 642, 60), 1.2, 5), { chalk: true, w: 4.5, speed: 1.6, gap: 40 });
  for (let x = 140; x <= 830; x += 46) if (x < 420 || x > 500) lesson.stroke(seg(x, 646, x - 20, 670, 3), { chalk: true, w: 2.4, c: "muted", speed: 1.2, gap: 8 });
  lesson.stroke(wobble(rrect(360, 480, 200, 160, 8, 6), 1.6, 8), { chalk: true, w: 5, speed: 1.0, gap: 60 });
  C("m", 500, 536, 30, { align: "center" });
  // The forces from the centre of mass (a dot), each in its colour, labelled in
  // Bangla with the symbols in Latin as the textbook does; then a in mint.
  lesson.stroke(ellipse(460, 560, 5, 5, { n: 16, turn: 1 }), { chalk: true, w: 4, fill: "ink", speed: 0.5, gap: 40 });
  arrow(460, 560, 792, 560, "coral");
  { const bx = B("প্রযুক্ত বল", 584, 528, 26, "coral"); C("F = 10 N", 584 + bx + 10, 530, 26, { c: "coral" }); }
  arrow(360, 624, 196, 624, "sky");
  { const bx = B("ঘর্ষণ", 150, 598, 26, "sky"); C("f = 4 N", 150 + bx + 10, 600, 26, { c: "sky" }); }
  arrow(460, 560, 460, 330, "muted", 5); C("N", 480, 344, 30, { c: "muted" });
  arrow(460, 560, 460, 800, "muted", 5); C("mg", 478, 792, 30, { c: "muted" });
  { const bx = B("ভর", 560, 742, 30); C("m = 2 kg", 560 + bx + 12, 744, 30); }
  lesson.stroke(wobble(seg(606, 432, 760, 432, 20), 1, 3), { chalk: true, w: 5, c: "mint", speed: 1.0, gap: 30 });
  lesson.stroke(wobble(seg(606, 444, 760, 444, 20), 1, 4), { chalk: true, w: 5, c: "mint", speed: 1.4, gap: 30 });
  lesson.stroke([[738, 418], [766, 438], [738, 458]], { chalk: true, w: 5, c: "mint", speed: 0.7, gap: 30 });
  C("a", 674, 410, 30, { c: "mint" });
  lesson.wait(300);
  // The working, on the right.
  const X = 940, eqX = run([["F", 44], ["net", 26, 10]], X, 250) + 10;
  C("= F - f", eqX, 250, 44);
  C("= 10 - 4 = 6 N", eqX, 334, 44);
  const eqX2 = run([["a", 44], [" ", 20]], X, 446) + 4;
  run([["= F", 44], ["net", 26, 10], [" / m", 44]], eqX2, 446);
  C("= 6 / 2", eqX2, 530, 44);
  lesson.wait(200);
  const aw = run([["a = 3 m/s", 52], ["2", 28, -26]], X + 30, 668);
  lesson.stroke(wobble(rrect(X + 6, 606, aw - X + 2, 92, 14, 6), 1.6, 12), { chalk: true, w: 5, c: "sun", speed: 1.2, gap: 80 });
  // Tomorrow: the roadmap in pencil on a 3 + 2 grid (rows at y 170–440 and
  // 500–840), one tag per item, construction lines first, one title per item
  // (the handwritten label; the DOM only says "Coming").
  const pencil = new Timeline(), ranges = [];
  const P = { c: "pencil", speed: 1.3, gap: 40 };
  const guide = (pts, tag) => pencil.stroke(pts, { c: "guide", w: 1.6, speed: 3.2, gap: 20, tag });
  const label = (s, x, y, tag, size = 19) => writeHershey(pencil, s, { x, y, size, dur: 140 + s.length * 26, w: 3, c: "pencil", tag, seed: s.length });
  writeHershey(pencil, "Next", { x: 92, y: 112, size: 52, dur: 900, w: 4.6, c: "pencil", tag: "title", joined: true });
  guide(seg(86, 130, 1514, 130, 40), "title");
  const item = (tag, body) => { const a = pencil.t; body(tag); ranges.push([a, pencil.t]); };
  item("r0", (tag) => { // handwritten বিজ্ঞান → the typed word (dashed: coming)
    guide(seg(88, 322, 520, 322, 30), tag);
    const hf = BNF(700, 74, false), x0 = 92, base = 314;
    pencil.fx(900, (ctx, p, el, pal) => {
      ctx.save(); ctx.beginPath(); ctx.rect(x0 - 8, 190, 196 * p + 12, 160); ctx.clip();
      // written in pencil: the strokes filled with graphite, two passes slightly
      // apart and skewed like a hand, the paper grain biting out of them later
      ctx.font = hf; ctx.fillStyle = pal.pencil;
      for (const [dx, dy, r, sk, a] of [[0, 0, -0.04, -0.12, 0.78], [1.4, -0.9, -0.032, -0.1, 0.4]]) {
        ctx.save(); ctx.globalAlpha = a; ctx.translate(x0 + dx, base + dy); ctx.rotate(r); ctx.transform(1, 0, sk, 1, 0, 0); ctx.fillText("বিজ্ঞান", 0, 0); ctx.restore();
      }
      ctx.restore();
    }, { tag });
    pencil.stroke(wobble(seg(x0 - 6, 266, x0 + 214, 259, 20), 1.6, 7), { ...P, w: 3.8, speed: 1.6, tag }); // an over-long মাত্রা
    pencil.stroke(wobble(seg(306, 290, 350, 290, 10), 0.8, 3), { ...P, w: 3.6, tag });
    pencil.stroke(smooth([[336, 276], [352, 290], [336, 304]], 3), { ...P, w: 3.6, tag });
    const tf = BNF(700, 58);
    pencil.fx(520, (ctx, p, el, pal) => {
      ctx.save(); ctx.beginPath(); ctx.rect(362, 200, 170 * p + 6, 150); ctx.clip();
      ctx.font = tf; ctx.fillStyle = pal.pencil; ctx.fillText("বিজ্ঞান", 368, 312);
      ctx.setLineDash([7, 6]); ctx.strokeStyle = pal.pencil; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.8; ctx.strokeRect(358, 238, 168, 96); ctx.setLineDash([]);
      ctx.globalAlpha = 1; ctx.fillStyle = pal.mint; ctx.fillRect(368 + 150 * Math.min(1, p * 1.05), 250, 2.5, 70);
      ctx.restore();
    }, { tag });
    label("Bangla handwriting recognition", 90, 404, tag, 17);
  });
  item("r1", (tag) => { // the toolbar, its labels in Bangla
    pencil.stroke(wobble(rrect(596, 214, 412, 104, 30, 6), 1.2, 4), { ...P, w: 3.8, tag });
    ["কলম", "মুছুন", "আকার", "লেখা"].forEach((wd, i) => {
      const cx = 650 + i * 101;
      pencil.stroke(wobble(ellipse(cx, 248, 15, 15, { n: 28 }), 0.6, 9 + i), { ...P, w: 3, gap: 10, tag });
      pencil.text(wd, cx, 298, { font: BNF(700, 24, false), c: "pencil", align: "center", dur: 160, gap: 30, tag });
    });
    label("Bangla interface", 598, 404, tag);
  });
  item("r2", (tag) => { // a replay bar (ink: ships) with the teacher's voice under it (pencil)
    pencil.stroke([[1096, 230], [1096, 262], [1124, 246], [1096, 230]], { c: "ink", w: 3, speed: 0.8, gap: 30, fill: "ink", tag });
    pencil.stroke(seg(1146, 246, 1512, 246, 24), { c: "ink", w: 4, speed: 1.4, gap: 20, tag });
    pencil.stroke(ellipse(1300, 246, 9, 9, { n: 20, turn: 1 }), { c: "ink", w: 3, speed: 0.6, fill: "ink", gap: 60, tag });
    const wave = [];
    for (let i = 0; i <= 150; i++) { const x = 1146 + i * 2.44, env = 0.55 + 0.45 * Math.abs(Math.sin(i * 0.045 + 0.4)) * (0.6 + 0.4 * Math.sin(i * 0.17)); wave.push([x, 322 + Math.sin(i * 0.95) * 30 * env * Math.sin(i * 0.21 + 1)]); }
    pencil.stroke(wave, { ...P, w: 2.6, speed: 1.8, tag });
    label("Replay with the teacher's voice", 1092, 404, tag, 17);
  });
  item("r3", (tag) => { // a plain link reaching three phones
    pencil.stroke(wobble(rrect(256, 520, 400, 84, 20, 6), 1, 6), { ...P, w: 3.8, tag });
    pencil.stroke(wobble(ellipse(298, 562, 17, 10, { rot: -0.6 }), 0.4, 2), { ...P, w: 3.2, gap: 10, tag });
    pencil.stroke(wobble(ellipse(318, 562, 17, 10, { rot: -0.6 }), 0.4, 3), { ...P, w: 3.2, tag });
    writeHershey(pencil, "rupok.app/live", { x: 352, y: 574, size: 26, dur: 620, w: 3, c: "pencil", tag });
    for (const [px, py] of [[236, 670], [426, 690], [616, 670]]) {
      pencil.stroke(wobble(seg(456, 606, px + 27, py, 12), 0.8, px), { ...P, w: 2.2, gap: 10, tag });
      pencil.stroke(wobble(rrect(px, py, 54, 100, 10, 3), 0.7, py), { ...P, w: 3.4, gap: 10, tag });
    }
    label("Live classes from a plain Rupok link", 236, 830, tag, 17);
  });
  item("r4", (tag) => { // a plug labelled Claude, its cable into the board
    pencil.stroke(wobble(rrect(900, 598, 124, 84, 16, 4), 1, 8), { ...P, w: 3.8, tag });
    pencil.stroke(seg(1024, 620, 1062, 620, 6), { ...P, w: 4.4, gap: 10, tag });
    pencil.stroke(seg(1024, 660, 1062, 660, 6), { ...P, w: 4.4, tag });
    writeHershey(pencil, "Claude", { x: 962, y: 650, size: 26, dur: 500, w: 3, c: "pencil", tag, align: "center" });
    pencil.stroke(wobble(smooth([[900, 640], [858, 660], [870, 740], [1000, 760], [1150, 720], [1200, 650]], 6), 0.8, 5), { ...P, w: 3, tag });
    pencil.stroke(wobble(rrect(1200, 560, 210, 128, 10, 5), 1, 9), { ...P, w: 3.8, tag });
    pencil.stroke(wobble(seg(1290, 688, 1290, 716, 4), 0.5, 2), { ...P, w: 3.4, gap: 10, tag });
    pencil.stroke(wobble(seg(1250, 718, 1330, 718, 6), 0.5, 3), { ...P, w: 3.4, tag });
    label("A Claude connector", 900, 830, tag, 17);
  });
  const tags = ["title", "r0", "r1", "r2", "r3", "r4"];
  const onlyTag = Object.fromEntries(tags.map((t) => [t, new Set(tags.filter((x) => x !== t))]));
  const logo = new Timeline();
  logo.wait(100);
  logoForm(logo, { cx: 1404, cy: 690, s: 3.0, word: true });
  return { hero, lesson, pencil, pencilRanges: ranges, onlyTag, logo };
}

// ------------------------------------------------------------ chalk samples ---
const COL_INDEX = { ink: 0, sun: 1, coral: 2, muted: 3, mint: 4, sky: 5 };
// The palm wipes in five overlapping passes, each a little lower and tilted: a
// 170 px band (the hand's length, fingers up) every 165 px covers y 55–885.
const WIPE = { ys: [140, 305, 470, 635, 800], tilt: [-12, 8, 14, -6, 9], run: 0.81, n: 5, w: 176 };
const passY = (k, x) => WIPE.ys[k] + (WIPE.tilt[k] * (x - 800)) / 800 - Math.sin(clamp((x + 150) / 1900) * Math.PI) * 26;
/** Wipe progress w ∈ [0,1] → which pass, where the duster is, whether it is lifted. */
function wipeAt(w) {
  const N = WIPE.n, k = Math.min(N - 1, Math.floor(w * N)), local = w * N - k;
  if (local <= WIPE.run) { const f = local / WIPE.run, x = -150 + 1900 * f; return { k, f, x, y: passY(k, x), lifted: false }; }
  const f = (local - WIPE.run) / (1 - WIPE.run), x = 1750 - 1900 * easeIO(f);
  return { k, f: 1, x, y: lerp(passY(k, 1750), passY(Math.min(N - 1, k + 1), -150), easeIO(f)), lifted: true };
}
const releaseOf = (x, y) => {
  let k = 0, best = 1e9;
  for (let j = 0; j < WIPE.n; j++) { const d = Math.abs(passY(j, x) - y); if (d < best) { best = d; k = j; } }
  return (k + WIPE.run * clamp((x + 150) / 1900)) / WIPE.n;
};

/** Samples the lesson into chalk points: ink xy, birth time, release, seed, colour. */
function sampleChalk(tl, count, step = 2.5) {
  const pts = [], r = rng(99);
  for (const it of tl.items) {
    const ci = COL_INDEX[it.c] ?? 0;
    if (it.kind === "stroke") {
      const L = it.cum[it.cum.length - 1], n = Math.max(2, Math.floor(L / step));
      let i = 1;
      for (let k = 0; k <= n; k++) {
        const dd = (L * k) / n;
        while (i < it.cum.length - 1 && it.cum[i] < dd) i++;
        const a = it.pts[i - 1], b = it.pts[i], f = (dd - it.cum[i - 1]) / (it.cum[i] - it.cum[i - 1] || 1);
        const tx = b[0] - a[0], ty = b[1] - a[1], tl2 = Math.hypot(tx, ty) || 1, j = (r() - 0.5) * it.w * 1.4;
        const x = a[0] + tx * f - (ty / tl2) * j, y = a[1] + ty * f + (tx / tl2) * j;
        pts.push(x, y, it.t0 + (it.t1 - it.t0) * (dd / L), ci);
      }
    } else if (it.kind === "text") {
      const px = +(/(\d+(?:\.\d+)?)px/.exec(it.font)?.[1] ?? 30);
      _mctx ??= document.createElement("canvas").getContext("2d");
      _mctx.font = it.font;
      const w = Math.ceil(_mctx.measureText(it.str).width), hh = Math.ceil(px * 1.4), asc = Math.ceil(px * 1.05);
      const c = mkCanvas(w + 8, hh + 8), g = c.getContext("2d", { willReadFrequently: true });
      g.font = it.font; g.fillText(it.str, 4, 4 + asc);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const left = it.align === "center" ? it.x - w / 2 : it.align === "right" ? it.x - w : it.x;
      for (let yy = 0; yy < c.height; yy += step) for (let xx = 0; xx < c.width; xx += step) {
        const q = (Math.floor(yy) * c.width + Math.floor(xx)) * 4 + 3;
        if (d[q] < 110) continue;
        const x = left + xx - 4 + (r() - 0.5) * step, y = it.y - asc + yy - 4 + (r() - 0.5) * step;
        pts.push(x, y, it.t0 + (it.t1 - it.t0) * clamp((xx - 4) / w), ci);
      }
    }
  }
  const n = pts.length / 4;
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const N = count, ink = new Float32Array(N * 2), data = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const s = order[i % n] * 4, jx = i >= n ? (r() - 0.5) * 3 : 0, jy = i >= n ? (r() - 0.5) * 3 : 0;
    const x = pts[s] + jx, y = pts[s + 1] + jy;
    ink[i * 2] = x; ink[i * 2 + 1] = y;
    data[i * 4] = pts[s + 2]; data[i * 4 + 1] = releaseOf(x, y); data[i * 4 + 2] = r(); data[i * 4 + 3] = pts[s + 3];
  }
  return { ink, data, n: N };
}

// ------------------------------------------------------------ the painter ---
const PAPER_GRAIN = {};
function pencilGrain() {
  if (PAPER_GRAIN.c) return PAPER_GRAIN.c;
  const c = mkCanvas(128, 128), g = c.getContext("2d"), r = rng(61);
  for (let i = 0; i < 4200; i++) { g.fillStyle = `rgba(0,0,0,${0.25 + r() * 0.6})`; g.fillRect(r() * 128, r() * 128, 1 + r(), 1); }
  return (PAPER_GRAIN.c = c);
}

/** One timeline item drawn on its own (at time t; finished by default). */
const ONE = { items: [null] };
function renderItem(g, it, pal, t = it.t1) { ONE.items[0] = it; render(g, ONE, t, pal); ONE.items[0] = null; }

/** Incremental ink: what is finished stays drawn in the layer's own canvas, so a
 * frame only draws the strokes still being written. Going back in time (or a
 * theme change) clears and redraws once. */
class InkLayer {
  constructor(w, h, s, tl) { this.c = mkCanvas(w, h); this.g = this.c.getContext("2d"); this.s = s; this.tl = tl; this.t = -1; this.theme = ""; }
  update(t, pal, theme) {
    const g = this.g;
    if (t < this.t || theme !== this.theme) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height); this.t = -1; this.theme = theme; }
    g.setTransform(this.s, 0, 0, this.s, 0, 0);
    const live = [];
    for (const it of this.tl.items) {
      if (it.t0 > t) continue;
      if (it.t1 <= t) { if (it.t1 > this.t) renderItem(g, it, pal); } else live.push(it);
    }
    this.t = t;
    return live;
  }
}

/** The finished lesson, erased along the palm's path. Only the new stretch of the
 * path since the last frame is erased (destination-out); scrolling back restores
 * the lesson from its cached copy and erases up to the new point once. */
class WipeLayer {
  constructor(w, h, s) { this.c = mkCanvas(w, h); this.g = this.c.getContext("2d"); this.s = s; this.w = -1; this.src = null; }
  update(src, w) {
    const g = this.g;
    if (w < this.w || src !== this.src || this.w < 0) { g.globalCompositeOperation = "source-over"; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height); g.drawImage(src, 0, 0); this.w = 0; this.src = src; }
    if (w <= this.w) return;
    g.setTransform(this.s, 0, 0, this.s, 0, 0);
    g.globalCompositeOperation = "destination-out";
    g.lineCap = g.lineJoin = "round"; g.lineWidth = WIPE.w; g.strokeStyle = "#000";
    const step = 0.0015;
    let a = wipeAt(this.w);
    for (let x = this.w + step; ; x += step) {
      const q = Math.min(w, x), b = wipeAt(q);
      if (!a.lifted && !b.lifted && a.k === b.k) { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x + 0.01, b.y); g.stroke(); }
      a = b;
      if (q >= w) break;
    }
    // A feathered rim: the felt of the palm leaves a faint smear at the band's edges.
    g.globalCompositeOperation = "source-over";
    this.w = w;
  }
}

const GLOSS_PAL = new Proxy({}, { get: () => "rgba(255,255,255,0.32)" }); // every ink colour → the whiteboard's wet gloss
/** Draws the panel's page into a canvas (and the fresh-ink glow layer) from a
 * plain state object; the same painter serves the 3D screen and the 2D panel. */
class Painter {
  constructor(w, h, TL) {
    this.c = mkCanvas(w, h); this.g = this.c.getContext("2d");
    this.lessonL = new InkLayer(w, h, w / IW, TL.lesson); this.wipeL = new WipeLayer(w, h, w / IW); this.fullC = {}; this.hazeC = {};
    this.glow = mkCanvas(Math.round(w / 4), Math.round(h / 4)); this.gg = this.glow.getContext("2d");
    this.pc = mkCanvas(w, h); this.pg = this.pc.getContext("2d");
    this.s = w / IW; this.TL = TL; this.bg = {}; this.key = ""; this.pkey = "";
  }
  board(theme) {
    if (!this.bg[theme]) { const c = mkCanvas(this.c.width, this.c.height); paintBoard(c.getContext("2d"), c.width, c.height, theme); this.bg[theme] = c; }
    return this.bg[theme];
  }
  ink() { this.g.setTransform(this.s, 0, 0, this.s, 0, 0); }
  pal(theme) {
    return (this._pal ??= {})[theme] ??= { ...palOf(theme), pencil: PENCIL[theme], guide: theme === "dark" ? "rgba(195,202,210,.32)" : "rgba(107,116,128,.35)", ghost: theme === "dark" ? "rgba(238,240,242,.26)" : "rgba(29,33,37,.2)" };
  }
  /** The complete lesson for a theme, drawn once. */
  full(theme, pal) {
    if (!this.fullC[theme]) { const c = mkCanvas(this.c.width, this.c.height), g = c.getContext("2d"); g.setTransform(this.s, 0, 0, this.s, 0, 0); render(g, this.TL.lesson, this.TL.lesson.t + 1, pal); this.fullC[theme] = c; }
    return this.fullC[theme];
  }
  /** The chalk ghost a wipe leaves: the lesson blurred at quarter size, drawn once. */
  haze(theme, pal) {
    if (!this.hazeC[theme]) {
      const c = mkCanvas(Math.round(this.c.width / 4), Math.round(this.c.height / 4)), g = c.getContext("2d");
      g.filter = "blur(2px)"; g.drawImage(this.full(theme, pal), 0, 0, c.width, c.height); this.hazeC[theme] = c;
    }
    return this.hazeC[theme];
  }
  /** The lesson's ink at time t: the cached finished strokes, then the live ones. */
  lessonAt(t, pal, theme) {
    const live = this.lessonL.update(t, pal, theme), g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(this.lessonL.c, 0, 0);
    this.ink(); for (const it of live) renderItem(g, it, pal, t);
  }
  /** Pencil layer: strokes, then paper grain bites out of them. */
  pencil(S, pal) {
    const k = `${S.theme}|${Math.round(S.pencilT)}|${S.hover}|${S.hoverLift.toFixed(2)}`;
    if (k === this.pkey) return;
    this.pkey = k;
    const g = this.pg, { pencil, onlyTag } = this.TL;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.pc.width, this.pc.height);
    g.setTransform(this.s, 0, 0, this.s, 0, 0);
    const hid = S.hover ? new Set([S.hover]) : new Set();
    render(g, pencil, S.pencilT, pal, hid);
    if (S.hover) {
      g.save(); g.translate(0, -38 * S.hoverLift);
      g.shadowColor = "rgba(0,0,0,0.25)"; g.shadowBlur = 18 * S.hoverLift; g.shadowOffsetY = 14 * S.hoverLift;
      render(g, pencil, S.pencilT, pal, onlyTag[S.hover]);
      g.restore();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "destination-out"; g.globalAlpha = 0.22;
    g.fillStyle = g.createPattern(pencilGrain(), "repeat"); g.fillRect(0, 0, this.pc.width, this.pc.height);
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  }
  paint(S) {
    const pal = this.pal(S.theme);
    const g = this.g, TL = this.TL, W = this.c.width, H = this.c.height;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.drawImage(this.board(S.theme), 0, 0);
    const gg = this.gg;
    // Fresh ink: its own colour ×3 on the blackboard; a white gloss on the whiteboard.
    const glowPal = S.theme === "dark" ? pal : GLOSS_PAL;
    gg.setTransform(1, 0, 0, 1, 0, 0); gg.clearRect(0, 0, this.glow.width, this.glow.height);
    gg.setTransform(this.s / 4, 0, 0, this.s / 4, 0, 0);
    let glowing = false;
    const penDot = (x, y, a) => { const r = gg.createRadialGradient(x, y, 0, x, y, 10); r.addColorStop(0, `rgba(62,230,176,${0.35 * a})`); r.addColorStop(1, "rgba(62,230,176,0)"); gg.fillStyle = r; gg.fillRect(x - 10, y - 10, 20, 20); glowing = true; };
    const magicPen = (tlx, t, alpha = 1) => {
      const tp = penAt(tlx, t);
      if (!tp) return null;
      const a = alpha * (tp.active ? 1 : clamp(1 - (t - tp.end) / 500));
      if (a <= 0) return null;
      this.ink(); g.globalAlpha = a; drawPen(g, tp.x, tp.y, pal, { magic: true, down: tp.active }); g.globalAlpha = 1;
      if (tp.active) penDot(tp.x, tp.y, a);
      return { x: tp.x, y: tp.y, a, active: tp.active };
    };
    let pen = null;

    if (S.cover) { // the door: BB, plus the magic pen at the centre (dawn only)
      if (S.coverPen > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.translate(W / 2, H / 2); g.scale(S.coverPen, S.coverPen); drawPen(g, 0, 0, pal, { magic: true, down: true }); }
      this.out = { pen: S.coverPen > 0 ? { x: IW / 2, y: IH / 2, a: 1, active: false } : null, glowing: false };
      return;
    }
    // Hero page (and its slide-off), the visitor's strokes on it.
    if (S.heroOn) {
      this.ink(); g.save(); g.translate(-S.slide * IW, 0);
      render(g, TL.hero, S.heroT, pal);
      drawVisitor(g, S.visitor, Infinity, pal, S.theme);
      if (S.slide <= 0.001) {
        pen = magicPen(TL.hero, S.heroT);
        gg.save(); renderFresh(gg, TL.hero, S.heroT, glowPal, 400); gg.restore(); glowing = true;
      }
      g.restore();
      if (S.slide > 0 && S.slide < 1) { // the page edge, its shadow, and the pages bar
        const ex = (1 - S.slide) * IW, gr = g.createLinearGradient(ex, 0, ex + 40, 0);
        gr.addColorStop(0, "rgba(0,0,0,0.3)"); gr.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = gr; g.fillRect(ex, 0, 40, IH);
        g.fillStyle = S.theme === "dark" ? "rgba(238,240,242,0.35)" : "rgba(29,33,37,0.25)"; g.fillRect(ex - 1.5, 0, 1.5, IH);
        const a = Math.sin(S.slide * Math.PI);
        g.save(); g.globalAlpha = a; g.fillStyle = pal.surface; g.strokeStyle = pal.line; g.lineWidth = 2;
        g.beginPath(); g.roundRect(IW / 2 - 190, IH - 112, 380, 84, 20); g.fill(); g.stroke();
        for (let i = 0; i < 3; i++) {
          const x = IW / 2 - 168 + i * 116;
          g.fillStyle = pal.board; g.beginPath(); g.roundRect(x, IH - 100, 104, 60, 8); g.fill();
          g.strokeStyle = i === 1 ? pal.mint : pal.line; g.lineWidth = i === 1 ? 4 : 2; g.stroke();
          if (i === 0) { g.fillStyle = pal.ink; g.globalAlpha = a * 0.7; g.fillRect(x + 22, IH - 76, 60, 6); g.globalAlpha = a; }
        }
        g.restore();
      }
    }
    if (S.bezelLine > 0 && S.bezelLine < 1.4) { // the wake-up line along the bottom edge
      const f = clamp(S.bezelLine), x1 = IW * easeOut(f), a = S.bezelLine > 1 ? 1 - (S.bezelLine - 1) / 0.4 : 1;
      gg.fillStyle = `rgba(62,230,176,${a})`; gg.fillRect(0, IH - 10, x1, 10); glowing = true;
    }
    // The chalk lesson, the wipe, the replay.
    if (S.lessonT >= 0 || S.replayT >= 0) {
      if (S.lessonT >= 0 && S.wipe <= 0) this.lessonAt(S.lessonT, pal, S.theme);
      else if (S.lessonT >= 0) { // the palm's path, back to bare board but for a faint ghost
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = 0.07 * clamp(S.wipe * 6); g.drawImage(this.haze(S.theme, pal), 0, 0, W, H); g.globalAlpha = 1;
        this.wipeL.update(this.full(S.theme, pal), S.wipe);
        g.drawImage(this.wipeL.c, 0, 0);
        if (S.flat2dDuster) { this.ink(); drawDuster2D(g, wipeAt(S.wipe)); }
      }
      if (S.replayT >= 0) {
        if (S.haze > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.07 * S.haze; g.drawImage(this.haze(S.theme, pal), 0, 0, W, H); g.globalAlpha = 1; }
        if (S.replayT > 0.5) this.lessonAt(S.replayT, pal, S.theme);
      }
      if (S.chalkTip && S.lessonT >= 0) { const tp = tip(TL.lesson, S.lessonT); if (tp?.active) { this.ink(); drawChalk(g, tp.x, tp.y, pal, S.theme); pen = { x: tp.x, y: tp.y, a: 0.4, active: true, chalk: true }; } }
    }
    // The prompt and the magic pen waiting at the centre.
    if (S.prompt > 0) { this.ink(); drawPromptChip(g, pal, S.prompt, S.promptType, S.promptTime); }
    if (S.centerPen > 0) { // waiting at the centre; during the dive it grows to the door's size
      g.globalAlpha = S.centerPen;
      if (S.coverPen > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.translate(W / 2, H / 2); g.scale(S.coverPen, S.coverPen); }
      else { this.ink(); g.translate(IW / 2, IH / 2); g.scale(1.6, 1.6); }
      drawPen(g, 0, 0, pal, { magic: true, down: true });
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
      if (S.penGlow > 0) penDot(IW / 2, IH / 2, S.centerPen * S.penGlow);
      pen = { x: IW / 2, y: IH / 2, a: S.centerPen * S.penGlow, active: false };
    }
    // Tomorrow: pencil, the visitor's replay, the tagline again, the mark.
    if (S.pencilT >= 0 && S.pencilAlpha > 0.002) {
      this.pencil(S, pal);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = (S.theme === "dark" ? 0.9 : 0.95) * S.pencilAlpha; g.drawImage(this.pc, 0, 0); g.globalAlpha = 1;
    }
    if (S.replayVisitor >= 0) { this.ink(); drawVisitor(g, S.visitor, S.replayVisitor, pal, S.theme); }
    if (S.closeT >= 0) {
      this.ink(); render(g, TL.hero, S.closeT, pal);
      pen = magicPen(TL.hero, S.closeT) ?? pen;
      gg.save(); renderFresh(gg, TL.hero, S.closeT, glowPal, 400); gg.restore(); glowing = true;
    }
    if (S.logoT >= 0) { this.ink(); render(g, TL.logo, S.logoT, pal); }
    // The board app's Classic toolbar along the bottom of the panel (toolbar.js).
    if (S.tbar > 0.004) { g.setTransform(1, 0, 0, 1, 0, 0); drawToolbar(g, 0, 0, W, H, S.theme === "dark", { alpha: S.tbar }); }
    this.out = { pen, glowing };
  }
}

function drawChalk(g, x, y, pal, theme) {
  g.save(); g.translate(x, y); g.rotate(-0.5);
  if (theme === "dark") { g.fillStyle = "#f3f1ea"; g.beginPath(); g.roundRect(-5, -44, 10, 46, 3); g.fill(); g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(2, -44, 3, 46); }
  else { drawPen(g, 0, 0, pal, { magic: false, down: true }); }
  g.restore();
}
function drawDuster2D(g, st) { // the palm, soft and out of focus, as in 3D
  g.save(); g.translate(st.x, st.y - 20); g.rotate(-0.12);
  g.globalAlpha = st.lifted ? 0.32 : 0.5; g.fillStyle = "#1a1410"; g.filter = "blur(10px)";
  g.beginPath(); g.ellipse(0, 40, 62, 74, 0, 0, 6.28); g.fill();
  for (const [x, y, l, a] of [[-42, -14, 92, -0.16], [-14, -26, 110, -0.05], [16, -26, 104, 0.05], [42, -12, 84, 0.16]]) { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.roundRect(-14, -l, 28, l + 10, 14); g.fill(); g.restore(); }
  g.restore();
}
/** The spoken prompt, as Rupok shows it: a mic pill with a live waveform, the
 * transcript typing itself (Bangla voice typing, word by word), sized so the
 * last bench can read it. `type` 0..1 over 900 ms; `time` in s for the bars. */
function drawPromptChip(g, pal, a, type = 1, time = 0) {
  const bnW = ["উদ্ভিদ", "কোষ", "আঁকো"], en = "· Draw a plant cell";
  const fb = BNF(700, 64, false), fe = LX(500, 46), sp = measure(" ", fb);
  const wb = measure(bnW.join(" "), fb), we = measure(en, fe);
  const mic = 96, bars = 12 * 11, w = 40 + mic + 26 + bars + 34 + wb + 26 + we + 52, h = 132, x = IW / 2 - w / 2, y = 228; // above the pen waiting at the centre
  g.save(); g.globalAlpha = a;
  g.shadowColor = "rgba(0,0,0,0.28)"; g.shadowBlur = 30; g.shadowOffsetY = 10;
  g.fillStyle = pal.surface; g.beginPath(); g.roundRect(x, y, w, h, h / 2); g.fill();
  g.shadowColor = "transparent"; g.strokeStyle = pal.line; g.lineWidth = 2; g.stroke();
  // mic: a mint disc with the microphone drawn in the board's ink-on-mint
  const mx = x + 40 + mic / 2, my = y + h / 2;
  g.fillStyle = pal.mint; g.beginPath(); g.arc(mx, my, mic / 2, 0, 6.28); g.fill();
  g.strokeStyle = pal.onMint ?? "#04241b"; g.fillStyle = pal.onMint ?? "#04241b"; g.lineWidth = 5; g.lineCap = "round";
  g.beginPath(); g.roundRect(mx - 10, my - 26, 20, 34, 10); g.fill();
  g.beginPath(); g.arc(mx, my - 4, 18, 0.15, Math.PI - 0.15); g.stroke();
  g.beginPath(); g.moveTo(mx, my + 14); g.lineTo(mx, my + 24); g.moveTo(mx - 10, my + 24); g.lineTo(mx + 10, my + 24); g.stroke();
  // the waveform: lively while the words come, then it settles
  const live = 1 - sstep(0.85, 1, type) * 0.75, bx0 = mx + mic / 2 + 26;
  g.fillStyle = pal.mint;
  for (let i = 0; i < 12; i++) {
    const v = 0.5 + 0.5 * Math.sin(time * (7 + (i % 5)) + i * 1.7) * Math.sin(time * 3.1 + i * 0.6);
    const bh = 10 + (18 + 46 * v * Math.sin(((i + 0.5) / 12) * Math.PI)) * live;
    g.beginPath(); g.roundRect(bx0 + i * 11, my - bh / 2, 6, bh, 3); g.fill();
  }
  // the transcript: Bangla word by word, then the English gloss in the muted ink
  let tx = bx0 + bars + 34;
  g.textAlign = "left"; g.textBaseline = "alphabetic";
  bnW.forEach((wd, i) => {
    const f = clamp((type * 1.35 - i * 0.22) / 0.2);
    if (f > 0) { g.globalAlpha = a * f; g.fillStyle = pal.ink; g.font = fb; g.fillText(wd, tx, my + 22); }
    tx += measure(wd, fb) + sp;
  });
  const fe2 = clamp((type - 0.7) / 0.3);
  if (fe2 > 0) { g.globalAlpha = a * fe2; g.fillStyle = pal.muted; g.font = fe; g.fillText(en, tx + 12, my + 18); }
  g.restore();
}
/** The visitor's strokes ({pts:[[x,y,t]], w, c}), up to time `upto`. */
function drawVisitor(g, strokes, upto, pal, theme) {
  if (!strokes?.length) return;
  g.lineCap = g.lineJoin = "round";
  for (const s of strokes) {
    const pts = s.pts;
    if (!pts?.length || pts[0][2] > upto) continue;
    let n = pts.length;
    if (upto !== Infinity) { n = 0; while (n < pts.length && pts[n][2] <= upto) n++; }
    const path = () => {
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      if (n === 1) g.lineTo(pts[0][0] + 0.5, pts[0][1] + 0.5);
      for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      if (n > 1) g.lineTo(pts[n - 1][0], pts[n - 1][1]);
    };
    g.strokeStyle = pal[s.c] ?? pal.ink;
    if (theme === "dark") {
      g.globalAlpha = 0.35; g.lineWidth = s.w * 1.6; path(); g.stroke();
      g.globalAlpha = 0.92; g.lineWidth = s.w * 0.85; g.setLineDash([s.w * 2.2, s.w * 0.5]); path(); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    } else { g.lineWidth = s.w; path(); g.stroke(); }
  }
}

// ----------------------------------------------------------------- shaders ---
const WIN_GLSL = `uniform vec4 uWin[3]; uniform vec3 uSunDir;
vec2 winUv(vec3 p, vec4 W, out float along) {
  along = (p.x + 3.5) / max(uSunDir.x, 1e-3);
  vec3 w = p - uSunDir * along;
  return vec2((w.z - W.x) / W.z + 0.5, (w.y - W.y) / W.w);
}
vec4 winOf(float i) { return i < 0.5 ? uWin[0] : (i < 1.5 ? uWin[1] : uWin[2]); }`;

/** The screen: glass (clearcoat) over an emissive ink layer. Chalk grain on the
 * blackboard, a ×3 fresh-ink layer, a wake fade, and for the door the exact
 * inverse of the Neutral tone curve so the cover pose equals the BB frame. */
function screenMaterial(boardTex, glowTex, grainTex, lowTier) {
  const U = {
    uGlow: { value: glowTex }, uGrain: { value: grainTex }, uGlowAmt: { value: 1.4 }, uChalk: { value: 1 },
    uWake: { value: 0 }, uReflect: { value: 1 }, uInvTone: { value: lowTier ? 0 : 1 }, uExposure: { value: 0.85 },
  };
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x000000, roughness: 0.5, metalness: 0, clearcoat: lowTier ? 0.3 : 0.6, clearcoatRoughness: 0.22, envMapIntensity: 0.18,
    emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: 1, fog: false, toneMapped: false,
  });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uGlow, uGrain; uniform float uGlowAmt, uChalk, uWake, uReflect, uInvTone, uExposure;")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
      // The glass reflects the room (its own env), never the lights in it.
      reflectedLight.directSpecular = vec3(0.0); reflectedLight.directDiffuse = vec3(0.0);
      #ifdef USE_CLEARCOAT
        clearcoatSpecularDirect = vec3(0.0);
      #endif`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      {
        vec2 bUv = vEmissiveMapUv;
        float lum = dot(totalEmissiveRadiance, vec3(0.299, 0.587, 0.114));
        float gr = texture2D(uGrain, bUv * vec2(9.0, 5.0)).r;
        totalEmissiveRadiance *= mix(1.0, 0.7 + 0.55 * gr, uChalk * smoothstep(0.05, 0.35, lum) * 0.85);
        totalEmissiveRadiance *= uWake;
        totalEmissiveRadiance += texture2D(uGlow, bUv).rgb * uGlowAmt;
      }`)
      .replace("#include <opaque_fragment>", `
      outgoingLight = mix(totalEmissiveRadiance, outgoingLight, uReflect);
      {
        vec3 y = outgoingLight;
        float pk = max(y.r, max(y.g, y.b));
        if (pk > 0.76) { float pin = 0.0576 / max(1.0 - min(pk, 0.995), 1e-3) - 0.24 + 0.76; y *= pin / pk; }
        float mn = min(y.r, min(y.g, y.b));
        float off = mn < 0.04 ? sqrt(max(mn, 0.0) / 6.25) - mn : 0.04;
        outgoingLight = mix(outgoingLight, (y + off) / uExposure, uInvTone * (1.0 - uReflect));
      }
      #include <opaque_fragment>`);
  };
  m.userData.U = U;
  return m;
}

function shaftMaterial(cookieTex, steps = 10) {
  // Drawn on the prisms' far faces only. Each fragment marches the exact chord
  // of its view ray through the beam (slab intersection in window space, the
  // same whether the eye is inside the beam or not), clamped to 4 m.
  return new THREE.ShaderMaterial({
    uniforms: { uCookie: { value: cookieTex }, uWin: { value: WIN.zs.map((z) => new THREE.Vector4(z, WIN.sill, WIN.w, WIN.h)) }, uSunDir: { value: new THREE.Vector3(1, 0, 0) }, uCam: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color() }, uI: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `attribute float aWin; varying vec3 vW; varying float vWin;
      void main(){ vWin = aWin; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${WIN_GLSL}
      uniform sampler2D uCookie; uniform vec3 uCam, uColor; uniform float uI, uTime;
      varying vec3 vW; varying float vWin;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void slab(float q0, float q1, float lo, float hi, inout float tn, inout float tx) {
        if (abs(q1) < 1e-6) { if (q0 < lo || q0 > hi) tx = -1.0; return; }
        float a = (lo - q0) / q1, b = (hi - q0) / q1;
        tn = max(tn, min(a, b)); tx = min(tx, max(a, b));
      }
      float dens(vec3 p, vec4 W) {
        float along; vec2 uv = winUv(p, W, along);
        vec2 e = smoothstep(vec2(0.0), vec2(0.04), uv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - uv);
        float hz = 0.62 + 0.38 * (0.5 + 0.5 * sin(p.x * 2.1 + uTime * 0.11) * sin(p.y * 3.3 - uTime * 0.07) * sin(p.z * 2.7 + uTime * 0.05));
        return texture2D(uCookie, clamp(uv, 0.0, 1.0)).r * e.x * e.y * hz * exp(-along * 0.09);
      }
      void main() {
        vec4 W = winOf(vWin);
        vec3 d = uSunDir, rd = normalize(vW - uCam);
        float tn = 0.0, tx = distance(uCam, vW);
        float a0 = (uCam.x + 3.5) / d.x, a1 = rd.x / d.x;
        slab(a0, a1, 0.0, 1e3, tn, tx);
        slab((uCam.z - d.z * a0 - W.x) / W.z + 0.5, (rd.z - d.z * a1) / W.z, 0.0, 1.0, tn, tx);
        slab((uCam.y - d.y * a0 - W.y) / W.w, (rd.y - d.y * a1) / W.w, 0.0, 1.0, tn, tx);
        slab(uCam.y, rd.y, 0.0, 3.4, tn, tx);
        if (tx <= tn) discard;
        float L = min(tx - tn, 4.0);
        const int N = ${steps};
        float st = L / float(N), j = hash(gl_FragCoord.xy + fract(uTime) * 17.0), acc = 0.0;
        for (int i = 0; i < N; i++) acc += dens(uCam + rd * (tn + (float(i) + j) * st), W) * st;
        float near = smoothstep(0.1, 0.8, tn + L * 0.5);
        gl_FragColor = vec4(uColor * (1.0 - exp(-acc * 1.6)) * uI * near, 1.0);
      }`,
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
}

/** Three prisms (one per window) extruded along the sun direction. */
function shaftGeometry() {
  const g = new THREE.BufferGeometry();
  const idx = [], aw = [];
  for (let w = 0; w < 3; w++) {
    const o = w * 8;
    for (let k = 0; k < 8; k++) aw.push(w);
    // Wound so every face's front points out of the prism: from outside, FrontSide
    // gives the entry faces (march inwards from them); from inside, BackSide gives
    // the faces around the camera (march from the eye to them).
    const quads = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
    for (const [a, b, c, d] of DBG.has("nocap") ? quads.slice(2) : quads) idx.push(o + a, o + c, o + b, o + a, o + d, o + c);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(24 * 3), 3));
  g.setAttribute("aWin", new THREE.Float32BufferAttribute(aw, 1));
  g.setIndex(idx);
  return g;
}
function updateShaftGeometry(g, d) {
  const p = g.getAttribute("position");
  // Each edge ends where it meets the room (floor, right wall, front or back
  // wall), just short of it, so the far faces pass the depth test.
  const reach = (x, y, z) => {
    let L = 11;
    if (d.y < -1e-4) L = Math.min(L, y / -d.y);
    if (d.x > 1e-4) L = Math.min(L, (ROOM.w / 2 - x) / d.x);
    if (d.z < -1e-4) L = Math.min(L, (z + ROOM.d / 2) / -d.z); else if (d.z > 1e-4) L = Math.min(L, (ROOM.d / 2 - z) / d.z);
    return L * 0.992;
  };
  WIN.zs.forEach((z, w) => {
    const c = [[WIN.x, WIN.sill, z - WIN.w / 2], [WIN.x, WIN.sill + WIN.h, z - WIN.w / 2], [WIN.x, WIN.sill + WIN.h, z + WIN.w / 2], [WIN.x, WIN.sill, z + WIN.w / 2]];
    c.forEach(([x, y, zz], k) => { const len = reach(x, y, zz); p.setXYZ(w * 8 + k, x + d.x * 0.01, y + d.y * 0.01, zz + d.z * 0.01); p.setXYZ(w * 8 + 4 + k, x + d.x * len, y + d.y * len, zz + d.z * len); });
  });
  p.needsUpdate = true;
}

function dustMaterial(cookieTex) {
  return new THREE.ShaderMaterial({
    uniforms: { uCookie: { value: cookieTex }, uWin: { value: WIN.zs.map((z) => new THREE.Vector4(z, WIN.sill, WIN.w, WIN.h)) }, uSunDir: { value: new THREE.Vector3(1, 0, 0) }, uTime: { value: 0 }, uPx: { value: 800 }, uFocus: { value: 4 }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0 } },
    vertexShader: `${WIN_GLSL}
      attribute vec4 aB; attribute float aWin;
      uniform sampler2D uCookie; uniform float uTime, uPx, uFocus;
      varying float vA;
      void main() {
        vec4 W = winOf(aWin);
        float s = aB.w * 6.2831;
        vec2 uv = aB.xy + 0.012 * vec2(sin(uTime * 0.13 + s), cos(uTime * 0.11 + s * 1.3));
        vec3 p = vec3(-3.5, W.y + uv.y * W.w, W.x + (uv.x - 0.5) * W.z) + uSunDir * aB.z;
        p += 0.035 * vec3(sin(uTime * 0.21 + s * 3.0 + p.y * 2.0), sin(uTime * 0.17 + s * 5.0 + p.z * 1.6), cos(uTime * 0.19 + s * 2.0 + p.x * 1.4))
           + 0.01 * vec3(sin(uTime * 0.6 + s * 9.0), cos(uTime * 0.5 + s * 7.0), sin(uTime * 0.55 + s * 11.0));
        float lit = texture2D(uCookie, clamp(uv, 0.0, 1.0)).r;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(0.05, -mv.z), blur = abs(dist - uFocus) * 0.35;
        gl_PointSize = clamp(0.0022 * uPx * (1.0 + blur * 2.5) / dist, 1.0, 22.0);
        float edge = smoothstep(0.0, 0.08, uv.x) * smoothstep(1.0, 0.92, uv.x) * smoothstep(0.0, 0.08, uv.y) * smoothstep(1.0, 0.92, uv.y);
        vA = lit * edge * exp(-aB.z * 0.12) / (1.0 + blur * blur * 6.0) * step(0.0, p.y) * step(p.x, 3.45);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying float vA;
      void main() { float a = smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(uColor * uAlpha, a * vA); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
}
function dustGeometry(n) {
  const r = rng(404), b = new Float32Array(n * 4), w = new Float32Array(n), pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { b[i * 4] = r(); b[i * 4 + 1] = r(); b[i * 4 + 2] = 0.15 + Math.pow(r(), 0.8) * 7.5; b[i * 4 + 3] = r(); w[i] = Math.floor(r() * 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aB", new THREE.BufferAttribute(b, 4));
  g.setAttribute("aWin", new THREE.BufferAttribute(w, 1));
  return g;
}

/** Analytic chalk dust: stateless, a pure function of the scroll. */
function chalkMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uWin: { value: WIN.zs.map((z) => new THREE.Vector4(z, WIN.sill, WIN.w, WIN.h)) }, uSunDir: { value: new THREE.Vector3(1, 0, 0) },
      uAir: { value: 0 }, uAirMax: { value: 4.6 }, uWipeDur: { value: 3.0 }, uLand: { value: -1 }, uLanding: { value: 0 }, uVis: { value: 1 },
      uPx: { value: 800 }, uFocus: { value: 3 }, uPC: { value: new THREE.Vector3(0, PANEL.c.y, SZ) }, uPS: { value: new THREE.Vector2(PANEL.sw, PANEL.sh) },
      uBeamA: { value: new THREE.Vector3() }, uBeamD: { value: new THREE.Vector3(1, 0, 0) }, uCols: { value: Array.from({ length: 6 }, () => new THREE.Color()) },
      uFadeX: { value: 9 },
    },
    vertexShader: `${WIN_GLSL}
      attribute vec2 aInk; attribute vec4 aD;
      uniform float uAir, uAirMax, uWipeDur, uLand, uLanding, uVis, uPx, uFocus, uFadeX;
      uniform vec3 uPC, uBeamA, uBeamD; uniform vec2 uPS; uniform vec3 uCols[6];
      varying vec3 vC; varying float vA;
      vec3 airborne(vec3 h, float t, float s) {
        // Most of the dust hangs in a shallow cloud in front of the glass; about a
        // third drifts toward the nearest beam, where it lights up.
        float toBeam = step(0.64, fract(s * 13.7));
        vec3 onAxis = uBeamA + uBeamD * max(0.0, dot(h - uBeamA, uBeamD));
        float a1 = s * 6.2831, a2 = fract(s * 7.31) * 6.2831;
        // Off the glass at once: 4–18 cm toward the room and up, never left on the pane.
        vec3 local = h + vec3(cos(a1) * 0.14, 0.05 + 0.26 * fract(s * 3.7), 0.04 + 0.14 * fract(s * 5.3));
        vec3 target = mix(local, mix(h, onAxis, 0.7) + vec3(cos(a1), sin(a1) * 0.7, sin(a2)) * (0.1 + 0.25 * fract(s * 3.7)), toBeam);
        float e = 1.0 - exp(-t * (0.5 + 0.5 * fract(s * 5.1)));
        vec3 p = mix(h, target, e);
        p.z += 0.03 * min(t * 6.0, 1.0);
        p += vec3(sin(t * 0.9 + s * 40.0), sin(t * 0.7 + s * 23.0), cos(t * 0.8 + s * 31.0)) * 0.05 * e
           + vec3(sin(t * 2.3 + s * 90.0), cos(t * 1.9 + s * 70.0), sin(t * 2.1 + s * 50.0)) * 0.015 * e
           + vec3(sin(t * 5.1 + s * 130.0), cos(t * 4.7 + s * 110.0), sin(t * 4.3 + s * 170.0)) * 0.004 * min(t, 1.0);
        p.y -= 0.004 * t * t;
        if (toBeam < 0.5) { p.x = clamp(p.x, uPC.x - 1.2, uPC.x + 1.2); p.z = min(p.z, uPC.z + 0.4); }
        return p;
      }
      void main() {
        vec3 h = uPC + vec3((aInk.x / 1600.0 - 0.5) * uPS.x, (0.5 - aInk.y / 900.0) * uPS.y, 0.004);
        float rel = aD.y * uWipeDur, vis;
        vec3 pos;
        if (uLanding > 0.5) {
          vec3 hang = airborne(h, max(0.0, uAirMax - rel), aD.z);
          float land = smoothstep(aD.x - 120.0, aD.x, uLand);
          float sw = sin(land * 3.14159);
          vec3 swirl = vec3(cos(aD.z * 40.0 + land * 5.0), sin(aD.z * 40.0 + land * 5.0), 0.5) * 0.08 * sw;
          pos = mix(hang, h, land) + swirl;
          vis = 1.0 - step(0.999, land);
        } else {
          pos = airborne(h, max(0.0, uAir - rel), aD.z);
          vis = step(rel, uAir) * step(1e-4, uAir);
        }
        float m = 0.0;
        for (int i = 0; i < 3; i++) {
          float along; vec2 uv = winUv(pos, uWin[i], along);
          vec2 e = smoothstep(vec2(-0.05), vec2(0.12), uv) * smoothstep(vec2(-0.05), vec2(0.12), 1.0 - uv);
          m = max(m, e.x * e.y * step(0.0, along));
        }
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(0.05, -mv.z), blur = abs(dist - uFocus) * 0.5;
        gl_PointSize = clamp(0.0022 * uPx * (1.0 + blur * 2.0) / dist, 1.2, 4.0);
        vC = mix(uCols[int(aD.w + 0.5)], vec3(1.0), 0.45) * mix(0.6, 1.25, m);
        // Faint in shadow, glowing in the beam; a brief puff right at release.
        float fresh = uLanding > 0.5 ? 0.0 : 1.0 - smoothstep(0.05, 0.4, tAir);
        vA = vis * uVis * (mix(0.07, 1.0, m) + 0.3 * fresh) / (1.0 + blur * blur * 4.0);
        gl_Position = projectionMatrix * mv;
        vA *= 1.0 - smoothstep(uFadeX, uFadeX + 0.2, gl_Position.x / gl_Position.w); // never under the caption
      }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main() { float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)); if (a * vA < 0.003) discard; gl_FragColor = vec4(vC, a * vA); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
}

/** Pencil lines for the 3D roadmap objects: each edge draws itself in order.
 * Every segment is an instanced screen-space quad (2.2 px, guides 1.3 px and
 * dashed), so the lines read as pencil, not 1 px hairlines. */
function pencilMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uReveal: { value: [0, 0, 0] }, uLift: { value: [0, 0, 0] }, uSwing: { value: 0 }, uPivot: { value: new THREE.Vector3() }, uFade: { value: 1 }, uColor: { value: new THREE.Color(0xc3cad2) }, uRes: { value: new THREE.Vector2(1280, 720) }, uPx: { value: 1 } },
    vertexShader: `attribute vec2 aCorner; attribute vec3 aA; attribute vec3 aB; attribute vec3 aOrd;
      uniform float uReveal[3]; uniform float uLift[3]; uniform float uSwing, uFade, uPx; uniform vec3 uPivot; uniform vec2 uRes;
      varying float vA, vDash;
      vec3 swing(vec3 p) { vec3 d = p - uPivot; float c = cos(uSwing), s = sin(uSwing); return uPivot + vec3(c * d.x - s * d.y, s * d.x + c * d.y, d.z); }
      void main() {
        int it = int(aOrd.y + 0.5);
        float r = it == 0 ? uReveal[0] : (it == 1 ? uReveal[1] : uReveal[2]);
        float L = it == 0 ? uLift[0] : (it == 1 ? uLift[1] : uLift[2]);
        float f = clamp((r * 1.08 - aOrd.x) * 12.0, 0.0, 1.0);
        vec3 a = aA, b = aB;
        if (aOrd.z > 1.5) { a = swing(a); b = swing(b); }
        b = mix(a, b, f);
        a.y += L * 0.04; b.y += L * 0.04;
        bool guide = aOrd.z > 0.5 && aOrd.z < 1.5;
        vec4 ca = projectionMatrix * modelViewMatrix * vec4(a, 1.0), cb = projectionMatrix * modelViewMatrix * vec4(b, 1.0);
        vec2 sa = ca.xy / ca.w * uRes * 0.5, sb = cb.xy / cb.w * uRes * 0.5;
        vec2 d = sb - sa; float dl = length(d); d = dl > 1e-4 ? d / dl : vec2(1.0, 0.0);
        vec2 n = vec2(-d.y, d.x);
        float wpx = (guide ? 1.3 : 2.2) * uPx;
        vec4 c = mix(ca, cb, aCorner.x);
        vec2 off = (n * aCorner.y + d * (aCorner.x * 2.0 - 1.0)) * wpx * 0.5;
        c.xy += off / (uRes * 0.5) * c.w;
        gl_Position = c;
        vA = step(1e-4, f) * uFade * (guide ? 0.45 : 0.92);
        vDash = guide ? distance(a, b) * aCorner.x : -1.0;
      }`,
    fragmentShader: `uniform vec3 uColor; varying float vA, vDash;
      void main() { if (vDash >= 0.0 && fract(vDash * 45.0) > 0.5) discard; gl_FragColor = vec4(uColor, vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, fog: false,
  });
}

const GrainShader = {
  uniforms: { tDiffuse: { value: null }, uAmt: { value: 1 }, uTime: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  // The film grade (display-referred, after the tone curve): cool shadows,
  // neutral highlights (no gold cast), saturation 0.9, a gentle toe for real blacks; then grain and a
  // soft vignette. All of it fades out (uAmt → 0) into the door, so BB matches.
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uAmt, uTime; uniform vec2 uRes; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 g = c.rgb;
      float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
      g = mix(vec3(l), g, 0.9);
      g *= mix(vec3(0.95, 0.99, 1.03), vec3(1.0, 1.0, 0.99), smoothstep(0.08, 0.75, l));
      g = mix(g, g * g * (3.0 - 2.0 * g), 0.15);
      float n = fract(sin(dot(floor(vUv * uRes) + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      vec2 d = vUv - 0.5; float v = 1.0 - dot(d, d) * 0.55;
      c.rgb = mix(c.rgb, clamp(g, 0.0, 1.0) * v + n * 0.018, uAmt);
      gl_FragColor = c;
    }`,
};

// ------------------------------------------------------------------- sound ---
// Web Audio, only when the shell has sound on. Continuous voices (writing,
// fan hum, whoosh) are built once and steered; events fire on state changes.
class Sound {
  constructor(shared) { this.shared = shared; this.nodes = []; this.ready = false; this.kind = "chalk"; }
  get on() { return !!(this.shared?.soundOn && this.shared?.audio); }
  noiseBuffer(ac, brown) {
    const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), r = rng(brown ? 3 : 2);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = r() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  }
  init() {
    if (this.ready || !this.on) return this.ready;
    const ac = this.shared.audio;
    this.ac = ac; this.white = this.noiseBuffer(ac, false); this.brown = this.noiseBuffer(ac, true);
    const loop = (buf) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); this.nodes.push(s); return s; };
    this.master = ac.createGain(); this.master.gain.value = 1; this.master.connect(ac.destination); this.nodes.push(this.master);
    // Writing voice: the shared stylus loop (ink.js), gain from pen speed.
    this.wv = writeVoice(ac, this.master, this.white);
    // Fan hum: brown noise low-passed at 180 Hz with a 4 Hz wobble.
    this.fLp = ac.createBiquadFilter(); this.fLp.type = "lowpass"; this.fLp.frequency.value = 180; this.fG = ac.createGain(); this.fG.gain.value = 0;
    this.fW = ac.createGain(); this.fW.gain.value = 0;
    this.lfo = ac.createOscillator(); this.lfo.frequency.value = 4; this.lfoG = ac.createGain(); this.lfoG.gain.value = 0;
    this.lfo.connect(this.lfoG); this.lfoG.connect(this.fG.gain); this.lfo.start();
    loop(this.brown).connect(this.fLp); this.fLp.connect(this.fG); this.fG.connect(this.master);
    // Whoosh for the dive: noise → low-pass sweeping 8 kHz → 600 Hz.
    this.dLp = ac.createBiquadFilter(); this.dLp.type = "lowpass"; this.dLp.frequency.value = 8000; this.dG = ac.createGain(); this.dG.gain.value = 0;
    loop(this.white).connect(this.dLp); this.dLp.connect(this.dG); this.dG.connect(this.master);
    this.nodes.push(this.fLp, this.fG, this.fW, this.lfo, this.lfoG, this.dLp, this.dG);
    this.setKind(this.kind);
    this.ready = true;
    return true;
  }
  setKind(kind) {
    this.kind = kind;
    this.wv?.kind(kind);
  }
  /** Pen speed in ink px/ms → gain (soft attack, slow release). */
  write(speed) {
    const g = writeLevel(speed);
    if (!this.on || Math.abs(g - (this._write ?? -1)) < 1e-3 || !this.init()) return;
    this._write = g;
    this.wv.speed(speed);
  }
  // Continuous voices are steered only when their target changes (not per frame),
  // so the automation timeline does not grow by an event every frame.
  fan(rate) {
    const g = clamp(rate / 4) * 0.06;
    if (!this.on || Math.abs(g - (this._fan ?? -1)) < 1e-4 || !this.init()) return;
    this._fan = g;
    const t = this.ac.currentTime;
    this.fG.gain.setTargetAtTime(g, t, 0.2); this.lfoG.gain.setTargetAtTime(g * 0.35, t, 0.2);
  }
  whoosh(f) {
    const g = f > 0 && f < 1 ? 0.12 * Math.sin(f * Math.PI) : 0;
    if (!this.on || Math.abs(g - (this._whoosh ?? -1)) < 1e-4 || !this.init()) return;
    this._whoosh = g;
    const t = this.ac.currentTime;
    this.dG.gain.setTargetAtTime(g, t, 0.05);
    this.dLp.frequency.setTargetAtTime(lerp(8000, 600, clamp(f)), t, 0.05);
  }
  bell() {
    if (!this.on || !this.init()) return;
    const ac = this.ac, t = ac.currentTime, rate = 1 + (Math.random() - 0.5) * 0.12;
    for (const [f, a] of [[1320, 0.14], [1980, 0.08]]) {
      for (const dt of [0, 0.42]) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = f * rate; g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(a, t + dt + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 1.2);
        o.connect(g); g.connect(this.master); o.start(t + dt); o.stop(t + dt + 1.25);
        o.onended = () => { o.disconnect(); g.disconnect(); };
      }
    }
  }
  swish() {
    if (!this.on || !this.init()) return;
    const ac = this.ac, t = ac.currentTime, s = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = this.brown; s.playbackRate.value = 1 + (Math.random() - 0.5) * 0.12;
    bp.type = "bandpass"; bp.Q.value = 0.7; bp.frequency.setValueAtTime(500, t); bp.frequency.linearRampToValueAtTime(1400, t + 0.3); bp.frequency.linearRampToValueAtTime(700, t + 0.6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.08); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    s.connect(bp); bp.connect(g); g.connect(this.master); s.start(t); s.stop(t + 0.62);
    s.onended = () => { s.disconnect(); bp.disconnect(); g.disconnect(); };
  }
  tick() {
    if (!this.on || !this.init()) return;
    const ac = this.ac, t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = 2400 * (1 + (Math.random() - 0.5) * 0.12); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.06); o.onended = () => { o.disconnect(); g.disconnect(); };
  }
  silence() {
    if (!this.ready) return;
    this._fan = this._whoosh = this._write = undefined;
    const t = this.ac.currentTime;
    this.wv.speed(0);
    for (const g of [this.fG, this.dG, this.lfoG]) g.gain.setTargetAtTime(0, t, 0.05);
  }
  destroy() {
    for (const n of this.nodes) { try { n.stop?.(); } catch {} try { n.disconnect(); } catch {} }
    this.wv?.stop(); this.wv = null;
    this.nodes = []; this.ready = false;
  }
}

// --------------------------------------------------------------------- DOM ---
const CSS = `
.rk-classroom { position: relative; height: 100%;
  /* The shell's tokens, with per-theme fallbacks so a bare host page stays legible. */
  --c-bg: var(--bg, #f7f6f2); --c-fg: var(--fg, #15181b); --c-muted: var(--muted, #5f6670); --c-line: var(--line, #dcdad3); --c-mint: var(--mint, #20c997); --c-mint-ink: var(--mint-ink, #0ca678); }
.rk-classroom[data-theme=dark] { --c-bg: var(--bg, #0d0f11); --c-fg: var(--fg, #eef0f2); --c-muted: var(--muted, #8b939e); --c-line: var(--line, #2a2f35); --c-mint: var(--mint, #20c997); --c-mint-ink: var(--mint-ink, #3ee6b0); }
.rk-classroom .stage { position: sticky; top: 0; height: 100svh; overflow: hidden; contain: strict; background: var(--c-bg); color: var(--c-fg); font-family: var(--font-body, "Jost", "Hind Siliguri", system-ui, sans-serif); }
.rk-classroom .stage.writing { touch-action: none; }
.rk-classroom canvas.gl, .rk-classroom canvas.flat { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.rk-classroom canvas.gl { opacity: 0; transition: opacity .32s linear; }
.rk-classroom canvas.gl.on { opacity: 1; }
.rk-classroom canvas.flat { pointer-events: none; transition: opacity .12s linear; }
.rk-classroom .cut { position: absolute; inset: 0; background: var(--c-bg); opacity: 0; pointer-events: none; transition: opacity .1s linear; }
.rk-classroom .cut.on { opacity: 1; transition: none; }
.rk-classroom .l2d { position: absolute; inset: 0; display: none; perspective: 1200px; }
.rk-classroom .l2d.on { display: block; }
.rk-classroom .l2d canvas.poster { position: absolute; inset: -2%; width: 104%; height: 104%; will-change: transform; }
.rk-classroom .p2d { position: absolute; left: 0; top: 0; transform-origin: 50% 50%; will-change: transform; }
.rk-classroom .p2d .bz { position: absolute; inset: 0; border-radius: 14px; background: linear-gradient(160deg, #2a2e33, #15181b 55%, #1b1e22); box-shadow: 0 30px 60px -20px rgba(0,0,0,.55), 0 2px 0 rgba(255,255,255,.06) inset; }
.rk-classroom .p2d canvas { position: absolute; left: 1.8%; top: 3.1%; width: 96.4%; height: 93.8%; border-radius: 3px; }
.rk-classroom .p2d .sheen { position: absolute; left: 1.8%; top: 3.1%; width: 96.4%; height: 93.8%; background: linear-gradient(115deg, rgba(255,255,255,.08), rgba(255,255,255,0) 40%); pointer-events: none; }
.rk-classroom .scrim { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .5s ease; }
.rk-classroom .scrim.l { background: linear-gradient(90deg, color-mix(in srgb, var(--c-bg) 82%, transparent) 0%, color-mix(in srgb, var(--c-bg) 58%, transparent) 34%, transparent 58%); }
.rk-classroom .scrim.r { background: radial-gradient(ellipse 58% 86% at 100% 100%, color-mix(in srgb, var(--c-bg) 84%, transparent) 0%, color-mix(in srgb, var(--c-bg) 52%, transparent) 46%, transparent 100%); }
.rk-classroom .scrim.b { background: linear-gradient(0deg, color-mix(in srgb, var(--c-bg) 80%, transparent) 0%, transparent 46%); }
.rk-classroom .scrim.on { opacity: 1; }
.rk-classroom .copy, .rk-classroom .ui { position: absolute; inset: 0; pointer-events: none; }
.rk-classroom .cap { position: absolute; max-width: min(36rem, calc(100vw - 32px)); opacity: 0; visibility: hidden; transform: translateY(10px);
  transition: opacity .45s ease, transform .6s cubic-bezier(.2,.7,.2,1), visibility 0s linear .45s; }
.rk-classroom .cap.on { opacity: 1; visibility: visible; transform: none; transition: opacity .45s ease, transform .6s cubic-bezier(.2,.7,.2,1), visibility 0s; }
.rk-classroom .cap.l { left: clamp(16px, 6vw, 96px); bottom: clamp(56px, 13svh, 140px); }
.rk-classroom .cap.r { right: clamp(16px, 6vw, 96px); bottom: clamp(56px, 13svh, 140px); text-align: left; max-width: min(30rem, calc(100vw - 32px)); }
/* On a landscape screen the hero copy sits at the middle, beside the board (translate, so the entrance
   transform is untouched). Later captions stay low, over the wall, clear of the board. */
@media (min-aspect-ratio: 5/4) { .rk-classroom .cap.l.hero { top: 50%; bottom: auto; translate: 0 -50%; } }
.rk-classroom .cap.c { left: 50%; bottom: clamp(40px, 9svh, 100px); transform: translate(-50%, 10px); text-align: center; }
.rk-classroom .cap.c.on { transform: translate(-50%, 0); }
.rk-classroom .cap.hero { pointer-events: auto; max-width: min(46rem, calc(100vw - 32px)); }
.rk-classroom .cap.hero p { max-width: 30rem; }
.rk-classroom .cap.hero .eyebrow { margin: 0 0 22px; }
.rk-classroom .cap.hero .hb { font-size: .58em; margin-top: .28em; }
.rk-classroom.bn .cap.hero .hb { font-size: 1em; margin: 0 0 .12em; }
.rk-classroom.bn .cap.hero .he { font-size: .5em; }
.rk-classroom .cap.close { pointer-events: auto; }
.rk-classroom .eyebrow { font: 600 13px/1.2 var(--font-body); letter-spacing: .08em; text-transform: uppercase; color: var(--c-mint-ink); margin: 0 0 14px; }
.rk-classroom .eyebrow:lang(bn), .rk-classroom [lang=bn] .eyebrow { text-transform: none; letter-spacing: 0; font-size: 15px; }
.rk-classroom h1, .rk-classroom h2, .rk-classroom h3 { font-family: var(--font-display, "Jost", "Hind Siliguri", system-ui, sans-serif); font-weight: 650; letter-spacing: -0.02em; margin: 0; display: flex; flex-direction: column; font-variation-settings: "opsz" 72; }
.rk-classroom h1 { font-size: clamp(40px, 5.4vw, 80px); line-height: 1.0; font-weight: 500; }
.rk-classroom h2 { font-size: clamp(28px, 3.4vw, 50px); line-height: 1.04; }
.rk-classroom h3 { font-size: clamp(20px, 1.9vw, 26px); line-height: 1.15; }
.rk-classroom h1 em, .rk-classroom h2 em { font-style: normal; color: var(--c-mint-ink); }
.rk-classroom .hb { display: block; font-family: "Hind Siliguri", var(--font-display); font-weight: 700; font-size: .78em; letter-spacing: 0; line-height: 1.25; margin-top: .2em; opacity: .92; }
.rk-classroom.bn .hb { order: -1; font-size: 1em; margin: 0 0 .15em; }
.rk-classroom.bn .he { font-size: .7em; opacity: .85; }
.rk-classroom .cap p { font: 400 clamp(15px, 1.15vw, 18px)/1.55 var(--font-body); color: color-mix(in srgb, var(--c-fg) 86%, transparent); margin: 16px 0 0; max-width: 33rem; }
.rk-classroom .cap p.alt { font: 600 13px/1.45 var(--font-body); color: var(--c-muted); margin-top: 10px; }
.rk-classroom .row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 24px; align-items: center; }
.rk-classroom .btn { pointer-events: auto; display: inline-flex; align-items: center; gap: 8px; padding: 12px 18px; border-radius: 999px; font: 600 15px/1 var(--font-body); text-decoration: none; color: var(--c-fg); border: 1px solid var(--c-line); background: color-mix(in srgb, var(--c-bg) 70%, transparent); cursor: pointer; transition: transform .2s ease, background .2s ease, border-color .2s; }
.rk-classroom .btn:hover { transform: translateY(-1px); border-color: color-mix(in srgb, var(--c-fg) 40%, transparent); }
.rk-classroom .btn.primary { background: var(--c-mint); border-color: transparent; color: #04241b; }
.rk-classroom .btn.link { border: 0; background: none; padding: 12px 6px; text-decoration: underline; text-underline-offset: 3px; text-decoration-color: color-mix(in srgb, var(--c-fg) 35%, transparent); }
.rk-classroom :focus-visible { outline: 2px solid var(--c-mint); outline-offset: 2px; }
.rk-classroom .small { font: 500 13px/1.4 var(--font-body); color: var(--c-muted); margin-top: 18px; letter-spacing: .01em; }
.rk-classroom .honest { font: 500 12px/1.4 var(--font-body); color: var(--c-muted); margin-top: 6px; opacity: .85; }
.rk-classroom .pin { position: absolute; left: 0; top: 0; pointer-events: auto; will-change: transform; opacity: 0; visibility: hidden; transition: opacity .3s ease, visibility 0s linear .3s; }
.rk-classroom .pin.on { opacity: 1; visibility: visible; transition: opacity .3s ease, visibility 0s; }
.rk-classroom .chip { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px; font: 600 13px/1 var(--font-body); color: var(--c-fg); background: color-mix(in srgb, var(--c-bg) 82%, transparent); border: 1px solid var(--c-line); white-space: nowrap; }
.rk-classroom .chip.backrow { white-space: normal; max-width: 30rem; line-height: 1.4; font-weight: 500; padding: 10px 16px; border-radius: 16px; }
.rk-classroom .chip .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--c-mint); flex: none; }
.rk-classroom .speeds { display: flex; gap: 4px; padding: 4px; border-radius: 999px; background: color-mix(in srgb, var(--c-bg) 86%, transparent); border: 1px solid var(--c-line); transform-origin: 100% 100%; }
.rk-classroom .speeds button, .rk-classroom .tog { pointer-events: auto; font: 600 13px/1 var(--font-body); color: var(--c-fg); background: none; border: 0; border-radius: 999px; padding: 8px 11px; cursor: pointer; }
.rk-classroom .speeds button[aria-pressed=true], .rk-classroom .tog[aria-pressed=true] { background: var(--c-mint); color: #04241b; }
.rk-classroom .speeds .lab { font: 700 13px/1 var(--font-body); color: var(--c-muted); padding: 8px 6px 8px 10px; letter-spacing: .06em; text-transform: uppercase; }
.rk-classroom .chip-prompt { position: absolute; left: 50%; bottom: 11svh; transform: translateX(-50%); padding: 12px 20px 12px 16px; border-radius: 999px; background: color-mix(in srgb, var(--c-bg) 82%, transparent); border: 1px solid var(--c-line); font: 600 17px/1 var(--font-body); color: var(--c-fg); display: flex; gap: 10px; align-items: center; opacity: 0; visibility: hidden; transition: opacity .3s ease, visibility 0s linear .3s; white-space: nowrap; }
.rk-classroom .chip-prompt.on { opacity: 1; visibility: visible; transition: opacity .3s ease, visibility 0s; }
.rk-classroom .chip-prompt .mic { width: 10px; height: 10px; border-radius: 50%; background: var(--c-mint); animation: rkc-pulse 1.2s ease-in-out infinite alternate; }
@keyframes rkc-pulse { from { transform: scale(1); } to { transform: scale(1.35); } }
@keyframes rkc-pulse-o { from { opacity: 1; } to { opacity: .45; } }
.rk-classroom.reduce .chip-prompt .mic { animation-name: rkc-pulse-o; }
.rk-classroom .coming { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 6px 10px; border-radius: 999px; border: 1px dashed color-mix(in srgb, var(--c-muted) 80%, transparent); background: color-mix(in srgb, var(--c-bg) 84%, transparent); color: var(--c-fg); font: 500 12px/1.25 var(--font-body); cursor: pointer; text-align: left; max-width: 15rem; }
.rk-classroom .coming[aria-expanded=true] { border-radius: 14px; }
.rk-classroom .coming .tag { font: 700 10px/1 var(--font-body); letter-spacing: .08em; text-transform: uppercase; color: var(--c-muted); }
.rk-classroom .coming .tag [lang=bn] { text-transform: none; letter-spacing: 0; font-size: 11px; }
.rk-classroom .coming .more { display: none; color: var(--c-muted); font-size: 12px; }
.rk-classroom .coming:hover .more, .rk-classroom .coming:focus-visible .more, .rk-classroom .coming[aria-expanded=true] .more { display: block; }
.rk-classroom .hint { display: inline-flex; gap: 8px; align-items: center; }
.rk-classroom .flatmsg { display: none; }
.rk-classroom [hidden] { display: none !important; }
.rk-classroom .links { display: flex; flex-wrap: wrap; gap: 6px 20px; margin-top: 14px; }
.rk-classroom .links a { pointer-events: auto; font: 500 14px/1.4 var(--font-body); color: var(--c-fg); text-decoration: underline; text-underline-offset: 3px; text-decoration-color: color-mix(in srgb, var(--c-fg) 35%, transparent); }
.rk-classroom .cap.c p.sub { margin-top: 6px; font-size: 15px; color: var(--c-muted); }
.rk-classroom .cap.c p.lead { margin: 0; font: 600 clamp(18px, 1.6vw, 24px)/1.3 var(--font-display); font-variation-settings: "opsz" 36; letter-spacing: -0.01em; color: var(--c-fg); }
.rk-classroom .dbg { position: absolute; right: 8px; top: 8px; font: 11px/1.3 ui-monospace, monospace; background: rgba(0,0,0,.6); color: #3ee6b0; padding: 6px 8px; border-radius: 6px; pointer-events: none; white-space: pre; z-index: 9; }
.rk-classroom .cap.backrow { bottom: clamp(12px, 3svh, 28px); max-width: min(30rem, calc(100vw - 32px)); }
.rk-classroom.reduce .cap, .rk-classroom.reduce .cap.on { transition: opacity .2s linear, visibility 0s; }
.rk-classroom.reduce .cap.l, .rk-classroom.reduce .cap.r, .rk-classroom.reduce .cap.l.on, .rk-classroom.reduce .cap.r.on { transform: none; }
.rk-classroom .cap.backrow { bottom: clamp(12px, 3svh, 28px); max-width: min(30rem, calc(100vw - 32px)); }
.rk-classroom.reduce .cap, .rk-classroom.reduce .cap.on { transition: opacity .2s linear, visibility 0s; }
.rk-classroom.reduce .cap.l, .rk-classroom.reduce .cap.r, .rk-classroom.reduce .cap.l.on, .rk-classroom.reduce .cap.r.on { transform: none; }
@media (max-width: 760px) {
  .rk-classroom .cap.l, .rk-classroom .cap.r { left: 16px; right: 16px; bottom: 7svh; }
  .rk-classroom .cap.backrow { display: none; } /* the hero copy fills the bottom of a phone */
  .rk-classroom .cap.backrow { display: none; } /* the hero copy fills the bottom of a phone */
  .rk-classroom .chip-prompt { font-size: 15px; max-width: calc(100vw - 32px); }
  .rk-classroom .scrim.l, .rk-classroom .scrim.r { background: linear-gradient(0deg, color-mix(in srgb, var(--c-bg) 86%, transparent) 0%, color-mix(in srgb, var(--c-bg) 40%, transparent) 38%, transparent 60%); }
}
@media (prefers-reduced-motion: reduce) { .rk-classroom .cap, .rk-classroom .cap.on { transition: opacity .2s linear, visibility 0s; transform: none; } }
`;

function el(tag, attrs = {}, html) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  if (html != null) e.innerHTML = html;
  return e;
}

function buildDOM(container, { act, lang, reduce, sourceUrl, theme }) {
  const T = (k) => COPY[k][lang === "bn" ? 1 : 0];
  const head = (tag, k, cls) => el(tag, { class: cls }, `<span class="he">${COPY[k][0]}</span><span class="hb" lang="bn">${COPY[k][1]}</span>`);
  const P = (k, cls) => el("p", { class: cls, lang: lang === "bn" ? "bn" : null }, T(k));
  const root = el("div", { class: `rk-classroom${lang === "bn" ? " bn" : ""}${reduce ? " reduce" : ""}`, "data-act": act, "data-theme": theme });
  const style = el("style", {}, CSS);
  const stage = el("div", { class: "stage" });
  const gl = el("canvas", { class: "gl", "aria-hidden": "true" });
  const l2d = el("div", { class: "l2d", "aria-hidden": "true" });
  const poster = el("canvas", { class: "poster" });
  const p2d = el("div", { class: "p2d" }, '<div class="bz"></div><div class="sheen"></div>');
  l2d.append(poster, p2d);
  const flat = el("canvas", { class: "flat", "aria-hidden": "true" });
  const cut = el("div", { class: "cut" });
  const scrimL = el("div", { class: "scrim l" }), scrimR = el("div", { class: "scrim r" }), scrimB = el("div", { class: "scrim b" });
  const copy = el("div", { class: "copy" }), ui = el("div", { class: "ui" });
  stage.append(gl, l2d, flat, scrimL, scrimR, scrimB, cut, copy, ui);
  root.append(style, stage);
  container.append(root);
  const R = { root, style, stage, gl, l2d, poster, p2d, flat, cut, scrim: { l: scrimL, r: scrimR, b: scrimB }, copy, ui, caps: {}, pins: {} };
  const cap = (name, side, nodes) => { const c = el("div", { class: `cap ${side}`, "data-beat": name }); c.append(...nodes); copy.append(c); R.caps[name] = c; return c; };
  const btn = (k, href, cls = "btn") => el("a", { class: cls, href }, T(k));
  // The call to action: this computer's installer (direct link, the latest release once known), or
  // the browser board on a phone or tablet.
  const os = detectPlatform(), kind = MAIN_ASSET[os];
  const ctaRow = () => {
    const row = el("div", { class: "row" });
    if (!kind) { row.append(btn("open", "/board/", "btn primary"), btn("dlOther", "/download/")); return row; }
    const dl = btn({ windows: "dlWindows", mac: "dlMac", linux: "dlLinux" }[os], bakedRelease().assets[kind]?.url ?? "/download/", "btn primary");
    latestRelease().then((r) => { const u = r?.assets[kind]?.url; if (u) dl.href = u; }).catch(() => {});
    row.append(dl, btn("open", "/board/"));
    return row;
  };

  if (act === "dawn") {
    const row = ctaRow();
    R.play = el("button", { class: "btn", type: "button", hidden: reduce ? null : "" }, `▶ ${T("play")}`);
    if (reduce) row.append(R.play);
    const h1 = el("h1", {}, `<span class="he">${COPY.h1[0]}</span><span class="hb" lang="bn">${COPY.h1[1]}</span>`);
    cap("hero", "l hero", [el("p", { class: "eyebrow" }, T("heroEyebrow")), h1, P("heroLine"), row, el("p", { class: "small" }, T("small")), el("p", { class: "honest" }, T("honesty"))]);
    cap("lesson", "r", [el("p", { class: "eyebrow" }, T("lessonEyebrow"))]);
    const wipeRow = el("div", { class: "row" });
    if (reduce) { R.wipeBtn = el("button", { class: "btn", type: "button" }, T("wipe")); wipeRow.append(R.wipeBtn); }
    cap("wiped", "r", [el("p", { class: "eyebrow" }, T("wipedEyebrow")), head("h2", "wipedH"), P("wipedP"), wipeRow]);
    const keptRow = el("div", { class: "row" });
    if (reduce) { R.replayBtn = el("button", { class: "btn", type: "button" }, T("replay")); keptRow.append(R.replayBtn); }
    cap("kept", "r", [head("h2", "keptH"), P("keptP"), P("keptAlt", "alt"), keptRow]);
    cap("say", "l", [el("p", { class: "eyebrow" }, T("sayEyebrow")), head("h2", "sayH"), P("sayP"), el("p", { class: "honest" }, T("honesty"))]);
    // Pinned UI.
    const pin = (name, node) => { const p = el("div", { class: "pin", "data-pin": name }); p.append(node); ui.append(p); R.pins[name] = p; return p; };
    const back = el("div", { class: "chip backrow" }, `<span class="dot"></span><span>${T("backRow")}</span>`);
    R.backRow = cap("backrow", "l backrow", [back]);
    const hint = el("div", { class: "hint" });
    hint.append(el("span", { class: "chip" }, `<span class="dot"></span>${T("hint")}`));
    R.writeBtn = el("button", { class: "tog chip", type: "button", "aria-pressed": "false", hidden: "" }, `✎ ${T("write")}`);
    hint.append(R.writeBtn);
    pin("hint", hint);
    const sp = el("div", { class: "speeds", role: "group", "aria-label": "Replay speed" });
    sp.append(el("span", { class: "lab" }, T("replay")));
    R.speedBtns = [1, 2, 4, 8].map((k) => { const b = el("button", { type: "button", "aria-pressed": "false", "data-speed": String(k), "aria-label": `Replay at ${k}×` }, `${k}×`); sp.append(b); return b; });
    pin("speeds", sp);
    R.prompt = el("div", { class: "chip-prompt" }, lang === "bn" ? '<i class="mic"></i><span lang="bn">উদ্ভিদ কোষ আঁকো</span> · <span>Draw a plant cell</span>' : '<i class="mic"></i><span>Draw a plant cell</span>');
    ui.append(R.prompt);
  } else {
    cap("next", "l", [el("p", { class: "eyebrow" }, T("nextEyebrow")), head("h2", "nextH"), P("nextP")]);
    R.items = ROADMAP.map((it, i) => {
      const nodes = it.title
        ? [el("h3", {}, `<span class="he">${it.en}</span><span class="hb" lang="bn">${it.bn}</span>`)]
        : [el("p", { class: "lead" }, it.cap || (lang === "bn" ? `<span lang="bn">${it.bn}</span>` : it.en)), ...(it.cap ? [el("p", { class: "sub", lang: "bn" }, it.bn)] : [])];
      const c = cap("item" + i, "c", nodes);
      c.style.maxWidth = "min(40rem, calc(100vw - 32px))";
      const b = el("button", { class: "coming", type: "button", "aria-expanded": "false", "data-item": String(i), "aria-label": `${it.en}: ${COPY.coming[0]}` },
        `<span class="tag">${lang === "bn" ? `${COPY.coming[0]} · <span lang="bn">${COPY.coming[1]}</span>` : COPY.coming[0]}</span><span class="more">${it.line}</span>`);
      const p = el("div", { class: "pin", "data-pin": "item" + i }); p.append(b); ui.append(p); R.pins["item" + i] = p;
      return { cap: c, btn: b };
    });
    const rp = el("div", { class: "row" });
    if (reduce) { R.replayYours = el("button", { class: "btn", type: "button" }, `▶ ${T("replayYours")}`); rp.append(R.replayYours); }
    R.yoursP = P("yourStrokes");
    cap("yours", "l", [el("p", { class: "eyebrow" }, T("heroEyebrow")), head("h2", "yoursH"), R.yoursP, rp]);
    // Said only when it is true: with no visitor strokes the tagline is replayed instead.
    R.setYours = (has) => {
      if (R.yoursHas === has) return;
      R.yoursHas = has;
      R.yoursP.textContent = T(has ? "yourStrokes" : "yourNone");
      if (R.replayYours) R.replayYours.textContent = `▶ ${T(has ? "replayYours" : "replayLine")}`;
    };
    const row = ctaRow();
    const links = el("div", { class: "links" });
    links.append(el("a", { href: sourceUrl }, T("source")), el("a", { href: "mailto:rupok@shaitrish.com" }, T("schools")));
    cap("close", "l close", [head("h2", "closeH"), P("closeLine"), row, links, el("p", { class: "small" }, T("closeSmall"))]);
  }
  if (new URLSearchParams(location.search).has("debug")) { R.dbg = el("div", { class: "dbg" }); stage.append(R.dbg); }
  return R;
}

// ------------------------------------------------- 2D painted classroom ---
// The no-WebGL fallback: the same room, painted from the hero camera with a
// real projection (three's math, no GL), light from the barred windows laid on
// the walls and floor. Returns where the panel falls, for the CSS panel.
function sunDir(el, az, out = new THREE.Vector3()) {
  const e = el * DEG, a = az * DEG;
  return out.set(Math.cos(e) * Math.cos(a), -Math.sin(e), -Math.cos(e) * Math.sin(a)).normalize();
}
function paintClassroom2D(ctx, W, H, cam, theme, sun) {
  cam.updateMatrixWorld(); // the caller has built the projection (with its lens shift)
  const view = cam.matrixWorldInverse, v = new THREE.Vector3();
  const toCam = (p) => v.set(p[0], p[1], p[2]).applyMatrix4(view).toArray();
  const toScr = (c) => { v.set(c[0], c[1], c[2]).applyMatrix4(cam.projectionMatrix); return [(v.x * 0.5 + 0.5) * W, (-v.y * 0.5 + 0.5) * H]; };
  const clipNear = (poly) => { // Sutherland–Hodgman against z = −0.05 (camera space)
    const out = [], N = -0.05;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], ia = a[2] < N, ib = b[2] < N;
      if (ia) out.push(a);
      if (ia !== ib) { const t = (N - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, N]); }
    }
    return out;
  };
  const fillPoly = (pts, style) => {
    const c = clipNear(pts.map(toCam));
    if (c.length < 3) return;
    ctx.beginPath();
    c.forEach((q, i) => { const [x, y] = toScr(q); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.closePath(); ctx.fillStyle = style; ctx.fill();
  };
  const line = (a, b, style, w) => {
    const c = clipNear([toCam(a), toCam(b)]);
    if (c.length < 2) return;
    const p0 = toScr(c[0]), p1 = toScr(c[c.length - 1]);
    ctx.strokeStyle = style; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
  };
  const dark = theme === "dark", k = dark ? 0.78 : 1;
  const sh = (hex, m = 1) => { const c = new THREE.Color(hex).multiplyScalar(k * m); return `#${c.getHexString()}`; };
  const X = ROOM.w / 2, Z = ROOM.d / 2, Y = ROOM.h;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = sh(0xd9d3c4); ctx.fillRect(0, 0, W, H);
  fillPoly([[-X, Y, -Z], [X, Y, -Z], [X, Y, Z], [-X, Y, Z]], sh(0xf1efe8, 0.92));
  fillPoly([[-X, 0, -Z], [X, 0, -Z], [X, 0, Z], [-X, 0, Z]], sh(0x8f8a80));
  fillPoly([[-X, 0, -Z], [-X, Y, -Z], [-X, Y, Z], [-X, 0, Z]], sh(0xe6dfcd, 0.9));
  fillPoly([[X, 0, -Z], [X, Y, -Z], [X, Y, Z], [X, 0, Z]], sh(0xece6d6));
  fillPoly([[-X, 0, -Z], [X, 0, -Z], [X, Y, -Z], [-X, Y, -Z]], sh(0xe9e2d0));
  const dado = sh(0x3f7f6e);
  fillPoly([[-X, 0, -Z], [-X, 1.05, -Z], [-X, 1.05, Z], [-X, 0, Z]], sh(0x3f7f6e, 0.85));
  fillPoly([[X, 0, -Z], [X, 1.05, -Z], [X, 1.05, Z], [X, 0, Z]], dado);
  fillPoly([[-X, 0, -Z + 0.001], [X, 0, -Z + 0.001], [X, 1.05, -Z + 0.001], [-X, 1.05, -Z + 0.001]], dado);
  // Windows, grills, and their light.
  const d = sun.I > 0.05 ? sunDir(sun.el, sun.az) : null;
  for (const z of WIN.zs) {
    const y0 = WIN.sill, y1 = WIN.sill + WIN.h, z0 = z - WIN.w / 2, z1 = z + WIN.w / 2;
    fillPoly([[-X, y0, z0], [-X, y1, z0], [-X, y1, z1], [-X, y0, z1]], dark ? "#5d6f86" : "#cfe2f2");
    for (let i = 1; i <= 7; i++) line([-X, y0, z0 + (WIN.w * i) / 8], [-X, y1, z0 + (WIN.w * i) / 8], "#2f6b4f", 2);
    line([-X, y0 + (WIN.h * 2) / 3, z0], [-X, y0 + (WIN.h * 2) / 3, z1], "#2f6b4f", 3);
    if (!d) continue;
    const hit = (p) => { const tw = (X - p[0]) / d.x, tf = -p[1] / d.y; const t = Math.min(tw, tf); return [p[0] + d.x * t, p[1] + d.y * t, p[2] + d.z * t]; };
    const warm = `rgba(255,248,236,${0.22 * clamp(sun.I / 2.2)})`;
    fillPoly([hit([-X, y0, z0]), hit([-X, y1, z0]), hit([-X, y1, z1]), hit([-X, y0, z1])], warm);
    ctx.globalAlpha = 0.5;
    for (let i = 1; i <= 7; i++) { const zz = z0 + (WIN.w * i) / 8; line(hit([-X, y0, zz]), hit([-X, y1, zz]), sh(0xd9d3c4, 0.8), 3); }
    ctx.globalAlpha = 1;
  }
  // Teak frame + slate, the panel's place.
  fillPoly([[-1.9, 0.945, -4.47], [1.9, 0.945, -4.47], [1.9, 2.295, -4.47], [-1.9, 2.295, -4.47]], "#7a5233");
  fillPoly([[-1.83, 1.0, -4.465], [1.83, 1.0, -4.465], [1.83, 2.24, -4.465], [-1.83, 2.24, -4.465]], "#26302c");
  // Benches, far rows first.
  const wood = sh(0x6e3a24), woodTop = sh(0x8a4f33), woodDark = sh(0x4a2617);
  const pairs = [];
  for (const z of BENCH_Z) for (const x of BENCH_X) pairs.push([x, z]);
  pairs.sort((a, b) => a[1] - b[1]);
  for (const [x, z] of pairs) {
    const hw = 1.05;
    for (const k2 of [-1, 0, 1]) { line([x + k2 * 0.99, 0, z - 0.17], [x + k2 * 0.99, 0.72, z - 0.17], woodDark, 3); line([x + k2 * 0.99, 0, z + 0.6], [x + k2 * 0.99, 0.43, z + 0.6], woodDark, 3); }
    fillPoly([[x - hw, 0.43, z + 0.35], [x + hw, 0.43, z + 0.35], [x + hw, 0.47, z + 0.65], [x - hw, 0.47, z + 0.65]], wood);
    fillPoly([[x - hw, 0.77, z - 0.21], [x + hw, 0.77, z - 0.21], [x + hw, 0.71, z + 0.21], [x - hw, 0.71, z + 0.21]], woodTop);
    fillPoly([[x - hw, 0.71, z + 0.21], [x + hw, 0.71, z + 0.21], [x + hw, 0.6, z + 0.21], [x - hw, 0.6, z + 0.21]], woodDark);
  }
  // Fans.
  for (const [fx, fy, fz] of FANS) {
    const c = clipNear([toCam([fx, fy - 0.07, fz])]);
    if (!c.length) continue;
    const [sx, sy] = toScr(c[0]), r = Math.abs(toScr(toCam([fx + 0.7, fy - 0.07, fz]))[0] - sx);
    ctx.fillStyle = "rgba(240,236,226,0.5)"; ctx.beginPath(); ctx.ellipse(sx, sy, r, r * 0.12, 0, 0, 6.28); ctx.fill();
  }
  // Grade + vignette.
  const g = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.65);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, dark ? "rgba(6,8,10,0.62)" : "rgba(40,36,30,0.22)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // The panel's screen rectangle in CSS-independent canvas px.
  const corners = [[-PANEL.bw / 2, PANEL.c.y + PANEL.bh / 2], [PANEL.bw / 2, PANEL.c.y + PANEL.bh / 2], [PANEL.bw / 2, PANEL.c.y - PANEL.bh / 2], [-PANEL.bw / 2, PANEL.c.y - PANEL.bh / 2]].map(([x, y]) => toScr(toCam([x, y, SZ])));
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

// --------------------------------------------- the roadmap's 3D pencil lines ---
// Real meshes reduced to their edges (EdgesGeometry) and drawn as pencil lines,
// dashed construction lines first. Item 0: ruler, protractor, a compass on the
// old slate swinging a pencil arc. Item 1: a phone on the teacher's table.
// Item 2: a laptop, and dotted sync lines between panel, laptop and phone.
const COMPASS = { pivot: new THREE.Vector3(-1.42, 2.08, -4.494), r: 0.22, a0: -128 * DEG, a1: -52 * DEG, leg: 0.27 };
function buildPencilLines() {
  const items = [[], [], []]; // {a, b, role}
  const edges = (geo, m, item, thresh = 20) => {
    const e = new THREE.EdgesGeometry(geo, thresh); geo.dispose();
    const p = e.getAttribute("position"), A = new THREE.Vector3(), B = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 2) {
      A.fromBufferAttribute(p, i).applyMatrix4(m); B.fromBufferAttribute(p, i + 1).applyMatrix4(m);
      items[item].push({ a: A.toArray(), b: B.toArray(), role: 0 });
    }
    e.dispose();
  };
  const guide = (item, a, b, n = 1, role = 1) => { for (let i = 0; i < n; i++) items[item].push({ a: a.map((v, k) => lerp(v, b[k], i / n)), b: a.map((v, k) => lerp(v, b[k], (i + 1) / n)), role }); };
  const curve = (item, pts, n, role) => { const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))); const s = c.getPoints(n); for (let i = 0; i < n; i++) items[item].push({ a: s[i].toArray(), b: s[i + 1].toArray(), role }); };
  // Item 0: a ruler, a protractor and a compass on the old blackboard's place,
  // left of the panel (the wall plane, z ≈ −4.49).
  const WZ = -4.494, rY = 1.2;
  guide(0, [-1.78, rY - 0.03, WZ], [-1.12, rY - 0.03, WZ], 3);
  edges(rbox(0.5, 0.045, 0.004, 0.003), mat(-1.45, rY, WZ), 0);
  for (let i = 0; i <= 20; i++) items[0].push({ a: [-1.68 + i * 0.023, rY + 0.0225, WZ + 0.003], b: [-1.68 + i * 0.023, rY + 0.0225 - (i % 5 ? 0.01 : 0.018), WZ + 0.003], role: 0 });
  const pc0 = [-1.45, 1.36];
  guide(0, [pc0[0] - 0.16, pc0[1], WZ], [pc0[0] + 0.16, pc0[1], WZ], 3);
  const prot = new THREE.CylinderGeometry(0.13, 0.13, 0.004, 28, 1, false, -Math.PI / 2, Math.PI);
  edges(prot, mat(pc0[0], pc0[1], WZ, -Math.PI / 2, 0, 0), 0, 30);
  for (let i = 1; i < 18; i++) { const a = (i / 18) * Math.PI; items[0].push({ a: [pc0[0] + Math.cos(a) * 0.115, pc0[1] + Math.sin(a) * 0.115, WZ + 0.003], b: [pc0[0] + Math.cos(a) * (i % 3 ? 0.124 : 0.104), pc0[1] + Math.sin(a) * (i % 3 ? 0.124 : 0.104), WZ + 0.003], role: 0 }); }
  items[0].push({ a: [pc0[0], pc0[1], WZ + 0.003], b: [pc0[0], pc0[1] + 0.03, WZ + 0.003], role: 0 });
  // The compass at its start angle; role 2 = swings about the pivot.
  const { pivot: P, r, a0, leg } = COMPASS;
  const T0 = new THREE.Vector3(P.x + Math.cos(a0) * r, P.y + Math.sin(a0) * r, P.z);
  const mid = P.clone().add(T0).multiplyScalar(0.5), dir = T0.clone().sub(P).normalize(), perp = new THREE.Vector3(-dir.y, dir.x, 0);
  const H = mid.clone().addScaledVector(perp, Math.sqrt(leg * leg - (r / 2) * (r / 2)));
  const legGeo = (from, to) => { const L = from.distanceTo(to), g = new THREE.CylinderGeometry(0.006, 0.003, L, 6, 1); const m = new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()), new THREE.Vector3(1, 1, 1)); return [g, m]; };
  const c0 = items[0].length;
  for (const [from, to] of [[H, P.clone().add(new THREE.Vector3(0, 0, 0.004))], [H, T0.clone().add(new THREE.Vector3(0, 0, 0.004))]]) { const [g, m] = legGeo(from, to); edges(g, m, 0, 10); }
  edges(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8, 1), new THREE.Matrix4().compose(H.clone().addScaledVector(perp, 0.025), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), perp), new THREE.Vector3(1, 1, 1)), 0, 10);
  for (let i = c0; i < items[0].length; i++) items[0][i].role = 2;
  guide(0, [P.x - 0.02, P.y, P.z + 0.002], [P.x + 0.02, P.y, P.z + 0.002]);
  guide(0, [P.x, P.y - 0.02, P.z + 0.002], [P.x, P.y + 0.02, P.z + 0.002]);
  for (let i = 0; i < 28; i++) { const t0 = lerp(a0, COMPASS.a1, i / 28), t1 = lerp(a0, COMPASS.a1, (i + 1) / 28); items[0].push({ a: [P.x + Math.cos(t0) * r, P.y + Math.sin(t0) * r, P.z + 0.003], b: [P.x + Math.cos(t1) * r, P.y + Math.sin(t1) * r, P.z + 0.003], role: 0 }); }
  // Item 1: a phone standing on the teacher's table.
  const tY = TABLE.h;
  guide(1, [1.6, tY, -3.38], [1.6, tY + 0.24, -3.38], 6);
  edges(rbox(0.075, 0.155, 0.009, 0.009, 2), mat(1.6, tY + 0.092, -3.45, -0.25), 1, 25);
  edges(rbox(0.064, 0.13, 0.001, 0.004, 1), mat(1.6, tY + 0.094, -3.4455, -0.25), 1, 25);
  edges(rbox(0.06, 0.02, 0.06, 0.004), mat(1.6, tY + 0.01, -3.47), 1);
  // Item 2: a laptop and the sync lines.
  edges(rbox(0.32, 0.015, 0.22, 0.006, 2), mat(2.12, tY + 0.0075, -3.66), 2, 25);
  edges(rbox(0.32, 0.21, 0.008, 0.006, 2), mat(2.12, tY + 0.012 + 0.103, -3.77 + 0.02, -0.26), 2, 25);
  const panelR = [PANEL.bw / 2 + 0.005, PANEL.c.y, -4.42], lap = [2.12, tY + 0.13, -3.73], ph = [1.6, tY + 0.12, -3.44];
  curve(2, [panelR, [1.4, 1.6, -4.1], lap], 26, 1);
  curve(2, [lap, [1.86, tY + 0.3, -3.55], ph], 16, 1);
  curve(2, [ph, [1.2, 1.4, -3.9], panelR], 26, 1);
  // Order: guides first, then edges as generated. One instanced quad per segment.
  const A = [], B = [], ords = [];
  items.forEach((list, it) => {
    const sorted = [...list.filter((s) => s.role === 1), ...list.filter((s) => s.role !== 1)];
    sorted.forEach((s, i) => { const o = (i / sorted.length) * 0.9; A.push(...s.a); B.push(...s.b); ords.push(o, it, s.role); });
  });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setAttribute("aCorner", new THREE.Float32BufferAttribute([0, -1, 1, -1, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("aA", new THREE.InstancedBufferAttribute(new Float32Array(A), 3));
  g.setAttribute("aB", new THREE.InstancedBufferAttribute(new Float32Array(B), 3));
  g.setAttribute("aOrd", new THREE.InstancedBufferAttribute(new Float32Array(ords), 3));
  g.instanceCount = ords.length / 3;
  // The arc's own share of item 0's reveal, to drive the compass swing.
  const n0 = items[0].length; // the 28 arc segments come last in item 0
  return { geo: g, arc: [((n0 - 28) / n0) * 0.9, 0.9] };
}

// Clock beats: time, label, Bangla label, chapter, and a key (built once).
const BEATS = Object.fromEntries(Object.entries({
  dawn0: ["06:58", "Before the first bell", "প্রথম ঘণ্টার আগে", "01"],
  lesson: ["08:20", "Physics, Class 9", "পদার্থবিজ্ঞান, নবম শ্রেণি", "02"],
  wiped: ["08:25", "Period 1 ends", "১ম পিরিয়ড শেষ", "02"],
  say: ["08:40", "Period 2, Biology", "২য় পিরিয়ড, জীববিজ্ঞান", "03"],
  next: ["05:50", "Tomorrow", "আগামীকাল", "09"],
  sunrise: ["06:20", "Sunrise", "সূর্যোদয়", "09"],
  again: ["06:58", "Before the first bell", "প্রথম ঘণ্টার আগে", "10"],
}).map(([k, b]) => [k, [...b, k]]));

// ------------------------------------------------------------- the camera ---
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const KEY = {
  // The hero is shot on a long lens from the back bench (≈ 85 mm): the room
  // compresses behind the panel and the panel becomes the subject.
  C0: { eye: V(-0.55, 1.22, 3.3), look: V(0.12, 1.6, -4.43), hfov: 33 },
  C1: { eye: V(-2.55, 1.38, 2.0), look: V(0.05, 1.52, -4.43), hfov: 52 },
  C2: { eye: V(-1.95, 1.42, -1.25), look: V(0.15, 1.58, -4.43), hfov: 60 },
  C2v: { eye: V(-1.1, 1.74, 0.1), look: V(0.05, 1.6, -4.43), hfov: 50 },
  C3: { eye: V(0, 1.05, 0.9), look: V(0, 1.74, -4.45), hfov: 45 },
  // Tomorrow: a wide establishing frame of the blue room, then marks per item.
  C6w: { eye: V(1.2, 1.5, 1.9), look: V(-0.3, 1.45, -4.43), hfov: 60 },
  CA: { eye: V(0, 1.5, -2.2), look: V(0, 1.6, -4.43), hfov: 52 },
  CT: { eye: V(-0.65, 1.56, -3.0), look: V(-1.32, 1.62, -4.47), hfov: 44 },
  CD: { eye: V(0.45, 1.38, -2.3), look: V(1.78, 1.0, -3.6), hfov: 44 },
  C7v: { eye: V(0.15, 1.72, 1.1), look: V(0.0, 1.52, -4.43), hfov: 56 },
  CY: { eye: V(-0.35, 1.4, -0.6), look: V(0.1, 1.6, -4.43), hfov: 40 },
};
const COVER = { eye: new THREE.Vector3(), look: new THREE.Vector3(), hfov: 50 };
const DOLLY_F = 0.44; // the panel's share of the frame width through the dolly-zoom
/** Centripetal Catmull–Rom through keyframes, arc-length sampled per segment. */
class Path {
  constructor(keys, field) {
    this.c = new THREE.CatmullRomCurve3(keys.map((k) => k[field].clone()), false, "centripetal");
    this.n = keys.length; this.tab = [];
    const tmp = new THREE.Vector3(), prev = new THREE.Vector3();
    for (let s = 0; s < this.n - 1; s++) {
      const cum = [0];
      this.c.getPoint(s / (this.n - 1), prev);
      for (let i = 1; i <= 48; i++) { this.c.getPoint((s + i / 48) / (this.n - 1), tmp); cum.push(cum[i - 1] + tmp.distanceTo(prev)); prev.copy(tmp); }
      this.tab.push(cum);
    }
  }
  at(seg, f, out) {
    const cum = this.tab[seg], L = cum[48] * clamp(f);
    let i = 1; while (i < 48 && cum[i] < L) i++;
    const u = (i - 1 + (L - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)) / 48;
    return this.c.getPoint((seg + u) / (this.n - 1), out);
  }
}
const vfovOf = (hfov, aspect) => Math.min(80, (2 * Math.atan(Math.tan((hfov * DEG) / 2) / aspect)) / DEG);
/** Distance at which the screen exactly covers the viewport (× 0.985). */
const coverDist = (hfov, aspect) => {
  const vf = vfovOf(hfov, aspect) * DEG, hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
  return Math.min(PANEL.sw / (2 * Math.tan(hf / 2)), PANEL.sh / (2 * Math.tan(vf / 2))) * 0.985;
};

// ------------------------------------------------------------------ mount ---
export function mount(container, opts = {}) {
  const act = opts.act === "tomorrow" ? "tomorrow" : "dawn";
  const reduce = opts.reduce ?? mm("(prefers-reduced-motion: reduce)");
  let tier = opts.tier ?? detectTier();
  let theme = opts.theme === "light" || opts.theme === "dark" ? opts.theme : mm("(prefers-color-scheme: dark)") ? "dark" : "light";
  const lang = opts.lang === "bn" ? "bn" : "en";
  const shared = opts.shared ?? { strokes: [], audio: null, soundOn: false };
  if (!Array.isArray(shared.strokes)) shared.strokes = [];
  const seam = opts.seam ?? 40, first = !!opts.first, last = !!opts.last;
  const phone = mm("(max-width: 760px)"), coarse = mm("(pointer: coarse)");
  const Lsvh = Math.round((act === "dawn" ? (phone ? 840 : 1000) : (phone ? 560 : 660)) * (opts.pace ?? 1)); // pace: the shell's page-wide length factor
  const prevHeight = container.style.height;
  container.style.height = `${Lsvh}svh`;
  const SS = seam / (Lsvh - 100); // the seam in progress units
  // "Read the source" goes to the public repository unless the shell says otherwise.
  const R = buildDOM(container, { act, lang, reduce, theme, sourceUrl: opts.sourceUrl ?? "https://github.com/Shaitrish/rupok" });
  if (R.writeBtn) R.writeBtn.hidden = !(coarse && act === "dawn");
  const sound = new Sound(shared);
  sound.setKind(theme === "dark" ? "chalk" : "marker");
  const cleanups = [];
  const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); cleanups.push(() => t.removeEventListener(ev, fn, o)); };
  let dead = false, mode = "boot", TL = null, painter = null, isReady = false, dirty = true;

  if (!shared.strokes.length) { try { const s = JSON.parse(ss.get("rupok.v2.visitor") || "[]"); if (Array.isArray(s)) shared.strokes.push(...s); } catch {} }

  const st = {
    p: 0, pu: 0, prevP: -1, inkT: 0, replayT: 0, vReplayT: 0, closeT: 0, logoT: 0, pencilT: 0,
    heroStart: -1, heroDone: reduce, play: null, chip: null, rWipe: null, rReplay: null, rYours: null,
    visitorVer: 0, flip: 0, flipping: false, hover: -1, hoverLift: 0, lifts: [0, 0, 0],
    head: { x: 0, y: 0, tx: 0, ty: 0 }, writeOn: false, beat: "", rest: -1, door: false, seamInShown: false, loader: null,
    lastUpload: 0, lastShadow: 0, lastAmbient: 0, flatKey: "",
  };
  const trig = ScrollTrigger.create({ trigger: container, start: "top top", end: "bottom bottom", onUpdate: (s) => { st.p = s.progress; if (st.chip) { st.chip = null; setSpeedPressed(0); } kick(); } });
  st.p = st.pu = trig.progress || 0;
  if (act === "dawn" && st.p > 0.08) st.heroDone = true;

  // Portrait marks: pulled back and up, hfov 50; the hero on a long lens with the
  // panel across ≈ 88 % of the width, lens-shifted into the top of the frame.
  const PKEY = {};
  for (const [k, v] of Object.entries(KEY)) { const d = v.look.clone().sub(v.eye).normalize(); PKEY[k] = { eye: v.eye.clone().addScaledVector(d, -0.6).add(V(0, 0.25, 0)), look: v.look.clone(), hfov: 50 }; }
  PKEY.C0 = { eye: V(0, 1.5, 0.15), look: V(0, PANEL.c.y, -4.45), hfov: (2 * Math.atan(PANEL.bw / (2 * 4.6 * 0.88))) / DEG };
  PKEY.CA = { eye: V(0, 1.45, -1.7), look: V(0, 1.62, -4.43), hfov: 64 };
  let KK = KEY, paths = null;
  const orient = () => {
    const want = W < H ? PKEY : KEY;
    if (paths && KK === want) return;
    KK = want; const keys = [KK.C0, KK.C1, KK.C2, KK.C2v, KK.C3];
    paths = { eye: new Path(keys, "eye"), look: new Path(keys, "look") };
  };  // ------------------------------------------------------- sizes & flat ---
  let W = 1, H = 1, dpr = 1;
  const dprCap = () => Math.min(window.devicePixelRatio || 1, tier === "low" ? 1.25 : coarse ? 1.5 : 2);
  const flatCtx = R.flat.getContext("2d");
  function sizeFlat() {
    const r = R.stage.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height)); dpr = Math.min(window.devicePixelRatio || 1, 2);
    R.flat.width = Math.round(W * dpr); R.flat.height = Math.round(H * dpr);
    st.flatKey = "";
    orient();
  }
  sizeFlat();
  /** BB on the flat canvas; dawn's door adds the magic pen at the centre. */
  function paintDoor(pen) {
    paintBoard(flatCtx, R.flat.width, R.flat.height, theme);
    if (pen) { flatCtx.setTransform(1, 0, 0, 1, 0, 0); flatCtx.translate(R.flat.width / 2, R.flat.height / 2); flatCtx.scale(1.6 * dpr, 1.6 * dpr); drawPen(flatCtx, 0, 0, palOf(theme), { magic: true, down: true }); flatCtx.setTransform(1, 0, 0, 1, 0, 0); }
  }
  const setFlat = (v) => { R.flat.style.opacity = v ? "1" : "0"; };

  // --------------------------------------------------------- GL objects ---
  let renderer = null, scene, camera, composer = null, bloom = null, grainPass = null, pmrem = null, envRT = null;
  let set = null, screen = null, boardTex = null, glowTex = null, grainTex = null, sun, hemi, panelLight, penLight;
  let shafts = null, dust = null, chalk = null, pencil3d = null, pencilArc = [0, 1];
  const disposables = [];
  const cam = { eye: new THREE.Vector3(), look: new THREE.Vector3(), hfov: 60, init: false, dir: new THREE.Vector3(0, 0, -1) };
  const raycaster = new THREE.Raycaster();
  const dbSize = new THREE.Vector2(), Q_REST = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.PI / 2)), qW = new THREE.Quaternion(), eW = new THREE.Euler(), qSl = new THREE.Quaternion();
  const pcD = new THREE.Vector3(), pcR = new THREE.Vector3(), Y_UP = new THREE.Vector3(0, 1, 0);
  const sunS = {}, sunD = new THREE.Vector3(1, 0, 0), lastSunD = new THREE.Vector3(0, 1, 0), kcol = new THREE.Color(), tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

  /** Piecewise camera track: holds and eased moves between marks, by progress. */
  const trackCam = (p, list) => {
    let i = 0;
    while (i < list.length - 2 && p >= list[i + 1][0]) i++;
    const [p0, A] = list[i], [p1, B] = list[i + 1], f = easeIO(range(p, p0, p1));
    F.eye.lerpVectors(A.eye, B.eye, f); F.look.lerpVectors(A.look, B.look, f); F.hfov = lerp(A.hfov, B.hfov, f);
  };

  // ------------------------------------------------------------ governor ---
  const QKEY = `rupok.v2.q.${MODULE}`;
  const gov = { steps: [1, 0.85, 0.7, 0.55], i: clamp(+(ls.get(QKEY) ?? 0) || 0, 0, 3), samples: [], vs: 1000 / 60, n: 0, slow: 0, quiet: 0, rises: 0, bloomOff: false, partsOff: false, lastWasRender: false, fps: 0 };
  const applyDpr = () => { if (!renderer) return; const d = dprCap() * gov.steps[gov.i]; renderer.setPixelRatio(d); resizeGL(); };
  function govFrame(ms) {
    gov.fps = gov.fps * 0.9 + (1000 / Math.max(1, ms)) * 0.1;
    if (gov.samples.length < 30) { gov.samples.push(ms); if (gov.samples.length === 30) { const s = [...gov.samples].sort((a, b) => a - b); gov.vs = Math.max(4, s[15]); } return; }
    gov.n++; if (ms > gov.vs * 1.5) gov.slow++;
    if (gov.n < 60) return;
    if (gov.slow > 8) {
      if (gov.i < gov.steps.length - 1) { gov.i++; applyDpr(); }
      else if (!gov.bloomOff && bloom) { gov.bloomOff = true; bloom.enabled = false; }
      else if (!gov.partsOff) { gov.partsOff = true; if (dust) dust.visible = false; if (chalk) chalk.visible = false; }
      gov.quiet = 0; ls.set(QKEY, String(gov.i));
    } else if (gov.slow === 0 && ++gov.quiet >= 4 && gov.rises < 2 && gov.i > 0) { gov.i--; gov.rises++; gov.quiet = 0; applyDpr(); ls.set(QKEY, String(gov.i)); }
    gov.n = gov.slow = 0;
  }

  // --------------------------------------------------------------- boot ---
  const boot = async () => {
    const want3d = tier !== "none";
    if (want3d) {
      try {
        renderer = new THREE.WebGLRenderer({ canvas: R.gl, antialias: false, alpha: false, stencil: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
        const gl = renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
        const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        if (/swiftshader|llvmpipe|software|basic render/i.test(String(name))) throw new Error("software GL");
      } catch { renderer?.dispose(); renderer?.forceContextLoss?.(); renderer = null; }
    }
    // Loader first (dawn, first, not seen this session).
    const seen = ss.get("rupok.v2.seen") === "1";
    if (act === "dawn" && first && !seen) startLoader();
    else if (act === "dawn") { setFlat(false); if (!renderer) st.heroStart = performance.now() - 2400; }
    else if (!first) { // tomorrow opens on the door: BB until its camera has rendered the cover pose
      R.flat.style.transition = "none"; paintDoor(false); setFlat(true); st.seamInShown = true;
      requestAnimationFrame(() => { R.flat.style.transition = ""; });
    } else setFlat(false);
    await loadFonts();
    if (dead) return;
    measureCopy(); // the copy's real size, now that its fonts are in
    TL = buildTimelines(lang);
    const [pw, ph] = tier === "high" ? [1600, 900] : tier === "low" ? [800, 450] : [1200, 675];
    painter = new Painter(renderer ? pw : 1200, renderer ? ph : 675, TL);
    if (renderer) {
      try { await bootGL(); } catch (e) { console.warn("[classroom] WebGL setup failed, using 2D", e); teardownGL(); }
    }
    if (dead) return;
    if (!renderer) enter2D();
    ready();
  };

  async function bootGL() {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = theme === "dark" ? 0.66 : 1.0;
    renderer.shadowMap.enabled = tier !== "low";
    renderer.shadowMap.type = THREE.PCFShadowMap; // r187 folds PCFSoft into PCF (with radius)
    renderer.shadowMap.autoUpdate = false;
    renderer.setPixelRatio(dprCap() * gov.steps[gov.i]);
    on(R.gl, "webglcontextlost", (e) => { e.preventDefault(); teardownGL(); enter2D(); });
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(50, 1, 0.03, 40);
    scene.fog = null; // a 9 m room shows no fog; depth comes from light and the long lens
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()); // asked now: later it would block on the queued GPU work
    pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    envRT = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose?.();
    scene.environment = envRT.texture;
    set = await buildSet(null, tier, disposables);
    if (dead) return;
    scene.add(set.root);
    // Lights: one shadow-casting sun, a hemisphere fill, the screen's glow, the pen tip.
    sun = new THREE.DirectionalLight(0xffffff, 0);
    sun.castShadow = tier !== "low";
    const sm = tier === "high" ? 2048 : 1024;
    sun.shadow.mapSize.set(sm, sm); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = tier === "high" ? 1.5 : 2.5;
    sun.target.position.set(0, 1, -0.5);
    scene.add(sun, sun.target);
    hemi = new THREE.HemisphereLight(0xffffff, 0x5e5a52, 0.32); scene.add(hemi);
    // The screen lights the room as a real panel does: an area light the size of
    // the glass, which (by construction) cannot reflect in its own glass.
    RectAreaLightUniformsLib.init();
    panelLight = new THREE.RectAreaLight(0xdfe6ee, 0, PANEL.sw, PANEL.sh);
    panelLight.position.set(0, PANEL.c.y, SZ + 0.004); panelLight.lookAt(0, PANEL.c.y, 5); scene.add(panelLight);
    penLight = new THREE.PointLight(0x3ee6b0, 0, 0.6, 2); penLight.position.set(0, 1.62, SZ + 0.05); scene.add(penLight);
    // The screen.
    // Mipmapped and anisotropic: the writing stays clean when the panel is seen
    // small or at an angle (the side marks), not stair-stepped.
    boardTex = new THREE.CanvasTexture(painter.c); boardTex.colorSpace = THREE.SRGBColorSpace; boardTex.generateMipmaps = true; boardTex.minFilter = THREE.LinearMipmapLinearFilter; boardTex.anisotropy = aniso;
    glowTex = new THREE.CanvasTexture(painter.glow); glowTex.colorSpace = THREE.SRGBColorSpace; glowTex.generateMipmaps = false; glowTex.minFilter = THREE.LinearFilter;
    const gc = mkCanvas(256, 256); await pixels(gc, (x, y, o) => { const h = Math.imul((x * 73856093) ^ (y * 19349663), 0x85ebca6b) >>> 0; o[0] = o[1] = o[2] = (h % 1000) / 1000 * 255; o[3] = 255; });
    if (dead || !renderer) return;
    grainTex = texFrom(gc, { srgb: false, repeat: true, mip: true });
    disposables.push(boardTex, glowTex, grainTex);
    const sMat = screenMaterial(boardTex, glowTex, grainTex, tier === "low");
    screen = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.sw, PANEL.sh), sMat);
    screen.position.set(0, PANEL.c.y, SZ); screen.receiveShadow = false;
    scene.add(screen); disposables.push(screen.geometry, sMat);
    sMat.userData.U.uChalk.value = theme === "dark" ? 1 : 0;
    // Light shafts, ambient dust (inside the shafts only), analytic chalk dust.
    const cookieTex = texFrom(set.textures.cookieC, { srgb: false, mip: true });
    disposables.push(cookieTex);
    shafts = new THREE.Mesh(shaftGeometry(), shaftMaterial(cookieTex, { high: 10, mid: 6, low: 4 }[tier] ?? 6));
    shafts.frustumCulled = false; shafts.renderOrder = 5; scene.add(shafts); disposables.push(shafts.geometry, shafts.material);
    const nd = phone ? Math.round({ high: 6000, mid: 2000, low: 0 }[tier] / 3) : { high: 6000, mid: 2000, low: 0 }[tier];
    if (nd > 0) { dust = new THREE.Points(dustGeometry(nd), dustMaterial(cookieTex)); dust.frustumCulled = false; dust.renderOrder = 6; scene.add(dust); disposables.push(dust.geometry, dust.material); }
    if (act === "dawn") {
      const nc = { high: 60000, mid: 20000, low: 0 }[tier] / (phone ? 3 : 1);
      if (nc > 0) {
        const smp = sampleChalk(TL.lesson, Math.round(nc));
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(smp.n * 3), 3));
        g.setAttribute("aInk", new THREE.BufferAttribute(smp.ink, 2));
        g.setAttribute("aD", new THREE.BufferAttribute(smp.data, 4));
        chalk = new THREE.Points(g, chalkMaterial()); chalk.frustumCulled = false; chalk.renderOrder = 7; chalk.visible = false;
        scene.add(chalk); disposables.push(g, chalk.material);
        setChalkColours();
      }
    } else {
      const pl = buildPencilLines();
      pencilArc = pl.arc;
      pencil3d = new THREE.Mesh(pl.geo, pencilMaterial()); pencil3d.frustumCulled = false; pencil3d.renderOrder = 8;
      pencil3d.material.uniforms.uPivot.value.copy(COMPASS.pivot);
      scene.add(pencil3d); disposables.push(pl.geo, pencil3d.material);
    }
    // Post: HDR target, bloom on what is brighter than 1, output, grain + vignette.
    if (tier === "high" || tier === "mid") {
      const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: tier === "high" ? 4 : 0 });
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.55, tier === "high" ? 1.6 : 1.4);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      grainPass = new ShaderPass(GrainShader);
      composer.addPass(grainPass);
      if (gov.i >= 3 && gov.rises === 0 && ls.get(QKEY) === "3") { /* settled low last time: keep bloom */ }
    }
    await gpuDone(renderer.getContext()); // the reflections above: sizing and compiling would block on them
    if (dead || !renderer) return;
    resizeGL();
    // First frame: compute (no draw, so nothing compiles synchronously), compile
    // in parallel, upload, render, then fade in.
    mode = "gl";
    computeAndApply(performance.now(), 0, true, true);
    // Compile for the target the room is drawn into (three picks the shader variant from it),
    // in parallel and before the first draw, so that no draw compiles on the main thread.
    const compile = (what = scene) => {
      if (composer) renderer.setRenderTarget(composer.readBuffer);
      const done = renderer.compileAsync(what, camera);
      renderer.setRenderTarget(null);
      return done;
    };
    const glow = new THREE.Scene(), quad = new THREE.PlaneGeometry();
    quad.deleteAttribute("normal"); // as the passes' own triangle: normals would be another variant
    if (bloom) for (const m of [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial]) glow.add(new THREE.Mesh(quad, m));
    await Promise.all([compile(), compile(glow)]);
    if (dead || !renderer) return;
    // Upload the room's textures, and let the GPU catch up without holding the main thread.
    for (const m of Object.values(set.M)) for (const t of [m.map, m.roughnessMap, m.alphaMap, m.bumpMap]) if (t) renderer.initTexture(t);
    await gpuDone(renderer.getContext());
    if (dead || !renderer) return;
    // The glass reflects this room, not a studio: render the room once from in
    // front of the panel (screen and air hidden) and give it to the screen only.
    if (tier !== "low" && !DBG.has("noenv")) {
      try {
        const crt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
        const cc = new THREE.CubeCamera(0.05, 20, crt);
        cc.position.set(0, 1.6, -3.2);
        const hid = [screen, shafts, dust, chalk, pencil3d].filter(Boolean).map((o) => [o, o.visible]);
        hid.forEach(([o]) => (o.visible = false));
        cc.update(renderer, scene);
        hid.forEach(([o, v]) => (o.visible = v));
        const env = pmrem.fromCubemap(crt.texture);
        crt.dispose(); disposables.push(env);
        screen.material.envMap = env.texture; screen.material.needsUpdate = true;
        if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
      } catch (e) { console.warn("[classroom] screen env", e); }
    }
    await compile(); // the glass, with its reflection
    if (dead || !renderer) return;
    for (const t of [boardTex, glowTex, set.M.floor.map, set.M.wall.map, set.M.desk.map]) if (t) renderer.initTexture(t);
    renderFrame();
  }

  function resizeGL() {
    if (!renderer || !camera) return; // the ResizeObserver can fire while boot is still loading fonts
    renderer.setSize(W, H, false);
    composer?.setPixelRatio?.(renderer.getPixelRatio());
    composer?.setSize(W, H); // passes get W·dpr × H·dpr; the bloom halves it itself
    if (grainPass) grainPass.uniforms.uRes.value.set(W * renderer.getPixelRatio(), H * renderer.getPixelRatio());
    camera.aspect = W / H; camera.updateProjectionMatrix();
    camera.userData.sx = NaN; // the lens shift is re-applied by the next placeCamera
    dirty = true;
  }

  function teardownGL() {
    if (!renderer) return;
    for (const d of disposables) d?.dispose?.();
    disposables.length = 0;
    envRT?.dispose(); pmrem?.dispose();
    if (composer) { for (const ps of composer.passes) ps.dispose?.(); composer.dispose(); }
    renderer.dispose(); renderer.forceContextLoss?.();
    renderer = composer = bloom = grainPass = null; scene = null; set = null; dust = chalk = shafts = pencil3d = null;
    screen = boardTex = glowTex = grainTex = null; pmrem = envRT = null;
    screen = boardTex = glowTex = grainTex = null; pmrem = envRT = null;
    R.gl.classList.remove("on"); R.gl.style.display = "none";
  }

  function enter2D() {
    mode = "2d";
    R.gl.style.display = "none";
    R.l2d.classList.add("on");
    if (painter && !R.p2d.contains(painter.c)) R.p2d.insertBefore(painter.c, R.p2d.querySelector(".sheen"));
    layout2D();
  }
  let panel2D = { x: 0, y: 0, w: 1, h: 1 };
  const cam2D = new THREE.PerspectiveCamera(50, 1, 0.03, 40);
  function layout2D() {
    const pc = R.poster, aspect = W / H;
    pc.width = Math.round(W * 1.04 * Math.min(dpr, 1.5)); pc.height = Math.round(H * 1.04 * Math.min(dpr, 1.5));
    const K = act === "dawn" ? KEY.C0 : KEY.C6w;
    cam2D.aspect = aspect; cam2D.fov = vfovOf(aspect < 1 ? 50 : K.hfov, aspect);
    cam2D.position.copy(K.eye); if (aspect < 1) { tmpV.copy(K.look).sub(K.eye).normalize(); cam2D.position.addScaledVector(tmpV, -0.6).y += 0.25; }
    cam2D.lookAt(K.look); cam2D.updateMatrixWorld(); cam2D.updateProjectionMatrix();
    const ls2 = lensShift(1, aspect, { x: 0, y: 0 });
    applyLens(cam2D, ls2.x, ls2.y);
    sunAt(act === "dawn" ? hm(6, 58) : hm(5, 50), sunS);
    const r = paintClassroom2D(pc.getContext("2d"), pc.width, pc.height, cam2D, theme, sunS);
    const k = (W * 1.04) / pc.width, ox = -W * 0.02, oy = -H * 0.02;
    let x = r.x * k + ox, y = r.y * k + oy, w = r.w * k, h = r.h * k;
    const ar = h / w, cx0 = x + w / 2, cy0 = y + h / 2;
    // Readable on small screens, and never under the copy column: right of it on
    // landscape, above it on portrait.
    const land = aspect >= 1.15, port = aspect < 0.9;
    const cR = lens.copyRight * W + 24, cT = lens.copyTop * H - 16;
    let maxW = W - 32;
    if (land) maxW = Math.min(maxW, W - 16 - cR);
    if (port) maxW = Math.min(maxW, (cT - 16) / ar);
    const nw = clamp(Math.max(w, Math.min(560, maxW)), 120, Math.max(120, maxW));
    w = nw; h = nw * ar;
    let cx = cx0, cy = cy0;
    if (land) cx = clamp(cx, cR + w / 2, W - 16 - w / 2);
    if (port) cy = clamp(Math.min(cy, cT / 2), 16 + h / 2, Math.max(16 + h / 2, cT - h / 2));
    panel2D = { x: cx - w / 2, y: cy - h / 2, w, h };
    Object.assign(R.p2d.style, { left: `${panel2D.x}px`, top: `${panel2D.y}px`, width: `${panel2D.w}px`, height: `${panel2D.h}px` });
  }

  // ------------------------------------------------------------- loader ---
  function startLoader() {
    st.loader = { t0: performance.now(), ready: false, out: -1, done: false, x: 0.5, y: 0.5 };
    setFlat(true);
    R.flat.style.transition = "none";
    // The headline and its buttons are plain HTML: readable and clickable while the room is built.
    // The mark sits in the space they leave: right of them, or above them on a tall screen.
    if (st.p < 0.1) {
      R.caps.hero.classList.add("on"); capsOn.add("hero");
      measureCopy();
      if (W / H >= 1.25) st.loader.x = (1 + lens.copyRight) / 2; else st.loader.y = lens.copyTop / 2;
    }
  }
  function drawLoader(now) {
    const L = st.loader, g = flatCtx, w = R.flat.width, h = R.flat.height;
    const t = now - L.t0;
    if (reduce) { // the mark for 300 ms, then a crossfade
      if (!L.drawn) { paintMark(g, w, h, 0, 0, 1); L.drawn = true; }
      if (L.ready && t > 300) finishLoader(now, true);
      return;
    }
    let inP, scale = 1;
    if (L.out < 0) {
      // The mint half slides into place; held at 85 % (breathing) until the room is ready.
      if (!L.ready) { inP = 0.85 * easeOut(Math.min(1, t / 1000)); L.held = inP; }
      else { L.readyAt ??= now; inP = (L.held ?? 0) + (1 - (L.held ?? 0)) * easeOut(Math.min(1, (now - L.readyAt) / 220)); }
      if (!L.ready && t > 1200) scale = 1 + 0.02 * (0.5 - 0.5 * Math.cos(((t - 1200) / 1600) * Math.PI * 2));
      paintMark(g, w, h, (1 - inP) * 22, 0, scale);
      if (L.ready && t > 300 && inP >= 0.999) L.out = now;
      R.flat.style.clipPath = "none";
      return;
    }
    const q = expoIO(clamp((now - L.out) / 560));
    const k = q * 2, poly = k <= 1
      ? [[k * W, 0], [W, 0], [W, H], [0, H], [0, k * H]]
      : [[W, (k - 1) * H], [W, H], [(k - 1) * W, H], [(k - 1) * W, H], [(k - 1) * W, H]];
    R.flat.style.clipPath = `polygon(${poly.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`;
    paintMark(g, w, h, 0, q * Math.hypot(w, h) * 0.5, 1);
    if (q >= 1) finishLoader(now);
  }
  function paintMark(g, w, h, inOff, outOff, scale) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = theme === "dark" ? "#0e1012" : "#f7f6f2"; g.fillRect(0, 0, w, h);
    const s = (Math.min(w, h) / 64) * 0.16 * scale, pal = palOf(theme);
    g.translate(w * st.loader.x - 32 * s, h * st.loader.y - 32 * s); g.scale(s, s);
    g.lineJoin = "round"; g.lineWidth = 4;
    g.fillStyle = g.strokeStyle = theme === "dark" ? "#eef0f2" : "#15181b";
    const dark = new Path2D("M12 18A6 6 0 0 1 18 12H44L12 44Z"), mint = new Path2D("M52 20V46A6 6 0 0 1 46 52H20Z");
    g.fill(dark); g.stroke(dark);
    g.translate(inOff + outOff / s / Math.SQRT2, inOff + outOff / s / Math.SQRT2);
    g.fillStyle = g.strokeStyle = pal.mint; g.fill(mint); g.stroke(mint);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  let loaderTimer = 0;
  function finishLoader(now, fade = false) {
    st.loader.done = true; st.loader = null;
    if (fade) { // reduce: a 300 ms crossfade from the mark to the room
      R.flat.style.transition = "opacity .3s linear"; setFlat(false);
      loaderTimer = setTimeout(() => { if (!dead) R.flat.style.transition = ""; }, 340);
    } else { // the wipe already hid it: hide it at once, then drop the clip
      R.flat.style.transition = "none"; setFlat(false);
      R.flat.style.clipPath = "";
      flatCtx.setTransform(1, 0, 0, 1, 0, 0); flatCtx.clearRect(0, 0, R.flat.width, R.flat.height);
      requestAnimationFrame(() => { if (!dead) R.flat.style.transition = ""; });
    }
    ss.set("rupok.v2.seen", "1");
    if (st.heroStart < 0 && !st.heroDone) st.heroStart = now;
  }

  // ------------------------------------------------------------- ready ---
  function ready() {
    isReady = true;
    if (mode === "gl") R.gl.classList.add("on");
    if (st.loader) st.loader.ready = true;
    else if (act === "dawn" && st.heroStart < 0 && !st.heroDone) st.heroStart = performance.now();
    opts.onReady?.();
    window.dispatchEvent(new CustomEvent("rupok:ready", { detail: { module: MODULE, act } }));
    if (R.dbg) R.dbg.textContent = mode;
    sync();
  }

  // ------------------------------------------------------------ the loop ---
  let running = false, inView = false;
  const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; sync(); }, { threshold: 0 });
  io.observe(R.stage);
  on(document, "visibilitychange", () => sync());
  function sync() {
    const want = !dead && (inView || st.loader) && document.visibilityState === "visible" && (isReady || st.loader);
    if (want && !running) { gsap.ticker.add(tick); running = true; dirty = true; gov.lastWasRender = false; }
    else if (!want && running) { gsap.ticker.remove(tick); running = false; sound.silence(); }
  }
  function kick() { dirty = true; }
  function tick(time, deltaMs) {
    if (dead) return;
    const now = performance.now(), dt = Math.min(0.05, Math.max(0.001, deltaMs / 1000));
    if (st.loader) drawLoader(now);
    if (!isReady || !TL) return;
    const rendered = computeAndApply(now, dt, false);
    if (rendered && gov.lastWasRender && mode === "gl") govFrame(deltaMs);
    gov.lastWasRender = rendered;
    if (R.dbg && mode === "gl" && renderer) R.dbg.textContent = `${gov.fps.toFixed(0)} fps · dpr ${renderer.getPixelRatio().toFixed(2)} (step ${gov.i})\ncalls ${renderer.info.render.calls} · tris ${renderer.info.render.triangles}\np ${st.p.toFixed(3)} · ${st.beat}`;
  }

  // ----------------------------------------------------- frame computation ---
  const capInk = (cur, target, dtms, rate = 4) => cur + clamp(target - cur, -rate * dtms, rate * dtms);
  const panelWorld = (x, y, out) => out.set((x / IW - 0.5) * PANEL.sw, PANEL.c.y + (0.5 - y / IH) * PANEL.sh, SZ);
  // One board-state object, reset every frame (no allocation in the tick).
  const S_DEFAULT = { tbar: 0, cover: false, coverPen: 0, promptType: 1, promptTime: 0, penGlow: 1, heroOn: false, heroT: 0, slide: 0, bezelLine: -1, lessonT: -1, wipe: 0, replayT: -1, haze: 0, chalkTip: false, prompt: 0, centerPen: 0, pencilT: -1, pencilAlpha: 1, hover: null, hoverLift: 0, replayVisitor: -1, closeT: -1, logoT: -1 };
  const S_ = {};
  const baseS = () => { Object.assign(S_, S_DEFAULT); S_.theme = st.flip > 0.5 && st.flipping ? st.flipTo : theme; S_.visitor = shared.strokes; S_.flat2dDuster = mode === "2d"; return S_; };
  const F = { eye: new THREE.Vector3(), look: new THREE.Vector3(), hfov: 60, snap: false, rest: 0, min: 418, fan: 0, S: null, chalk: { air: 0, land: -1, landing: 0, vis: 0 }, duster: 0, wipeSt: null, caps: new Set(), scrim: null, pins: {}, reflect: 1, grain: 1, expoMix: 0, whoosh: 0, pencil: [0, 0, 0], pencilFade: 1, swing: 0, seamOut: 0, seamIn: false, beat: null, breathe: false };
  const setKey = (k) => { F.eye.copy(k.eye); F.look.copy(k.look); F.hfov = k.hfov; };
  // Pins are persistent records: a frame switches them on or off and moves them.
  const pin = (name, on, x, y, z, anchor = "c") => { const P = (F.pins[name] ??= {}); P.on = on; P.x = x; P.y = y; P.z = z; P.anchor = anchor; };
  const pinsOff = () => { for (const k in F.pins) F.pins[k].on = false; };
  const BELLS = [0.12, 0.42];

  function dawnFrame(now, dt) {
    const p = st.p, pu = st.pu, dtms = dt * 1000, Lh = TL.hero.t, Ll = TL.lesson.t;
    const pd = 1 - SS - 0.012; // the dive ends here; the seam starts at 1 − SS
    F.snap = false; F.caps.clear(); pinsOff(); F.breathe = false;
    // Hero clock (time-driven, plays once).
    let heroT = 0, wakeF = 0, line = -1;
    if (st.heroDone) { heroT = Lh + 2200; wakeF = 1; }
    else if (st.heroStart >= 0) {
      const e = now - st.heroStart;
      line = (e - 400) / 600; wakeF = sstep(800, 1150, e); heroT = clamp(e - 1150, 0, Lh + 2200);
      if (heroT >= Lh + 2200) st.heroDone = true;
    }
    if (st.play != null) { heroT = clamp(now - st.play, 0, Lh + 400); wakeF = 1; if (heroT >= Lh + 400) st.play = null; }
    // Story time, fans, bells.
    F.min = p < 0.08 ? hm(6, 58) : p < 0.2 ? lerp(hm(6, 58), hm(7, 40), range(p, 0.08, 0.2)) : p < 0.42 ? lerp(hm(7, 40), hm(8, 20), range(p, 0.2, 0.42)) : p < 0.7 ? lerp(hm(8, 20), hm(8, 25), range(p, 0.42, 0.45)) : lerp(hm(8, 25), hm(8, 40), range(p, 0.7, 0.74));
    F.fan = 4.2 * sstep(0.1, 0.2, p);
    if (st.prevP >= 0) { for (const b of BELLS) if (st.prevP < b && p >= b) sound.bell(); }
    // Camera: a pure function of the damped scroll, always exactly on its path.
    let rest = 0;
    const pc = pu, df = W / H < 1 ? 0.86 : DOLLY_F, dollyH = (z) => (2 * Math.atan(PANEL.bw / (2 * (z - PANEL.c.z) * df))) / DEG;
    if (pc < 0.08) { setKey(KK.C0); F.breathe = true; rest = 0; }
    else if (pc < 0.2) { const f = easeIO(range(pc, 0.08, 0.2)); paths.eye.at(0, f, F.eye); paths.look.at(0, f, F.look); F.hfov = lerp(KK.C0.hfov, KK.C1.hfov, f); rest = 0; }
    else if (pc < 0.42) { const f = easeIO(range(pc, 0.2, 0.42)); paths.eye.at(1, f, F.eye); paths.look.at(1, f, F.look); F.hfov = lerp(KK.C1.hfov, KK.C2.hfov, f); rest = 1; }
    else if (pc < 0.72) {
      setKey(KK.C2);
      const push = 0.18 * sstep(0.42, 0.5, pc) * (1 - sstep(0.64, 0.72, pc));
      tmpV.copy(F.look).sub(F.eye).normalize(); F.eye.addScaledVector(tmpV, push); rest = 1;
    } else if (pc < 0.8) {
      const f = easeIO(range(pc, 0.72, 0.8));
      const seg = f < 0.5 ? 2 : 3, ff = f < 0.5 ? f * 2 : (f - 0.5) * 2;
      paths.eye.at(seg, ff, F.eye); paths.look.at(seg, ff, F.look);
      F.hfov = f < 0.5 ? lerp(KK.C2.hfov, KK.C2v.hfov, ff) : lerp(KK.C2v.hfov, dollyH(KK.C3.eye.z), ff); rest = 2;
    } else if (pc < 0.9) { // dolly-zoom at seated eye level: the panel keeps its width,
      // the desks of rows 1–2 sweep outward at the bottom and the fans stretch overhead
      const f = easeIO(range(pc, 0.8, 0.9));
      F.eye.set(0, 1.05, lerp(0.9, -1.4, f)); F.look.copy(PANEL.c);
      F.hfov = dollyH(F.eye.z); rest = 2;
    } else {
      const f = easeIO(range(pc, 0.9, pd)), hf = lerp(dollyH(-1.4), 50, f), dc = coverDist(50, W / H);
      F.eye.set(0, lerp(1.05, PANEL.c.y, easeOut(f)), lerp(-1.4, SZ + dc, f)); F.look.set(0, PANEL.c.y, SZ - 1); F.look.y = lerp(PANEL.c.y, PANEL.c.y, f); F.hfov = hf; rest = 3;
      if (f < 1) { F.look.lerpVectors(PANEL.c, tmpV2.set(0, PANEL.c.y, SZ - 1), f); }
    }
    F.tiltUp += W >= H ? 0.08 * sstep(0.78, 0.84, pc) * (1 - sstep(0.895, 0.93, pc)) : 0;
    // From the dolly-zoom on, the camera is set from the path every frame.
    F.snap = pc >= 0.8 || p >= 1 - SS;
    F.rest = rest;
    F.reflect = 1 - sstep(0.915, pd, p); F.grain = F.reflect; F.expoMix = 1 - F.reflect;
    if (reduce) { // rest poses only: C0, C2, C3, then the door
      if (p < 0.2) setKey(KK.C0); else if (p < 0.72) setKey(KK.C2); else if (p < pd) setKey(KK.C3);
      F.rest = p < 0.2 ? 0 : p < 0.72 ? 1 : p < pd ? 2 : 3; F.breathe = false;
      F.reflect = F.grain = p >= pd ? 0 : 1; F.expoMix = 1 - F.reflect;
    }
    F.whoosh = p > 0.8 && p < pd ? range(p, 0.8, pd) : 0;
    // The board.
    const S = baseS();
    if (p >= pd) { S.cover = true; S.coverPen = coverPenK(); }
    else {
      if (p < 0.2) {
        // The page turn plays in time (450 ms) once p crosses 0.1, so nobody can
        // park on a half-cut word; scrolling back turns it back.
        st.slideLin = reduce ? (p >= 0.1 ? 1 : 0) : clamp((st.slideLin ?? 0) + (p >= 0.1 ? 1 : -1) * (dtms / 450));
        S.heroOn = true; S.heroT = heroT; S.slide = easeIO(st.slideLin); S.bezelLine = line;
      }
      if (p >= 0.2 && p < 0.72) {
        const kept = st.rReplay != null; // reduce-mode Replay button only
        st.inkT = capInk(st.inkT, p < 0.42 ? range(p, 0.2, 0.4) * Ll : Ll, dtms, 10);
        if (reduce && p >= 0.2) st.inkT = Ll;
        if (!kept) {
          S.lessonT = st.inkT > 0.5 ? st.inkT : -1; S.chalkTip = p < 0.42;
          let w = p >= 0.64 ? range(pu, 0.64, 0.71) : 0;
          if (reduce) w = st.rWipe != null ? clamp((now - st.rWipe) / 420) : 0;
          S.wipe = w; F.wipeSt = w > 0 ? wipeAt(w) : null;
        } else {
          let target = range(p, 0.6, 0.7) * Ll;
          if (st.chip) target = Math.min(Ll, (now - st.chip.t0) * st.chip.speed);
          if (reduce) target = st.rReplay != null ? Math.min(Ll, now - st.rReplay) : Ll;
          st.replayT = st.chip || reduce ? target : capInk(st.replayT, target, dtms);
          S.replayT = st.replayT; S.haze = 1 - st.replayT / Ll;
          if (reduce && st.rReplay != null && st.replayT >= Ll) st.rReplay = null;
        }
      } else if (p < 0.2) { st.inkT = 0; }
      if (p >= 0.72) {
        S.prompt = sstep(0.73, 0.76, p) * (1 - sstep(0.9, 0.925, p));
        if (S.prompt > 0) { st.promptT0 ??= now; S.promptType = reduce ? 1 : clamp((now - st.promptT0) / 900); S.promptTime = reduce ? 0 : Math.round((now - st.promptT0) / 33) * 0.033; }
        else st.promptT0 = null;
        const dv = range(p, 0.9, pd);
        S.centerPen = sstep(0.855, 0.875, p);
        if (dv > 0) S.coverPen = lerp(1.6 * (painter.s), coverPenK(), dv);
        S.penGlow = 1 - sstep(0.94, 1, dv);
      }
    }
    // The toolbar comes on with the panel, steps aside for the page turn's pages bar, and fades on the dive.
    S.tbar = S.cover ? 0 : clamp(wakeF) * F.reflect * (S.slide > 0 && S.slide < 1 ? 1 - Math.sin(S.slide * Math.PI) : 1);
    F.S = S;
    // Chalk dust: a pure function of the (damped) scroll.
    const W0 = 3.0, airMax = 4.6;
    const kept = false; // no dust replay: the wipe is only the cut to the next period
    F.chalk.air = pu < 0.64 ? 0 : range(pu, 0.64, 0.71) * W0;
    F.chalk.landing = kept ? 1 : 0; F.chalk.land = st.replayT;
    F.chalk.vis = !reduce && p >= 0.63 && p < 0.74 && (st.lessonDone || kept) ? 1 : 0; // no dust before the lesson is whole
    // The duster: picked up from the ledge, three passes, put back.
    F.duster = reduce ? 0 : Math.min(sstep(0.62, 0.645, pu), 1 - sstep(0.71, 0.73, pu));
    if (!F.wipeSt && F.duster > 0) F.wipeSt = wipeAt(pu < 0.68 ? 0 : 1);
    // Copy.
    const heroOn = p < 0.1;
    if (heroOn) F.caps.add("hero");
    if (heroT >= Lh && p < 0.08 && !st.loader) F.caps.add("backrow");
    if (p >= 0.27 && p < 0.42) F.caps.add("lesson");
    if (p >= 0.43 && p < 0.63 && !(reduce && st.rReplay != null)) F.caps.add("wiped");
    if (reduce && p >= 0.43 && p < 0.72 && st.rReplay != null) F.caps.add("kept");
    if (p >= 0.73 && p < 0.84) F.caps.add("say");
    F.scrim = heroOn ? "l" : F.caps.has("say") ? "l" : F.caps.size ? "r" : null;
    pin("hint", heroT >= Lh + 2000 && p < 0.08 && !st.loader, 0, PANEL.c.y - PANEL.bh / 2 - 0.09, SZ, "c");
    pin("speeds", false, -PANEL.bw / 2, PANEL.c.y - PANEL.bh / 2, SZ, "tl");
    R.prompt.classList.toggle("on", p >= 0.9);
    // Clock beats.
    F.beat = p < 0.2 ? BEATS.dawn0 : p < 0.42 ? BEATS.lesson : p < 0.72 ? BEATS.wiped : BEATS.say;
    F.seamOut = !last ? range(p, 1 - SS, 1) : 0;
    F.seamIn = false;
    F.wake = wakeF;
  }

  // Chips and captions follow what is actually drawn (≥ 70 % of an item), not
  // the scroll: the pencil can lag the scroll, and a label never names an empty board.
  const drawnItem = (i, p, ranges) => reduce ? p >= 0.18 : i < 5 ? st.pencilT >= lerp(ranges[i][0], ranges[i][1], 0.7) : F.pencil[i - 5] >= 0.7;
  const tmrTrack = { kk: null, p0: -1, list: null };
  function tomorrowFrame(now, dt) {
    const p = st.p, dtms = dt * 1000, ranges = TL.pencilRanges, IT = 0.38 / 8, p0 = Math.max(SS, 0.07) ;
    F.snap = false; F.caps.clear(); pinsOff(); F.breathe = false; F.wipeSt = null; F.duster = 0;
    F.min = p < 0.18 ? hm(5, 50) : p < 0.56 ? lerp(hm(5, 50), hm(6, 20), range(p, 0.18, 0.56)) : p < 0.7 ? lerp(hm(6, 20), hm(6, 58), range(p, 0.56, 0.7)) : hm(6, 58);
    F.fan = 0;
    // Camera: out of the panel to a wide frame of the blue room, in to the
    // board for the panel items, over to the tools, to the table, then home to
    // the opening frame; closer for "your strokes"; the close on the long lens.
    const dc = coverDist(50, W / H), pc = st.pu;
    if (p <= (first ? -1 : SS)) { F.eye.set(0, PANEL.c.y, SZ + dc); F.look.set(0, PANEL.c.y, SZ - 1); F.hfov = 50; F.snap = true; F.rest = 3; }
    else {
      COVER.eye.set(0, PANEL.c.y, SZ + dc); COVER.look.set(0, PANEL.c.y, SZ - 1);
      if (tmrTrack.kk !== KK || tmrTrack.p0 !== p0) { // built once per orientation (the marks are shared objects)
        const a5 = 0.18 + 5 * IT, a6 = 0.18 + 6 * IT;
        tmrTrack.kk = KK; tmrTrack.p0 = p0;
        tmrTrack.list = [[p0, COVER], [0.135, KK.C6w], [0.15, KK.C6w], [0.19, KK.CA], [a5 - 0.004, KK.CA], [a5 + IT * 0.35, KK.CT], [a6 - 0.004, KK.CT], [a6 + IT * 0.35, KK.CD], [0.56, KK.CD], [0.64, KK.C7v], [0.7, KK.C0], [0.735, KK.CY], [0.835, KK.CY], [0.885, KK.C0], [1.01, KK.C0]];
      }
      trackCam(pc, tmrTrack.list);
      F.rest = pc < 0.56 ? 0 : 1;
      F.breathe = pc >= 0.885;
      F.snap = pc < p0 + 0.02;
    }
    F.reflect = first ? 1 : sstep(SS, SS + 0.05, p); F.grain = F.reflect; F.expoMix = 1 - F.reflect; F.whoosh = 0;
    if (reduce && (first || p > SS)) { setKey(p < 0.56 ? KK.CA : KK.C0); F.rest = p < 0.56 ? 0 : 1; F.breathe = false; F.reflect = F.grain = 1; F.expoMix = 0; }
    // The board.
    const S = baseS();
    if (!first && p <= SS) { S.cover = true; }
    else {
      const titleEnd = ranges[0][0];
      let tgtT;
      if (p < 0.08) tgtT = 0;
      else if (p < 0.18) tgtT = range(p, 0.08, 0.17) * titleEnd;
      else if (p < 0.18 + 5 * IT) { const i = Math.floor((p - 0.18) / IT), a = 0.18 + i * IT; tgtT = lerp(ranges[i][0], ranges[i][1], range(p, a, a + IT - 0.006)); }
      else tgtT = TL.pencil.t;
      if (reduce) tgtT = p < 0.07 ? 0 : p < 0.18 ? titleEnd : TL.pencil.t;
      st.pencilT = reduce ? tgtT : capInk(st.pencilT, tgtT, dtms, 14);
      S.pencilT = st.pencilT > 0.5 ? st.pencilT : -1; S.pencilAlpha = 1 - 0.65 * sstep(0.58, 0.68, p);
      if (st.hover >= 0 && st.hover < 5) { S.hover = "r" + st.hover; }
      S.hoverLift = st.hoverLift;
      const hasV = shared.strokes.length > 0;
      R.setYours?.(hasV);
      const D = hasV ? shared.strokes[shared.strokes.length - 1].pts.at(-1)?.[2] ?? 0 : TL.hero.t;
      if (p >= 0.7 && p < 0.86) {
        let target = range(p, 0.71, 0.83) * D;
        if (reduce) target = st.rYours != null ? Math.min(D, (now - st.rYours) * (hasV ? 4 : 2)) : D;
        st.vReplayT = reduce ? target : capInk(st.vReplayT, target, dtms, hasV ? 4 : 2);
        if (hasV) S.replayVisitor = st.vReplayT; else S.closeT = st.vReplayT;
      } else if (p < 0.7) st.vReplayT = 0;
      if (p >= 0.86) {
        st.closeT = reduce ? TL.hero.t : capInk(st.closeT, range(p, 0.86, 0.94) * TL.hero.t, dtms);
        st.logoT = reduce ? TL.logo.t : capInk(st.logoT, range(p, 0.92, 0.99) * TL.logo.t, dtms);
        S.closeT = st.closeT; S.logoT = st.logoT;
      } else { st.closeT = 0; st.logoT = 0; }
    }
    S.tbar = S.cover ? 0 : F.reflect;
    F.S = S;
    // 3D pencil items 6–8.
    for (let j = 0; j < 3; j++) { const a = 0.18 + (5 + j) * IT; F.pencil[j] = reduce ? (p >= 0.18 ? 1 : 0) : range(p, a, a + IT - 0.004); }
    F.pencilFade = (p >= 0.18 ? 1 : 0) * (1 - 0.7 * sstep(0.58, 0.68, p));
    F.swing = (COMPASS.a1 - COMPASS.a0) * clamp((F.pencil[0] * 1.08 - pencilArc[0]) / (pencilArc[1] - pencilArc[0]));
    // Copy.
    if (p >= p0 + 0.005 && p < 0.2) F.caps.add("next");
    // Chips and captions follow what is actually drawn (≥ 70 % of an item), not
    // the scroll: the pencil can lag the scroll, and a label never names an empty board.
    let cur = -1;
    if (p >= 0.18 && p < 0.6) for (let i = 0; i < 8; i++) if (drawnItem(i, p, ranges)) cur = i;
    if (st.hover >= 0 && p < 0.6) cur = st.hover;
    if (cur >= 0) F.caps.add(ITEM_NAMES[cur]);
    if (p >= 0.7 && p < 0.86) F.caps.add("yours");
    if (p >= 0.86) F.caps.add("close");
    F.scrim = F.caps.has("next") || F.caps.has("yours") || F.caps.has("close") ? "l" : cur >= 0 && p < 0.6 ? "b" : null;
    for (let i = 0; i < ROADMAP.length; i++) {
      const it = ROADMAP[i], show = p >= 0.18 && p < 0.6 && drawnItem(i, p, ranges);
      if (it.ink) { panelWorld(it.ink[0], it.ink[1], tmpV2); pin(ITEM_NAMES[i], show, tmpV2.x, tmpV2.y, tmpV2.z, "tr"); }
      else pin(ITEM_NAMES[i], show, it.world[0], it.world[1] + (st.lifts[i - 5] ?? 0) * 0.04, it.world[2], "tr");
    }
    F.beat = p < 0.56 ? BEATS.next : p < 0.7 ? BEATS.sunrise : BEATS.again;
    F.seamOut = 0;
    F.seamIn = !first && p <= SS;
    F.wake = 1 + 0.25 * F.reflect * (1 - sstep(0.58, 0.7, p)); // before dawn the screen is the room's light
  }

  /** Canvas px per pen unit so the pen on the 3D screen at the cover pose is the
   * same size on screen as the door's pen (1.6 CSS px per unit). */
  function coverPenK() {
    if (mode === "2d") return (1.6 * painter.c.width) / (panel2D.w * 0.964 * coverScale2D());
    const aspect = W / H, vf = vfovOf(50, aspect) * DEG, d = coverDist(50, aspect);
    const visH = 2 * d * Math.tan(vf / 2), cssPerM = H / visH, canvasPerM = painter.c.height / PANEL.sh;
    return 1.6 * (canvasPerM / cssPerM);
  }

  // ---------------------------------------------------------------- apply ---
  const capsOn = new Set();
  let scrimOn = null;
  function computeAndApply(now, dt, force, noDraw = false) {
    st.pu = force ? st.p : damp(st.pu, st.p, 0.08, dt);
    if (act === "dawn") dawnFrame(now, dt); else tomorrowFrame(now, dt);
    const p = st.p;
    lensOf(p);
    // Flip animation (theme).
    if (st.flipping) {
      const f = clamp((now - st.flipT0) / (reduce ? 200 : 700));
      st.flip = reduce ? f : expoIO(f);
      if (st.flip >= 0.5 && theme !== st.flipTo) setTheme(st.flipTo);
      if (f >= 1) { st.flipping = false; st.flip = 0; }
      dirty = true;
    }
    // Clock event when the beat changes.
    const bk = F.beat[4];
    if (bk !== st.beat) { st.beat = bk; window.dispatchEvent(new CustomEvent("rupok:clock", { detail: { time: F.beat[0], label: F.beat[1], labelBn: F.beat[2], chapter: F.beat[3] } })); }
    // Reduce: cut between rest poses.
    if (reduce && F.rest !== st.rest) { if (st.rest >= 0) { R.cut.classList.add("on"); requestAnimationFrame(() => R.cut.classList.remove("on")); } st.rest = F.rest; F.snap = true; }
    // Copy and scrims.
    for (const [name, c] of Object.entries(R.caps)) { const want = F.caps.has(name); if (want !== capsOn.has(name)) { c.classList.toggle("on", want); want ? capsOn.add(name) : capsOn.delete(name); } }
    if (F.scrim !== scrimOn) { for (const k of ["l", "r", "b"]) R.scrim[k].classList.toggle("on", F.scrim === k); scrimOn = F.scrim; }
    // Touch writing turns itself off when the hero scrolls away.
    if (st.writeOn && (act !== "dawn" || p >= 0.08)) setWrite(false);
    // Board.
    st.hoverLift = damp(st.hoverLift, st.hover >= 0 && st.hover < 5 ? 1 : 0, 0.09, dt);
    if (Math.abs(st.hoverLift - (st.hover >= 0 && st.hover < 5 ? 1 : 0)) > 0.002) dirty = true;
    let boardChanged = false;
    const S = F.S;
    if (mode === "gl" && st.flipping && st.flip < 0.5) S.theme = theme;
    const key = boardKey(S);
    if (key !== painter.key && (now - st.lastUpload > 15 || force)) {
      painter.paint(S); painter.key = key; st.lastUpload = now; boardChanged = true;
      if (boardTex) { boardTex.needsUpdate = true; glowTex.needsUpdate = true; }
    }
    // Sound: writing voice follows the pen.
    const pen = painter.out?.pen;
    if (pen?.active) { const sp = st.lastPen ? Math.hypot(pen.x - st.lastPen.x, pen.y - st.lastPen.y) / Math.max(1, dt * 1000) : 0; sound.write(sp); st.lastPen = pen; }
    else if (!st.drawing) { sound.write(0); st.lastPen = null; }
    sound.fan(F.fan); sound.whoosh(F.whoosh);
    if (F.wipeSt && st.lastPass !== F.wipeSt.k && !F.wipeSt.lifted && F.duster > 0.5) { st.lastPass = F.wipeSt.k; sound.swish(); }
    if (!F.wipeSt) st.lastPass = -1;

    let render = force || dirty || boardChanged;
    if (mode === "gl") render = applyGL(now, dt, force) || render;
    else if (mode === "2d") apply2D(now, dt);
    positionPins();
    // Seams.
    if (noDraw) { dirty = true; return false; }
    if (noDraw) { dirty = true; return false; }
    if (F.seamOut > 0) {
      if (!st.door) {
        if (mode === "gl") { applyCameraSnap(); renderFrame(); }
        paintDoor(act === "dawn"); setFlat(true); st.door = true;
      }
      R.stage.style.opacity = String(1 - F.seamOut);
      render = false;
    } else if (st.door) { st.door = false; setFlat(false); R.stage.style.opacity = ""; render = true; }
    if (F.seamIn) {
      if (!st.seamInShown) { paintDoor(false); setFlat(true); st.seamInShown = true; }
    } else if (st.seamInShown) { st.seamInShown = false; setFlat(false); }
    st.prevP = p;
    if (render && mode === "gl" && !st.door) { renderFrame(); dirty = false; return true; }
    dirty = false;
    return false;
  }

  const BK = ["tbar", "theme", "cover", "coverPen", "promptType", "promptTime", "penGlow", "heroOn", "heroT", "slide", "bezelLine", "lessonT", "wipe", "replayT", "haze", "chalkTip", "prompt", "centerPen", "pencilT", "pencilAlpha", "hover", "hoverLift", "replayVisitor", "closeT", "logoT", "flat2dDuster"];
  function boardKey(S) {
    let k = String(st.visitorVer);
    for (const f of BK) { const v = S[f]; k += "|" + (typeof v === "number" ? Math.round(v * 100) / 100 : v); }
    return k;
  }

  // ------------------------------------------------------------ lens shift ---
  // At C0 (the hero, and the close) the copy column sits on the left (bottom on
  // a phone). Rather than turn the camera, shift the lens: the panel slides right
  // (up in portrait) until it clears the copy; perspective is unchanged, and the
  // shift is a pure function of p that is exactly zero before every door.
  const lens = { copyRight: 0.48, copyTop: 0.3 }; // measured fractions of the stage
  function measureCopy() {
    const sr = R.stage.getBoundingClientRect();
    if (sr.width < 2 || sr.height < 2) return;
    let right = 0, top = 1;
    for (const k of act === "dawn" ? ["hero"] : ["yours", "close"]) {
      const c = R.caps[k]; if (!c) continue;
      const r = c.getBoundingClientRect();
      right = Math.max(right, (r.right - sr.left) / sr.width); top = Math.min(top, (r.top - sr.top) / sr.height);
    }
    lens.copyRight = clamp(right, 0, 0.75); lens.copyTop = clamp(top, 0.1, 0.9);
  }
  /** Lens shift in viewport fractions for a C0-like pose with weight k. */
  function lensShift(k, aspect, out) {
    out.x = out.y = 0;
    if (k <= 0) return out;
    if (aspect >= 1.15) { // the panel's half width at C0 is about 8.4 % of the width
      out.x = k * clamp(lens.copyRight + 24 / Math.max(W, 1) + 0.084 - 0.5 + 0.03, 0.06, 0.3);
    } else if (aspect < 0.9) { // centre the panel in the room left above the copy
      out.y = k * clamp(0.5 - lens.copyTop * 0.5, 0, 0.38);
    }
    return out;
  }
  const lensV = { x: 0, y: 0 };
  function lensOf(p) {
    let k;
    if (act === "dawn") k = reduce ? (p < 0.2 ? 1 : 0) : 1 - range(p, 0.08, 0.16);
    else k = reduce ? (p >= 0.56 ? 1 : 0) : range(p, 0.62, 0.7);
    lensShift(k, W / H, lensV); F.lensX = lensV.x; F.lensY = lensV.y;
  }
  /** Applies a lens shift (fractions of the viewport; +x moves the picture right,
   * +y moves it up) to a camera whose projection was just rebuilt. */
  function applyLens(c, sx, sy) {
    const e = c.projectionMatrix.elements;
    e[8] -= 2 * sx; e[9] -= 2 * sy;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.userData.sx = sx; c.userData.sy = sy;
  }

  function applyCameraSnap() { cam.eye.copy(F.eye); cam.look.copy(F.look); cam.hfov = F.hfov; placeCamera(0); }
  function placeCamera(now) {
    const aspect = W / H;
    let eye = tmpV.copy(cam.eye), look = tmpV2.copy(cam.look), hf = cam.hfov;
    const special = st.p >= 0.8 && act === "dawn" || (act === "tomorrow" && st.p < 0.18);
    if (aspect < 1 && !special) { // portrait: pull back and up
      pcD.copy(look).sub(eye).normalize();
      eye.addScaledVector(pcD, -0.6); eye.y += 0.25; hf = 50;
    }
    if (F.breathe && !reduce) { // breathing drift, and the pointer turns the head
      eye.y += Math.sin(now * 0.001 * Math.PI * 2 * 0.2) * 0.01;
      const yaw = -st.head.x * 3 * DEG, pitch = -st.head.y * 1.5 * DEG;
      const d = pcD.copy(look).sub(eye), len = d.length();
      d.applyAxisAngle(Y_UP, yaw);
      pcR.crossVectors(d, Y_UP).normalize();
      d.applyAxisAngle(pcR, pitch);
      look.copy(eye).addScaledVector(d.normalize(), len);
    }
    camera.position.copy(eye);
    camera.lookAt(look);
    const vf = vfovOf(hf, aspect), sx = F.lensX || 0, sy = F.lensY || 0;
    if (Math.abs(camera.fov - vf) > 1e-4 || camera.aspect !== aspect || camera.userData.sx !== sx || camera.userData.sy !== sy) {
      camera.fov = vf; camera.aspect = aspect; camera.updateProjectionMatrix(); applyLens(camera, sx, sy);
    }
    camera.updateMatrixWorld();
  }

  function applyGL(now, dt, force) {
    let moved = false;
    // Camera: damped chase (τ 0.16 s) with a 25°/s angular cap; snaps at doors.
    if (!cam.init || F.snap || force || reduce) { cam.eye.copy(F.eye); cam.look.copy(F.look); cam.hfov = F.hfov; cam.init = true; moved = true; cam.dir.copy(F.look).sub(F.eye).normalize(); }
    else {
      const e0 = cam.eye.x + cam.eye.y + cam.eye.z, l0 = cam.look.x + cam.look.y + cam.look.z, h0 = cam.hfov;
      cam.eye.set(damp(cam.eye.x, F.eye.x, 0.16, dt), damp(cam.eye.y, F.eye.y, 0.16, dt), damp(cam.eye.z, F.eye.z, 0.16, dt));
      cam.look.set(damp(cam.look.x, F.look.x, 0.16, dt), damp(cam.look.y, F.look.y, 0.16, dt), damp(cam.look.z, F.look.z, 0.16, dt));
      cam.hfov = damp(cam.hfov, F.hfov, 0.16, dt);
      const nd = tmpV.copy(cam.look).sub(cam.eye), len = nd.length(); nd.normalize();
      const ang = cam.dir.angleTo(nd), max = 25 * DEG * dt;
      if (ang > max) { tmpQ.setFromUnitVectors(cam.dir, nd); qSl.identity().slerp(tmpQ, max / ang); cam.dir.applyQuaternion(qSl).normalize(); cam.look.copy(cam.eye).addScaledVector(cam.dir, len); }
      else cam.dir.copy(nd);
      moved = Math.abs(cam.eye.x + cam.eye.y + cam.eye.z - e0) + Math.abs(cam.look.x + cam.look.y + cam.look.z - l0) + Math.abs(cam.hfov - h0) > 1e-4;
    }
    if (camera.userData.sx !== (F.lensX || 0) || camera.userData.sy !== (F.lensY || 0)) moved = true;
    if (camera.userData.sx !== (F.lensX || 0) || camera.userData.sy !== (F.lensY || 0)) moved = true;
    st.head.x = damp(st.head.x, F.breathe ? st.head.tx : 0, 0.25, dt); st.head.y = damp(st.head.y, F.breathe ? st.head.ty : 0, 0.25, dt);
    placeCamera(now);
    if (F.breathe && !reduce) moved = true;
    // Sun, sky, fill, exposure.
    sunAt(F.min, sunS);
    sunDir(Math.max(sunS.el, 0.5), sunS.az, sunD);
    const sunUp = sunS.el > 0 ? clamp(sunS.el / 1.5) : 0, I = sunS.I * sunUp;
    kelvin(sunS.K, kcol); sun.color.copy(kcol); sun.intensity = I;
    if ((sunD.angleTo(lastSunD) > 0.4 * DEG || force) && now - st.lastShadow > 33) { fitShadow(sunD); lastSunD.copy(sunD); st.lastShadow = now; if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true; moved = true; updateShaftGeometry(shafts.geometry, sunD); }
    const blue = 1 - sstep(hm(5, 50), hm(6, 40), F.min);
    kelvin(sunS.sky, kcol); hemi.color.copy(kcol).lerp(_blueSky, blue); hemi.groundColor.copy(_ground).lerp(_blueGround, blue); hemi.intensity = sunS.hemi; scene.environmentIntensity = sunS.env;
    // 06:58: a soft peach sky the trees and roofs read against (never a bloom
    // ball); 05:50: three cool glowing rectangles with a warm band low down.
    set.skyMat.uniforms.uHor.value.copy(kcol).multiplyScalar(0.95).lerp(_dawnBand, blue);
    set.skyMat.uniforms.uTop.value.setRGB(0.36, 0.5, 0.78).multiplyScalar(lerp(0.95, 0.9, blue));
    set.skyMat.uniforms.uLum.value = lerp(0.9, 1.4, blue);
    const exp = lerp(theme === "dark" ? 0.66 : 1.0, 1, F.expoMix);
    renderer.toneMappingExposure = exp;
    const U = screen.material.userData.U;
    U.uExposure.value = exp; U.uReflect.value = F.reflect; U.uWake.value = F.wake ?? 1;
    if (grainPass) { grainPass.uniforms.uAmt.value = F.grain; grainPass.uniforms.uTime.value = now * 0.001; }
    // Bloom fades out on the way into the door: at the cover pose the inverse tone
    // curve lifts the whiteboard above 1, which must not glow, or BB would jump.
    if (bloom) { bloom.strength = 0.45 * (1 - F.expoMix); bloom.enabled = !gov.bloomOff && bloom.strength > 0.002; }
    // Shafts and dust.
    const su = shafts.material.uniforms;
    // Long, low beams at 06:58; short, steep and fainter by 08:40.
    const beam = lerp(0.62, 0.3, clamp((sunS.el - 6) / 16));
    su.uSunDir.value.copy(sunD); su.uColor.value.copy(sun.color); su.uI.value = beam * clamp(I / 2.2) * (theme === "dark" ? 0.22 : 0.16); // daylight beams: a whisper, never haze su.uTime.value = now * 0.001; su.uCam.value.copy(camera.position);
    shafts.visible = I > 0.01 && !DBG.has("noshaft");
    const pxScale = renderer.getDrawingBufferSize(dbSize).y / (2 * Math.tan((camera.fov * DEG) / 2));
    const focus = camera.position.distanceTo(cam.look);
    let ambient = false;
    if (dust && !gov.partsOff) {
      const du = dust.material.uniforms;
      du.uSunDir.value.copy(sunD); du.uTime.value = now * 0.001; du.uPx.value = pxScale; du.uFocus.value = focus; du.uColor.value.copy(sun.color); du.uAlpha.value = reduce ? 0 : clamp(I / 2.2) * 0.4;
      dust.visible = du.uAlpha.value > 0.01; ambient = dust.visible;
    }
    // Chalk dust.
    if (chalk && !gov.partsOff) {
      const cu = chalk.material.uniforms;
      chalk.visible = F.chalk.vis > 0;
      if (chalk.visible) {
        cu.uAir.value = F.chalk.air; cu.uLand.value = F.chalk.land; cu.uLanding.value = F.chalk.landing; cu.uVis.value = 1;
        cu.uSunDir.value.copy(sunD); cu.uPx.value = pxScale; cu.uFocus.value = focus;
        cu.uBeamA.value.set(WIN.x, WIN.sill + WIN.h * 0.85, WIN.zs[0]); cu.uBeamD.value.copy(sunD);
        const capL = (lens.caps?.wiped?.l ?? lens.caps?.kept?.l ?? 1);
        cu.uFadeX.value = F.scrim === "r" && W >= H ? capL * 2 - 1 - 0.28 : 9;
        moved = true;
      }
    }
    // Fans.
    if (F.fan > 0.001 || set.fan.speed > 0.001) { set.fan.set(reduce ? 0 : F.fan, dt); moved = true; }
    // The palm wipe: a soft hand in front of the glass, its shadow on the glass.
    const pm = set.palm, ps = set.palmSh;
    if (F.duster > 0.001 && F.wipeSt) {
      const w = F.wipeSt;
      panelWorld(clamp(w.x, -80, 1680), w.y, tmpV);
      const tilt = Math.atan2(passY(w.k, w.x + 30) - passY(w.k, w.x - 30), 60) * -1 - 0.12;
      pm.position.set(tmpV.x, tmpV.y + 0.02, SZ + (w.lifted ? 0.1 : 0.04)); pm.rotation.z = tilt;
      ps.position.set(tmpV.x + 0.014, tmpV.y + 0.006, SZ + 0.0025); ps.rotation.z = tilt; ps.scale.setScalar(w.lifted ? 1.12 : 0.96);
      set.M.palm.opacity = 0.55 * F.duster * (w.lifted ? 0.75 : 1); set.M.palmShadow.opacity = 0.32 * F.duster * (w.lifted ? 0.35 : 1);
      pm.visible = ps.visible = true; moved = true;
    } else if (pm.visible) { pm.visible = ps.visible = false; moved = true; }
    // The panel's light and the pen-tip light.
    const scrBright = (F.wake ?? 1) * (theme === "dark" ? 0.5 : 1.2);
    panelLight.intensity = 1.2 * scrBright * (1 - (F.expoMix || 0));
    const pen = painter.out?.pen;
    if (pen && pen.a > 0 && !pen.chalk && !F.S.cover) { panelWorld(pen.x, pen.y, penLight.position); penLight.position.z += 0.04; penLight.intensity = 0.18 * pen.a * (pen.active ? 1 : 0.4); }
    else penLight.intensity = 0;
    // Screen flip (theme change is a moment).
    // The glass turns about its horizontal axis; it moves out by its half height
    // × |sin| so its far edge never sinks into the bezel and the wall.
    const rotX = st.flipping && !reduce ? (st.flip < 0.5 ? st.flip : st.flip - 1) * Math.PI : 0;
    screen.rotation.x = rotX; screen.position.z = SZ + (rotX ? Math.abs(Math.sin(rotX)) * (PANEL.sh / 2) + 0.003 : 0);
    // The roadmap's pencil lines.
    if (pencil3d) {
      const pu = pencil3d.material.uniforms;
      for (let j = 0; j < 3; j++) { pu.uReveal.value[j] = F.pencil[j]; st.lifts[j] = damp(st.lifts[j], st.hover === 5 + j ? 1 : 0, 0.09, dt); pu.uLift.value[j] = st.lifts[j]; }
      pu.uSwing.value = F.swing; pu.uFade.value = F.pencilFade; pu.uColor.value.set(PENCIL[theme]);
      renderer.getDrawingBufferSize(pu.uRes.value); pu.uPx.value = renderer.getPixelRatio();
      pencil3d.visible = F.pencilFade > 0.01;
      moved = true;
    }
    // The clock on the wall.
    if (set.setClock(F.min)) moved = true;
    // Ambient-dust-only frames at 30 Hz.
    if (!moved && ambient) { if (now - st.lastAmbient > 33) { st.lastAmbient = now; moved = true; } }
    return moved;
  }

  function inShaft(p, d) {
    const along = (p.x - WIN.x) / Math.max(d.x, 1e-3);
    if (along < 0) return false;
    const y = p.y - d.y * along, z = p.z - d.z * along;
    return WIN.zs.some((zc) => Math.abs(z - zc) < WIN.w / 2 && y > WIN.sill && y < WIN.sill + WIN.h);
  }
  const roomCorners = [];
  for (const x of [-3.8, 3.8]) for (const y of [-0.1, 3.6]) for (const z of [-4.8, 4.8]) roomCorners.push(new THREE.Vector3(x, y, z));
  function fitShadow(d) {
    sun.position.copy(sun.target.position).addScaledVector(d, -14);
    sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    const sc = sun.shadow.camera;
    sc.position.copy(sun.position); sc.lookAt(sun.target.position); sc.updateMatrixWorld();
    const inv = sc.matrixWorldInverse;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const c of roomCorners) { const q = tmpV.copy(c).applyMatrix4(inv); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
    sc.left = x0; sc.right = x1; sc.bottom = y0; sc.top = y1; sc.near = Math.max(0.1, -z1 - 0.5); sc.far = -z0 + 0.5;
    sc.updateProjectionMatrix();
  }
  function setChalkColours() {
    if (!chalk) return;
    const pal = palOf(theme), cols = chalk.material.uniforms.uCols.value;
    ["ink", "sun", "coral", "muted", "mint", "sky"].forEach((k, i) => cols[i].set(pal[k]));
    chalk.material.blending = theme === "dark" ? THREE.AdditiveBlending : THREE.NormalBlending;
    chalk.material.needsUpdate = true;
  }
  function renderFrame() {
    if (!renderer || !scene) return;
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  /** 2D dive: 0 = the CSS panel in the painted room, 1 = its screen covers the stage. */
  function cover2D() {
    const p = st.p;
    if (act === "dawn") { const pd = 1 - SS - 0.012; return reduce ? (p >= pd ? 1 : 0) : easeIO(range(p, 0.9, pd)); }
    if (first) return 0;
    return reduce ? (p <= SS ? 1 : 0) : 1 - easeIO(range(p, Math.max(SS, 0.07), 0.18));
  }
  const coverScale2D = () => Math.max(W / (panel2D.w * 0.964), H / (panel2D.h * 0.938)) / 0.985;
  function apply2D(now, dt) {
    // CSS 3D tilt toward the pointer (transform only); no parallax under reduce.
    // Into and out of the door the panel scales until its screen covers the stage.
    st.head.x = damp(st.head.x, reduce ? 0 : st.head.tx, 0.25, dt); st.head.y = damp(st.head.y, reduce ? 0 : st.head.ty, 0.25, dt);
    const f = cover2D(), cs = lerp(1, coverScale2D(), f), un = 1 - f;
    const dx = (W / 2 - (panel2D.x + panel2D.w / 2)) * f, dy = (H / 2 - (panel2D.y + panel2D.h / 2)) * f;
    const ry = st.head.x * 8 * un, rx = -st.head.y * 6 * un;
    const tp = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${cs.toFixed(4)}) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg)`;
    if (R.p2d._t !== tp) { R.p2d.style.transform = tp; R.p2d._t = tp; }
    const tq = `translate3d(${(-st.head.x * 6).toFixed(1)}px, ${(-st.head.y * 4).toFixed(1)}px, 0)`;
    if (R.poster._t !== tq) { R.poster.style.transform = tq; R.poster._t = tq; }
  }

  // ------------------------------------------------------------------ pins ---
  const pinState = {}, pinVis = {};
  function positionPins() {
    for (const [name, el2] of Object.entries(R.pins)) {
      const P = F.pins[name];
      if (P && mode === "gl" && camera) { tmpV.set(P.x, P.y, P.z).project(camera); const qx = (tmpV.x * 0.5 + 0.5), qy = (0.5 - tmpV.y * 0.5); pinVis[name] = tmpV.z <= 1 && qx > 0.03 && qx < 0.97 && qy > 0.05 && qy < 0.95; }
      const want = !!P?.on && !F.seamOut && (mode !== "gl" || !name.startsWith("item") || pinVis[name]);
      if (pinState[name] !== want) { el2.classList.toggle("on", want); pinState[name] = want; }
      if (!want) continue;
      let x, y;
      if (mode === "gl" && camera) {
        tmpV.set(P.x, P.y, P.z).project(camera);
        if (tmpV.z > 1) { el2.classList.remove("on"); pinState[name] = false; pinVis[name] = false; continue; }
        x = (tmpV.x * 0.5 + 0.5) * W; y = (-tmpV.y * 0.5 + 0.5) * H;
        pinVis[name] = x > 0.03 * W && x < 0.97 * W && y > 0.05 * H && y < 0.95 * H;
      } else {
        // 2D: map panel-plane points onto the CSS panel; 3D-only items sit under it.
        const ix = (P.x / PANEL.sw + 0.5) * IW, iy = (0.5 - (P.y - PANEL.c.y) / PANEL.sh) * IH;
        const onPanel = Math.abs(P.z - SZ) < 0.01;
        x = panel2D.x + panel2D.w * (0.018 + 0.964 * (onPanel ? ix / IW : 0.2 + 0.3 * (+name.slice(4) - 5)));
        y = panel2D.y + panel2D.h * (onPanel ? 0.031 + 0.938 * (iy / IH) : 1.08);
      }
      const t = P.anchor === "br" ? `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-100%, -100%)`
        : P.anchor === "tl" ? `translate3d(${x.toFixed(1)}px, ${(y + 14).toFixed(1)}px, 0)`
        : P.anchor === "tr" ? `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-100%, -115%)`
        : `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, 0)`;
      if (el2._t !== t) { el2.style.transform = t; el2._t = t; }
    }
  }

  // ---------------------------------------------------------------- theme ---
  function setTheme(t) {
    theme = t;
    R.root.dataset.theme = t;
    R.root.dataset.theme = t;
    sound.setKind(t === "dark" ? "chalk" : "marker");
    // The theme can change while boot is still building the set: guard each piece.
    if (screen) screen.material.userData.U.uChalk.value = t === "dark" ? 1 : 0;
    setChalkColours();
    if (mode === "2d") layout2D();
    if (st.door) paintDoor(act === "dawn");
    if (st.seamInShown) paintDoor(false);
    if (painter) painter.pkey = "";
    dirty = true;
  }
  on(window, "rupok:theme", (e) => {
    const t = e.detail?.theme;
    if (t !== "dark" && t !== "light" || t === theme) return;
    if (!isReady || mode !== "gl") { setTheme(t); return; }
    st.flipTo = t; st.flipT0 = performance.now(); st.flipping = true; kick();
  });
  on(window, "rupok:sound", (e) => { if (!e.detail?.on) sound.silence(); });

  // ------------------------------------------------------- visitor writing ---
  const MAXS = 300, MAXP = 30000;
  let cur = null;
  const totalPts = () => shared.strokes.reduce((a, s) => a + s.pts.length, 0);
  const writable = () => act === "dawn" && isReady && st.p < 0.08 && st.pu < 0.1 && !st.flipping && !F.seamOut;
  function inkFromEvent(e) {
    const r = R.stage.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (mode === "gl") {
      const ndc = new THREE.Vector2((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const hit = raycaster.intersectObject(screen, false)[0];
      if (!hit?.uv) return null;
      return [hit.uv.x * IW, (1 - hit.uv.y) * IH];
    }
    const pr = R.p2d.querySelector("canvas")?.getBoundingClientRect();
    if (!pr) return null;
    const u = (e.clientX - pr.left) / pr.width, v = (e.clientY - pr.top) / pr.height;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? [u * IW, v * IH] : null;
  }
  function onDown(e) {
    if (!writable() || e.button > 0 || e.target.closest?.("a,button,input")) return;
    if (e.pointerType === "touch" && !st.writeOn) return;
    const pt = inkFromEvent(e);
    if (!pt || shared.strokes.length >= MAXS || totalPts() >= MAXP) return;
    const last = shared.strokes.at(-1)?.pts.at(-1)?.[2];
    st.vBase = st.vBase ?? (last != null ? performance.now() - last - 600 : performance.now());
    const t = Math.round(performance.now() - st.vBase);
    const w = e.pointerType === "pen" && e.pressure > 0 ? 1.6 + e.pressure * 4.8 : 3.2;
    cur = { pts: [[Math.round(pt[0] * 10) / 10, Math.round(pt[1] * 10) / 10, t]], w: Math.round(w * 10) / 10, c: "ink" };
    shared.strokes.push(cur); st.visitorVer++; st.drawing = true;
    try { R.stage.setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
    kick();
  }
  function onMove(e) {
    // Only the hero's head turn, the 2D tilt and live writing need the pointer;
    // skip the layout read for every other move on the page.
    if (!cur && !(inView && isReady && (F.breathe || mode === "2d"))) return;
    const r = R.stage.getBoundingClientRect();
    st.head.tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1); st.head.ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    if (!cur) return;
    const pt = inkFromEvent(e);
    if (!pt) return;
    const t = Math.round(performance.now() - st.vBase), lp = cur.pts.at(-1);
    const dd = Math.hypot(pt[0] - lp[0], pt[1] - lp[1]);
    if (dd < 1.2 || totalPts() >= MAXP) return;
    sound.write(dd / Math.max(1, t - lp[2]));
    cur.pts.push([Math.round(pt[0] * 10) / 10, Math.round(pt[1] * 10) / 10, t]);
    st.visitorVer++; kick();
  }
  function onUp() {
    if (!cur) return;
    cur = null; st.drawing = false; sound.write(0);
    ss.set("rupok.v2.visitor", JSON.stringify(shared.strokes));
  }
  on(R.stage, "pointerdown", onDown);
  on(window, "pointermove", onMove, { passive: true });
  on(window, "pointerup", onUp);
  on(window, "pointercancel", onUp);
  function setWrite(v) {
    st.writeOn = v; R.stage.classList.toggle("writing", v);
    if (R.writeBtn) R.writeBtn.setAttribute("aria-pressed", String(v));
  }
  if (R.writeBtn) on(R.writeBtn, "click", () => setWrite(!st.writeOn));

  // --------------------------------------------------------- other controls ---
  function setSpeedPressed(k) { R.speedBtns?.forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.speed === k))); }
  R.speedBtns?.forEach((b) => on(b, "click", () => { st.chip = { t0: performance.now(), speed: +b.dataset.speed }; st.replayT = 0; setSpeedPressed(+b.dataset.speed); sound.tick(); kick(); }));
  if (R.play) on(R.play, "click", () => { st.play = performance.now(); kick(); });
  if (R.wipeBtn) on(R.wipeBtn, "click", () => { st.rWipe = performance.now(); st.rReplay = null; sound.swish(); kick(); });
  if (R.replayBtn) on(R.replayBtn, "click", () => { st.rReplay = performance.now(); st.rWipe = null; st.replayT = 0; kick(); });
  if (R.replayYours) on(R.replayYours, "click", () => { st.rYours = performance.now(); kick(); });
  on(window, "keydown", (e) => {
    if (e.key !== "Escape" || !inView) return;
    if (st.chip) { st.chip = null; setSpeedPressed(0); }
    if (st.play != null) { st.play = null; st.heroDone = true; }
    st.rYours = null; kick();
  });
  R.items?.forEach(({ btn }, i) => {
    const enter = () => { st.hover = i; btn.setAttribute("aria-expanded", "true"); kick(); };
    const leave = () => { if (st.hover === i) st.hover = -1; btn.setAttribute("aria-expanded", "false"); kick(); };
    on(btn, "pointerenter", enter); on(btn, "pointerleave", leave); on(btn, "focus", enter); on(btn, "blur", leave);
    on(btn, "click", () => (st.hover === i && btn.getAttribute("aria-expanded") === "true" && coarse ? leave() : enter()));
  });

  // --------------------------------------------------------------- resize ---
  const ro = new ResizeObserver(() => {
    const w0 = W, h0 = H;
    sizeFlat();
    if (W === w0 && H === h0 && mode !== "boot") return;
    measureCopy();
    measureCopy();
    if (renderer) resizeGL();
    if (mode === "2d") layout2D();
    if (st.door) paintDoor(act === "dawn");
    if (st.seamInShown) paintDoor(false);
    dirty = true;
  });
  ro.observe(R.stage);

  // ?debug: internal state for engineer probes (read only).
  if (R.dbg) container.__cls = { st, F, gov, get mode() { return mode; }, get ready() { return isReady; }, get running() { return running; }, get inView() { return inView; }, get dirty() { return dirty; }, get renderer() { return renderer; } };
  // ?debug: internal state for engineer probes (read only).
  if (R.dbg) container.__cls = { st, F, gov, get mode() { return mode; }, get ready() { return isReady; }, get running() { return running; }, get inView() { return inView; }, get dirty() { return dirty; }, get renderer() { return renderer; } };
  boot().catch((e) => { console.warn("[classroom] boot failed", e); if (!dead) { teardownGL(); if (painter) { enter2D(); ready(); } } });

  // -------------------------------------------------------------- destroy ---
  return {
    destroy() {
      if (dead) return;
      dead = true;
      if (running) gsap.ticker.remove(tick);
      running = false;
      clearTimeout(loaderTimer);
      trig.kill();
      io.disconnect(); ro.disconnect();
      for (const c of cleanups) c();
      cleanups.length = 0;
      sound.destroy();
      teardownGL();
      R.root.remove();
      container.style.height = prevHeight;
    },
  };
}
