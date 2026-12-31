// The APK on a running emulator or a board connected over adb:
//
//   node test/emulator.mjs board <RUPOK_DEBUG=1 apk> <output folder>
//   node test/emulator.mjs old   <apk> <output folder>   # a WebView that is too old
//
// `board` turns the device's network off and on. It never signs in: that step
// runs offline, and only checks that the browser is asked to.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [mode, apk, out] = process.argv.slice(2);
const PKG = "app.rupok.board";
mkdirSync(out, { recursive: true });

const adbRaw = (...a) => execFileSync("adb", a, { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
const adb = (...a) => adbRaw(...a).toString();
const sh = (cmd) => adb("shell", cmd);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, fn, ms = 20000) {
  const end = Date.now() + ms;
  let last;
  do {
    try {
      last = await fn();
      if (last) return last;
    } catch (e) { last = e.message; }
    await sleep(300);
  } while (Date.now() < end);
  throw new Error(`${what}: not within ${ms / 1000} s (last: ${JSON.stringify(last)})`);
}

const results = [];
async function step(name, fn) {
  const t = Date.now();
  try {
    if (results.length && mode !== "old" && !resumed()) launch(); // left open by a step that failed
    const note = await fn();
    results.push([true, name]);
    console.log(`PASS  ${name}${note ? ` (${note})` : ""}  ${((Date.now() - t) / 1000).toFixed(1)} s`);
  } catch (e) {
    results.push([false, name]);
    console.log(`FAIL  ${name}: ${e.message}`);
    try { console.log(`      on screen: ${words().slice(0, 400)}`); } catch { /* the dump needs an idle screen */ }
  }
  const n = String(results.length).padStart(2, "0");
  writeFileSync(join(out, `${n}-${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 50)}.png`), adbRaw("exec-out", "screencap", "-p"));
}

// ------------------------------------------------ Android's own screens

function dump() {
  sh("uiautomator dump /sdcard/ui.xml");
  return [...sh("cat /sdcard/ui.xml").matchAll(/<node [^>]*?>/g)].map(([n]) => {
    const at = (k) => (new RegExp(` ${k}=(["'])(.*?)\\1`).exec(n)?.[2] ?? "").replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&#10;", " ");
    const [x0, y0, x1, y1] = at("bounds").match(/\d+/g).map(Number);
    return { text: at("text") || at("content-desc"), id: at("resource-id"), x: (x0 + x1) >> 1, y: (y0 + y1) >> 1 };
  });
}
const words = () => dump().map((n) => n.text).filter(Boolean).join(" | ");
const tapNode = (match) => until(`tap ${match}`, () => {
  const n = dump().find((d) => match.test(d.text));
  if (n) sh(`input tap ${n.x} ${n.y}`);
  return n;
});
const resumed = () => /ResumedActivity.*app\.rupok\.board/.test(sh("dumpsys activity activities"));
const launch = () => sh(`am start -W -n ${PKG}/.MainActivity`);
const crashes = () => adb("logcat", "-d", "-b", "crash").split("\n").filter((l) => l.includes(PKG) || /FATAL/.test(l));

function finish() {
  writeFileSync(join(out, "logcat.txt"), adb("logcat", "-d"));
  const bad = results.filter(([ok]) => !ok);
  console.log(`\n${results.length - bad.length} of ${results.length} passed`);
  process.exit(bad.length ? 1 : 0);
}

try { adb("logcat", "-c"); } catch { /* Android 8 refuses it now and then */ }
adb("install", "-r", apk);
console.log(`Android ${sh("getprop ro.build.version.release").trim()}, ${/Current WebView package[^\n]*/.exec(sh("dumpsys webviewupdate"))?.[0] ?? "WebView unknown"}`);

if (mode === "old") {
  await step("an old WebView gets a clear message", async () => {
    launch();
    return until("the message", () => /This board has Android System WebView \d+\. Rupok needs \d+/.exec(words())?.[0], 60000);
  });
  await step("no crash", () => { if (crashes().length) throw new Error(crashes().join("\n")); });
  finish();
}

// ------------------------------------------------------ the board's page

let id = 0;
const waiting = new Map();
const pageErrors = [];
let ws;
/** Connect to the board's page in the WebView (Chrome DevTools Protocol). */
async function connect() {
  ws?.close();
  const pid = await until("the app's process", () => sh(`pidof ${PKG}`).trim());
  adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`);
  const page = await until("the board's page", async () => (await (await fetch("http://127.0.0.1:9333/json")).json()).find((p) => p.type === "page" && p.url.startsWith("https://rupok.app/board/")), 60000);
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("no DevTools connection")); });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === "Runtime.exceptionThrown") pageErrors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  };
  await cdp("Runtime.enable");
  await cdp("Page.enable");
}
const cdp = (method, params = {}) => new Promise((ok, no) => {
  const n = ++id;
  const t = setTimeout(() => no(new Error(`${method}: no answer`)), 30000);
  waiting.set(n, (m) => { clearTimeout(t); m.error ? no(new Error(m.error.message)) : ok(m.result); });
  ws.send(JSON.stringify({ id: n, method, params }));
});
async function js(expression) {
  const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}
async function ctrl(key) {
  const k = { key, code: `Key${key.toUpperCase()}`, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), modifiers: 2 };
  await cdp("Input.dispatchKeyEvent", { type: "rawKeyDown", ...k });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", ...k });
}
const ready = () => until("the board", () => js(`!!document.querySelector("canvas.ink") && !document.querySelector(".loading") && !!window.rupokPerf`), 90000);
const strokes = () => js("rupokPerf.stats().strokes");
const status = () => js(`[...document.querySelectorAll("[role=status]")].map((e) => e.innerText).join(" | ")`);
/** Light pixels on the dark page, from the screen itself: strokes the engine
 * has but the screen does not show would fool a check of the page. */
async function ink() {
  const [x0, y0, x1, y1] = await js(`(() => {
    if (!document.getElementById("no-toasts")) document.head.insertAdjacentHTML("beforeend", '<style id="no-toasts">[role=status]{opacity:0!important}</style>'); // toasts are light too
    const b = document.querySelector(".page-frame").getBoundingClientRect(); return [b.x + 20, b.y + 20, b.right - 20, b.bottom - 20].map((v) => Math.round(v * devicePixelRatio)); })()`);
  const raw = adbRaw("exec-out", "screencap"); // header, then RGBA rows
  const w = raw.readUInt32LE(0), at = raw.length - w * raw.readUInt32LE(4) * 4;
  let n = 0;
  for (let y = y0; y < y1; y++) for (let i = at + (y * w + x0) * 4, end = at + (y * w + x1) * 4; i < end; i += 4) n += raw[i] > 150 && raw[i + 1] > 150 && raw[i + 2] > 150;
  return n;
}
/** Draw across the page with `adb shell input`: real Android touch events. */
async function draw(tool, dy) {
  const before = await strokes();
  const shown = await ink();
  const [x, y, w, r] = await js(`(() => { const b = document.querySelector(".page-frame").getBoundingClientRect(); return [b.x, b.y + b.height / 2, b.width, devicePixelRatio]; })()`);
  await js(`window.seen = new Set(); addEventListener("pointerdown", (e) => seen.add(e.pointerType), { capture: true, once: true }); 0`);
  sh(`input ${tool} swipe ${[x + w * 0.3, y + dy, x + w * 0.7, y + dy + 80].map((v) => Math.round(v * r)).join(" ")} 1500`);
  await until("a new stroke", async () => (await strokes()) > before);
  await sleep(1000); // the pen has rested: the ink has moved from the wet tile to the main canvas
  const now = await ink();
  if (now < shown + 200) throw new Error(`the stroke is not on the screen (${shown} -> ${now} light pixels)`);
  return `${await js("[...seen].join()")}, ${shown} -> ${now} light pixels`;
}
const network = (on) => sh(`svc wifi ${on ? "enable" : "disable"}; svc data ${on ? "enable" : "disable"}`);

sh("wm size 1920x1080; wm density 160; settings put system accelerometer_rotation 0"); // a full HD board
sh("settings put secure show_ime_with_hard_keyboard 1");
sh("settings put secure immersive_mode_confirmations confirmed"); // Android's own "Viewing full screen" tip, once per device
network(false);
await sleep(2000);

await step("starts the first time without internet", async () => {
  launch();
  await connect();
  await ready();
  if (!resumed()) throw new Error("the app is not in front");
  return js(`rupokPerf.stats().backend + ", " + innerWidth + "x" + innerHeight + ", " + document.querySelector('meta[name="rupok-build"]').content`);
});
// The first-run tour, layout question and touch set-up would cover the page.
await js(`localStorage.setItem("rupok.tour", "1");
  localStorage.setItem("rupok.device", JSON.stringify({ ...JSON.parse(localStorage.getItem("rupok.device") || "{}"), setupDone: true }));
  localStorage.setItem("rupok.prefs", JSON.stringify({ ...JSON.parse(localStorage.getItem("rupok.prefs") || "{}"), layoutChosen: true }));
  location.reload(); 0`).catch(() => {});
await sleep(1500);
await step("reloads without internet", ready);
await js(`document.activeElement?.blur(); 0`).catch(() => {});
await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: "p", code: "KeyP", text: "p", windowsVirtualKeyCode: 80 });
await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: "p", code: "KeyP", windowsVirtualKeyCode: 80 });


const say = (...a) => console.log("PROBE", ...a);
const shot = (n) => writeFileSync(join(out, `probe-${n}.png`), adbRaw("exec-out", "screencap", "-p"));
await sleep(1500);
for (const y of [450, 550]) { sh(`input stylus swipe 600 ${y} 1200 ${y + 20} 1500`); await sleep(1200); }
await sleep(3000); // autosaved
const wrap = (body) => `(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { const c = this; ${body} return get.call(this, t, o); }; })();`;
const nudge = (when) => `(() => { const t = setInterval(() => { const c = document.querySelector("canvas.ink"); if (!c || !window.rupokPerf) return; clearInterval(t); setTimeout(() => { const b = c.parentElement; b.style.right = "1px"; requestAnimationFrame(() => requestAnimationFrame(() => { b.style.right = ""; })); }, ${when}); }, 20); })();`;
const variants = {
  "as it is": "",
  "one context (no tile)": wrap(`if (t === "webgl2" && c.className === "ink-wet") return null;`),
  "preserveDrawingBuffer": wrap(`if (t === "webgl2") o = { ...o, preserveDrawingBuffer: true };`),
  "antialias": wrap(`if (t === "webgl2") o = { ...o, antialias: true };`),
  "no alpha": wrap(`if (t === "webgl2") o = { ...o, alpha: false };`),
  "flush after blit": wrap(`const g = get.call(this, t, o); if (t === "webgl2" && g && !g.blit0) { g.blit0 = g.blitFramebuffer; g.blitFramebuffer = function (...a) { this.blit0(...a); this.flush(); }; } return g;`),
  "clear before blit": wrap(`const g = get.call(this, t, o); if (t === "webgl2" && g && !g.blit0) { g.blit0 = g.blitFramebuffer; g.blitFramebuffer = function (...a) { this.clearBufferfv(this.COLOR, 0, [0, 0, 0, 0]); this.blit0(...a); }; } return g;`),
  "nudge at start": nudge(0),
  "nudge at 500 ms": nudge(500),
  "as it is again": "",
};
for (const [name, source] of Object.entries(variants)) {
  try {
    const { identifier } = await cdp("Page.addScriptToEvaluateOnNewDocument", { source });
    await js("location.reload(); 0").catch(() => {});
    await sleep(1500);
    await ready();
    await sleep(2500);
    const a = await ink();
    const y = 650 + 20 * Object.keys(variants).indexOf(name);
    sh(`input stylus swipe 600 ${y} 1200 ${y} 1000`);
    await sleep(1200);
    const b = await ink();
    let c = "";
    if (name.startsWith("nudge")) {
      sh("input keyevent HOME"); await sleep(1500); launch(); await sleep(2000);
      c = ` | after Home and back ${await ink()}`;
    }
    say(`${name}: ${await strokes()} strokes | loaded ink ${a} | after a stroke ${b}${c}`);
    shot(name.replace(/\W+/g, "-"));
    await cdp("Page.removeScriptToEvaluateOnNewDocument", { identifier });
    await sleep(2000);
  } catch (e) { say(name, "ERROR", e.message); }
}
finish();
