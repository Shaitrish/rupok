// Unit tests for the Smart Object pictures kept in a lesson file (src/library/zip.ts).
// Run: node --test "apps/board/test/*.test.ts"

import { test } from "node:test";
import assert from "node:assert/strict";
import { type ObjectPicture, patchLesson, pictureMark, readCentral, readEntry, readPictures, writeZip } from "../src/library/zip.ts";

const enc = new TextEncoder();
const text = new TextDecoder();
const lesson = (files: Record<string, string>) =>
  writeZip(Object.entries({
    mimetype: "application/vnd.rupok.lesson+zip",
    "manifest.json": JSON.stringify({ title: "L", modified: 1763870400000 }),
    "doc.loro": "doc",
    ...files,
  }).map(([name, s]) => ({ name, bytes: enc.encode(s) })));
const entries = (b: Uint8Array) => readCentral(b.length, async (s, e) => b.subarray(s, e));
const entry = async (b: Uint8Array, name: string) =>
  text.decode(await readEntry((await entries(b)).find((e) => e.name === name)!, async (s, e) => b.subarray(s, e)));
const pic = (bundle: string, look: string, bytes = "webp"): ObjectPicture => ({ bundle, look, mark: "", type: "webp", bytes: enc.encode(bytes) });

const SLIDES = { "objects/slide-1/index.html": "<p>1</p>", "objects/slide-1/manifest.json": "{}", "objects/slide-2/index.html": "<p>2</p>" };

test("pictures are kept in the lesson, and nothing else in it changes", async () => {
  const before = lesson(SLIDES);
  const after = await patchLesson(before, { pictures: new Map([["a-1", pic("slide-1", "x")], ["a-2", pic("slide-2", "x", "other")]]) });
  const { items, files } = await readPictures(after);
  assert.deepEqual([...items.keys()], ["a-1", "a-2"]);
  assert.equal(text.decode(items.get("a-2")!.bytes), "other");
  // Up to date: the mark is that of the bundle as it is in the file.
  assert.equal(items.get("a-1")!.mark, pictureMark(files.get("slide-1")!, "x"));
  assert.notEqual(items.get("a-1")!.mark, items.get("a-2")!.mark);
  assert.equal(await entry(after, "doc.loro"), "doc");
  assert.equal(JSON.parse(await entry(after, "manifest.json")).modified, 1763870400000);
});

test("a later save without news of the pictures leaves them; with, it replaces them", async () => {
  const one = await patchLesson(lesson(SLIDES), { pictures: new Map([["a-1", pic("slide-1", "x")]]) });
  assert.equal((await readPictures(await patchLesson(one, { thumb: enc.encode("png") }))).items.size, 1);
  // Read back and saved again: the same mark, though nothing says what it was taken of.
  const { items } = await readPictures(one);
  items.set("a-2", pic("slide-2", "x"));
  const two = await readPictures(await patchLesson(one, { pictures: items }));
  assert.equal(two.items.get("a-1")!.mark, items.get("a-1")!.mark);
  assert.equal(two.items.size, 2);
});

test("an object changed in the file puts its picture out of date, a manifest written anew does not", async () => {
  const one = await readPictures(await patchLesson(lesson(SLIDES), { pictures: new Map([["a-1", pic("slide-1", "x")]]) }));
  const mark = one.items.get("a-1")!.mark;
  const files = async (more: Record<string, string>) => (await readPictures(lesson({ ...SLIDES, ...more }))).files.get("slide-1")!;
  assert.equal(pictureMark(await files({ "objects/slide-1/manifest.json": "{ }" }), "x"), mark);
  assert.notEqual(pictureMark(await files({ "objects/slide-1/index.html": "<p>new</p>" }), "x"), mark);
  assert.notEqual(pictureMark(await files({}), "other state"), mark);
});

test("the picture of a deleted object leaves the file", async () => {
  const out = await patchLesson(lesson({ "objects/slide-1/index.html": "1" }), { pictures: new Map([["a-1", pic("slide-1", "x")], ["a-2", pic("gone", "x")]]) });
  assert.deepEqual((await entries(out)).filter((e) => e.name.startsWith("pictures/")).map((e) => e.name), ["pictures/index.json", "pictures/a-1.webp"]);
});

test("a file from anyone: what does not fit is left out", async () => {
  const good = { bundle: "slide-1", mark: "m", type: "webp" };
  const index = {
    ok: good, missing: good, svg: { ...good, type: "svg" }, "../up": good, half: { bundle: "slide-1" }, nothing: null,
  };
  const { items } = await readPictures(lesson({ ...SLIDES, "pictures/index.json": JSON.stringify(index), "pictures/ok.webp": "1", "pictures/svg.svg": "<svg/>", "pictures/half.webp": "1" }));
  assert.deepEqual([...items.keys()], ["ok"]);
  assert.equal((await readPictures(lesson({ ...SLIDES, "pictures/index.json": "null" }))).items.size, 0);
  assert.equal((await readPictures(lesson(SLIDES))).items.size, 0);
});
