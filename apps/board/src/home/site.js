// Rupok v2 page shell (boot module). Owns only chrome and mounting:
// the nav, the মাত্রা rail and clock, theme / sound / language, the mount
// manager (lazy mount near the viewport, at most two live WebGL modules),
// the single snap policy and the page-transition fallback. All 3D and all
// chapter copy live in the modules (see STORYBOARD.md A6).
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger.js";
import { narrate } from "./narration.js";

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

const doc = document.documentElement;
const q = new URLSearchParams(location.search);
const mm = (s) => matchMedia(s);
const lang = doc.lang.startsWith("bn") ? "bn" : "en";
const flat = q.has("flat");
const reduce = flat || mm("(prefers-reduced-motion: reduce)").matches;
const SEAM = 40; // svh
const MAX_LIVE = 2;
const phoneMQ = mm("(max-width: 760px)");
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
// The English page is English only: chapters still carry Bangla twins for
// ?lang=bn, so on the English page no canvas (board ink, labels, posters)
// draws a Bangla string. ponytail: one guard here instead of ~300 call sites;
// a layout that reserved room for a Bangla line keeps that room.
if (lang !== "bn") {
  const BN = /[ঀ-৿]/;
  for (const C of [CanvasRenderingContext2D, globalThis.OffscreenCanvasRenderingContext2D].filter(Boolean)) {
    for (const k of ["fillText", "strokeText"]) {
      const f = C.prototype[k];
      C.prototype[k] = function (t, ...a) { if (!BN.test(t)) f.call(this, t, ...a); };
    }
  }
}
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bnNum = (s) => String(s).replace(/[0-9]/g, (d) => BN_DIGITS[+d]);

// ------------------------------------------------------------- chapters ---
// L = [desktop, phone] container length in svh; must equal the module's own L
// so the page never changes length when a module mounts or is destroyed.
// PACE scales every chapter (shell and modules alike): the same beats in less
// scrolling. 1 is the storyboard's length.
const PACE = 0.72;
const CHAPTERS = [
  { id: "ch-hero",   module: "classroom", act: "dawn",     L: [1000, 840] },
  { id: "ch-say",    module: "board",                      L: [1100, 1000] },
  { id: "ch-sketch", module: "sketch",                     L: [800, 700] },
  { id: "ch-hand",   module: "anyboard",                   L: [900, 800] },
  { id: "ch-academy", module: "academy",                   L: [1000, 900] },
  { id: "ch-night",  module: "night",                      L: [1300, 1100] },
  { id: "ch-next",   module: "classroom", act: "tomorrow", L: [660, 560] },
];

// ------------------------------------------------------------------ tier ---
function hasWebGL2() {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2");
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch { return false; }
}
function detectTier() {
  const n = navigator, cores = n.hardwareConcurrency || 4, mem = n.deviceMemory || 8;
  if (n.connection?.saveData || cores <= 2 || mem <= 2) return "low";
  if (mm("(pointer: coarse)").matches || cores <= 4 || mem <= 4) return "mid";
  return "high";
}
const TIERS = ["high", "mid", "low", "none"];
let tier = q.get("tier");
if (!TIERS.includes(tier)) tier = store.get("rupok.v2.tier");
if (!TIERS.includes(tier)) tier = detectTier();
if (tier !== "none" && !hasWebGL2()) tier = "none";
// Render the 3D no denser than 1.5× (1.25× below "high"): on a high-DPI laptop it would
// otherwise draw up to four times the pixels for a hardly visible gain.
{
  const real = window.devicePixelRatio || 1;
  if (real > 1.25) Object.defineProperty(window, "devicePixelRatio", { configurable: true, get: () => Math.min(real, tier === "high" ? 1.5 : 1.25) });
}

// ----------------------------------------------------------- shared state ---
let theme = doc.dataset.theme || (mm("(prefers-color-scheme: dark)").matches ? "dark" : "light");
const shared = { strokes: [], audio: null, soundOn: false };
try {
  const s = JSON.parse(sessionStorage.getItem("rupok.v2.visitor") || "[]");
  if (Array.isArray(s)) shared.strokes.push(...s);
} catch {}

