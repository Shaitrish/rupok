// The Magic pen tool (dock, Tools, the pen menu): drag a box on the page, or
// tap where the drawing should start, then type or say what to draw. The pen
// draws it there, live (index.ts). The quick way to ask the AI for a drawing,
// without opening the chat.

import { Show, createEffect, createSignal, on, onMount } from "solid-js";
import { controller } from "../controller";
import { camera, pageIndex, showToast, tool } from "../state";
import { MicButton } from "../components/MicButton";
import { Icon } from "../components/Icon";
import { penAsk, penBusy, setPenAsk } from "./state";

/** Board-relative screen px of a pointer. */
function boardXY(e: PointerEvent): [number, number] {
  const r = controller.root.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
const toWorld = (sx: number, sy: number): [number, number] => {
  const [cx, cy, z] = camera();
  return [cx + sx / z, cy + sy / z];
};
const toScreen = (wx: number, wy: number): [number, number] => {
  const [cx, cy, z] = camera();
  return [(wx - cx) * z, (wy - cy) * z];
};

function Place() {
  const [drag, setDrag] = createSignal<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  let start: { id: number; x: number; y: number } | null = null;
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const [x, y] = boardXY(e);
    start = { id: e.pointerId, x, y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    const [x, y] = boardXY(e);
    if (drag() || Math.hypot(x - start.x, y - start.y) > 12) setDrag({ x0: start.x, y0: start.y, x1: x, y1: y });
  };
  const up = async (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    const d = drag(), s = start;
    start = null;
    setDrag(null);
    if (e.type === "pointercancel") return;
    const page = pageIndex() + 1;
    // A real box when dragged; a tap draws from there to the page's edges.
    if (d && Math.abs(d.x1 - d.x0) > 60 && Math.abs(d.y1 - d.y0) > 40) {
      const [x0, y0] = toWorld(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1));
      const [x1, y1] = toWorld(Math.max(d.x0, d.x1), Math.max(d.y0, d.y1));
      setPenAsk({ page, x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    } else {
      const [wx, wy] = toWorld(s.x, s.y);
      const { penBoxAt } = await import("./index");
      // No room left on this page: it draws on a new one (index.ts).
      setPenAsk({ page, ...(penBoxAt(wx, wy) ?? { x: wx, y: wy, w: 0, h: 0, full: true }) });
    }
  };
  return (
    <div class="mp-place" aria-label="Drag a box where the magic pen should draw" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <Show when={drag()}>
        {(d) => (
          <div
            class="mp-box"
            style={{
              left: `${Math.min(d().x0, d().x1)}px`, top: `${Math.min(d().y0, d().y1)}px`,
              width: `${Math.abs(d().x1 - d().x0)}px`, height: `${Math.abs(d().y1 - d().y0)}px`,
            }}
          />
        )}
      </Show>
    </div>
  );
}

/** Put the Magic pen away: its card and box go, the teacher's own pen is back. */
function putAway() {
  setPenAsk(null);
  if (tool() === "magic") controller.setTool("pen");
}

function Ask(props: { a: { page: number; x: number; y: number; w: number; h: number; about?: boolean; full?: boolean } }) {
  const [text, setText] = createSignal("");
  let input!: HTMLInputElement;
  onMount(() => input.focus());
  const rect = () => {
    const [l, t] = toScreen(props.a.x, props.a.y);
    const z = camera()[2];
    return { l, t, w: props.a.w * z, h: props.a.h * z };
  };
  const go = async () => {
    const prompt = text().trim();
    if (!prompt) return;
    const a = props.a;
    try {
      const m = await import("./index");
      const work = a.about ? m.drawAboutSelection(prompt, { onPage: true }) : m.magicDraw(prompt, a.full ? null : { x: a.x, y: a.y, w: a.w, h: a.h });
      // It has read the selection: the teacher's pen is back while it draws.
      putAway();
      await work;
    } catch (e: any) {
      showToast(`Magic pen: ${e?.message ?? e}`);
    }
  };
  return (
    <>
      <div class="mp-box" classList={{ hidden: !!props.a.full }} style={{ left: `${rect().l}px`, top: `${rect().t}px`, width: `${rect().w}px`, height: `${rect().h}px` }} />
      <form
        class="mp-ask surface"
        style={{ left: `${Math.max(8, rect().l)}px`, top: `${Math.max(8, rect().t + 12)}px` }}
        onSubmit={(e) => { e.preventDefault(); void go(); }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <Icon name="magicPen" size={20} />
        <input
          ref={input}
          type="text"
          placeholder={props.a.about ? "What should the pen do with this?" : props.a.full ? "This page is full. What to draw on a new one?" : "What should the pen draw?"}
          aria-label="What should the magic pen draw"
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
          // Keep Delete, Backspace and the board's shortcuts in the box.
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") putAway(); }}
        />
        <MicButton target={() => input} size={32} showLang label="Say what to draw" options={() => ({ onFinal: () => setText(input.value) })} />
        <button type="submit" class="pen-go" aria-label="Draw it" disabled={!text().trim()}><Icon name="next" size={16} /></button>
        <button type="button" class="mp-ask-x" aria-label="Close the magic pen" title="Close  ·  Esc" onClick={putAway}><Icon name="close" size={16} /></button>
      </form>
    </>
  );
}

export default function MagicPenTool() {
  // Picking another tool puts the card away too.
  createEffect(on(tool, (t) => { if (t !== "magic") setPenAsk(null); }, { defer: true }));
  // An assistant takes seconds to start: do it while the teacher is asking.
  createEffect(on(() => tool() === "magic", (picked) => { if (picked) void import("./index").then((m) => m.warmPen()); }, { defer: true }));
  return (
    <div class="mp-layer" classList={{ placing: tool() === "magic" && !penAsk() && !penBusy() }}>
      <Show when={tool() === "magic" && !penAsk() && !penBusy()}><Place /></Show>
      <Show when={penAsk()?.page === pageIndex() + 1 ? penAsk() : null}>{(a) => <Ask a={a()} />}</Show>
    </div>
  );
}
