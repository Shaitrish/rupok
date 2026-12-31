// The live board in desktop Chrome of a given version, software GL.
import { spawn } from "node:child_process";
const [bin, label] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn(bin, ["--headless=new", "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--window-size=1920,1080", "--remote-debugging-port=9444", "--user-data-dir=/tmp/p-" + label, "https://rupok.app/board/"], { stdio: "ignore" });
let page;
for (let i = 0; i < 60 && !page; i++) { await sleep(500); page = await fetch("http://127.0.0.1:9444/json").then((r) => r.json()).then((l) => l.find((p) => p.type === "page")).catch(() => null); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok) => (ws.onopen = ok));
let id = 0; const waiting = new Map();
ws.onmessage = ({ data }) => { const m = JSON.parse(data); waiting.get(m.id)?.(m); waiting.delete(m.id); };
const cdp = (method, params = {}) => new Promise((ok) => { waiting.set(++id, (m) => ok(m.result)); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => (await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value;
const ready = async () => { for (let i = 0; i < 120 && !(await js(`!!window.rupokPerf && !document.querySelector(".loading")`)); i++) await sleep(500); await sleep(2000); };
await ready();
await js(`localStorage.setItem("rupok.tour", "1"); localStorage.setItem("rupok.device", '{"setupDone":true}'); localStorage.setItem("rupok.prefs", '{"layoutChosen":true}'); location.reload(); 0`);
await sleep(1500); await ready();
const ink = async () => {
  await js(`document.head.insertAdjacentHTML("beforeend", "<style>[role=status]{opacity:0!important}</style>")`);
  const { data } = await cdp("Page.captureScreenshot", { format: "png", clip: { x: 400, y: 300, width: 1100, height: 400, scale: 1 } });
  return js(`(async () => { const i = new Image(); i.src = "data:image/png;base64,${data}"; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d"); g.drawImage(i, 0, 0); const p = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < p.length; k += 4) n += p[k] > 150 && p[k + 1] > 150 && p[k + 2] > 150; return n; })()`);
};
const a = await ink();
for (const y of [450, 550]) {
  const ev = (type, x) => cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "pen" });
  await ev("mousePressed", 600); for (let x = 620; x <= 1200; x += 20) await ev("mouseMoved", x); await ev("mouseReleased", 1200);
  await sleep(1500);
}
const b = await ink();
await sleep(3000); await js("location.reload(); 0"); await sleep(1500); await ready();
console.log(`PROBE desktop ${label}: ${await js("navigator.userAgent.match(/Chrome.\\S+/)[0]")} | ${await js("rupokPerf.stats().backend")} | ${await js("rupokPerf.stats().strokes")} strokes | before ${a} | after strokes ${b} | after reload ${await ink()}`);
chrome.kill(); process.exit(0);
