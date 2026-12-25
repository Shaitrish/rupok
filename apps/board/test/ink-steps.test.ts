// Unit tests for ink that goes with its build step (src/inkSteps.ts).
// Run: node --test apps/board/test/

import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY, GONE, STAY, goners, inkShows, lookAt, marksOf, questions } from "../src/inkSteps.ts";

const slide = { w: 1920, h: 1080 };
const line = (...pts: number[]) => pts;
const circle = (cx: number, cy: number, r: number) =>
  Array.from({ length: 25 }, (_, i) => [cx + r * Math.cos((i / 24) * 2 * Math.PI), cy + r * Math.sin((i / 24) * 2 * Math.PI)]).flat();
const mark = (id: string, pts: number[], group: string | null = null) => ({ id, group, pts });

test("a group is one mark", () => {
  const m = marksOf([mark("a", line(0, 0, 9, 9), "g"), mark("b", line(5, 5)), mark("c", line(1, 1), "g")]);
  assert.deepEqual(m.map((x) => x.ids), [["a", "c"], ["b"]]);
});

test("a circle asks about what is inside it, an underline about what is above", () => {
  const inside = lookAt({ ids: ["a"], lines: [circle(500, 500, 200)] }, 12);
  for (let i = 0; i < inside.length; i += 2) assert.ok(Math.hypot(inside[i] - 500, inside[i + 1] - 500) < 160);
  const under = lookAt({ ids: ["a"], lines: [line(100, 300, 200, 302, 300, 300)] }, 12);
  assert.ok(under.some((y, i) => i % 2 === 1 && y < 280));
  // A tick is not round anything: its own points.
  assert.deepEqual(lookAt({ ids: ["a"], lines: [line(0, 50, 20, 80, 90, 0)] }, 12), [0, 50, 20, 80, 90, 0]);
});

test("points are in the object's own pixels, also of a turned one", () => {
  const m = marksOf([mark("dot", line(300, 200))]);
  assert.deepEqual(questions(m, { x: 100, y: 100, w: 400, h: 200, rot: 0 }), [[200, 100]]);
  // Turned a quarter: 50 above the middle on the page is 50 to the left in it.
  assert.deepEqual(questions(marksOf([mark("d", line(300, 150))]), { x: 100, y: 100, w: 400, h: 200, rot: Math.PI / 2 }), [[150, 100]]);
  // Never more than a slow board can look at.
  const many = marksOf(Array.from({ length: 200 }, (_, i) => mark(`${i}`, circle(500, 500, 100))));
  assert.ok(questions(many, { x: 0, y: 0, w: 1920, h: 1080, rot: 0 }).flat().length / 2 < 200 * 12);
});

test("the number and the arrow go with the circle; what stands alone stays", () => {
  const marks = marksOf([
    mark("circle", circle(500, 500, 120)),
    mark("arrow", line(300, 500, 370, 500)), // points at the circle
    mark("number", line(270, 470, 270, 530)), // beside the arrow
    mark("alone", line(1500, 900, 1600, 900)),
  ]);
  assert.deepEqual(goners(marks, [GONE, EMPTY, EMPTY, EMPTY], slide), [true, true, true, false]);
  // The number is half over the words beside it; a circle has little in it.
  assert.deepEqual(goners(marks, [GONE, EMPTY, 0.5, EMPTY], slide), [true, true, true, false]);
  assert.deepEqual(goners(marks, [0.1, GONE, EMPTY, 0.5], slide), [false, true, true, false]);
  assert.deepEqual(goners(marks, [GONE, EMPTY, 0.9, EMPTY], slide), [true, true, false, false]);
  assert.deepEqual(goners(marks, [STAY, EMPTY, EMPTY, EMPTY], slide), [false, false, false, false]);
});

test("a note between two marks follows the nearer; a page of writing is its own", () => {
  const near = marksOf([mark("gone", line(100, 100, 200, 100)), mark("stay", line(270, 100, 400, 100)), mark("note", line(210, 100, 235, 100))]);
  assert.deepEqual(goners(near, [GONE, STAY, EMPTY], slide), [true, false, true]);
  assert.deepEqual(goners(near, [STAY, GONE, EMPTY], slide), [false, true, false]);
  const long = marksOf([mark("gone", line(100, 100, 200, 100)), mark("work", line(210, 100, 1100, 100))]);
  assert.deepEqual(goners(long, [GONE, EMPTY], slide), [true, false]);
});

test("a Bangla 1 is a small loop, not a circle round the words it is half over", () => {
  const one = [960, 250, 945, 290, 965, 320, 990, 290, 960, 262, 940, 240, 985, 235];
  const marks = marksOf([mark("circle", circle(1160, 300, 130)), mark("one", one)]);
  assert.deepEqual(goners(marks, [GONE, 0.4], slide), [true, true]);
  assert.deepEqual(goners(marks, [GONE, 0.9], slide), [true, false]);
});

test("a frame that answers nonsense hides nothing", () => {
  const marks = marksOf([mark("a", line(0, 0, 50, 50)), mark("b", line(5, 5, 60, 60))]);
  assert.deepEqual(goners(marks, [], slide), [false, false]);
  assert.deepEqual(goners(marks, ["2", null] as unknown as number[], slide), [false, false]);
});

test("the export: which ink is on which step", () => {
  const objects = [{ id: "o", step: 1 }];
  const at = (n: number) => () => n;
  const on = { on: { object: "o", from: 0, to: 0 } };
  assert.deepEqual([0, 1].map((n) => inkShows(on, objects, at(n))), [true, false]);
  assert.deepEqual([0, 1, 2].map((n) => inkShows({ on: { object: "o", from: 1, to: null } }, objects, at(n))), [false, true, true]);
  assert.deepEqual([0, 1, 2].map((n) => inkShows(undefined, objects, at(n))), [false, true, true], "made at the step it is at now");
  assert.ok(inkShows("keep", objects, at(0)));
  assert.ok(inkShows({ on: { object: "deleted", from: 3, to: 3 } }, objects, at(0)));
  assert.ok(inkShows(undefined, [], at(0)));
});
