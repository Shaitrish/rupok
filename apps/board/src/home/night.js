// night.js: chapter 08 of the Rupok landing page v2, "After the bell".
//
// 19:30, a student's table at dusk: the phone replays this morning's lesson,
// the power goes, the phone keeps replaying. 21:40, a teacher's desk at night:
// an online class with Course37 (quiz from the slide, pass the pen). 22:30 the
// "Sir, PDF please?" messages pile up; one class notes link runs down the
// chalk rivers of the delta to every student. The two honest paths (with and
// without a school system). 23:10, the teacher's own AI prepares tomorrow's
// lesson through Rupok's MCP tools.
//
// Contract: export mount(container, opts) -> { destroy() }. Everything below
// is a pure function of scroll progress p, except the time-driven moments the
// spec names (power cut, phone replay, transcript, bubble physics).
//
// Hershey font acknowledgement (required by the Hershey Fonts licence; the
// glyph records in FUTURAL below are copied from rupok-ink's font.rs, which
// takes them verbatim from hershey-fonts/futural.jhf):
//  - The Hershey Fonts were originally created by Dr. A. V. Hershey while
//    working at the U. S. National Bureau of Standards.
//  - The format of the Font data in this distribution was originally created
//    by James Hurt, Cognition, Inc., 900 Technology Park Drive, Billerica,
//    MA 01821 (mit-eddie!ci-dandelion!hurt).

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger.js";
import { Timeline, render as inkRender, tip as inkTip, drawPen, wobble, smooth, seg, writeTone, writeLevel, writeLp, WRITE_IN, WRITE_OUT } from "./ink.js";
import { CHALK, chalkLesson } from "./scenes.js";

gsap.registerPlugin(ScrollTrigger);

// ------------------------------------------------------------ constants ---
const MOD = "night";
const LEN = { desk: 1300, phone: 1100 };
const RESTS = [0.08, 0.18, 0.34, 0.375, 0.42, 0.51, 0.7, 0.79, 0.9];
const DOOR_IN = 0.243; // the camera has reached the student's phone cover pose
const DOOR_OUT = 0.247; // the teacher's laptop has rendered at its cover pose
const CUT_AT = 0.13; // crossing this starts the power cut (time-driven)
const LIGHT = {
  board: "#f6f7f5", ink: "#1d2125", mint: "#0ca678", coral: "#e03131", sky: "#1c7ed6", sun: "#f08c00", muted: "#6b7480",
  paper: "#f6f7f5", edge: "#1d2125", mint50: "rgba(12,166,120,.14)", sky50: "rgba(28,126,214,.12)", coral50: "rgba(224,49,49,.12)",
  surface: "#e9ecef", line: "#ced4da", onMint: "#ffffff",
};
// Kelvin table (sRGB) from the storyboard; 6,000 K sits between 5,800 and 6,500.
const K = { k2700: 0xffa757, k3000: 0xffb16e, k6000: 0xfff6ee, k6500: 0xfffefa, k9000: 0xd2dfff };
// Set origins in world space (metres). C hangs below and beyond B's window.
const OA = new THREE.Vector3(0, 0, 0);
const OB = new THREE.Vector3(40, 0, 0);
const OC = new THREE.Vector3(40.65, -45, -120);
const TOP = 0.76; // desk and table top height

// --------------------------------------------------------------- copy ---
const COPY = {
  h2: { en: "After the bell, the class goes on.", bn: "ছুটির পরেও ক্লাস চলে।" },
  replay: {
    en: "Missed class? Replay it on any phone at 1× to 8×, from a small .rpk file: strokes, not video. Open it at rupok.app/open. No account.",
    bn: "ক্লাস মিস করেছেন? যেকোনো ফোনে 1× থেকে 8× গতিতে আবার দেখুন, ছোট্ট একটি .rpk ফাইল থেকে: ভিডিও নয়, আঁচড়। rupok.app/open-এ খুলুন। অ্যাকাউন্ট লাগে না।",
  },
  altReplay: { en: "On the phone: this morning's physics lesson, F = m × a = 2 × 3 = 6 N.", bn: "ফোনে: আজ সকালের পদার্থবিজ্ঞান ক্লাস, F = m × a = 2 × 3 = 6 N।" },
  altCut: { en: "The power goes out. The phone keeps replaying.", bn: "বিদ্যুৎ চলে গেল। ফোনে রিপ্লে চলছেই।" },
  h3live: { en: "Teaching online tonight?", bn: "আজ রাতে অনলাইন ক্লাস?" },
  live: {
    en: "With Course37, students follow your slides beside the YouTube or Facebook Live video. Quiz from the slide, see the results on the board, pass the pen to a student's phone.",
    bn: "Course37-এ শিক্ষার্থীরা YouTube বা Facebook Live ভিডিওর পাশেই আপনার স্লাইড দেখে। স্লাইড থেকেই কুইজ, ফলাফল বোর্ডে, আর কলম তুলে দিন শিক্ষার্থীর ফোনে।",
  },
  altLive: { en: "On the board: 1011₂ = 8 + 0 + 2 + 1 = 11. A student's answer: 1101₂ = 8 + 4 + 0 + 1 = 13.", bn: "বোর্ডে: 1011₂ = 8 + 0 + 2 + 1 = 11। শিক্ষার্থীর উত্তর: 1101₂ = 8 + 4 + 0 + 1 = 13।" },
  end: { en: "Class ends. The messages begin.", bn: "ক্লাস শেষ। মেসেজ শুরু।" },
  notes: {
    en: "One class notes link instead. Students view it, copy it into their own Rupok or download the PDF, and you can update it any time.",
    bn: "তার বদলে একটি ক্লাস নোটস লিংক। শিক্ষার্থীরা দেখে, নিজের রূপকে কপি করে, বা PDF ডাউনলোড করে। আপনি যেকোনো সময় আপডেট করতে পারেন।",
  },
  without: {
    en: "Without a school system: save the lesson as a small .rpk file and post it in the class group. Students replay it at rupok.app/open with no account. A free Rupok Cloud account gives you 100 MB and student share links.",
    bn: "স্কুল সিস্টেম না থাকলে: লেসনটি ছোট্ট .rpk ফাইল হিসেবে সেভ করে ক্লাসের গ্রুপে দিন। শিক্ষার্থীরা rupok.app/open-এ অ্যাকাউন্ট ছাড়াই আবার দেখে। ফ্রি রূপক ক্লাউড অ্যাকাউন্টে 100 MB আর শিক্ষার্থীদের জন্য শেয়ার লিংক।",
  },
  zoom: { en: "On Zoom, Meet or Teams, share the Rupok window.", bn: "Zoom, Meet বা Teams-এ রূপকের উইন্ডো শেয়ার করুন।" },
  partner: {
    en: "Run a school or an ed-tech platform? Connect through the open partner panel spec: ",
    bn: "স্কুল বা এড-টেক প্ল্যাটফর্ম চালান? খোলা পার্টনার প্যানেল স্পেক দিয়ে যুক্ত হোন: ",
  },
  tabWith: { en: "With a school system (Course37 today)", bn: "স্কুল সিস্টেমসহ (আজ Course37)" },
  tabWithout: { en: "Without one", bn: "স্কুল সিস্টেম ছাড়া" },
  h3ai: { en: "Bring your own AI.", bn: "নিজের AI নিয়ে আসুন।" },
  ai: {
    en: "Rupok has an in-app chat, live board editing and an MCP server, so your own Claude, Codex or OpenCode can prepare tomorrow's lesson with you. Prepare tonight. Teach tomorrow.",
    bn: "রূপকে আছে অ্যাপের ভেতরে চ্যাট, লাইভ বোর্ড এডিটিং আর একটি MCP সার্ভার, যাতে আপনার নিজের Claude, Codex বা OpenCode আপনার সঙ্গে কালকের লেসন তৈরি করতে পারে। আজ রাতে প্রস্তুতি, কাল ক্লাস।",
  },
  aiLabel: { en: "Illustrative transcript. Rupok's MCP tools, called by your own agent.", bn: "উদাহরণ ট্রান্সক্রিপ্ট। রূপকের MCP টুল, আপনার নিজের এজেন্টের ডাকে।" },
  altAi: { en: "On the board: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂, 3D models of every molecule in it (β-D-glucose as a chair), a quiz card and PDF handouts.", bn: "বোর্ডে: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂, প্রতিটি অণুর 3D মডেল (চেয়ার আকারের β-D-গ্লুকোজ), একটি কুইজ কার্ড আর PDF হ্যান্ডআউট।" },
  play: { en: "Play", bn: "চালান" },
  pause: { en: "Pause", bn: "থামান" },
  scrub: { en: "Scrub the replay", bn: "রিপ্লে টানুন" },
  speed: { en: "Replay speed", bn: "রিপ্লের গতি" },
  powerOff: { en: "Power off", bn: "বিদ্যুৎ বন্ধ" },
  powerOn: { en: "Power on", bn: "বিদ্যুৎ চালু" },
  share: { en: "Share class notes", bn: "ক্লাস নোটস শেয়ার করুন" },
  quizTitle: { en: "Quiz from the slide", bn: "স্লাইড থেকে কুইজ" },
  quizRight: { en: "11 is right. Your answer joins the bars on the board.", bn: "11 সঠিক। আপনার উত্তর বোর্ডের বারে যোগ হলো।" },
  quizWrong: { en: "Not quite: 1011₂ = 8 + 0 + 2 + 1 = 11. Your answer joins the bars.", bn: "হয়নি: 1011₂ = 8 + 0 + 2 + 1 = 11। আপনার উত্তর বারে যোগ হলো।" },
  modes: { en: ["Prepare", "Teach", "Student"], bn: ["প্রস্তুতি", "ক্লাস", "শিক্ষার্থী"] },
  peek: { en: "Class notes · live", bn: "ক্লাস নোটস · লাইভ" },
  group: { en: "Class 10 · ICT group", bn: "দশম শ্রেণি · ICT গ্রুপ" },
};
const BUBBLES = [
  { t: "Sir, PDF please?" },
  { t: "স্যার, PDF টা দেবেন?", bn: true },
  { t: "Ma'am, today's notes?" },
  { t: "আজকের ক্লাসের নোট কোথায়?", bn: true },
  { t: "Sir, I missed the class." },
  { t: "ম্যাডাম, স্লাইডগুলো পাঠাবেন?", bn: true },
  { t: "Sir, PDF please?" },
  { t: "স্যার, PDF টা দেবেন?", bn: true },
  { t: "Ma'am, today's notes?" },
  { t: "আজকের ক্লাসের নোট কোথায়?", bn: true },
];
const CLOCKS = [
  { from: 0, time: "19:30", label: "Evening", labelBn: "সন্ধ্যা" },
  { from: 0.25, time: "21:40", label: "Online class", labelBn: "অনলাইন ক্লাস" },
  { from: 0.46, time: "22:30", label: "Class ends", labelBn: "ক্লাস শেষ" },
  { from: 0.84, time: "23:10", label: "Bring your own AI", labelBn: "নিজের AI" },
];
// The transcript: real Rupok MCP tool names and real argument names only,
// checked against the rupok MCP server's schemas: library_create_lesson
// {title, open}; add_page and add_smart_object need path ("live" = the paired
// board); write_handwriting {lines, style: "joined"}; add_quiz_card {page,
// title, questions[{question, options, correct_options}]}; export_pdf {layout}.
// (rupok-cli's create_lesson writes a new .rpk file and requires a path; it
// does not open a lesson on the board, so it is not the call shown here.)
const AGENTS = {
  claude: { name: "Claude", head: "claude  ·  MCP server: rupok  ·  connected" },
  codex: { name: "Codex", head: "codex  ·  mcp_servers.rupok  ·  ready" },
  opencode: { name: "OpenCode", head: "opencode  ·  mcp: rupok  ·  connected" },
};
const ASK = "Prepare tomorrow's Class 9 lesson on photosynthesis: one page, the equation in my handwriting, a molecule, a quiz, and handouts.";
const CALLS = [
  { tool: "create_lesson", args: '{ "title": "Photosynthesis · Class 9" }', ok: "lesson opened" },
  { tool: "add_page", args: '{ "title": "Light and leaves" }', ok: "page 1 added" },
  { tool: "write_handwriting", args: '{ "lines": ["6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂"] }', ok: "written, Joined hand" },
  { tool: "add_smart_object", args: '{ "title": "Molecules 3D: CO₂", "html": "…" }', ok: "Smart Object placed" },
  { tool: "add_quiz_card", args: '{ "title": "Photosynthesis", "questions": [{ "question": "Which gas do plants give off in light?", … }] }', ok: "quiz card added" },
  { tool: "export_pdf", args: '{ "layout": "handout-2" }', ok: "handouts ready" },
];

// -------------------------------------------------------------- helpers ---
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const s5 = (t) => t * t * t * (t * (t * 6 - 15) + 10); // smootherstep: zero velocity at both ends
const easeIO = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const damp = (x, t, tau, dt) => x + (t - x) * (1 - Math.exp(-dt / tau));
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bnNum = (s) => String(s).replace(/\d/g, (d) => BN_DIGITS[d]);
const F = (w, s) => `${w} ${s}px Geist, "Hind Siliguri", system-ui, sans-serif`;
const FD = (w, s, italic = false) => `${italic ? "italic " : ""}${w} ${s}px Geist, "Hind Siliguri", Georgia, serif`;
const FM = (w, s) => `${w} ${s}px "Hind Siliguri", "Hind Siliguri", system-ui, sans-serif`;
const mkCanvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
const idle = () =>
  new Promise((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => r(), { timeout: 120 }) : setTimeout(r, 8)));
const lsGet = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const lsSet = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* storage blocked: the default is fine */
  }
};
function detectTier() {
  const n = navigator, cores = n.hardwareConcurrency || 4, mem = n.deviceMemory || 8;
  if (n.connection?.saveData || cores <= 2 || mem <= 2) return "low";
  if (matchMedia("(pointer: coarse)").matches || cores <= 4 || mem <= 4) return "mid";
  return "high";
}

// ------------------------------------------- the Blank Board (verbatim) ---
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

const FUTURAL = [
  "JZ",
  "MWRFRT RRYQZR[SZRY",
  "JZNFNM RVFVM",
  "H]SBLb RYBRb RLOZO RKUYU",
  "H\\PBP_ RTBT_ RYIWGTFPFMGKIKKLMMNOOUQWRXSYUYXWZT[P[MZKX",
  "F^[FI[ RNFPHPJOLMMKMIKIIJGLFNFPGSHVHYG[F RWTUUTWTYV[X[ZZ[X[VYTWT",
  "E_\\O\\N[MZMYNXPVUTXRZP[L[JZIYHWHUISJRQNRMSKSIRGPFNGMIMKNNPQUXWZY[[[\\Z\\Y",
  "MWRHQGRFSGSIRKQL",
  "KYVBTDRGPKOPOTPYR]T`Vb",
  "KYNBPDRGTKUPUTTYR]P`Nb",
  "JZRLRX RMOWU RWOMU",
  "E_RIR[ RIR[R",
  "NVSWRXQWRVSWSYQ[",
  "E_IR[R",
  "NVRVQWRXSWRV",
  "G][BIb",
  "H\\QFNGLJKOKRLWNZQ[S[VZXWYRYOXJVGSFQF",
  "H\\NJPISFS[",
  "H\\LKLJMHNGPFTFVGWHXJXLWNUQK[Y[",
  "H\\MFXFRNUNWOXPYSYUXXVZS[P[MZLYKW",
  "H\\UFKTZT RUFU[",
  "H\\WFMFLOMNPMSMVNXPYSYUXXVZS[P[MZLYKW",
  "H\\XIWGTFRFOGMJLOLTMXOZR[S[VZXXYUYTXQVOSNRNOOMQLT",
  "H\\YFO[ RKFYF",
  "H\\PFMGLILKMMONSOVPXRYTYWXYWZT[P[MZLYKWKTLRNPQOUNWMXKXIWGTFPF",
  "H\\XMWPURRSQSNRLPKMKLLINGQFRFUGWIXMXRWWUZR[P[MZLX",
  "NVROQPRQSPRO RRVQWRXSWRV",
  "NVROQPRQSPRO RSWRXQWRVSWSYQ[",
  "F^ZIJRZ[",
  "E_IO[O RIU[U",
  "F^JIZRJ[",
  "I[LKLJMHNGPFTFVGWHXJXLWNVORQRT RRYQZR[SZRY",
  "E`WNVLTKQKOLNMMPMSNUPVSVUUVS RQKOMNPNSOUPV RWKVSVUXVZV\\T]Q]O\\L[JYHWGTFQFNGLHJJILHOHRIUJWLYNZQ[T[WZYYZX RXKWSWUXV",
  "I[RFJ[ RRFZ[ RMTWT",
  "G\\KFK[ RKFTFWGXHYJYLXNWOTP RKPTPWQXRYTYWXYWZT[K[",
  "H]ZKYIWGUFQFOGMILKKNKSLVMXOZQ[U[WZYXZV",
  "G\\KFK[ RKFRFUGWIXKYNYSXVWXUZR[K[",
  "H[LFL[ RLFYF RLPTP RL[Y[",
  "HZLFL[ RLFYF RLPTP",
  "H]ZKYIWGUFQFOGMILKKNKSLVMXOZQ[U[WZYXZVZS RUSZS",
  "G]KFK[ RYFY[ RKPYP",
  "NVRFR[",
  "JZVFVVUYTZR[P[NZMYLVLT",
  "G\\KFK[ RYFKT RPOY[",
  "HYLFL[ RL[X[",
  "F^JFJ[ RJFR[ RZFR[ RZFZ[",
  "G]KFK[ RKFY[ RYFY[",
  "G]PFNGLIKKJNJSKVLXNZP[T[VZXXYVZSZNYKXIVGTFPF",
  "G\\KFK[ RKFTFWGXHYJYMXOWPTQKQ",
  "G]PFNGLIKKJNJSKVLXNZP[T[VZXXYVZSZNYKXIVGTFPF RSWY]",
  "G\\KFK[ RKFTFWGXHYJYLXNWOTPKP RRPY[",
  "H\\YIWGTFPFMGKIKKLMMNOOUQWRXSYUYXWZT[P[MZKX",
  "JZRFR[ RKFYF",
  "G]KFKULXNZQ[S[VZXXYUYF",
  "I[JFR[ RZFR[",
  "F^HFM[ RRFM[ RRFW[ R\\FW[",
  "H\\KFY[ RYFK[",
  "I[JFRPR[ RZFRP",
  "H\\YFK[ RKFYF RK[Y[",
  "KYOBOb RPBPb ROBVB RObVb",
  "KYKFY^",
  "KYTBTb RUBUb RNBUB RNbUb",
  "JZRDJR RRDZR",
  "I[Ib[b",
  "NVSKQMQORPSORNQO",
  "I\\XMX[ RXPVNTMQMONMPLSLUMXOZQ[T[VZXX",
  "H[LFL[ RLPNNPMSMUNWPXSXUWXUZS[P[NZLX",
  "I[XPVNTMQMONMPLSLUMXOZQ[T[VZXX",
  "I\\XFX[ RXPVNTMQMONMPLSLUMXOZQ[T[VZXX",
  "I[LSXSXQWOVNTMQMONMPLSLUMXOZQ[T[VZXX",
  "MYWFUFSGRJR[ ROMVM",
  "I\\XMX]W`VaTbQbOa RXPVNTMQMONMPLSLUMXOZQ[T[VZXX",
  "I\\MFM[ RMQPNRMUMWNXQX[",
  "NVQFRGSFREQF RRMR[",
  "MWRFSGTFSERF RSMS^RaPbNb",
  "IZMFM[ RWMMW RQSX[",
  "NVRFR[",
  "CaGMG[ RGQJNLMOMQNRQR[ RRQUNWMZM\\N]Q][",
  "I\\MMM[ RMQPNRMUMWNXQX[",
  "I\\QMONMPLSLUMXOZQ[T[VZXXYUYSXPVNTMQM",
  "H[LMLb RLPNNPMSMUNWPXSXUWXUZS[P[NZLX",
  "I\\XMXb RXPVNTMQMONMPLSLUMXOZQ[T[VZXX",
  "KXOMO[ ROSPPRNTMWM",
  "J[XPWNTMQMNNMPNRPSUTWUXWXXWZT[Q[NZMX",
  "MYRFRWSZU[W[ ROMVM",
  "I\\MMMWNZP[S[UZXW RXMX[",
  "JZLMR[ RXMR[",
  "G]JMN[ RRMN[ RRMV[ RZMV[",
  "J[MMX[ RXMM[",
  "JZLMR[ RXMR[P_NaLbKb",
  "J[XMM[ RMMXM RM[X[",
  "KYTBRCQDPFPHQJRKSMSOQQ RRCQEQGRISJTLTNSPORSTTVTXSZR[Q]Q_Ra RQSSUSWRYQZP\\P^Q`RaTb",
  "NVRBRb",
  "KYPBRCSDTFTHSJRKQMQOSQ RRCSESGRIQJPLPNQPURQTPVPXQZR[S]S_Ra RSSQUQWRYSZT\\T^S`RaPb",
  "F^IUISJPLONOPPTSVTXTZS[Q RISJQLPNPPQTTVUXUZT[Q[O",
];

// -------------------------------------------------- Hershey handwriting ---
// Glyph units: baseline y = 9, x-height -5, capitals -12 (cap height 21).
const GLYPH = new Map();
function glyph(ch) {
  let g = GLYPH.get(ch);
  if (g) return g;
  const rec = FUTURAL[ch.charCodeAt(0) - 32] ?? FUTURAL[0];
  const R = 82;
  const left = rec.charCodeAt(0) - R, right = rec.charCodeAt(1) - R;
  const strokes = [];
  let cur = [];
  for (let i = 2; i + 1 < rec.length; i += 2) {
    if (rec[i] === " " && rec[i + 1] === "R") {
      if (cur.length) strokes.push(cur);
      cur = [];
      continue;
    }
    cur.push([rec.charCodeAt(i) - R - left, rec.charCodeAt(i + 1) - R]);
  }
  if (cur.length) strokes.push(cur);
  g = { w: right - left, strokes };
  GLYPH.set(ch, g);
  return g;
}
/** Splits "1011_2 = 11", "C_6H_12O_6", "m/s^2", "a -> b", "2 × 3" into runs. */
function tokens(str) {
  const out = [];
  let buf = "";
  const flush = () => buf && (out.push({ type: "text", text: buf }), (buf = ""));
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if ((c === "_" || c === "^") && i + 1 < str.length) {
      flush();
      let j = i + 1, t = "";
      while (j < str.length && /[0-9a-z+]/.test(str[j])) t += str[j++];
      out.push({ type: c === "_" ? "sub" : "sup", text: t });
      i = j - 1;
    } else if (c === "-" && str[i + 1] === ">") {
      flush();
      out.push({ type: "arrow" });
      i++;
    } else if (c === "×") {
      flush();
      out.push({ type: "times" });
    } else buf += c;
  }
  flush();
  return out;
}
/**
 * Lays out Hershey FUTURAL strokes in board pixels. Joined = the product's
 * in-word joins: the end of a lowercase letter's last stroke meets the start of
 * the next lowercase letter's first stroke with a smooth 3-point curve when the
 * gap is under 0.6 x-height.
 */
function hLayout(str, x, base, cap, { joined = false, slant = 0, space = 0.62, arrow = 1 } = {}) {
  const k = cap / 21, xh = 14 * k;
  const strokes = [], chars = [];
  let pen = x, prev = null;
  for (const tk of tokens(str)) {
    if (tk.type === "arrow") {
      const y = base - 0.33 * cap, x0 = pen + 0.25 * cap, x1 = pen + (0.25 + 1.65 * arrow) * cap;
      strokes.push(seg(x0, y, x1, y, 12));
      strokes.push([[x1 - 0.3 * cap, y - 0.2 * cap], [x1, y], [x1 - 0.3 * cap, y + 0.2 * cap]]);
      chars.push({ ch: "→", x0, x1 });
      pen += (0.5 + 1.65 * arrow) * cap;
      prev = null;
      continue;
    }
    if (tk.type === "times") {
      const cx = pen + 0.38 * cap, cy = base - 0.33 * cap, r = 0.2 * cap;
      strokes.push([[cx - r, cy - r], [cx + r, cy + r]], [[cx + r, cy - r], [cx - r, cy + r]]);
      chars.push({ ch: "×", x0: pen, x1: pen + 0.76 * cap });
      pen += 0.76 * cap;
      prev = null;
      continue;
    }
    const sc = tk.type === "text" ? 1 : 0.6;
    const dy = tk.type === "sub" ? 0.3 * cap : tk.type === "sup" ? -0.55 * cap : 0;
    for (const ch of tk.text) {
      if (ch === " ") {
        chars.push({ ch, x0: pen, x1: pen + 16 * k * space });
        pen += 16 * k * space;
        prev = null;
        continue;
      }
      const g = glyph(ch), kk = k * sc;
      const ss = g.strokes.map((s) => s.map(([gx, gy]) => [pen + gx * kk + slant * (9 - gy) * kk, base + dy + (gy - 9) * kk]));
      const lower = sc === 1 && /[a-z]/.test(ch);
      if (joined && lower && prev?.lower && ss.length) {
        const a = strokes[prev.last], b = ss[0], ae = a[a.length - 1], bs = b[0];
        if (Math.hypot(bs[0] - ae[0], bs[1] - ae[1]) < 0.6 * xh) {
          const mid = [(ae[0] + bs[0]) / 2, Math.max(ae[1], bs[1]) + 0.14 * xh];
          strokes[prev.last] = a.concat(smooth([ae, mid, bs], 4).slice(1, -1), b);
          ss.shift();
        }
      }
      strokes.push(...ss);
      chars.push({ ch, x0: pen, x1: pen + g.w * kk });
      prev = { lower, last: ss.length ? strokes.length - 1 : prev?.last ?? strokes.length - 1 };
      pen += g.w * kk;
    }
  }
  return { strokes, chars, end: pen, cap, base };
}
/** Writes a layout into an ink Timeline, stroke by stroke. */
function hWrite(tl, lay, { c = "ink", w = 3.2, speed = 0.95, seed = 1, amp = 0.012, gap = 26 } = {}) {
  lay.strokes.forEach((s, i) => {
    let pts = s.length > 2 ? smooth(s, 3) : s.length === 1 ? [s[0], [s[0][0] + 0.6, s[0][1] + 0.6]] : s;
    pts = wobble(pts, lay.cap * amp, seed + i * 13);
    tl.stroke(pts, { w, c, speed, gap });
  });
  return lay;
}
/** Draws a layout straight onto a 2D canvas (paper, props). */
function hDraw(ctx, lay, { color = "#2b2f35", w = 2, seed = 1, amp = 0.016, alpha = 0.9 } = {}) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.globalAlpha = alpha;
  lay.strokes.forEach((s, i) => {
    const pts = wobble(s.length > 2 ? smooth(s, 3) : s, lay.cap * amp, seed + i * 7);
    ctx.beginPath();
    pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.5, pts[0][1]);
    ctx.stroke();
  });
  ctx.restore();
}

