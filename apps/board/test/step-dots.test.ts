// Unit tests for the step dots beside the pager (src/stepDots.ts).
// Run: node --test apps/board/test/

import { test } from "node:test";
import assert from "node:assert/strict";
import { stepDots, stepStates } from "../src/stepDots.ts";

test("one dot per step, filled up to the current one", () => {
  assert.deepEqual(stepDots([{ step: 2, steps: 4 }], 10), { at: 2, of: 4, groups: [[true, true, false, false]] });
  assert.deepEqual(stepDots([], 10), { at: 0, of: 0, groups: [] });
});

test("several stepped objects: a group each, in order; objects without steps have none", () => {
  const d = stepDots([{ step: 2, steps: 2 }, { step: 0, steps: 0 }, { step: 1, steps: 3 }], 10);
  assert.deepEqual(d, { at: 3, of: 5, groups: [[true, true], [true, false, false]] });
});

test("too many steps for dots: a count, and the most a step count allows never builds dots", () => {
  assert.deepEqual(stepDots([{ step: 3, steps: 9 }], 9).groups?.[0].length, 9);
  assert.deepEqual(stepDots([{ step: 3, steps: 9 }], 8), { at: 3, of: 9, groups: null });
  assert.deepEqual(stepDots([{ step: 499, steps: 500 }], 10), { at: 499, of: 500, groups: null });
});

test("a step past the end (the object now has fewer) counts as the end", () => {
  assert.deepEqual(stepDots([{ step: 7, steps: 2 }], 10), { at: 2, of: 2, groups: [[true, true]] });
});

test("the PDF's pages: every state Next goes through, first to last", () => {
  assert.deepEqual(stepStates([2, 0, 1]), [[0, 0, 0], [1, 0, 0], [2, 0, 0], [2, 0, 1]]);
  assert.deepEqual(stepStates([0]), [[0]]);
  assert.deepEqual(stepStates([]), [[]], "a page without objects is one page");
  // The same rule as controller.stepPage: the first object with steps left goes on.
  const steps = [3, 0, 1, 2];
  const at = steps.map(() => 0);
  for (const state of stepStates(steps)) {
    assert.deepEqual(state, at);
    const next = at.findIndex((n, i) => n < steps[i]);
    if (next >= 0) at[next]++;
  }
  assert.deepEqual(at, steps);
});
