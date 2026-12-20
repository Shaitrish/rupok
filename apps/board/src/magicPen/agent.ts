// The magic pen through the AI assistant the teacher connected (Claude Code,
// Codex, Gemini CLI…): it draws on their subscription, with no API key. A
// browser can't call a subscription itself, so the ask goes to the Rupok
// helper on this computer, which keeps a session of its own for the pen
// (crates/rupok-cli/src/chat/pen.rs); the chat never sees it.

import { createEffect, createRoot } from "solid-js";
import { models } from "../chat";
import { live, liveHasChat } from "../live";

/** A quick model that can see, when the assistant offers one by name: a board
 * can't wait for the biggest. Otherwise the assistant's own choice. */
const quick = () => {
  const l = models();
  return (l.find((m) => /sonnet/i.test(`${m.id} ${m.name}`)) ?? l.find((m) => /\b(flash|mini)\b/i.test(`${m.id} ${m.name}`)))?.id;
};

/** Have a session ready before the teacher has finished asking. */
export const warmAgent = () => live.sendChat({ t: "pen_warm", model: quick() });

let seq = 0;
/** How long the first words may take (a first start can install the adapter). */
const PATIENCE_MS = 120_000;

/** One ask, answered piece by piece. Stop (`signal`) ends the assistant's turn too. */
export function askAgent(o: { system: string; text: string; image?: string }, onText: (t: string) => void, signal?: AbortSignal): Promise<void> {
  const id = `${Date.now()}-${++seq}`;
  return new Promise((ok, fail) => {
    let dispose = () => {};
    const end = (e?: unknown) => {
      clearTimeout(late);
      signal?.removeEventListener("abort", stop);
      if (live.penHandler === on) live.penHandler = null;
      dispose();
      if (e) fail(e);
      else ok();
    };
    const stop = () => {
      live.sendChat({ t: "pen_cancel", id });
      end(new DOMException("Stopped", "AbortError"));
    };
    const on = (f: any) => {
      // The assistant itself could not start (not signed in, not installed).
      if (f.t === "status" && (f.state === "error" || f.state === "offline")) return end(new Error(f.error ?? "Your AI assistant stopped."));
      if (f.id !== id) return;
      clearTimeout(late);
      if (f.t === "pen_text") onText(String(f.text ?? ""));
      else if (f.t === "pen_done") end(f.error || f.code ? new Error(f.error ?? "Your AI assistant stopped.") : undefined);
    };
    const late = setTimeout(() => {
      live.sendChat({ t: "pen_cancel", id });
      end(new Error("Your AI assistant did not answer. Open the AI panel to see why."));
    }, PATIENCE_MS);
    if (signal?.aborted) return stop();
    signal?.addEventListener("abort", stop);
    live.penHandler = on;
    live.sendChat({ t: "pen", id, text: `${o.system}\n\n${o.text}`, image: o.image, model: quick() });
    createRoot((d) => {
      dispose = d;
      createEffect(() => { if (!liveHasChat()) end(new Error("The connection to your AI assistant was lost.")); });
    });
  });
}
