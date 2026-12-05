// Unit tests for partner panels (spec/partner-panel.md): the pure bridge rules
// in src/partner/protocol.ts (envelope, caps, rate limits, grants, Student
// view, ink mapping, data islands, render queue, page.dirty pacing), the
// registry (src/partner/registry.ts) and the panel cut-out of the native ink
// clip (src/partner/rect.ts).
// Run: node --test apps/board/test/   (Node 23.6+ strips the types; bun test works too)

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BridgeError, DOMExceptionLike, DirtyPacer, MAX_NOTE, MAX_OBJECT_POST, RATE, RateLimiter, REQUESTS, RenderQueue, Superseded,
  cleanAuthor, failure, fromPanel, grantsFor, inkToSlide, inkWidth, jsonSize, previewPath, readDataIsland, readEnvelope, refusal,
  result, validate,
} from "../src/partner/protocol.ts";
import { PARTNERS, isPanelUrl, panelUrl, partnerById } from "../src/partner/registry.ts";
import { MAX_PICK_NAMES, MAX_UPNEXT, needsShareConsent, pickReel, upNextItems, upNextWhen } from "../src/partner/protocol.ts";
import { CloudPacer, SYNC_MIN_GAP_MS } from "../src/partner/classSync.ts";
import { clipOutPanel } from "../src/partner/rect.ts";

const ON = { read: true, write: true };
const READ = { read: true, write: false };
const OFF = { read: false, write: false };
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return e instanceof BridgeError ? e.code : `other: ${e}`;
  }
  return "ok";
};

// ------------------------------------------------------------- envelope

test("the envelope: rupokPartner 1, a type, an optional string id", () => {
  assert.deepEqual(readEnvelope({ rupokPartner: 1, type: "lesson.get", id: "r1" })?.id, "r1");
  assert.equal(readEnvelope({ rupokPartner: 1, type: "ink.preview" })?.id, undefined);
  for (const bad of [null, "x", [], { type: "hello" }, { rupokPartner: 2, type: "hello" }, { rupokPartner: 1 }, { rupokPartner: 1, type: "" },
    { rupokPartner: 1, type: "hello", id: 3 }, { rupokPartner: 1, type: "hello", id: "x".repeat(65) }, { rupokPartner: 1, type: "result", id: "a" }]) {
    assert.equal(readEnvelope(bad), null, JSON.stringify(bad));
  }
  assert.deepEqual(result("a", { x: 1 }), { rupokPartner: 1, type: "result", id: "a", ok: true, result: { x: 1 } });
  assert.deepEqual(failure("a", "not_granted", "no"), { rupokPartner: 1, type: "result", id: "a", ok: false, error: { code: "not_granted", message: "no" } });
});

// ---------------------------------------------------- grants and Student view

test("grants: read when on, write only with Can add to the board, nothing in Student view", () => {
  assert.deepEqual(grantsFor({ enabled: false, write: true }, false), OFF);
  assert.deepEqual(grantsFor({ enabled: true, write: false }, false), READ);
  assert.deepEqual(grantsFor({ enabled: true, write: true }, false), ON);
  assert.deepEqual(grantsFor({ enabled: true, write: true }, true), OFF);
});

test("refusals: unknown type, Student view, grant, pen — hello always answers", () => {
  const g = (grants = ON, studentView = false, pen = false) => ({ grants, studentView, pen });
  assert.equal(refusal("hello", g(OFF, true)), null);
  assert.equal(refusal("nope", g())?.code, "unknown_type");
  for (const t of Object.keys(REQUESTS).filter((t) => t !== "hello")) assert.equal(refusal(t, g(ON, true, true))?.code, "student_view", t);
  assert.equal(refusal("lesson.get", g(OFF))?.code, "not_granted");
  assert.equal(refusal("page.render", g(READ)), null);
  assert.equal(refusal("board.addNote", g(READ))?.code, "not_granted");
  assert.equal(refusal("pen.grant", g(READ))?.code, "not_granted");
  assert.equal(refusal("board.addNote", g(ON)), null);
  assert.equal(refusal("ink.commit", g(ON, false, false))?.code, "pen_not_granted");
  assert.equal(refusal("ink.preview", g(READ, false, true))?.code, "not_granted");
  assert.equal(refusal("ink.commit", g(ON, false, true)), null);
});

