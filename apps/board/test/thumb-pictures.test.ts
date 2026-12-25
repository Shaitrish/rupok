// Unit tests for the Smart Object pictures in the Pages panel (src/thumbPictures.ts).
// Run: node --test "apps/board/test/*.test.ts"

import { test } from "node:test";
import assert from "node:assert/strict";
import { type SavedPicture, ThumbPictures } from "../src/thumbPictures.ts";

/** A little over the time the queue watches the window's frames. */
const LOOK = 400;
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function setup(take?: (what: string, signal: AbortSignal) => Promise<string | null>, file: Record<string, SavedPicture<string>> = {}) {
  const s = { kept: [] as string[], pen: false, moved: -Infinity, painting: true, taken: [] as string[], atOnce: 0, most: 0 };
  const pics = new ThumbPictures<string, string, string>({
    busy: (ms) => s.pen || Date.now() - s.moved < ms,
    frames: () => () => s.painting,
    saved: (what) => file[what] ?? null,
    taken: (what) => void s.kept.push(what),
    take: async (what, signal) => {
      s.taken.push(what);
      s.most = Math.max(s.most, ++s.atOnce);
      const r = take ? await take(what, signal) : (await tick(1), `pic ${what}`);
      s.atOnce--;
      return r;
    },
  });
  return { s, pics };
}

test("one at a time, only for thumbnails on screen, then kept", async () => {
  const { s, pics } = setup();
  let redrawn = 0;
  pics.show("c1", true);
  pics.show("c2", true);
  for (const n of [1, 2, 3]) assert.equal(pics.get(`o${n}`, `k${n}`, `o${n}`, `c${n}`, () => redrawn++), null);
  await tick(LOOK);
  assert.deepEqual(s.taken, ["o1", "o2"]); // c3 is scrolled away
  assert.equal(s.most, 1);
  assert.equal(redrawn, 2);
  assert.equal(pics.get("o1", "k1", "o1", "c1", () => redrawn++), "pic o1");
  pics.show("c3", true);
  await tick(20);
  assert.deepEqual(s.taken, ["o1", "o2", "o3"]);
});

test("the pen stops a picture and none starts while it writes", async () => {
  const { s, pics } = setup((what, signal) => new Promise((r) => {
    const t = setTimeout(() => r(`pic ${what}`), 80);
    signal.addEventListener("abort", () => (clearTimeout(t), r(null)));
  }));
  let done = 0;
  pics.show("c", true);
  pics.get("o", "k", "o", "c", () => done++);
  await tick(330);
  assert.equal(s.taken.length, 1);
  s.pen = true;
  await tick(400);
  assert.equal(s.taken.length, 1);
  assert.equal(done, 0);
  s.pen = false;
  await tick(750);
  assert.equal(s.taken.length, 2);
  assert.equal(done, 1);
});

test("a step drops the picture under way, and the next waits for a pause", async () => {
  const { s, pics } = setup((what, signal) => new Promise((r) => {
    const t = setTimeout(() => r(`pic ${what}`), 200);
    signal.addEventListener("abort", () => (clearTimeout(t), r(null)));
  }));
  let done = 0;
  pics.show("c", true);
  pics.get("o", "k", "o", "c", () => done++);
  await tick(LOOK);
  assert.equal(s.taken.length, 1);
  s.moved = Date.now(); // over at once, unlike the pen
  await tick(900);
  assert.equal(done, 0);
  assert.equal(s.taken.length, 1); // still in the pause after the step
  await tick(1300);
  assert.equal(s.taken.length, 2);
  assert.equal(done, 1);
});

test("a changed object keeps its old picture until the new one", async () => {
  const { s, pics } = setup();
  pics.show("c", true);
  pics.get("o", "k1", "v1", "c", () => {});
  await tick(LOOK);
  pics.forget("c");
  assert.equal(pics.get("o", "k2", "v2", "c", () => {}), "pic v1");
  pics.forget("c"); // changed again before it was taken
  assert.equal(pics.get("o", "k3", "v3", "c", () => {}), "pic v1");
  await tick(1500 + LOOK);
  assert.deepEqual(s.taken, ["v1", "v3"]);
  assert.equal(pics.get("o", "k3", "v3", "c", () => {}), "pic v3");
});