// ------------------------------------------------------- one snap policy ---
// Every module may ask ScrollTrigger to snap to its rest points. During a seam
// two modules' triggers are active at once and would pull against each other,
// so the shell wraps each module's snap: no snapping while inside a seam, never
// snapping into a seam, no snapping back past the last rest in the scroll
// direction, and none while the shell is jumping.
let snapLock = 0;
function nearest(a, v) { let b = v, d = Infinity; for (const r of a) { const k = Math.abs(r - v); if (k < d) { d = k; b = r; } } return b; }
function directional(a, v, dir) {
  if (!dir) return nearest(a, v);
  if (dir > 0) { for (const r of a) if (r >= v - 1e-3) return r; return v; }
  for (let i = a.length - 1; i >= 0; i--) if (a[i] <= v + 1e-3) return a[i];
  return v;
}
function guardSnap(snap) {
  const cfg = snap && typeof snap === "object" && !Array.isArray(snap) ? { ...snap } : { snapTo: snap };
  const orig = cfg.snapTo;
  let fn;
  if (typeof orig === "function") fn = orig;
  else if (Array.isArray(orig)) {
    const a = orig.filter((x) => typeof x === "number").sort((x, y) => x - y);
    fn = cfg.directional === false ? (v) => nearest(a, v) : (v, st) => directional(a, v, st.direction);
  } else return cfg;
  cfg.snapTo = (v, st) => {
    if (snapLock > performance.now()) return v;
    const range = st.end - st.start;
    if (!(range > 0)) return v;
    const s = (innerHeight * SEAM / 100) / range;
    if (st.progress < s || st.progress > 1 - s) return v;
    const r = fn(v, st);
    if (typeof r !== "number" || !Number.isFinite(r) || r < s || r > 1 - s) return v;
    return r;
  };
  return cfg;
}
const create0 = ScrollTrigger.create;
ScrollTrigger.create = function (vars, animation) {
  if (vars && vars.snap && vars.trigger instanceof Element && vars.trigger.matches("main > .m")) {
    vars = { ...vars, snap: guardSnap(vars.snap) };
  }
  return create0.call(this, vars, animation);
};

// ------------------------------------------------------------ the shell ---
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Bangla page: swap nav strings that carry a data-bn twin.
if (lang === "bn") for (const el of $$("[data-bn]")) el.textContent = el.dataset.bn;

// Theme: the board medium only (Blackboard / Whiteboard). Toggles may appear
// in the nav and in the menu; every copy stays in sync.
const themeBtns = $$("[data-theme-toggle]");
function paintThemeBtn() {
  const dark = theme === "dark";
  for (const b of themeBtns) {
    b.querySelector(".lbl").textContent = lang === "bn" ? (dark ? "ব্ল্যাকবোর্ড" : "হোয়াইটবোর্ড") : (dark ? "Blackboard" : "Whiteboard");
    b.setAttribute("aria-label", lang === "bn" ? `বোর্ড: ${dark ? "ব্ল্যাকবোর্ড" : "হোয়াইটবোর্ড"}। বদলান` : `Board: ${dark ? "blackboard" : "whiteboard"}. Switch`);
  }
}
function setTheme(t, persist) {
  theme = t;
  doc.dataset.theme = t;
  if (persist) store.set("rupok.v2.theme", t);
  paintThemeBtn();
  dispatchEvent(new CustomEvent("rupok:theme", { detail: { theme: t } }));
}
for (const b of themeBtns) b.addEventListener("click", () => setTheme(theme === "dark" ? "light" : "dark", true));
mm("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
  if (!store.get("rupok.v2.theme")) setTheme(e.matches ? "dark" : "light", false);
});
paintThemeBtn();

