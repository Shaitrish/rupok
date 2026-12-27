// Unit tests for when the board saves by itself (src/autosaveTick.ts).
// Run: node --test "apps/board/test/*.test.ts"

import { test } from "node:test";
import assert from "node:assert/strict";
import { autosaveTick } from "../src/autosaveTick.ts";

test("a save that takes longer than the look is not started again", async () => {
  let saves = 0;
  let stored = () => {};
  const look = autosaveTick(() => (saves++, new Promise<void>((r) => (stored = r))), () => false, () => 5000);
  for (let i = 0; i < 20; i++) look();
  assert.equal(saves, 1);
  stored();
  await new Promise((r) => setTimeout(r));
  look();
  look();
  assert.equal(saves, 2);
});

test("it waits for a pause, a shorter one the longer it is overdue", () => {
  let idle = 0, since = 0, saves = 0;
  const tick = (i: number, s: number) => {
    [idle, since, saves] = [i, s, 0];
    autosaveTick(async () => saves++, (ms) => idle < ms, () => since)();
    return saves;
  };
  assert.equal(tick(900, 5000), 0);
  assert.equal(tick(1100, 5000), 1);
  assert.equal(tick(300, 31000), 0);
  assert.equal(tick(500, 31000), 1);
  assert.equal(tick(0, 121000), 1);
});