test("an object that never answers is tried twice, and does not block the rest", async () => {
  const { s, pics } = setup(async (what) => (what === "bad" ? null : `pic ${what}`));
  pics.show("c", true);
  pics.get("bad", "kb", "bad", "c", () => {});
  pics.get("ok", "ko", "ok", "c", () => {});
  await tick(LOOK);
  assert.equal(pics.get("bad", "kb", "bad", "c", () => {}), null);
  assert.equal(pics.get("ok", "ko", "ok", "c", () => {}), "pic ok");
  await tick(20);
  assert.deepEqual(s.taken, ["bad", "bad", "ok"]);
});

test("a window that is not painted gets no pictures; one that stops while posing is taken again", async () => {
  const { s, pics } = setup(async (what) => {
    if (s.taken.length === 1) s.painting = false; // covered half-way
    return `pic ${s.taken.length} ${what}`;
  });
  s.painting = false;
  pics.show("c", true);
  pics.get("o", "k", "o", "c", () => {});
  await tick(LOOK);
  assert.equal(s.taken.length, 0);
  s.painting = true;
  await tick(1300);
  assert.equal(s.taken.length, 1);
  assert.equal(pics.get("o", "k", "o", "c", () => {}), null);
  s.painting = true;
  await tick(1400);
  assert.equal(pics.get("o", "k", "o", "c", () => {}), "pic 2 o");
});

test("a picture from the lesson file is shown, and none is taken", async () => {
  const { s, pics } = setup(undefined, { o1: { fresh: true, load: async () => "file o1" } });
  s.pen = true; // also in the middle of a class
  let redrawn = 0;
  pics.show("c", true);
  assert.equal(pics.get("o1", "k1", "o1", "c", () => redrawn++), null);
  pics.ahead("o1", "k1", "o1");
  await tick(10);
  assert.equal(redrawn, 1);
  assert.equal(pics.get("o1", "k1", "o1", "c", () => redrawn++), "file o1");
  s.pen = false;
  await tick(LOOK);
  assert.deepEqual([s.taken, s.kept], [[], []]);
});

test("one that is out of date stays until the new one, which is handed on to be kept", async () => {
  const { s, pics } = setup(undefined, { o1: { fresh: false, load: async () => "old o1" } });
  const seen: (string | null)[] = [];
  const draw = () => void seen.push((pics.forget("c"), pics.get("o1", "k1", "o1", "c", draw)));
  pics.show("c", true);
  draw();
  await tick(1500 + LOOK);
  assert.deepEqual(seen, [null, "old o1", "pic o1"]);
  assert.deepEqual(s.kept, ["o1"]);
});

test("one the file cannot show is taken", async () => {
  const file: Record<string, SavedPicture<string>> = { o1: { fresh: true, load: async () => (delete file.o1, null) } };
  const { s, pics } = setup(undefined, file);
  const draw = (): string | null => pics.get("o1", "k1", "o1", "c", draw);
  pics.show("c", true);
  draw();
  await tick(LOOK);
  assert.deepEqual(s.taken, ["o1"]);
  assert.equal(draw(), "pic o1");
});

test("the ones nobody looks at come last, and only after a long pause", async () => {
  const { s, pics } = setup();
  s.moved = Date.now() - 2000; // long enough for one on screen, not for the rest
  pics.ahead("o2", "k2", "o2");
  pics.show("c", true);
  pics.get("o1", "k1", "o1", "c", () => {});
  await tick(LOOK + 400);
  assert.deepEqual(s.taken, ["o1"]);
  s.moved = -Infinity;
  await tick(LOOK + 400);
  assert.deepEqual(s.taken, ["o1", "o2"]);
});

test("another lesson: nothing is left of the one before", async () => {
  const { s, pics } = setup((what) => tick(100).then(() => `pic ${what}`));
  let redrawn = 0;
  pics.show("c", true);
  pics.get("o1", "k1", "o1", "c", () => redrawn++);
  await tick(330);
  assert.deepEqual(s.taken, ["o1"]);
  pics.clear();
  await tick(200);
  assert.deepEqual([redrawn, s.kept], [0, []]);
  assert.equal(pics.get("o1", "k1", "o1", "c", () => redrawn++), null);
});