// ------------------------------------------------------------ validation

test("caps: note text, object.post data, author names, notify and status", () => {
  const v = (type: string, m: Record<string, unknown>, pages = 3) => code(() => validate(type, m, pages));
  assert.equal(v("board.addNote", { author: "Rahim", text: "x".repeat(MAX_NOTE) }), "ok");
  assert.equal(v("board.addNote", { author: "Rahim", text: "x".repeat(MAX_NOTE + 1) }), "too_large");
  assert.equal(v("board.addNote", { author: "", text: "hi" }), "bad_request");
  assert.equal(v("board.addNote", { author: "Rahim", text: "   " }), "bad_request");
  assert.equal(v("board.addNote", { author: "Rahim", text: "hi", page: 3 }), "not_found");
  assert.equal(v("board.addNote", { author: "Rahim", text: "hi", color: "red" }), "bad_request");
  assert.equal(v("object.post", { itemId: "i1", data: { s: "x".repeat(MAX_OBJECT_POST - 20) } }), "ok");
  assert.equal(v("object.post", { itemId: "i1", data: { s: "x".repeat(MAX_OBJECT_POST) } }), "too_large");
  assert.equal(v("object.post", { itemId: "i1", data: [1] }), "bad_request");
  assert.equal(v("panel.notify", { text: "x".repeat(141) }), "too_large");
  assert.equal(v("panel.status", { text: "x".repeat(81) }), "too_large");
  assert.equal(v("panel.status", { text: null }), "ok");
  assert.equal(v("panel.status", { text: "Reading", icon: "disco" }), "bad_request");
  assert.equal(v("panel.badge", { count: -1 }), "bad_request");
  assert.deepEqual(validate("panel.badge", { count: 5000 }, 1), { count: 999, tone: "accent" });
  assert.equal(cleanAuthor("  Rahim\n Uddin "), "Rahim Uddin");
  assert.equal(cleanAuthor("x".repeat(61)), null);
});

test("page.render: page required and in range, width 64..1920, format webp/jpeg/png", () => {
  assert.deepEqual(validate("page.render", { page: 0 }, 2), { page: 0, width: 1280, format: "webp" });
  assert.equal(code(() => validate("page.render", {}, 2)), "bad_request");
  assert.equal(code(() => validate("page.render", { page: 2 }, 2)), "not_found");
  assert.equal(code(() => validate("page.render", { page: 0, width: 4000 }, 2)), "bad_request");
  assert.equal(code(() => validate("page.render", { page: 0, format: "gif" }, 2)), "bad_request");
});

test("ink: flat x, y, p triples in range; strokes capped; optional page", () => {
  const s = { points: [0.1, 0.2, 0.5, 0.3, 0.4, 0.6], color: "#e5484d", size: 4 };
  assert.equal(code(() => validate("ink.commit", { strokes: [s] }, 2)), "ok");
  assert.equal((validate("ink.commit", { strokes: [s], page: 1 }, 2) as any).page, 1);
  assert.equal(code(() => validate("ink.commit", { strokes: [s], page: 5 }, 2)), "not_found");
  assert.equal(code(() => validate("ink.commit", { strokes: [] }, 2)), "bad_request");
  assert.equal(code(() => validate("ink.commit", { strokes: Array(51).fill(s) }, 2)), "too_large");
  assert.equal(code(() => validate("ink.commit", { strokes: [{ ...s, points: [0.1, 0.2] }] }, 2)), "bad_request");
  assert.equal(code(() => validate("ink.commit", { strokes: [{ ...s, points: [0.1, 0.2, 1.5] }] }, 2)), "bad_request");
  assert.equal(code(() => validate("ink.commit", { strokes: [{ ...s, points: [9, 0.2, 0.5] }] }, 2)), "bad_request");
  assert.equal(code(() => validate("ink.commit", { strokes: [{ ...s, color: "#fff" }] }, 2)), "bad_request");
  assert.equal(code(() => validate("ink.preview", { strokeId: "a", ...s, page: 0 }, 2)), "ok");
  assert.equal(code(() => validate("ink.preview", { ...s }, 2)), "bad_request");
});

