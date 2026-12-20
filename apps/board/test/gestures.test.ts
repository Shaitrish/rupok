// Unit tests for the classroom gesture recogniser (src/gestures.ts) with
// synthetic touch streams: palm vs finger vs pinch vs swipe vs pen.
// Run: node --test apps/board/test/   (Node 23.6+ strips the types; bun test works too)

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_GESTURES, GestureRecognizer, calibrate, learnPenHand, migrateGestures, resolveGestures, sanitizeGestures, thresholds,
  type Feedback, type FingerRole, type GestureConfig, type GestureHost, type Verdict,
} from "../src/gestures.ts";

type Call = [string, ...unknown[]];

function setup(opts: { config?: Partial<GestureConfig>; role?: FingerRole; mode?: string; canEdit?: boolean; writing?: boolean } = {}) {
  const calls: Call[] = [];
  const feedback: Feedback[] = [];
  let clock = 0;
  let cam = [0, 0, 1];
  const timers: { due: number; fn: () => void; id: number }[] = [];
  let nextId = 1;
  const state = { role: opts.role ?? "draw", mode: opts.mode ?? "prepare", canEdit: opts.canEdit ?? true };
  const config: GestureConfig = { ...DEFAULT_GESTURES, ...opts.config };
  const host: GestureHost = {
    oneFinger: () => state.role as FingerRole,
    writing: () => !!opts.writing,
    mode: () => state.mode,
    canEdit: () => state.canEdit,
    cancel: (id) => calls.push(["cancel", id]),
    camera: () => [...cam],
    setCamera: (c) => { calls.push(["setCamera", ...c]); cam = [...c]; },
    erase: (x0, y0, x1, y1, r) => { calls.push(["erase", x0, y0, x1, y1, r]); return 1; },
    eraseEnd: () => { calls.push(["eraseEnd"]); return calls.filter((c) => c[0] === "erase").length; },
    act: (a, x, y) => calls.push(a === "dock" ? ["dock", x, y] : [a]),
    feedback: (f) => feedback.push(f),
    setTimer: (fn, ms) => { const id = nextId++; timers.push({ due: clock + ms, fn, id }); return id; },
    clearTimer: (id) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
  };
  const rec = new GestureRecognizer(host, () => config);
  const advance = (to: number) => {
    clock = Math.max(clock, to);
    for (;;) {
      timers.sort((a, b) => a.due - b.due);
      const t = timers[0];
      if (!t || t.due > clock) break;
      timers.shift();
      t.fn();
    }
  };
  const ev = (kind: "down" | "move" | "up" | "cancel", id: number, x: number, y: number, t: number, size = 0, type = "touch"): Verdict => {
    advance(t);
    return rec.handle(kind, { id, type, x, y, t, w: size, h: size, board: true });
  };
  const count = (name: string) => calls.filter((c) => c[0] === name).length;
  const fired = () => feedback.flatMap((f) => (f.kind === "fired" ? [f.gesture] : []));
  return { rec, calls, feedback, ev, advance, count, fired, state, config, pan: (x: number, y: number) => { cam = [x, y, cam[2]]; } };
}

/** A circular scrub: `n` samples starting at t, 16 ms apart. */
function circle(cx: number, cy: number, r: number, n: number, t0: number) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, t: t0 + (i + 1) * 16 };
  });
}

test("a large contact is a palm: consumed, erases along its rub, one commit", () => {
  const g = setup();
  assert.equal(g.ev("down", 1, 500, 400, 0, 90), "consume");
  assert.equal(g.rec.state, "palm");
  for (const p of circle(500, 400, 40, 24, 0)) assert.equal(g.ev("move", 1, p.x, p.y, p.t, 92), "consume");
  assert.ok(g.count("erase") > 10, "the rub erases as it goes");
  const radii = g.calls.filter((c) => c[0] === "erase").map((c) => c[5] as number);
  assert.ok(radii.every((r) => r > 35 && r < 60), `radius follows the contact (≈46): ${radii.slice(0, 3)}`);
  assert.equal(g.count("eraseEnd"), 0);
  assert.equal(g.ev("up", 1, 500, 400, 500), "consume");
  assert.equal(g.count("eraseEnd"), 1, "one gesture, one undo step");
  assert.equal(g.count("cancel"), 0, "the engine never saw it");
  assert.deepEqual(g.fired(), ["palm"]);
  assert.ok(g.feedback.some((f) => f.kind === "palm"), "the eraser cursor is shown");
  assert.ok(g.feedback.some((f) => f.kind === "palm-end"));
});

test("a resting palm that does not move erases nothing", () => {
  const g = setup();
  g.ev("down", 1, 500, 400, 0, 90);
  g.ev("move", 1, 503, 401, 100, 90);
  g.ev("up", 1, 503, 401, 600);
  assert.equal(g.count("erase"), 0);
  assert.equal(g.count("eraseEnd"), 1);
  assert.deepEqual(g.fired(), [], "no first-time hint for a hand that only rested");
});

test("a contact that grows into a palm takes the touch back from the engine", () => {
  const g = setup();
  assert.equal(g.ev("down", 1, 300, 300, 0, 14), "pass");
  assert.equal(g.ev("move", 1, 310, 305, 16, 20), "pass");
  assert.equal(g.ev("move", 1, 320, 310, 32, 80), "consume");
  assert.deepEqual(g.calls.find((c) => c[0] === "cancel"), ["cancel", 1], "the half-drawn stroke is cancelled");
  assert.equal(g.rec.state, "palm");
  assert.ok(g.count("erase") > 0, "erases where it has been (retroactively)");
});

test("a finger draws: every event passes, nothing erased or cancelled", () => {
  const g = setup();
  assert.equal(g.ev("down", 1, 100, 100, 0, 12), "pass");
  for (let i = 1; i <= 30; i++) assert.equal(g.ev("move", 1, 100 + i * 10, 100 + Math.sin(i) * 20, i * 16, 12), "pass");
  assert.equal(g.ev("up", 1, 400, 100, 500), "pass");
  assert.equal(g.calls.length, 0);
  assert.deepEqual(g.fired(), []);
});

test("a fast one-finger scribble while fingers draw is ink, not a scrub", () => {
  const g = setup({ role: "draw" });
  g.ev("down", 1, 300, 300, 0);
  for (let i = 1; i <= 40; i++) assert.equal(g.ev("move", 1, 300 + (i % 2 ? 60 : 0), 300 + i * 2, i * 12), "pass");
  g.ev("up", 1, 300, 380, 600);
  assert.equal(g.count("erase"), 0);
});

test("pinch: two fingers spreading pass through, no swipe", () => {
  const g = setup();
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 700, 400, 10);
  for (let i = 1; i <= 10; i++) {
    assert.equal(g.ev("move", 1, 500 - i * 20, 400, 10 + i * 16), "pass");
    assert.equal(g.ev("move", 2, 700 + i * 20, 400, 10 + i * 16), "pass");
  }
  g.ev("up", 1, 300, 400, 200);
  g.ev("up", 2, 900, 400, 210);
  g.advance(2000);
  assert.equal(g.count("next") + g.count("prev") + g.count("undo"), 0);
});

test("a slow two-finger pan is a pan, not a swipe", () => {
  const g = setup();
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 600, 400, 5);
  for (let i = 1; i <= 30; i++) {
    g.ev("move", 1, 500 - i * 8, 400, 5 + i * 33);
    g.ev("move", 2, 600 - i * 8, 400, 5 + i * 33);
  }
  g.ev("up", 1, 260, 400, 1100);
  g.ev("up", 2, 360, 400, 1100);
  assert.equal(g.count("next") + g.count("prev"), 0);
});