// Sound: off by default; the AudioContext is born inside the click.
const soundBtns = $$("[data-sound-toggle]");
function paintSoundBtn() {
  for (const b of soundBtns) {
    b.setAttribute("aria-pressed", String(shared.soundOn));
    b.querySelector(".lbl").textContent = lang === "bn" ? (shared.soundOn ? "শব্দ চালু" : "শব্দ বন্ধ") : (shared.soundOn ? "Sound on" : "Sound off");
  }
}
for (const b of soundBtns) b.addEventListener("click", () => {
  try {
    if (!shared.audio) shared.audio = new (window.AudioContext || window.webkitAudioContext)();
  } catch { shared.audio = null; }
  shared.soundOn = !shared.soundOn && !!shared.audio;
  if (shared.soundOn) shared.audio.resume?.();
  paintSoundBtn();
  dispatchEvent(new CustomEvent("rupok:sound", { detail: { on: shared.soundOn, audio: shared.audio } }));
});
paintSoundBtn();

// With Sound on, the narrator reads each beat as you scroll (English page).
if (lang === "en") narrate(shared);

// Language and "Read as a page" links keep the other flags.
function withParams(mut) { const u = new URL(location.href); mut(u.searchParams); u.hash = ""; return u.pathname + u.search; }
for (const a of $$("[data-lang-link]")) {
  a.href = withParams((p) => (lang === "bn" ? p.delete("lang") : p.set("lang", "bn")));
  a.textContent = lang === "bn" ? "English" : "বাংলা";
  a.lang = lang === "bn" ? "en" : "bn";
}
for (const a of $$("[data-flat-link]")) {
  a.href = withParams((p) => (flat ? p.delete("flat") : p.set("flat", "1")));
  a.textContent = lang === "bn" ? (flat ? "সিনেমা হিসেবে দেখুন" : "পেজ হিসেবে পড়ুন") : (flat ? "Watch as a film" : "Read as a page");
}

// Menu (chapters + settings; on phones also the links).
const menu = $("#menu"), menuBtns = $$("[data-menu]");
let menuReturn = null;
function setMenu(open) {
  menu.classList.toggle("open", open);
  menu.toggleAttribute("inert", !open);
  for (const b of menuBtns) b.setAttribute("aria-expanded", String(open));
  if (open) { menuReturn = document.activeElement; menu.querySelector("a,button")?.focus({ preventScroll: true }); }
  else if (menuReturn && menu.contains(document.activeElement)) menuReturn.focus({ preventScroll: true });
}
for (const b of menuBtns) b.addEventListener("click", (e) => { e.stopPropagation(); setMenu(!menu.classList.contains("open")); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && menu.classList.contains("open")) { setMenu(false); e.stopPropagation(); } }, true);
document.addEventListener("click", (e) => { if (menu.classList.contains("open") && !menu.contains(e.target)) setMenu(false); });
menu.setAttribute("inert", "");

// --------------------------------------------------- the rail and clock ---
const railPath = $("#rail-ink");
create0.call(ScrollTrigger, {
  start: 0, end: "max",
  onUpdate: (s) => { if (railPath) railPath.style.strokeDashoffset = String(1 - s.progress); },
});
const clock = $("#clock"), clockTime = $("#clock .time"), clockLabel = $("#clock .label"), clockHand = $("#clock .hand"), clockLive = $("#clock-live");
let lastClock = "";
addEventListener("rupok:clock", (e) => {
  const d = e.detail || {};
  if (!d.time) return;
  const key = d.time + (d.label || "");
  if (key === lastClock) return;
  lastClock = key;
  const time = lang === "bn" ? (d.timeBn || bnNum(d.time)) : d.time;
  const label = lang === "bn" ? (d.labelBn || d.label || "") : (d.label || "");
  clockTime.textContent = time;
  clockLabel.textContent = label;
  if (label) clockLabel.lang = lang; else clockLabel.removeAttribute("lang");
  const [h, m] = d.time.split(":").map(Number);
  if (Number.isFinite(h) && clockHand) clockHand.style.transform = `rotate(${((h % 12) + (m || 0) / 60) * 30}deg)`;
  clock.classList.add("on");
  if (clockLive) clockLive.textContent = label ? `${time} · ${label}` : time;
});

