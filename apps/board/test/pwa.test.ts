// The offline copy of the board (pwa/): it must hold the wasm engine, and a
// copy saved without it must be replaced without waiting for "Reload".
// Run: node --test apps/board/test/   (Node 23.6+ strips the types; bun test works too)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { rupokPwa } from "../pwa/plugin.ts";

const chunk = (fileName: string, o: object = {}) => ({ type: "chunk", fileName, name: "main", isEntry: false, code: "", imports: [], dynamicImports: [], referencedFiles: [], ...o });
const asset = (fileName: string, source = "") => ({ type: "asset", fileName, source });

/** Runs the plugin on a bundle whose board script is a shared chunk, not an entry. */
function precache(engine: string[]): string[] {
  const bundle: Record<string, any> = {};
  for (const f of [
    asset("board/index.html", '<head><script type="module" src="/assets/main-1.js"></script></head>'),
    chunk("assets/main-1.js", { imports: ["assets/ink-1.js"], dynamicImports: ["assets/pdf-1.js"] }),
    chunk("assets/ink-1.js", { viteMetadata: { importedCss: new Set(), importedAssets: new Set(engine) } }),
    chunk("assets/pdf-1.js"),
    chunk("assets/classroom-1.js"),
    asset("assets/rupok_bg-1.wasm"),
  ]) bundle[f.fileName] = f;
  let sw = "";
  const ctx = {
    emitFile: (f: any) => { if (f.fileName === "sw.js") sw = f.source; },
    info() {},
    error(m: string) { throw new Error(m); },
  };
  (rupokPwa() as any).generateBundle.call(ctx, {}, bundle);
  return JSON.parse(/const PRECACHE = (\[.*?\]);/.exec(sw)![1]);
}

test("the board's engine and lazy chunks are precached when its script is a shared chunk", () => {
  const list = precache(["assets/rupok_bg-1.wasm"]);
  for (const f of ["main-1.js", "ink-1.js", "pdf-1.js", "rupok_bg-1.wasm"]) assert.ok(list.includes(`/assets/${f}`), f);
  assert.ok(!list.includes("/assets/classroom-1.js"), "website chunks stay out");
});

test("the build stops when the engine is missing from the precache list", () => {
  assert.throws(() => precache([]), /wasm engine is missing/);
});

/** Installs the worker over the given saved copies; did it take over at once? */
async function takesOver(active: boolean, saved: Record<string, string[]>): Promise<boolean> {
  const on: Record<string, (e: any) => void> = {};
  let skipped = false;
  const self = {
    registration: { active: active ? {} : null },
    location: { origin: "https://rupok.app" },
    addEventListener: (type: string, f: (e: any) => void) => { on[type] = f; },
    skipWaiting: async () => { skipped = true; },
  };
  const caches = {
    keys: async () => [...Object.keys(saved), "rupok-shell-new", "rupok-assets-v1"],
    open: async (key: string) => ({ put: async () => {}, keys: async () => (saved[key] ?? []).map((p) => ({ url: `https://rupok.app${p}` })) }),
  };
  const code = readFileSync(new URL("../pwa/sw.js", import.meta.url), "utf8")
    .replace("__RUPOK_BUILD__", "new").replace("__RUPOK_PRECACHE__", '["/board/"]').replace("__RUPOK_LIBRARY__", "[]");
  vm.runInNewContext(code, { self, caches, URL, fetch: async () => ({ ok: true }) });
  let done: Promise<void> = Promise.resolve();
  on.install({ waitUntil: (p: Promise<void>) => { done = p; } });
  await done;
  return skipped;
}

test("an update waits for Reload, unless the saved board has no engine", async () => {
  assert.equal(await takesOver(false, {}), true, "first install");
  assert.equal(await takesOver(true, { "rupok-shell-old": ["/board/", "/assets/rupok_bg-0.wasm"] }), false, "complete copy: wait");
  assert.equal(await takesOver(true, { "rupok-shell-old": ["/board/", "/assets/main-0.js"] }), true, "no engine: take over");
});
