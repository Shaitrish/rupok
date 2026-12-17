// Unit tests for Smart repeat's pattern reading (src/smartRepeat/detect.ts):
// ticks on a line, a wave on an axis, dividers in a box, rungs, circles in a
// box; and, at board size, the writing that must never fill ("lll", "ooo",
// "mmm", "111", "5 5 5", Bangla-like letters and their headlines).
// Run: node --test apps/board/test/   (Node 23.6+ strips the types)

import { test } from "node:test";
import assert from "node:assert/strict";
import { type Mark, type Pt, nearSuggestion, suggest } from "../src/smartRepeat/detect.ts";

const ink = (pts: Pt[]): Mark => ({ kind: "ink", pts });
const line = (a: Pt, b: Pt): Mark => ({ kind: "line", pts: [a, b] });
const rect = (x0: number, y0: number, x1: number, y1: number): Mark => ({ kind: "rect", pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]] });
/** A hand-drawn straight stroke: points every 10 px. */
const stroke = (a: Pt, b: Pt): Mark => {
  const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
  return ink(Array.from({ length: n + 1 }, (_, i): Pt => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]));
};
const circle = (cx: number, cy: number, r: number): Mark =>
  ink(Array.from({ length: 41 }, (_, i): Pt => [cx + r * Math.cos((i / 40) * 2 * Math.PI), cy + r * Math.sin((i / 40) * 2 * Math.PI)]));
/** Humps standing on y = base from x0 to x1, each `w` wide and `h` tall. */
const humps = (x0: number, x1: number, base: number, w: number, h: number): Mark => {
  const pts: Pt[] = [];
  for (let x = x0; x <= x1; x += 2) pts.push([x, base - h * Math.abs(Math.sin((Math.PI * (x - x0)) / w))]);
  return ink(pts);
};
/** A polyline glyph moved to (x, y). */
const glyph = (pts: Pt[], x: number, y: number): Mark => ink(pts.map(([px, py]): Pt => [px + x, py + y]));
const last = (s: Pt[]) => s[s.length - 1];

// ------------------------------------------------------------ fills

test("three ticks on a number line carry on to its end", () => {
  const s = suggest([line([100, 500], [900, 500]), stroke([100, 490], [100, 510]), stroke([180, 490], [180, 510]), stroke([260, 490], [260, 510])]);
  assert.equal(s?.kind, "repeat");
  assert.equal(s!.strokes.length, 8);
  assert.ok(Math.abs(s!.strokes[0][0][0] - 340) < 1);
  assert.ok(Math.abs(last(s!.strokes)[0][0] - 900) < 1);
});

test("a wave of three humps on an axis carries on to the axis end", () => {
  const s = suggest([line([100, 500], [1000, 500]), humps(100, 400, 500, 100, 40)]);
  assert.equal(s?.kind, "wave");
  assert.equal(s!.strokes.length, 1);
  const w = s!.strokes[0];
  assert.ok(Math.abs(w[0][0] - 400) < 6, `starts where the pen stopped, got ${w[0][0]}`);
  assert.ok(Math.abs(last(w)[0] - 1000) < 6, `ends at the axis end, got ${last(w)[0]}`);
  assert.ok(Math.min(...w.map((p) => p[1])) < 465, "the humps keep their height");
});

test("two lines across a box suggest the rest of the even columns", () => {
  const s = suggest([rect(100, 100, 600, 400), stroke([200, 100], [200, 400]), stroke([300, 102], [301, 398])]);
  assert.equal(s?.kind, "columns");
  assert.deepEqual(s!.strokes.map((st) => Math.round(st[0][0])), [400, 500]);
  assert.deepEqual(s!.strokes[0].map((p) => p[1]), [100, 400]);
});

test("two lines down a box suggest the rest of the table rows", () => {
  const s = suggest([rect(100, 100, 500, 500), stroke([100, 180], [500, 180]), stroke([100, 260], [500, 260])]);
  assert.equal(s?.kind, "rows");
  assert.deepEqual(s!.strokes.map((st) => Math.round(st[0][1])), [340, 420]);
});