// ---------------------------------------------------------- mount manager ---
const recs = CHAPTERS.map((ch, i) => ({
  ...ch, i, sec: document.getElementById(ch.id),
  inst: null, loading: false, wanted: false, failed: false, gen: 0, slowTimer: 0, dropTimer: 0,
}));
const heightFor = (r) => `${Math.round((phoneMQ.matches ? r.L[1] : r.L[0]) * PACE)}svh`;
for (const r of recs) r.sec.style.height = heightFor(r);
phoneMQ.addEventListener("change", () => {
  for (const r of recs) if (!r.inst) r.sec.style.height = heightFor(r);
  ScrollTrigger.refresh();
});

// Spelled out so Vite splits one chunk per chapter.
const MODULES = {
  classroom: () => import("./classroom.js"),
  board: () => import("./board.js"),
  sketch: () => import("./sketch.js"),
  anyboard: () => import("./anyboard.js"),
  academy: () => import("./academy.js"),
  night: () => import("./night.js"),
};
const modCache = new Map();
const loadModule = (name) => {
  if (!modCache.has(name)) {
    const p = MODULES[name]();
    p.catch(() => modCache.delete(name));
    modCache.set(name, p);
  }
  return modCache.get(name);
};

function distance(r) {
  const b = r.sec.getBoundingClientRect(), vh = innerHeight;
  return b.bottom < 0 ? -b.bottom : b.top > vh ? b.top - vh : 0;
}

function destroyRec(r) {
  clearTimeout(r.dropTimer); r.dropTimer = 0;
  r.gen++;
  clearTimeout(r.slowTimer);
  r.sec.classList.remove("loading", "slow");
  if (r.inst) {
    try { r.inst.destroy(); } catch (err) { console.error(`[rupok] destroy ${r.module}`, err); }
    r.inst = null;
  }
  r.loading = false;
  r.sec.classList.remove("sh-mounted", "sh-ready");
  r.sec.style.height = heightFor(r); // some modules clear it on destroy
}

async function mountRec(r) {
  if (r.inst || r.loading || r.failed) return;
  r.loading = true;
  const gen = ++r.gen;
  r.sec.classList.add("loading");
  r.slowTimer = setTimeout(() => r.sec.classList.add("slow"), 2500);
  let mod;
  try { mod = await loadModule(r.module); }
  catch (err) {
    console.error(`[rupok] load ${r.module}`, err);
    if (gen === r.gen) { r.loading = false; r.failed = true; r.sec.classList.remove("loading"); r.sec.classList.add("slow"); }
    return;
  }
  if (gen !== r.gen) return; // cancelled while loading
  r.loading = false;
  clearTimeout(r.slowTimer);
  r.sec.classList.remove("loading", "slow");
  r.sec.classList.add("sh-mounted");
  try {
    r.inst = mod.mount(r.sec, {
      act: r.act, tier, reduce, theme, lang, shared, seam: SEAM, pace: PACE,
      first: r.i === 0, last: r.i === recs.length - 1,
      onReady: () => r.sec.classList.add("sh-ready"),
    });
  } catch (err) {
    console.error(`[rupok] mount ${r.module}`, err);
    r.inst = null; r.failed = true;
    r.sec.classList.remove("sh-mounted"); r.sec.classList.add("slow");
    r.sec.style.height = heightFor(r);
  }
}

let reconcileQueued = false;
function reconcile() {
  if (reconcileQueued) return;
  reconcileQueued = true;
  requestAnimationFrame(() => {
    reconcileQueued = false;
    // Keep the nearest wanted modules, at most MAX_LIVE, nearest first.
    const keep = new Set(recs.filter((r) => r.wanted && !r.failed).map((r) => [r, distance(r)])
      .sort((a, b) => a[1] - b[1] || a[0].i - b[0].i).slice(0, MAX_LIVE).map(([r]) => r));
    for (const r of recs) {
      const live = r.inst || r.loading;
      if (!live || keep.has(r)) { if (r.dropTimer) { clearTimeout(r.dropTimer); r.dropTimer = 0; } continue; }
      // Over the cap: go now. Merely out of range: wait a beat, so a quick
      // scroll back does not rebuild the whole scene.
      const liveCount = recs.filter((x) => x.inst || x.loading).length;
      if (liveCount > MAX_LIVE || [...keep].some((k) => !(k.inst || k.loading))) destroyRec(r);
      else if (!r.dropTimer) r.dropTimer = setTimeout(() => { r.dropTimer = 0; if (!r.wanted) destroyRec(r); }, 1500);
    }
    for (const r of [...keep].sort((a, b) => a.i - b.i)) mountRec(r);
  });
}

