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
  const [x0, y0, x1, y1] = await js(`(() => { const b = document.querySelector(".page-frame").getBoundingClientRect(); return [b.x + 20, b.y + 20, b.right - 20, b.bottom - 20].map((v) => Math.round(v * devicePixelRatio)); })()`);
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
  sh(`input ${tool} swipe ${[x + w * 0.3, y + dy, x + w * 0.7, y + dy + 80].map((v) => Math.round(v * r)).join(" ")} 400`);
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


const px = async (ms) => { const o = []; let t = 0; for (const at of ms) { await sleep(at - t); t = at; o.push(`${at}ms:${await ink()}`); } return o.join(" "); };
const stats = () => js(`(() => { const s = rupokPerf.stats(); return "strokes " + s.strokes + " main " + s.mainFrames + " tile " + s.tileFrames + " kind " + rupokPerf.frameKind(); })()`);
const shot = (n) => writeFileSync(join(out, `probe-${n}.png`), adbRaw("exec-out", "screencap", "-p"));
async function mouse(dy) {
  const [x, y, w] = await js(`(() => { const b = document.querySelector(".page-frame").getBoundingClientRect(); return [b.x, b.y + b.height / 2, b.width]; })()`);
  const ev = (type, k) => cdp("Input.dispatchMouseEvent", { type, x: x + w * (0.3 + 0.4 * k), y: y + dy + 60 * k, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
  await ev("mousePressed", 0);
  for (let i = 1; i <= 12; i++) await ev("mouseMoved", i / 12);
  await ev("mouseReleased", 1);
}
// What the main canvas really holds, read in the frame that drew it.
const readback = () => js(`new Promise((ok) => {
  rupokPerf.fullFrame();
  const c = document.querySelector("canvas.ink"), d = document.createElement("canvas");
  let left = 6, best = 0;
  const go = () => setTimeout(() => requestAnimationFrame(() => {
    rupokPerf.fullFrame();
    d.width = c.width; d.height = c.height;
    const g = d.getContext("2d"); g.drawImage(c, 0, 0);
    const p = g.getImageData(0, 0, d.width, d.height).data;
    let n = 0; for (let i = 0; i < p.length; i += 4) n += p[i + 3] > 100 && p[i] > 150;
    best = Math.max(best, n);
    --left ? go() : ok(best);
  }), 0);
  go();
})`);
async function trial(name, dy) {
  try {
    console.log(`PROBE ${name}: before ${await ink()} | ${await stats()}`);
    await mouse(dy);
    console.log(`PROBE ${name}: after stroke ${await px([100, 600, 1500, 3000])} | ${await stats()}`);
    shot(`${name}-stroke`);
    console.log(`PROBE ${name}: main canvas holds ${await readback()} light px | then screen ${await px([500, 1500])} | ${await stats()}`);
    shot(`${name}-full`);
  } catch (e) { console.log(`PROBE ${name}: ${e.message}`); }
}
async function prefs(p) {
  await js(`localStorage.setItem("rupok.prefs", JSON.stringify({ ...JSON.parse(localStorage.getItem("rupok.prefs") || "{}"), ...${JSON.stringify(p)} })); location.reload(); 0`).catch(() => {});
  await sleep(1500);
  await ready();
  await sleep(1500);
}
/** WebGL without Rupok: a white square on a clear canvas over the page. */
async function plain(name, body) {
  try {
    await js(`(() => {
      document.getElementById("plain")?.remove();
      const c = document.createElement("canvas"); c.id = "plain"; c.width = 1600; c.height = 700;
      c.style.cssText = "position:fixed;left:160px;top:60px;z-index:99999;pointer-events:none";
      document.body.append(c);
      const gl = c.getContext("webgl2", { antialias: false });
      const square = () => { gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST); gl.scissor(300, 200, 100, 100); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); };
      ${body}
    })()`);
    console.log(`PROBE plain ${name}: ${await px([300, 1500, 3000])}`);
    shot(`plain-${name}`);
  } catch (e) { console.log(`PROBE plain ${name}: ${e.message}`); }
}
console.log(`PROBE GL: ${/GLES:[^\n]*/.exec(sh("dumpsys SurfaceFlinger"))?.[0]}`);
await sleep(2000);
await trial("app-default", -120);
await trial("app-default-2nd", 0);
await prefs({ wetLayer: "off" });
await trial("app-no-tile", 100);
await prefs({ wetLayer: "medium" });
await js(`rupokBoardOp && 0`).catch(() => {});
await js(`document.querySelector("canvas.ink").style.visibility = document.querySelector("canvas.ink-wet").style.visibility = "hidden"; 0`);
await plain("once", "requestAnimationFrame(square);");
await plain("5-frames", "let n = 0; const f = () => { square(); if (++n < 5) requestAnimationFrame(f); }; requestAnimationFrame(f);");
await plain("blit", `const rb = gl.createRenderbuffer(), fb = gl.createFramebuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1600, 700);
  requestAnimationFrame(() => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb); square(); gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, 1600, 700, 0, 700, 1600, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST); });`);

// The same board in Chrome on the same device.
try {
  sh(`echo "chrome --disable-fre --no-first-run --no-default-browser-check" > /data/local/tmp/chrome-command-line; am set-debug-app --persistent com.android.chrome`);
  network(true);
  await sleep(6000);
  sh("am force-stop com.android.chrome; am start -a android.intent.action.VIEW -d https://rupok.app/board/ com.android.chrome");
  adb("forward", "tcp:9333", "localabstract:chrome_devtools_remote");
  ws.close();
  const page = await until("Chrome's page", async () => (await (await fetch("http://127.0.0.1:9333/json")).json()).find((p) => p.type === "page" && p.url.startsWith("https://rupok.app/board/")), 60000);
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
  await ready();
  console.log("PROBE chrome: " + (await js("navigator.userAgent")));
  await js(`localStorage.setItem("rupok.tour", "1"); localStorage.setItem("rupok.device", '{"setupDone":true}'); 0`);
  await prefs({ layoutChosen: true });
  await trial("chrome-default", -60);
} catch (e) { console.log(`PROBE chrome: ${e.message}`); shot("chrome-failed"); }
network(true);
finish();
