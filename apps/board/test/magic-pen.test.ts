// Unit tests for the magic pen's line format (src/magicPen/parse.ts).
// Run: node --test apps/board/test/   (Node 23.6+ strips the types)
import assert from "node:assert/strict";
import test from "node:test";
import { LineParser, arcPoints, areas, around, canHandwrite, freeBox, halve, inkOf, parseLine, placeText, polyline, settle, smooth, solutionLine, strokesOnGrid, textWidth } from "../src/magicPen/parse.ts";
import { compile, niceStep } from "../src/magicPen/graph.ts";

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

test("formulas work out like a calculator, and nothing else runs", () => {
  const at = (e, x) => compile(e)?.(x);
  for (const [e, x, want] of [
    ["x^2 - 3", 3, 6], ["y = 2x + 1", 4, 9], ["-x^2", 3, -9], ["2(x+1)/4", 3, 2], ["2sin(x)", Math.PI / 2, 2], ["1/2x", 4, 2],
    ["2^-x", 1, 0.5], ["2^3^2", 0, 512], ["x² − 4", 3, 5], ["√(x)", 16, 4], ["e^x", 0, 1], ["x sin(x)", 0, 0], ["8/2/2", 0, 2], ["f(x) = |x", 1, undefined],
  ]) assert.equal(at(e, x) === undefined ? undefined : +at(e, x).toFixed(9), want, e);
  for (const bad of ["alert(1)", "x +", "(x", "constructor", "toString(x)", "", "y"]) assert.equal(compile(bad), null, bad);
  assert.deepEqual([niceStep(10, 10), niceStep(10, 6), niceStep(100, 8), niceStep(0.5, 5)], [1, 2, 20, 0.1]);
});

test("a graph's curve is exact, stays on its axes and breaks at an asymptote", () => {
  const p = new LineParser();
  const axes = p.feed("axes 100 50 800 400 -4 4 -4 4\n");
  assert.deepEqual(axes.slice(0, 2).map((c) => c.k), ["arrow", "arrow"]);
  const nums = new LineParser().feed("axes 100 50 800 400 -4 4 -4 4\nline 0 0 1 1\n").filter((c) => c.k === "text").map((c) => c.text);
  assert.ok(nums.includes("-3") && nums.includes("0") && !nums.includes("-0"), nums.join());
  const [curve] = p.feed('plot "x^2 - 3" #e5484d\n');
  assert.equal(curve.o.color, "#e5484d");
  // The vertex (0, -3) is at the middle, 7/8 of the way down.
  assert.ok(curve.pts.some(([x, y]) => Math.abs(x - 500) < 3 && Math.abs(y - 400) < 1));
  const ys = curve.pts.map(([, y]) => y);
  assert.ok(Math.min(...ys) >= 50 && Math.min(...ys) < 51, "it reaches the top edge and stops there");
  assert.equal(p.feed('plot "1/x"\n').length, 2, "two branches, not joined");
  const [short] = p.feed('plot "x" 0 2\n');
  assert.deepEqual([short.pts[0], short.pts.at(-1)], [[500, 250], [700, 150]]);
  assert.deepEqual(p.feed('mark 0 -3 "(0, -3)"\n').map((c) => c.k).slice(-2), ["dots", "text"]);
  assert.deepEqual(new LineParser().feed('plot "x"\nmark 1 1\naxes 0 0 100 100 5 1 0 1\n'), [], "no axes: nothing, never thrown");
});

test("writing keeps off lines, other writing and the edge", () => {
  const word = { x: 300, y: 200, w: 120, h: 24 };
  const line = inkOf(parseLine("curve 200,212 400,212 600,212"));
  const on = (r) => line.some(([x, y]) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h);
  const a = settle(around(word, 562), [], line, 562);
  assert.ok(a.clear && !on(a.at), JSON.stringify(a));
  assert.ok(Math.hypot(a.at.x - 300, a.at.y - 200) < 40, "the nearest clear place");
  assert.deepEqual(settle(around(word, 562), [], [], 562).at, word, "clear already: not moved");
  const b = settle(around(word, 562), [word], [], 562).at;
  assert.ok(Math.abs(b.y - word.y) > 18 || Math.abs(b.x - word.x) > 115);
  const c = settle(around({ x: 950, y: 560, w: 200, h: 36 }, 562), [], [], 562).at;
  assert.ok(c.x + c.w <= 1000 && c.y + c.h <= 562);
  // A name inside a shape stays inside it.
  const box = inkOf(parseLine("rect 250 150 220 120"));
  assert.deepEqual(settle(around(word, 562), [], box, 562).at, word);
  // Ink everywhere: it still goes somewhere, and says it is not clear.
  const all = Array.from({ length: 12000 }, (_, i) => [(i % 120) * 9, Math.floor(i / 120) * 6]);
  assert.equal(settle(around(word, 562), [], all, 562).clear, false);
});

