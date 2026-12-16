// Unit tests for the Web Speech provider's watchdogs (src/voice/webspeech.ts):
// a Chrome that goes quiet must never leave dictation stuck on "Finishing…".
// Run: node --test apps/board/test/   (Node 23.6+ strips the types)

import { mock, test } from "node:test";
import assert from "node:assert/strict";

/** A recogniser that opens the microphone and then never answers or ends. */
let last: SilentRecognition | null = null;
class SilentRecognition {
  onresult: any; onerror: any; onend: any; onspeechstart: any;
  constructor() { last = this; }
  start() {}
  stop() {}
  abort() {}
}
(globalThis as any).window = globalThis;
(globalThis as any).webkitSpeechRecognition = SilentRecognition;
const { webSpeechProvider } = await import("../src/voice/webspeech.ts");

function session() {
  const log: string[] = [];
  const s = webSpeechProvider.start({ lang: "en-US" }, {
    onInterim: () => {}, onFinal: (t) => log.push(`final ${t}`), onLevel: () => {},
    onError: (e) => log.push(`error ${e.code}`), onEnd: () => log.push("end"),
  });
  return { s, log, rec: last! };
}

test("a stop the engine never answers still ends", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { s, log } = session();
  s.stop();
  assert.deepEqual(log, []);
  mock.timers.tick(2000);
  assert.deepEqual(log, ["end"]);
  mock.timers.reset();
});

test("speech heard but no words back is reported, then ends", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { log, rec } = session();
  rec.onspeechstart();
  mock.timers.tick(6000);
  assert.deepEqual(log, ["error unsupported", "end"]);
  mock.timers.reset();
});

test("an end with no words always says why", () => {
  const silent = session();
  silent.rec.onerror({ error: "no-speech" });
  silent.rec.onend();
  assert.deepEqual(silent.log, ["error no-mic", "end"]);
  const quiet = session();
  quiet.rec.onend();
  assert.deepEqual(quiet.log, ["error network", "end"]);
  const stopped = session();
  stopped.s.stop();
  stopped.rec.onend();
  assert.deepEqual(stopped.log, ["end"]);
});

test("words coming back keep the session going", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const { log, rec } = session();
  rec.onspeechstart();
  rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: "a plant cell" }], { isFinal: true })] });
  mock.timers.tick(6000);
  assert.deepEqual(log, ["final a plant cell"]);
  mock.timers.reset();
});
