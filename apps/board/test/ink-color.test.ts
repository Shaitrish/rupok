// Unit tests for the auto ink colour (src/inkColor.ts): the default pen is
// readable on the page it writes on. Run: node --test apps/board/test/

import { test } from "node:test";
import assert from "node:assert/strict";
import { INK_ON_DARK, INK_ON_LIGHT, inkAfterPageChange, inkFor, isDarkColor } from "../src/inkColor.ts";

const WHITE = 0xffffffff, PAPER = 0xfbf7edff, CHALKBOARD = 0x1f3b30ff, DARK_GREY = 0x2e3135ff, BLACKBOARD = 0x17191cff, BLACK = 0x000000ff;
const BLUE_PEN = 0x3e63ddff;

test("dark pages get white ink, light pages graphite", () => {
  for (const bg of [CHALKBOARD, DARK_GREY, BLACKBOARD, BLACK]) assert.equal(inkFor(bg), INK_ON_DARK);
  for (const bg of [WHITE, PAPER]) assert.equal(inkFor(bg), INK_ON_LIGHT);
});

test("dark is decided by luminance, not by the red channel", () => {
  assert.equal(isDarkColor(0x00ff00ff), false); // bright green
  assert.equal(isDarkColor(0xffff00ff), false); // yellow
  assert.equal(isDarkColor(0x0000ffff), true); // deep blue
  assert.equal(isDarkColor(0x800000ff), true); // maroon
});

test("the auto ink follows the page; a colour picked by hand never changes", () => {
  assert.equal(inkAfterPageChange(INK_ON_LIGHT, WHITE, BLACK), INK_ON_DARK);
  assert.equal(inkAfterPageChange(INK_ON_DARK, BLACK, PAPER), INK_ON_LIGHT);
  assert.equal(inkAfterPageChange(INK_ON_DARK, BLACKBOARD, CHALKBOARD), INK_ON_DARK);
  for (const [from, to] of [[WHITE, BLACK], [BLACK, WHITE], [WHITE, PAPER]]) assert.equal(inkAfterPageChange(BLUE_PEN, from, to), BLUE_PEN);
  // White picked by hand on a white page (to write on a dark picture) is not the auto ink there.
  assert.equal(inkAfterPageChange(INK_ON_DARK, WHITE, PAPER), INK_ON_DARK);
  assert.equal(inkAfterPageChange(INK_ON_DARK, WHITE, BLACK), INK_ON_DARK);
});
