import { test } from "node:test";
import assert from "node:assert/strict";

// Minimal browser stand-ins: a desktop host object that echoes requests.
function installDesktopHost(handler) {
  const listeners = [];
  globalThis.window = {
    rupokPartnerHost: {
      version: 1,
      send(msg) { queueMicrotask(() => handler(msg, (reply) => listeners.forEach((fn) => fn(reply)))); },
      addListener(fn) { listeners.push(fn); },
    },
  };
  globalThis.window.parent = globalThis.window;
  globalThis.atob = (s) => Buffer.from(s, "base64").toString("binary");
  return (event) => listeners.forEach((fn) => fn(event));
}

const { connect, PartnerError } = await import("../partner-sdk.js");

test("hello, request/result, events and binary revival over the desktop transport", async () => {
  const emit = installDesktopHost((msg, reply) => {
    const base = { rupokPartner: 1, type: "result", id: msg.id };
    if (msg.type === "hello") reply({ ...base, ok: true, result: { protocol: 1, grants: { read: true, write: false }, theme: null, lesson: null } });
    else if (msg.type === "page.render") reply({ ...base, ok: true, result: { page: msg.page, mime: "image/png", data: { $bytes: Buffer.from("png!").toString("base64"), mime: "image/png" } } });
    else if (msg.type === "board.addNote") reply({ ...base, ok: false, error: { code: "not_granted", message: "write is off" } });
  });
  const board = await connect({ sdk: "test/1", theme: false });
  assert.equal(board.transport, "desktop");
  assert.equal(board.info.protocol, 1);

  const page = await board.renderPage(2);
  assert.equal(page.page, 2);
  assert.ok(page.data instanceof Blob);
  assert.equal(await page.data.text(), "png!");

  await assert.rejects(board.addNote("Rahim", "hi"), (e) => e instanceof PartnerError && e.code === "not_granted");

  const seen = [];
  const off = board.on("page.changed", (e) => seen.push(e.page));
  emit({ rupokPartner: 1, type: "page.changed", page: 4, pageCount: 9 });
  emit({ rupokPartner: 2, type: "page.changed", page: 5, pageCount: 9 }); // wrong envelope: ignored
  off();
  emit({ rupokPartner: 1, type: "page.changed", page: 6, pageCount: 9 });
  assert.deepEqual(seen, [4]);
});

test("requests time out", async () => {
  installDesktopHost((msg, reply) => {
    if (msg.type === "hello") reply({ rupokPartner: 1, type: "result", id: msg.id, ok: true, result: { protocol: 1 } });
  });
  const board = await connect({ theme: false });
  await assert.rejects(board.request("lesson.get", {}, { timeoutMs: 20 }), (e) => e.code === "timeout");
});

test("class requests: share waits long, upNext clears with null, pickAnimation, upNext.selected", async () => {
  const seen = [];
  const emit = installDesktopHost((msg, reply) => {
    seen.push(msg);
    const base = { rupokPartner: 1, type: "result", id: msg.id };
    if (msg.type === "hello") reply({ ...base, ok: true, result: { protocol: 1, panel: { visible: false, background: true } } });
    else if (msg.type === "lesson.share") reply({ ...base, ok: true, result: { cloudId: "abcdefgh12", url: "https://rupok.app/s/x", embedUrl: "https://rupok.app/embed/?share=x" } });
    else if (msg.type === "lesson.open") reply({ ...base, ok: false, error: { code: "declined", message: "no" } });
    else reply({ ...base, ok: true, result: {} });
  });
  const board = await connect({ theme: false });
  assert.equal(board.info.panel.background, true);
  const shared = await board.shareLesson();
  assert.equal(shared.embedUrl, "https://rupok.app/embed/?share=x");
  await assert.rejects(board.openLesson("abcdefgh12"), (e) => e.code === "declined");
  await board.upNext([]);
  assert.equal(seen.find((m) => m.type === "panel.upNext").items, null);
  await board.pickAnimation(["Rahim", "Nadia"], "Nadia");
  assert.deepEqual(seen.find((m) => m.type === "board.pickAnimation").names, ["Rahim", "Nadia"]);
  const ids = [];
  board.on("upNext.selected", (e) => ids.push(e.id));
  emit({ rupokPartner: 1, type: "upNext.selected", id: "lc_42" });
  assert.deepEqual(ids, ["lc_42"]);
});
