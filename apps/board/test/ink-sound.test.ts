// Unit tests for the writing sounds' rules (src/inkSoundRules.ts).
// Run: node --test apps/board/test/   (Node 23.6+ strips the types)

import { test } from "node:test";
import assert from "node:assert/strict";
import { PROFILES, kindOfBrush, loudness } from "../src/inkSoundRules.ts";

test("a still pen is silent; faster and harder is louder, up to full", () => {
  assert.equal(loudness(0, 1), 0);
  assert.equal(loudness(0.01, 1), 0);
  assert.ok(loudness(0.3, 0.5) < loudness(0.9, 0.5));
  assert.ok(loudness(0.9, 0.2) < loudness(0.9, 1));
  assert.equal(loudness(5, 1), 1);
  assert.ok(loudness(1, Number.NaN) > 0, "a mouse with no pressure still sounds");
});

test("every pen style has a sound; chalk is the gritty one", () => {
  for (const b of ["pen", "ballpoint", "fountain", "marker", "pencil", "chalk", "brush", "dashed", "neon", "rainbow", "magic"]) {
    assert.ok(PROFILES[kindOfBrush(b)], b);
  }
  assert.equal(kindOfBrush("neon"), "pen");
  assert.ok(PROFILES.chalk.crackle! > 0 && PROFILES.chalk.tap! > 0);
  assert.ok(PROFILES.duster.base > PROFILES.pen.base, "the duster is heard more than a quiet pen");
});

test("each pen plays its own recording; one choice can voice every pen, never the duster", async () => {
  const { recordingOf } = await import("../src/inkSoundRules.ts");
  assert.equal(recordingOf("chalk", "auto").file, "chalk");
  assert.equal(recordingOf("pen", "auto").file, "stylus");
  assert.equal(recordingOf("highlighter", "auto").file, "marker");
  assert.equal(recordingOf("marker", "stylus").file, "stylus");
  assert.equal(recordingOf("duster", "stylus").file, "duster");
  assert.equal(recordingOf("eraser", "chalk").file, "duster");
});