test("two-finger swipe left: next; the engine's pan is undone", () => {
  const g = setup();
  g.ev("down", 1, 900, 400, 0);
  g.ev("down", 2, 900, 520, 8);
  let v: Verdict = "pass";
  for (let i = 1; i <= 10; i++) {
    g.pan(i * 3, 0); // the engine pans while it still has the fingers
    v = g.ev("move", 1, 900 - i * 30, 400 + i, 8 + i * 16);
    v = g.ev("move", 2, 900 - i * 30, 520 + i, 8 + i * 16);
  }
  assert.equal(v, "consume");
  assert.equal(g.rec.state, "swipe");
  assert.deepEqual(g.calls.filter((c) => c[0] === "cancel").map((c) => c[1]).sort(), [1, 2]);
  assert.deepEqual(g.calls.find((c) => c[0] === "setCamera"), ["setCamera", 0, 0, 1], "camera back where it started");
  assert.equal(g.count("next"), 0, "navigates on release");
  g.ev("up", 1, 600, 410, 200);
  g.ev("up", 2, 600, 530, 205);
  assert.equal(g.count("next"), 1);
  assert.deepEqual(g.fired(), ["swipe"]);
  assert.ok(g.feedback.some((f) => f.kind === "swipe" && f.dir === 1));
});

test("two-finger swipe right: previous; reversing before lifting cancels", () => {
  const g = setup();
  g.ev("down", 1, 300, 400, 0);
  g.ev("down", 2, 300, 500, 0);
  for (let i = 1; i <= 8; i++) {
    g.ev("move", 1, 300 + i * 35, 400, i * 16);
    g.ev("move", 2, 300 + i * 35, 500, i * 16);
  }
  g.ev("up", 1, 580, 400, 150);
  g.ev("up", 2, 580, 500, 150);
  assert.equal(g.count("prev"), 1);

  const h = setup();
  h.ev("down", 1, 300, 400, 0);
  h.ev("down", 2, 300, 500, 0);
  for (let i = 1; i <= 8; i++) {
    h.ev("move", 1, 300 + i * 35, 400, i * 16);
    h.ev("move", 2, 300 + i * 35, 500, i * 16);
  }
  for (let i = 1; i <= 8; i++) {
    h.ev("move", 1, 580 - i * 35, 400, 150 + i * 16);
    h.ev("move", 2, 580 - i * 35, 500, 150 + i * 16);
  }
  h.ev("up", 1, 300, 400, 300);
  h.ev("up", 2, 300, 500, 300);
  assert.equal(h.count("prev") + h.count("next"), 0, "changed their mind");
  assert.ok(h.feedback.some((f) => f.kind === "swipe-end" && !f.committed));
});

test("three-finger swipe when set to 3 fingers; 2 fingers then do nothing", () => {
  const g = setup({ config: { swipeFingers: 3 } });
  g.ev("down", 1, 900, 400, 0);
  g.ev("down", 2, 960, 420, 4);
  g.ev("down", 3, 1020, 400, 8);
  for (let i = 1; i <= 10; i++) for (const [id, x, y] of [[1, 900, 400], [2, 960, 420], [3, 1020, 400]]) g.ev("move", id, x - i * 30, y, 8 + i * 16);
  for (const id of [1, 2, 3]) g.ev("up", id, 0, 0, 200);
  assert.equal(g.count("next"), 1);
  assert.equal(g.count("erase"), 0, "a straight fast swipe is not a rub");

  const h = setup({ config: { swipeFingers: 3 } });
  h.ev("down", 1, 900, 400, 0);
  h.ev("down", 2, 900, 520, 0);
  for (let i = 1; i <= 10; i++) { h.ev("move", 1, 900 - i * 30, 400, i * 16); h.ev("move", 2, 900 - i * 30, 520, i * 16); }
  h.ev("up", 1, 0, 0, 200);
  h.ev("up", 2, 0, 0, 200);
  assert.equal(h.count("next"), 0);
});

test("swipes can be turned off", () => {
  const g = setup({ config: { swipe: false } });
  g.ev("down", 1, 900, 400, 0);
  g.ev("down", 2, 900, 520, 0);
  for (let i = 1; i <= 10; i++) { g.ev("move", 1, 900 - i * 30, 400, i * 16); g.ev("move", 2, 900 - i * 30, 520, i * 16); }
  g.ev("up", 1, 0, 0, 200);
  g.ev("up", 2, 0, 0, 200);
  assert.equal(g.count("next"), 0);
});

test("no navigation while the pen is drawing", () => {
  const g = setup();
  g.ev("down", 9, 200, 200, 0, 0, "pen");
  g.ev("down", 1, 900, 400, 10);
  g.ev("down", 2, 900, 520, 12);
  for (let i = 1; i <= 10; i++) {
    assert.equal(g.ev("move", 1, 900 - i * 30, 400, 12 + i * 16), "pass");
    g.ev("move", 2, 900 - i * 30, 520, 12 + i * 16);
  }
  g.ev("up", 1, 0, 0, 200);
  g.ev("up", 2, 0, 0, 200);
  g.ev("up", 9, 200, 200, 210, 0, "pen");
  assert.equal(g.count("next") + g.count("cancel"), 0);
});

test("a pen landing during a swipe cancels it", () => {
  const g = setup();
  g.ev("down", 1, 900, 400, 0);
  g.ev("down", 2, 900, 520, 0);
  for (let i = 1; i <= 8; i++) { g.ev("move", 1, 900 - i * 30, 400, i * 16); g.ev("move", 2, 900 - i * 30, 520, i * 16); }
  assert.equal(g.rec.state, "swipe");
  g.ev("down", 9, 200, 200, 140, 0, "pen");
  g.ev("up", 1, 0, 0, 200);
  g.ev("up", 2, 0, 0, 200);
  assert.equal(g.count("next"), 0);
});

test("the pen wins over a palm erase", () => {
  const g = setup();
  g.ev("down", 1, 500, 400, 0, 90);
  for (const p of circle(500, 400, 40, 8, 0)) g.ev("move", 1, p.x, p.y, p.t, 90);
  const before = g.count("erase");
  assert.ok(before > 0);
  assert.equal(g.ev("down", 9, 100, 100, 200, 0, "pen"), "pass", "the pen goes to the engine");
  assert.equal(g.count("eraseEnd"), 1, "the palm erase is committed at once");
  for (const p of circle(500, 400, 40, 8, 200)) assert.equal(g.ev("move", 1, p.x, p.y, p.t, 90), "consume", "the hand neither erases nor pans");
  assert.equal(g.count("erase"), before);
  g.ev("up", 1, 500, 400, 400);
  assert.equal(g.count("eraseEnd"), 1);
});

test("palm rejection: a palm-sized contact while writing is ignored, not an eraser", () => {
  const g = setup();
  g.ev("down", 9, 100, 100, 0, 0, "pen");
  assert.equal(g.ev("down", 1, 300, 500, 20, 90), "consume");
  for (const p of circle(300, 500, 30, 10, 20)) assert.equal(g.ev("move", 1, p.x, p.y, p.t, 90), "consume");
  g.ev("up", 1, 300, 500, 300);
  g.ev("up", 9, 100, 100, 320, 0, "pen");
  assert.equal(g.count("erase"), 0);
  // Right after the pen lifts the writing hand is still around.
  assert.equal(g.ev("down", 2, 300, 500, 400, 90), "consume");
  g.ev("up", 2, 300, 500, 450);
  assert.equal(g.count("erase") + g.count("eraseEnd"), 0);
});