// ------------------------------------------------------------------ CSS ---
const CSS = `
.rk-night{position:relative;color:var(--fg,#eef0f2);font-family:var(--font-body,"Geist","Hind Siliguri",system-ui,sans-serif);--n-bg:var(--bg,#0d0f11);--n-fg:var(--fg,#eef0f2);--n-muted:var(--muted,#8b939e);--n-line:var(--line,#2a2f35);--n-mint:var(--mint,#20c997);--n-mink:var(--mint-ink,#3ee6b0)}
.rk-night>.nroot{position:relative;height:100%}
.rk-night>.nroot{position:relative;height:100%}
.rk-night .stage{position:sticky;top:0;height:100svh;overflow:hidden;contain:strict;background:#07090b;isolation:isolate}
.rk-night canvas.gl,.rk-night canvas.flat{position:absolute;inset:0;width:100%;height:100%;display:block}
.rk-night canvas.gl{opacity:0;transition:opacity .12s linear}
.rk-night canvas.gl.on{opacity:1}
.rk-night canvas.flat{opacity:0;transition:opacity .12s linear;pointer-events:none}
.rk-night canvas.flat.on{opacity:1}
.rk-night.is-2d canvas.flat{opacity:1}
.rk-night .fb{position:absolute;inset:0;perspective:1200px;display:none;pointer-events:none}
.rk-night.is-2d .fb{display:block}
.rk-night .dev{position:absolute;left:50%;top:44%;transform-style:preserve-3d;opacity:0;visibility:hidden;transition:opacity .3s ease,visibility 0s linear .3s;will-change:transform}
.rk-night .dev.on{opacity:1;visibility:visible;transition:opacity .3s ease,visibility 0s}
.rk-night .dev .glass{position:absolute;inset:var(--bz,10px);border-radius:var(--r2,8px);overflow:hidden;background:#000}
.rk-night .dev .glass>canvas{position:absolute;inset:0;width:100%;height:100%}
.rk-night .dev .glass::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,rgba(255,255,255,.10),rgba(255,255,255,0) 38%,rgba(255,255,255,0) 70%,rgba(255,255,255,.05));pointer-events:none}
.rk-night .dev-phone{width:min(80vw,620px,105svh);aspect-ratio:160/75;border-radius:26px;background:linear-gradient(160deg,#3a3f46,#1a1d21 60%);box-shadow:0 0 0 1px #4a5058 inset,0 30px 60px -20px rgba(0,0,0,.7);--bz:9px;--r2:18px}
.rk-night .dev-laptop{width:min(72vw,860px,82svh);aspect-ratio:312/205;border-radius:16px 16px 6px 6px;background:linear-gradient(180deg,#2a2e33,#16191c);box-shadow:0 0 0 1px #3b4047 inset,0 40px 80px -30px rgba(0,0,0,.75);--bz:2.2% 3.8% 9% 3.8%;--r2:4px}
.rk-night .dev-laptop::after{content:"";position:absolute;left:-6%;right:-6%;bottom:-3.2%;height:3.4%;border-radius:0 0 18px 18px;background:linear-gradient(180deg,#9ba0a6,#5f646a);transform:translateZ(1px)}
.rk-night .dev-tphone{width:min(24vw,170px);aspect-ratio:75/160;border-radius:22px;background:linear-gradient(160deg,#3a3f46,#1a1d21 60%);box-shadow:0 0 0 1px #4a5058 inset,0 30px 50px -20px rgba(0,0,0,.7);--bz:7px;--r2:16px}
.rk-night .scrim{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .4s ease;background:linear-gradient(to top,color-mix(in srgb,var(--n-bg) 82%,transparent) 0%,color-mix(in srgb,var(--n-bg) 40%,transparent) 26%,transparent 52%)}
.rk-night .scrim.on{opacity:1}
.rk-night .copy{position:absolute;inset:0;pointer-events:none;z-index:3}
.rk-night .cap{position:absolute;left:clamp(16px,5vw,72px);bottom:clamp(20px,8svh,88px);width:min(33rem,calc(100% - 32px));opacity:0;visibility:hidden;transform:translateY(8px);transition:opacity .35s ease,transform .5s cubic-bezier(.2,.7,.2,1),visibility 0s linear .35s}
.rk-night .cap.r{left:auto;right:clamp(16px,5vw,72px);text-align:left}
.rk-night .cap.top{top:clamp(72px,12svh,120px);bottom:auto}
.rk-night .cap.on{opacity:1;visibility:visible;transform:none;transition:opacity .35s ease,transform .5s cubic-bezier(.2,.7,.2,1),visibility 0s}
.rk-night .cap h2,.rk-night .cap h3{margin:0 0 .35em;font-family:var(--font-display,"Geist","Hind Siliguri",system-ui,sans-serif);font-weight:650;letter-spacing:-.02em;line-height:1.02;font-variation-settings:"opsz" 72;text-wrap:balance}
.rk-night .cap h2{font-size:clamp(2.1rem,4.6vw,3.9rem)}
.rk-night .cap h3{font-size:clamp(1.7rem,3.2vw,2.7rem)}
.rk-night .cap .sub{display:block;margin-top:.2em;font-size:.78em;line-height:1.25}
.rk-night .cap h2 [lang=bn],.rk-night .cap h3 [lang=bn]{font-family:"Hind Siliguri",var(--font-display,serif);font-weight:700;letter-spacing:0}
.rk-night .cap p{margin:.5em 0 0;font-size:clamp(1rem,1.2vw,1.12rem);line-height:1.55;color:color-mix(in srgb,var(--n-fg) 86%,transparent);text-wrap:pretty}
.rk-night .cap p.alt,.rk-night .cap p.label{font-size:.86rem;color:var(--n-muted);line-height:1.45}
.rk-night .cap p.label{letter-spacing:.01em}
.rk-night .cap p.alt.cut{opacity:0;transition:opacity .4s ease}
.rk-night .cap p.alt.cut.on{opacity:1}
.rk-night .cap a{color:var(--n-mink);text-underline-offset:3px;pointer-events:auto}
.rk-night [lang=bn]{font-family:"Hind Siliguri",var(--font-body,system-ui),sans-serif}
.rk-night h2 [lang=bn],.rk-night h3 [lang=bn]{font-family:"Hind Siliguri",serif}
.rk-night .tabs{display:flex;flex-wrap:wrap;gap:8px;margin:.2em 0 .6em;pointer-events:auto}
.rk-night .chip,.rk-night .tab{font:600 15px/1.1 var(--font-body,"Geist",system-ui,sans-serif);padding:10px 15px;border-radius:999px;border:1px solid var(--n-line);background:color-mix(in srgb,var(--n-bg) 78%,transparent);color:var(--n-fg);cursor:pointer;pointer-events:auto;transition:background .2s ease,color .2s ease,border-color .2s ease}
.rk-night .chip:hover,.rk-night .tab:hover{border-color:color-mix(in srgb,var(--n-mint) 60%,var(--n-line))}
.rk-night [aria-pressed=true],.rk-night [aria-selected=true]{background:var(--n-mint);color:#04241b;border-color:transparent}
.rk-night button:focus-visible,.rk-night input:focus-visible,.rk-night a:focus-visible{outline:2px solid var(--n-mint);outline-offset:2px}
.rk-night .panel[hidden]{display:none}
.rk-night .ui{position:absolute;inset:0;pointer-events:none;z-index:4}
.rk-night .pin{position:absolute;left:0;top:0;transform-origin:0 0;visibility:hidden;opacity:0;transition:opacity .25s ease,visibility 0s linear .25s}
.rk-night .pin.on{visibility:visible;opacity:1;transition:opacity .25s ease,visibility 0s}
.rk-night .phone-ui{width:1170px;height:540px}
.rk-night .pctl{position:absolute;left:30px;right:30px;bottom:24px;display:flex;align-items:center;gap:18px;padding:14px 20px;border-radius:999px;background:rgba(10,12,14,.72);color:#eef0f2;pointer-events:auto;font:600 28px/1 var(--font-body,"Geist",sans-serif)}
.rk-night .pctl button{font:inherit;color:inherit;background:transparent;border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:10px 18px;cursor:pointer}
.rk-night .pctl button[aria-pressed=true]{background:#3ee6b0;color:#04241b;border-color:transparent}
.rk-night .pctl .play{width:64px;height:56px;padding:0;display:grid;place-items:center}
.rk-night .pctl input[type=range]{flex:1;min-width:120px;accent-color:#3ee6b0;height:40px;cursor:pointer}
.rk-night .lap-ui{width:1600px;height:900px}
.rk-night .modes{position:absolute;left:340px;top:12px;display:flex;gap:6px;padding:4px;border-radius:999px;background:rgba(127,135,145,.16);pointer-events:auto}
.rk-night .modes button{font:600 21px/1 var(--font-body,"Geist",sans-serif);padding:9px 18px;border-radius:999px;border:0;background:transparent;color:inherit;cursor:pointer}
.rk-night .lap-ui{color:var(--n-fg)}
.rk-night .term{position:absolute;left:1012px;top:76px;width:576px;height:812px;display:flex;flex-direction:column;color:#d8dde3;font:400 18.5px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;pointer-events:auto;user-select:text}
.rk-night .term .th{display:flex;align-items:center;gap:8px;padding:14px 16px 10px;border-bottom:1px solid rgba(255,255,255,.08)}
.rk-night .term .th [role=tablist]{display:flex;gap:6px}
.rk-night .term .th button{font:600 17px/1 var(--font-body,"Geist",sans-serif);padding:8px 13px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:transparent;color:#d8dde3;cursor:pointer}
.rk-night .term .th button[aria-selected=true],.rk-night .term .th button[aria-pressed=true]{background:#3ee6b0;color:#04241b;border-color:transparent}
.rk-night .term .th .pp{margin-left:auto}
.rk-night .term .head{padding:10px 16px 0;color:#8b939e;font-size:16px}
.rk-night .term .body{flex:1;overflow:hidden;padding:6px 16px 0}
.rk-night .term .ln{margin:0 0 8px;opacity:0;transform:translateY(4px);transition:opacity .25s ease,transform .3s ease;white-space:pre-wrap;word-break:break-word}
.rk-night .term .ln.on{opacity:1;transform:none}
.rk-night .term .ln.you{color:#eef0f2}
.rk-night .term .ln.you::before{content:"› ";color:#3ee6b0}
.rk-night .term .ln b{color:#3ee6b0;font-weight:600}
.rk-night .term .ln i{font-style:normal;color:#8b939e}
.rk-night .term .ln.ok{color:#8fd9b6}
.rk-night .term .ft{padding:10px 16px 14px;color:#8b939e;font:500 15px/1.35 var(--font-body,"Geist",sans-serif);border-top:1px solid rgba(255,255,255,.08)}
.rk-night .quiz{width:560px;height:380px;border-radius:26px;padding:26px 28px;box-sizing:border-box;background:color-mix(in srgb,var(--n-bg) 92%,transparent);border:1px solid var(--n-line);box-shadow:0 30px 70px -20px rgba(0,0,0,.6);color:var(--n-fg);pointer-events:auto;backface-visibility:hidden}
.rk-night .quiz .qk{font:600 18px/1 var(--font-body,"Geist",sans-serif);color:var(--n-mink);letter-spacing:.02em}
.rk-night .quiz .qq{font:650 54px/1.1 var(--font-display,"Geist",serif);margin:.25em 0 .4em;letter-spacing:-.01em}
.rk-night .quiz .qq sub{font-size:.55em}
.rk-night .quiz .qo{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.rk-night .quiz .qo button{font:650 30px/1 var(--font-body,"Geist",sans-serif);padding:16px 0;border-radius:16px;border:1px solid var(--n-line);background:transparent;color:inherit;cursor:pointer}
.rk-night .quiz .qo button.right{background:var(--n-mint);color:#04241b;border-color:transparent}
.rk-night .quiz .qo button.wrong{border-color:#ff8787;color:#ff8787}
.rk-night .quiz .qr{margin-top:12px;font:500 18px/1.35 var(--font-body,"Geist",sans-serif);color:var(--n-muted);min-height:1.35em}
.rk-night .bubbles{position:absolute;inset:0;pointer-events:none}
.rk-night .bub{position:absolute;left:0;top:0;max-width:300px;padding:10px 15px 11px;border-radius:18px 18px 18px 6px;background:#eef0f2;color:#15181b;font:500 16px/1.3 var(--font-body,"Geist",sans-serif);box-shadow:0 10px 24px -10px rgba(0,0,0,.55),0 1px 0 rgba(255,255,255,.6) inset;white-space:nowrap;will-change:transform,opacity;opacity:0}
.rk-night .bub[lang=bn]{font-family:"Hind Siliguri",sans-serif;font-weight:700}
.rk-night .bub small{display:block;margin-top:3px;font:500 11px/1 var(--font-body,"Geist",sans-serif);color:#5f6670}
.rk-night .peek{position:absolute;left:0;top:0;width:256px;padding:6px;border-radius:12px;background:rgba(12,16,18,.9);border:1px solid rgba(62,230,176,.45);color:#d8dde3;font:600 12px/1.2 var(--font-body,"Geist",sans-serif);pointer-events:none;opacity:0;transition:opacity .15s ease;box-shadow:0 18px 40px -16px rgba(0,0,0,.7)}
.rk-night .peek.on{opacity:1}
.rk-night .peek canvas{display:block;width:244px;height:137px;border-radius:7px}
.rk-night .peek span{display:block;padding:6px 2px 1px}
.rk-night .gchat{position:absolute;right:clamp(16px,6vw,96px);top:50%;width:min(340px,calc(100% - 32px));transform:translateY(-50%);border-radius:22px;background:color-mix(in srgb,var(--n-bg) 90%,transparent);border:1px solid var(--n-line);padding:14px 14px 16px;box-shadow:0 30px 70px -24px rgba(0,0,0,.7);opacity:0;visibility:hidden;transition:opacity .35s ease,visibility 0s linear .35s;perspective:900px;pointer-events:none}
.rk-night .gchat.on{opacity:1;visibility:visible;transition:opacity .35s ease,visibility 0s}
.rk-night .gchat .gh{display:flex;align-items:center;gap:10px;font:600 15px/1.2 var(--font-body,"Geist",sans-serif);padding:2px 2px 12px;border-bottom:1px solid var(--n-line)}
.rk-night .gchat .gh i{width:30px;height:30px;border-radius:50%;background:linear-gradient(135deg,#3ee6b0,#1c7ed6);display:block}
.rk-night .gchat .gm{margin-top:10px;padding:9px 12px;border-radius:14px 14px 14px 5px;background:color-mix(in srgb,var(--n-fg) 9%,transparent);font:500 14px/1.35 var(--font-body,"Geist",sans-serif);width:fit-content;max-width:88%}
.rk-night .gchat .gm.me{margin-left:auto;border-radius:14px 14px 5px 14px;background:color-mix(in srgb,var(--n-mint) 22%,transparent)}
.rk-night .gchat .file{display:flex;gap:10px;align-items:center}
.rk-night .gchat .file b{display:block;font-weight:650}
.rk-night .gchat .file em{display:block;font-style:normal;color:var(--n-muted);font-size:12.5px}
.rk-night .slab{width:54px;height:40px;border-radius:7px;flex:none;background:linear-gradient(135deg,rgba(255,255,255,.28),rgba(255,255,255,.06)),repeating-linear-gradient(0deg,transparent 0 6px,rgba(62,230,176,.35) 6px 7px);border:1.5px solid #3ee6b0;box-shadow:0 0 0 1px rgba(62,230,176,.25),0 10px 20px -8px rgba(0,0,0,.6);transform:rotateX(52deg) rotateZ(-10deg)}
.rk-night .drop{position:absolute;left:50%;top:-120px;width:120px;height:86px;margin-left:-60px;border-radius:12px;opacity:0;background:linear-gradient(135deg,rgba(255,255,255,.3),rgba(255,255,255,.05)),repeating-linear-gradient(0deg,transparent 0 9px,rgba(62,230,176,.38) 9px 10px);border:2px solid #3ee6b0;box-shadow:0 0 24px rgba(62,230,176,.35);transform:rotateX(58deg) rotateZ(-14deg);pointer-events:none}
.rk-night .rbtn{position:absolute;pointer-events:auto;display:none}
.rk-night.is-reduce .rbtn.on{display:inline-flex}
.rk-night .power{left:clamp(16px,5vw,72px);bottom:max(clamp(20px,8svh,88px),calc(env(safe-area-inset-bottom) + 16px))}
.rk-night .sharebtn{left:50%;bottom:max(clamp(20px,8svh,88px),calc(env(safe-area-inset-bottom) + 16px));transform:translateX(-50%)}
.rk-night .dbg{position:absolute;right:8px;top:8px;z-index:9;font:500 11px/1.4 ui-monospace,monospace;background:rgba(0,0,0,.6);color:#9fe;padding:6px 8px;border-radius:6px;pointer-events:none;white-space:pre}
.rk-night.is-2d .dev{top:38%}
.rk-night.is-2d .dev.dev-tphone{left:auto;right:6%;top:48%}
@media (max-width:760px){
  /* every caption sits at the top on phones: the 2D devices take the lower half */
  .rk-night.is-2d .dev{top:63%}
  .rk-night.is-2d .dev.dev-tphone{top:68%}
  .rk-night .cap,.rk-night .cap.r{left:16px;right:16px;width:auto;bottom:max(16px,4svh,env(safe-area-inset-bottom))}
  .rk-night .cap.top{bottom:auto;top:max(60px,8svh)}
  .rk-night .scrim,.rk-night .scrim.r{background:linear-gradient(to top,rgba(7,9,11,.84) 0%,rgba(7,9,11,.5) 30%,rgba(7,9,11,0) 56%),linear-gradient(to bottom,rgba(7,9,11,.6) 0%,rgba(7,9,11,0) 30%)}
  .rk-night .cap p{font-size:.98rem}
  .rk-night .gchat{top:16svh;transform:none;right:16px}
}
.rk-night .ui>.term.loose{left:12px;right:12px;top:auto;bottom:12px;width:auto;height:min(44svh,360px);border-radius:16px;background:rgba(11,14,18,.94);border:1px solid rgba(255,255,255,.1);font-size:13px;line-height:1.45}
.rk-night .ui>.term.loose .th{flex-wrap:wrap;row-gap:8px}
.rk-night .ui>.term.loose .th button{font-size:13px;padding:7px 10px}
.rk-night .ui>.term.loose .modes{position:static;padding:3px}
.rk-night .ui>.term.loose .modes button{font-size:13px;padding:6px 10px}
.rk-night .ui>.term.loose .head,.rk-night .ui>.term.loose .ft{font-size:12px}
.rk-night .cap.lift{bottom:calc(min(44svh,360px) + 24px)}
@media (prefers-reduced-motion:reduce){
  .rk-night .cap,.rk-night .cap.on{transform:none}
}
`;

// ------------------------------------------ procedural textures (cached) ---
// Canvases are generated once per page (module scope) so a remount reuses
// them; the THREE.Texture wrappers are per mount and disposed in destroy().
const TEXC = new Map();
let LTC_READY = false;
const cached = (key, make) => {
  if (!TEXC.has(key)) TEXC.set(key, make());
  return TEXC.get(key);
};
const BB = new Map();
function bbCanvas(W, H, theme) {
  const key = `${W}x${H}:${theme}`;
  let c = BB.get(key);
  if (!c) {
    if (BB.size > 8) BB.clear();
    c = mkCanvas(W, H);
    paintBoard(c.getContext("2d"), W, H, theme);
    BB.set(key, c);
  }
  return c;
}

function woodCanvas(seed, base, grain, w = 1024, h = 512) {
  const c = mkCanvas(w, h), g = c.getContext("2d"), r = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const y0 = r() * h, amp = 2 + r() * 9, f = 0.002 + r() * 0.005, ph = r() * 6.28;
    g.strokeStyle = grain;
    g.globalAlpha = 0.035 + r() * 0.11;
    g.lineWidth = 0.5 + r() * 2.2;
    g.beginPath();
    for (let x = -16; x <= w + 16; x += 16) {
      const y = y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.3 + ph * 2) * amp * 0.25;
      x < 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
  }
  // Two cathedral figures, the way a plank shows its rings.
  for (let k = 0; k < 2; k++) {
    const cx = w * (0.25 + 0.5 * k + (r() - 0.5) * 0.1), cy = h * (0.35 + r() * 0.3);
    for (let i = 1; i < 14; i++) {
      g.globalAlpha = 0.05 + 0.04 * (i % 3 === 0);
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(cx, cy, 30 + i * 26, 6 + i * 5.5, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  return c;
}
/**
 * Lime plaster: fine specks plus one soft large-scale value noise. Used as a faint
 * albedo and as the bump map, so raking lamp light finds the trowel texture.
 */
function plasterCanvas(seed, base, w = 512) {
  const c = mkCanvas(w, w), g = c.getContext("2d"), r = rng(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, w, w);
  // Large-scale variation: a 16² value noise, smoothly upscaled (tileable by wrapping).
  const n = 16, m = mkCanvas(n + 1, n + 1), mg = m.getContext("2d"), im = mg.createImageData(n + 1, n + 1), vals = [];
  for (let i = 0; i < n * n; i++) vals.push(r());
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      const v = 128 + (vals[(y % n) * n + (x % n)] - 0.5) * 255, i = (y * (n + 1) + x) * 4;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = 255;
    }
  mg.putImageData(im, 0, 0);
  g.save();
  g.globalAlpha = 0.07;
  g.imageSmoothingEnabled = true;
  g.globalCompositeOperation = "multiply";
  g.drawImage(m, 0, 0, n + 1, n + 1, 0, 0, w * (n + 1) / n, w * (n + 1) / n);
  g.restore();
  for (let i = 0; i < 14000; i++) {
    g.globalAlpha = 0.012 + r() * 0.03;
    g.fillStyle = r() < 0.55 ? "#000" : "#fff";
    const s = 0.4 + r() * 1.2;
    g.beginPath();
    g.arc(r() * w, r() * w, s, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  return c;
}
function terrazzoCanvas() {
  const w = 512, c = mkCanvas(w, w), g = c.getContext("2d"), r = rng(31);
  g.fillStyle = "#b8b0a2";
  g.fillRect(0, 0, w, w);
  const chips = ["#8e877b", "#d6d0c4", "#6f6a62", "#a5675a", "#e9e4da", "#7d8a86"];
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = chips[(r() * chips.length) | 0];
    g.globalAlpha = 0.55 + r() * 0.4;
    const x = r() * w, y = r() * w, s = 1.5 + r() * 5;
    g.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + r() * 0.8, rr = s * (0.6 + r() * 0.6);
      k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.fill();
  }
  // Brass strips between the slabs.
  g.globalAlpha = 0.5;
  g.strokeStyle = "#9b8350";
  g.lineWidth = 2;
  g.strokeRect(1, 1, w - 2, w - 2);
  g.globalAlpha = 1;
  return c;
}
/** The student's open exercise book: ruled paper, real handwriting. */
function bookCanvas() {
  const W = 1024, H = 720, c = mkCanvas(W, H), g = c.getContext("2d");
  g.fillStyle = "#f2eee3";
  g.fillRect(0, 0, W, H);
  for (let y = 96; y < H - 20; y += 30) {
    g.strokeStyle = "rgba(70,120,190,.32)";
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(14, y);
    g.lineTo(W - 14, y);
    g.stroke();
  }
  g.strokeStyle = "rgba(210,70,70,.45)";
  for (const x of [84, W / 2 + 70]) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  const gut = g.createLinearGradient(W / 2 - 40, 0, W / 2 + 40, 0);
  gut.addColorStop(0, "rgba(0,0,0,0)");
  gut.addColorStop(0.5, "rgba(60,40,20,.22)");
  gut.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gut;
  g.fillRect(W / 2 - 40, 0, 80, H);
  const ink = "#2a2e34";
  hDraw(g, hLayout("Newton's second law", 100, 116, 26, { joined: true, slant: 0.18 }), { color: ink, w: 2.4, seed: 3 });
  g.strokeStyle = "rgba(42,46,52,.8)";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(98, 128);
  g.lineTo(400, 126);
  g.stroke();
  hDraw(g, hLayout("F = ma", 150, 236, 40, { slant: 0.12 }), { color: ink, w: 3, seed: 5 });
  // Block and force arrow.
  g.strokeStyle = ink;
  g.lineWidth = 2.4;
  g.strokeRect(130, 318, 92, 62);
  hDraw(g, hLayout("m", 166, 360, 22), { color: ink, w: 2.2 });
  g.beginPath();
  g.moveTo(222, 348);
  g.lineTo(336, 348);
  g.moveTo(320, 338);
  g.lineTo(336, 348);
  g.lineTo(320, 358);
  g.stroke();
  hDraw(g, hLayout("F", 344, 358, 22), { color: ink, w: 2.2 });
  hDraw(g, hLayout("F = force (N)", 110, 446, 20, { joined: true, slant: 0.15 }), { color: ink, w: 1.8, seed: 9 });
  hDraw(g, hLayout("m = mass (kg)", 110, 476, 20, { joined: true, slant: 0.15 }), { color: ink, w: 1.8, seed: 11 });
  hDraw(g, hLayout("a = acceleration (m/s^2)", 110, 506, 20, { joined: true, slant: 0.15 }), { color: ink, w: 1.8, seed: 13 });
  // Right page: the worked example.
  const x0 = W / 2 + 90;
  hDraw(g, hLayout("Example", x0, 116, 24, { joined: true, slant: 0.18 }), { color: ink, w: 2.2, seed: 15 });
  hDraw(g, hLayout("m = 2 kg, a = 3 m/s^2", x0, 206, 22, { slant: 0.12 }), { color: ink, w: 2, seed: 17 });
  hDraw(g, hLayout("F = m × a", x0, 266, 22, { slant: 0.12 }), { color: ink, w: 2, seed: 19 });
  hDraw(g, hLayout("= 2 × 3", x0 + 20, 326, 22, { slant: 0.12 }), { color: ink, w: 2, seed: 21 });
  const last = hLayout("= 6 N", x0 + 20, 386, 22, { slant: 0.12 });
  hDraw(g, last, { color: ink, w: 2.2, seed: 23 });
  g.strokeStyle = "rgba(42,46,52,.8)";
  g.lineWidth = 2;
  g.strokeRect(last.chars[2].x0 - 8, 358, last.end - last.chars[2].x0 + 16, 38);
  // A pencil smudge at the edge, the way exercise books look in the evening.
  const sm = g.createRadialGradient(W - 120, H - 80, 4, W - 120, H - 80, 90);
  sm.addColorStop(0, "rgba(60,60,60,.08)");
  sm.addColorStop(1, "rgba(60,60,60,0)");
  g.fillStyle = sm;
  g.fillRect(W - 240, H - 200, 240, 200);
  return c;
}
/** 19:30 through the student's window: blue hour over the rooftops. */
function duskCanvas() {
  const W = 1024, H = 512, c = mkCanvas(W, H), g = c.getContext("2d"), r = rng(17);
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#131f3a");
  sky.addColorStop(0.42, "#2b3f6a");
  sky.addColorStop(0.68, "#566892");
  sky.addColorStop(0.84, "#8d7f8f");
  sky.addColorStop(1, "#b98a72");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const layer = (base, col, hMin, hMax, lit) => {
    let x = -20;
    while (x < W) {
      const bw = 40 + r() * 110, bh = hMin + r() * (hMax - hMin), top = H - bh;
      g.fillStyle = col;
      g.fillRect(x, top, bw, bh + 2);
      if (r() < 0.55) {
        // Rooftop water tank and parapet: the Dhaka skyline.
        const tw = 14 + r() * 18;
        g.fillRect(x + bw * (0.2 + r() * 0.5), top - 12 - r() * 6, tw, 16);
      }
      if (r() < 0.25) {
        g.strokeStyle = col;
        g.lineWidth = 1.5;
        g.beginPath();
        const ax = x + r() * bw;
        g.moveTo(ax, top);
        g.lineTo(ax, top - 26 - r() * 20);
        g.stroke();
      }
      if (lit)
        for (let k = 0; k < 6; k++) {
          if (r() < 0.55) continue;
          const wx = x + 8 + r() * (bw - 22), wy = top + 14 + r() * (bh * 0.7);
          g.save();
          g.shadowColor = "rgba(255,177,110,.9)";
          g.shadowBlur = 8;
          g.fillStyle = r() < 0.8 ? "rgba(255,190,120,.85)" : "rgba(220,235,255,.8)";
          g.fillRect(wx, wy, 7 + r() * 6, 9 + r() * 5);
          g.restore();
        }
      x += bw + r() * 6;
    }
    void base;
  };
  layer(0, "#2a3452", 80, 170, false);
  layer(1, "#0f1522", 60, 140, true);
  return c;
}
/** 22:30 through the teacher's window: a city at night, pre-blurred (soft rectangles, never round bokeh). */
function cityCanvas() {
  const w = 256, h = 128, s = mkCanvas(w, h), g = s.getContext("2d"), r = rng(23);
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#060912");
  sky.addColorStop(0.7, "#101828");
  sky.addColorStop(1, "#2a2224");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  for (const [col, hMin, hMax, dens] of [["#0b1019", 40, 90, 0.35], ["#05070b", 30, 80, 0.5]]) {
    let x = -4;
    while (x < w) {
      const bw = 10 + r() * 26, bh = hMin + r() * (hMax - hMin), top = h - bh;
      g.fillStyle = col;
      g.fillRect(x, top, bw, bh);
      for (let yy = top + 3; yy < h - 3; yy += 4)
        for (let xx = x + 2; xx < x + bw - 2; xx += 3.5) {
          if (r() > dens * 0.45) continue;
          const t = r();
          g.fillStyle = t < 0.65 ? "rgba(255,200,130,.9)" : t < 0.9 ? "rgba(210,228,255,.85)" : "rgba(255,255,255,.95)";
          g.fillRect(xx, yy, 1.6, 2);
        }
      x += bw + r() * 3;
    }
  }
  const c = mkCanvas(1024, 512), cg = c.getContext("2d");
  cg.imageSmoothingEnabled = true;
  cg.imageSmoothingQuality = "high";
  // Down-sampled and scaled up twice: a soft, out-of-focus city without filters.
  const m = mkCanvas(128, 64);
  m.getContext("2d").drawImage(s, 0, 0, 128, 64);
  cg.drawImage(m, 0, 0, 1024, 512);
  cg.globalAlpha = 0.35;
  cg.drawImage(s, 0, 0, 1024, 512);
  cg.globalAlpha = 1;
  return c;
}
function calendarCanvas() {
  const W = 256, H = 384, c = mkCanvas(W, H), g = c.getContext("2d");
  g.fillStyle = "#f4f1ea";
  g.fillRect(0, 0, W, H);
  // A printed paddy field picture on the top half.
  const sky = g.createLinearGradient(0, 0, 0, 150);
  sky.addColorStop(0, "#9cc6e4");
  sky.addColorStop(1, "#e8f0e6");
  g.fillStyle = sky;
  g.fillRect(12, 12, W - 24, 150);
  g.fillStyle = "#6f9e4f";
  g.beginPath();
  g.moveTo(12, 110);
  g.quadraticCurveTo(128, 92, W - 12, 112);
  g.lineTo(W - 12, 162);
  g.lineTo(12, 162);
  g.fill();
  g.fillStyle = "#c9b54a";
  g.fillRect(12, 136, W - 24, 26);
  g.fillStyle = "#2f5a36";
  for (let i = 0; i < 4; i++) g.fillRect(40 + i * 52, 96 - i * 2, 4, 18);
  g.fillStyle = "#1d2125";
  g.font = FM(700, 22);
  g.fillText("ডিসেম্বর", 16, 194);
  g.font = F(600, 14);
  g.fillStyle = "#5f6670";
  g.fillText("December", 150, 192);
  const days = ["শ", "র", "সো", "ম", "বু", "বৃ", "শু"];
  g.font = FM(700, 12);
  days.forEach((d, i) => {
    g.fillStyle = i === 6 ? "#c92a2a" : "#5f6670";
    g.fillText(d, 18 + i * 33, 216);
  });
  g.font = F(500, 12);
  // December 2026 starts on a Tuesday; Saturday-first week, Friday in red.
  for (let d = 1; d <= 31; d++) {
    const idx = d - 1 + 3, col = idx % 7, row = (idx / 7) | 0;
    g.fillStyle = col === 6 ? "#c92a2a" : "#1d2125";
    g.fillText(String(d), 18 + col * 33, 240 + row * 26);
  }
  return c;
}
function geoLidCanvas() {
  const W = 512, H = 256, c = mkCanvas(W, H), g = c.getContext("2d");
  g.fillStyle = "#23426b";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(255,255,255,.8)";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(140, 200, 100, Math.PI, 0);
  g.closePath();
  g.stroke();
  for (let a = 0; a <= 180; a += 10) {
    const t = Math.PI + (a * Math.PI) / 180, r0 = a % 30 ? 88 : 80;
    g.beginPath();
    g.moveTo(140 + Math.cos(t) * r0, 200 + Math.sin(t) * r0);
    g.lineTo(140 + Math.cos(t) * 100, 200 + Math.sin(t) * 100);
    g.stroke();
  }
  g.fillStyle = "#fff";
  g.font = F(800, 34);
  g.fillText("GEOMETRY", 270, 110);
  g.font = F(600, 26);
  g.fillText("BOX", 270, 146);
  g.fillStyle = "#20c997";
  g.fillRect(270, 168, 200, 8);
  return c;
}
/** Keyboard deck: colour and a height map turned into a normal map. */
function deckCanvases() {
  const W = 1024, H = 704;
  const col = mkCanvas(W, H), hgt = mkCanvas(W, H), g = col.getContext("2d"), h = hgt.getContext("2d");
  g.fillStyle = "#8f949a";
  g.fillRect(0, 0, W, H);
  h.fillStyle = "#808080";
  h.fillRect(0, 0, W, H);
  const keyRow = (y, n, x0, kw, kh, gap) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (kw + gap);
      g.fillStyle = "#1c1f23";
      h.fillStyle = "#c8c8c8";
      for (const [ctx] of [[g], [h]]) {
        ctx.beginPath();
        ctx.roundRect(x, y, kw, kh, 6);
        ctx.fill();
      }
    }
  };
  // The well.
  g.fillStyle = "#6f747a";
  g.beginPath();
  g.roundRect(56, 34, W - 112, 330, 14);
  g.fill();
  h.fillStyle = "#606060";
  h.beginPath();
  h.roundRect(56, 34, W - 112, 330, 14);
  h.fill();
  keyRow(46, 14, 66, 56, 30, 8);
  for (let r = 0; r < 4; r++) keyRow(88 + r * 64, 13, 66 + (r % 2) * 18, 58, 56, 8);
  keyRow(348 - 4, 1, 300, 410, 14, 0);
  // Trackpad.
  g.fillStyle = "#9aa0a6";
  g.beginPath();
  g.roundRect(312, 402, 400, 270, 16);
  g.fill();
  g.strokeStyle = "rgba(0,0,0,.18)";
  g.lineWidth = 2;
  g.stroke();
  h.fillStyle = "#767676";
  h.beginPath();
  h.roundRect(312, 402, 400, 270, 16);
  h.fill();
  // Height to normal (OpenGL convention), once.
  const src = h.getImageData(0, 0, W, H).data, nrm = mkCanvas(W, H), ng = nrm.getContext("2d"), out = ng.createImageData(W, H);
  const at = (x, y) => src[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4] / 255;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * 3, ny = (at(x, y + 1) - at(x, y - 1)) * 3, l = Math.hypot(nx, ny, 1), i = (y * W + x) * 4;
      out.data[i] = (nx / l * 0.5 + 0.5) * 255;
      out.data[i + 1] = (ny / l * 0.5 + 0.5) * 255;
      out.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  ng.putImageData(out, 0, 0);
  return { col, nrm };
}
function tabletCanvas() {
  const W = 512, H = 340, c = mkCanvas(W, H), g = c.getContext("2d");
  g.fillStyle = "#141619";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "#3d434a";
  g.lineWidth = 4;
  for (const [x, y, dx, dy] of [[14, 14, 1, 1], [W - 14, 14, -1, 1], [14, H - 14, 1, -1], [W - 14, H - 14, -1, -1]]) {
    g.beginPath();
    g.moveTo(x + dx * 34, y);
    g.lineTo(x, y);
    g.lineTo(x, y + dy * 34);
    g.stroke();
  }
  return c;
}
/** The LED lamp's diffuser: a frosted panel over rows of SMD LEDs (reads as a lamp, not a screen). */
function ledPanelCanvas() {
  const W = 256, H = 120, c = mkCanvas(W, H), g = c.getContext("2d");
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, "#d9dcd8");
  gr.addColorStop(1, "#c4c8c4");
  g.fillStyle = gr;
  g.fillRect(0, 0, W, H);
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 12; i++) {
      const x = 18 + i * 20, y = 21 + r * 26, d = g.createRadialGradient(x, y, 0, x, y, 9);
      d.addColorStop(0, "#ffffff");
      d.addColorStop(0.35, "#fff7e6");
      d.addColorStop(1, "rgba(255,247,230,0)");
      g.fillStyle = d;
      g.fillRect(x - 9, y - 9, 18, 18);
      g.fillStyle = "#f5e9c8";
      g.fillRect(x - 3, y - 3, 6, 6);
    }
  return c;
}
function radialCanvas(size, stops) {
  const c = mkCanvas(size, size), g = c.getContext("2d"), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}