// Prerendered pages never boot WebGL.
const whenActive = () => (document.prerendering
  ? new Promise((res) => document.addEventListener("prerenderingchange", res, { once: true }))
  : Promise.resolve());

whenActive().then(() => {
  const wantIO = new IntersectionObserver((entries) => {
    for (const e of entries) { const r = recs.find((x) => x.sec === e.target); if (r) r.wanted = e.isIntersecting; }
    reconcile();
  }, { rootMargin: "150% 0px 150% 0px" });
  // Warm the module file a little earlier than mounting (no WebGL yet).
  const warmIO = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const r = recs.find((x) => x.sec === e.target);
      if (r) { loadModule(r.module).catch(() => {}); warmIO.unobserve(e.target); }
    }
  }, { rootMargin: "400% 0px 400% 0px" });
  for (const r of recs) { wantIO.observe(r.sec); warmIO.observe(r.sec); }
  // Once the first chapter is up, fetch and parse every chapter's code while
  // the page is idle, so no chapter waits on the network when it is reached.
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
  const warmAll = () => idle(() => { for (const name of Object.keys(MODULES)) loadModule(name).catch(() => {}); }, { timeout: 4000 });
  if (document.readyState === "complete") warmAll(); else addEventListener("load", warmAll, { once: true });
  addEventListener("scroll", () => { if (recs.some((r) => r.wanted && !r.inst && !r.loading && !r.failed)) reconcile(); }, { passive: true });
  // While the reader pauses, build the next chapter, so arriving at it does not stall the scroll.
  let idleT = 0;
  addEventListener("scroll", () => { clearTimeout(idleT); idleT = setTimeout(premount, 300); }, { passive: true });
  function premount() {
    const mid = innerHeight / 2, cur = recs.find((r) => { const b = r.sec.getBoundingClientRect(); return b.top <= mid && b.bottom >= mid; });
    const next = cur && recs[cur.i + 1];
    if (cur?.inst && next && !next.inst && !next.loading && !next.failed) { next.wanted = true; reconcile(); }
  }
  // "high" picked by the device check but the GPU can't keep up: after ~2 s of scrolling with
  // frames slower than 24 ms, drop to "mid" for this visit and rebuild what is on screen.
  if (tier === "high" && !q.get("tier") && !store.get("rupok.v2.tier")) {
    const dts = [];
    let last = 0, moved = 0;
    addEventListener("scroll", () => { moved = performance.now(); }, { passive: true });
    const tick = (now) => {
      if (last && now - moved < 200) dts.push(now - last);
      last = now;
      if (dts.length < 120) { requestAnimationFrame(tick); return; }
      dts.sort((a, b) => a - b);
      if (dts[60] > 24) { tier = "mid"; for (const r of recs) if (r.inst) destroyRec(r); reconcile(); }
    };
    requestAnimationFrame(tick);
  }
  if (location.hash) requestAnimationFrame(() => jumpTo(location.hash.slice(1), true));
});

// The stage on screen now (named "board" for the page transition).
window.__rupokActiveStage = () => {
  const mid = innerHeight / 2;
  for (const r of recs) {
    if (!r.inst) continue;
    const b = r.sec.getBoundingClientRect();
    if (b.top <= mid && b.bottom >= mid) return r.sec.querySelector(".stage");
  }
  return null;
};