test("hand cluster: 3 touches close together that rub erase (no contact size)", () => {
  const g = setup();
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 550, 420, 6);
  g.ev("down", 3, 520, 460, 12);
  const offs = [[0, 0], [50, 20], [20, 60]];
  let v: Verdict = "pass";
  for (const p of circle(500, 400, 30, 20, 12)) {
    for (let k = 0; k < 3; k++) v = g.ev("move", k + 1, p.x + offs[k][0] - 30, p.y + offs[k][1], p.t);
  }
  assert.equal(v, "consume");
  assert.equal(g.rec.state, "palm");
  assert.equal(g.count("cancel"), 3, "all three touches are taken back from the engine");
  assert.ok(g.count("erase") > 5);
  const r = g.calls.filter((c) => c[0] === "erase").map((c) => c[5] as number);
  assert.ok(Math.max(...r) >= 44, "the eraser covers the hand");
  for (const id of [1, 2, 3]) g.ev("up", id, 0, 0, 500);
  assert.equal(g.count("eraseEnd"), 1);
});

test("a palm seen as two touches (size 0 or 1) that rubs back and forth erases", () => {
  for (const size of [0, 1]) {
    const g = setup();
    g.ev("down", 1, 500, 400, 0, size);
    g.ev("down", 2, 560, 410, 4, size);
    let v: Verdict = "pass";
    // Short strokes back and forth: a rub, not a swipe.
    const xs = [520, 540, 560, 540, 520, 500, 520, 540, 560, 540, 520, 500, 520, 540];
    xs.forEach((x, i) => {
      v = g.ev("move", 1, x, 400, 4 + (i + 1) * 30, size);
      v = g.ev("move", 2, x + 60, 410, 4 + (i + 1) * 30, size);
    });
    assert.equal(v, "consume", `size ${size}`);
    assert.equal(g.rec.state, "palm");
    assert.equal(g.count("cancel"), 2, "both touches are taken back from the engine");
    assert.ok(g.count("erase") > 0);
    g.ev("up", 1, 0, 0, 600);
    g.ev("up", 2, 0, 0, 600);
    assert.equal(g.count("eraseEnd"), 1);
    assert.equal(g.count("next") + g.count("prev"), 0);
  }
});

test("two fingers far apart moving back and forth are not a palm", () => {
  const g = setup();
  g.ev("down", 1, 300, 400, 0);
  g.ev("down", 2, 700, 400, 4);
  const xs = [320, 340, 360, 340, 320, 300, 320, 340, 360, 340, 320];
  xs.forEach((x, i) => {
    g.ev("move", 1, x, 400, 4 + (i + 1) * 30);
    g.ev("move", 2, x + 400, 400, 4 + (i + 1) * 30);
  });
  assert.notEqual(g.rec.state, "palm");
  assert.equal(g.count("erase"), 0);
});

test("a finger with a large contact size is still a finger; a palm is much larger", () => {
  const g = setup();
  // A board that reports a finger as 24 px draws with it.
  assert.equal(g.ev("down", 1, 300, 300, 0, 24), "pass");
  for (let i = 1; i <= 10; i++) assert.equal(g.ev("move", 1, 300 + i * 10, 300, i * 16, 24), "pass");
  g.ev("up", 1, 400, 300, 200);
  // …and a 140 px palm erases.
  assert.equal(g.ev("down", 2, 600, 400, 1000, 140), "consume");
  assert.equal(g.rec.state, "palm");
});

test("hand cluster can be turned off; touches spread wide are not a hand", () => {
  const g = setup({ config: { handCluster: false } });
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 550, 420, 6);
  g.ev("down", 3, 520, 460, 12);
  for (const p of circle(500, 400, 30, 20, 12)) for (const id of [1, 2, 3]) g.ev("move", id, p.x, p.y, p.t);
  assert.equal(g.count("erase"), 0);

  const h = setup();
  h.ev("down", 1, 100, 400, 0);
  h.ev("down", 2, 600, 420, 6);
  h.ev("down", 3, 1100, 460, 12);
  for (const p of circle(0, 0, 30, 20, 12)) for (const [id, x] of [[1, 100], [2, 600], [3, 1100]]) h.ev("move", id, x + p.x, 400 + p.y, p.t);
  assert.equal(h.count("erase"), 0);
});

test("thumb scrub: one touch rubbing fast erases when fingers don't draw", () => {
  const g = setup({ role: "pan" });
  g.ev("down", 1, 400, 400, 0);
  let v: Verdict = "pass";
  for (let i = 1; i <= 24; i++) v = g.ev("move", 1, 400 + (i % 2 ? 50 : -10), 400 + (i % 4 < 2 ? 0 : 30), i * 20);
  assert.equal(v, "consume");
  assert.equal(g.rec.state, "palm");
  assert.equal(g.count("cancel"), 1);
  g.ev("up", 1, 400, 400, 600);
  assert.equal(g.count("eraseEnd"), 1);
});

test("Teach: a one-finger flick changes the slide when fingers don't draw", () => {
  const g = setup({ mode: "teach", role: "pan" });
  g.ev("down", 1, 900, 500, 0);
  for (let i = 1; i <= 10; i++) g.ev("move", 1, 900 - i * 35, 500 + i, i * 16);
  g.ev("up", 1, 550, 510, 170);
  assert.equal(g.count("next"), 1);
  assert.deepEqual(g.fired(), ["flick"]);

  for (const [mode, role] of [["prepare", "pan"], ["teach", "draw"], ["teach", "select"]] as const) {
    const h = setup({ mode, role });
    h.ev("down", 1, 900, 500, 0);
    for (let i = 1; i <= 10; i++) h.ev("move", 1, 900 - i * 35, 500, i * 16);
    h.ev("up", 1, 550, 500, 170);
    assert.equal(h.count("next"), 0, `${mode}/${role}: one finger never flicks`);
  }
  const off = setup({ mode: "teach", role: "pan", config: { flick: false } });
  off.ev("down", 1, 900, 500, 0);
  for (let i = 1; i <= 10; i++) off.ev("move", 1, 900 - i * 35, 500, i * 16);
  off.ev("up", 1, 550, 500, 170);
  assert.equal(off.count("next"), 0);
});

test("a steep flick is not a swipe (angle)", () => {
  const g = setup({ mode: "teach", role: "pan" });
  g.ev("down", 1, 900, 200, 0);
  for (let i = 1; i <= 10; i++) g.ev("move", 1, 900 - i * 30, 200 + i * 30, i * 16);
  g.ev("up", 1, 600, 500, 170);
  assert.equal(g.count("next"), 0);
});

test("two-finger tap: undo (after the double-tap window)", () => {
  const g = setup();
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 600, 400, 30);
  g.ev("move", 1, 502, 401, 60);
  g.ev("up", 1, 502, 401, 120);
  g.ev("up", 2, 600, 400, 130);
  assert.equal(g.count("undo"), 0, "waits to see whether a second tap follows");
  g.advance(130 + thresholds(g.config).doubleTapMs + 1);
  assert.equal(g.count("undo"), 1);
  assert.deepEqual(g.fired(), ["tapUndo"]);
});

