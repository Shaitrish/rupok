// Unit tests for the mini toolbar's items (src/float/items.ts).
// Run: node --test apps/board/test/   (Node 23.6+ strips the types; bun test works too)

import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FLOAT_ITEMS, DEFAULT_TOOLBAR_STATE, FLOAT_ITEMS, cleanFloatItems, pillItems } from "../src/float/items.ts";

test("marker, class panel and Smart Objects, all on by default, in toolbar order", () => {
  assert.deepEqual(FLOAT_ITEMS.map((i) => i.id), ["marker", "partner", "objects"]);
  assert.deepEqual(DEFAULT_FLOAT_ITEMS, { marker: true, partner: true, objects: true });
  assert.deepEqual(DEFAULT_TOOLBAR_STATE.items, ["marker", "partner", "objects"]);
  for (const i of FLOAT_ITEMS) assert.ok(i.label && i.bn && i.hint, i.id);
});

test("the teacher's choices are kept; anything odd falls back to the default", () => {
  assert.deepEqual(cleanFloatItems({ marker: false, objects: false }), { marker: false, partner: true, objects: false });
  for (const bad of [undefined, null, "x", 3, [], { marker: "no", partner: 0, objects: null }]) {
    assert.deepEqual(cleanFloatItems(bad), DEFAULT_FLOAT_ITEMS);
  }
  // Unknown keys never reach the toolbar.
  assert.deepEqual(Object.keys(cleanFloatItems({ settings: true, marker: true })), ["marker", "partner", "objects"]);
  // The default is never changed by a clean.
  cleanFloatItems({ marker: false }).marker = true;
  assert.equal(DEFAULT_FLOAT_ITEMS.marker, true);
});

test("the toolbar shows the chosen items in order, and can show none (the Rupok mark stays)", () => {
  assert.deepEqual(pillItems({ marker: true, partner: false, objects: true }), ["marker", "objects"]);
  assert.deepEqual(pillItems({ objects: true, partner: true, marker: false }), ["partner", "objects"]);
  assert.deepEqual(pillItems({ marker: false, partner: false, objects: false }), []);
});