test("ink maps 0..1 of the slide to slide pixels; size is for a 1920-wide frame", () => {
  assert.deepEqual(inkToSlide([0.5, 0.5, 0.4, 1, 0, 1], { w: 1920, h: 1080 }), [[960, 540, 0.4], [1920, 0, 1]]);
  assert.equal(inkWidth(4, 1920), 4);
  assert.equal(inkWidth(4, 960), 2);
  // Preview on screen: (world − camera) × zoom.
  assert.equal(previewPath([0.5, 0.5, 0.5, 1, 1, 0.5], { w: 1920, h: 1080 }, [0, 0, 0.5]), "M480.0 270.0L960.0 540.0");
  assert.ok(previewPath([0, 0, 0.5], { w: 100, h: 100 }, [10, 10, 1]).startsWith("M-10.0 -10.0"));
});

test("jsonSize counts UTF-8 bytes", () => {
  assert.equal(jsonSize("a"), 3);
  assert.equal(jsonSize("ক"), 5); // 3 bytes + quotes
  assert.equal(jsonSize({ a: 1 }), 7);
  const cyc: any = {};
  cyc.self = cyc;
  assert.equal(jsonSize(cyc), Infinity);
});

// ------------------------------------------------------------ rate limits

test("rate limits: object.post 10/s per object, ink.preview 30/s, addNote 2/s", () => {
  const r = new RateLimiter();
  for (let i = 0; i < RATE.objectPost; i++) assert.ok(r.allow("post:a", RATE.objectPost, 1000 + i));
  assert.equal(r.allow("post:a", RATE.objectPost, 1500), false);
  assert.ok(r.allow("post:b", RATE.objectPost, 1500), "another object has its own window");
  assert.equal(r.nextWindow("post:a", 1500), 2000);
  assert.ok(r.allow("post:a", RATE.objectPost, 2000), "a new second");
  for (let i = 0; i < RATE.inkPreview; i++) assert.ok(r.allow("ink", RATE.inkPreview, 5000));
  assert.equal(r.allow("ink", RATE.inkPreview, 5999), false);
  assert.ok(r.allow("note", RATE.addNote, 0));
  assert.ok(r.allow("note", RATE.addNote, 10));
  assert.equal(r.allow("note", RATE.addNote, 20), false);
});

// ---------------------------------------------------------- page.dirty

test("page.dirty: at most every 2 s per page, only while the pen is idle", () => {
  const d = new DirtyPacer();
  d.mark(0, 1);
  assert.deepEqual(d.due(0, false), [], "pen busy: nothing");
  assert.deepEqual(d.due(100, true), [{ page: 0, revision: 1 }]);
  d.mark(0, 2);
  d.mark(0, 3);
  d.mark(1, 1);
  assert.deepEqual(d.due(1000, true), [{ page: 1, revision: 1 }], "page 0 waits for its 2 s");
  assert.ok(d.pending);
  assert.deepEqual(d.due(2100, true), [{ page: 0, revision: 3 }], "only the latest revision");
  assert.equal(d.pending, false);
});

// ------------------------------------------------------------ render queue

const tick = () => new Promise((r) => setTimeout(r, 0));

test("renders: serial, latest per page wins, cached by key", async () => {
  const ran: string[] = [];
  let running = 0, most = 0;
  const q = new RenderQueue<string>(async (page, key) => {
    running++;
    most = Math.max(most, running);
    ran.push(key);
    await tick();
    running--;
    return `img:${key}`;
  }, async () => {});
  const a = q.request(0, "p0|1");
  const b = q.request(0, "p0|2"); // replaces a while it waits
  const c = q.request(1, "p1|1");
  await assert.rejects(a, (e) => e instanceof Superseded);
  assert.equal(await b, "img:p0|2");
  assert.equal(await c, "img:p1|1");
  assert.equal(most, 1, "one at a time");
  assert.equal(await q.request(0, "p0|2"), "img:p0|2");
  assert.deepEqual(ran, ["p0|2", "p1|1"], "the cache answered the repeat");
});