test("two-finger double-tap: fit, without undoing", () => {
  const g = setup();
  for (const t0 of [0, 220]) {
    g.ev("down", 1, 500, 400, t0);
    g.ev("down", 2, 600, 400, t0 + 20);
    g.ev("up", 1, 500, 400, t0 + 90);
    g.ev("up", 2, 600, 400, t0 + 100);
  }
  g.advance(2000);
  assert.equal(g.count("fit"), 1);
  assert.equal(g.count("undo"), 0);
});

test("with double-tap off, a two-finger tap undoes at once", () => {
  const g = setup({ config: { doubleTapFit: false } });
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 600, 400, 20);
  g.ev("up", 1, 500, 400, 90);
  g.ev("up", 2, 600, 400, 100);
  assert.equal(g.count("undo"), 1);
});

test("three-finger tap: redo; slow or moving taps do nothing", () => {
  const g = setup();
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 560, 380, 20);
  g.ev("down", 3, 620, 400, 40);
  for (const id of [1, 2, 3]) g.ev("up", id, 0 + 500 + (id - 1) * 60, 400, 150);
  assert.equal(g.count("redo"), 1);

  const slow = setup();
  slow.ev("down", 1, 500, 400, 0);
  slow.ev("down", 2, 600, 400, 20);
  slow.ev("up", 1, 500, 400, 700);
  slow.ev("up", 2, 600, 400, 700);
  slow.advance(3000);
  assert.equal(slow.count("undo"), 0, "a held two-finger touch is not a tap");

  const staggered = setup();
  staggered.ev("down", 1, 500, 400, 0);
  staggered.ev("up", 1, 500, 400, 60);
  staggered.ev("down", 2, 600, 400, 80);
  staggered.ev("up", 2, 600, 400, 140);
  staggered.advance(3000);
  assert.equal(staggered.count("undo"), 0, "two one-finger taps are not a two-finger tap");
});

test("taps never undo in the student view", () => {
  const g = setup({ canEdit: false, role: "pan", mode: "view" });
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 600, 400, 20);
  g.ev("up", 1, 500, 400, 90);
  g.ev("up", 2, 600, 400, 100);
  g.advance(3000);
  assert.equal(g.count("undo"), 0);
});

test("two-finger long-press summons the dock at that spot", () => {
  const g = setup();
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 600, 400, 20);
  g.ev("move", 1, 503, 402, 300);
  g.advance(20 + thresholds(g.config).longPressMs + 1);
  assert.deepEqual(g.calls.find((c) => c[0] === "dock"), ["dock", 551.5, 401]);
  assert.equal(g.count("cancel"), 2);
  assert.equal(g.ev("move", 1, 520, 420, 800), "consume", "the rest of the touch is ours");
  g.ev("up", 1, 520, 420, 900);
  g.ev("up", 2, 600, 400, 900);
  g.advance(3000);
  assert.equal(g.count("undo"), 0);

  const moved = setup();
  moved.ev("down", 1, 500, 400, 0);
  moved.ev("down", 2, 600, 400, 20);
  moved.ev("move", 1, 560, 420, 200);
  moved.advance(2000);
  assert.equal(moved.count("dock"), 0, "a pinch that started is not a long-press");
});

test("a board that reports one size for every touch never turns fingers into palms", () => {
  const g = setup();
  // Four ordinary finger strokes teach it what a finger looks like here…
  for (let k = 0; k < 4; k++) {
    const t0 = k * 1000;
    g.ev("down", 1, 100, 100, t0, 48);
    g.ev("move", 1, 200, 100, t0 + 50, 48);
    g.ev("up", 1, 200, 100, t0 + 100);
  }
  assert.equal(g.ev("down", 1, 100, 100, 5000, 48), "pass", "same size as a finger: a finger");
  g.ev("up", 1, 100, 100, 5100);
  assert.equal(g.ev("down", 1, 100, 100, 6000, 110), "consume", "much bigger: a palm");
});

test("calibration says the board does not report size: size detection is off", () => {
  const g = setup({ config: { calibration: { finger: 0, palm: 0, contacts: 4, spread: 60, reportsSize: false, at: 0 } } });
  assert.equal(g.ev("down", 1, 100, 100, 0, 90), "pass");
});

test("no palm erase in the student view", () => {
  const g = setup({ canEdit: false, mode: "view", role: "pan" });
  assert.equal(g.ev("down", 1, 500, 400, 0, 90), "pass");
  for (const p of circle(500, 400, 40, 10, 0)) g.ev("move", 1, p.x, p.y, p.t, 90);
  assert.equal(g.count("erase"), 0);
});

test("calibrate(): picks a threshold from finger and palm sizes", () => {
  const a = calibrate({ size: 16 }, { size: 96, contacts: 1, spread: 0 }, 1);
  assert.equal(a.reportsSize, true);
  assert.ok(a.patch.palmSize! > 20 && a.patch.palmSize! < 77, `threshold ${a.patch.palmSize}`);
  assert.match(a.message, /reports touch size/);

  const b = calibrate({ size: 1 }, { size: 1, contacts: 4, spread: 70 }, 1);
  assert.equal(b.reportsSize, false);
  assert.match(b.message, /does not report touch size, using hand-cluster detection/);
  assert.equal(b.patch.handCluster, true);
  assert.equal(b.patch.calibration?.spread, 70);

  const c = calibrate({ size: 30 }, { size: 32, contacts: 1, spread: 0 }, 1);
  assert.equal(c.reportsSize, false, "a constant size is not a real size");
  assert.equal(c.patch.thumbScrub, true);
});

test("sanitizeGestures keeps valid values only", () => {
  const s = sanitizeGestures({ palmErase: false, palmSize: 9999, swipeFingers: 4, flick: "yes", eraserScale: 1.5, junk: 1, calibration: { finger: "x" } });
  assert.deepEqual(s, { palmErase: false, palmSize: 200, eraserScale: 1.5 });
  assert.deepEqual(sanitizeGestures(null), {});
  assert.equal(resolveGestures({ swipeFingers: 3 }).swipeFingers, 3);
  assert.equal(resolveGestures("nope").palmErase, true);
});

test("sensitivity: eager swipes need less distance and speed than strict ones", () => {
  const strict = thresholds({ ...DEFAULT_GESTURES, swipeSensitivity: 0 });
  const eager = thresholds({ ...DEFAULT_GESTURES, swipeSensitivity: 1 });
  assert.ok(eager.swipeDistance < strict.swipeDistance && eager.swipeVelocity < strict.swipeVelocity);
});

// ------------------------------------------------------------------ smartboard thumb / palm duster
//
// Sizes as a Windows smartboard reports them (PointerEvent width/height, CSS
// px). A 65" panel at 1080p (or 4K at 200 % scaling) is about 1.33 CSS px per
// mm; 4K at 150 % about 1.78. A fingertip is 10–15 mm (13–27 px), a thumb
// pressed flat 18–25 mm (24–44 px), a palm 80+ mm (100+ px). IR frames that
// don't measure contacts report width = height = 1.

/** A thumb rubbing back and forth like a duster: ±`amp` px along x, 60 ms per stroke. */
function rub(cx: number, cy: number, amp: number, strokes: number, t0: number) {
  const out: { x: number; y: number; t: number }[] = [];
  for (let s = 0; s < strokes; s++) {
    const from = s % 2 ? amp : -amp, to = -from;
    for (let k = 1; k <= 4; k++) out.push({ x: cx + from + ((to - from) * k) / 4, y: cy + s * 3, t: t0 + s * 60 + k * 15 });
  }
  return out;
}

