// "AI ▾" in the selection toolbar: one button for everything the AI can do
// with what the teacher selected. Solve this (written below it), Convert to
// maths (typeset in place), Fix this (the magic pen redraws it clean in its
// place), Visualize / graph / diagram (drawn beside it), or the teacher's
// own words.

import { For, Show, createSignal } from "solid-js";
import { Icon } from "../components/Icon";
import { MicButton } from "../components/MicButton";
import { isView, selectionMeta, showToast } from "../state";
import { solvePrefs, solving } from "../solve/state";
import { penBusy } from "./state";
import "./magicPen.css";

const DRAWS = [
  { label: "Visualize this", prompt: "Visualize this: draw a clear picture of what it means, so students understand it at a glance." },
  { label: "Make a graph", prompt: "Make a graph of this: axes with ticks and labels, the curve or data plotted accurately, key points labelled." },
  { label: "Make a diagram", prompt: "Make a labelled diagram of this." },
];

export function PenMenuButton() {
  const [open, setOpen] = createSignal(false);
  const [ask, setAsk] = createSignal("");
  let input!: HTMLInputElement;
  const ink = () => selectionMeta().strokes > 0;
  // Students get Solve this only, and only when the teacher allows it.
  const student = () => isView();
  const show = () => !student() || (ink() && solvePrefs.read().students);
  const busy = () => penBusy() || solving();
  const pen = (prompt: string, how: { fix?: boolean; onPage?: boolean } = {}) => {
    setOpen(false);
    setAsk("");
    void import("./index")
      .then((m) => m.drawAboutSelection(how.fix ? m.FIX_PROMPT : prompt, how))
      .catch((e) => showToast(`Magic pen: ${e?.message ?? e}`));
  };
  const toMath = () => {
    setOpen(false);
    void import("./index").then((m) => m.convertToMath()).catch((e) => showToast(`Convert to maths: ${e?.message ?? e}`));
  };
  const stop = () => void import("./index").then((m) => m.stopMagicPen());
  const toggle = () => {
    if (penBusy()) return stop();
    setOpen(!open());
    if (open()) void import("./index").then((m) => m.warmPen());
  };
  const solveIt = () => {
    setOpen(false);
    void import("../solve").then((m) => m.solve()).catch(() => showToast("Solve this needs the AI assistant"));
  };
  return (
    <Show when={show()}>
      <div class="pen-menu">
        <button
          class="btn totext"
          title={penBusy() ? "Stop the AI" : "AI: solve, fix or visualize what you selected"}
          aria-haspopup="menu"
          aria-expanded={open()}
          disabled={busy() && !penBusy()}
          onClick={toggle}
        >
          <Icon name={penBusy() ? "close" : "smartink"} size={18} />
          <span>{penBusy() ? "Stop" : busy() ? "Working…" : "AI"}</span>
          <Show when={!busy()}><Icon name="down" size={14} /></Show>
        </button>
        <Show when={open()}>
          <div class="pen-pop surface" role="menu" onPointerDown={(e) => e.stopPropagation()}>
            <Show when={ink()}>
              <button type="button" role="menuitem" class="pen-item" onClick={solveIt}>
                Solve this<span class="pen-item-note">written below it</span>
              </button>
            </Show>
            <Show when={ink() && !student()}>
              <button type="button" role="menuitem" class="pen-item" onClick={toMath}>
                Convert to maths<span class="pen-item-note">typed, in place</span>
              </button>
            </Show>
            <Show when={!student()}>
              <button type="button" role="menuitem" class="pen-item" onClick={() => pen("", { fix: true })}>
                Fix this<span class="pen-item-note">redrawn clean, in place</span>
              </button>
              <div class="pen-sep" />
              <For each={DRAWS}>
                {(a) => <button type="button" role="menuitem" class="pen-item" onClick={() => pen(a.prompt)}>{a.label}</button>}
              </For>
              <form class="pen-ask" onSubmit={(e) => { e.preventDefault(); if (ask().trim()) pen(ask().trim(), { onPage: true }); }}>
                <input
                  ref={input}
                  type="text"
                  placeholder="Ask anything about this…"
                  aria-label="Ask the AI about the selection"
                  value={ask()}
                  onInput={(e) => setAsk(e.currentTarget.value)}
                  // Keep Delete, Backspace and the board's shortcuts in the box.
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") setOpen(false); }}
                />
                {/* Voice: dictate the ask into the box (renders nothing when voice is off). */}
                <MicButton
                  target={() => input}
                  size={32}
                  label="Say what to do with it"
                  options={() => ({ onFinal: () => setAsk(input.value) })}
                />
                <button type="submit" class="pen-go" aria-label="Do it" disabled={!ask().trim()}>
                  <Icon name="next" size={16} />
                </button>
              </form>
            </Show>
          </div>
        </Show>
      </div>
    </Show>
  );
}