test("renders: pen down cancels the running render, which runs again when idle", async () => {
  let attempts = 0;
  let gate: () => void = () => {};
  const q = new RenderQueue<string>(async (_page, key, signal) => {
    attempts++;
    await new Promise<void>((r) => { gate = r; });
    if (signal.aborted) throw new DOMExceptionLike();
    return key;
  }, async () => {});
  const p = q.request(0, "k");
  await tick();
  q.penDown();
  gate();
  await tick();
  await tick();
  gate();
  assert.equal(await p, "k");
  assert.equal(attempts, 2);
  q.clear();
});

test("renders wait for the pen to be idle", async () => {
  let idle = false;
  let ran = false;
  const q = new RenderQueue<number>(async () => { ran = true; return 1; }, async () => {
    while (!idle) await tick();
  });
  const p = q.request(0, "k");
  await tick();
  await tick();
  assert.equal(ran, false);
  idle = true;
  assert.equal(await p, 1);
});

// ------------------------------------------------------------ data islands

test("data islands: one JSON object in script#rupok-data, ≤ 64 KiB, attributes in any order", () => {
  const quiz = { kind: "rupok.quiz/1", questions: [{ question: "?", options: ["a", "b"], correctOptions: [0] }] };
  const html = (tag: string, body = JSON.stringify(quiz)) => `<html><body><h1>x</h1>${tag}${body}</script></body></html>`;
  assert.deepEqual(readDataIsland(html('<script type="application/json" id="rupok-data">')), quiz);
  assert.deepEqual(readDataIsland(html("<script id='rupok-data' type='application/json'>")), quiz);
  assert.equal(readDataIsland(html('<script id="rupok-data">')), null, "type required");
  assert.equal(readDataIsland(html('<script type="application/json" data-id="rupok-data">')), null, "data-id is not id");
  assert.equal(readDataIsland(html('<script type="application/json" id="rupok-data2">')), null);
  assert.equal(readDataIsland(html('<script type="application/json" id="rupok-data">', "[1,2]")), null, "an object");
  assert.equal(readDataIsland(html('<script type="application/json" id="rupok-data">', "{oops")), null);
  const two = html('<script type="application/json" id="rupok-data">') + '<script type="application/json" id="rupok-data">{}</script>';
  assert.equal(readDataIsland(two), null, "more than one");
  assert.equal(readDataIsland(html('<script type="application/json" id="rupok-data">', JSON.stringify({ s: "x".repeat(70000) }))), null);
  assert.equal(readDataIsland(""), null);
});

// ---------------------------------------------------------------- web

test("web transport accepts only the partner's exact origin and its own window", () => {
  const frame = {}, other = {};
  assert.ok(fromPanel({ origin: "https://admin.course37.com", source: frame }, "https://admin.course37.com", [frame]));
  assert.equal(fromPanel({ origin: "https://admin.course37.com", source: other }, "https://admin.course37.com", [frame]), false);
  assert.equal(fromPanel({ origin: "https://evil.com", source: frame }, "https://admin.course37.com", [frame]), false);
  assert.equal(fromPanel({ origin: "null", source: frame }, "", [frame]), false);
  assert.equal(fromPanel({ origin: "https://admin.course37.com", source: null }, "https://admin.course37.com", [null]), false);
});

// ------------------------------------------------------------ registry

test("registry: Course37 only; the dev override only in dev builds and only on its dev origin", () => {
  assert.equal(PARTNERS.length, 1);
  const p = partnerById("course37")!;
  assert.equal(p.name, "Course37");
  assert.equal(panelUrl(p, {}, {}), "https://admin.course37.com/rupok-panel");
  assert.equal(panelUrl(p, { theme: "dark" }, {}), "https://admin.course37.com/rupok-panel?theme=dark");
  const dev = { DEV: true, VITE_RUPOK_PARTNER_URL: "http://localhost:3132/rupok-panel" };
  assert.equal(panelUrl(p, {}, dev), "http://localhost:3132/rupok-panel");
  assert.equal(panelUrl(p, {}, { ...dev, DEV: false }), "https://admin.course37.com/rupok-panel", "release ignores it");
  assert.equal(panelUrl(p, {}, { DEV: true, VITE_RUPOK_PARTNER_URL: "https://evil.com/rupok-panel" }), "https://admin.course37.com/rupok-panel");
  assert.ok(isPanelUrl(p, "https://admin.course37.com/rupok-panel/x", false));
  assert.equal(isPanelUrl(p, "https://admin.course37.com/rupok-panelx", false), false);
  assert.equal(isPanelUrl(p, "http://localhost:3132/rupok-panel", false), false);
  assert.ok(isPanelUrl(p, "http://localhost:3132/rupok-panel", true));
  assert.equal(partnerById("other"), undefined);
});