test("smartboard: a thumb (≈22 mm, 29 px) rubbing erases while fingers draw", () => {
  const g = setup({ role: "draw" });
  g.ev("down", 1, 600, 400, 0, 29);
  let v: Verdict = "pass";
  for (const p of rub(600, 400, 40, 8, 0)) v = g.ev("move", 1, p.x, p.y, p.t, 29);
  assert.equal(v, "consume", "the thumb is a duster, not a pen");
  assert.equal(g.rec.state, "palm");
  assert.equal(g.count("cancel"), 1, "the ink it began is taken back");
  assert.ok(g.count("erase") > 3, "it erases where it rubbed");
  g.ev("up", 1, 600, 420, 600);
  assert.equal(g.count("eraseEnd"), 1, "one rub, one undo step");
});

test("smartboard: a thumb at 4K / 150 % (≈22 mm, 40 px) draws like a finger until it rubs", () => {
  const g = setup({ role: "draw" });
  // A few strokes with a finger (16 px) teach it this board's finger.
  for (let k = 0; k < 3; k++) {
    g.ev("down", 1, 100, 100 + k * 50, k * 1000, 16);
    g.ev("move", 1, 300, 100 + k * 50, k * 1000 + 100, 16);
    g.ev("up", 1, 300, 100 + k * 50, k * 1000 + 200);
  }
  // A thumb is not a fist: a line drawn with it is ink (it is also the thumb of a grab).
  assert.equal(g.ev("down", 2, 600, 400, 5000, 40), "pass");
  for (let i = 1; i <= 6; i++) assert.equal(g.ev("move", 2, 600 + i * 12, 400, 5000 + i * 16, 40), "pass");
  g.ev("up", 2, 672, 400, 5200);
  assert.equal(g.count("erase"), 0);
  // Rubbed back and forth, it is the duster.
  g.ev("down", 3, 600, 400, 6000, 40);
  let v: Verdict = "pass";
  for (const p of rub(600, 400, 40, 8, 6000)) v = g.ev("move", 3, p.x, p.y, p.t, 40);
  assert.equal(v, "consume");
  assert.equal(g.rec.state, "palm");
  assert.ok(g.count("erase") > 3);
});

test("smartboard: a palm shows the duster at touch-down, sized to the contact", () => {
  const g = setup({ role: "draw" });
  assert.equal(g.ev("down", 1, 500, 500, 0, 110), "consume");
  const f = g.feedback[0];
  assert.ok(f && f.kind === "palm", "feedback on touch-down, before any movement");
  if (f.kind === "palm") assert.ok(f.r >= 45 && f.r <= 70, `duster radius follows the palm: ${f.r}`);
  g.ev("up", 1, 500, 500, 300);
  assert.ok(g.feedback.some((x) => x.kind === "palm-end"), "and goes when the hand lifts");
});

test("smartboard: fingers (13–24 px) tapping, panning and writing zigzags never erase", () => {
  for (const size of [13, 18, 24]) {
    for (const role of ["draw", "pan"] as const) {
      const g = setup({ role });
      // A tap…
      assert.equal(g.ev("down", 1, 300, 300, 0, size), "pass");
      g.ev("up", 1, 301, 300, 80);
      // …a "W" written fast (3 reversals; when fingers pan, a fast zigzag is
      // the one-touch rub on purpose: "Fast rub with one touch")…
      if (role === "draw") {
        g.ev("down", 1, 300, 300, 1000, size);
        const w = [[320, 360], [340, 300], [360, 360], [380, 300]];
        w.forEach(([x, y], i) => assert.equal(g.ev("move", 1, x, y, 1000 + (i + 1) * 40, size), "pass", `W, size ${size}`));
        g.ev("up", 1, 380, 300, 1300);
      }
      // …a long pan.
      g.ev("down", 1, 300, 300, 2000, size);
      for (let i = 1; i <= 20; i++) assert.equal(g.ev("move", 1, 300 + i * 15, 300 + i * 4, 2000 + i * 16, size), "pass");
      g.ev("up", 1, 600, 380, 2400);
      assert.equal(g.count("erase"), 0, `size ${size}, fingers ${role}`);
    }
  }
});

test("smartboard: a passive pen seen as a tiny touch doesn't make a big fingertip erase", () => {
  const g = setup({ role: "draw" });
  // Writing with the board's stylus: 5 px contacts, learned as "fingers".
  for (let k = 0; k < 4; k++) {
    g.ev("down", 1, 100, 100 + k * 40, k * 500, 5);
    g.ev("move", 1, 300, 100 + k * 40, k * 500 + 100, 5);
    g.ev("up", 1, 300, 100 + k * 40, k * 500 + 200);
  }
  // A fingertip pressed flat (27 px) draws a line: ink.
  g.ev("down", 2, 200, 500, 5000, 27);
  for (let i = 1; i <= 15; i++) assert.equal(g.ev("move", 2, 200 + i * 20, 500, 5000 + i * 16, 27), "pass");
  g.ev("up", 2, 500, 500, 5300);
  assert.equal(g.count("erase"), 0);
  // A thumb (30 px) that rubs: the duster.
  g.ev("down", 3, 600, 400, 6000, 30);
  for (const p of rub(600, 400, 40, 6, 6000)) g.ev("move", 3, p.x, p.y, p.t, 30);
  assert.equal(g.rec.state, "palm");
});

test("IR frame that reports no size (width 1): a palm as 3 touches erases; one touch rubbing erases when fingers pan", () => {
  const g = setup({ role: "draw" });
  g.ev("down", 1, 500, 400, 0, 1);
  g.ev("down", 2, 540, 420, 5, 1);
  g.ev("down", 3, 520, 450, 10, 1);
  for (const p of circle(500, 400, 30, 16, 10)) for (const [id, dx, dy] of [[1, 0, 0], [2, 40, 20], [3, 20, 50]]) g.ev("move", id, p.x + dx, p.y + dy, p.t, 1);
  assert.equal(g.rec.state, "palm");
  assert.ok(g.count("erase") > 0);

  const pan = setup({ role: "pan", mode: "teach" });
  pan.ev("down", 1, 600, 400, 0, 1);
  for (const p of rub(600, 400, 50, 10, 0)) pan.ev("move", 1, p.x, p.y, p.t, 1);
  assert.equal(pan.rec.state, "palm", "one touch rubbing in Teach (fingers pan) erases");
});

test("Teach: a thumb rubbing erases after writing with a pen (fingers pan)", () => {
  const g = setup({ role: "pan", mode: "teach" });
  g.ev("down", 9, 100, 100, 0, 0, "pen");
  g.ev("up", 9, 200, 100, 300, 0, "pen");
  g.ev("down", 1, 600, 400, 2000, 30);
  for (const p of rub(600, 400, 40, 8, 2000)) g.ev("move", 1, p.x, p.y, p.t, 30);
  assert.equal(g.rec.state, "palm");
  assert.ok(g.count("erase") > 0);
});

