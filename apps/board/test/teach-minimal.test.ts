// Unit tests for "Teach with only a small controller" (src/modes.ts →
// MINIMAL_TEACH, shownMode; the setting `modes.teachMinimal`) and for where
// that controller lands: inside the viewport, clear of the safe area
// (src/dock.ts → presetPlace, dockFrame, placeRect).
// Run: node --test apps/board/test/   (Node 23.6+ strips the types; bun test works too)

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLASSIC_DOCK, DEFAULT_MODES, MINIMAL_TEACH, applyDockPreset, dockWarnings, hasTopBar, layoutPins, sanitizeMode, shownMode,
} from "../src/modes.ts";
import { dockFrame, placeRect, presetPlace } from "../src/dock.ts";

const classic = applyDockPreset(undefined, { name: "Classic", hint: "", modes: { prepare: CLASSIC_DOCK, teach: CLASSIC_DOCK } });

test("off, every mode shows the teacher's own layout", () => {
  for (const m of ["prepare", "teach", "view"] as const) assert.deepEqual(shownMode(classic, m, false), sanitizeMode(m, classic[m]) ?? DEFAULT_MODES[m]);
  assert.equal(shownMode(classic, "teach", false).dock.style, "islands");
});

test("on, Teach shows only the small controller; Prepare and Student view are untouched", () => {
  const t = shownMode(classic, "teach", true);
  assert.equal(t.dock.style, undefined, "the Smart Dock, not the Classic islands");
  assert.equal(t.dock.position, "bottom-left");
  assert.equal(hasTopBar(t), false, "no top bar");
  for (const k of ["pages", "zoom", "stats", "colors", "ai", "switcher"] as const) assert.equal(t.chrome[k], false, k);
  assert.deepEqual(layoutPins(t.dock), ["pen", "highlighter", "eraser", "laser", "undo", "pager", "exit"]);
  assert.deepEqual(t.tools, layoutPins(t.dock), "nothing waits in ⋯ but the menu itself");
  assert.deepEqual(shownMode(classic, "prepare", true), sanitizeMode("prepare", classic.prepare));
  assert.deepEqual(shownMode(undefined, "view", true), DEFAULT_MODES.view);
});

test("the small controller is a valid Teach config with a way out", () => {
  assert.deepEqual(sanitizeMode("teach", MINIMAL_TEACH), MINIMAL_TEACH, "stable under validation");
  assert.deepEqual(dockWarnings("teach", MINIMAL_TEACH), []);
});

test("the teacher's large icons carry over", () => {
  const stored = { teach: sanitizeMode("teach", { dock: { ...DEFAULT_MODES.teach.dock, large: true } }) };
  assert.equal(shownMode(stored, "teach", true).dock.large, true);
  assert.equal(shownMode(undefined, "teach", true).dock.large, undefined);
  assert.equal(MINIMAL_TEACH.dock.large, undefined, "the shared config is never changed");
});

test("the controller sits in the bottom-left corner, inside the viewport, at any size", () => {
  const p = presetPlace(MINIMAL_TEACH.dock.position, "bottom");
  assert.deepEqual(p, { edge: "bottom", x: 0, y: 1 });
  // A laptop, a 4K panel at 200 % (1920×1080 CSS px), a portrait tablet, a tiny window.
  for (const [w, h] of [[1366, 768], [1920, 1080], [800, 1280], [360, 300]]) {
    const f = dockFrame(MINIMAL_TEACH, "bottom", false, w, h, false, 0);
    const r = placeRect(p, 420, 60, f);
    assert.equal(r.x, f.left, `left edge at ${w}×${h}`);
    assert.ok(r.x >= 0 && r.y >= 0, `on screen at ${w}×${h}`);
    assert.ok(r.y + r.h <= h - f.bottom + 0.001, `above the bottom inset at ${w}×${h}`);
    assert.ok(f.bottom >= 8 && f.left >= 8, "keeps the inset from the edges");
  }
});
