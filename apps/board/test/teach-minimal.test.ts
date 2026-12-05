// Unit tests for "Teach with only a small controller" (src/modes.ts →
// MINIMAL_TEACH, shownMode; the setting `modes.teachMinimal`).
// Run: node --test apps/board/test/   (Node 23.6+ strips the types; bun test works too)

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLASSIC_DOCK, DEFAULT_MODES, MINIMAL_TEACH, applyDockPreset, dockWarnings, hasTopBar, layoutPins, sanitizeMode, shownMode,
} from "../src/modes.ts";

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

// Where the controller lands (dock.ts: presetPlace, dockFrame, placeRect) is
// not tested here: dock.ts imports solid-js and the board state, which the
// CI board unit tests (plain node --test, no node_modules) cannot load.
