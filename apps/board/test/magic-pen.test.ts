// Unit tests for the magic pen's line format (src/magicPen/parse.ts).
// Run: node --test apps/board/test/   (Node 23.6+ strips the types)
import assert from "node:assert/strict";
import test from "node:test";
import { LineParser, arcPoints, parseLine, placeText, polyline, smooth, strokesOnGrid } from "../src/magicPen/parse.ts";

test("commands parse, junk is skipped", () => {
  assert.deepEqual(parseLine("circle 500 400 100 #2a9d8f w=6"), { k: "ellipse", cx: 500, cy: 400, rx: 100, ry: 100, o: { color: "#2a9d8f", width: 6 } });
  assert.equal(parseLine("# the nucleus"), null);
  assert.equal(parseLine("Sure! Here is a cell:"), null);
  assert.equal(parseLine("ellipse 1 2 -3 4"), null);
  assert.deepEqual(parseLine("rect 10 20 30 40 round fill=#ff000080").o, { fill: "#ff000080" });
  const l = parseLine('label 820 300 "Cell wall" -> 600 450 size=40');
  assert.deepEqual([l.k, l.at, l.text, l.to, l.o.size], ["label", [820, 300], "Cell wall", [600, 450], 40]);
  assert.deepEqual(parseLine("curve 0,0 10,10 20,0 closed").closed, true);
  assert.deepEqual(parseLine('text 40 100 "Mitochondria make energy" size=28'), { k: "text", at: [40, 100], text: "Mitochondria make energy", o: { size: 28 } });
});

test("lines come out as soon as they end, the last one at the end", () => {
  const p = new LineParser();
  assert.deepEqual(p.feed("circle 1 1 5\nline 0 0 "), [parseLine("circle 1 1 5")]);
  assert.deepEqual(p.feed("9 9"), []);
  assert.deepEqual(p.end(), [parseLine("line 0 0 9 9")]);
});

test("poly keeps sharp corners; arc runs from its start to its end angle", () => {
  assert.deepEqual(parseLine("poly 0,0 100,0 100,100 closed").k, "poly");
  assert.deepEqual(parseLine("arc 500 300 120 -90 90 w=5"), { k: "arc", cx: 500, cy: 300, r: 120, from: -90, to: 90, o: { width: 5 } });
  const p = polyline([[0, 0], [100, 0], [100, 100]], true, 10);
  assert.ok(p.some(([x, y]) => x === 100 && y === 0), "the corner itself is a point");
  assert.deepEqual(p.at(-1), [0, 0]);
  const a = arcPoints(0, 0, 100, -90, 90, 10).map(([x, y]) => [Math.round(x), Math.round(y)]);
  assert.deepEqual([a[0], a.at(-1)], [[0, -100], [0, 100]]);
  assert.ok(a.some(([x, y]) => x === 100 && y === 0), "a D bulges to the right");
});

test("smooth passes through its points, evenly", () => {
  const s = smooth([[0, 0], [100, 0], [100, 100]], false, 10);
  assert.deepEqual(s[0], [0, 0]);
  assert.deepEqual(s.at(-1).map(Math.round), [100, 100]);
  assert.ok(s.some(([x, y]) => Math.round(x) === 100 && Math.round(y) === 0));
  const c = smooth([[0, 0], [100, 0], [50, 80]], true, 10);
  assert.deepEqual(c.at(-1).map(Math.round), [0, 0]);
});

test("the original strokes reach the model on its own grid, first and last points kept", () => {
  const box = { x: 100, y: 200, w: 500 };
  const pts = Array.from({ length: 60 }, (_, i) => [100 + i * 5, 250, i]).flat();
  const [line] = strokesOnGrid([{ color: "#e5484d", width: 4, pts }], box).split("\n");
  const xy = line.replace(/^1: /, "").split(" ");
  assert.ok(xy.length <= 25, `${xy.length} points`);
  assert.equal(xy[0], "0,100");
  assert.equal(xy.at(-1), "590,100");
});

test("text shrinks to the room it is given and can be centred in a box", () => {
  assert.deepEqual(parseLine('text 100 50 "Place values:" fit=150 size=30').o, { fit: 150, size: 30 });
  assert.equal(parseLine('text 500 80 "128" center').o.align, "center");
  // 13 characters at size 30 would be 195 wide: shrunk to end inside 150.
  const p = placeText("Place values:", 100, 30, { fit: 150 });
  assert.ok(p.w <= 150 + 1e-9 && p.size < 30, JSON.stringify(p));
  // Centred: the middle of "128" is on x.
  const c = placeText("128", 500, 30, { align: "center" });
  assert.equal(c.x + c.w / 2, 500);
  // Never smaller than the floor.
  assert.equal(placeText("a very long line of writing", 0, 30, { fit: 20 }, 18).size, 18);
});

test("an illustrator's choices: a brush per part, a hand per title; unknown ones are ignored", () => {
  assert.deepEqual(parseLine("curve 0,0 50,50 100,0 closed brush=brush #6a994e").o, { brush: "brush", color: "#6a994e" });
  assert.equal(parseLine("circle 10 10 5 brush=crayon").o.brush, undefined);
  assert.equal(parseLine('text 500 40 "Plant cell" hand=cursive center').o.hand, "cursive");
  assert.equal(parseLine('text 500 40 "x" hand=gothic').o.hand, undefined);
});
