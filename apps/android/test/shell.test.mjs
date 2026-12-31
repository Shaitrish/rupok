// node --test apps/android/test/shell.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../shell.js", import.meta.url), "utf8");

function page() {
  const listeners = [];
  const native = [];
  class HTMLAnchorElement {
    constructor(href, download) { this.href = href; this.download = download; }
    click() { native.push(this.href); }
  }
  const files = new Map();
  const window = { addEventListener: (_t, f) => listeners.push(f), showSaveFilePicker() {} };
  const ctx = vm.createContext({ window, HTMLAnchorElement, btoa, console, Uint8Array, setInterval() {}, fetch: async (u) => ({ blob: async () => files.get(u) }) });
  const send = (e) => listeners.forEach((f) => f({ stopImmediatePropagation() {}, source: null, ports: [], ...e }));
  return { run: () => vm.runInContext(code, ctx), window, send, HTMLAnchorElement, files, native };
}

/** The app's side of the port: collects files, answers when each is written. */
function app() {
  const got = [];
  let cur;
  const port = {
    postMessage(m) {
      if (m[0] === "N") cur = { head: m.slice(1), parts: [] };
      else if (m[0] === "D") cur.parts.push(Buffer.from(m.slice(1), "base64"));
      else { got.push({ head: cur.head, bytes: Buffer.concat(cur.parts) }); setTimeout(() => port.onmessage(), 5); }
    },
  };
  return { port, got };
}

test("files reach the app whole, in order, one at a time", async () => {
  const p = page();
  assert.equal(p.run(), true);
  assert.equal(p.run(), false, "installs once per page");
  assert.ok(!p.window.showSaveFilePicker, "the board downloads instead of using WebView's own save screen");
  const { port, got } = app();
  p.send({ data: "rupok-shell", ports: [port] });

  const big = Buffer.alloc(1_000_003).map((_, i) => (i * 31) & 255);
  p.files.set("blob:1", new Blob([big], { type: "application/vnd.rupok.lesson+zip" }));
  p.files.set("blob:2", new Blob(["pdf"], { type: "application/pdf" }));
  new p.HTMLAnchorElement("blob:1", "পাঠ ১.rpk").click();
  new p.HTMLAnchorElement("blob:2", "a.pdf").click();
  for (let i = 0; i < 100 && got.length < 2; i++) await new Promise((r) => setTimeout(r, 10));

  assert.equal(got[0].head, "application/vnd.rupok.lesson+zip\nপাঠ ১.rpk");
  assert.ok(got[0].bytes.equals(big));
  assert.equal(got[1].head, "application/pdf\na.pdf");
  assert.equal(got[1].bytes.toString(), "pdf");
  assert.deepEqual(p.native, [], "no WebView download as well");
});

test("a frame cannot take the port; ordinary links are left alone", () => {
  const p = page();
  p.run();
  const fake = app();
  p.send({ data: "rupok-shell", ports: [fake.port], source: {} });
  new p.HTMLAnchorElement("blob:1", "x.rpk").click();
  const real = app();
  p.send({ data: "rupok-shell", ports: [real.port] });
  new p.HTMLAnchorElement("https://rupok.app/a.pdf", "a.pdf").click();
  assert.deepEqual(p.native, ["blob:1", "https://rupok.app/a.pdf"]);
  assert.equal(fake.got.length, 0);
});
