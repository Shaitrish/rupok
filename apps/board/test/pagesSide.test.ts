// Unit tests for the pages panel's side and edge tab (src/pagesSide.ts).
// Run: node --test apps/board/test/   (Node 23.6+ strips the types; bun test works too)

import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGES_SIDES, PAGES_TAB_W, PAGES_W, pagesForm, pagesRoom, sanitizePagesSide, tabAction, tabArrow } from "../src/pagesSide.ts";

test("the side is left or right, left by default", () => {
  assert.deepEqual(PAGES_SIDES, ["left", "right"]);
  assert.equal(sanitizePagesSide("right"), "right");
  assert.equal(sanitizePagesSide("left"), "left");
  for (const bad of [undefined, null, "", "top", 1, "RIGHT"]) assert.equal(sanitizePagesSide(bad), "left");
});

test("Modern Prepare docks the column; Classic, Teach and phones use the slide panel", () => {
  assert.equal(pagesForm({ classic: false, chromePages: true, phone: false }), "docked");
  assert.equal(pagesForm({ classic: true, chromePages: true, phone: false }), "edge");
  // Teach has no pages panel in its chrome: the tab brings the slide panel.
  assert.equal(pagesForm({ classic: false, chromePages: false, phone: false }), "edge");
  assert.equal(pagesForm({ classic: false, chromePages: true, phone: true }), "edge");
});

test("the tab toggles; show and hide are idempotent", () => {
  assert.equal(tabAction(false), "show");
  assert.equal(tabAction(true), "hide");
  assert.equal(tabAction(false, true), "show");
  assert.equal(tabAction(true, true), "none");
  assert.equal(tabAction(true, false), "hide");
  assert.equal(tabAction(false, false), "none");
});

test("the arrow points where the panel goes", () => {
  // Hidden: inward from the edge. Open: back to the edge.
  assert.equal(tabArrow("left", false), "next");
  assert.equal(tabArrow("left", true), "prev");
  assert.equal(tabArrow("right", false), "prev");
  assert.equal(tabArrow("right", true), "next");
});

test("the board keeps room for the column and its tab, and the tab is a finger target", () => {
  assert.equal(pagesRoom(12, 12), 12 + PAGES_W + PAGES_TAB_W + 12);
  assert.ok(PAGES_TAB_W >= 28);
});