function steamCanvas() {
  const W = 64, H = 256, c = mkCanvas(W, H), g = c.getContext("2d"), r = rng(5);
  for (let k = 0; k < 3; k++) {
    g.strokeStyle = "rgba(255,255,255,1)";
    g.globalAlpha = 0.18 + r() * 0.12;
    g.lineWidth = 7 + r() * 6;
    g.lineCap = "round";
    g.beginPath();
    const ph = r() * 6;
    for (let y = H - 8; y > 8; y -= 6) {
      const x = W / 2 + Math.sin(y * 0.045 + ph) * 9 * (1 - y / H) + (k - 1) * 4;
      y === H - 8 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
  }
  // Fade at both ends.
  g.globalCompositeOperation = "destination-in";
  const f = g.createLinearGradient(0, 0, 0, H);
  f.addColorStop(0, "rgba(0,0,0,0)");
  f.addColorStop(0.35, "rgba(0,0,0,.9)");
  f.addColorStop(0.85, "rgba(0,0,0,.6)");
  f.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = f;
  g.globalAlpha = 1;
  g.fillRect(0, 0, W, H);
  return c;
}
function blurDiscCanvas() {
  const S = 256, c = mkCanvas(S, S), g = c.getContext("2d");
  const gr = g.createRadialGradient(S / 2, S / 2, S * 0.08, S / 2, S / 2, S / 2);
  gr.addColorStop(0, "rgba(240,240,236,0)");
  gr.addColorStop(0.18, "rgba(240,240,236,.5)");
  gr.addColorStop(0.75, "rgba(240,240,236,.32)");
  gr.addColorStop(0.97, "rgba(240,240,236,.12)");
  gr.addColorStop(1, "rgba(240,240,236,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, S, S);
  return c;
}
function penIconCanvas() {
  const S = 128, c = mkCanvas(S, S), g = c.getContext("2d");
  const gl = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  gl.addColorStop(0, "rgba(62,230,176,.95)");
  gl.addColorStop(0.45, "rgba(62,230,176,.45)");
  gl.addColorStop(1, "rgba(62,230,176,0)");
  g.fillStyle = gl;
  g.fillRect(0, 0, S, S);
  g.translate(64, 64);
  g.scale(1.05, 1.05);
  drawPen(g, 8, 22, CHALK, { magic: true, down: true });
  return c;
}
function linkCardCanvas() {
  const W = 512, H = 288, c = mkCanvas(W, H), g = c.getContext("2d");
  g.fillStyle = "#0f1316";
  g.beginPath();
  g.roundRect(4, 4, W - 8, H - 8, 28);
  g.fill();
  g.strokeStyle = "#3ee6b0";
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = "#3ee6b0";
  g.font = F(600, 20);
  g.fillText("Course37 · class notes link", 34, 56);
  g.fillStyle = "#eef0f2";
  g.font = FD(600, 44);
  g.fillText("Number systems", 32, 116);
  g.fillStyle = "#8b939e";
  g.font = F(500, 20);
  g.fillText("ICT · tonight's live class", 34, 150);
  let x = 32;
  for (const t of ["View", "Copy to my Rupok", "PDF"]) {
    g.font = F(600, 19);
    const w = g.measureText(t).width + 28;
    g.fillStyle = "rgba(62,230,176,.14)";
    g.beginPath();
    g.roundRect(x, 196, w, 42, 21);
    g.fill();
    g.fillStyle = "#3ee6b0";
    g.fillText(t, x + 14, 224);
    x += w + 10;
  }
  return c;
}

// ------------------------------------------------------- ink timelines ---
let MEASURE;
const measure = (str, font) => {
  MEASURE ??= mkCanvas(4, 4).getContext("2d");
  MEASURE.font = font;
  return MEASURE.measureText(str).width;
};
/**
 * ink.js `tip()` without the garbage: writes the pen position at time t into `out`
 * (x, y, active, c) and returns it, or null before the first item. Same maths as
 * ink.js (pointAt / textX), shares its cached text width (`it._w`). Used in the tick.
 */
function tipInto(tl, t, out) {
  let found = false;
  for (const it of tl.items) {
    if (it.kind !== "stroke" && it.kind !== "text") continue;
    if (t < it.t0) break;
    const live = t <= it.t1, p = live ? (t - it.t0) / (it.t1 - it.t0 || 1) : 1;
    if (it.kind === "stroke") {
      const cum = it.cum, L = cum[cum.length - 1] * p;
      let i = 1;
      while (i < cum.length - 1 && cum[i] < L) i++;
      const a = it.pts[i - 1], b = it.pts[i], f = (L - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
      out.x = a[0] + (b[0] - a[0]) * f;
      out.y = a[1] + (b[1] - a[1]) * f;
    } else {
      const w = (it._w ??= measure(it.str, it.font));
      out.x = (it.align === "center" ? it.x - w / 2 : it.align === "right" ? it.x - w : it.x) + w * p;
      out.y = it.y - 6;
    }
    out.active = live;
    out.c = it.c;
    found = true;
    if (live) break;
  }
  return found ? out : null;
}
/** This morning's lesson, exactly as the classroom chapter teaches it. */
function buildLesson() {
  const tl = new Timeline();
  chalkLesson(tl, { x: 120, y: 40, k: 1.3 });
  tl.wait(400);
  tl.text("m = 2 kg,  a = 3 m/s²", 900, 300, { font: F(700, 40), dur: 900 });
  const pre = "F = m × a = 2 × 3 = ", ans = "6 N", f = F(800, 46);
  tl.text(pre + ans, 900, 380, { font: f, dur: 1100 });
  const x0 = 900 + measure(pre, f), w = measure(ans, f);
  tl.stroke(wobble(seg(x0 - 6, 398, x0 + w + 8, 398, 24), 1.3, 5), { chalk: true, w: 5, c: "sun", speed: 0.9 });
  return { tl, len: tl.t };
}
/** Tonight's online class: binary to decimal, the quiz bars, the student's line. */
function buildClass(state) {
  const tl = new Timeline(), M = {};
  tl.text("Class 10 · ICT", 74, 120, { font: F(600, 24), c: "mint", dur: 300 });
  tl.text("Number systems", 70, 182, { font: FD(600, 58), dur: 700, gap: 360 });
  M.title = tl.t;
  const cap = 48, base = 336, sp = { space: 0.42 };
  const a = hWrite(tl, hLayout("1011_2", 72, base, cap, sp), { seed: 3, w: 3.8 });
  const vals = ["8", "4", "2", "1"];
  a.chars.slice(0, 4).forEach((ch, i) => {
    const w = hLayout(vals[i], 0, 0, 24).end;
    hWrite(tl, hLayout(vals[i], (ch.x0 + ch.x1) / 2 - w / 2, base - 76, 24), { c: "muted", w: 2.6, seed: 30 + i, speed: 0.8, gap: 60 });
  });
  const b = hWrite(tl, hLayout("= 8 + 0 + 2 + 1 =", a.end + 14, base, cap, sp), { seed: 7, w: 3.8 });
  const c = hWrite(tl, hLayout("11", b.end + 12, base, cap), { c: "mint", seed: 11, w: 4.2 });
  tl.stroke(wobble(seg(c.chars[0].x0 - 4, base + 15, c.end + 6, base + 15, 18), 1.1, 13), { c: "sun", w: 4, speed: 0.9 });
  M.write = tl.t;
  tl.wait(300);
  M.quiz0 = tl.t;
  tl.fx(2400, (ctx, p, el, pal) => drawBars(ctx, p, pal, state), { gap: 300 });
  M.quiz1 = tl.t;
  tl.fx(360, (ctx, p, el, pal) => {
    const s = 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2);
    ctx.translate(132, 790);
    ctx.scale(s, s);
    ctx.fillStyle = pal.sky50;
    ctx.strokeStyle = pal.sky;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-62, -22, 124, 44, 22);
    ctx.fill();
    ctx.stroke();
    drawPen(ctx, -34, 14, { ...pal, mint: pal.sky }, { magic: true, down: true });
    ctx.fillStyle = pal.sky;
    ctx.font = F(650, 18);
    ctx.fillText("Student", -16, 6);
  }, { gap: 160 });
  hWrite(tl, hLayout("1101_2 = 8 + 4 + 0 + 1 = 13", 214, 812, 40, { space: 0.42 }), { c: "sky", seed: 21, w: 3.4, speed: 1.05 });
  M.end = tl.t;
  return { tl, M };
}
/** Quiz results come back as bars on the board: bars only, no numbers. */
function drawBars(ctx, p, pal, state) {
  const opts = ["9", "10", "11", "13"], base = [0.2, 0.3, 0.86, 0.14], x0 = 110, by = 706, bw = 86, gap = 50, hMax = 200;
  ctx.globalAlpha = Math.min(1, p * 4);
  ctx.font = F(600, 24);
  ctx.fillStyle = pal.muted;
  ctx.fillText("Quiz · answers from the class", x0 - 18, 448);
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0 - 20, by);
  ctx.lineTo(x0 + 4 * (bw + gap) - gap + 20, by);
  ctx.stroke();
  opts.forEach((o, i) => {
    const e = easeIO(clamp((p - i * 0.08) / 0.6));
    const h = Math.min(1, base[i] + (state.vote === i ? 0.12 : 0)) * hMax * e, x = x0 + i * (bw + gap), right = i === 2;
    ctx.fillStyle = right ? pal.mint50 : pal.surface;
    ctx.strokeStyle = right ? pal.mint : pal.muted;
    ctx.lineWidth = right ? 3 : 2;
    ctx.beginPath();
    ctx.roundRect(x, by - h, bw, h, [10, 10, 0, 0]);
    ctx.fill();
    ctx.stroke();
    if (state.vote === i && e > 0.5) {
      ctx.fillStyle = right ? pal.mint : pal.coral;
      ctx.beginPath();
      ctx.arc(x + bw / 2, by - h - 16, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = right ? pal.mint : pal.ink;
    ctx.font = FD(650, 34);
    ctx.textAlign = "center";
    ctx.fillText(o, x + bw / 2, by + 38);
    ctx.textAlign = "left";
  });
  // The tick on the right answer, drawn last.
  const tp = clamp((p - 0.7) / 0.3);
  if (tp > 0) {
    const x = x0 + 2 * (bw + gap) + bw / 2, y = by - Math.min(1, base[2] + (state.vote === 2 ? 0.12 : 0)) * hMax - 36;
    const pts = [[x - 16, y], [x - 4, y + 12], [x + 20, y - 16]];
    ctx.strokeStyle = pal.mint;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    const L1 = tp < 0.4 ? tp / 0.4 : 1;
    ctx.lineTo(lerp(pts[0][0], pts[1][0], L1), lerp(pts[0][1], pts[1][1], L1));
    if (tp > 0.4) {
      const L2 = (tp - 0.4) / 0.6;
      ctx.lineTo(lerp(pts[1][0], pts[2][0], L2), lerp(pts[1][1], pts[2][1], L2));
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
/** Tomorrow's lesson, as the agent's MCP calls build it (times from 0 = add_page). */
function buildAi(state) {
  const tl = new Timeline(), M = {};
  tl.text("Page 1", 66, 118, { font: F(600, 22), c: "mint", dur: 250 });
  tl.text("Light and leaves", 62, 176, { font: FD(600, 56), dur: 800, gap: 500 });
  M.write = tl.t;
  const eq = hLayout("6CO_2 + 6H_2O -> C_6H_12O_6 + 6O_2", 62, 318, 40, { joined: true, arrow: 1.2, space: 0.45 });
  hWrite(tl, eq, { seed: 41, w: 3.4, speed: 1.15, gap: 20 });
  const arrow = eq.chars.find((ch) => ch.ch === "→");
  const lbl = "light, chlorophyll", probe = hLayout(lbl, 0, 0, 17, { joined: true });
  hWrite(tl, hLayout(lbl, (arrow.x0 + arrow.x1) / 2 - probe.end / 2, 318 - 38 - 9, 17, { joined: true }), { c: "sun", w: 2.2, seed: 43, speed: 1.1, gap: 10 });
  M.writeEnd = tl.t;
  tl.wait(500);
  M.obj = tl.t;
  tl.fx(700, (ctx, p, el, pal) => drawMolecule(ctx, p, pal, state));
  tl.wait(1400);
  M.quiz = tl.t;
  tl.fx(700, (ctx, p, el, pal) => drawAiQuiz(ctx, p, pal));
  tl.wait(1300);
  M.pdf = tl.t;
  tl.fx(500, (ctx, p, el, pal) => drawToast(ctx, p, pal));
  tl.wait(1200);
  M.end = tl.t;
  return { tl, M };
}
function cardFrame(ctx, x, y, w, h, p, pal, label) {
  const s = 0.92 + 0.08 * easeIO(p);
  ctx.globalAlpha = Math.min(1, p * 2);
  ctx.translate(x + w / 2, y + h / 2);
  ctx.scale(s, s);
  ctx.translate(-w / 2, -h / 2);
  ctx.fillStyle = pal.surface;
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 22);
  ctx.fill();
  ctx.stroke();
  ctx.font = F(600, 17);
  ctx.fillStyle = pal.mint;
  ctx.fillText(label, 22, 34);
}
/**
 * The add_smart_object call's "chemistry molecules 3D", as the whole reaction:
 * 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂. CO₂ is linear (O=C=O, 180°), water bent (104.5°),
 * O₂ a double bond, and β-D-glucose a chair with every OH and CH₂OH equatorial
 * (H drawn on OH groups only). CPK colours tuned for the board; glucose turns.
 */
const CPK = { C: "#c9ced6", O: "#ff6b6b", H: "#f1f3f5" };
function glucoseAtoms() {
  return cached("glucose", () => {
    // Ring: O5, C1, C2, C3, C4, C5 on a puckered hexagon (chair: alternate up/down).
    const ring = [], atoms = [], bonds = [];
    const els = ["O", "C", "C", "C", "C", "C"];
    for (let i = 0; i < 6; i++) {
      const th = (i * Math.PI) / 3, up = i % 2 ? -1 : 1;
      ring.push([Math.cos(th), 0.27 * up, Math.sin(th), up, th]);
      atoms.push({ el: els[i], p: [Math.cos(th), 0.27 * up, Math.sin(th)], r: els[i] === "O" ? 0.27 : 0.25 });
    }
    for (let i = 0; i < 6; i++) bonds.push([i, (i + 1) % 6, 1]);
    const add = (el, p, r) => (atoms.push({ el, p, r }), atoms.length - 1);
    const eq = (i, len) => {
      const [x, y, z, up] = ring[i], d = [x, -0.36 * up, z], l = Math.hypot(...d);
      return [x + (d[0] / l) * len, y + (d[1] / l) * len, z + (d[2] / l) * len];
    };
    // C1–C4 carry OH (equatorial in β-D-glucose); C5 carries CH₂OH.
    for (const i of [1, 2, 3, 4]) {
      const o = eq(i, 0.92), oi = add("O", o, 0.24);
      bonds.push([i, oi, 1]);
      const up = ring[i][3], h = [o[0] + ring[i][0] * 0.28, o[1] + 0.42 * up, o[2] + ring[i][2] * 0.28];
      bonds.push([oi, add("H", h, 0.15), 1]);
    }
    const c6p = eq(5, 0.98), c6 = add("C", c6p, 0.25);
    bonds.push([5, c6, 1]);
    const o6p = [c6p[0] + 0.55, c6p[1] + 0.62, c6p[2] - 0.2], o6 = add("O", o6p, 0.24);
    bonds.push([c6, o6, 1]);
    bonds.push([o6, add("H", [o6p[0] + 0.38, o6p[1] + 0.12, o6p[2] + 0.22], 0.15), 1]);
    // Centre the model.
    const c = [0, 0, 0];
    for (const a of atoms) for (let k = 0; k < 3; k++) c[k] += a.p[k] / atoms.length;
    for (const a of atoms) for (let k = 0; k < 3; k++) a.p[k] -= c[k];
    return { atoms, bonds };
  });
}
/** Draws a ball-and-stick model: rotation th about y, a fixed tilt, scale s px per unit. */
function drawModel(ctx, model, cx, cy, s, th, pal, tilt = 0.42) {
  const ct = Math.cos(th), st = Math.sin(th), cl = Math.cos(tilt), sl = Math.sin(tilt);
  const P = model.atoms.map((a) => {
    const [x, y, z] = a.p, X = x * ct + z * st, Z = -x * st + z * ct;
    const Y = y * cl - Z * sl, Z2 = y * sl + Z * cl, k = 5 / (5 + Z2);
    return { x: cx + X * s * k, y: cy - Y * s * k, z: Z2, k, a };
  });
  ctx.lineCap = "round";
  const items = [];
  for (const [i, j, order] of model.bonds) items.push({ z: (P[i].z + P[j].z) / 2 + 0.01, bond: [P[i], P[j], order] });
  for (const p of P) items.push({ z: p.z, atom: p });
  items.sort((m, n) => n.z - m.z);
  for (const it of items) {
    if (it.bond) {
      const [a, b, order] = it.bond, dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      const w = Math.max(2, s * 0.075 * a.k);
      for (const o of order === 2 ? [-1, 1] : [0]) {
        const off = o * w * 0.95;
        ctx.strokeStyle = pal.edge === "#1d2125" ? "#3a4048" : "#0b0d0f";
        ctx.lineWidth = w + 2;
        ctx.beginPath();
        ctx.moveTo(a.x + nx * off, a.y + ny * off);
        ctx.lineTo(b.x + nx * off, b.y + ny * off);
        ctx.stroke();
        ctx.strokeStyle = "#9aa3ad";
        ctx.lineWidth = w;
        ctx.stroke();
      }
    } else {
      const p = it.atom, r = p.a.r * s * p.k, col = CPK[p.a.el];
      const gr = ctx.createRadialGradient(p.x - r * 0.38, p.y - r * 0.42, r * 0.08, p.x, p.y, r);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(0.3, col);
      gr.addColorStop(1, p.a.el === "H" ? "#9aa3ad" : p.a.el === "O" ? "#a3302f" : "#6b7480");
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(10,12,14,.75)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
}
const SMALL = {
  co2: { atoms: [{ el: "O", p: [-1.16, 0, 0], r: 0.3 }, { el: "C", p: [0, 0, 0], r: 0.28 }, { el: "O", p: [1.16, 0, 0], r: 0.3 }], bonds: [[0, 1, 2], [1, 2, 2]] },
  h2o: (() => {
    const a = (104.5 / 2) * (Math.PI / 180), L = 0.96;
    return { atoms: [{ el: "O", p: [0, 0.2, 0], r: 0.32 }, { el: "H", p: [-Math.sin(a) * L, 0.2 - Math.cos(a) * L, 0], r: 0.19 }, { el: "H", p: [Math.sin(a) * L, 0.2 - Math.cos(a) * L, 0], r: 0.19 }], bonds: [[0, 1, 1], [0, 2, 1]] };
  })(),
  o2: { atoms: [{ el: "O", p: [-0.6, 0, 0], r: 0.3 }, { el: "O", p: [0.6, 0, 0], r: 0.3 }], bonds: [[0, 1, 2]] },
};
function leader(ctx, x0, y0, x1, y1, text, pal, align = "center") {
  ctx.strokeStyle = pal.muted;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.fillStyle = pal.ink;
  ctx.font = F(600, 16);
  ctx.textAlign = align;
  ctx.fillText(text, x1, y1 + 18);
  ctx.textAlign = "left";
}
function drawMolecule(ctx, p, pal, state) {
  const x = 62, y = 392, w = 560, h = 360;
  cardFrame(ctx, x, y, w, h, p, pal, "Smart Object · Molecules 3D");
  const th = (state.spin ?? state.aiT ?? 0) * 0.6;
  // Reactants (still), the arrow, glucose (turning), oxygen (still).
  ctx.font = FD(650, 30);
  ctx.fillStyle = pal.ink;
  ctx.fillText("6", 22, 128);
  drawModel(ctx, SMALL.co2, 100, 118, 26, 0.5, pal, 0.25);
  leader(ctx, 100, 136, 100, 150, "carbon dioxide", pal);
  ctx.font = FD(650, 30);
  ctx.fillStyle = pal.ink;
  ctx.fillText("+", 92, 204);
  ctx.fillText("6", 22, 264);
  drawModel(ctx, SMALL.h2o, 100, 248, 30, 0.3, pal, 0.15);
  leader(ctx, 100, 268, 100, 284, "water", pal);
  ctx.strokeStyle = pal.sun;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(176, 196);
  ctx.lineTo(220, 196);
  ctx.moveTo(210, 188);
  ctx.lineTo(221, 196);
  ctx.lineTo(210, 204);
  ctx.stroke();
  drawModel(ctx, glucoseAtoms(), 332, 186, 54, th, pal);
  leader(ctx, 332, 250, 332, 292, "glucose · β-D, chair", pal);
  ctx.font = FD(650, 30);
  ctx.fillStyle = pal.ink;
  ctx.fillText("+", 438, 204);
  ctx.fillText("6", 466, 204);
  drawModel(ctx, SMALL.o2, 516, 192, 26, 0.6, pal, 0.2);
  leader(ctx, 516, 208, 516, 226, "oxygen", pal);
  ctx.fillStyle = pal.muted;
  ctx.font = F(500, 14);
  ctx.fillText("C grey · O red · H white · 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂", 22, h - 20);
}
function drawAiQuiz(ctx, p, pal) {
  const x = 646, y = 392, w = 340, h = 360;
  cardFrame(ctx, x, y, w, h, p, pal, "Quiz card · live in class");
  ctx.fillStyle = pal.ink;
  ctx.font = F(650, 21);
  ctx.fillText("Which gas do plants", 22, 72);
  ctx.fillText("give off in light?", 22, 100);
  ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"].forEach((o, i) => {
    const oy = 120 + i * 56;
    ctx.strokeStyle = i === 0 ? pal.mint : pal.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(22, oy, w - 44, 46, 12);
    ctx.stroke();
    ctx.fillStyle = pal.muted;
    ctx.font = F(650, 16);
    ctx.fillText("ABCD"[i], 38, oy + 29);
    ctx.fillStyle = pal.ink;
    ctx.font = F(550, 18);
    ctx.fillText(o, 66, oy + 29);
  });
}
function drawToast(ctx, p, pal) {
  const y = 804 + (1 - easeIO(p)) * 20;
  ctx.globalAlpha = Math.min(1, p * 2);
  ctx.fillStyle = pal.ink;
  ctx.beginPath();
  ctx.roundRect(62, y - 34, 430, 60, 30);
  ctx.fill();
  ctx.fillStyle = pal.paper;
  ctx.beginPath();
  ctx.roundRect(84, y - 22, 26, 34, 4);
  ctx.fill();
  ctx.fillStyle = pal.coral;
  ctx.fillRect(88, y - 4, 18, 8);
  ctx.fillStyle = pal.paper;
  ctx.font = F(600, 19);
  ctx.fillText("Handouts ready · Photosynthesis.pdf", 126, y + 3);
}

// -------------------------------------------------------- screen paint ---
const LOGO_DARK = new Path2D("M12 18A6 6 0 0 1 18 12H44L12 44Z");
const LOGO_MINT = new Path2D("M52 20V46A6 6 0 0 1 46 52H20Z");
function logo(ctx, x, y, s, pal) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = pal.ink;
  ctx.fill(LOGO_DARK);
  ctx.fillStyle = pal.mint;
  ctx.fill(LOGO_MINT);
  ctx.restore();
}
function pill(ctx, x, y, w, h, fill, stroke) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
/** The student's phone: the morning lesson replaying (1170×540 landscape). */
function paintPhone(ctx, W, H, st) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.drawImage(bbCanvas(W, H, st.theme), 0, 0);
  if (st.fade > 0) {
    const s = Math.min(W / 1600, H / 900) * 0.96, ox = (W - 1600 * s) / 2, oy = (H - 900 * s) / 2 + H * 0.02;
    ctx.setTransform(s, 0, 0, s, ox, oy);
    inkRender(ctx, st.tl, st.t, st.pal);
    const tp = inkTip(st.tl, st.t);
    if (tp && (tp.active || st.t - tp.end < 400)) drawPen(ctx, tp.x, tp.y, st.pal, { magic: false, down: tp.active });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    const k = W / 1170;
    ctx.font = F(600, 22 * k);
    ctx.fillStyle = st.pal.muted;
    ctx.fillText("Replay · Physics, Class 9 · 08:20", 30 * k, 42 * k);
    ctx.fillStyle = st.pal.mint;
    ctx.beginPath();
    ctx.arc(W - 40 * k, 35 * k, 6 * k, 0, Math.PI * 2);
    ctx.fill();
    if (st.fade < 1) {
      ctx.globalAlpha = 1 - st.fade;
      ctx.drawImage(bbCanvas(W, H, st.theme), 0, 0);
      ctx.globalAlpha = 1;
    }
  }
}
function toolIcons(ctx, x, n, pal) {
  for (let i = 0; i < n; i++) {
    const cx = x + i * 44;
    ctx.strokeStyle = pal.muted;
    ctx.lineWidth = 2;
    ctx.beginPath();
    switch (i % 5) {
      case 0: ctx.moveTo(cx - 8, 40); ctx.lineTo(cx + 8, 24); break;
      case 1: ctx.roundRect(cx - 9, 23, 18, 18, 4); break;
      case 2: ctx.arc(cx, 32, 9, 0, Math.PI * 2); break;
      case 3: ctx.moveTo(cx - 9, 40); ctx.lineTo(cx, 23); ctx.lineTo(cx + 9, 40); ctx.closePath(); break;
      default: ctx.moveTo(cx - 9, 28); ctx.lineTo(cx + 9, 28); ctx.moveTo(cx - 9, 36); ctx.lineTo(cx + 5, 36);
    }
    ctx.stroke();
  }
}
/** The teacher's laptop: Rupok board + the live player and Course37 panel, or the terminal. */
function paintLaptop(ctx, W, H, st) {
  const k = W / 1600, P = st.pal, split = st.split;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.drawImage(bbCanvas(W, H, st.theme), 0, 0);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  // Board content, clipped to the board area once the app chrome is in.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, lerp(1600, split, st.chrome), 900);
  ctx.clip();
  if (st.phase === "class") {
    inkRender(ctx, st.cls.tl, st.classT, P);
    const tp = inkTip(st.cls.tl, st.classT);
    if (tp && tp.active) {
      ctx.fillStyle = tp.c === "sky" ? P.sky : P.mint;
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const ai = st.ai;
    if (st.aiT < ai.create) inkRender(ctx, st.cls.tl, st.cls.M.end, P);
    else if (st.aiT < ai.page) {
      inkRender(ctx, st.cls.tl, st.cls.M.end, P);
      const e = easeIO(clamp((st.aiT - ai.create) / 0.5));
      ctx.drawImage(bbCanvas(W, H, st.theme), 0, 0, W, H * e, 0, 0, 1600, 900 * e);
    } else inkRender(ctx, ai.tl, (st.aiT - ai.page) * 1000, P);
  }
  ctx.restore();
  if (st.fade < 1) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1 - st.fade;
    ctx.drawImage(bbCanvas(W, H, st.theme), 0, 0);
    ctx.setTransform(k, 0, 0, k, 0, 0);
  }
  if (st.chrome <= 0.001) {
    ctx.globalAlpha = 1;
    return;
  }
  const a = st.chrome;
  const dark = st.theme === "dark";
  // Toolbar.
  ctx.globalAlpha = a;
  ctx.fillStyle = dark ? "rgba(255,255,255,.045)" : "rgba(0,0,0,.04)";
  ctx.fillRect(0, 0, 1600, 64);
  ctx.fillStyle = P.line;
  ctx.fillRect(0, 63, 1600, 1);
  logo(ctx, 14, 6, 0.8, P);
  ctx.fillStyle = P.ink;
  ctx.font = F(600, 21);
  ctx.fillText(st.title, 72, 40);
  if (st.phase === "class") {
    pill(ctx, 360, 11, 318, 42, dark ? "rgba(127,135,145,.16)" : "rgba(127,135,145,.14)");
    pill(ctx, 458, 15, 100, 34, P.mint);
    ctx.font = F(600, 19);
    ctx.fillStyle = P.muted;
    ctx.fillText("Prepare", 376, 39);
    ctx.fillText("Student", 578, 39);
    ctx.fillStyle = P.onMint;
    ctx.fillText("Teach", 480, 39);
    toolIcons(ctx, 728, 4, P);
    // "With Course37" and the LIVE dot.
    ctx.font = F(650, 20);
    const cw = measure("With Course37", F(650, 20)) + 36;
    pill(ctx, 1586 - cw, 12, cw, 40, null, P.mint);
    ctx.fillStyle = P.mint;
    ctx.fillText("With Course37", 1586 - cw + 18, 39);
    ctx.fillStyle = "#c92a2a";
    ctx.beginPath();
    ctx.arc(1586 - cw - 22, 32, 7, 0, Math.PI * 2);
    ctx.fill();
  } else {
    toolIcons(ctx, 690, [9, 4, 0][st.mode], P);
    if (st.mode === 2) {
      pill(ctx, 690, 14, 170, 36, null, P.line);
      ctx.fillStyle = P.ink;
      ctx.font = F(600, 16);
      ctx.fillText("▶  Replay  1×", 712, 38);
    }
    ctx.font = F(600, 16);
    ctx.fillStyle = P.muted;
    ctx.fillText("MCP server · on", 1430, 38);
    ctx.fillStyle = P.mint;
    ctx.beginPath();
    ctx.arc(1416, 32, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Right column: live player + Course37 panel, crossfading to the terminal.
  const cls = 1 - st.aiMix;
  if (cls > 0.001) {
    ctx.globalAlpha = a * cls;
    const x = split + 16, w = 1600 - split - 32;
    ctx.fillStyle = dark ? "#121518" : "#eceee9";
    ctx.fillRect(split, 64, 1600 - split, 836);
    ctx.fillStyle = "#050607";
    ctx.beginPath();
    ctx.roundRect(x, 80, w, w * 9 / 16, 12);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, 80, w, w * 9 / 16, 12);
    ctx.clip();
    const s = w / 1120;
    ctx.translate(x, 80 - 10 * s);
    ctx.scale(s, s);
    ctx.drawImage(bbCanvas(W, H, st.theme), 0, 0, W * 0.7, H, 0, 0, 1120, 900);
    inkRender(ctx, st.cls.tl, st.phase === "class" ? st.classT : st.cls.M.end, P);
    ctx.restore();
    ctx.globalAlpha = a * cls;
    pill(ctx, x + 14, 94, 92, 34, "#c92a2a");
    ctx.fillStyle = "#fff";
    ctx.font = F(700, 18);
    ctx.fillText("● LIVE", x + 27, 117);
    ctx.fillStyle = "rgba(255,255,255,.22)";
    ctx.fillRect(x + 14, 80 + w * 9 / 16 - 18, w - 28, 4);
    ctx.fillStyle = "#c92a2a";
    ctx.fillRect(x + 14, 80 + w * 9 / 16 - 18, (w - 28) * 0.62, 4);
    ctx.fillStyle = P.muted;
    ctx.font = F(500, 22);
    ctx.fillText("YouTube or Facebook Live", x, 80 + w * 9 / 16 + 36);
    const py = 80 + w * 9 / 16 + 92;
    ctx.fillStyle = P.ink;
    ctx.font = F(650, 30);
    ctx.fillText("Course37 · live class", x, py);
    ["Quiz from the slide", "Pass the pen", "Share class notes"].forEach((t, i) => {
      const on = st.action === i, ry = py + 26 + i * 86;
      pill(ctx, x, ry, w, 70, on ? P.mint : dark ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.04)", on ? null : P.line);
      ctx.fillStyle = on ? P.onMint : P.ink;
      ctx.font = F(600, 26);
      ctx.fillText(t, x + 60, ry + 44);
      ctx.beginPath();
      ctx.arc(x + 32, ry + 35, 9, 0, Math.PI * 2);
      ctx.fillStyle = on ? P.onMint : P.mint;
      ctx.fill();
      if (on && i === 2 && st.tap > 0 && st.tap < 1) {
        ctx.strokeStyle = P.mint;
        ctx.globalAlpha = a * cls * (1 - st.tap);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x + w * 0.62, ry + 35, 12 + st.tap * 70, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = a * cls;
      }
    });
  }
  if (st.aiMix > 0.001) {
    ctx.globalAlpha = a * st.aiMix;
    ctx.fillStyle = "#0b0e12";
    ctx.beginPath();
    ctx.roundRect(1006, 72, 588, 822, 16);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
/** The teacher's phone on its stand (portrait): student view, chat, or lock screen. */
function paintTPhone(ctx, W, H, st) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  const P = st.pal;
  ctx.fillStyle = st.kind === "lock" ? "#0b0f14" : st.kind === "chat" ? "#0f1316" : st.theme === "dark" ? "#121518" : "#eef0ec";
  ctx.fillRect(0, 0, W, H);
  const k = W / 300;
  ctx.scale(k, k);
  const fg = st.kind === "student" && st.theme !== "dark" ? "#15181b" : "#eef0f2";
  ctx.fillStyle = fg;
  ctx.font = F(600, 13);
  ctx.fillText(st.time, 22, 26);
  ctx.fillRect(250, 17, 24, 10);
  if (st.kind === "lock") {
    const g = ctx.createLinearGradient(0, 0, 0, 650);
    g.addColorStop(0, "#0b0f14");
    g.addColorStop(1, "#13202a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 40, 300, 610);
    ctx.fillStyle = "#eef0f2";
    ctx.font = FD(600, 72);
    ctx.textAlign = "center";
    ctx.fillText(st.time, 150, 200);
    ctx.textAlign = "left";
    return;
  }
  if (st.kind === "chat") {
    ctx.fillStyle = "#171c20";
    ctx.fillRect(0, 40, 300, 56);
    ctx.fillStyle = "#3ee6b0";
    ctx.beginPath();
    ctx.arc(34, 68, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#eef0f2";
    ctx.font = F(650, 15);
    ctx.fillText("Class 10 · ICT", 58, 64);
    ctx.fillStyle = "#8b939e";
    ctx.font = F(500, 12);
    ctx.fillText("students", 58, 82);
    return;
  }
  // Student view: what a student's phone shows during the class.
  ctx.fillStyle = P.mint;
  ctx.font = F(650, 14);
  ctx.fillText("Course37 · student view", 18, 62);
  const bw = 268, bh = bw * (836 / Math.max(1, st.split));
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(16, 80, bw, bh, 10);
  ctx.clip();
  ctx.drawImage(st.lap, 0, 64 * (st.lap.width / 1600), st.split * (st.lap.width / 1600), 836 * (st.lap.width / 1600), 16, 80, bw, bh);
  ctx.restore();
  ctx.strokeStyle = P.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(16, 80, bw, bh, 10);
  ctx.stroke();
  const y = 80 + bh + 26;
  if (st.pen > 0) {
    ctx.globalAlpha = Math.min(1, st.pen * 2);
    pill(ctx, 16, y, 268, 54, P.sky50, P.sky);
    ctx.fillStyle = P.sky;
    ctx.font = F(650, 17);
    ctx.fillText("Your turn: write on the board", 34, y + 33);
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = P.muted;
    ctx.font = F(500, 14);
    ctx.fillText("Following the slides · live", 18, y + 20);
  }
}
/** The delta's screens (atlas 1024 × 656): four laptop cells (256 × 160) on top, four portrait
 *  phone cells (256 × 496) below. 0, 1 · tonight's class notes (the page, the PDF); 2 · a .rpk
 *  replay; 3 · rupok.app/open. Students' screens are lit pages in both themes: a phone in
 *  the dark is the brightest thing in the room. */
const ATLAS = { W: 1024, H: 656, LH: 160, PH: 496 };
function atlasRect(fr, phone) {
  return phone ? [fr * 256, ATLAS.LH, 256, ATLAS.PH] : [fr * 256, 0, 256, ATLAS.LH];
}
function paintAtlas(ctx, theme, pal, cls) {
  const P = LIGHT, page = "#f3f6f4", ink = "#15181b";
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, ATLAS.W, ATLAS.H);
  const header = (w, h, text, pdf) => {
    ctx.fillStyle = pdf ? "#2b3036" : "#0ca678";
    ctx.fillRect(0, 0, w, h);
    logo(ctx, h * 0.18, h * 0.16, (h * 0.68) / 64, { ink: "#ffffff", mint: pdf ? "#3ee6b0" : "#c3fae8" });
    ctx.fillStyle = "#ffffff";
    ctx.font = F(650, Math.round(h * 0.42));
    ctx.textBaseline = "middle";
    ctx.fillText(text, h * 0.95, h * 0.52);
    ctx.textBaseline = "alphabetic";
  };
  const lesson = (x, y, s, t, crop) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(crop[0], crop[1], crop[2], crop[3]);
    ctx.clip();
    ctx.translate(x, y);
    ctx.scale(s, s);
    inkRender(ctx, cls.tl, t, P);
    ctx.restore();
  };
  for (let f = 0; f < 4; f++) {
    for (const phone of [false, true]) {
      const [x0, y0, w, h] = atlasRect(f, phone);
      ctx.save();
      ctx.translate(x0, y0);
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.clip();
      ctx.fillStyle = f === 1 ? "#dfe3e1" : page;
      ctx.fillRect(0, 0, w, h);
      const hh = phone ? 40 : 22;
      if (f === 0 || f === 1) {
        header(w, hh, f === 0 ? "Class notes · Class 10 ICT" : "Number systems.pdf", f === 1);
        if (f === 1) {
          // The PDF in a viewer: a white page on grey, with a shadow.
          const px = phone ? 14 : 30, py = hh + (phone ? 16 : 8), pw = w - px * 2, ph = phone ? 300 : h - hh - 16;
          ctx.fillStyle = "rgba(0,0,0,.18)";
          ctx.fillRect(px + 2, py + 3, pw, ph);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(px, py, pw, ph);
          const s = pw / 1000;
          lesson(px - 50 * s, py - 70 * s, s, cls.M.end, [px, py, pw, ph]);
          if (phone) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(px, py + ph + 12, pw, 110);
            ctx.fillStyle = "rgba(0,0,0,.18)";
            ctx.fillRect(px + 2, py + ph + 122, pw, 3);
          }
        } else {
          const s = phone ? 252 / 1000 : 240 / 1000;
          lesson(phone ? 2 - 50 * s : 8 - 50 * s, hh + (phone ? 6 : 0) - 70 * s, s, cls.M.end, [0, hh, w, h - hh]);
          if (phone) {
            pill(ctx, 16, h - 104, w - 32, 38, "#0ca678");
            pill(ctx, 16, h - 56, w - 32, 38, null, "#0ca678");
            ctx.font = F(650, 15);
            ctx.textAlign = "center";
            ctx.fillStyle = "#ffffff";
            ctx.fillText("Copy to my Rupok", w / 2, h - 80);
            ctx.fillStyle = "#0b7d5c";
            ctx.fillText("Download PDF", w / 2, h - 32);
            ctx.textAlign = "left";
          }
        }
      } else if (f === 2) {
        header(w, hh, "Replay · Number systems.rpk", false);
        const s = phone ? 252 / 1000 : 240 / 1000;
        lesson(phone ? 2 - 50 * s : 8 - 50 * s, hh + (phone ? 40 : 0) - 70 * s, s, cls.M.write, [0, hh, w, h - hh]);
        const by = h - (phone ? 46 : 20);
        ctx.fillStyle = "rgba(21,24,27,.08)";
        ctx.fillRect(0, by - (phone ? 18 : 10), w, phone ? 64 : 30);
        ctx.fillStyle = ink;
        ctx.beginPath();
        const tr = phone ? 9 : 6;
        ctx.moveTo(12, by - tr);
        ctx.lineTo(12 + tr * 1.6, by);
        ctx.lineTo(12, by + tr);
        ctx.fill();
        const bx = 12 + tr * 2.6, bw = w - bx - (phone ? 52 : 40);
        ctx.fillStyle = "rgba(21,24,27,.18)";
        ctx.fillRect(bx, by - 2, bw, 4);
        ctx.fillStyle = "#0ca678";
        ctx.fillRect(bx, by - 2, bw * 0.58, 4);
        ctx.beginPath();
        ctx.arc(bx + bw * 0.58, by, phone ? 7 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = ink;
        ctx.font = F(700, phone ? 16 : 12);
        ctx.fillText("2×", w - (phone ? 40 : 30), by + 5);
      } else {
        ctx.fillStyle = page;
        ctx.fillRect(0, 0, w, h);
        logo(ctx, w / 2 - (phone ? 30 : 20), h * (phone ? 0.26 : 0.12), phone ? 0.95 : 0.62, { ink, mint: "#0ca678" });
        ctx.textAlign = "center";
        ctx.fillStyle = ink;
        ctx.font = F(700, phone ? 22 : 20);
        ctx.fillText("rupok.app/open", w / 2, h * (phone ? 0.52 : 0.68));
        ctx.fillStyle = "#5f6670";
        ctx.font = F(500, phone ? 13 : 12);
        ctx.fillText("Open a .rpk lesson", w / 2, h * (phone ? 0.58 : 0.8));
        ctx.fillText("No account", w / 2, h * (phone ? 0.62 : 0.9));
        if (phone) {
          pill(ctx, 24, h * 0.7, w - 48, 40, "#0ca678");
          ctx.fillStyle = "#ffffff";
          ctx.font = F(650, 15);
          ctx.fillText("Choose a .rpk file", w / 2, h * 0.7 + 25);
        }
        ctx.textAlign = "left";
      }
      ctx.restore();
    }
  }
}

// ------------------------------------------------------------ 3D: sets ---
// Anchors (metres, world space) shared by the set builders, the camera
// (cover poses) and the DOM pinning, so all three always agree.
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const ANCH = {
  phoneA: { pos: V3(0.04, 0.808, -0.129).add(OA), rot: new THREE.Euler(-0.244, 0, 0), local: V3(0, 0, 0.0043), w: 0.15, h: 0.0692 },
  tphone: { pos: V3(0.4, 0.85, -0.22).add(OB), rot: new THREE.Euler(-0.244, -0.3, 0, "YXZ"), local: V3(0, 0, 0.0043), w: 0.069, h: 0.15 },
  laptop: { pos: V3(-0.1, TOP, -0.02).add(OB), hinge: V3(0, 0.016, -0.109), rot: new THREE.Euler(-0.26, 0, 0), local: V3(0, 0.1115, 0.0083), w: 0.29, h: 0.163 },
};
// The pen tablet (set-B local): its active area maps to the laptop's board.
const TAB_POS = V3(0.28, TOP, 0.14), TAB_YAW = -0.12, TAB_W = 0.2, TAB_H = 0.13, TAB_OX = 0.012;
/** Board canvas point → world point on the tablet's active area (lift in metres). */
function tabletPoint(bx, by, lift, out) {
  const lx = TAB_OX + (bx / 1120 - 0.5) * TAB_W, lz = ((by - 64) / 836 - 0.5) * TAB_H;
  const c = Math.cos(TAB_YAW), s = Math.sin(TAB_YAW);
  return out.set(TAB_POS.x + lx * c + lz * s, TOP + 0.0082 + lift, TAB_POS.z - lx * s + lz * c).add(OB);
}
/** A screen's frame: centre, normal, up, right, size. */
function frameOf(name) {
  const a = ANCH[name], q = new THREE.Quaternion().setFromEuler(a.rot);
  const base = a.hinge ? a.pos.clone().add(a.hinge) : a.pos.clone();
  return {
    c: base.add(a.local.clone().applyQuaternion(q)),
    n: V3(0, 0, 1).applyQuaternion(q),
    u: V3(0, 1, 0).applyQuaternion(q),
    r: V3(1, 0, 0).applyQuaternion(q),
    w: a.w,
    h: a.h,
    q,
  };
}
/** A point on a screen from canvas coordinates (cx, cy in a cw × ch canvas). */
function screenPoint(fr, cx, cy, cw, ch, lift = 0.002, out = new THREE.Vector3()) {
  return out
    .copy(fr.c)
    .addScaledVector(fr.r, (cx / cw - 0.5) * fr.w)
    .addScaledVector(fr.u, (0.5 - cy / ch) * fr.h)
    .addScaledVector(fr.n, lift);
}

function makeBag() {
  const geos = new Set(), mats = new Set(), texs = new Set();
  return {
    g: (x) => (geos.add(x), x),
    m: (x) => (mats.add(x), x),
    t: (x) => (texs.add(x), x),
    dispose() {
      geos.forEach((x) => x.dispose());
      mats.forEach((x) => x.dispose());
      texs.forEach((x) => x.dispose());
      geos.clear();
      mats.clear();
      texs.clear();
    },
  };
}
function texOf(canvas, { srgb = true, repeat = null, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.anisotropy = aniso;
  return t;
}
function screenTexOf(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}
/**
 * A device screen. In composer mode OutputPass tone maps the whole frame with
 * Khronos PBR Neutral, whose toe crushes the blackboard #17191c to near black
 * and whose shoulder dims the whiteboard. The screen pre-applies the curve's
 * inverse (and the exposure) so a cover pose lands on the Blank Board exactly,
 * as classroom/hall/sketch do. uGlow is the HDR multiplier (phone glow).
 */
const INV_NEUTRAL = `
uniform float uInv; uniform float uExpo; uniform float uGlow; uniform float uCap;
vec3 invNeutral(vec3 c) {
  const float S = 0.76;
  const float d = 0.24;
  float np = max(c.r, max(c.g, c.b));
  if (np >= S) { float n2 = min(np, 0.996); float peak = d * d / (1.0 - n2) - d + S; c *= peak / max(np, 1e-5); }
  float m = min(c.r, min(c.g, c.b));
  float off = m < 0.04 ? 0.4 * sqrt(max(m, 0.0)) - m : 0.04;
  return c + off;
}`;
function screenMatOf(tex) {
  const U = { uInv: { value: 0 }, uExpo: { value: 1 }, uGlow: { value: 1 }, uCap: { value: 1 } };
  const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\n${INV_NEUTRAL}`)
      .replace("#include <opaque_fragment>", "outgoingLight = (uInv > 0.5 ? min(invNeutral(outgoingLight) / uExpo, vec3(uCap)) : outgoingLight) * uGlow;\n#include <opaque_fragment>");
  };
  m.userData.U = U;
  return m;
}
const rbox = (w, h, d, r = 0.004, s = 2) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
const at = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => {
  if (rx || ry || rz) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  return geo.translate(x, y, z);
};
function cylBetween(a, b, r, radial = 12) {
  const d = V3(b.x - a.x, b.y - a.y, b.z - a.z), len = d.length();
  const geo = new THREE.CylinderGeometry(r, r, len, radial, 1);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize()));
  return geo.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const lathe = (pts, n = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
// RoundedBoxGeometry is non-indexed in r187 while Cylinder/Lathe/Sphere/Plane are
// indexed; mergeGeometries refuses a mix, so everything goes in non-indexed.
const merge = (list) => {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of flat) for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k);
  const m = mergeGeometries(flat, false);
  list.forEach((g) => g.dispose());
  flat.forEach((g) => g.dispose());
  if (!m) throw new Error("night: mergeGeometries failed");
  return m;
};
/** Instanced contact-shadow quads: [x, y, z, sx, sz, opacity] in set-local metres. */
function contactShadows(bag, list) {
  const tex = bag.t(texOf(cached("contact", () => radialCanvas(128, [[0, "rgba(0,0,0,.62)"], [0.5, "rgba(0,0,0,.3)"], [1, "rgba(0,0,0,0)"]])), { srgb: true }));
  const geo = bag.g(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const mat = bag.m(new THREE.MeshBasicMaterial({ map: tex, color: 0x000000, transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }));
  const im = new THREE.InstancedMesh(geo, mat, list.length), m4 = new THREE.Matrix4();
  list.forEach(([x, y, z, sx, sz], i) => im.setMatrixAt(i, m4.compose(V3(x, y + 0.0006, z), new THREE.Quaternion(), V3(sx, 1, sz))));
  im.renderOrder = 1;
  return im;
}
/** A phone stand: base plate, angled back support and lip (aluminium), at the origin on its surface. */
function standGeo() {
  return [
    at(rbox(0.074, 0.006, 0.078, 0.002), 0, 0.003, 0),
    at(rbox(0.062, 0.055, 0.005, 0.002), 0, 0.032, -0.024, -0.3),
    at(rbox(0.074, 0.014, 0.012, 0.003), 0, 0.009, 0.024),
  ];
}
function deviceMeshes(bag, { w, h, sw, sh, screenTex, body, hi, env }) {
  const grp = new THREE.Group();
  const bodyMesh = new THREE.Mesh(bag.g(rbox(w, h, 0.008, 0.0035, 3)), body);
  bodyMesh.castShadow = true;
  const screenMat = bag.m(screenMatOf(screenTex));
  const screen = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(sw, sh)), screenMat);
  screen.position.z = 0.0043;
  const glassMat = bag.m(
    hi
      ? new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, transparent: true, opacity: 0.06, envMapIntensity: 0.25, depthWrite: false })
      : new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.06, envMapIntensity: 0.25, depthWrite: false }),
  );
  const glass = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(w - 0.002, h - 0.002)), glassMat);
  glass.position.z = 0.0046;
  grp.add(bodyMesh, screen, glass);
  return { grp, screen, screenMat, glass, glassMat };
}

/** Splits wall rectangles [x0, x1, y0, y1] at the dado line into painted and plaster planes. */
function wallPlanes(rects, place, dadoH) {
  const dado = [], plaster = [];
  for (const [x0, x1, y0, y1] of rects) {
    const cut = (a, b, list) => b - a > 1e-3 && list.push(place(new THREE.PlaneGeometry(x1 - x0, b - a), (x0 + x1) / 2, (a + b) / 2));
    cut(y0, Math.min(y1, dadoH), dado);
    cut(Math.max(y0, dadoH), y1, plaster);
  }
  return { dado, plaster };
}
/** Applies a yaw and a position to a geometry list (local → set space). */
function placeAll(list, x, y, z, yaw = 0, pitch = 0) {
  const m = new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ")), V3(1, 1, 1));
  return list.map((g) => g.applyMatrix4(m));
}

/** A · the student's table at dusk (19:30). */
function buildA(env3) {
  const bag = makeBag(), g = new THREE.Group(), hi = env3.tier === "high", shadows = env3.tier !== "low";
  g.name = "setA";
  g.position.copy(OA);
  const plasterC = cached("plaster", () => plasterCanvas(3, "#ffffff"));
  const plasterT = bag.t(texOf(plasterC, { repeat: [7, 7] }));
  const bumpT = bag.t(texOf(plasterC, { repeat: [7, 7], srgb: false }));
  const wall = bag.m(new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.94, map: plasterT, bumpMap: bumpT, bumpScale: 0.5, side: THREE.DoubleSide }));
  const dadoMat = bag.m(new THREE.MeshStandardMaterial({ color: 0x7fa38f, roughness: 0.78, map: plasterT, bumpMap: bumpT, bumpScale: 0.3, side: THREE.DoubleSide }));
  // Back wall with the window opening (x −0.45…0.65, y 1.0…2.05), left wall, ceiling.
  const back = wallPlanes([[-1.85, -0.45, 0, 2.75], [0.65, 2.15, 0, 2.75], [-0.45, 0.65, 0, 1.0], [-0.45, 0.65, 2.05, 2.75]], (pg, x, y) => pg.translate(x, y, -0.42), 0.9);
  const side = wallPlanes([[-0.42, 2.18, 0, 2.75]], (pg, z, y) => pg.rotateY(Math.PI / 2).translate(-1.1, y, z), 0.9);
  const walls = new THREE.Mesh(bag.g(merge([...back.plaster, ...side.plaster, at(new THREE.PlaneGeometry(3.8, 2.6), 0.3, 2.75, 0.9, Math.PI / 2)])), wall);
  walls.receiveShadow = shadows;
  const dado = new THREE.Mesh(bag.g(merge([...back.dado, ...side.dado])), dadoMat);
  dado.receiveShadow = shadows;
  const floorT = bag.t(texOf(cached("terrazzo", terrazzoCanvas), { repeat: [6, 6] }));
  const floor = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2).translate(0.3, 0, 0.9)), bag.m(new THREE.MeshStandardMaterial({ map: floorT, roughness: 0.55, metalness: 0 })));
  floor.receiveShadow = shadows;
  // Window: a painted iron frame, a concrete sill and the green grill (7 round bars + one band).
  const grillMat = bag.m(new THREE.MeshStandardMaterial({ color: 0x2f6b4f, roughness: 0.48, metalness: 0.35 }));
  const grill = [];
  for (let i = 0; i < 7; i++) grill.push(cylBetween(V3(-0.39 + i * 0.163, 1.02, -0.45), V3(-0.39 + i * 0.163, 2.04, -0.45), 0.007, 10));
  grill.push(at(rbox(1.1, 0.025, 0.012, 0.003), 0.1, 1.7, -0.45));
  grill.push(at(rbox(1.16, 0.04, 0.07, 0.006), 0.1, 2.07, -0.43));
  grill.push(at(rbox(0.04, 1.08, 0.07, 0.006), -0.47, 1.53, -0.43), at(rbox(0.04, 1.08, 0.07, 0.006), 0.67, 1.53, -0.43));
  const grills = new THREE.Mesh(bag.g(merge(grill)), grillMat);
  grills.castShadow = shadows;
  const sill = new THREE.Mesh(bag.g(at(rbox(1.22, 0.035, 0.12, 0.008), 0.1, 0.99, -0.38)), bag.m(new THREE.MeshStandardMaterial({ color: 0xbdb6a8, roughness: 0.8 })));
  sill.receiveShadow = shadows;
  const skyMat = bag.m(new THREE.MeshBasicMaterial({ map: bag.t(texOf(cached("dusk", duskCanvas))), fog: false }));
  const sky = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(8, 4).translate(0.1, 1.7, -6)), skyMat);
  // Table (teak), legs instanced, an apron under the top.
  const woodT = bag.t(texOf(cached("teak", () => woodCanvas(9, "#7a4b2a", "#2e1a0e")), { aniso: 8 }));
  const wood = bag.m(hi ? new THREE.MeshPhysicalMaterial({ map: woodT, roughness: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.45 }) : new THREE.MeshStandardMaterial({ map: woodT, roughness: 0.52 }));
  const top = new THREE.Mesh(bag.g(merge([at(rbox(0.9, 0.028, 0.6, 0.006), 0, TOP - 0.014, 0), at(rbox(0.82, 0.07, 0.02, 0.004), 0, TOP - 0.063, 0.27), at(rbox(0.82, 0.07, 0.02, 0.004), 0, TOP - 0.063, -0.27), at(rbox(0.02, 0.07, 0.52, 0.004), 0.42, TOP - 0.063, 0), at(rbox(0.02, 0.07, 0.52, 0.004), -0.42, TOP - 0.063, 0)])), wood);
  top.receiveShadow = shadows;
  top.castShadow = shadows;
  const legs = new THREE.InstancedMesh(bag.g(rbox(0.04, TOP - 0.03, 0.04, 0.004)), wood, 4), m4 = new THREE.Matrix4();
  [[-0.41, -0.26], [0.41, -0.26], [-0.41, 0.26], [0.41, 0.26]].forEach(([x, z], i) => legs.setMatrixAt(i, m4.makeTranslation(x, (TOP - 0.03) / 2, z)));
  legs.castShadow = shadows;
  // The open exercise book.
  const pg = new THREE.PlaneGeometry(0.34, 0.24, 24, 1), pos = pg.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.007 * Math.sin((Math.PI * Math.abs(pos.getX(i))) / 0.17));
  pg.computeVertexNormals();
  pg.rotateX(-Math.PI / 2);
  const book = new THREE.Mesh(bag.g(at(pg, -0.12, TOP + 0.005, 0.12, 0, 0.12)), bag.m(new THREE.MeshStandardMaterial({ map: bag.t(texOf(cached("book", bookCanvas), { aniso: 8 })), roughness: 0.92 })));
  book.receiveShadow = shadows;
  const cover = new THREE.Mesh(bag.g(at(rbox(0.352, 0.004, 0.25, 0.0015), -0.12, TOP + 0.002, 0.12, 0, 0.12)), bag.m(new THREE.MeshStandardMaterial({ color: 0x2f5d8a, roughness: 0.6 })));
  const geoBox = new THREE.Mesh(bag.g(at(rbox(0.17, 0.022, 0.085, 0.004), 0.27, TOP + 0.011, 0.19, 0, -0.32)), bag.m(new THREE.MeshStandardMaterial({ map: bag.t(texOf(cached("geolid", geoLidCanvas))), roughness: 0.35, metalness: 0.55 })));
  geoBox.castShadow = shadows;
  // A Bangladeshi steel glass: rolled lip, three pressed rings, water inside.
  const GL = V3(-0.37, TOP, 0.17);
  const steel = bag.m(new THREE.MeshStandardMaterial({ color: 0xc9cdd1, metalness: 1, roughness: 0.18, envMapIntensity: 1.2 }));
  const prof = [[0, 0], [0.027, 0], [0.0295, 0.0015], [0.0302, 0.004]];
  for (const y of [0.028, 0.056, 0.084]) {
    const r0 = 0.0302 + (y / 0.108) * 0.0056;
    prof.push([r0, y - 0.003], [r0 + 0.0011, y - 0.0012], [r0 + 0.0011, y + 0.0012], [r0, y + 0.003]);
  }
  prof.push([0.0358, 0.106], [0.0368, 0.1085], [0.0366, 0.1105], [0.0355, 0.111], [0.0346, 0.1095], [0.0343, 0.106], [0.0292, 0.006], [0, 0.006]);
  const glassG = new THREE.Mesh(bag.g(at(lathe(prof, 48), GL.x, GL.y, GL.z)), steel);
  glassG.castShadow = shadows;
  const water = new THREE.Mesh(bag.g(new THREE.CircleGeometry(0.0332, 32).rotateX(-Math.PI / 2).translate(GL.x, TOP + 0.08, GL.z)), bag.m(new THREE.MeshStandardMaterial({ color: 0x6f8794, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.75 })));
  // Phone on its stand.
  const standMat = bag.m(new THREE.MeshStandardMaterial({ color: 0xb4b9bf, metalness: 1, roughness: 0.45, envMapIntensity: 0.4 }));
  const stand = new THREE.Mesh(bag.g(merge(standGeo().map((x) => x.translate(0.04, TOP, -0.12)))), standMat);
  stand.castShadow = shadows;
  const phoneTex = bag.t(screenTexOf(env3.phoneCv));
  const body = bag.m(new THREE.MeshStandardMaterial({ color: 0x2b2f35, metalness: 0.85, roughness: 0.34 }));
  const phone = deviceMeshes(bag, { w: 0.16, h: 0.075, sw: ANCH.phoneA.w, sh: ANCH.phoneA.h, screenTex: phoneTex, body, hi, env: 0.9 });
  phone.grp.position.copy(ANCH.phoneA.pos).sub(OA);
  phone.grp.rotation.copy(ANCH.phoneA.rot);
  // Ceiling fan: down-rod, enamel motor bowl, three pitched blades, blur disc.
  const enamel = bag.m(new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.38, metalness: 0 }));
  const FAN = V3(0.05, 2.36, 0.05);
  const fanBody = new THREE.Mesh(
    bag.g(merge([cylBetween(V3(FAN.x, 2.75, FAN.z), V3(FAN.x, 2.42, FAN.z), 0.012), at(lathe([[0, 0.05], [0.05, 0.05], [0.1, 0.028], [0.112, 0], [0.098, -0.028], [0.04, -0.042], [0, -0.042]], 32), FAN.x, 2.4, FAN.z), at(lathe([[0, 0], [0.06, 0], [0.05, -0.04], [0, -0.04]], 24), FAN.x, 2.75, FAN.z)])),
    enamel,
  );
  const bladeMat = bag.m(new THREE.MeshStandardMaterial({ color: 0xeeece4, roughness: 0.42, transparent: true }));
  const blades = [];
  for (let i = 0; i < 3; i++) {
    const b = rbox(0.6, 0.004, 0.11, 0.0018);
    b.applyMatrix4(new THREE.Matrix4().makeRotationX((12 * Math.PI) / 180));
    b.applyMatrix4(new THREE.Matrix4().makeRotationZ((-3 * Math.PI) / 180));
    b.translate(0.42, 0, 0);
    b.applyMatrix4(new THREE.Matrix4().makeRotationY((i * 2 * Math.PI) / 3));
    blades.push(b);
  }
  const fan = new THREE.Mesh(bag.g(merge(blades)), bladeMat);
  fan.position.copy(FAN);
  fan.castShadow = shadows;
  const discMat = bag.m(new THREE.MeshBasicMaterial({ map: bag.t(texOf(cached("blurdisc", blurDiscCanvas))), transparent: true, depthWrite: false, opacity: 0, color: 0xd8d6cf }));
  const disc = new THREE.Mesh(bag.g(new THREE.CircleGeometry(0.73, 48).rotateX(Math.PI / 2)), discMat);
  disc.position.copy(FAN).y -= 0.004;
  // The rechargeable LED lamp every Bangladeshi home keeps for load-shedding: a white
  // rectangular body with a diffuser panel, a carry handle and a fold-out stand.
  const plastic = bag.m(hi ? new THREE.MeshPhysicalMaterial({ color: 0xf1f0ec, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.3 }) : new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.4 }));
  const LAMP = V3(-0.3, TOP, -0.16), LYAW = 0.72, LTILT = -0.16;
  const lampParts = [
    at(rbox(0.16, 0.09, 0.046, 0.012, 3), 0, 0.072, 0, LTILT),
    at(rbox(0.12, 0.012, 0.05, 0.004), 0, 0.006, 0.006),
    at(rbox(0.012, 0.03, 0.012, 0.003), -0.05, 0.022, 0.0, LTILT), at(rbox(0.012, 0.03, 0.012, 0.003), 0.05, 0.022, 0.0, LTILT),
    at(new THREE.TorusGeometry(0.03, 0.0045, 8, 24, Math.PI), 0, 0.118, -0.006, LTILT),
    at(rbox(0.1, 0.07, 0.004, 0.003), 0, 0.045, -0.052, 0.45),
  ];
  const lampBody = new THREE.Mesh(bag.g(merge(placeAll(lampParts, LAMP.x, LAMP.y, LAMP.z, LYAW))), plastic);
  lampBody.castShadow = shadows;
  const ledMat = bag.m(new THREE.MeshBasicMaterial({ map: bag.t(texOf(cached("ledpanel", ledPanelCanvas))), color: new THREE.Color(K.k6000), toneMapped: false }));
  const led = new THREE.Mesh(bag.g(placeAll([at(new THREE.PlaneGeometry(0.136, 0.064), 0, 0.0758, 0.0246, LTILT)], LAMP.x, LAMP.y, LAMP.z, LYAW)[0]), ledMat);
  const calendar = new THREE.Mesh(bag.g(at(new THREE.PlaneGeometry(0.3, 0.45), -1.095, 1.62, -0.05, 0, Math.PI / 2)), bag.m(new THREE.MeshStandardMaterial({ map: bag.t(texOf(cached("calendar", calendarCanvas))), roughness: 0.8 })));
  const contacts = contactShadows(bag, [
    [-0.12, TOP, 0.12, 0.44, 0.32], [0.27, TOP, 0.19, 0.24, 0.15], [GL.x, TOP, GL.z, 0.12, 0.12], [LAMP.x, TOP, LAMP.z, 0.24, 0.16], [0.04, TOP, -0.12, 0.13, 0.12],
    [0, 0, 0, 1.15, 0.85], [-0.41, 0, -0.26, 0.12, 0.12], [0.41, 0, -0.26, 0.12, 0.12], [-0.41, 0, 0.26, 0.12, 0.12], [0.41, 0, 0.26, 0.12, 0.12],
  ]);
  g.add(walls, dado, floor, grills, sill, sky, top, legs, book, cover, geoBox, glassG, water, stand, phone.grp, fanBody, fan, disc, lampBody, led, calendar, contacts);
  // Lights.
  const hemi = new THREE.HemisphereLight(0x6a7fae, 0x2a2420, 0.5);
  const dusk = new THREE.DirectionalLight(new THREE.Color(K.k9000), 0.7);
  dusk.position.set(-0.4, 3.2, -4);
  dusk.target.position.set(0, TOP, 0);
  const bulb = new THREE.PointLight(new THREE.Color(K.k3000), 9, 0, 2);
  bulb.position.set(0.25, 2.25, 0.55);
  const fwd = V3(Math.sin(LYAW), 0, Math.cos(LYAW));
  const ledLight = new THREE.SpotLight(new THREE.Color(K.k6000), 0, 0, 0.62, 0.85, 2);
  ledLight.position.set(LAMP.x, LAMP.y + 0.075, LAMP.z).addScaledVector(fwd, 0.035);
  ledLight.target.position.set(LAMP.x, TOP, LAMP.z).addScaledVector(fwd, 0.42);
  if (shadows) {
    ledLight.castShadow = true;
    ledLight.shadow.mapSize.set(1024, 1024);
    ledLight.shadow.bias = -0.0004;
    ledLight.shadow.normalBias = 0.02;
    ledLight.shadow.radius = 5;
    ledLight.shadow.camera.near = 0.02;
    ledLight.shadow.camera.far = 3;
  }
  g.add(hemi, dusk, dusk.target, bulb, ledLight, ledLight.target);
  return {
    name: "A",
    group: g,
    bag,
    phoneTex,
    phone,
    fan,
    bladeMat,
    discMat,
    ledMat,
    skyMat,
    lights: { hemi, dusk, bulb, ledLight },
    shadowLight: ledLight,
  };
}

/** B · the teacher's desk at night (21:40 / 23:10). */
function buildB(env3) {
  const bag = makeBag(), g = new THREE.Group(), hi = env3.tier === "high", shadows = env3.tier !== "low";
  g.name = "setB";
  const L = (v) => v.clone().sub(OB); // world anchor → set-local
  const plasterC = cached("plaster", () => plasterCanvas(3, "#ffffff"));
  const plasterT = bag.t(texOf(plasterC, { repeat: [7, 7] }));
  const bumpT = bag.t(texOf(plasterC, { repeat: [7, 7], srgb: false }));
  // Back wall with the window opening (x 0.1…1.2, y 0.9…2.02): a low Dhaka window over the desk,
  // so the city sits behind the phone in the close shots; a warm-grey painted dado.
  const back = wallPlanes([[-1.4, 0.1, 0, 2.8], [1.2, 1.8, 0, 2.8], [0.1, 1.2, 0, 0.9], [0.1, 1.2, 2.02, 2.8]], (pg, x, y) => pg.translate(x, y, -0.42), 0.9);
  const walls = new THREE.Mesh(bag.g(merge(back.plaster)), bag.m(new THREE.MeshStandardMaterial({ color: 0xd8d0bf, roughness: 0.93, map: plasterT, bumpMap: bumpT, bumpScale: 0.5, side: THREE.DoubleSide })));
  walls.receiveShadow = shadows;
  const dado = new THREE.Mesh(bag.g(merge(back.dado)), bag.m(new THREE.MeshStandardMaterial({ color: 0x8b8275, roughness: 0.8, map: plasterT, bumpMap: bumpT, bumpScale: 0.3, side: THREE.DoubleSide })));
  dado.receiveShadow = shadows;
  const floorT = bag.t(texOf(cached("floorB", () => woodCanvas(13, "#3b2a1d", "#120b06")), { repeat: [3, 2] }));
  const floor = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(4, 3).rotateX(-Math.PI / 2).translate(0.2, 0, 1.0)), bag.m(new THREE.MeshStandardMaterial({ map: floorT, roughness: 0.6 })));
  floor.receiveShadow = shadows;
  // A painted iron window frame (slim sill, mullion) with the green grill of a Dhaka flat.
  const frameParts = [
    at(rbox(1.16, 0.035, 0.06, 0.006), 0.65, 2.04, -0.43), at(rbox(1.18, 0.018, 0.07, 0.005), 0.65, 0.893, -0.405),
    at(rbox(0.035, 1.14, 0.06, 0.006), 0.09, 1.46, -0.43), at(rbox(0.035, 1.14, 0.06, 0.006), 1.21, 1.46, -0.43), at(rbox(0.022, 1.12, 0.04, 0.004), 0.65, 1.46, -0.44),
  ];
  for (let i = 0; i < 6; i++) frameParts.push(cylBetween(V3(0.17 + i * 0.193, 0.905, -0.46), V3(0.17 + i * 0.193, 2.02, -0.46), 0.005, 8));
  frameParts.push(at(rbox(1.1, 0.016, 0.01, 0.003), 0.65, 1.42, -0.46));
  const winFrame = new THREE.Mesh(bag.g(merge(frameParts)), bag.m(new THREE.MeshStandardMaterial({ color: 0x2c4a3e, roughness: 0.45, metalness: 0.3 })));
  const winGlass = new THREE.Mesh(bag.g(at(new THREE.PlaneGeometry(1.1, 1.12), 0.65, 1.46, -0.425)), bag.m(new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false })));
  const cityMat = bag.m(new THREE.MeshBasicMaterial({ map: bag.t(texOf(cached("city", cityCanvas))), fog: false, transparent: true, color: 0xffffff }));
  const city = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(9, 4.5).translate(0.65, 1.6, -6)), cityMat);
  // Desk.
  const woodT = bag.t(texOf(cached("deskwood", () => woodCanvas(5, "#6a4630", "#24150b")), { aniso: 8 }));
  const wood = bag.m(hi ? new THREE.MeshPhysicalMaterial({ map: woodT, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5 }) : new THREE.MeshStandardMaterial({ map: woodT, roughness: 0.5 }));
  const desk = new THREE.Mesh(bag.g(at(rbox(1.4, 0.035, 0.7, 0.006), 0, TOP - 0.0175, 0)), wood);
  desk.receiveShadow = shadows;
  const legs = new THREE.InstancedMesh(bag.g(rbox(0.045, TOP - 0.035, 0.045, 0.004)), wood, 4), m4 = new THREE.Matrix4();
  [[-0.64, -0.3], [0.64, -0.3], [-0.64, 0.3], [0.64, 0.3]].forEach(([x, z], i) => legs.setMatrixAt(i, m4.makeTranslation(x, (TOP - 0.035) / 2, z)));
  // Laptop: base + lid (one aluminium mesh), keyboard deck, bezel, screen, glass.
  const LA = ANCH.laptop, lp = L(LA.pos), hinge = lp.clone().add(LA.hinge), lidQ = new THREE.Quaternion().setFromEuler(LA.rot);
  const lidM = new THREE.Matrix4().compose(hinge, lidQ, V3(1, 1, 1));
  const alu = bag.m(new THREE.MeshStandardMaterial({ color: 0x9a9fa5, metalness: 1, roughness: 0.32 }));
  const baseG = at(rbox(0.312, 0.016, 0.218, 0.005, 3), lp.x, lp.y + 0.008, lp.z);
  const lidG = rbox(0.312, 0.205, 0.008, 0.004, 3).translate(0, 0.1025, 0.004).applyMatrix4(lidM);
  const laptop = new THREE.Mesh(bag.g(merge([baseG, lidG])), alu);
  laptop.castShadow = shadows;
  laptop.receiveShadow = shadows;
  const deckC = cached("deck", deckCanvases);
  const deck = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(0.3, 0.206).rotateX(-Math.PI / 2).translate(lp.x, lp.y + 0.0162, lp.z + 0.002)), bag.m(new THREE.MeshStandardMaterial({ map: bag.t(texOf(deckC.col)), normalMap: bag.t(texOf(deckC.nrm, { srgb: false })), metalness: 0.7, roughness: 0.42 })));
  const bezel = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(0.306, 0.199).translate(0, 0.1025, 0.0081).applyMatrix4(lidM)), bag.m(new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: 0.2, metalness: 0 })));
  const lapTex = bag.t(screenTexOf(env3.lapCv));
  const lapScreenMat = bag.m(screenMatOf(lapTex));
  const lapScreen = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(LA.w, LA.h).translate(LA.local.x, LA.local.y, LA.local.z).applyMatrix4(lidM)), lapScreenMat);
  const lapGlassMat = bag.m(
    hi
      ? new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.12, transparent: true, opacity: 0.06, envMapIntensity: 0.25, depthWrite: false })
      : new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.1, transparent: true, opacity: 0.06, envMapIntensity: 0.25, depthWrite: false }),
  );
  const lapGlass = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(0.306, 0.199).translate(0, 0.1025, 0.0088).applyMatrix4(lidM)), lapGlassMat);
  // Desk lamp: Lathe base, two-part arm, conical shade, warm bulb.
  const PIV = V3(-0.33, 1.2, -0.07), TGT = V3(-0.1, TOP, 0.13), BASE = V3(-0.6, TOP, -0.26), ELB = V3(-0.53, 1.13, -0.24);
  const lampPaint = bag.m(new THREE.MeshStandardMaterial({ color: 0x1d2a27, roughness: 0.45, metalness: 0.6 }));
  const lampArm = new THREE.Mesh(
    bag.g(merge([
      at(lathe([[0, 0], [0.075, 0], [0.078, 0.004], [0.074, 0.016], [0.02, 0.022], [0.012, 0.03], [0, 0.03]], 40), BASE.x, BASE.y, BASE.z),
      cylBetween(V3(BASE.x, BASE.y + 0.03, BASE.z), ELB, 0.0065), cylBetween(ELB, PIV, 0.006),
      at(new THREE.SphereGeometry(0.012, 16, 12), ELB.x, ELB.y, ELB.z), at(new THREE.SphereGeometry(0.011, 16, 12), PIV.x, PIV.y, PIV.z),
    ])),
    lampPaint,
  );
  lampArm.castShadow = shadows;
  const dir = TGT.clone().sub(PIV).normalize(), shadeQ = new THREE.Quaternion().setFromUnitVectors(V3(0, -1, 0), dir);
  const shadeG = lathe([[0.012, 0.012], [0.022, 0.0], [0.068, -0.085], [0.073, -0.092]], 48);
  shadeG.applyQuaternion(shadeQ).translate(PIV.x, PIV.y, PIV.z);
  const shade = new THREE.Mesh(bag.g(shadeG), bag.m(new THREE.MeshStandardMaterial({ color: 0x23302c, roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide })));
  shade.castShadow = shadows;
  // A thin lit rim on the shade's lip separates it from the dark wall.
  const rimG = new THREE.TorusGeometry(0.0725, 0.0011, 6, 64).rotateX(Math.PI / 2).translate(0, -0.091, 0);
  rimG.applyQuaternion(shadeQ).translate(PIV.x, PIV.y, PIV.z);
  const rim = new THREE.Mesh(bag.g(rimG), bag.m(new THREE.MeshBasicMaterial({ color: new THREE.Color(K.k2700).multiplyScalar(0.55) })));
  const bulbMat = bag.m(new THREE.MeshBasicMaterial({ color: new THREE.Color(K.k2700).multiplyScalar(5), toneMapped: false }));
  const bulbPos = PIV.clone().addScaledVector(dir, 0.045);
  const bulb = new THREE.Mesh(bag.g(new THREE.SphereGeometry(0.017, 16, 12).translate(bulbPos.x, bulbPos.y, bulbPos.z)), bulbMat);
  // Pen tablet + stylus.
  const TAB = V3(TAB_POS.x, TOP, TAB_POS.z);
  const onTab = (geo, x, y, z) => geo.translate(x, y, z).rotateY(TAB_YAW).translate(TAB.x, TAB.y, TAB.z);
  const tablet = new THREE.Mesh(
    bag.g(merge([onTab(rbox(0.26, 0.008, 0.17, 0.003), 0, 0.004, 0), ...[0, 1, 2, 3].map((i) => onTab(rbox(0.014, 0.003, 0.02, 0.0012), -0.112, 0.0085, -0.045 + i * 0.03))])),
    bag.m(new THREE.MeshStandardMaterial({ color: 0x1c1f23, roughness: 0.62, metalness: 0.1 })),
  );
  tablet.castShadow = shadows;
  tablet.receiveShadow = shadows;
  const tabletArea = new THREE.Mesh(bag.g(onTab(new THREE.PlaneGeometry(TAB_W, TAB_H).rotateX(-Math.PI / 2), TAB_OX, 0.0081, 0)), bag.m(new THREE.MeshStandardMaterial({ map: bag.t(texOf(cached("tablet", tabletCanvas))), roughness: 0.75 })));
  const stylus = new THREE.Mesh(bag.g(lathe([[0, 0], [0.0012, 0.002], [0.0045, 0.016], [0.0053, 0.03], [0.0053, 0.128], [0.0046, 0.144], [0.0022, 0.15], [0, 0.15]], 20)), bag.m(new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.5, metalness: 0.2 })));
  stylus.castShadow = shadows;
  stylus.rotation.set(0.42, 0, -0.5, "XYZ");
  // A 2 mm mint glow at the nib while it writes: the eye goes from the tip to the board.
  const tipMat = bag.m(new THREE.SpriteMaterial({ map: bag.t(texOf(cached("tipglow", () => radialCanvas(64, [[0, "rgba(190,255,232,1)"], [0.25, "rgba(62,230,176,.85)"], [1, "rgba(62,230,176,0)"]])))), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 }));
  const tipGlow = new THREE.Sprite(tipMat);
  tipGlow.scale.set(0.014, 0.014, 1);
  tipGlow.position.set(0, 0.0015, 0);
  stylus.add(tipGlow);
  // The lamp's shade leaks a little light up through its top: a warm wash on the wall behind it.
  const spillMat = bag.m(new THREE.MeshBasicMaterial({ map: bag.t(texOf(cached("spill", () => radialCanvas(128, [[0, "rgba(255,170,90,.42)"], [0.4, "rgba(255,160,80,.16)"], [1, "rgba(255,160,80,0)"]])))), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  const spill = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(1.1, 0.9).translate(-0.36, 1.3, -0.414)), spillMat);
  spill.renderOrder = 1;
  // Teacher's phone on its stand (portrait).
  const standMat = bag.m(new THREE.MeshStandardMaterial({ color: 0xb4b9bf, metalness: 1, roughness: 0.45, envMapIntensity: 0.4 }));
  const TP = ANCH.tphone, sp = L(TP.pos);
  const standParts = standGeo().map((x) => x.rotateY(-0.3).translate(sp.x, TOP, sp.z + 0.01));
  // Binder rings share the aluminium stand mesh.
  const BIN = V3(-0.56, TOP, 0.16);
  for (let i = 0; i < 3; i++) standParts.push(at(new THREE.TorusGeometry(0.012, 0.0022, 8, 20), BIN.x - 0.105, BIN.y + 0.03, BIN.z - 0.09 + i * 0.09, 0, Math.PI / 2 + 0.2, 0));
  const stand = new THREE.Mesh(bag.g(merge(standParts)), standMat);
  stand.castShadow = shadows;
  const tphoneTex = bag.t(screenTexOf(env3.tphoneCv));
  const body = bag.m(new THREE.MeshStandardMaterial({ color: 0x2b2f35, metalness: 0.85, roughness: 0.34 }));
  const tphone = deviceMeshes(bag, { w: 0.075, h: 0.16, sw: TP.w, sh: TP.h, screenTex: tphoneTex, body, hi: false, env: 0.8 });
  tphone.grp.position.copy(sp);
  tphone.grp.rotation.copy(TP.rot);
  // Tea: cup + saucer + handle (one ceramic mesh), tea surface, one steam wisp.
  const CUP = V3(0.52, TOP, 0.2);
  const ceramic = bag.m(hi ? new THREE.MeshPhysicalMaterial({ color: 0xf1eee6, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.15 }) : new THREE.MeshStandardMaterial({ color: 0xf1eee6, roughness: 0.25 }));
  const cup = new THREE.Mesh(
    bag.g(merge([
      at(lathe([[0, 0.006], [0.028, 0.006], [0.03, 0.01], [0.038, 0.074], [0.0405, 0.076], [0.037, 0.076], [0.0345, 0.072], [0.026, 0.012], [0, 0.012]], 40), CUP.x, CUP.y, CUP.z),
      at(lathe([[0, 0], [0.06, 0], [0.072, 0.008], [0.074, 0.01], [0.07, 0.01], [0.058, 0.005], [0, 0.005]], 48), CUP.x, CUP.y, CUP.z),
      at(new THREE.TorusGeometry(0.016, 0.0035, 8, 16, Math.PI), CUP.x + 0.038, CUP.y + 0.045, CUP.z, 0, 0, -Math.PI / 2),
    ])),
    ceramic,
  );
  cup.castShadow = shadows;
  const tea = new THREE.Mesh(bag.g(new THREE.CircleGeometry(0.0352, 32).rotateX(-Math.PI / 2).translate(CUP.x, CUP.y + 0.062, CUP.z)), bag.m(new THREE.MeshStandardMaterial({ color: 0x4a230c, roughness: 0.06 })));
  const steamTex = bag.t(texOf(cached("steam", steamCanvas)));
  steamTex.wrapT = THREE.RepeatWrapping;
  const steam = new THREE.Sprite(bag.m(new THREE.SpriteMaterial({ map: steamTex, transparent: true, opacity: 0.2, depthWrite: false, color: 0xfff4e6 })));
  steam.position.set(CUP.x, CUP.y + 0.16, CUP.z);
  steam.scale.set(0.05, 0.19, 1);
  // Ring binder.
  const binder = new THREE.Mesh(bag.g(at(rbox(0.25, 0.045, 0.31, 0.006), BIN.x, BIN.y + 0.0225, BIN.z, 0, 0.2)), bag.m(new THREE.MeshStandardMaterial({ color: 0x1f4e5a, roughness: 0.55 })));
  binder.castShadow = shadows;
  binder.receiveShadow = shadows;
  // The link card that leaves the board, and the pen icon that is passed.
  const linkMat = bag.m(new THREE.MeshBasicMaterial({ map: bag.t(texOf(cached("linkcard", linkCardCanvas))), transparent: true, toneMapped: false, depthWrite: false, opacity: 0 }));
  const link = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(0.16, 0.09)), linkMat);
  link.visible = false;
  link.renderOrder = 3;
  const penMat = bag.m(new THREE.SpriteMaterial({ map: bag.t(texOf(cached("penicon", penIconCanvas))), transparent: true, depthWrite: false, toneMapped: false, color: new THREE.Color(2, 2, 2) }));
  const pen = new THREE.Sprite(penMat);
  pen.scale.set(0.045, 0.045, 1);
  pen.visible = false;
  pen.renderOrder = 4;
  const contacts = contactShadows(bag, [
    [lp.x, TOP, lp.z, 0.4, 0.3], [TAB.x, TOP, TAB.z, 0.32, 0.22], [CUP.x, TOP, CUP.z, 0.18, 0.18], [BIN.x, TOP, BIN.z, 0.32, 0.38], [BASE.x, TOP, BASE.z, 0.2, 0.2],
    [sp.x, TOP, sp.z + 0.01, 0.12, 0.11], [0, 0, 0, 1.6, 0.9], [-0.64, 0, -0.3, 0.12, 0.12], [0.64, 0, -0.3, 0.12, 0.12], [-0.64, 0, 0.3, 0.12, 0.12], [0.64, 0, 0.3, 0.12, 0.12],
  ]);
  g.add(walls, dado, floor, winFrame, winGlass, city, desk, legs, laptop, deck, bezel, lapScreen, lapGlass, lampArm, shade, rim, bulb, spill, tablet, tabletArea, stylus, stand, tphone.grp, cup, tea, steam, binder, link, pen, contacts);
  // Lights: the lamp (key, one shadow), the screen, a low window fill.
  const lamp = new THREE.SpotLight(new THREE.Color(K.k2700), 2.6, 0, 0.78, 0.65, 2);
  lamp.position.copy(PIV).addScaledVector(dir, 0.03);
  lamp.target.position.copy(TGT);
  if (shadows) {
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(env3.tier === "high" ? 2048 : 1024, env3.tier === "high" ? 2048 : 1024);
    lamp.shadow.bias = -0.0004;
    lamp.shadow.normalBias = 0.015;
    lamp.shadow.radius = 4;
    lamp.shadow.camera.near = 0.03;
    lamp.shadow.camera.far = 2.5;
  }
  const hemi = new THREE.HemisphereLight(0x1d2638, 0x16120e, 0.22);
  const fill = new THREE.DirectionalLight(new THREE.Color(K.k9000), 0.25);
  fill.position.set(0.65, 2.2, -4);
  fill.target.position.set(0, TOP, 0);
  const fr = frameOf("laptop"), sc = L(fr.c);
  let screenLight;
  if (hi) {
    screenLight = new THREE.RectAreaLight(new THREE.Color(K.k6500), 2.2, LA.w, LA.h);
    screenLight.position.copy(sc).addScaledVector(fr.n, 0.004);
    screenLight.lookAt(sc.clone().addScaledVector(fr.n, 1));
  } else {
    screenLight = new THREE.PointLight(new THREE.Color(K.k6500), 0.35, 1.4, 2);
    screenLight.position.copy(sc).addScaledVector(fr.n, 0.12);
  }
  g.add(lamp, lamp.target, hemi, fill, fill.target, screenLight);
  g.position.copy(OB);
  return {
    name: "B",
    group: g,
    bag,
    lapTex,
    tphoneTex,
    lapScreenMat,
    lapGlassMat,
    tphone,
    stylus,
    tab: TAB,
    steam,
    steamTex,
    city,
    cityMat,
    winGlass,
    link,
    linkMat,
    pen,
    lights: { lamp, hemi, fill, screenLight },
    alu,
    tipMat,
    spillMat,
    shadowLight: lamp,
  };
}

// ------------------------------------------------------------ the delta ---
// The network is authored as a real delta: one trunk from the north through the
// teacher's town, tributaries that meet it at acute angles upstream, and
// distributaries that split (never cross) and widen toward the Bay. Parents come
// first; a branch's end that touches an earlier river is snapped onto it after
// the meander, so every confluence stays joined.
const RIVERS = [
  [[-70, -175], [-52, -130], [-26, -88], [-8, -52], [0, -30], [8, 0], [15, 30], [18, 60], [13, 95], [2, 130], [-8, 168]],
  [[80, -178], [62, -135], [36, -92], [14, -56], [3, -36]],
  [[178, -128], [138, -104], [98, -70], [62, -36], [36, -6], [20, 16]],
  [[-178, -150], [-140, -138], [-100, -118], [-62, -92], [-30, -68], [-9, -54]],
  [[18, 60], [34, 82], [52, 104], [68, 132], [80, 170]],
  [[14, 92], [-6, 104], [-30, 118], [-56, 134], [-80, 150], [-100, 172]],
  [[-30, 118], [-34, 140], [-36, 172]],
  [[52, 104], [84, 118], [114, 138], [140, 170]],
  [[-56, 134], [-92, 142], [-130, 152], [-168, 166]],
  [[34, 82], [72, 86], [112, 96], [148, 114], [182, 134]],
];
const DELTA_K = 0.5, TOWN = [0, -15];
/** The coastline (set-local z of the sea's edge at x): the Bay of Bengal under the delta. */
const coastZ = (x) => 64 + 5 * Math.sin(x * 0.045) + 2.5 * Math.sin(x * 0.13 + 1.3) + 1.5 * Math.sin(x * 0.31);
const COAST_GLSL = `float coastZ(float x){ return 64.0 + 5.0 * sin(x * 0.045) + 2.5 * sin(x * 0.13 + 1.3) + 1.5 * sin(x * 0.31); }`;
/** Resample a polyline at a fixed spacing. */
function resample(pts, step) {
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, z0] = pts[i - 1], [x1, z1] = pts[i], L = Math.hypot(x1 - x0, z1 - z0);
    let t = step - carry;
    while (t <= L) {
      out.push([x0 + ((x1 - x0) * t) / L, z0 + ((z1 - z0) * t) / L]);
      t += step;
    }
    carry = L - (t - step);
  }
  const last = pts[pts.length - 1], tail = out[out.length - 1];
  if (Math.hypot(last[0] - tail[0], last[1] - tail[1]) > step * 0.3) out.push(last);
  else out[out.length - 1] = last;
  return out;
}
/** River polylines with distance along the network from the teacher's town (cached). */
function deltaNet() {
  return cached("deltaNet", () => {
    const rivers = [];
    let maxD = 0;
    const nearest = (p, upto) => {
      let best = Infinity, bp = null, bd = 0;
      for (const r of upto)
        r.pts.forEach((q, j) => {
          const e = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (e < best) (best = e), (bp = q), (bd = r.d[j]);
        });
      return { best, bp, bd };
    };
    RIVERS.forEach((raw, i) => {
      const w = i === 0 ? 5.6 : i < 4 ? 2.6 : 2.8;
      let pts = resample(smooth(raw.map(([x, z]) => [x * DELTA_K, z * DELTA_K]), 12), 1.1);
      // Meander: a slow sideways swing that grows with the river's width, faded at both ends.
      const cum0 = [0];
      for (let j = 1; j < pts.length; j++) cum0.push(cum0[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
      const tot = cum0[cum0.length - 1], seed = 1.7 + i * 2.3, wl = 11 * w;
      pts = pts.map(([x, z], j) => {
        const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)];
        let tx = b[0] - a[0], tz = b[1] - a[1];
        const l = Math.hypot(tx, tz) || 1;
        const fade = sstep(0, 9, cum0[j]) * sstep(0, 9, tot - cum0[j]);
        const off = 0.42 * w * Math.sin(cum0[j] / wl * 2.2 + seed) * fade + 0.18 * w * Math.sin(cum0[j] / (wl * 0.37) + seed * 3.1) * fade;
        return [x - (tz / l) * off, z + (tx / l) * off];
      });
      // Snap the ends that touch an earlier river onto it (the confluence stays joined).
      if (i > 0) {
        for (const end of [0, pts.length - 1]) {
          const n = nearest(pts[end], rivers);
          if (n.best > 7) continue;
          const dx = n.bp[0] - pts[end][0], dz = n.bp[1] - pts[end][1];
          const c0 = end === 0 ? 0 : tot;
          pts = pts.map(([x, z], j) => {
            const f = 1 - sstep(0, 14, Math.abs(cum0[j] - c0));
            return [x + dx * f, z + dz * f];
          });
        }
      }
      const cum = [0];
      for (let j = 1; j < pts.length; j++) cum.push(cum[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
      const total = cum[cum.length - 1];
      let d;
      if (i === 0) {
        let tj = 0, best = Infinity;
        pts.forEach(([x, z], j) => {
          const e = Math.hypot(x - TOWN[0], z - TOWN[1]);
          if (e < best) (best = e), (tj = j);
        });
        d = cum.map((c) => Math.abs(c - cum[tj]));
      } else {
        const s = nearest(pts[0], rivers), e = nearest(pts[pts.length - 1], rivers);
        d = s.best <= e.best ? cum.map((c) => s.bd + c) : cum.map((c) => e.bd + (total - c));
      }
      d.forEach((x) => (maxD = Math.max(maxD, x)));
      rivers.push({ pts, cum, d, w, i });
    });
    // Half-widths per point: rivers widen toward the sea, as a delta does.
    for (const r of rivers) r.hw = r.pts.map(([, z]) => (r.w * (0.45 + 1.0 * sstep(-90, 70, z))) / 2);
    return { rivers, maxD };
  });
}
function riverGeometry(net) {
  const pos = [], aD = [], aV = [], aU = [], aR = [], idx = [];
  let base = 0;
  for (const r of net.rivers) {
    const n = r.pts.length;
    for (let j = 0; j < n; j++) {
      const a = r.pts[Math.max(0, j - 1)], b = r.pts[Math.min(n - 1, j + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      // Ends flare a little so a branch's mouth overlaps its parent's water.
      const hw = r.hw[j] * (j === 0 || j === n - 1 ? 1.25 : 1);
      for (const s of [-1, 1]) {
        pos.push(r.pts[j][0] - tz * hw * s, 0.06 + r.i * 0.002, r.pts[j][1] + tx * hw * s);
        aD.push(r.d[j]);
        aV.push(s);
        aU.push(r.cum[j]);
        aR.push(r.i);
      }
      if (j < n - 1) {
        const k = base + j * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    base += n * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aD", new THREE.Float32BufferAttribute(aD, 1));
  g.setAttribute("aV", new THREE.Float32BufferAttribute(aV, 1));
  g.setAttribute("aU", new THREE.Float32BufferAttribute(aU, 1));
  g.setAttribute("aR", new THREE.Float32BufferAttribute(aR, 1));
  g.setIndex(idx);
  return g;
}
/** Distance from (x, z) to the nearest river bank (negative inside a river). */
function riverClearance(net, x, z) {
  let best = Infinity;
  for (const r of net.rivers)
    for (let j = 0; j < r.pts.length - 1; j++) {
      const [x0, z0] = r.pts[j], [x1, z1] = r.pts[j + 1], dx = x1 - x0, dz = z1 - z0, L = dx * dx + dz * dz || 1;
      const t = clamp(((x - x0) * dx + (z - z0) * dz) / L);
      const d = Math.hypot(x - (x0 + dx * t), z - (z0 + dz * t)) - lerp(r.hw[j], r.hw[j + 1], t);
      if (d < best) best = d;
    }
  return best;
}
/** Screens scattered near the rivers on dry land; aArrive = network distance where the pulse reaches them.
 *  Phones stand portrait on a little foot; laptops (40 %) open, landscape. */
function screenLayout(net, count) {
  const r = rng(77), out = [];
  const lens = net.rivers.map((x) => x.cum[x.cum.length - 1]), sum = lens.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (out.length < count && guard++ < count * 80) {
    let pick = r() * sum, ri = 0;
    while (pick > lens[ri]) pick -= lens[ri++];
    const rv = net.rivers[ri], j = Math.min(rv.pts.length - 2, (r() * (rv.pts.length - 1)) | 0);
    const [x0, z0] = rv.pts[j], [x1, z1] = rv.pts[j + 1];
    let tx = x1 - x0, tz = z1 - z0;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    const laptop = r() < 0.4, sx = laptop ? 4.0 : 1.7, sy = laptop ? 2.5 : 3.2;
    const side = r() < 0.5 ? -1 : 1, off = rv.hw[j] + 2.2 + Math.pow(r(), 1.5) * 16;
    const x = x0 - tz * off * side, z = z0 + tx * off * side;
    if (Math.hypot(x - TOWN[0], z - TOWN[1]) < 7) continue;
    if (z > coastZ(x) - 4) continue;
    if (riverClearance(net, x, z) < sx * 0.6 + 0.6) continue;
    if (out.some((o) => Math.abs(o.x - x) < (o.sx + sx) * 0.62 && Math.abs(o.z - z) < 3.8)) continue;
    out.push({ x, z, sx, sy, laptop, yaw: (r() - 0.5) * 0.7, arrive: rv.d[j] + off * 0.5, frame: r() < 0.5 ? 0 : 1, seed: r() });
  }
  return out;
}
// Every delta material fogs itself (exp², toward the night), independent of scene.fog.
const FOG_PARS = `uniform vec3 uFog; uniform float uFogD; varying float vFogDepth;`;
const FOG_APPLY = `{ float fd = uFogD * vFogDepth; col = mix(col, uFog, 1.0 - exp(-fd * fd)); }`;
const GROUND_VS = `
varying vec2 vP; varying float vFogDepth;
void main(){ vP = position.xz; vec4 mv = modelViewMatrix * vec4(position, 1.0); vFogDepth = -mv.z; gl_Position = projectionMatrix * mv; }`;
const GROUND_FS = `
uniform vec3 uLand; uniform vec3 uSea; uniform vec3 uSeaDeep; uniform vec3 uChalk; ${FOG_PARS}
varying vec2 vP;
${COAST_GLSL}
float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  // Paddy fields: a slightly rotated patchwork, ±3 % per plot, with faint bunds between them.
  vec2 q = mat2(0.985, 0.174, -0.174, 0.985) * vP;
  vec2 sz = vec2(5.6, 4.3);
  vec2 cell = floor(q / sz), f = fract(q / sz);
  float tone = 1.0 + (h21(cell) - 0.5) * 0.07;
  float bund = 1.0 - smoothstep(0.0, 0.05, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
  float big = vnoise(vP / 38.0) * 0.6 + vnoise(vP / 11.0) * 0.4;
  vec3 col = uLand * tone * (1.0 - 0.06 * bund) * (0.9 + 0.2 * big);
  // The sea below the coast, deepening offshore; the shoreline drawn as a faint chalk line.
  float c = coastZ(vP.x), dz = vP.y - c;
  vec3 sea = mix(uSea, uSeaDeep, smoothstep(0.0, 70.0, dz));
  sea *= 0.94 + 0.1 * vnoise(vec2(vP.x / 6.0, vP.y / 2.0));
  col = mix(col, sea, smoothstep(-0.5, 0.5, dz));
  float shore = exp(-dz * dz / 0.35) * (0.55 + 0.45 * h21(vec2(floor(vP.x * 1.5), 3.0)));
  float wave = 0.0;
  for (int k = 1; k <= 2; k++) { float o = dz - float(k) * 5.5 - 1.2 * sin(vP.x * 0.21 + float(k)); wave += exp(-o * o / 0.08) * step(0.45, h21(vec2(floor(vP.x * 0.35), float(k)))) * 0.5 / float(k); }
  col += uChalk * (0.22 * shore + 0.12 * wave);
  ${FOG_APPLY}
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const RIVER_VS = `
attribute float aD; attribute float aV; attribute float aU; attribute float aR;
varying float vD; varying float vV; varying float vU; varying float vR; varying vec2 vP; varying float vFogDepth;
void main(){ vD = aD; vV = aV; vU = aU; vR = aR; vP = position.xz; vec4 mv = modelViewMatrix * vec4(position, 1.0); vFogDepth = -mv.z; gl_Position = projectionMatrix * mv; }`;
const RIVER_FS = `
uniform float uPulse; uniform vec3 uChalk; uniform vec3 uMint; uniform vec3 uWater; uniform vec3 uWaterBank; uniform vec3 uLand; uniform float uWithout; uniform vec4 uIsl; ${FOG_PARS}
varying float vD; varying float vV; varying float vU; varying float vR; varying vec2 vP;
${COAST_GLSL}
float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float lens(float u, float c, float L, float v, float o){ float t = (u - c) / L; return 0.4 * (1.0 - t * t) - abs(v - o); }
void main(){
  float a = abs(vV);
  float fw = max(fwidth(a), 0.004);
  // Water: darker than the land, a little lighter toward the banks, with slow ripples
  // catching the night sky (water reads as water by what it reflects).
  vec3 col = mix(uWater, uWaterBank, smoothstep(0.2, 0.92, a));
  float rip = sin(vU * 2.3 + vV * 3.0 + h21(vec2(floor(vU * 0.7), vR)) * 6.28) * sin(vU * 0.61 - vV * 1.7);
  col += vec3(0.05, 0.07, 0.08) * smoothstep(0.55, 1.0, rip) * (1.0 - a);
  // Chalk banks: one thin line each side, with chalk grain (rare dropouts) along the river.
  float g = h21(vec2(floor(vU * 1.6), vR * 7.0 + step(0.0, vV)));
  float grain = step(0.06, g) * mix(0.5, 1.0, h21(vec2(floor(vU * 22.0), vR + step(0.0, vV))));
  float bank = (1.0 - smoothstep(0.0, 1.4 * fw, abs(a - 0.91))) * grain * 0.78;
  // Two braided islands (chars) on the trunk: lens-shaped land with a chalk edge.
  float isl = vR < 0.5 ? max(lens(vU, uIsl.x, uIsl.y, vV, 0.08), lens(vU, uIsl.z, uIsl.w, vV, -0.1)) : -1.0;
  float fi = max(fwidth(isl), 0.004);
  float land = smoothstep(-fi, fi, isl);
  float islEdge = (1.0 - smoothstep(0.0, 1.4 * fi, abs(isl))) * grain * 0.7 * step(-0.5, isl);
  // The pulse: a bright mint head with a fading tail; the river then stays faintly lit.
  float bd = (vD - uPulse) / 2.4;
  float head = exp(-bd * bd);
  float behind = uPulse - vD;
  float tail = behind > 0.0 ? exp(-behind / 9.0) : 0.0;
  float passed = smoothstep(0.0, 6.0, behind);
  float k = 1.0 - 0.55 * uWithout;
  col += uMint * (0.025 * passed + 0.3 * tail) * k;
  col = mix(col, uLand * 1.15, land);
  vec3 chalk = mix(uChalk * 0.72, mix(uChalk, uMint, 0.5), passed * k);
  col = mix(col, chalk, max(bank, islEdge));
  col += uMint * (head * 2.6 + tail * 0.35) * k * (1.0 - land) * (1.0 - smoothstep(0.85, 1.0, a));
  float sea = smoothstep(-2.0, 7.0, vP.y - coastZ(vP.x));
  float alpha = (1.0 - smoothstep(0.94, 0.94 + 1.5 * fw, a)) * (1.0 - sea);
  if (alpha < 0.02) discard;
  ${FOG_APPLY}
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const SCREEN_VS = `
attribute float aArrive; attribute float aFrame; attribute float aSeed; attribute vec2 aSize;
uniform float uPulse; uniform float uTime; uniform float uWithout;
varying vec2 vUv; varying float vLit; varying float vFlash; varying float vFrame; varying float vFogDepth; varying vec2 vSize;
void main(){
  vUv = uv; vSize = aSize;
  float lit = smoothstep(aArrive, aArrive + 3.0, uPulse);
  vLit = lit;
  float fd = (uPulse - aArrive - 1.5) / 3.0;
  vFlash = exp(-fd * fd) * step(0.001, uPulse);
  float cyc = floor(uTime * 0.22 + aSeed * 5.0);
  vFrame = uWithout > 0.5 ? 2.0 + mod(aFrame + cyc, 2.0) : mod(aFrame + cyc, 2.0);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const SCREEN_FS = `
uniform sampler2D uAtlas; uniform float uGain; uniform float uCap; ${FOG_PARS}
varying vec2 vUv; varying float vLit; varying float vFlash; varying float vFrame; varying vec2 vSize;
void main(){
  bool phone = vSize.x < vSize.y;
  // Edge distance in metres-of-the-model: the bezel is the same width on every side.
  vec2 e = min(vUv, 1.0 - vUv) * vSize;
  float m = min(e.x, e.y);
  float bez = phone ? 0.11 : 0.14;
  float glass = smoothstep(bez - 0.03, bez, m);
  vec2 inner = clamp((vUv * vSize - bez) / (vSize - 2.0 * bez), 0.0, 1.0);
  float y0 = phone ? ${ATLAS.LH}.0 : 0.0, h = phone ? ${ATLAS.PH}.0 : ${ATLAS.LH}.0;
  vec2 st = vec2((vFrame + inner.x) * 0.25, 1.0 - (y0 + (1.0 - inner.y) * h) / ${ATLAS.H}.0);
  vec3 tex = texture2D(uAtlas, st).rgb;
  // Backlit: the page is lit from behind, so it holds its value whatever the night around it.
  vec3 lit = min(tex * uGain, vec3(uCap)) + vFlash * vec3(0.24, 0.9, 0.68) * 1.6;
  // Off: dark glass with a faint sky reflection toward the top.
  vec3 off = vec3(0.03, 0.036, 0.042) + vec3(0.02, 0.03, 0.035) * inner.y;
  vec3 col = mix(off, lit, vLit);
  float rim = 1.0 - smoothstep(0.0, 0.035, m);
  col = mix(vec3(0.018, 0.02, 0.024) + rim * vec3(0.12, 0.13, 0.14), col, glass);
  ${FOG_APPLY}
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const GLOW_VS = `
attribute float aArrive; attribute float aTint;
uniform float uPulse;
varying vec2 vUv; varying float vLit; varying float vTint;
void main(){
  vUv = uv; vTint = aTint;
  vLit = aTint > 0.5 ? 1.0 : smoothstep(aArrive, aArrive + 4.0, uPulse);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const GLOW_FS = `
uniform vec3 uMint; uniform vec3 uWarm; uniform float uAmt;
varying vec2 vUv; varying float vLit; varying float vTint;
void main(){
  vec2 d = vUv - 0.5; float r = length(d) * 2.0;
  float a = (1.0 - smoothstep(0.0, 1.0, r)); a *= a;
  gl_FragColor = vec4(mix(uMint, uWarm, vTint) * a * vLit * uAmt, 1.0);
}`;
const BASE_FS = `
uniform vec3 uBase; ${FOG_PARS}
varying vec2 vUv;
void main(){ vec3 col = uBase * (0.85 + 0.3 * vUv.y); ${FOG_APPLY} gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const BASE_VS = `
varying vec2 vUv; varying float vFogDepth;
void main(){ vUv = uv; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vFogDepth = -mv.z; gl_Position = projectionMatrix * mv; }`;
/** The teacher's window in the town: warm 2,700 K panes behind a green grill. */
function townWindowCanvas() {
  const W = 192, H = 128, c = mkCanvas(W, H), g = c.getContext("2d");
  g.fillStyle = "#1a1d20";
  g.fillRect(0, 0, W, H);
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, "#ffd09a");
  gr.addColorStop(1, "#ff9f4a");
  g.fillStyle = gr;
  g.fillRect(10, 10, W - 20, H - 20);
  g.fillStyle = "#2f6b4f";
  for (let i = 1; i < 7; i++) g.fillRect(10 + (i * (W - 20)) / 7 - 2, 10, 4, H - 20);
  g.fillRect(10, H / 2 - 2, W - 20, 4);
  return c;
}
/** Two braided islands on the trunk's lower reach: (centre, half-length) pairs along the river. */
function islands(net) {
  const t = net.rivers[0], at = (z) => t.cum[Math.max(0, t.pts.findIndex(([, pz]) => pz > z))];
  return new THREE.Vector4(at(22), 6.5, at(42), 5);
}
/** C · the delta from above at night: fields, the sea, 12 chalk rivers, instanced screens. */
function buildC(env3) {
  const bag = makeBag(), g = new THREE.Group();
  g.name = "setC";
  g.position.copy(OC);
  const net = deltaNet();
  const fogU = { uFog: { value: new THREE.Color(0x05080a) }, uFogD: { value: 0.0024 } };
  const groundMat = bag.m(
    new THREE.ShaderMaterial({
      vertexShader: GROUND_VS,
      fragmentShader: GROUND_FS,
      uniforms: { ...fogU, uLand: { value: new THREE.Color(0x0d171a) }, uSea: { value: new THREE.Color(0x0b1a20) }, uSeaDeep: { value: new THREE.Color(0x0e2630) }, uChalk: { value: new THREE.Color(0xe8ece9) } },
    }),
  );
  const ground = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2)), groundMat);
  ground.frustumCulled = false;
  const riverMat = bag.m(
    new THREE.ShaderMaterial({
      vertexShader: RIVER_VS,
      fragmentShader: RIVER_FS,
      transparent: true,
      depthWrite: false,
      uniforms: { ...fogU, uPulse: { value: -100 }, uChalk: { value: new THREE.Color(0xe8ece9) }, uMint: { value: new THREE.Color(0x3ee6b0) }, uWater: { value: new THREE.Color(0x04090d) }, uWaterBank: { value: new THREE.Color(0x0a171b) }, uLand: { value: new THREE.Color(0x0d171a) }, uWithout: { value: 0 }, uIsl: { value: islands(net) } },
    }),
  );
  const rivers = new THREE.Mesh(bag.g(riverGeometry(net)), riverMat);
  rivers.renderOrder = 1;
  const n = env3.tier === "high" ? 220 : env3.tier === "mid" ? 120 : 60;
  const list = screenLayout(net, n);
  // A rounded screen standing on its bottom edge, leaning back toward the sky.
  const shape = new THREE.Shape(), rr = 0.08;
  shape.moveTo(rr, 0);
  shape.lineTo(1 - rr, 0);
  shape.quadraticCurveTo(1, 0, 1, rr);
  shape.lineTo(1, 1 - rr);
  shape.quadraticCurveTo(1, 1, 1 - rr, 1);
  shape.lineTo(rr, 1);
  shape.quadraticCurveTo(0, 1, 0, 1 - rr);
  shape.lineTo(0, rr);
  shape.quadraticCurveTo(0, 0, rr, 0);
  const sg = new THREE.ShapeGeometry(shape, 3).translate(-0.5, 0, 0).rotateX(-0.38);
  sg.setAttribute("aArrive", new THREE.InstancedBufferAttribute(new Float32Array(list.map((o) => o.arrive)), 1));
  sg.setAttribute("aFrame", new THREE.InstancedBufferAttribute(new Float32Array(list.map((o) => o.frame)), 1));
  sg.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(list.map((o) => o.seed)), 1));
  sg.setAttribute("aSize", new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((o) => [o.sx, o.sy])), 2));
  const atlasTex = bag.t(screenTexOf(env3.atlasCv));
  atlasTex.generateMipmaps = true;
  atlasTex.minFilter = THREE.LinearMipmapLinearFilter;
  const screenMat = bag.m(
    new THREE.ShaderMaterial({
      vertexShader: SCREEN_VS,
      fragmentShader: SCREEN_FS,
      side: THREE.DoubleSide,
      uniforms: { ...fogU, uPulse: { value: -100 }, uTime: { value: 0 }, uWithout: { value: 0 }, uAtlas: { value: atlasTex }, uGain: { value: 1.3 }, uCap: { value: 4 } },
    }),
  );
  const screens = new THREE.InstancedMesh(bag.g(sg), screenMat, list.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = V3(0, 1, 0);
  // Keyboards for laptops, a little stand for phones (one instanced dark slab).
  const bg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const baseMat = bag.m(new THREE.ShaderMaterial({ vertexShader: BASE_VS, fragmentShader: BASE_FS, uniforms: { ...fogU, uBase: { value: new THREE.Color(0x15191d) } } }));
  const bases = new THREE.InstancedMesh(bag.g(bg), baseMat, list.length);
  // Each lit screen throws a soft pool of light on the ground in front of it (additive).
  const glowG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  glowG.setAttribute("aArrive", new THREE.InstancedBufferAttribute(new Float32Array([...list.map((o) => o.arrive), 0]), 1));
  glowG.setAttribute("aTint", new THREE.InstancedBufferAttribute(new Float32Array([...list.map(() => 0), 1]), 1));
  const glowMat = bag.m(new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPulse: { value: -100 }, uMint: { value: new THREE.Color(0x3ee6b0) }, uWarm: { value: new THREE.Color(0xffa757) }, uAmt: { value: 0.25 } } }));
  const glows = new THREE.InstancedMesh(bag.g(glowG), glowMat, list.length + 1);
  glows.renderOrder = 2;
  list.forEach((o, i) => {
    q.setFromAxisAngle(up, o.yaw);
    const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
    screens.setMatrixAt(i, m4.compose(V3(o.x, 0.12, o.z), q, V3(o.sx, o.sy, 1)));
    // Laptops: the keyboard deck. Phones: a small stand foot.
    const bd = o.laptop ? o.sy * 0.75 : 0.9, bw = o.laptop ? o.sx : o.sx * 0.5;
    bases.setMatrixAt(i, m4.compose(V3(o.x + fx * bd * 0.5, 0.1, o.z + fz * bd * 0.5), q, V3(bw, 1, bd)));
    const gr = Math.max(o.sx, o.sy) * 1.6;
    glows.setMatrixAt(i, m4.compose(V3(o.x + fx * gr * 0.3, 0.08, o.z + fz * gr * 0.3), q, V3(gr * 2, 1, gr * 1.6)));
  });
  // The teacher's window, where the link starts: warm, standing like the screens.
  const townMat = bag.m(new THREE.MeshBasicMaterial({ map: bag.t(texOf(cached("townwin", townWindowCanvas))), color: new THREE.Color(2.2, 2.2, 2.2), side: THREE.DoubleSide }));
  const town = new THREE.Mesh(bag.g(new THREE.PlaneGeometry(3.4, 2.3).translate(0, 1.15, 0).rotateX(-0.38)), townMat);
  town.position.set(TOWN[0], 0.12, TOWN[1]);
  glows.setMatrixAt(list.length, m4.compose(V3(TOWN[0], 0.08, TOWN[1] + 2.4), q.identity(), V3(16, 1, 12)));
  for (const im of [screens, bases, glows]) {
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
  }
  g.add(ground, rivers, glows, bases, screens, town);
  return { name: "C", group: g, bag, net, list, groundMat, riverMat, screenMat, glowMat, baseMat, screens, atlasTex, town, townMat, fogU };
}

// ------------------------------------------------------------------ sound ---
function makeAudio(shared) {
  let ac = null, noise = null, wSrc = null, wBp = null, wGain = null, hOsc = null, hGain = null, cSrc = null, cGain = null;
  const nodes = [];
  const live = () => !!(shared.soundOn && shared.audio);
  function init() {
    if (ac) return live();
    if (!live()) return false;
    ac = shared.audio;
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    wSrc = ac.createBufferSource();
    wSrc.buffer = noise;
    wSrc.loop = true;
    wBp = ac.createBiquadFilter();
    wBp.type = "bandpass";
    wGain = ac.createGain();
    wGain.gain.value = 0;
    const wLp = writeLp(ac);
    wSrc.connect(wBp).connect(wLp).connect(wGain).connect(ac.destination);
    wSrc.start();
    hOsc = ac.createOscillator();
    hOsc.type = "triangle";
    hOsc.frequency.value = 96;
    const hLp = ac.createBiquadFilter();
    hLp.type = "lowpass";
    hLp.frequency.value = 420;
    hGain = ac.createGain();
    hGain.gain.value = 0;
    hOsc.connect(hLp).connect(hGain).connect(ac.destination);
    hOsc.start();
    // Crickets: a synthesised two-second bed of chirps, looped.
    const cb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), cd = cb.getChannelData(0), r = rng(9);
    for (let k = 0; k < 9; k++) {
      const t0 = r() * 1.8, f = 4200 + r() * 900;
      for (let p = 0; p < 4; p++)
        for (let i = 0; i < ac.sampleRate * 0.018; i++) {
          const t = t0 + p * 0.032 + i / ac.sampleRate, n = (t * ac.sampleRate) | 0;
          if (n < cd.length) cd[n] += Math.sin(2 * Math.PI * f * t) * Math.sin((Math.PI * i) / (ac.sampleRate * 0.018)) * 0.25;
        }
    }
    cSrc = ac.createBufferSource();
    cSrc.buffer = cb;
    cSrc.loop = true;
    cGain = ac.createGain();
    cGain.gain.value = 0;
    cSrc.connect(cGain).connect(ac.destination);
    cSrc.start();
    nodes.push(wSrc, wBp, wLp, wGain, hOsc, hLp, hGain, cSrc, cGain);
    return true;
  }
  const env = (g, v, tc) => g && g.gain.setTargetAtTime(v, ac.currentTime, tc);
  const blip = (make) => {
    if (!init()) return;
    try {
      make();
    } catch {
      /* a closed context is fine */
    }
  };
  return {
    writing(speed, kind) {
      if (!init()) return;
      const [f, q] = writeTone(kind);
      wBp.frequency.setTargetAtTime(f, ac.currentTime, 0.02);
      wBp.Q.setTargetAtTime(q, ac.currentTime, 0.02);
      const v = writeLevel(speed);
      env(wGain, v, v > wGain.gain.value ? WRITE_IN : WRITE_OUT);
    },
    hum(level, rate) {
      if (!init()) return;
      env(hGain, level * 0.03, 0.08);
      hOsc.frequency.setTargetAtTime(40 + 56 * rate, ac.currentTime, 0.1);
    },
    crickets(on) {
      if (!init()) return;
      env(cGain, on ? 0.05 : 0, 0.4);
    },
    click() {
      blip(() => {
        const s = ac.createBufferSource(), hp = ac.createBiquadFilter(), g = ac.createGain();
        s.buffer = noise;
        s.playbackRate.value = 0.94 + Math.random() * 0.12;
        hp.type = "highpass";
        hp.frequency.value = 2200;
        g.gain.setValueAtTime(0.22, ac.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.03);
        s.connect(hp).connect(g).connect(ac.destination);
        s.start();
        s.stop(ac.currentTime + 0.04);
      });
    },
    tick() {
      blip(() => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = 880 * (0.94 + Math.random() * 0.12);
        g.gain.setValueAtTime(0.0001, ac.currentTime);
        g.gain.exponentialRampToValueAtTime(0.08, ac.currentTime + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.12);
        o.connect(g).connect(ac.destination);
        o.start();
        o.stop(ac.currentTime + 0.14);
      });
    },
    tone() {
      blip(() => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(196, ac.currentTime);
        o.frequency.exponentialRampToValueAtTime(392, ac.currentTime + 1.6);
        g.gain.setValueAtTime(0.0001, ac.currentTime);
        g.gain.exponentialRampToValueAtTime(0.05, ac.currentTime + 0.3);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 2);
        o.connect(g).connect(ac.destination);
        o.start();
        o.stop(ac.currentTime + 2.1);
      });
    },
    mute() {
      if (!ac) return;
      env(wGain, 0, 0.05);
      env(hGain, 0, 0.05);
      env(cGain, 0, 0.05);
    },
    dispose() {
      for (const n of nodes) {
        try {
          n.stop?.();
        } catch {
          /* already stopped */
        }
        try {
          n.disconnect();
        } catch {
          /* already disconnected */
        }
      }
      nodes.length = 0;
      ac = null;
    },
  };
}

// --------------------------------------------------------------- pinning ---
/** CSS matrix3d that maps an ew × eh element onto the quad q (TL, TR, BR, BL, stage px). */
function quadMatrix(ew, eh, q) {
  const [x0, y0] = q[0], [x1, y1] = q[1], [x2, y2] = q[2], [x3, y3] = q[3];
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  const den = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(den) > 1e-9) {
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
  }
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return `matrix3d(${a / ew},${d / ew},0,${g / ew},${b / eh},${e / eh},0,${h / eh},0,0,1,0,${x0},${y0},0,1)`;
}

// ------------------------------------------------------------- the module ---
export function mount(container, opts = {}) {
  const o = {
    act: opts.act,
    tier: opts.tier ?? detectTier(),
    reduce: opts.reduce ?? matchMedia("(prefers-reduced-motion: reduce)").matches,
    theme: opts.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
    lang: opts.lang === "bn" ? "bn" : "en",
    shared: opts.shared ?? { strokes: [], audio: null, soundOn: false },
    seam: opts.seam ?? 40,
    first: !!opts.first,
    last: !!opts.last,
    onReady: opts.onReady,
  };
  const debug = /[?&]debug\b/.test(location.search);
  const phoneMQ = matchMedia("(max-width: 760px)");
  const coarse = matchMedia("(pointer: coarse)").matches;
  const lang = o.lang, tx = (k) => COPY[k][lang];
  const cleanups = [];
  const on = (t, ev, fn, opt) => {
    t.addEventListener(ev, fn, opt);
    cleanups.push(() => t.removeEventListener(ev, fn, opt));
  };

  // ------------------------------------------------------------- state ---
  const S = {
    dead: false,
    target: 0,
    raw: 0,
    p: 0,
    s: 0.033,
    theme: o.theme,
    palTheme: o.theme,
    flipFrom: o.theme,
    flipAt: -1,
    is3d: o.tier !== "none",
    ready: false,
    inView: true,
    visible: document.visibilityState === "visible",
    running: false,
    clockIdx: -1,
    restShown: null,
    dipping: false,
    cut: { t: 0, fanA: 0, prevOn: false, led: 0 },
    powerManual: null,
    rp: { t: 0, speed: 2, playing: true, drag: false, len: 1 },
    q: { vote: -1 },
    classT: 0,
    ai: { t: 0, playing: true, agent: "claude", userPlay: false },
    aiState: { aiT: 0 },
    mode: 0,
    modeW: [1, 0, 0],
    paths: "with",
    wo: 0,
    shareClicked: false,
    bubbles: [],
    tap: 0,
    cam: { eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, set: "", dir: new THREE.Vector3(0, 0, -1), init: false },
    stylus: { pos: new THREE.Vector3(), last: new THREE.Vector3(), shadowAt: 0 },
    hover: { x: -1, y: -1, moved: false, id: -1 },
    tilt: { x: 0, y: 0, tx: 0, ty: 0 },
    pulse: -100,
    waveAt: -1,
    prevPulseOn: false,
    time: 0,
    sigs: { phone: "", lap: "", tphone: "", phoneAt: 0, lapAt: 0, tphoneAt: 0 },
    peekT: 0,
  };
  const audio = makeAudio(o.shared);

  // --------------------------------------------------------------- DOM ---
  container.classList.add("rk-night");
  if (o.reduce) container.classList.add("is-reduce");
  const setLength = () => {
    const L = Math.round((phoneMQ.matches ? LEN.phone : LEN.desk) * (opts.pace ?? 1));
    container.style.height = `${L}svh`;
    S.s = o.seam / (L - 100);
  };
  setLength();
  const heading = (tag, key) => {
    const main = `<span lang="${lang}">${COPY[key][lang]}</span>`, other = lang === "bn" ? "en" : "bn";
    return `<${tag}>${main}<span class="sub" lang="${other}">${COPY[key][other]}</span></${tag}>`;
  };
  const para = (key, cls = "") => `<p${cls ? ` class="${cls}"` : ""} lang="${lang}">${COPY[key][lang]}</p>`;
  const root = document.createElement("div");
  root.className = "nroot";
  root.innerHTML = `
<style>${CSS}</style>
<div class="stage">
  <canvas class="gl" aria-hidden="true"></canvas>
  <canvas class="flat on" aria-hidden="true"></canvas>
  <div class="fb">
    <div class="dev dev-phone"><div class="glass"></div></div>
    <div class="dev dev-laptop"><div class="glass"></div></div>
    <div class="dev dev-tphone"><div class="glass"></div></div>
  </div>
  <div class="scrim"></div>
  <div class="copy">
    <section class="cap c-replay">${heading("h2", "h2")}${para("replay")}${para("altReplay", "alt")}<p class="alt cut" lang="${lang}" aria-live="polite"></p></section>
    <section class="cap r c-live">${heading("h3", "h3live")}${para("live")}${para("altLive", "alt")}</section>
    <section class="cap top c-end">${heading("h3", "end")}<p class="sr-only">${o.lang === "bn" ? `<span lang="bn">“স্যার, PDF টা দেবেন?” · “আজকের ক্লাসের নোট কোথায়?”</span>` : "“Sir, PDF please?” · “Ma'am, today's notes?”"}</p></section>
    <section class="cap c-notes">${para("notes")}</section>
    <section class="cap ptop c-paths">
      <div class="tabs" role="tablist" aria-label="${lang === "bn" ? "শেয়ার করার দুই পথ" : "Two ways to share"}">
        <button class="tab" role="tab" id="nt-with" aria-controls="np-with" aria-selected="true" tabindex="0" lang="${lang}">${tx("tabWith")}</button>
        <button class="tab" role="tab" id="nt-without" aria-controls="np-without" aria-selected="false" tabindex="-1" lang="${lang}">${tx("tabWithout")}</button>
      </div>
      <div class="panel" role="tabpanel" id="np-with" aria-labelledby="nt-with">${para("notes")}</div>
      <div class="panel" role="tabpanel" id="np-without" aria-labelledby="nt-without" hidden>${para("without")}</div>
      ${para("zoom")}
      <p lang="${lang}">${tx("partner")}<a href="mailto:rupok@shaitrish.com">rupok@shaitrish.com</a></p>
    </section>
    <section class="cap ptop c-ai">${heading("h3", "h3ai")}${para("ai")}${para("aiLabel", "label")}${para("altAi", "alt")}</section>
  </div>
  <div class="ui">
    <div class="pin phone-ui">
      <div class="pctl" role="group" aria-label="${lang === "bn" ? "রিপ্লে" : "Replay"}">
        <button class="play" type="button" aria-label="${tx("pause")}">❚❚</button>
        <input type="range" min="0" max="1000" value="0" aria-label="${tx("scrub")}">
        ${[1, 2, 4, 8].map((x) => `<button type="button" class="spd" data-s="${x}" aria-pressed="${x === 2}" aria-label="${tx("speed")} ${x}×">${x}×</button>`).join("")}
      </div>
    </div>
    <div class="pin lap-ui">
      <div class="modes" role="tablist" aria-label="${lang === "bn" ? "মোড" : "Mode"}">
        ${COPY.modes[lang].map((m, i) => `<button type="button" role="tab" data-m="${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" lang="${lang}">${m}</button>`).join("")}
      </div>
      <div class="term" aria-label="${lang === "bn" ? "এজেন্টের ট্রান্সক্রিপ্ট" : "Agent transcript"}">
        <div class="th">
          <div role="tablist" aria-label="Agent">${Object.entries(AGENTS).map(([k, a], i) => `<button type="button" role="tab" data-a="${k}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${a.name}</button>`).join("")}</div>
          <button type="button" class="pp" aria-pressed="false">❚❚ ${tx("pause")}</button>
        </div>
        <div class="head">${AGENTS.claude.head}</div>
        <div class="body">
          <p class="ln you" data-t="0">${ASK}</p>
          ${CALLS.map((c, i) => `<p class="ln" data-c="${i}"><b>${c.tool}</b> <i>${c.args.replace(/</g, "&lt;")}</i></p><p class="ln ok" data-k="${i}">✓ ${c.ok}</p>`).join("")}
        </div>
        <div class="ft" lang="${lang}">${tx("aiLabel")}</div>
      </div>
    </div>
    <div class="pin quiz" role="group" aria-label="${tx("quizTitle")}">
      <div class="qk" lang="${lang}">${tx("quizTitle")} · Course37</div>
      <div class="qq">1011<sub>2</sub> = ?</div>
      <div class="qo">${["9", "10", "11", "13"].map((x, i) => `<button type="button" data-o="${i}">${x}</button>`).join("")}</div>
      <div class="qr" aria-live="polite" lang="${lang}"></div>
    </div>
    <div class="bubbles" aria-hidden="true">${BUBBLES.map((b, i) => `<div class="bub"${b.bn ? ' lang="bn"' : ""}>${b.t}<small>${lang === "bn" ? bnNum(`22:${30 + i}`) : `22:${30 + i}`}</small></div>`).join("")}</div>
    <div class="peek" aria-hidden="true"><canvas width="256" height="144"></canvas><span lang="${lang}">${tx("peek")}</span></div>
    <div class="gchat" aria-hidden="true">
      <div class="gh"><i>10</i><span lang="${lang}">${tx("group")}</span></div>
      <div class="gm">Sir, PDF please?</div>
      <div class="gm" lang="bn">আজকের ক্লাসের নোট কোথায়?</div>
      <div class="gm me file"><span class="slab"></span><span><b>Number systems.rpk</b><em>rupok.app/open · ${lang === "bn" ? "অ্যাকাউন্ট লাগে না" : "no account"}</em></span></div>
      <div class="drop"></div>
    </div>
    <button type="button" class="chip rbtn power" lang="${lang}">${tx("powerOn")}</button>
    <button type="button" class="chip rbtn sharebtn" lang="${lang}">${tx("share")}</button>
    ${debug ? '<div class="dbg"></div>' : ""}
  </div>
</div>`;
  container.appendChild(root);
  const $ = (sel) => root.querySelector(sel);
  const $$ = (sel) => [...root.querySelectorAll(sel)];
  const stage = $(".stage"), glCv = $("canvas.gl"), flatCv = $("canvas.flat"), flatCtx = flatCv.getContext("2d");
  const ui = $(".ui"), phoneUI = $(".phone-ui"), lapUI = $(".lap-ui"), quizEl = $(".quiz"), term = $(".term"), modesEl = $(".modes");
  const caps = {
    replay: $(".c-replay"), live: $(".c-live"), end: $(".c-end"), notes: $(".c-notes"), paths: $(".c-paths"), ai: $(".c-ai"),
  };
  const cutAlt = $(".c-replay .cut"), scrim = $(".scrim"), bubEls = $$(".bub"), peek = $(".peek"), peekCv = $(".peek canvas"), gchat = $(".gchat"), drop = $(".drop"), fileMsg = $(".gchat .file");
  const powerBtn = $(".power"), shareBtn = $(".sharebtn"), dbg = $(".dbg");
  const devPhone = $(".dev-phone"), devLap = $(".dev-laptop"), devT = $(".dev-tphone");
  const playBtn = $(".pctl .play"), range = $(".pctl input"), spdBtns = $$(".pctl .spd"), ppBtn = $(".term .pp"), termHead = $(".term .head");
  const lines = $$(".term .ln"), lineAt = new Float64Array(lines.length), lineOn = lines.map(() => false);

  // ------------------------------------------------- ink canvases (2D) ---
  const inkScale = o.tier === "high" ? 1 : o.tier === "low" ? 0.5 : 0.75;
  const phoneCv = mkCanvas(Math.round(1170 * inkScale), Math.round(540 * inkScale));
  const lapCv = mkCanvas(Math.round(1600 * inkScale), Math.round(900 * inkScale));
  const tphoneCv = mkCanvas(300, 650);
  const atlasCv = mkCanvas(ATLAS.W, ATLAS.H);
  for (const c of [phoneCv, lapCv, tphoneCv]) c.setAttribute("aria-hidden", "true");
  const phoneCtx = phoneCv.getContext("2d"), lapCtx = lapCv.getContext("2d"), tphoneCtx = tphoneCv.getContext("2d"), atlasCtx = atlasCv.getContext("2d"), peekCtx = peekCv.getContext("2d");
  let LES = null, CLS = null, AI = null, AIT = null;
  const pal = () => (S.palTheme === "dark" ? CHALK : LIGHT);

  // ----------------------------------------------------------- 3D state ---
  let renderer = null, scene = null, camera = null, composer = null, bloom = null, grainPass = null, rt = null, pmrem = null, envTex = null, envRT = null;
  const sets = { A: null, B: null, C: null }, building = {};
  const raycaster = new THREE.Raycaster();
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV4 = new THREE.Vector4(), tmpQ = new THREE.Quaternion();
  const FR = { phoneA: frameOf("phoneA"), laptop: frameOf("laptop"), tphone: frameOf("tphone") };
  const size = { w: 1, h: 1, dpr: 1 };
  const G = { samples: [], interval: 16.7, miss: 0, frames: 0, step: clamp(+(lsGet(`rupok.v2.q.${MOD}`) || 0), 0, 3), rises: 0, bloomOff: false };
  const DPR_STEPS = [1, 0.85, 0.72, 0.6];
  const bloomT = o.tier === "high" ? 1.0 : 0.85;
  // A7 tiers: high 2 (1.5 on coarse pointers), mid 1.5, low 1.25.
  const dprCap = () => (o.tier === "low" ? 1.25 : coarse || o.tier === "mid" ? 1.5 : 2);

  // ------------------------------------------------------------ helpers ---
  const aspect = () => size.w / Math.max(1, size.h);
  const portrait = () => aspect() < 0.9;
  const vfovOf = (hfov) => Math.min(80, (2 * Math.atan(Math.tan((hfov * Math.PI) / 360) / aspect()) * 180) / Math.PI);
  function coverPose(fr, hfov, outEye, outLook) {
    const vf = (vfovOf(hfov) * Math.PI) / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * aspect());
    const d = Math.min(fr.w / (2 * Math.tan(hf / 2)), fr.h / (2 * Math.tan(vf / 2))) * 0.985;
    outEye.copy(fr.c).addScaledVector(fr.n, d);
    outLook.copy(fr.c);
  }
  const W3 = (o3, x, y, z) => new THREE.Vector3(x, y, z).add(o3);
  const KF = [
    { p: 0, cover: "phoneA", set: "A", fov: 50 },
    { p: () => S.s, cover: "phoneA", set: "A", fov: 50 },
    { p: 0.08, eye: W3(OA, 0.3, 0.99, 0.4), look: W3(OA, 0.035, 0.828, -0.13), set: "A", fov: 50, desk: true },
    { p: 0.135, eye: W3(OA, 1.05, 1.0, 1.75), look: W3(OA, -0.05, 1.45, -0.35), set: "A", fov: 66, desk: true },
    { p: 0.18, eye: W3(OA, 0.5, 1.06, 0.62), look: W3(OA, -0.06, 0.86, -0.16), set: "A", fov: 54, desk: true },
    { p: 0.212, eye: W3(OA, 0.12, 0.9, 0.2), look: W3(OA, 0.04, 0.812, -0.13), set: "A", fov: 50, pass: true },
    { p: DOOR_IN, cover: "phoneA", set: "A", fov: 50 },
    { p: DOOR_OUT, cover: "laptop", set: "B", fov: 50 },
    { p: 0.3, eye: W3(OB, 0.1, 1.0, 0.42), look: W3(OB, -0.08, 0.88, -0.08), set: "B", fov: 50, pass: true, desk: true },
    { p: 0.34, eye: W3(OB, 0.24, 1.12, 0.66), look: W3(OB, 0.0, 0.86, -0.05), set: "B", fov: 50, desk: true },
    { p: 0.37, eye: W3(OB, 0.0, 1.0, 0.47), look: W3(OB, -0.1, 0.9, -0.08), set: "B", fov: 46, desk: true },
    { p: 0.42, eye: W3(OB, 0.02, 1.02, 0.5), look: W3(OB, -0.08, 0.89, -0.09), set: "B", fov: 46, desk: true },
    { p: 0.445, eye: W3(OB, 0.3, 1.05, 0.56), look: W3(OB, 0.16, 0.88, -0.12), set: "B", fov: 50, desk: true },
    { p: 0.51, eye: W3(OB, 0.55, 1.0, 0.27), look: W3(OB, 0.38, 0.865, -0.21), set: "B", fov: 48, desk: true },
    { p: 0.545, eye: W3(OB, 0.55, 1.0, 0.27), look: W3(OB, 0.38, 0.865, -0.21), set: "B", fov: 48, desk: true },
    { p: 0.578, eye: W3(OB, 0.12, 1.08, 0.6), look: W3(OB, -0.04, 0.88, -0.1), set: "B", fov: 50, desk: true },
    { p: 0.605, eye: W3(OB, 0.62, 1.42, -0.05), look: W3(OB, 0.66, 1.25, -4), set: "B", fov: 56, pass: true },
    { p: 0.628, eye: W3(OB, 0.65, 3.5, -2.5), look: W3(OC, 0, 0, -15), set: "B", fov: 58, pass: true },
    // The delta, oblique: near screens read as devices, far ones as a carpet, the land as land.
    { p: 0.665, eye: W3(OC, -20, 190, 150), look: W3(OC, 0, 0, 0), set: "C", fov: 48, pass: true },
    { p: 0.7, eye: W3(OC, -55, 95, 150), look: W3(OC, 5, 0, 15), pEye: W3(OC, -40, 150, 175), pLook: W3(OC, 0, 0, 12), pFov: 52, set: "C", fov: 40 },
    { p: 0.745, eye: W3(OC, -55, 95, 150), look: W3(OC, 5, 0, 15), pEye: W3(OC, -40, 150, 175), pLook: W3(OC, 0, 0, 12), pFov: 52, set: "C", fov: 40 },
    { p: 0.79, eye: W3(OC, 40, 80, 135), look: W3(OC, -5, 0, 20), pEye: W3(OC, 30, 150, 175), pLook: W3(OC, 0, 0, 14), pFov: 52, set: "C", fov: 40 },
    { p: 0.83, eye: W3(OC, 40, 80, 135), look: W3(OC, -5, 0, 20), pEye: W3(OC, 30, 150, 175), pLook: W3(OC, 0, 0, 14), pFov: 52, set: "C", fov: 40 },
    { p: 0.852, eye: W3(OB, -0.05, 9, 2.6), look: W3(OB, -0.06, 0.76, 0.05), set: "B", fov: 50, pass: true },
    { p: 0.874, eye: W3(OB, -0.06, 1.45, 0.8), look: W3(OB, -0.1, 0.9, -0.05), set: "B", fov: 50, pass: true, desk: true },
    { p: 0.9, ai: true, set: "B", fov: 50 },
    { p: 0.935, ai: true, set: "B", fov: 50 },
    { p: () => 1 - S.s - 0.006, cover: "laptop", set: "B", fov: 50 },
    { p: 1, cover: "laptop", set: "B", fov: 50 },
  ];
  const kfP = (k) => (typeof k.p === "function" ? k.p() : k.p);
  const _e = new THREE.Vector3(), _l = new THREE.Vector3(), _e2 = new THREE.Vector3(), _l2 = new THREE.Vector3();
  function keyPose(k, eye, look) {
    if (k.cover) coverPose(FR[k.cover], k.fov, eye, look);
    else if (k.ai) {
      const lf = FR.laptop, tf = FR.tphone, w = S.modeW, sum = w[0] + w[1] + w[2] || 1;
      eye.set(0, 0, 0);
      look.set(0, 0, 0);
      eye.addScaledVector(tmpV.copy(lf.c).addScaledVector(lf.n, 0.42).addScaledVector(lf.u, 0.03), w[0] / sum);
      look.addScaledVector(lf.c, w[0] / sum);
      eye.addScaledVector(tmpV.copy(lf.c).addScaledVector(lf.n, 0.33).addScaledVector(lf.r, -0.05), w[1] / sum);
      look.addScaledVector(tmpV.copy(lf.c).addScaledVector(lf.r, -0.05), w[1] / sum);
      eye.addScaledVector(tmpV.copy(tf.c).addScaledVector(tf.n, 0.24).addScaledVector(tf.u, 0.02), w[2] / sum);
      look.addScaledVector(tf.c, w[2] / sum);
    } else {
      eye.copy(k.eye);
      look.copy(k.look);
    }
    if (portrait() && (k.desk || k.ai)) {
      const d = eye.distanceTo(look);
      eye.sub(look).multiplyScalar(1.6).add(look);
      eye.y += d * 0.12;
    }
    return portrait() && k.pFov ? k.pFov : k.fov;
  }
  /** The camera target for progress p: rests at every keyframe (zero velocity). */
  function camTarget(p, out) {
    let i = 0;
    while (i < KF.length - 2 && kfP(KF[i + 1]) <= p) i++;
    const k0 = KF[i], k1 = KF[i + 1], p0 = kfP(k0), p1 = kfP(k1);
    const u = clamp((p - p0) / Math.max(1e-6, p1 - p0));
    const f0 = keyPose(k0, _e, _l), f1 = keyPose(k1, _e2, _l2);
    if ((k0.set === "A") !== (k1.set === "A")) {
      const k = u < 0.5 ? 0 : 1;
      out.eye.copy(k ? _e2 : _e);
      out.look.copy(k ? _l2 : _l);
      out.fov = k ? f1 : f0;
      out.set = k ? k1.set : k0.set;
      return out;
    }
    const e = k0.pass && k1.pass ? u : k0.pass ? 1 - (1 - u) * (1 - u) : k1.pass ? u * u : s5(u);
    out.eye.lerpVectors(_e, _e2, e);
    out.look.lerpVectors(_l, _l2, e);
    out.fov = lerp(f0, f1, e);
    out.set = u < 0.5 ? k0.set : k1.set;
    return out;
  }
  const camT = { eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: 50, set: "A" };
  const BEAT_RESTS = [[0, 0.125, 0.08], [0.125, 0.22, 0.18], [0.22, 0.36, 0.34], [0.36, 0.395, 0.375], [0.395, 0.46, 0.42], [0.46, 0.56, 0.51], [0.56, 0.745, 0.7], [0.745, 0.84, 0.79], [0.84, 1.01, 0.9]];
  const restOf = (raw) => {
    for (let i = 0; i < BEAT_RESTS.length; i++) if (raw >= BEAT_RESTS[i][0] && raw < BEAT_RESTS[i][1]) return BEAT_RESTS[i][2];
    return 0.9;
  };

  // -------------------------------------------------------- the flat BB ---
  let flatKind = "";
  function paintFlatBB() {
    // flatKind is cleared by every other painter, by resize and by a theme change.
    if (flatKind === "bb") return;
    flatKind = "bb";
    paintBoard(flatCtx, flatCv.width, flatCv.height, S.theme);
  }
  const setFlat = (onOff) => flatCv.classList.toggle("on", onOff);
  /** A screen canvas drawn exactly as its cover pose shows it (the limiting side overfills by 1/0.985). */
  function drawCover(cv, sa) {
    const W = flatCv.width, H = flatCv.height, a = W / H;
    const h = (sa > a ? H : W / sa) / 0.985, w = h * sa;
    flatCtx.drawImage(cv, (W - w) / 2, (H - h) / 2, w, h);
  }
  /** The door is a match cut: the phone's chalk dissolves into the teacher's board. */
  function paintFlatDoor(p) {
    if (!LES || !CLS) return paintFlatBB();
    const e = sstep(DOOR_IN, DOOR_OUT, p);
    paintPhoneIf(p, false);
    paintLapIf(p, false);
    const key = `door:${flatCv.width}x${flatCv.height}:${S.palTheme}:${S.sigs.phone}:${S.sigs.lap}:${e.toFixed(2)}`;
    if (flatKind === key) return;
    flatKind = key;
    flatCtx.setTransform(1, 0, 0, 1, 0, 0);
    flatCtx.globalAlpha = 1;
    drawCover(phoneCv, ANCH.phoneA.w / ANCH.phoneA.h);
    if (e > 0) {
      flatCtx.globalAlpha = e;
      drawCover(lapCv, ANCH.laptop.w / ANCH.laptop.h);
      flatCtx.globalAlpha = 1;
    }
  }
  /** A screen canvas drawn exactly as its cover pose shows it (the limiting side overfills by 1/0.985). */
  function drawCover(cv, sa) {
    const W = flatCv.width, H = flatCv.height, a = W / H;
    const h = (sa > a ? H : W / sa) / 0.985, w = h * sa;
    flatCtx.drawImage(cv, (W - w) / 2, (H - h) / 2, w, h);
  }
  /** The door is a match cut: the phone's chalk dissolves into the teacher's board. */
  function paintFlatDoor(p) {
    if (!LES || !CLS) return paintFlatBB();
    const e = sstep(DOOR_IN, DOOR_OUT, p);
    paintPhoneIf(p, false);
    paintLapIf(p, false);
    const key = `door:${flatCv.width}x${flatCv.height}:${S.palTheme}:${S.sigs.phone}:${S.sigs.lap}:${e.toFixed(2)}`;
    if (flatKind === key) return;
    flatKind = key;
    flatCtx.setTransform(1, 0, 0, 1, 0, 0);
    flatCtx.globalAlpha = 1;
    drawCover(phoneCv, ANCH.phoneA.w / ANCH.phoneA.h);
    if (e > 0) {
      flatCtx.globalAlpha = e;
      drawCover(lapCv, ANCH.laptop.w / ANCH.laptop.h);
      flatCtx.globalAlpha = 1;
    }
  }

  /**
   * While a set builds mid-chapter, .flat shows the beat as the 2D film paints it (the dusk
   * room, the desk at night or the delta) with the live screen on it: never a bare board under
   * the copy (a whiteboard would also swallow the white captions in the light theme).
   */
  const waitKey = { n: "", pn: -1, ln: -1, at: 0 };
  function paintFlatWait(name, p) {
    if (!LES || !CLS) return paintFlatBB();
    if (name === "A") paintPhoneIf(p, false);
    else if (name === "B") paintLapIf(p, false);
    const now = performance.now(), K = waitKey;
    if (flatKind === "wait" && K.n === name && K.pn === S.sigs.phoneN && K.ln === S.sigs.lapN) return;
    if (flatKind === "wait" && K.n === name && now - K.at < 33) return;
    flatKind = "wait";
    K.n = name;
    K.pn = S.sigs.phoneN;
    K.ln = S.sigs.lapN;
    K.at = now;
    const W = flatCv.width, H = flatCv.height, g = flatCtx;
    if (name === "C") {
      paintDelta2d(S.pulse > -50 ? S.pulse : deltaNet().maxD + 30, S.wo);
      return;
    }
    paintBg2d(name, S.cut.t > 0.3);
    const cv = name === "A" ? phoneCv : lapCv, sa = cv.width / cv.height;
    const w = Math.min(W * (name === "A" ? 0.46 : 0.56), H * 0.62 * sa), h = w / sa;
    const x = name === "A" ? W * 0.62 - w / 2 : W * 0.5 - w / 2, y = H * 0.5 - h / 2, b = Math.max(6, w * 0.02);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = "#1a1d21";
    g.beginPath();
    g.roundRect(x - b, y - b, w + 2 * b, h + 2 * b, b * 2.2);
    g.fill();
    g.drawImage(cv, x, y, w, h);
  }

  // ------------------------------------------------------------ resize ---
  function resize() {
    const r = stage.getBoundingClientRect();
    size.w = Math.max(1, Math.round(r.width));
    size.h = Math.max(1, Math.round(r.height));
    size.dpr = Math.min(window.devicePixelRatio || 1, dprCap()) * DPR_STEPS[G.step];
    // .flat follows the device, not the governor: a DPR step must not clear the Blank Board.
    const fw = Math.round(size.w * Math.min(window.devicePixelRatio || 1, 2)), fh = Math.round(size.h * Math.min(window.devicePixelRatio || 1, 2));
    if (fw !== flatCv.width || fh !== flatCv.height) {
      flatCv.width = fw;
      flatCv.height = fh;
      flatKind = "";
      bgSig = ""; // resizing clears .flat; the 2D background signature ignores height, so force a repaint
    }
    if (renderer) {
      renderer.setPixelRatio(size.dpr);
      renderer.setSize(size.w, size.h, false);
      if (composer) {
        composer.setPixelRatio(size.dpr);
        composer.setSize(size.w, size.h);
      }
      camera.aspect = aspect();
      camera.updateProjectionMatrix();
    }
    const wasPhone = container.style.height;
    setLength();
    if (wasPhone !== container.style.height) ScrollTrigger.refresh();
    layout2d();
    S.dirtyAll = true;
  }

  // ------------------------------------------------------- 3D: renderer ---
  function initGL() {
    try {
      renderer = new THREE.WebGLRenderer({ canvas: glCv, antialias: false, alpha: false, stencil: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
      const gl = renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
      const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      if (/swiftshader|llvmpipe|software|basic render/i.test(name)) throw new Error("software GL");
    } catch {
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
      }
      renderer = null;
      return false;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    if (o.tier !== "low") {
      renderer.shadowMap.enabled = true;
      // r187 folded PCFSoftShadowMap into PCFShadowMap (soft by radius); asking for PCFSoft only logs a warning.
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
    }
    // The LTC lookup tables are page-global DataTextures: create them once, not per mount.
    if (o.tier === "high" && !LTC_READY) {
      RectAreaLightUniformsLib.init();
      LTC_READY = true;
    }
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070a);
    pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    // Keep the PMREM render target itself: disposing only its texture leaves the framebuffer.
    envRT = pmrem.fromScene(room, 0.04);
    envTex = envRT.texture;
    room.dispose();
    scene.environment = envTex;
    scene.environmentIntensity = 0.3;
    // Fog only touches lit materials (sets A and B); the delta's materials ignore it.
    scene.fog = new THREE.Fog(0x0e1012, 4, 40);
    camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
    if (o.tier !== "low") {
      rt = new THREE.WebGLRenderTarget(16, 16, { type: o.tier === "high" ? THREE.HalfFloatType : THREE.UnsignedByteType, samples: o.tier === "high" ? 4 : 0 });
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.35, bloomT);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      grainPass = new ShaderPass({
        uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.02 }, uVig: { value: 0.35 } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uGrain; uniform float uVig; varying vec2 vUv;
          float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          void main(){ vec4 c = texture2D(tDiffuse, vUv); c.rgb += (h(vUv * 997.0 + fract(uTime) * 13.0) - 0.5) * uGrain;
          vec2 d = vUv - 0.5; c.rgb *= 1.0 - dot(d, d) * uVig; gl_FragColor = c; }`,
      });
      composer.addPass(grainPass);
      if (G.step >= 3 && lsGet(`rupok.v2.q.${MOD}.bloom`) === "off") (bloom.enabled = false), (G.bloomOff = true);
    }
    on(glCv, "webglcontextlost", (e) => {
      e.preventDefault();
      toFlat();
    });
    return true;
  }
  const env3 = () => ({ tier: o.tier, phoneCv, lapCv, tphoneCv, atlasCv });
  const PREP = {
    A: [["plaster", () => plasterCanvas(3, "#ffffff")], ["ledpanel", ledPanelCanvas], ["terrazzo", terrazzoCanvas], ["dusk", duskCanvas], ["teak", () => woodCanvas(9, "#7a4b2a", "#2e1a0e")], ["book", bookCanvas], ["geolid", geoLidCanvas], ["blurdisc", blurDiscCanvas], ["calendar", calendarCanvas], ["contact", () => radialCanvas(128, [[0, "rgba(0,0,0,.62)"], [0.5, "rgba(0,0,0,.3)"], [1, "rgba(0,0,0,0)"]])]],
    B: [["plaster", () => plasterCanvas(3, "#ffffff")], ["floorB", () => woodCanvas(13, "#3b2a1d", "#120b06")], ["city", cityCanvas], ["deskwood", () => woodCanvas(5, "#6a4630", "#24150b")], ["deck", deckCanvases], ["tablet", tabletCanvas], ["steam", steamCanvas], ["blurdisc", blurDiscCanvas], ["linkcard", linkCardCanvas], ["penicon", penIconCanvas], ["contact", () => radialCanvas(128, [[0, "rgba(0,0,0,.62)"], [0.5, "rgba(0,0,0,.3)"], [1, "rgba(0,0,0,0)"]])]],
    C: [["townwin", townWindowCanvas], ["deltaNet", () => deltaNet()]],
  };
  function ensureSet(name) {
    if (!renderer || sets[name] || building[name]) return building[name] || Promise.resolve();
    building[name] = (async () => {
      for (const [key, make] of PREP[name]) {
        if (!TEXC.has(key)) {
          await idle();
          if (S.dead) return;
          cached(key, make);
        }
      }
      await idle();
      if (S.dead || !renderer) return;
      const set = name === "A" ? buildA(env3()) : name === "B" ? buildB(env3()) : buildC(env3());
      // Compile with only this set's lights, so programs match what will be drawn.
      const tmp = new THREE.Scene();
      tmp.environment = scene.environment;
      tmp.environmentIntensity = scene.environmentIntensity;
      tmp.fog = scene.fog;
      tmp.add(set.group);
      set.group.visible = true;
      try {
        await renderer.compileAsync(tmp, camera);
      } catch {
        /* compile lazily on first draw instead */
      }
      if (S.dead || !renderer) {
        set.bag.dispose();
        return;
      }
      tmp.remove(set.group);
      set.group.visible = false;
      scene.add(set.group);
      sets[name] = set;
      for (const t of [set.phoneTex, set.lapTex, set.tphoneTex, set.atlasTex]) if (t) renderer.initTexture(t);
      S.dirtyAll = true;
      if (renderer.shadowMap) renderer.shadowMap.needsUpdate = true;
    })().finally(() => {
      delete building[name];
    });
    return building[name];
  }
  function disposeSet(name) {
    const set = sets[name];
    if (!set) return;
    scene.remove(set.group);
    set.group.traverse((x) => x.isInstancedMesh && x.dispose?.());
    set.bag.dispose();
    sets[name] = null;
  }
  function manageSets(p) {
    if (!renderer) return;
    for (const n of SETS) {
      const want = n === "A" ? p < 0.34 : n === "B" ? p > 0.17 : p > 0.48 && p < 0.92;
      const gone = n === "A" ? p > 0.37 : n === "B" ? p < 0.12 : p < 0.44 || p > 0.95;
      if (want && !sets[n]) ensureSet(n);
      else if (gone && sets[n]) disposeSet(n);
    }
  }
  /** Frees every GPU resource and the WebGL context (2D mode, context loss, destroy). */
  function releaseGL() {
    if (!renderer) return;
    for (const n of SETS) disposeSet(n);
    try {
      envRT?.dispose();
      pmrem?.dispose();
      if (composer) {
        composer.passes.forEach((ps) => ps.dispose?.());
        composer.dispose();
      }
      rt?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    } catch {
      /* a lost context has nothing left to free */
    }
    if (scene) scene.environment = null;
    renderer = composer = bloom = grainPass = rt = pmrem = envTex = envRT = null;
  }
  function toFlat() {
    if (!S.is3d) return;
    S.is3d = false;
    // The 2D film owns the stage now: give the WebGL context back (a lost or failed one too).
    releaseGL();
    // Keep the copy and the controls in front of the 2D film.
    for (const k of ["dusk", "city"]) cached(k, k === "dusk" ? duskCanvas : cityCanvas);
    // Keep the copy and the controls in front of the 2D film.
    for (const k of ["dusk", "city"]) cached(k, k === "dusk" ? duskCanvas : cityCanvas);
    container.classList.add("is-2d");
    glCv.classList.remove("on");
    flatKind = "";
    layout2d();
    S.dirtyAll = true;
  }

  // --------------------------------------------------------- systems ---
  const vis = { A: false, B: false, C: false }, VS = { A: false, B: false, C: false };
  const SETS = ["A", "B", "C"];
  /** Which sets the frame at p shows (one reused object: no garbage in the tick). */
  function visibleSets(p) {
    if (o.reduce) {
      VS.A = p <= 0.18;
      VS.C = p === 0.7 || p === 0.79;
      VS.B = !VS.A && !VS.C;
      return VS;
    }
    const mid = (DOOR_IN + DOOR_OUT) / 2;
    VS.A = p < mid;
    VS.B = p >= mid && (p < 0.64 || p > 0.845);
    VS.C = p > 0.598 && p < 0.868;
    return VS;
  }
  function cutSystem(p, dt) {
    const want = o.reduce ? (S.powerManual ?? p >= 0.125) : p >= CUT_AT;
    const c = S.cut;
    const dr = S.dtR ?? dt;
    if (o.reduce) c.t = want ? 4 : 0;
    else c.t = clamp(c.t + (want ? dr : -dr), 0, 4);
    const led = clamp((c.t - 1.4) / 0.08);
    if ((led > 0.5) !== (c.led > 0.5)) {
      if (led > 0.5) audio.click();
      if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
    }
    c.led = led;
    const rate = o.reduce ? 0 : 4 * Math.exp(-c.t / 1.2); // rev/s, ω = ω₀·e^(−t/1.2 s)
    c.fanA += rate * 2 * Math.PI * dr;
    c.rate = rate;
    return c;
  }
  function phoneFade(p) {
    if (o.reduce) return 1;
    // Ink from the seam on, and still on at the door: the door is a match cut on this frame.
    return sstep(S.s, S.s + 0.028, p);
  }
  function classTarget(p) {
    const M = CLS.M;
    if (o.reduce) return p < 0.36 ? M.write : p < 0.395 ? M.quiz0 : M.end;
    if (p < DOOR_IN) return 0;
    if (p < 0.285) return M.title;
    if (p < 0.335) return lerp(M.title, M.write, (p - 0.285) / 0.05);
    if (p < 0.385) return M.write;
    if (p < 0.4) return lerp(M.quiz0, M.quiz1, (p - 0.385) / 0.015);
    if (p < 0.404) return M.quiz1;
    if (p < 0.418) return lerp(M.quiz1, M.end, (p - 0.404) / 0.014);
    return M.end;
  }
  function aiTimes() {
    const page = 4.3, M = AI.M;
    const call = [2.6, 4.2, page + M.write / 1000, page + M.obj / 1000, page + M.quiz / 1000, page + M.pdf / 1000];
    const ok = [3.1, 4.7, page + M.writeEnd / 1000, call[3] + 0.7, call[4] + 0.7, call[5] + 0.5];
    return { create: 2.7, page, call, ok, total: page + M.end / 1000 + 0.4 };
  }
  function aiSystem(p, dt) {
    const T = AIT, a = S.ai;
    // The camera arrives with tomorrow's lesson already open (create_lesson and add_page done),
    // so the rest frame shows the new page being written, never last class's board.
    const arrive = T.page - 0.15;
    if (p < 0.84) {
      if (!o.reduce) a.t = arrive;
      a.userPlay = false;
      a.playing = true;
    } else if (o.reduce && !a.userPlay) a.t = T.total;
    else if (p < 0.866 && !a.userPlay) a.t = arrive;
    else if (a.playing) a.t = Math.min(T.total, a.t + dt);
    S.aiState.aiT = a.t;
    for (let i = 0; i < lines.length; i++) {
      const shown = a.t >= lineAt[i];
      if (shown !== lineOn[i]) lines[i].classList.toggle("on", (lineOn[i] = shown));
    }
    const w = S.modeW;
    for (let i = 0; i < 3; i++) w[i] = o.reduce ? +(S.mode === i) : damp(w[i], +(S.mode === i), 0.35, dt);
  }
  // Bubbles: a tiny CPU stack (≤ 12 bodies), gravity and friction, in region-local pixels.
  function bubbleCount(p) {
    if (o.reduce) return p === 0.51 && !S.shareClicked ? BUBBLES.length : 0;
    if (p < 0.468 || p > 0.6) return 0;
    return clamp(Math.floor((p - 0.468) / 0.0045) + 1, 0, BUBBLES.length);
  }
  const PILE = 8; // DOM bubbles that spill out of the phone (the phone's own list keeps counting)
  const bub = BUBBLES.map((b, i) => ({ i, alive: false, x: 0, y: 0, vx: 0, vy: 0, a: 0, w: 0, h: 0, el: bubEls[i], seed: rng(31 + i * 7)() }));
  function bubbleSystem(p, dt, region) {
    const n = Math.min(PILE, bubbleCount(p));
    S.bubClock = (S.bubClock ?? 0) + (S.dtR ?? dt);
    for (const b of bub) {
      // One message at a time, even after a jump: they arrive, they do not appear.
      if (b.i < n && !b.alive && (o.reduce || S.bubClock > 0.11)) {
        S.bubClock = 0;
        // Each message pops out of the top of the phone's screen and tumbles onto the desk.
        b.alive = true;
        b.w = (b.el.offsetWidth || 220) * 0.85;
        b.h = (b.el.offsetHeight || 44) * 0.85;
        b.x = o.reduce ? (b.seed - 0.5) * Math.max(0, region.w - b.w) * 0.8 : region.sx;
        b.y = o.reduce ? 0 : region.sy;
        b.vx = o.reduce ? 0 : -(160 + b.seed * 260);
        b.vy = o.reduce ? 0 : -(260 + b.seed * 220);
        b.a = (b.seed - 0.5) * 10;
        if (!o.reduce) audio.tick();
      } else if (b.i >= n && b.alive) b.alive = false;
    }
    const dr = S.dtR ?? dt, steps = o.reduce ? 40 : clamp(Math.ceil(dr / 0.012), 1, 60), h = o.reduce ? 1 / 60 : dr / steps;
    for (let s = 0; s < steps; s++)
      for (const b of bub) {
        if (!b.alive) continue;
        b.vy += 2400 * h;
        b.y += b.vy * h;
        b.x += b.vx * h;
        b.vx *= Math.exp(-h * 2.2);
        let top = 0, sx = 0, sw = region.w;
        for (const c of bub) {
          if (c === b || !c.alive || c.i > b.i) continue;
          if (Math.abs(c.x - b.x) < (c.w + b.w) * 0.42 && c.y - c.h < top) {
            top = c.y - c.h;
            sx = c.x;
            sw = c.w;
          }
        }
        if (b.y > top) {
          b.y = top;
          b.vy = b.vy > 260 ? -b.vy * 0.16 : 0;
          b.vx *= 0.8;
          const lean = clamp(((b.x - sx) / Math.max(1, sw)) * 16, -7, 7) + (b.seed - 0.5) * 4;
          b.a += (lean - b.a) * (1 - Math.exp(-h * 9));
          const over = Math.abs(b.x - sx) - sw * 0.38;
          if (over > 0 && top < 0) b.vx += Math.sign(b.x - sx) * 90 * h;
        }
        const lim = Math.max(0, (region.w - b.w) / 2);
        if (Math.abs(b.x) > lim) (b.x = clamp(b.x, -lim, lim)), (b.vx *= -0.3);
      }
  }
  function placeBubbles(p, region, sink) {
    const d = o.reduce ? 0 : sstep(0.566, 0.6, p);
    for (const b of bub) {
      if (!b.alive) {
        if (b.el.style.opacity !== "0") b.el.style.opacity = "0";
        continue;
      }
      const e = easeIO(d);
      let x = region.cx + b.x - b.w / 2, y = region.floor + b.y - b.h;
      x = lerp(x, sink[0] - b.w / 2, e);
      y = lerp(y, sink[1] - b.h / 2, e);
      b.el.style.opacity = String(1 - d);
      b.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${(b.a + e * 24).toFixed(2)}deg) scale(${(0.85 * (1 - 0.75 * e)).toFixed(3)})`;
    }
  }

  // ------------------------------------------------------ projection ---
  function proj(v, out) {
    tmpV4.set(v.x, v.y, v.z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
    if (tmpV4.w <= 1e-5) return false;
    out[0] = (tmpV4.x / tmpV4.w * 0.5 + 0.5) * size.w;
    out[1] = (-tmpV4.y / tmpV4.w * 0.5 + 0.5) * size.h;
    return true;
  }
  const quad = [[0, 0], [0, 0], [0, 0], [0, 0]];
  function quadOf(c, r, u, w, h) {
    const ok =
      proj(tmpV.copy(c).addScaledVector(r, -w / 2).addScaledVector(u, h / 2), quad[0]) &&
      proj(tmpV.copy(c).addScaledVector(r, w / 2).addScaledVector(u, h / 2), quad[1]) &&
      proj(tmpV.copy(c).addScaledVector(r, w / 2).addScaledVector(u, -h / 2), quad[2]) &&
      proj(tmpV.copy(c).addScaledVector(r, -w / 2).addScaledVector(u, -h / 2), quad[3]);
    return ok;
  }
  const pinQ = new Map();
  function pin(el, ew, eh, c, r, u, w, h, show) {
    let ok = show && quadOf(c, r, u, w, h);
    if (ok) {
      const pw = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]);
      ok = pw > 60;
      if (ok) el.style.transform = quadMatrix(ew, eh, quad);
    }
    if (ok !== el.classList.contains("on")) el.classList.toggle("on", ok);
    return ok;
  }
  const RECT = { x0: 0, x1: 0, y0: 0, y1: 0, w: 0, h: 0 };
  function rectOf(fr) {
    if (!quadOf(fr.c, fr.r, fr.u, fr.w, fr.h)) return null;
    const a = quad[0], b = quad[1], c = quad[2], d = quad[3];
    RECT.x0 = Math.min(a[0], b[0], c[0], d[0]);
    RECT.x1 = Math.max(a[0], b[0], c[0], d[0]);
    RECT.y0 = Math.min(a[1], b[1], c[1], d[1]);
    RECT.y1 = Math.max(a[1], b[1], c[1], d[1]);
    RECT.w = RECT.x1 - RECT.x0;
    RECT.h = RECT.y1 - RECT.y0;
    return RECT;
  }

  // ------------------------------------------------- texture painting ---
  const scratch = mkCanvas(4, 4);
  function flipSquash(cv) {
    if (S.flipAt < 0 || o.reduce) return;
    const f = clamp((performance.now() - S.flipAt) / 700);
    const e = f < 0.5 ? Math.pow(2, 20 * f - 10) / 2 : (2 - Math.pow(2, -20 * f + 10)) / 2; // expo.inOut
    const sy = Math.abs(Math.cos(Math.PI * e));
    if (sy > 0.999) return;
    if (scratch.width !== cv.width || scratch.height !== cv.height) {
      scratch.width = cv.width;
      scratch.height = cv.height;
    }
    const g = scratch.getContext("2d"), c = cv.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(cv, 0, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = "#000";
    c.fillRect(0, 0, cv.width, cv.height);
    c.drawImage(scratch, 0, (cv.height * (1 - sy)) / 2, cv.width, cv.height * sy);
  }
  function flipTick() {
    if (S.flipAt < 0) return false;
    const f = (performance.now() - S.flipAt) / (o.reduce ? 200 : 700);
    S.palTheme = f < 0.5 ? S.flipFrom : S.theme;
    if (f >= 1) {
      S.flipAt = -1;
      S.palTheme = S.theme;
    }
    return true;
  }
  function paintPhoneIf(p, force) {
    const fade = phoneFade(p), sig = `${Math.round(S.rp.t)}|${fade.toFixed(3)}|${S.palTheme}`, now = performance.now();
    // Canvas repaint + texture upload at most ~60 times a second (C9), even on a 120 Hz display.
    if (!force && S.flipAt < 0 && (sig === S.sigs.phone || now - S.sigs.phoneAt < 15)) return false;
    S.sigs.phone = sig;
    S.sigs.phoneAt = now;
    paintPhone(phoneCtx, phoneCv.width, phoneCv.height, { theme: S.palTheme, pal: pal(), tl: LES.tl, t: S.rp.t, fade });
    flipSquash(phoneCv);
    return true;
  }
  function lapState(p) {
    const phase = p >= 0.84 ? "ai" : "class";
    const aiMix = o.reduce ? +(phase === "ai") : sstep(0.84, 0.862, p);
    let chrome = o.reduce ? 1 : sstep(DOOR_OUT, DOOR_OUT + 0.024, p);
    if (!o.reduce) chrome = Math.min(chrome, 1 - sstep(0.936, 0.95, p));
    // The exit dives into the lesson: the page stays until the camera is almost at the cover pose.
    const fade = o.reduce ? chrome : Math.min(sstep(DOOR_OUT, DOOR_OUT + 0.024, p), 1 - sstep(1 - S.s - 0.016, 1 - S.s - 0.006, p));
    const action = p >= 0.345 && p < 0.397 ? 0 : p >= 0.397 && p < 0.445 ? 1 : p >= 0.56 && p < 0.6 ? 2 : -1;
    const created = phase === "ai" && S.ai.t >= AIT.create;
    return {
      theme: S.palTheme, pal: pal(), phase, aiMix, split: lerp(1060, 1000, aiMix), chrome, fade,
      cls: CLS, classT: S.classT, ai: { tl: AI.tl, create: AIT.create, page: AIT.page }, aiT: S.ai.t,
      action, tap: o.reduce ? 0 : sstep(0.566, 0.59, p), mode: phase === "ai" ? S.mode : 1,
      title: created ? "Photosynthesis · Class 9" : "ICT · Number systems",
    };
  }
  function paintLapIf(p, force) {
    const st = lapState(p);
    // The glucose model keeps turning (real time) once it is on the slide: repaint it at ~30 Hz.
    const live = !o.reduce && st.phase === "ai" && st.aiT * 1000 >= AIT.page * 1000 + AI.M.obj;
    const sig = `${Math.round(st.classT)}|${st.aiT.toFixed(2)}|${st.chrome.toFixed(3)}|${st.fade.toFixed(3)}|${st.aiMix.toFixed(3)}|${st.action}|${st.tap.toFixed(2)}|${S.q.vote}|${st.mode}|${st.theme}|${st.title}`;
    const now = performance.now(), since = now - S.sigs.lapAt;
    if (!force && S.flipAt < 0 && (sig === S.sigs.lap ? !live || since < 33 : since < 15)) return false;
    S.sigs.lap = sig;
    S.sigs.lapAt = now;
    S.lapSplit = st.split;
    paintLaptop(lapCtx, lapCv.width, lapCv.height, st);
    flipSquash(lapCv);
    return true;
  }
  function paintTPhoneIf(p, force, lapChanged) {
    const kind = p < 0.46 ? "student" : p < 0.84 ? "chat" : S.mode === 2 ? "student" : "lock";
    const time = p < 0.46 ? "21:40" : p < 0.84 ? "22:30" : "23:10";
    const pen = o.reduce ? +(p === 0.42) : sstep(0.41, 0.415, p) * (1 - sstep(0.46, 0.47, p));
    const sig = `${kind}|${time}|${pen.toFixed(2)}|${S.palTheme}`;
    const now = performance.now();
    const mirror = kind === "student" && lapChanged && now - S.sigs.tphoneAt > 66;
    if (!force && !mirror && sig === S.sigs.tphone) return false;
    S.sigs.tphone = sig;
    S.sigs.tphoneAt = now;
    paintTPhone(tphoneCtx, tphoneCv.width, tphoneCv.height, { kind, time: lang === "bn" ? bnNum(time) : time, pal: pal(), theme: S.palTheme, lap: lapCv, split: S.lapSplit || 1120, pen });
    return true;
  }
  function paintAtlasNow() {
    paintAtlas(atlasCtx, S.theme, S.theme === "dark" ? CHALK : LIGHT, CLS);
    if (sets.C) sets.C.atlasTex.needsUpdate = true;
  }
  function paintPeek() {
    const t = (performance.now() - S.peekT) % (CLS.M.end + 2000);
    peekCtx.setTransform(1, 0, 0, 1, 0, 0);
    peekCtx.drawImage(bbCanvas(256, 144, S.theme), 0, 0);
    peekCtx.setTransform(256 / 1120, 0, 0, 256 / 1120, 0, -12);
    inkRender(peekCtx, CLS.tl, t, S.theme === "dark" ? CHALK : LIGHT);
  }

  // --------------------------------------------------------- 3D frame ---
  const prevEye = new THREE.Vector3(), prevLook = new THREE.Vector3();
  const tabTip = new THREE.Vector3();
  const curve = { p0: new THREE.Vector3(), p1: new THREE.Vector3(), p2: new THREE.Vector3() };
  const LINK = [new THREE.Vector3(), new THREE.Vector3(), W3(OB, 0.65, 1.48, -0.36), W3(OB, 0.65, 3.2, -4.2)];
  const qId = new THREE.Quaternion(), ndc = new THREE.Vector2();
  function updateCamera(p, dt) {
    camTarget(p, camT);
    const c = S.cam;
    // A jump (rail link, trackpad flick, reload) or a change of set cuts; everything else glides.
    const jump = c.init && Math.abs(p - (c.lastP ?? p)) > 0.04;
    c.lastP = p;
    const snap = !c.init || o.reduce || jump || camT.set !== c.set;
    if (snap) {
      c.eye.copy(camT.eye);
      c.look.copy(camT.look);
      c.fov = camT.fov;
      c.dir.copy(camT.look).sub(camT.eye).normalize();
      c.init = true;
    } else {
      c.eye.x = damp(c.eye.x, camT.eye.x, 0.16, dt);
      c.eye.y = damp(c.eye.y, camT.eye.y, 0.16, dt);
      c.eye.z = damp(c.eye.z, camT.eye.z, 0.16, dt);
      c.look.x = damp(c.look.x, camT.look.x, 0.16, dt);
      c.look.y = damp(c.look.y, camT.look.y, 0.16, dt);
      c.look.z = damp(c.look.z, camT.look.z, 0.16, dt);
      c.fov = damp(c.fov, camT.fov, 0.16, dt);
      // Critically damped direction (no angular cap: a capped turn looks at nothing after a fast scroll).
      const want = tmpV2.copy(c.look).sub(c.eye).normalize();
      c.dir.lerp(want, 1 - Math.exp(-dt / 0.14)).normalize();
    }
    c.set = camT.set;
    const dist = c.eye.distanceTo(c.look);
    camera.position.copy(c.eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(tmpV.copy(c.eye).addScaledVector(c.dir, Math.max(0.05, dist)));
    camera.fov = vfovOf(c.fov);
    camera.aspect = aspect();
    camera.near = clamp(dist * 0.01, 0.004, 1.5);
    camera.far = Math.max(60, dist * 8);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const moved = prevEye.distanceToSquared(c.eye) > 1e-10 || prevLook.distanceToSquared(c.look) > 1e-10;
    prevEye.copy(c.eye);
    prevLook.copy(c.look);
    return moved;
  }
  /** Screens pre-invert the composer's tone curve (see screenMatOf). */
  function toneScreen(mat, glow, door = 0) {
    const U = mat.userData.U;
    U.uInv.value = composer ? 1 : 0;
    U.uExpo.value = renderer.toneMappingExposure;
    U.uGlow.value = Math.min(glow, 1.25);
    // UI whites stay under the bloom threshold (no glare on screens); at a cover pose the
    // full inverse returns so the screen equals the Blank Board.
    U.uCap.value = lerp(0.985, 40, door);
  }
  function frame3d(p, dt, now) {
    const v = visibleSets(p);
    for (const n of SETS) {
      vis[n] = v[n] && !!sets[n];
      if (sets[n] && sets[n].group.visible !== vis[n]) {
        sets[n].group.visible = vis[n];
        if (vis[n] && renderer.shadowMap) renderer.shadowMap.needsUpdate = true;
      }
    }
    // Waiting for a set (a deep link or a long jump): .flat holds the beat's 2D poster.
    const needed = v.A ? "A" : v.B ? "B" : "C";
    const waiting = !sets[needed];
    F3.need = needed;
    const moved = updateCamera(p, dt);
    let draw = moved || S.dirtyAll;
    const light = S.theme === "light";
    // Night stays night in both themes (the theme changes the board medium, not the hour):
    // only the desk gets a touch more exposure under a whiteboard.
    renderer.toneMappingExposure = light && vis.B ? 1.1 : 1;
    const expoComp = composer ? 1 / renderer.toneMappingExposure : 1;
    // A · table at dusk.
    if (vis.A) {
      const A = sets.A, c = cutSystem(p, dt), cut = c.t;
      const out = cut > 0 ? (cut < 0.14 ? (Math.sin(cut * 170) > 0 ? 0.55 : 0.1) * (1 - cut / 0.14) : 0) : 1;
      A.lights.bulb.intensity = 9 * out;
      const dim = sstep(0, 0.7, cut);
      A.lights.dusk.intensity = lerp(0.7, 0.45, dim);
      A.lights.hemi.intensity = lerp(0.5, 0.24, dim);
      A.lights.hemi.color.setHex(0x6a7fae);
      scene.environmentIntensity = lerp(0.35, 0.12, dim);
      A.lights.ledLight.intensity = 1.6 * c.led;
      A.ledMat.color.setHex(K.k6000).multiplyScalar(0.12 + 3.6 * c.led);
      A.fan.rotation.y = c.fanA;
      A.bladeMat.opacity = 1 - 0.85 * sstep(2, 3.4, c.rate);
      A.discMat.opacity = 0.45 * sstep(1.5, 3, c.rate);
      const door = o.reduce ? 0 : Math.max(1 - sstep(S.s, S.s + 0.03, p), sstep(0.214, 0.24, p));
      const glow = lerp(1 + 0.12 * sstep(0.2, 1.2, cut), 1, door);
      toneScreen(A.phone.screenMat, glow, door);
      A.phone.glassMat.opacity = 0.06 * (1 - door);
      if (paintPhoneIf(p, S.dirtyAll)) A.phoneTex.needsUpdate = true;
      audio.hum(c.rate > 0.05 ? 1 : 0, c.rate / 4);
      draw = true;
    } else if (!vis.B) audio.hum(0, 0);
    // B · desk at night.
    if (vis.B) {
      const B = sets.B;
      scene.environmentIntensity = 0.12;
      const lapChanged = paintLapIf(p, S.dirtyAll);
      if (lapChanged) B.lapTex.needsUpdate = true;
      if (paintTPhoneIf(p, S.dirtyAll, lapChanged)) B.tphoneTex.needsUpdate = true;
      const door = o.reduce ? 0 : Math.max(1 - sstep(DOOR_OUT, DOOR_OUT + 0.03, p), sstep(0.935, 1 - S.s - 0.006, p));
      toneScreen(B.lapScreenMat, 1, door);
      toneScreen(B.tphone.screenMat, 1);
      B.lapGlassMat.opacity = 0.06 * (1 - door);
      const late = sstep(0.84, 0.88, p);
      // 23:10: the lamp is the only light (its falloff shows on the wall).
      B.lights.fill.intensity = lerp(0.25, 0.05, late);
      B.lights.hemi.intensity = lerp(0.22, 0.05, late);
      B.lights.lamp.intensity = lerp(1.8, 2.35, late);
      B.alu.envMapIntensity = lerp(1, 0.3, door);
      B.steamTex.offset.y = (now * 0.00006) % 1;
      B.steam.material.rotation = Math.sin(now * 0.0007) * 0.08;
      // The city dissolves as the camera passes the window.
      const outZ = S.cam.eye.z - OB.z;
      const cityFade = 1 - sstep(-0.3, -0.55, outZ);
      B.cityMat.opacity = cityFade;
      B.city.visible = cityFade > 0.01;
      // Stylus over the tablet, in sync with the board ink.
      const inClass = p > 0.28 && p < 0.47;
      const tp = inClass ? inkTip(CLS.tl, S.classT) : null;
      if (tp && tp.c !== "sky") tabletPoint(tp.x, tp.y, tp.active ? 0 : 0.008, tabTip);
      else tabletPoint(1080, 860, 0.03, tabTip);
      const sp = S.stylus;
      if (!sp.init) sp.pos.copy(tabTip), (sp.init = true);
      sp.pos.x = damp(sp.pos.x, tabTip.x, 0.045, dt);
      sp.pos.y = damp(sp.pos.y, tabTip.y, 0.045, dt);
      sp.pos.z = damp(sp.pos.z, tabTip.z, 0.045, dt);
      B.stylus.position.copy(sp.pos).sub(OB);
      B.tipMat.opacity = damp(B.tipMat.opacity, tp && tp.active && tp.c !== "sky" ? 1 : 0, 0.06, dt);
      B.spillMat.opacity = lerp(0.7, 1, late);
      if (renderer.shadowMap && sp.pos.distanceToSquared(sp.last) > 1e-6 && now - sp.shadowAt > 66) {
        renderer.shadowMap.needsUpdate = true;
        sp.shadowAt = now;
        sp.last.copy(sp.pos);
      }
      // Pass the pen: a mint pen icon leaves the board for the phone.
      const pe = o.reduce ? -1 : (p - 0.399) / 0.014;
      B.pen.visible = pe > 0 && pe < 1.25;
      if (B.pen.visible) {
        const e = easeIO(clamp(pe));
        screenPoint(FR.laptop, 1330, 605, 1600, 900, 0.01, curve.p0);
        curve.p2.copy(FR.tphone.c).addScaledVector(FR.tphone.n, 0.012);
        curve.p1.lerpVectors(curve.p0, curve.p2, 0.5).add(tmpV.set(0, 0.1, 0.05));
        tmpV.copy(curve.p0).multiplyScalar((1 - e) * (1 - e)).addScaledVector(curve.p1, 2 * (1 - e) * e).addScaledVector(curve.p2, e * e);
        B.pen.position.copy(tmpV).sub(OB);
        B.pen.material.opacity = 1 - sstep(1, 1.25, pe);
      }
      // The link card leaves the board, leads the camera out of the window.
      const le = o.reduce ? -1 : (p - 0.575) / 0.07;
      B.link.visible = le > 0 && le < 1;
      if (B.link.visible) {
        const p0 = screenPoint(FR.laptop, 1390, 691, 1600, 900, 0.006, LINK[0]);
        LINK[1].copy(p0).addScaledVector(FR.laptop.n, 0.14).y += 0.07;
        const e = clamp(le) * 3, seg3 = Math.min(2, Math.floor(e)), f = easeIO(e - seg3);
        B.link.position.lerpVectors(LINK[seg3], LINK[seg3 + 1], f).sub(OB);
        B.link.quaternion.copy(camera.quaternion);
        B.link.scale.setScalar(1 + clamp(le) * 0.6);
        B.linkMat.opacity = sstep(0, 0.12, le) * (1 - sstep(0.72, 0.98, le));
      }
      draw = true;
    }
    // C · the delta from above.
    if (vis.C) {
      const C = sets.C, maxD = C.net.maxD + 12;
      // The wave is an event, like the power cut: crossing 0.665 starts it and it runs for 2.4 s
      // (expo.out from the town), so every visitor sees the link travel, however they scrolled.
      if (p < 0.655) S.waveAt = -1;
      else if (p >= 0.665 && S.waveAt < 0) S.waveAt = now;
      const wt = S.waveAt < 0 ? -1 : (now - S.waveAt) / 2400;
      const pulse = o.reduce ? (p >= 0.7 || S.shareClicked ? maxD + 20 : -100) : wt < 0 ? -100 : (maxD + 20) * (wt >= 1 ? 1 : 1 - Math.pow(2, -10 * wt));
      if ((pulse > -50) !== S.prevPulseOn && pulse > -50 && !o.reduce) audio.tone();
      S.prevPulseOn = pulse > -50;
      const wo = o.reduce ? +(S.paths === "without" && p === 0.79) : (S.wo = damp(S.wo, +(S.paths === "without" && p >= 0.745 && p < 0.84), 0.25, dt));
      const u = C.riverMat.uniforms, su = C.screenMat.uniforms;
      if (u.uPulse.value !== pulse || u.uWithout.value !== wo) draw = true;
      u.uPulse.value = pulse;
      u.uWithout.value = wo;
      su.uPulse.value = pulse;
      su.uWithout.value = wo > 0.5 ? 1 : 0;
      su.uTime.value = now / 1000;
      // Backlit pages: HDR white in the night (the bloom catches them); the light theme's
      // late evening is a touch brighter around them, so the screens hold back a little.
      su.uGain.value = (light ? 1.08 : 1.16) * expoComp;
      su.uCap.value = light ? 1.12 : 1.5;
      C.glowMat.uniforms.uPulse.value = pulse;
      C.glowMat.uniforms.uAmt.value = light ? 0.08 : 0.14;
      // Light theme: the spec's late-evening grade (dusk-blue land); the night stays a night.
      const gu = C.groundMat.uniforms;
      gu.uLand.value.setHex(light ? 0x1d2b36 : 0x0d171a);
      gu.uSea.value.setHex(light ? 0x15303c : 0x0b1a20);
      gu.uSeaDeep.value.setHex(light ? 0x183a48 : 0x0e2630);
      u.uLand.value.setHex(light ? 0x1d2b36 : 0x0d171a);
      u.uWater.value.setHex(light ? 0x0b1820 : 0x04090d);
      u.uWaterBank.value.setHex(light ? 0x142833 : 0x0a171b);
      C.fogU.uFog.value.setHex(light ? 0x16212a : 0x05080a);
      S.pulse = pulse;
      if (!o.reduce) draw = true;
    }
    if (grainPass) {
      grainPass.uniforms.uTime.value = now / 1000;
      // Zero at every cover pose (DOOR_IN 0.243, DOOR_OUT 0.252, the exit cover ≈ 0.961) so the
      // frame equals the Blank Board when .flat crossfades in. Bloom fades too: a full-frame
      // whiteboard is above the mid tier's 0.85 threshold and would glow at the door.
      const nearCover = o.reduce ? 0 : Math.max(1 - sstep(S.s, S.s + 0.03, p), sstep(0.214, 0.24, p) * (1 - sstep(0.255, 0.29, p)), sstep(0.935, 0.958, p));
      grainPass.uniforms.uVig.value = 0.35 * (1 - nearCover);
      grainPass.uniforms.uGrain.value = 0.02 * (1 - nearCover);
      if (bloom) {
        // The delta: lower threshold so the lit pages glow; the light theme glows less.
        bloom.strength = (vis.C ? (light ? 0.26 : 0.36) : 0.7) * (1 - nearCover);
        bloom.threshold = vis.C ? 0.95 : bloomT;
        bloom.radius = vis.C ? 0.18 : 0.35;
      }
    }
    if (flipTick()) draw = true;
    F3.draw = draw;
    F3.waiting = waiting;
    return F3;
  }
  const F3 = { draw: false, waiting: false, need: "A" };

  // --------------------------------------------------------- 2D frame ---
  let netCv = null;
  const fit2d = { k: 1, ox: 0, oy: 0 };
  function layout2d() {
    if (S.is3d) return;
    // Move the overlays into the CSS device frames.
    devPhone.querySelector(".glass").append(phoneCv, phoneUI);
    devLap.querySelector(".glass").append(lapCv, lapUI);
    devT.querySelector(".glass").append(tphoneCv);
    lapUI.append(quizEl);
    for (const el of [phoneUI, lapUI]) {
      el.classList.add("on");
      el.style.transformOrigin = "0 0";
    }
    requestAnimationFrame(() => {
      if (S.dead) return;
      const pg = devPhone.querySelector(".glass"), lg = devLap.querySelector(".glass");
      phoneUI.style.transform = `scale(${pg.clientWidth / 1170})`;
      lapUI.style.transform = `scale(${lg.clientWidth / 1600})`;
      S.tRect = null;
    });
    netCv = null;
  }
  function paintDelta2d(pulse, wo) {
    const W = flatCv.width, H = flatCv.height, net = deltaNet();
    if (!netCv || netCv.width !== W || netCv.height !== H || netCv.theme !== S.theme) {
      netCv = mkCanvas(W, H);
      netCv.theme = S.theme;
      const g = netCv.getContext("2d"), light = S.theme === "light";
      fit2d.k = Math.min(W / 200, H / 160);
      fit2d.ox = W / 2;
      fit2d.oy = H / 2 - 6 * fit2d.k;
      const k = fit2d.k, X = (x) => fit2d.ox + x * k, Y = (z) => fit2d.oy + z * k;
      g.fillStyle = light ? "#1d2b36" : "#0d171a";
      g.fillRect(0, 0, W, H);
      // Paddy patchwork, the sea under the coast and a chalk shoreline.
      const r = rng(5);
      for (let gx = -120; gx < 120; gx += 5.6)
        for (let gz = -110; gz < 90; gz += 4.3) {
          g.fillStyle = r() < 0.5 ? "rgba(255,255,255,.012)" : "rgba(0,0,0,.05)";
          g.fillRect(X(gx), Y(gz), 5.6 * k - 1, 4.3 * k - 1);
        }
      g.beginPath();
      for (let x = -130; x <= 130; x += 2) g[x === -130 ? "moveTo" : "lineTo"](X(x), Y(coastZ(x)));
      g.lineTo(W, H);
      g.lineTo(0, H);
      g.closePath();
      const sea = g.createLinearGradient(0, Y(60), 0, H);
      sea.addColorStop(0, light ? "#15303c" : "#0b1a20");
      sea.addColorStop(1, light ? "#183a48" : "#0e2630");
      g.fillStyle = sea;
      g.fill();
      g.strokeStyle = "rgba(232,236,233,.3)";
      g.lineWidth = Math.max(1, k * 0.35);
      g.beginPath();
      for (let x = -130; x <= 130; x += 2) g[x === -130 ? "moveTo" : "lineTo"](X(x), Y(coastZ(x)));
      g.stroke();
      g.lineCap = g.lineJoin = "round";
      for (const rv of net.rivers) {
        const path = () => {
          g.beginPath();
          rv.pts.forEach(([x, z], j) => (j ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))));
        };
        const hw = rv.hw.reduce((a2, b2) => a2 + b2, 0) / rv.hw.length;
        path();
        g.strokeStyle = "rgba(232,236,233,.62)";
        g.lineWidth = hw * 2 * k;
        g.stroke();
        g.strokeStyle = "#081014";
        g.lineWidth = hw * 2 * k * 0.72;
        g.stroke();
      }
      netCv.list = screenLayout(net, 140);
    }
    flatCtx.setTransform(1, 0, 0, 1, 0, 0);
    flatCtx.drawImage(netCv, 0, 0);
    const k = fit2d.k;
    flatCtx.fillStyle = "#3ee6b0";
    for (const r of net.rivers)
      r.pts.forEach(([x, z], j) => {
        const dd = r.d[j] - pulse;
        const a = dd > 0 ? Math.max(0, 1 - dd / 4) : Math.exp(dd / 9) * 0.8 + 0.12;
        if (a > 0.02) {
          flatCtx.globalAlpha = Math.min(1, a) * (wo > 0.5 ? 0.5 : 1);
          flatCtx.beginPath();
          flatCtx.arc(fit2d.ox + x * k, fit2d.oy + z * k, r.hw[j] * k * 0.6, 0, Math.PI * 2);
          flatCtx.fill();
        }
      });
    flatCtx.globalAlpha = 1;
    for (const s of netCv.list) {
      const lit = clamp((pulse - s.arrive) / 4), x = fit2d.ox + s.x * k, y = fit2d.oy + s.z * k, w = s.sx * k, h = s.sy * k;
      flatCtx.fillStyle = "#15191d";
      flatCtx.beginPath();
      flatCtx.roundRect(x - w / 2 - 1, y - h - 1, w + 2, h + 2, Math.min(w, h) * 0.12);
      flatCtx.fill();
      if (lit > 0) {
        flatCtx.globalAlpha = lit;
        const fr = wo > 0.5 ? 2 + (s.frame % 2) : s.frame, [ax, ay, aw, ah] = atlasRect(fr, !s.laptop);
        flatCtx.drawImage(atlasCv, ax, ay, aw, ah, x - w / 2, y - h, w, h);
        flatCtx.globalAlpha = 1;
      }
    }
    flatCtx.drawImage(cached("townwin", townWindowCanvas), fit2d.ox + (TOWN[0] - 1.7) * k, fit2d.oy + (TOWN[1] - 2.3) * k, 3.4 * k, 2.3 * k);
  }
  function paintBg2d(kind, cut) {
    const W = flatCv.width, H = flatCv.height, g = flatCtx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (kind === "A") {
      const s = g.createLinearGradient(0, 0, 0, H);
      s.addColorStop(0, cut ? "#0e1528" : "#1b2742");
      s.addColorStop(0.6, cut ? "#1b2540" : "#3a3f55");
      s.addColorStop(1, cut ? "#0b0f18" : "#2a2420");
      g.fillStyle = s;
      g.fillRect(0, 0, W, H);
      g.drawImage(cached("dusk", duskCanvas), W * 0.08, H * 0.06, W * 0.5, H * 0.42);
      g.fillStyle = "rgba(47,107,79,.9)";
      for (let i = 0; i < 7; i++) g.fillRect(W * 0.08 + (i + 0.5) * (W * 0.5 / 7), H * 0.06, Math.max(2, W * 0.004), H * 0.42);
      if (cut) {
        const l = g.createRadialGradient(W * 0.2, H * 0.62, 0, W * 0.2, H * 0.62, W * 0.4);
        l.addColorStop(0, "rgba(255,246,238,.22)");
        l.addColorStop(1, "rgba(255,246,238,0)");
        g.fillStyle = l;
        g.fillRect(0, 0, W, H);
      }
    } else {
      g.fillStyle = "#0c0d0f";
      g.fillRect(0, 0, W, H);
      g.drawImage(cached("city", cityCanvas), W * 0.6, H * 0.05, W * 0.36, H * 0.34);
      const l = g.createRadialGradient(W * 0.32, H * 0.7, 0, W * 0.32, H * 0.7, W * 0.55);
      l.addColorStop(0, "rgba(255,167,87,.32)");
      l.addColorStop(1, "rgba(255,167,87,0)");
      g.fillStyle = l;
      g.fillRect(0, 0, W, H);
    }
  }
  let bgSig = ""; // "" forces a background repaint (resize, theme)
  const bgKey = { kind: "", cut: false, pulse: 0, wo: false, w: 0, theme: "" };
  function frame2d(p, dt, now) {
    const raw = S.raw;
    const seam = (!o.first && raw <= S.s) || (!o.last && raw >= 1 - S.s) || (!o.reduce && p >= DOOR_IN && p < DOOR_OUT);
    const kind = p < (DOOR_IN + DOOR_OUT) / 2 ? "A" : (p > 0.6 && p < 0.845) || (o.reduce && S.shareClicked && p === 0.51) ? "C" : "B";
    flipTick();
    const c = cutSystem(p, dt);
    const tilt = S.tilt;
    tilt.x = damp(tilt.x, o.reduce ? 0 : tilt.tx, 0.12, dt);
    tilt.y = damp(tilt.y, o.reduce ? 0 : tilt.ty, 0.12, dt);
    const onP = !seam && kind === "A", onL = !seam && kind === "B", onT = onL && p < 0.84;
    if (onP !== devPhone.classList.contains("on")) devPhone.classList.toggle("on", onP);
    if (onL !== devLap.classList.contains("on")) devLap.classList.toggle("on", onL);
    if (onT !== devT.classList.contains("on")) devT.classList.toggle("on", onT);
    // Transform-only writes, and only when the tilt (to 0.01°) or the laptop offset changed.
    const rx = Math.round(tilt.y * 800), ry = Math.round(tilt.x * 800), shift = p < 0.84 && kind === "B" ? 1 : 0;
    if (rx !== S.tfRx || ry !== S.tfRy || shift !== S.tfShift) {
      S.tfRx = rx;
      S.tfRy = ry;
      S.tfShift = shift;
      const tf = `translate(-50%,-50%) rotateX(${rx / 100}deg) rotateY(${ry / 100}deg)`;
      devPhone.style.transform = tf;
      devLap.style.transform = `${tf} translateX(${shift ? "-8%" : "0"})`;
      devT.style.transform = tf;
    }
    // Background signature: kind, power, pulse (0.1 m), "without", width, theme; repaint on change only.
    const B = bgKey;
    if (seam) {
      if (B.kind !== "bb") flatKind = "";
      paintFlatBB();
      B.kind = "bb";
    } else if (kind === "C") {
      const pulse = o.reduce ? deltaNet().maxD + 30 : p < 0.662 ? -100 : (deltaNet().maxD + 30) * sstep(0.662, 0.705, p);
      S.wo = damp(S.wo, +(S.paths === "without" && p >= 0.745), 0.25, dt);
      const pq = Math.round(pulse * 10), w = S.wo > 0.5;
      if (B.kind !== "C" || B.pulse !== pq || B.wo !== w || B.w !== flatCv.width || B.theme !== S.theme || bgSig === "") {
        paintDelta2d(pulse, S.wo);
        B.kind = "C";
        B.pulse = pq;
        B.wo = w;
        B.w = flatCv.width;
        B.theme = S.theme;
        bgSig = "C";
      }
      S.pulse = pulse;
    } else {
      const cut = c.t > 0.3;
      if (B.kind !== kind || B.cut !== cut || B.w !== flatCv.width || B.theme !== S.theme || bgSig === "") {
        paintBg2d(kind, cut);
        B.kind = kind;
        B.cut = cut;
        B.w = flatCv.width;
        B.theme = S.theme;
        bgSig = kind;
      }
    }
    if (kind === "A") paintPhoneIf(p, S.dirtyAll);
    if (kind === "B") {
      const ch = paintLapIf(p, S.dirtyAll);
      paintTPhoneIf(p, S.dirtyAll, ch);
    }
    stage.style.opacity = !o.last && raw >= 1 - S.s ? String(clamp(1 - (raw - (1 - S.s)) / S.s)) : "1";
  }

  // ------------------------------------------------------- DOM per frame ---
  const lastCap = {}, CAPS = ["replay", "live", "end", "notes", "paths", "ai"];
  const show = { replay: false, live: false, end: false, notes: false, paths: false, ai: false };
  function copyFrame(p) {
    const s = S.s;
    show.replay = p > s + 0.004 && p < 0.225;
    show.live = p >= 0.285 && p < 0.455;
    show.end = p >= 0.462 && p < 0.56 && !(o.reduce && S.shareClicked);
    show.notes = (p >= 0.565 && p < 0.742) || (o.reduce && S.shareClicked && p === 0.51);
    show.paths = p >= 0.745 && p < 0.838;
    show.ai = p >= 0.848 && p < 0.935;
    let any = false;
    for (const k of CAPS) {
      any ||= show[k];
      if (lastCap[k] !== show[k]) {
        caps[k].classList.toggle("on", show[k]);
        lastCap[k] = show[k];
      }
    }
    const cutOn = o.reduce ? p === 0.18 && (S.powerManual ?? true) : p >= CUT_AT;
    if (lastCap.cut !== cutOn) {
      cutAlt.classList.toggle("on", (lastCap.cut = cutOn));
      cutAlt.textContent = cutOn ? tx("altCut") : "";
    }
    if (lastCap.any !== any) scrim.classList.toggle("on", (lastCap.any = any));
    if (lastCap.r !== show.live) scrim.classList.toggle("r", (lastCap.r = show.live));
    // Clock.
    let ci = 0;
    for (let i = 0; i < CLOCKS.length; i++) if (p >= CLOCKS[i].from) ci = i;
    if (ci !== S.clockIdx) {
      S.clockIdx = ci;
      const c = CLOCKS[ci];
      window.dispatchEvent(new CustomEvent("rupok:clock", { detail: { time: c.time, label: c.label, labelBn: c.labelBn, chapter: "08" } }));
    }
    // Reduced-motion buttons.
    if (o.reduce) {
      powerBtn.classList.toggle("on", p === 0.18);
      const cutNow = S.powerManual ?? true;
      const label = cutNow ? tx("powerOn") : tx("powerOff");
      if (powerBtn.textContent !== label) powerBtn.textContent = label;
      shareBtn.classList.toggle("on", p === 0.51 && !S.shareClicked);
    }
    // Group chat (the "without" path).
    const g = S.paths === "without" && p >= 0.745 && p < 0.838;
    if (g !== gchat.classList.contains("on")) gchat.classList.toggle("on", g);
  }
  const reg = { cx: 0, floor: 0, w: 300, h: 300, sx: 0, sy: -300 };
  const DESK_PILE = W3(OB, 0.2, TOP + 0.004, -0.14), pileXY = [0, 0];
  const sink = [0, 0];
  function uiFrame(p, dt) {
    // Pinned overlays (3D) or framed (2D).
    const inA = p < 0.225 && p > S.s;
    const inQuiz = o.reduce ? p === 0.375 : p >= 0.345 && p < 0.4;
    const inAi = p >= 0.866 && p < 0.936;
    const narrow = size.w < 760 || portrait();
    if (narrow !== term.classList.contains("loose")) {
      term.classList.toggle("loose", narrow);
      if (narrow) {
        ui.append(term);
        term.querySelector(".th").append(modesEl);
      } else {
        lapUI.append(term);
        lapUI.prepend(modesEl);
      }
    }
    const tv = inAi ? "" : "hidden";
    if (term.style.visibility !== tv) term.style.visibility = modesEl.style.visibility = tv;
    if (S.is3d && camera) {
      pin(phoneUI, 1170, 540, FR.phoneA.c, FR.phoneA.r, FR.phoneA.u, FR.phoneA.w, FR.phoneA.h, inA && vis.A && phoneFade(p) > 0.6);
      pin(lapUI, 1600, 900, FR.laptop.c, FR.laptop.r, FR.laptop.u, FR.laptop.w, FR.laptop.h, inAi && vis.B && !narrow);
      // The quiz card flips out of the slide toward the camera.
      const fin = o.reduce ? 1 : sstep(0.35, 0.365, p), fout = o.reduce ? 0 : sstep(0.388, 0.398, p), e = fin * (1 - fout);
      if (inQuiz && vis.B && e > 0.04) {
        // It lifts off the slide (3.5 cm) and leans toward the camera; the equation stays readable on its left.
        const lf = FR.laptop, ang = -0.18 - (1 - e) * 1.2;
        const c = screenPoint(lf, 760, 566, 1600, 900, 0.004 + 0.035 * e, _l2);
        const u = tmpV2.copy(lf.u).applyAxisAngle(lf.r, ang);
        const w = 0.11 * (0.6 + 0.4 * e);
        pin(quizEl, 560, 380, c, lf.r, u, w, (w * 380) / 560, true);
      } else if (quizEl.classList.contains("on")) quizEl.classList.remove("on");
      // Bubbles region from the teacher's phone screen.
      const showBub = (p > 0.462 && p < 0.6) || (o.reduce && p === 0.51);
      if (showBub && vis.B) {
        const r = rectOf(FR.tphone);
        if (r && proj(DESK_PILE, pileXY)) {
          // The pile lands on the desk to the left of the phone stand.
          const pcx = (r.x0 + r.x1) / 2;
          reg.cx = Math.min(pileXY[0], pcx - r.w * 0.9);
          reg.floor = pileXY[1];
          reg.w = clamp(2 * (pcx - reg.cx) + r.w * 0.6 + 240, 260, size.w - 24);
          reg.h = r.h;
          reg.sx = pcx - reg.cx - r.w * 0.2;
          reg.sy = r.y0 + r.h * 0.12 - reg.floor;
        }
        proj(FR.laptop.c, sink);
      }
    } else if (!S.is3d) {
      phoneUI.classList.toggle("on", inA);
      lapUI.classList.toggle("on", true);
      const fin = o.reduce ? 1 : sstep(0.35, 0.365, p), fout = o.reduce ? 0 : sstep(0.388, 0.398, p), e = fin * (1 - fout);
      quizEl.classList.toggle("on", inQuiz && e > 0.04);
      quizEl.style.transform = `translate(520px,200px) perspective(900px) rotateX(${((1 - e) * 70).toFixed(1)}deg) scale(${(0.6 + 0.4 * e).toFixed(3)})`;
      if (!S.tRect || S.tRectAt !== Math.round(size.w)) {
        const r = devT.getBoundingClientRect(), sr = stage.getBoundingClientRect();
        if (r.width > 0) S.tRect = { x0: r.left - sr.left, x1: r.right - sr.left, y0: r.top - sr.top, y1: r.bottom - sr.top, w: r.width, h: r.height };
        S.tRectAt = Math.round(size.w);
        const lr = devLap.getBoundingClientRect();
        sink[0] = lr.left - sr.left + lr.width / 2;
        sink[1] = lr.top - sr.top + lr.height / 2;
      }
      if (S.tRect) {
        const pcx = (S.tRect.x0 + S.tRect.x1) / 2;
        reg.cx = pcx - S.tRect.w * 1.3;
        reg.floor = S.tRect.y1 + 10;
        reg.w = clamp(2 * (pcx - reg.cx) + S.tRect.w * 0.6 + 240, 260, size.w - 24);
        reg.h = S.tRect.h;
        reg.sx = pcx - reg.cx - S.tRect.w * 0.2;
        reg.sy = S.tRect.y0 + S.tRect.h * 0.12 - reg.floor;
      }
    }
    bubbleSystem(p, dt, reg);
    placeBubbles(p, reg, sink);
    // Hover peek on a lit screen of the delta.
    const showPeek = S.hover.id >= 0 && (p > 0.68 && p < 0.84);
    if (showPeek !== peek.classList.contains("on")) {
      peek.classList.toggle("on", showPeek);
      if (showPeek) S.peekT = performance.now();
    }
    if (showPeek) {
      paintPeek();
      peek.style.transform = `translate3d(${clamp(S.hover.x + 16, 8, size.w - 270)}px,${clamp(S.hover.y - 190, 8, size.h - 190)}px,0)`;
    }
    // Phone replay controls.
    if (inA && !S.rp.drag) {
      const v = String(Math.round((S.rp.t / S.rp.len) * 1000));
      if (range.value !== v) range.value = v;
    }
  }
  function hoverPick(p) {
    if (!(p > 0.68 && p < 0.84) || S.hover.x < 0) {
      S.hover.id = -1;
      return;
    }
    if (!S.hover.moved) return;
    S.hover.moved = false;
    if (S.is3d && sets.C && camera) {
      raycaster.setFromCamera(ndc.set((S.hover.x / size.w) * 2 - 1, -(S.hover.y / size.h) * 2 + 1), camera);
      const hit = raycaster.intersectObject(sets.C.screens, false)[0];
      const id = hit?.instanceId ?? -1;
      S.hover.id = id >= 0 && sets.C.list[id].arrive < S.pulse ? id : -1;
    } else if (!S.is3d && netCv?.list) {
      const dpr = flatCv.width / size.w, x = S.hover.x * dpr, y = S.hover.y * dpr, k = fit2d.k;
      S.hover.id = netCv.list.findIndex((s) => Math.abs(fit2d.ox + s.x * k - x) < (s.sx * k) / 2 + 2 && Math.abs(fit2d.oy + (s.z - s.sy / 2) * k - y) < (s.sy * k) / 2 + 2 && s.arrive < S.pulse);
    }
  }

  // ------------------------------------------------------------ the tick ---
  let lastNow = performance.now(), firstDrawn = false;
  function gov(dtMs) {
    if (!renderer) return;
    if (G.samples.length < 30) {
      G.samples.push(dtMs);
      if (G.samples.length === 30) G.interval = [...G.samples].sort((a, b) => a - b)[8];
      return;
    }
    G.frames++;
    if (dtMs > 1.5 * G.interval) G.miss++;
    if (G.frames < 120) return;
    if (G.miss > 24) {
      if (G.step < DPR_STEPS.length - 1) {
        G.step++;
        resize();
      } else if (bloom && !G.bloomOff) {
        G.bloomOff = true;
        bloom.enabled = false;
        lsSet(`rupok.v2.q.${MOD}.bloom`, "off");
      }
      lsSet(`rupok.v2.q.${MOD}`, String(G.step));
    } else if (G.miss < 2 && G.step > 0 && G.rises < 2) {
      G.step--;
      G.rises++;
      resize();
      lsSet(`rupok.v2.q.${MOD}`, String(G.step));
    }
    G.frames = 0;
    G.miss = 0;
  }
  function tick() {
    if (!S.running || S.dead) return;
    const now = performance.now(), dtMs = Math.min(100, now - lastNow);
    // Story clocks (replay, power cut, transcript, bubbles) run on real time even when frames
    // are slow; only the damped camera uses the clamped step.
    const realMs = Math.min(1000, now - lastNow);
    S.dtR = realMs / 1000;
    lastNow = now;
    const dt = dtMs / 1000;
    S.time += dt;
    const raw = S.target;
    S.raw = raw;
    // Reduced motion: hold the rest pose of the current beat; cut with a 200 ms crossfade.
    let p = raw;
    if (o.reduce) {
      const r = restOf(raw);
      if (S.restShown === null) S.restShown = r;
      if (r !== S.restShown)
        dipTo(() => {
          S.restShown = restOf(S.target);
          if (S.restShown !== 0.51) S.shareClicked = false;
          if (S.restShown !== 0.18) S.powerManual = null;
        });
      // The "Share class notes" button crossfades the messages rest to the lit delta.
      p = S.restShown === 0.51 && S.shareClicked ? 0.7 : S.restShown;
    }
    S.p = p;
    // Phone replay clock (time-driven, scrub and speed by the visitor).
    const rp = S.rp;
    if (p < 0.25) {
      if (o.reduce && !rp.userPlay) rp.t = rp.len;
      else if (rp.playing && !rp.drag) {
        rp.t += realMs * rp.speed;
        if (rp.t > rp.len + 2500) rp.t = 0;
      }
    }
    // Class board ink (scrubbed by p, speed-capped at 4× real time).
    const tgt = classTarget(p);
    S.classT = o.reduce ? tgt : S.classT + clamp(tgt - S.classT, -4 * realMs, 4 * realMs);
    aiSystem(p, S.dtR);
    S.aiState.spin = o.reduce ? S.ai.t : S.time;
    // Writing voice: chalk on the phone replay, marker on the laptop, pencil for the student.
    if (o.shared.soundOn) {
      if (p < 0.245 && rp.playing) writeSound(LES.tl, rp.t, S.theme === "dark" ? "chalk" : "marker", dtMs);
      else if (p > 0.28 && p < 0.46) writeSound(CLS.tl, S.classT, null, dtMs);
      else if (p > 0.86 && p < 0.96) writeSound(AI.tl, (S.ai.t - AIT.page) * 1000, "marker", dtMs);
      else writeSound(null, 0, "marker", dtMs);
      audio.crickets(p > 0.86 && p < 0.97);
    }
    copyFrame(p);
    hoverPick(p);
    manageSets(o.reduce ? p : raw);
    const seamIn = !o.first && raw <= S.s, seamOut = !o.last && raw >= 1 - S.s;
    let f3 = null;
    if (S.is3d && renderer) {
      try {
        f3 = frame3d(p, dt, now);
      } catch (e) {
        console.error(e);
        toFlat();
      }
    }
    if (f3 && S.is3d && renderer) {
      const { draw, waiting } = f3;
      const door = !o.reduce && p >= DOOR_IN && p < DOOR_OUT;
      // The exit: once the camera sits at the laptop's cover pose, the Blank Board takes over.
      const atExit = !o.last && !o.reduce && raw >= 1 - S.s - 0.006;
      setFlat(seamIn || atExit || door || waiting || !firstDrawn);
      if (door) paintFlatDoor(p);
      else if (seamIn || atExit) paintFlatBB();
      else if (waiting) paintFlatWait(f3.need, p);
      stage.style.opacity = seamOut ? String(clamp(1 - (raw - (1 - S.s)) / S.s)) : "1";
      if (!seamOut && !waiting && (draw || S.dirtyAll || !firstDrawn)) {
        if (composer) composer.render(dt);
        else renderer.render(scene, camera);
        gov(dtMs);
        if (!firstDrawn) {
          firstDrawn = true;
          glCv.classList.add("on");
          readyOnce();
        }
      }
    } else {
      frame2d(p, dt, now);
      setFlat(true);
      if (!firstDrawn) {
        firstDrawn = true;
        readyOnce();
      }
    }
    uiFrame(p, dt);
    S.dirtyAll = false;
    if (dbg) {
      const info = renderer?.info.render;
      dbg.textContent = `night  p ${raw.toFixed(3)}→${p.toFixed(3)}\nfps ${(1000 / Math.max(1, dtMs)).toFixed(0)}  dpr ${size.dpr.toFixed(2)} step ${G.step}\ncalls ${info?.calls ?? "-"}  tris ${info?.triangles ?? "-"}\nsets ${["A", "B", "C"].filter((n) => sets[n]).join("")} vis ${["A", "B", "C"].filter((n) => vis[n]).join("")}`;
    }
  }
  const snd = { x: 0, y: 0, has: false };
  function writeSound(tl, t, kind, dtMs) {
    const tp = tl ? inkTip(tl, t) : null;
    const k = kind ?? (tp?.c === "sky" ? "pencil" : "marker");
    if (tp && tp.active) {
      audio.writing(snd.has ? Math.hypot(tp.x - snd.x, tp.y - snd.y) / Math.max(1, dtMs) : 0, k);
      snd.x = tp.x;
      snd.y = tp.y;
      snd.has = true;
    } else {
      audio.writing(0, k);
      snd.has = false;
    }
  }
  function dipTo(fn) {
    if (S.dipping) return;
    S.dipping = true;
    const fb = $(".fb");
    glCv.style.opacity = "0";
    fb.style.opacity = "0";
    setTimeout(() => {
      if (S.dead) return;
      fn();
      S.dirtyAll = true;
      glCv.style.opacity = "";
      fb.style.opacity = "";
      S.dipping = false;
    }, 110);
  }
  let readied = false;
  function readyOnce() {
    if (readied) return;
    readied = true;
    S.ready = true;
    o.onReady?.();
    window.dispatchEvent(new CustomEvent("rupok:ready", { detail: { module: MOD } }));
  }
  function startStop() {
    const run = S.ready0 && !S.dead && S.inView && S.visible;
    if (run && !S.running) {
      S.running = true;
      lastNow = performance.now();
      gsap.ticker.add(tick);
    } else if (!run && S.running) {
      S.running = false;
      gsap.ticker.remove(tick);
      audio.mute();
    }
  }

  // ------------------------------------------------------- interactions ---
  playBtn.addEventListener("click", () => {
    const rp = S.rp;
    if (o.reduce && !rp.userPlay) {
      rp.userPlay = true;
      rp.t = 0;
      rp.playing = true;
      rp.speed = 1;
      spdBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.s === "1")));
    } else rp.playing = !rp.playing;
    syncPlay();
  });
  const syncPlay = () => {
    const playing = S.rp.playing && !(o.reduce && !S.rp.userPlay);
    playBtn.textContent = playing ? "❚❚" : "▶";
    playBtn.setAttribute("aria-label", playing ? tx("pause") : tx("play"));
    const aiPlaying = S.ai.playing && !(o.reduce && !S.ai.userPlay);
    ppBtn.textContent = aiPlaying ? `❚❚ ${tx("pause")}` : `▶ ${tx("play")}`;
    ppBtn.setAttribute("aria-pressed", String(!aiPlaying));
  };
  range.addEventListener("input", () => {
    S.rp.drag = true;
    if (o.reduce) S.rp.userPlay = true;
    S.rp.t = (+range.value / 1000) * S.rp.len;
  });
  range.addEventListener("change", () => (S.rp.drag = false));
  range.addEventListener("pointerup", () => (S.rp.drag = false));
  spdBtns.forEach((b) =>
    b.addEventListener("click", () => {
      S.rp.speed = +b.dataset.s;
      spdBtns.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    }),
  );
  $$(".quiz .qo button").forEach((b) =>
    b.addEventListener("click", () => {
      const i = +b.dataset.o;
      S.q.vote = i;
      $$(".quiz .qo button").forEach((x) => {
        x.classList.toggle("right", +x.dataset.o === 2);
        x.classList.toggle("wrong", x === b && i !== 2);
      });
      $(".quiz .qr").textContent = i === 2 ? tx("quizRight") : tx("quizWrong");
      S.dirtyAll = true;
    }),
  );
  function tablist(listEl, onPick) {
    const tabs = [...listEl.querySelectorAll('[role="tab"]')];
    const pick = (t, focus) => {
      tabs.forEach((x) => {
        const sel = x === t;
        x.setAttribute("aria-selected", String(sel));
        x.tabIndex = sel ? 0 : -1;
      });
      if (focus) t.focus();
      onPick(t);
    };
    tabs.forEach((t) => t.addEventListener("click", () => pick(t, false)));
    listEl.addEventListener("keydown", (e) => {
      const i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      const n = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        pick(tabs[e.key === "Home" ? 0 : tabs.length - 1], true);
      } else if (n) {
        e.preventDefault();
        pick(tabs[(i + n + tabs.length) % tabs.length], true);
      }
    });
  }
  tablist($(".c-paths .tabs"), (t) => {
    const without = t.id === "nt-without";
    const was = S.paths;
    S.paths = without ? "without" : "with";
    $("#np-with").hidden = without;
    $("#np-without").hidden = !without;
    if (without && was !== "without") {
      gsap.killTweensOf([drop, fileMsg]);
      if (o.reduce) gsap.set(fileMsg, { opacity: 1 });
      else {
        gsap.fromTo(drop, { y: -40, opacity: 0, rotationX: 58 }, { y: 250, opacity: 1, duration: 0.7, ease: "power2.in" });
        gsap.to(drop, { opacity: 0, duration: 0.2, delay: 0.7 });
        gsap.fromTo(fileMsg, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.35, delay: 0.72, ease: "power2.out" });
      }
    }
  });
  tablist(modesEl, (t) => {
    S.mode = +t.dataset.m;
    S.dirtyAll = true;
  });
  tablist($(".term .th [role=tablist]"), (t) => {
    S.ai.agent = t.dataset.a;
    termHead.textContent = AGENTS[S.ai.agent].head;
  });
  ppBtn.addEventListener("click", () => toggleAi());
  function toggleAi() {
    const a = S.ai;
    if (o.reduce && !a.userPlay) {
      a.userPlay = true;
      a.t = 0;
      a.playing = true;
    } else if (a.t >= AIT.total - 0.01) {
      a.t = 0;
      a.userPlay = true;
      a.playing = true;
    } else a.playing = !a.playing;
    syncPlay();
  }
  powerBtn.addEventListener("click", () => dipTo(() => (S.powerManual = !(S.powerManual ?? true))));
  shareBtn.addEventListener("click", () => dipTo(() => (S.shareClicked = true)));
  on(window, "keydown", (e) => {
    if (!S.inView || S.dead || e.key !== " " || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON" || tag === "A" || document.activeElement?.isContentEditable) return;
    const p = S.p;
    const nearAi = Math.abs(S.raw - 0.9) < 0.035 || (o.reduce && p === 0.9);
    const nearReplay = Math.abs(S.raw - 0.08) < 0.035 || Math.abs(S.raw - 0.18) < 0.03 || (o.reduce && (p === 0.08 || p === 0.18));
    if (nearAi) {
      e.preventDefault();
      toggleAi();
    } else if (nearReplay) {
      e.preventDefault();
      playBtn.click();
    }
  });
  const onPointer = (e) => {
    const r = stage.getBoundingClientRect();
    S.hover.x = e.clientX - r.left;
    S.hover.y = e.clientY - r.top;
    S.hover.moved = true;
    S.tilt.tx = (S.hover.x / Math.max(1, r.width)) * 2 - 1;
    S.tilt.ty = -((S.hover.y / Math.max(1, r.height)) * 2 - 1);
  };
  on(stage, "pointermove", onPointer);
  on(stage, "pointerdown", onPointer);
  on(stage, "pointerleave", () => {
    S.hover.x = -1;
    S.hover.id = -1;
    S.tilt.tx = S.tilt.ty = 0;
  });
  on(window, "rupok:theme", (e) => {
    const t = e.detail?.theme === "light" ? "light" : "dark";
    if (t === S.theme) return;
    S.flipFrom = S.palTheme;
    S.theme = t;
    S.flipAt = performance.now();
    flatKind = "";
    bgSig = "";
    netCv = null;
    if (CLS) paintAtlasNow();
    S.dirtyAll = true;
  });
  on(window, "rupok:sound", (e) => {
    if (e.detail && "on" in e.detail && !e.detail.on) audio.mute();
  });
  on(document, "visibilitychange", () => {
    S.visible = document.visibilityState === "visible";
    startStop();
  });
  const io = new IntersectionObserver(([en]) => {
    S.inView = en.isIntersecting;
    startStop();
  });
  io.observe(stage);
  const ro = new ResizeObserver(() => resize());
  ro.observe(stage);
  const onMQ = () => resize();
  phoneMQ.addEventListener("change", onMQ);
  cleanups.push(() => phoneMQ.removeEventListener("change", onMQ));

  // ------------------------------------------------------------ scroll ---
  const st = ScrollTrigger.create({
    trigger: container,
    start: "top top",
    end: "bottom bottom",
    onUpdate: (s) => (S.target = s.progress),
    snap: !o.reduce && !coarse && ScrollTrigger.isTouch !== 1 ? { snapTo: RESTS, duration: { min: 0.3, max: 0.7 }, delay: 0.12, ease: "power2.inOut", directional: true } : undefined,
  });
  S.target = st.progress;

  // ------------------------------------------------------------- start ---
  resize();
  paintFlatBB();
  setFlat(true);
  (async () => {
    try {
      await Promise.race([
        Promise.all(["600 54px Geist", "italic 600 45px Geist", "500 15px Geist", "600 20px Geist", "800 46px Geist", '700 20px "Hind Siliguri"', "700 20px \"Hind Siliguri\"", "700 40px \"Inter Variable\""].map((f) => document.fonts?.load(f).catch(() => null))),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    } catch {
      /* fonts are a nicety; system faces are fine */
    }
    if (S.dead) return;
    LES = buildLesson();
    S.rp.len = LES.len;
    CLS = buildClass(S.q);
    AI = buildAi(S.aiState);
    AIT = aiTimes();
    lines.forEach((ln, i) => (lineAt[i] = ln.dataset.t != null ? 0.3 : ln.dataset.c != null ? AIT.call[+ln.dataset.c] : AIT.ok[+ln.dataset.k]));
    paintAtlasNow();
    if (o.reduce) {
      S.ai.playing = true;
      syncPlay();
    }
    try {
      if (S.is3d && !initGL()) S.is3d = false;
      if (S.is3d) {
        resize();
        const p0 = o.reduce ? restOf(S.target) : S.target;
        manageSets(p0);
        const v = visibleSets(p0);
        await ensureSet(v.A ? "A" : v.B ? "B" : "C");
        if (S.dead) return;
      }
    } catch (e) {
      console.error(e);
      if (S.is3d) toFlat();
      S.is3d = false;
    }
    if (!S.is3d) {
      container.classList.add("is-2d");
      for (const k of ["dusk", "city"]) cached(k, k === "dusk" ? duskCanvas : cityCanvas);
      layout2d();
    }
    S.ready0 = true;
    S.dirtyAll = true;
    syncPlay();
    startStop();
  })();

  // ----------------------------------------------------------- destroy ---
  return {
    destroy() {
      if (S.dead) return;
      S.dead = true;
      S.running = false;
      gsap.ticker.remove(tick);
      st.kill();
      io.disconnect();
      ro.disconnect();
      cleanups.forEach((f) => f());
      gsap.killTweensOf([drop, fileMsg]);
      audio.dispose();
      releaseGL();
      pinQ.clear();
      root.remove();
      container.classList.remove("rk-night", "is-2d", "is-reduce");
      container.style.height = "";
    },
  };
}