test("a thumb that lands just after the pen lifts, then rubs, erases once the writing pause is over", () => {
  const g = setup({ role: "pan" });
  g.ev("down", 9, 100, 100, 0, 0, "pen");
  g.ev("up", 9, 200, 100, 300, 0, "pen");
  // 150 ms after the pen: could be the writing hand, so it is held back…
  assert.equal(g.ev("down", 1, 600, 400, 450, 34), "consume");
  g.ev("move", 1, 604, 401, 500, 34);
  assert.equal(g.count("erase"), 0, "no erase while it may be the writing hand");
  // …but a deliberate rub afterwards is the duster.
  for (const p of rub(600, 400, 40, 10, 900)) g.ev("move", 1, p.x, p.y, p.t, 34);
  assert.equal(g.rec.state, "palm");
  assert.ok(g.count("erase") > 0);
});

test("a pen whose pointerup never arrived does not switch the duster off for good", () => {
  const g = setup();
  g.ev("down", 9, 100, 100, 0, 0, "pen"); // its up went to a menu outside the board
  assert.equal(g.ev("down", 1, 500, 500, 10_000, 110), "consume");
  assert.equal(g.rec.state, "palm", "ten seconds later a palm erases again");
});

test("calibrate(): a measured thumb sets the threshold between finger and thumb", () => {
  const r = calibrate({ size: 16 }, { size: 110, contacts: 1, spread: 0 }, 1, { size: 32 });
  assert.equal(r.reportsSize, true);
  assert.ok(r.patch.palmSize! > 16 && r.patch.palmSize! < 32, `threshold ${r.patch.palmSize}`);
  assert.equal(r.patch.calibration?.thumb, 32);
  assert.match(r.message, /thumb/);
  // Without a thumb reading the threshold still sits well under a thumb.
  const n = calibrate({ size: 16 }, { size: 110, contacts: 1, spread: 0 }, 1);
  assert.ok(n.patch.palmSize! <= 28, `threshold ${n.patch.palmSize}`);
  // A thumb the board can't tell from a finger: say so.
  const same = calibrate({ size: 20 }, { size: 110, contacts: 1, spread: 0 }, 1, { size: 22 });
  assert.match(same.message, /palm/);
});

test("migrateGestures: the old 40 px default and old calibrations no longer shut the thumb out", () => {
  assert.equal(migrateGestures({ palmSize: 40, swipe: false }).palmSize, undefined, "the stored old default goes");
  assert.equal(migrateGestures({ palmSize: 60 }).palmSize, 60, "a size the teacher chose stays");
  assert.equal(migrateGestures({ palmSize: 40, v: 2 }).palmSize, 40, "40 chosen after the update stays");
  const old = { palmSize: 38, calibration: { finger: 16, palm: 96, contacts: 1, spread: 0, reportsSize: true, at: 1 } };
  const m = migrateGestures(old) as { palmSize: number };
  assert.ok(m.palmSize <= 28, `an old finger+palm calibration is recomputed for thumbs: ${m.palmSize}`);
});

// ------------------------------------------------------------------ finger vs grab vs duster
//
// What a contact is: one finger writes, fingers that pinch or grab move the
// board, a fist / bunched fingers / a palm is the duster.

/** A spread hand: five fingertips, up to 133 px from their centre. */
const HAND = [[400, 400], [460, 340], [530, 320], [600, 340], [650, 420]];
/** Bunched fingertips (the front of a fist): within 43 px of their centre. */
const BUNCH = [[500, 400], [530, 380], [560, 385], [585, 400], [540, 430]];

test("classifier: one finger writes, also when it rubs back and forth", () => {
  for (const size of [0, 16]) {
    const g = setup({ role: "draw" });
    assert.equal(g.ev("down", 1, 600, 400, 0, size), "pass");
    for (const p of rub(600, 400, 40, 8, 0)) assert.equal(g.ev("move", 1, p.x, p.y, p.t, size), "pass", `size ${size}`);
    assert.equal(g.ev("up", 1, 600, 420, 600), "pass");
    assert.equal(g.count("erase") + g.count("cancel"), 0, `size ${size}`);
  }
});

test("classifier: two fingers that pinch in and out never erase (also a thumb and a finger)", () => {
  // [finger size, thumb size]; `amp`: how far each moves out and back.
  for (const [fs, ts] of [[0, 0], [16, 40]]) {
    for (const amp of [30, 100]) {
      const g = setup({ role: "draw" });
      g.ev("down", 1, 500, 400, 0, fs);
      g.ev("down", 2, 560, 440, 4, ts);
      let t = 4;
      for (let stroke = 0; stroke < 6; stroke++) {
        for (let d = 10; d <= amp; d += 10) {
          const off = stroke % 2 ? amp - d : d;
          t += 16;
          assert.equal(g.ev("move", 1, 500 - off, 400, t, fs), "pass");
          assert.equal(g.ev("move", 2, 560 + off, 440, t, ts), "pass");
        }
      }
      g.ev("up", 1, 500, 400, t + 20);
      g.ev("up", 2, 560, 440, t + 20);
      assert.equal(g.count("erase") + g.count("cancel"), 0, `sizes ${fs}/${ts}, ±${amp} px`);
    }
  }
});

test("classifier: a spread hand that drags, or grabs and then moves, never erases", () => {
  // Dragged straight: a pan.
  const drag = setup({ role: "draw" });
  HAND.forEach(([x, y], k) => drag.ev("down", k + 1, x, y, k * 3));
  for (let i = 1; i <= 20; i++) HAND.forEach(([x, y], k) => assert.equal(drag.ev("move", k + 1, x + i * 10, y, 12 + i * 16), "pass"));
  assert.equal(drag.count("erase") + drag.count("cancel"), 0);

  // Fingers close (a grab) until they are as bunched as a fist, then the hand
  // moves away and back: still a grab until it lifts.
  const grab = setup({ role: "draw" });
  HAND.forEach(([x, y], k) => grab.ev("down", k + 1, x, y, k * 3));
  const cx = 528, cy = 364;
  let t = 12;
  for (let i = 1; i <= 6; i++) {
    t += 16;
    HAND.forEach(([x, y], k) => grab.ev("move", k + 1, cx + (x - cx) * (1 - i / 10), cy + (y - cy) * (1 - i / 10), t));
  }
  const closed = HAND.map(([x, y]) => [cx + (x - cx) * 0.4, cy + (y - cy) * 0.4]);
  for (const dx of [20, 40, 60, 80, 60, 40, 20, 0, 20, 40, 60, 80, 60, 40, 20, 0]) {
    t += 16;
    closed.forEach(([x, y], k) => assert.equal(grab.ev("move", k + 1, x + dx, y, t), "pass"));
  }
  assert.notEqual(grab.rec.state, "palm");
  assert.equal(grab.count("erase") + grab.count("cancel"), 0);
});

test("classifier: bunched fingers wiped across the board are the duster (no contact size)", () => {
  const g = setup({ role: "draw" });
  BUNCH.forEach(([x, y], k) => assert.equal(g.ev("down", k + 1, x, y, k * 3), "pass"));
  let v: Verdict = "pass";
  for (let i = 1; i <= 6; i++) BUNCH.forEach(([x, y], k) => { v = g.ev("move", k + 1, x + i * 10, y, 12 + i * 16); });
  assert.equal(v, "consume");
  assert.equal(g.rec.state, "palm");
  assert.equal(g.count("cancel"), 5, "the ink or pan the fingers began is taken back");
  assert.ok(g.count("erase") > 0, "a straight wipe erases: no rubbing needed");
  BUNCH.forEach((_, k) => g.ev("up", k + 1, 0, 0, 200));
  assert.equal(g.count("eraseEnd"), 1, "one wipe, one undo step");
});

