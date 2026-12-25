// Unit tests for the floating Back and Next (src/floatSteps.ts).
// Run: node --test apps/board/test/

import { test } from "node:test";
import assert from "node:assert/strict";
import { DRAG_PX, FLOAT_PLACES, FLOAT_STEPS, TAP_MS, floatPlace, placeAfter, pressDoes } from "../src/floatSteps.ts";

const tap = { touch: true, far: 3, ms: 120, wide: 20, palm: 56, writing: false };

test("a tap steps, also with a wobble; a drag only moves", () => {
  assert.equal(pressDoes(tap), "step");
  assert.equal(pressDoes({ ...tap, far: DRAG_PX }), "step");
  assert.equal(pressDoes({ ...tap, far: DRAG_PX + 1 }), "move");
  assert.equal(pressDoes({ ...tap, far: 300, ms: 5000 }), "move", "a slow drag is still a drag");
});

test("a hand that rests on the buttons does nothing", () => {
  assert.equal(pressDoes({ ...tap, ms: TAP_MS + 1 }), "nothing", "held still");
  assert.equal(pressDoes({ ...tap, wide: 60 }), "nothing", "a palm");
  assert.equal(pressDoes({ ...tap, wide: 60, far: 200 }), "nothing", "a palm that slides does not move them");
  assert.equal(pressDoes({ ...tap, writing: true }), "nothing", "while the pen writes");
  assert.equal(pressDoes({ ...tap, writing: true, far: 200 }), "nothing");
});

test("a mouse or a pen has no palm", () => {
  assert.equal(pressDoes({ ...tap, touch: false, wide: 60, writing: true }), "step");
});

test("a drag keeps the pair on the screen, and the place fits any screen", () => {
  assert.equal(placeAfter(0.5, 100, 1000), 0.6);
  assert.equal(placeAfter(0.5, 9999, 1000), 1);
  assert.equal(placeAfter(0.5, -9999, 1000), 0);
  assert.equal(placeAfter(0.5, 40, 0), 0.5, "no room to move in");
  assert.equal(placeAfter(NaN, 0, 1000), 0, "a broken stored place");
});

test("off until the teacher wants them; the named places are known again", () => {
  assert.equal(FLOAT_STEPS.on, false);
  assert.equal(floatPlace(FLOAT_STEPS), "right");
  assert.equal(floatPlace(FLOAT_PLACES.left), "left");
  assert.equal(floatPlace({ x: 0.4, y: 0.7 }), "own");
  assert.equal(floatPlace({ x: 1, y: 0.2 }), "own");
});