test("an earlier divider in the box is not drawn again", () => {
  const s = suggest([rect(100, 100, 700, 400), stroke([200, 100], [200, 400]), circle(650, 50, 10), stroke([300, 100], [300, 400]), stroke([400, 100], [400, 400])]);
  assert.equal(s?.kind, "columns");
  assert.deepEqual(s!.strokes.map((st) => Math.round(st[0][0])), [500, 600]);
});

test("rungs between two rails carry on to the rails' end", () => {
  const s = suggest([line([100, 100], [100, 700]), line([200, 100], [200, 700]), stroke([100, 150], [200, 150]), stroke([100, 230], [200, 230]), stroke([100, 310], [200, 310])]);
  assert.equal(s?.kind, "repeat");
  assert.deepEqual(s!.strokes.map((st) => Math.round(st[0][1])), [390, 470, 550, 630]);
});

test("circles well apart in a box fill it; with no box they do not", () => {
  const s = suggest([rect(0, 200, 1200, 400), circle(100, 300, 40), circle(320, 300, 40), circle(540, 300, 40)]);
  assert.equal(s?.kind, "repeat");
  assert.equal(s!.strokes.length, 2);
  assert.equal(suggest([stroke([0, 0], [0, 20]), circle(100, 300, 40), circle(320, 300, 40), circle(540, 300, 40)]), null);
});

// ------------------------------------------------- writing never fills

test("lll and 111 standing on a line do not fill", () => {
  const under = stroke([80, 562], [500, 562]);
  assert.equal(suggest([under, stroke([100, 500], [104, 560]), stroke([125, 500], [129, 560]), stroke([150, 500], [154, 560])]), null);
  const axis = line([100, 500], [900, 500]);
  assert.equal(suggest([axis, stroke([200, 520], [200, 560]), stroke([260, 520], [260, 560]), stroke([320, 520], [320, 560])]), null);
});

test("ooo on a line and mmm in a box do not fill", () => {
  assert.equal(suggest([stroke([80, 582], [500, 582]), circle(100, 560, 20), circle(145, 560, 20), circle(190, 560, 20)]), null);
  const m: Pt[] = [[0, 30], [0, 0], [10, 30], [20, 0], [20, 30]];
  assert.equal(suggest([rect(50, 450, 600, 650), glyph(m, 100, 500), glyph(m, 170, 500), glyph(m, 240, 500)]), null);
});

test("cursive mmm above an underline is not a wave", () => {
  assert.equal(suggest([stroke([80, 562], [600, 562]), humps(100, 280, 560, 30, 30)]), null);
});

test("5 5 5 on a number line does not fill", () => {
  const five: Pt[] = [[15, 0], [0, 0], [0, 15], [12, 15], [18, 25], [12, 35], [0, 35]];
  assert.equal(suggest([line([100, 500], [900, 500]), glyph(five, 200, 520), glyph(five, 260, 520), glyph(five, 320, 520)]), null);
});

test("Bangla-like letters and their headlines do not fill", () => {
  const letter: Pt[] = [[0, 0], [40, 0], [20, 0], [20, 35], [5, 40], [2, 25], [20, 22]];
  const under = stroke([80, 600], [700, 600]);
  assert.equal(suggest([under, glyph(letter, 100, 550), glyph(letter, 150, 550), glyph(letter, 200, 550)]), null);
  // Headlines (মাত্রা) over three words: straight, but packed along the row.
  assert.equal(suggest([stroke([80, 400], [700, 400]), stroke([100, 300], [180, 300]), stroke([220, 300], [300, 300]), stroke([340, 300], [420, 300])]), null);
});

test("too few marks or uneven ones do not fill", () => {
  const axis = line([0, 300], [1200, 300]);
  assert.equal(suggest([axis, circle(100, 300, 40), circle(300, 300, 40)]), null);
  assert.equal(suggest([axis, circle(100, 300, 40), circle(300, 300, 40), circle(560, 300, 40)]), null);
});

test("a tap near the faint copy counts, one further away does not", () => {
  const s = { kind: "columns" as const, strokes: [[[400, 100], [400, 400]] as Pt[]] };
  assert.ok(nearSuggestion(s, [408, 250], 10));
  assert.ok(!nearSuggestion(s, [420, 250], 10));
  assert.ok(!nearSuggestion(s, [400, 420], 10));
});