// ------------------------------------------------------- smooth wheel ---
// The story is told in beats along a very long page; a raw wheel flick or a
// trackpad fling can move thousands of px in one frame and skip several
// beats. Wheel input instead moves a target that the page eases towards, at
// no more than VMAX viewports per second, and never more than LEAD viewports
// ahead of where the page is: a hard fling reads every beat on the way
// instead of racing past them. Touch, keys, the scrollbar and reduced motion
// stay native.
const smooth = (() => {
  const VMAX = 3.2, LEAD = 1.6, TAU = 0.085; // viewports per s, viewports, s
  let target = null, last = 0, setY = -1, running = false;
  const maxY = () => doc.scrollHeight - innerHeight;
  const stop = () => { target = null; running = false; };
  function frame(now) {
    if (target === null) { running = false; return; }
    const y = scrollY;
    // Someone else moved the page (scrollbar, a jump, a snap): let them.
    if (setY >= 0 && Math.abs(y - setY) > 2) { stop(); return; }
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    const d = target - y;
    if (Math.abs(d) < 0.5) { stop(); return; }
    let step = d * (1 - Math.exp(-dt / TAU));
    const cap = VMAX * innerHeight * dt;
    if (Math.abs(step) > cap) step = Math.sign(step) * cap;
    if (Math.abs(step) < 0.5) step = Math.sign(d) * Math.min(Math.abs(d), 0.5);
    setY = Math.round(y + step);
    window.scrollTo(0, setY);
    requestAnimationFrame(frame);
  }
  if (!reduce) addEventListener("wheel", (e) => {
    if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (e.target.closest?.(".menu, input, textarea, select, [data-native-scroll]")) return;
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const y = scrollY, base = target ?? y;
    const t = Math.max(0, Math.min(maxY(), base + e.deltaY * k));
    target = Math.max(y - LEAD * innerHeight, Math.min(y + LEAD * innerHeight, t));
    e.preventDefault();
    if (!running) { running = true; setY = -1; last = performance.now(); requestAnimationFrame(frame); }
  }, { passive: false });
  return { stop };
})();

// ------------------------------------------------------ chapter jumps ---
// Jumps are instant behind a brief board-coloured curtain: a smooth scroll
// across thousands of svh would mount every module on the way.
const curtain = $("#curtain");
function targetY(r) {
  if (r.i === 0) return 0;
  const top = r.sec.getBoundingClientRect().top + scrollY;
  return Math.round(top + innerHeight * SEAM / 100 + 2); // just past the incoming seam
}
function jumpTo(id, instant) {
  const r = recs.find((x) => x.id === id);
  if (!r) return false;
  const go = () => {
    smooth.stop();
    snapLock = performance.now() + 900;
    window.scrollTo({ top: targetY(r), behavior: "auto" });
    ScrollTrigger.update();
    history.replaceState(null, "", `#${id}`);
  };
  if (instant || reduce) { go(); return true; }
  curtain.classList.add("on");
  setTimeout(() => { go(); requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => curtain.classList.remove("on"), 120))); }, 190);
  return true;
}
for (const a of $$("[data-jump]")) {
  a.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (jumpTo(a.dataset.jump)) { e.preventDefault(); setMenu(false); }
  });
}

// --------------------------------------- page-transition fallback (wipe) ---
// Browsers with cross-document view transitions use the CSS in site.css.
// Others get the same diagonal cut from a fixed mint sheet.
const xdocVT = "PageRevealEvent" in window || "PageSwapEvent" in window;
const wipe = $("#wipe");
if (!xdocVT && wipe && !reduce) {
  let flag = null;
  try { flag = sessionStorage.getItem("rupok.v2.wipe"); sessionStorage.removeItem("rupok.v2.wipe"); } catch {}
  if (flag) {
    wipe.className = "wipe covered";
    requestAnimationFrame(() => requestAnimationFrame(() => { wipe.className = "wipe uncover"; }));
    wipe.addEventListener("animationend", () => { if (wipe.classList.contains("uncover")) wipe.className = "wipe"; });
  }
  addEventListener("pageshow", (e) => { if (e.persisted) wipe.className = "wipe"; });
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((a.target && a.target !== "_self") || a.hasAttribute("download")) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
    if (u.pathname === location.pathname && u.search === location.search) return; // same page / hash
    e.preventDefault();
    try { sessionStorage.setItem("rupok.v2.wipe", "1"); } catch {}
    wipe.className = "wipe cover";
    setTimeout(() => { location.href = u.href; }, 420);
  });
}

// Debug handle for the founder's console.
window.__rupok = { recs, tier, reduce, lang, shared, reconcile };