// ---------------------------------------------------------- native ink

test("the native ink clip leaves out the panel's side", () => {
  const clip = [0, 0, 1600, 900];
  assert.deepEqual(clipOutPanel(clip, null), clip);
  assert.deepEqual(clipOutPanel(clip, { left: 1188, top: 80, right: 1588, bottom: 880 }), [0, 0, 1188, 900]);
  assert.deepEqual(clipOutPanel(clip, { left: 12, top: 80, right: 412, bottom: 880 }), [412, 0, 1600, 900]);
  assert.deepEqual(clipOutPanel([0, 0, 800, 900], { left: 1188, top: 80, right: 1588, bottom: 880 }), [0, 0, 800, 900], "page left of the panel");
});


// ----------------------------------------------- class requests (phase 2)

test("lesson.share and lesson.open need write; upNext and pickAnimation need read", () => {
  assert.equal(REQUESTS["lesson.share"], "write");
  assert.equal(REQUESTS["lesson.open"], "write");
  assert.equal(REQUESTS["panel.upNext"], "read");
  assert.equal(REQUESTS["board.pickAnimation"], "read");
  const gate = (grants: { read: boolean; write: boolean }) => ({ grants, studentView: false, pen: false });
  assert.equal(refusal("lesson.share", gate(READ))?.code, "not_granted");
  assert.equal(refusal("lesson.open", gate(READ))?.code, "not_granted");
  assert.equal(refusal("lesson.share", gate(ON)), null);
  assert.equal(refusal("panel.upNext", gate(READ)), null);
  assert.equal(refusal("board.pickAnimation", { grants: ON, studentView: true, pen: false })?.code, "student_view");
});

test("lesson.open takes a cloud id and nothing else", () => {
  assert.deepEqual(validate("lesson.open", { cloudId: "AbC_12-xyzQWERTY0000aa" }, 3), { cloudId: "AbC_12-xyzQWERTY0000aa" });
  assert.equal(code(() => validate("lesson.open", {}, 3)), "bad_request");
  assert.equal(code(() => validate("lesson.open", { cloudId: "../etc" }, 3)), "bad_request");
  assert.equal(code(() => validate("lesson.open", { cloudId: "https://evil.example/x" }, 3)), "bad_request");
  assert.deepEqual(validate("lesson.share", { anything: 1 }, 3), {});
});

test("panel.upNext items are checked, trimmed and capped; null or [] clears", () => {
  const at = Date.UTC(2026, 11, 5, 14);
  assert.deepEqual(validate("panel.upNext", { items: null }, 1), { items: null });
  assert.deepEqual(validate("panel.upNext", { items: [] }, 1), { items: null });
  const r = validate("panel.upNext", { items: [{ id: "lc1", title: "  ICT ·\n Ch-3  Loops ", at, cloudId: "abcdefgh123", extra: 1 }] }, 1);
  assert.deepEqual(r, { items: [{ id: "lc1", title: "ICT · Ch-3 Loops", at, cloudId: "abcdefgh123" }] });
  assert.equal(code(() => upNextItems([{ id: "a", title: "", at }])), "bad_request");
  assert.equal(code(() => upNextItems([{ id: "a", title: "x".repeat(81), at }])), "too_large");
  assert.equal(code(() => upNextItems([{ id: "a", title: "A", at: "8pm" }])), "bad_request");
  assert.equal(code(() => upNextItems([{ id: "a", title: "A", at }, { id: "a", title: "B", at }])), "bad_request");
  assert.equal(code(() => upNextItems([{ id: "a", title: "A", at, cloudId: "no spaces allowed" }])), "bad_request");
  const many = Array.from({ length: MAX_UPNEXT + 1 }, (_, i) => ({ id: `c${i}`, title: "T", at }));
  assert.equal(code(() => upNextItems(many)), "too_large");
  assert.equal(code(() => upNextItems("soon")), "bad_request");
});

