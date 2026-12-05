// The embeddable student viewer (spec/partner-panel.md, "Student viewer
// embed"): who may frame it and talk to it (src/cloud/embedOrigins.ts), and
// that public/_headers lets exactly those pages frame /embed/ while every
// other page stays SAMEORIGIN.
// Run: node --test apps/board/test/   (Node 23.6+ strips the types; bun test works too)

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { embedOriginAllowed, frameAncestors, readViewerMessage, reportedParent } from "../src/cloud/embedOrigins.ts";

test("allowed parent origins: course37.com and its subdomains over https, local dev, the extra list", () => {
  for (const o of ["https://course37.com", "https://app.course37.com", "https://school.admin.course37.com", "http://localhost:3000", "http://127.0.0.1:5173", "https://localhost"]) {
    assert.ok(embedOriginAllowed(o, []), o);
  }
  for (const o of [
    "http://course37.com", "https://course37.com.evil.example", "https://evilcourse37.com", "https://course37.co",
    "https://app.course37.com:8443", "https://course37.com/", "null", "", "javascript:alert(1)", "https://user@course37.com",
  ]) {
    assert.ok(!embedOriginAllowed(o, []), o);
  }
  assert.ok(embedOriginAllowed("https://school.edu.bd", ["https://school.edu.bd"]));
  assert.ok(!embedOriginAllowed("https://school.edu.bd", []));
});

test("the parent the browser reports counts only when allowed", () => {
  assert.equal(reportedParent(["https://app.course37.com"], ""), "https://app.course37.com");
  assert.equal(reportedParent(["https://evil.example"], "https://app.course37.com/x"), null);
  assert.equal(reportedParent(undefined, "https://app.course37.com/live/1?x=2"), "https://app.course37.com");
  assert.equal(reportedParent([], "not a url"), null);
});

test("parent messages: goto and refresh only, checked", () => {
  assert.deepEqual(readViewerMessage({ rupokViewer: 1, type: "goto", page: 3 }), { type: "goto", page: 3 });
  assert.deepEqual(readViewerMessage({ rupokViewer: 1, type: "refresh" }), { type: "refresh" });
  assert.equal(readViewerMessage({ rupokViewer: 1, type: "goto", page: -1 }), null);
  assert.equal(readViewerMessage({ rupokViewer: 1, type: "goto", page: 1.5 }), null);
  assert.equal(readViewerMessage({ rupokViewer: 2, type: "goto", page: 1 }), null);
  assert.equal(readViewerMessage({ rupokViewer: 1, type: "eval", code: "x" }), null);
  assert.equal(readViewerMessage("goto"), null);
});

test("public/_headers: /embed/ frame-ancestors match embedOrigins.ts; the rest stays SAMEORIGIN", () => {
  const headers = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  const block = (path: string) => {
    const lines = headers.split("\n");
    const i = lines.findIndex((l) => l.trim() === path);
    assert.ok(i >= 0, `no ${path} rule`);
    const out: string[] = [];
    for (let k = i + 1; k < lines.length && /^\s+\S/.test(lines[k]); k++) out.push(lines[k].trim());
    return out;
  };
  const embed = block("/embed/*");
  assert.ok(embed.includes("! X-Frame-Options"), "/embed/* must detach X-Frame-Options");
  assert.ok(block("/embed").includes("! X-Frame-Options"));
  const csp = embed.find((l) => l.startsWith("Content-Security-Policy:"));
  assert.ok(csp, "/embed/* needs a frame-ancestors CSP");
  const listed = csp!.replace(/^Content-Security-Policy:\s*frame-ancestors\s*/, "").split(/\s+/).filter(Boolean).sort();
  assert.deepEqual(listed, [...frameAncestors()].sort());
  assert.ok(block("/*").includes("X-Frame-Options: SAMEORIGIN"), "every other page keeps SAMEORIGIN");
});
