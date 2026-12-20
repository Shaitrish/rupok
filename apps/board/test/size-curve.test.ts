// Unit tests for the pen size slider's scale (src/sizeCurve.ts).
// Run: node --test apps/board/test/

import { test } from "node:test";
import assert from "node:assert/strict";
import { sizeAt, sizePos, sizeStep } from "../src/sizeCurve.ts";

for (const [min, max] of [[1, 40], [8, 60]]) {
  test(`${min}–${max}: the ends are exact, sizes only grow, and a size keeps its place`, () => {
    assert.equal(sizeAt(0, min, max), min);
    assert.equal(sizeAt(1, min, max), max);
    let last = min;
    for (let i = 0; i <= 1000; i++) {
      const w = sizeAt(i / 1000, min, max);
      assert.ok(w >= last);
      assert.equal(sizeAt(sizePos(w, min, max), min, max), w);
      last = w;
    }
  });

  test(`${min}–${max}: arrow keys reach both ends and never stick`, () => {
    let w = min;
    for (let i = 0; w < max; i++) { assert.ok(i < 200); const n = sizeStep(w, 1, min, max); assert.ok(n > w); w = n; }
    for (let i = 0; w > min; i++) { assert.ok(i < 200); const n = sizeStep(w, -1, min, max); assert.ok(n < w); w = n; }
    assert.equal(w, min);
  });
}

test("half the pen slider is for writing sizes", () => {
  assert.ok(sizePos(6, 1, 40) > 0.45);
});