test("a graph's numbers and names stay off its curve", () => {
  const p = new LineParser(34);
  const cmds = [...p.feed('axes 150 50 700 420 -4 4 -4 6\nplot "x^2 - 3"\nmark 0 -3 "(0, -3)"\nmark 2 1 "(2, 1)"\n'), ...p.end()];
  // The numbers come after the curve, so they can keep off it.
  assert.ok(cmds.findIndex((c) => c.k === "poly") < cmds.findIndex((c) => c.k === "text"));
  const ink = cmds.flatMap((c) => inkOf(c)), taken = [];
  let left = 0;
  for (const c of cmds.filter((c) => c.k === "text")) {
    const size = c.o.size, w = textWidth(c.text) * size;
    const box = (at, align) => ({ x: align === "center" ? at[0] - w / 2 : align === "right" ? at[0] - w : at[0], y: at[1] - size * 0.475, w, h: size * 0.95 });
    const r = settle([box(c.at, c.o.align), ...c.spots.map((q) => box(q.at, q.align))], taken, ink, 562);
    if (r.clear) taken.push(r.at);
    else if (c.must === false) left++;
    else assert.fail(`${c.text} crosses something`);
  }
  assert.ok(left <= 2 && taken.length >= 6, `${taken.length} placed, ${left} left out`);
});

test("a drawing takes the clear part of the page", () => {
  const page = { x: 0, y: 0, w: 1920, h: 1080 };
  const b = freeBox(page, [{ x: 100, y: 100, w: 500, h: 300 }]);
  assert.ok(b && (b.x >= 600 || b.y >= 400), JSON.stringify(b));
  assert.deepEqual(freeBox(page, []), page);
  assert.equal(freeBox(page, [{ x: 200, y: 100, w: 1600, h: 900 }]), null, "full");
});

test("graph numbers have room at the size the class can read", () => {
  const ticks = (min) => new LineParser(min).feed("axes 100 50 800 400 -4 4 -4 6\n# done\nline 0 0 1 1\n").filter((c) => c.k === "text" && c.o.align === "right" && c.text !== "0");
  for (const min of [0, 45, 70]) {
    const ys = ticks(min).map((c) => c.at[1]).sort((a, b) => a - b), size = ticks(min)[0].o.size;
    assert.ok(ys.every((y, i) => !i || y - ys[i - 1] > size * 1.2), `min ${min}: ${ys}`);
  }
  assert.deepEqual(halve("Mitochondria and cell wall").length, 2);
  assert.deepEqual(halve("Mitochondria"), ["Mitochondria"]);
});

test("widths follow the letters: capitals are wide, a Bangla letter with its signs is one", () => {
  // Measured on the board at size 40: "Cell membrane" 272 px, "MITOCHONDRIA" 269 px.
  assert.ok(Math.abs(textWidth("Cell membrane") * 40 - 272) < 25 && Math.abs(textWidth("MITOCHONDRIA") * 40 - 269) < 25);
  assert.ok(textWidth("কোষ") < 2);
  // Measured in Atma Light, the face Bangla is written in (handFont.ts).
  for (const [t, w] of [["কোষ ঝিল্লি", 3.34], ["মাইটোকন্ড্রিয়া", 4.29], ["উদ্ভিদ কোষ", 3.6], ["নিউক্লিয়াস", 3.37]] as const) assert.ok(Math.abs(textWidth(t) - w) < 0.45, t);
  assert.ok(canHandwrite("30° × π → x²") && !canHandwrite("কোষ"));
});

test("a page of strokes is a few areas", () => {
  const word = Array.from({ length: 30 }, (_, i) => ({ x: i * 20, y: 10 + (i % 3), w: 15, h: 30 }));
  assert.deepEqual(areas([...word, { x: 900, y: 500, w: 50, h: 50 }], 30).length, 2);
  assert.deepEqual(areas([], 30), []);
});

test("a solution's lines lose what does not belong on the board", () => {
  assert.equal(solutionLine("$2x = 4$"), "$2x = 4$");
  assert.equal(solutionLine("- $x = 2$"), "$x = 2$");
  assert.equal(solutionLine("1. So x = 2"), "So x = 2");
  assert.equal(solutionLine("2.5 + 1 = 3.5"), "2.5 + 1 = 3.5");
  assert.equal(solutionLine('text 40 60 "$x = 2$"'), "$x = 2$");
  for (const no of ["", "```", "# unreadable"]) assert.equal(solutionLine(no), null);
});
