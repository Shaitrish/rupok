// Web Speech API provider (SpeechRecognition / webkitSpeechRecognition).
// Chrome and Edge stream the audio to Google's / Microsoft's service; Safari
// and WKWebView on macOS recognise on-device on recent versions. Interim
// results give the live text. The browser asks for the microphone itself on
// first use: start() runs inside the tap on the mic (MicButton's
// pointerdown, the voice box's click), so the question appears at once.
// When the microphone is refused, dictation.ts asks diagnose.ts why (the
// site setting, the OS, no device) and shows the fix. Nothing is recorded
// or stored.
//
// Chrome can go quiet instead of failing: the microphone is open, but its
// speech service never answers, and after stop() it never ends either. Two
// watchdogs keep that from hanging the board: speech heard with no words
// back within NO_ANSWER_MS is reported as a broken service, and a stop that
// has not ended after END_MS is ended here.

import type { DictationSession, SessionHandlers, SessionOptions, VoiceErrorCode, VoiceProvider } from "./types";

type Ctor = new () => any;

const NO_ANSWER_MS = 6000;
const END_MS = 2000;

export function speechCtor(): Ctor | null {
  const w = window as any;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as Ctor | null;
}

const ERRORS: Record<string, [VoiceErrorCode, string]> = {
  "not-allowed": ["not-allowed", "The microphone was blocked."],
  "service-not-allowed": ["unsupported", "Speech recognition is not available in this browser."],
  "audio-capture": ["no-mic", "No microphone was found, or it could not be opened."],
  network: ["network", "The speech service could not be reached. Check the internet connection."],
  "language-not-supported": ["unsupported", "This language is not supported by the browser's speech service."],
  aborted: ["aborted", "Stopped."],
};

export const webSpeechProvider: VoiceProvider = {
  id: "webspeech",
  label: "Browser speech recognition",
  // Chrome does not add punctuation; Safari sometimes does. Spoken
  // punctuation is converted either way (nothing left to convert is fine).
  punctuates: false,
  start(opts: SessionOptions, h: SessionHandlers): DictationSession {
    const Ctor = speechCtor();
    if (!Ctor) {
      queueMicrotask(() => {
        h.onError({ code: "unsupported", message: "Speech recognition is not available in this browser." });
        h.onEnd();
      });
      return { stop() {}, cancel() {} };
    }
    const rec = new Ctor();
    rec.lang = opts.lang;
    rec.interimResults = true;
    rec.continuous = true;
    rec.maxAlternatives = 1;
    let cancelled = false;
    let ended = false;
    let pendingInterim = "";
    let answered = false;
    /** Chrome said why it stopped (an error other than no-speech). */
    let reported = false;
    let noSpeech = false;
    let stopping = false;
    let watchdog = 0;
    const end = () => rec.onend();
    rec.onspeechstart = () => {
      if (answered) return;
      clearTimeout(watchdog);
      watchdog = window.setTimeout(() => {
        if (answered || ended || cancelled) return;
        h.onError({
          code: "unsupported",
          message: "The browser heard you but its speech service sent no words back.",
          detail: "no-answer: speech detected, no result",
        });
        cancelled = true;
        try { rec.abort(); } catch { /* already stopped */ }
        end();
      }, NO_ANSWER_MS);
    };
    rec.onresult = (e: any) => {
      answered = true;
      clearTimeout(watchdog);
      if (cancelled) return;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0]?.transcript ?? "";
        if (r.isFinal) {
          if (text.trim()) h.onFinal(text);
        } else interim += text;
      }
      pendingInterim = interim;
      h.onInterim(interim);
    };
    rec.onerror = (e: any) => {
      if (e.error === "no-speech") noSpeech = true;
      if (cancelled || e.error === "no-speech") return;
      reported = true;
      const [code, message] = ERRORS[e.error] ?? ["other", `Speech recognition error: ${e.error}`];
      if (code !== "aborted") h.onError({ code, message, detail: [e.error, e.message].filter(Boolean).join(": ") });
    };
    rec.onend = () => {
      if (ended) return;
      ended = true;
      clearTimeout(watchdog);
      // Never end in silence: when no words came back, say why, so the
      // mic does not just come and go.
      if (!cancelled && !answered && !reported && !stopping) {
        h.onError(noSpeech
          ? { code: "no-mic", message: "The browser heard no speech from the microphone.", detail: "no-speech" }
          : { code: "network", message: "The browser's speech service stopped without any words.", detail: "ended: no result, no error" });
      }
      // Some engines end without a final result for the last words.
      if (!cancelled && pendingInterim.trim()) h.onFinal(pendingInterim);
      h.onInterim("");
      h.onEnd();
    };
    try {
      rec.start();
    } catch (err) {
      queueMicrotask(() => {
        h.onError({ code: "other", message: String((err as Error)?.message ?? err) });
        rec.onend();
      });
    }
    return {
      stop() {
        stopping = true;
        try { rec.stop(); } catch { /* already stopped */ }
        window.setTimeout(() => {
          if (ended) return;
          try { rec.abort(); } catch { /* already stopped */ }
          end();
        }, END_MS);
      },
      cancel() {
        cancelled = true;
        try { rec.abort(); } catch { /* already stopped */ }
      },
    };
  },
};
