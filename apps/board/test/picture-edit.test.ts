// Pictures in Prepare: crops keep the picture where it is on the page, the
// recipe after a change, and what the pixels become (src/pictureEdit.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { type Box, type Crop, FULL, applyPixels, changed, cropBox, cropUnder, fillCrop, isPlain, mirrored } from "../src/pictureEdit.ts";

const near = (a: ArrayLike<number>, b: ArrayLike<number>, eps = 1e-6) =>
  assert.ok(a.length === b.length && Array.from(a).every((v, i) => Math.abs(v - b[i]) <= eps), `${Array.from(a)} is not ${Array.from(b)}`);
const box = (b: Box) => [b.x, b.y, b.w, b.h, b.rot ?? 0];

test("a crop keeps the picture in place, and taking it off gives the same box back", () => {
  const g = { x: 100, y: 50, w: 400, h: 200, rot: 0 };
  near(box(cropBox(g, FULL, [0.25, 0.5, 0.5, 0.5])), [200, 150, 200, 100, 0]);
  // Flipped, the left of the original is on the right of the page.
  near(box(cropBox(g, FULL, [0, 0, 0.25, 1], "h")), [400, 50, 100, 200, 0]);
  for (const flip of [undefined, "h", "v", "hv"]) for (const rot of [0, 0.7, -2]) {
    const b = { ...g, rot }, a: Crop = [0.1, 0.2, 0.6, 0.5];
    near(box(cropBox(cropBox(b, a, [0.3, 0.3, 0.2, 0.2], flip), [0.3, 0.3, 0.2, 0.2], a, flip)), box(b));
  }
});

test("a rectangle on the page finds its part of the picture", () => {
  const g = { x: 100, y: 50, w: 400, h: 200, rot: 0 };
  near(cropUnder(g, FULL, undefined, { x: 200, y: 150, w: 200, h: 100 })!, [0.25, 0.5, 0.5, 0.5]);
  near(cropUnder(g, FULL, "h", { x: 400, y: 0, w: 900, h: 900 })!, [0, 0, 0.25, 1]);
  // Within what already shows: half of the right half.
  near(cropUnder(g, [0.5, 0, 0.5, 1], undefined, { x: 100, y: 50, w: 200, h: 200 })!, [0.5, 0, 0.25, 1]);
  // Upside down (half a turn), the top left of the page is the bottom right.
  near(cropUnder({ ...g, rot: Math.PI }, FULL, undefined, { x: 100, y: 50, w: 100, h: 100 })!, [0.75, 0.5, 0.25, 0.5]);
  assert.equal(cropUnder(g, FULL, undefined, { x: 900, y: 50, w: 100, h: 100 }), null);
  const c: Crop = [0.1, 0.2, 0.3, 0.4];
  near(mirrored(mirrored(c, "hv"), "hv"), c);
});

test("a new picture fills the box of the old one from its middle", () => {
  near(fillCrop(400, 100, 100, 100), [0.375, 0, 0.25, 1]);
  near(fillCrop(100, 200, 200, 100), [0, 0.375, 1, 0.25]);
});

test("a change keeps what it does not name and drops what changes nothing", () => {
  const e = changed({ src: "a.png", crop: [0, 0, 0.5, 1] }, { invert: true, remove_white: true, brightness: 1.2 });
  assert.deepEqual(e, { src: "a.png", crop: [0, 0, 0.5, 1], invert: true, white: 0.15, brightness: 1.2 });
  assert.deepEqual(changed(e, { invert: false, brightness: 1, white_tolerance: 0.3 }), { src: "a.png", crop: [0, 0, 0.5, 1], white: 0.3 });
  assert.ok(isPlain(changed(e, { reset: true })));
  assert.equal(changed({ src: "a.png", flip: "h" }, { flip: "none" }).flip, undefined);
  // A tolerance alone does not start removing white.
  assert.equal(changed({ src: "a.png" }, { white_tolerance: 0.3 }).white, undefined);
  assert.throws(() => changed({ src: "a.png" }, { opacity: 7 }), /opacity/);
  assert.throws(() => changed({ src: "a.png" }, { flip: "x" }), /flip/);
});

test("invert turns lightness over and keeps the colour", () => {
  const px = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 200, 0, 0, 255, 90, 90, 90, 255]);
  applyPixels(px, { src: "", invert: true });
  assert.deepEqual([...px], [0, 0, 0, 255, 255, 255, 255, 255, 255, 55, 55, 255, 165, 165, 165, 255]);
  const twice = new Uint8ClampedArray([12, 180, 77, 255]);
  applyPixels(twice, { src: "", invert: true });
  applyPixels(twice, { src: "", invert: true });
  assert.deepEqual([...twice], [12, 180, 77, 255]);
});

test("white goes, ink stays, and an edge keeps the ink's colour", () => {
  const px = new Uint8ClampedArray([250, 250, 250, 255, 20, 20, 20, 255, 200, 200, 200, 255]);
  applyPixels(px, { src: "", white: 0.15 });
  assert.equal(px[3], 0);
  assert.deepEqual([...px.slice(4, 8)], [20, 20, 20, 255]);
  // 200 is grey only because it is part white: darker, and part see-through.
  assert.ok(px[8] < 200 && px[11] > 0 && px[11] < 255, `${px.slice(8)}`);
});

test("brightness then contrast, about the middle", () => {
  const px = new Uint8ClampedArray([100, 100, 100, 255]);
  applyPixels(px, { src: "", brightness: 1.5, contrast: 3 });
  assert.deepEqual([...px], [195, 195, 195, 255]);
});