test("upNextWhen: now, minutes, today, tomorrow", () => {
  const now = new Date(2026, 11, 5, 19, 48).getTime();
  const t = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  assert.equal(upNextWhen(now + 12 * 60_000, now, t), "in 12 min");
  assert.equal(upNextWhen(now + 20_000, now, t), "Now");
  assert.equal(upNextWhen(now - 30 * 60_000, now, t), "Now");
  assert.equal(upNextWhen(new Date(2026, 11, 5, 21, 30).getTime(), now, t), "21:30");
  assert.equal(upNextWhen(new Date(2026, 11, 6, 8, 0).getTime(), now, t), "Tomorrow 8:00");
});

test("board.pickAnimation: names cleaned, chosen must be one of them, at most 200", () => {
  assert.deepEqual(validate("board.pickAnimation", { names: [" Rahim ", "Nadia"], chosen: "Nadia" }, 1), { names: ["Rahim", "Nadia"], chosen: "Nadia" });
  assert.equal(code(() => validate("board.pickAnimation", { names: ["Rahim"], chosen: "Nadia" }, 1)), "bad_request");
  assert.equal(code(() => validate("board.pickAnimation", { names: [], chosen: "Nadia" }, 1)), "bad_request");
  assert.equal(code(() => validate("board.pickAnimation", { names: ["A", ""], chosen: "A" }, 1)), "bad_request");
  const lots = Array.from({ length: MAX_PICK_NAMES + 1 }, (_, i) => `S${i}`);
  assert.equal(code(() => validate("board.pickAnimation", { names: lots, chosen: "S1" }, 1)), "too_large");
  assert.equal(RATE.pick, 1);
});

test("pickReel ends on the chosen name and does not land twice in a row", () => {
  const names = ["Rahim", "Karim", "Nadia", "Mitu"];
  for (let seed = 0; seed < 8; seed++) {
    const reel = pickReel(names, "Nadia", 30, seed);
    assert.equal(reel.length, 30);
    assert.equal(reel[reel.length - 1], "Nadia");
    assert.notEqual(reel[reel.length - 2], "Nadia");
    assert.ok(reel.every((n) => names.includes(n)));
  }
  assert.deepEqual(pickReel(["Solo"], "Solo", 4), ["Solo", "Solo", "Solo", "Solo"]);
});

test("share consent: asked unless already shared with this requester or 'Don't ask again'", () => {
  assert.equal(needsShareConsent({ noAsk: false, approved: false }), true);
  assert.equal(needsShareConsent({ noAsk: true, approved: false }), false);
  assert.equal(needsShareConsent({ noAsk: false, approved: true }), false);
});

test("class sync pacing: never per stroke; after a 2.5 s rest or a page change", () => {
  const p = new CloudPacer();
  const base = { now: 10_000, revision: 5, saved: 5, page: 0, idleLong: false, idleShort: false, busy: false };
  assert.equal(p.due(base), false); // nothing changed
  // Writing: changes, pen not rested.
  assert.equal(p.due({ ...base, revision: 6, idleShort: true }), false);
  // Rested 2.5 s: one push.
  assert.equal(p.due({ ...base, now: 12_600, revision: 6, idleLong: true, idleShort: true }), true);
  // Not again within the minimum gap, nor while a push runs.
  assert.equal(p.due({ ...base, now: 12_600 + SYNC_MIN_GAP_MS - 1, revision: 7, idleLong: true, idleShort: true }), false);
  assert.equal(p.due({ ...base, now: 20_000, revision: 7, idleLong: true, idleShort: true, busy: true }), false);
  // A page change pushes after a short rest, not mid-stroke.
  assert.equal(p.due({ ...base, now: 21_000, revision: 8, page: 1, idleShort: false }), false);
  assert.equal(p.due({ ...base, now: 21_200, revision: 8, page: 1, idleShort: true }), true);
  // Saved meanwhile: nothing due.
  assert.equal(p.due({ ...base, now: 30_000, revision: 8, saved: 8, page: 2, idleLong: true, idleShort: true }), false);
});