test("classifier: the front of a fist (60 px) is the duster at touch-down; a thumb (40 px) is not", () => {
  const fist = setup({ role: "draw" });
  assert.equal(fist.ev("down", 1, 500, 400, 0, 60), "consume");
  assert.equal(fist.rec.state, "palm");
  for (let i = 1; i <= 6; i++) fist.ev("move", 1, 500 + i * 12, 400, i * 16, 60);
  assert.ok(fist.count("erase") > 0);
  fist.ev("up", 1, 572, 400, 200);
  assert.equal(fist.count("eraseEnd"), 1);

  const thumb = setup({ role: "draw" });
  assert.equal(thumb.ev("down", 1, 500, 400, 0, 40), "pass");
});

// ---------------------------------------------------------------------------
// Gestures do what the teacher chose (Settings → Touch, or their AI agent).

test("gesture actions: taps and the swipe do what they are set to; edits never in the student view", () => {
  const tap2 = (g: ReturnType<typeof setup>) => {
    g.ev("down", 1, 500, 400, 0);
    g.ev("down", 2, 600, 400, 20);
    g.ev("up", 1, 500, 400, 90);
    g.ev("up", 2, 600, 400, 100);
    g.advance(3000);
  };
  const tap3 = (g: ReturnType<typeof setup>) => {
    g.ev("down", 1, 500, 400, 0);
    g.ev("down", 2, 560, 380, 20);
    g.ev("down", 3, 620, 400, 40);
    for (const id of [1, 2, 3]) g.ev("up", id, 500 + (id - 1) * 60, 400, 150);
  };

  const next = setup({ config: { tap2: "next" } });
  tap2(next);
  assert.equal(next.count("next"), 1);
  assert.equal(next.count("undo"), 0);
  assert.deepEqual(next.fired(), ["tapUndo"]);

  const eraser = setup({ config: { tap3: "eraser" } });
  tap3(eraser);
  assert.equal(eraser.count("eraser"), 1);
  assert.equal(eraser.count("redo"), 0);

  // The student view: a tap may change the slide, never the lesson.
  const view = { canEdit: false, role: "pan", mode: "view" } as const;
  for (const tap of [tap2, tap3]) {
    const locked = setup({ ...view, config: { tap3: "eraser", tap2: "newPage" } });
    tap(locked);
    assert.deepEqual(locked.calls.filter((c) => c[0] === "eraser" || c[0] === "newPage"), []);
    assert.deepEqual(locked.fired(), []);
  }
  const viewNext = setup({ ...view, config: { tap2: "next" } });
  tap2(viewNext);
  assert.equal(viewNext.count("next"), 1);

  // Swipe left with "Undo and redo": undo, not the next slide.
  const swipe = setup({ config: { swipeDoes: "undo" } });
  swipe.ev("down", 1, 900, 400, 0);
  swipe.ev("down", 2, 900, 520, 8);
  for (let i = 1; i <= 10; i++) {
    swipe.pan(i * 3, 0);
    swipe.ev("move", 1, 900 - i * 30, 400 + i, 8 + i * 16);
    swipe.ev("move", 2, 900 - i * 30, 520 + i, 8 + i * 16);
  }
  swipe.ev("up", 1, 600, 410, 200);
  swipe.ev("up", 2, 600, 530, 205);
  assert.equal(swipe.count("undo"), 1);
  assert.equal(swipe.count("next"), 0);

  // A bad stored value keeps the default.
  assert.deepEqual(sanitizeGestures({ tap2: "format-disk", tap3: "fit", swipeDoes: 7 }), { tap3: "fit" });
});

test("big board: a slow, jittery two-finger tap still undoes and the page is put back; an arm-speed swipe changes the slide", () => {
  const g = setup({ config: { doubleTapFit: false } });
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 600, 400, 220); // the second finger lands late
  // The frame's jitter moves both resting fingers every report: far in all, never far from where they landed.
  for (let i = 1; i <= 24; i++) {
    g.ev("move", 1, 500 + (i % 2) * 4, 400 + (i % 3) * 3, 220 + i * 8);
    g.ev("move", 2, 600 - (i % 2) * 4, 400 + (i % 3) * 3, 220 + i * 8);
  }
  g.pan(-6, 3); // what the engine made of it
  g.ev("up", 1, 500, 400, 430);
  g.ev("up", 2, 600, 400, 440);
  assert.equal(g.count("undo"), 1);
  assert.deepEqual(g.calls.find((c) => c[0] === "setCamera"), ["setCamera", 0, 0, 1], "the page is back where it was");

  // A finger that really moves (a pinch starting) is still not a tap.
  const moved = setup({ config: { doubleTapFit: false } });
  moved.ev("down", 1, 500, 400, 0);
  moved.ev("down", 2, 600, 400, 20);
  moved.ev("move", 1, 465, 400, 100);
  moved.ev("up", 1, 465, 400, 200);
  moved.ev("up", 2, 600, 400, 210);
  assert.equal(moved.count("undo"), 0);

  // 0.56 px/ms: an arm across the board.
  const swipe = setup();
  swipe.ev("down", 1, 900, 400, 0);
  swipe.ev("down", 2, 900, 520, 8);
  for (let i = 1; i <= 14; i++) {
    swipe.pan(i * 3, 0);
    swipe.ev("move", 1, 900 - i * 9, 400, 8 + i * 16);
    swipe.ev("move", 2, 900 - i * 9, 520, 8 + i * 16);
  }
  swipe.ev("up", 1, 774, 400, 240);
  swipe.ev("up", 2, 774, 520, 245);
  assert.equal(swipe.count("next"), 1);
});

// Writing tools (pen, shapes, text, magic pen): two fingers neither pan nor
// zoom there, so the side of a fist or a flat hand erases on its first wipe.

test("writing tool: the side of a fist (two touches) wiping once erases", () => {
  const g = setup({ writing: true });
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 540, 410, 6);
  let v: Verdict = "pass";
  for (let i = 1; i <= 8; i++) {
    v = g.ev("move", 1, 500 + i * 15, 400, 6 + i * 20);
    v = g.ev("move", 2, 540 + i * 15, 410, 6 + i * 20);
  }
  assert.equal(v, "consume");
  assert.equal(g.rec.state, "palm");
  assert.ok(g.count("erase") > 0, "erases on the first pass, no rub needed");
  assert.deepEqual(g.calls.filter((c) => c[0] === "cancel").map((c) => c[1]).sort(), [1, 2], "no stray ink left");
});

test("writing tool: a flat hand (four touches) wiping once erases", () => {
  const g = setup({ writing: true });
  const xs = [500, 560, 620, 680];
  xs.forEach((x, k) => g.ev("down", k + 1, x, 400 + k * 10, k * 4));
  for (let i = 1; i <= 6; i++) xs.forEach((x, k) => g.ev("move", k + 1, x, 400 + k * 10 + i * 12, 20 + i * 20));
  assert.equal(g.rec.state, "palm");
  assert.ok(g.count("erase") > 0);
});

test("writing tool: a writing finger with a resting knuckle never erases", () => {
  const g = setup({ writing: true });
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 560, 440, 30);
  for (let i = 1; i <= 15; i++) {
    g.ev("move", 1, 500 + i * 10, 400 + (i % 2) * 12, 30 + i * 16);
    g.ev("move", 2, 560 + (i % 2), 440, 30 + i * 16);
  }
  assert.notEqual(g.rec.state, "palm");
  assert.equal(g.count("erase"), 0);
});

test("writing tool: a thumb-wide touch wiping once erases; a finger writes", () => {
  const g = setup({ writing: true });
  g.ev("down", 1, 500, 400, 0, 40);
  for (let i = 1; i <= 4; i++) g.ev("move", 1, 500 + i * 10, 400, i * 16, 40);
  assert.equal(g.rec.state, "palm");
  const f = setup({ writing: true });
  f.ev("down", 1, 500, 400, 0, 16);
  for (let i = 1; i <= 10; i++) assert.equal(f.ev("move", 1, 500 + i * 10, 400, i * 16, 16), "pass");
  assert.equal(f.count("erase"), 0);
});

test("Hand tool: two fingers together still pan, never erase", () => {
  const g = setup({ writing: false });
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 540, 410, 6);
  for (let i = 1; i <= 8; i++) {
    g.ev("move", 1, 500 + i * 15, 400, 6 + i * 20);
    g.ev("move", 2, 540 + i * 15, 410, 6 + i * 20);
  }
  assert.equal(g.count("erase"), 0);
});

// Boards that send a fist as a pen (seen on an IR frame under Windows: the
// fist left thin ink, and the calibration saw no touch at all).

/** A pen event; `eraser` is its eraser end (button 5, buttons 32). */
const penEv = (g: ReturnType<typeof setup>, kind: "down" | "move" | "up", x: number, t: number, o: { eraser?: boolean; size?: number; id?: number } = {}) => {
  g.advance(t);
  return g.rec.handle(kind, { id: o.id ?? 9, type: "pen", x, y: 400, t, w: o.size ?? 1, h: o.size ?? 1, board: true, eraser: o.eraser });
};
const penCal = (penHand: object) => resolveGestures({ calibration: { finger: 0, palm: 0, contacts: 1, penHand } });

test("a fist sent as a pen's eraser end is the duster, with no calibration, also with palm erase off", () => {
  for (const palmErase of [true, false]) {
    const g = setup({ writing: true, config: { palmErase } });
    assert.equal(penEv(g, "down", 500, 0, { eraser: true }), "consume");
    for (let i = 1; i <= 10; i++) assert.equal(penEv(g, "move", 500 + i * 20, i * 16, { eraser: true }), "consume");
    assert.ok(g.count("erase") > 5);
    assert.ok(g.calls.filter((c) => c[0] === "erase").every((c) => (c[5] as number) >= 44), "a duster's width");
    assert.equal(penEv(g, "up", 700, 200), "consume");
    assert.equal(g.count("eraseEnd"), 1, "one undo step");
    assert.equal(g.rec.tracking(9), false);
    // The next press of the same pointer id is an ordinary pen again.
    assert.equal(penEv(g, "down", 300, 900), "pass");
  }
});

test("a fist whose eraser flag comes a moment late: its ink is dropped, then it erases", () => {
  const g = setup({ writing: true });
  assert.equal(penEv(g, "down", 500, 0), "pass");
  assert.equal(penEv(g, "move", 510, 16), "pass");
  for (let i = 1; i <= 6; i++) assert.equal(penEv(g, "move", 510 + i * 20, 16 + i * 16, { eraser: true }), "consume");
  assert.deepEqual(g.calls.filter((c) => c[0] === "cancel"), [["cancel", 9]]);
  assert.ok(g.count("erase") > 0);
});

test("a real pen always writes: fast zig-zags, and wide contacts before any calibration", () => {
  for (const size of [1, 90]) {
    const g = setup({ writing: true });
    assert.equal(penEv(g, "down", 500, 0, { size }), "pass");
    for (let i = 1; i <= 40; i++) assert.equal(penEv(g, "move", 500 + (i % 2) * 120, i * 16, { size }), "pass");
    assert.equal(penEv(g, "up", 500, 700, { size }), "pass");
    assert.equal(g.calls.length, 0);
  }
});

test("calibrated: every pen is the hand, or only a wide one; never in the student view", () => {
  const wipe = (config: GestureConfig, size: number, canEdit = true) => {
    const g = setup({ writing: true, config, canEdit });
    const v = penEv(g, "down", 500, 0, { size });
    for (let i = 1; i <= 6; i++) penEv(g, "move", 500 + i * 20, i * 16, { size });
    penEv(g, "up", 620, 200, { size });
    return [v, g.count("erase") > 0];
  };
  assert.deepEqual(wipe(penCal({ by: "any" }), 1), ["consume", true]);
  assert.deepEqual(wipe(penCal({ by: "any" }), 1, false), ["pass", false]);
  assert.deepEqual(wipe({ ...penCal({ by: "any" }), palmErase: false }, 1), ["pass", false]);
  assert.deepEqual(wipe(penCal({ by: "size", min: 20 }), 40), ["consume", true]);
  assert.deepEqual(wipe(penCal({ by: "size", min: 20 }), 8), ["pass", false]);
});

test("a flat hand that arrives as touches and an eraser-end pen erases as one", () => {
  const g = setup({ writing: true });
  g.ev("down", 1, 500, 400, 0);
  g.ev("down", 2, 560, 410, 5);
  assert.equal(penEv(g, "down", 530, 10, { eraser: true }), "consume");
  assert.deepEqual(g.calls.filter((c) => c[0] === "cancel").map((c) => c[1]).sort(), [1, 2]);
  for (let i = 1; i <= 6; i++) assert.equal(g.ev("move", 1, 500 + i * 15, 400, 10 + i * 16), "consume");
  assert.ok(g.count("erase") > 0);
});

test("the eraser-end hand resting while a real pen writes neither erases nor writes", () => {
  const g = setup({ writing: true });
  penEv(g, "down", 300, 0, { id: 1 });
  assert.equal(penEv(g, "down", 500, 20, { eraser: true }), "consume");
  for (let i = 1; i <= 6; i++) {
    assert.equal(penEv(g, "move", 300 + i * 10, 20 + i * 16, { id: 1 }), "pass");
    assert.equal(penEv(g, "move", 500 + i * 10, 21 + i * 16, { eraser: true }), "consume");
  }
  assert.equal(g.count("erase"), 0);
});

test("learnPenHand: only a clear difference makes a pen a hand; it is stored and read back", () => {
  assert.equal(learnPenHand([], null), null, "the hand came as touch");
  assert.equal(learnPenHand([40], undefined), null, "the pen was not measured");
  assert.deepEqual(learnPenHand([1], null), { by: "any" });
  assert.deepEqual(learnPenHand([1], { type: "touch", size: 12 }), { by: "any" });
  assert.equal(learnPenHand([1], { type: "pen", size: 1 }), null, "they look alike: never guess");
  assert.deepEqual(learnPenHand([60, 40], { type: "pen", size: 10 }), { by: "size", min: 20 });
  const fist = { contacts: 1, size: 0, spread: 0, together: true, pen: "pen" as const };
  const r = calibrate({ size: 0 }, { size: 0, contacts: 0, spread: 0 }, 1, { size: 0 }, { fist, penHand: { by: "any" } });
  const back = resolveGestures(JSON.parse(JSON.stringify(r.patch))).calibration!;
  assert.deepEqual(back.penHand, { by: "any" });
  assert.equal(back.fist!.pen, "pen");
  assert.equal(sanitizeGestures({ calibration: { finger: 1, palm: 1, penHand: { by: "size", min: "x" } } }).calibration!.penHand, undefined);
});
