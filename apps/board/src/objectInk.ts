// The board's side of ink and build steps. Around each step change it asks the
// slide's frame (objectInkFrame.js) what became of the things under the ink,
// and gives the engine the marks that go (inkSteps.ts decides). The answer
// takes a frame or two; the engine remembers it, so the next time the ink
// changes with the step itself.

import type { Controller } from "./controller";
import { type Mark, goners, marksOf, questions } from "./inkSteps";
import { type DomItem, isView } from "./state";

interface Ask {
  id: string; from: number; to: number; marks: Mark[]; frame: { w: number; h: number };
  /** What waits for the first answer, or for none. */
  first?: () => void;
}

/** A frame that says nothing this long will not: ink held for it goes. */
const PATIENCE_MS = 1000;

export class ObjectInk {
  private asks = new Map<number, Ask>();
  private last = 0;

  constructor(private c: Controller, private post: (id: string, msg: Record<string, unknown>) => void) {}

  /** Call before the object gets its new step; run the result after it has.
   * `then` runs when the frame has said what it knows. */
  before(o: DomItem, from: number, to: number, then?: () => void): () => void {
    const nothing = () => then?.();
    if (isView() || from === to) return nothing;
    const marks = marksOf(JSON.parse(this.c.board.ink_marks_json(32)));
    if (!marks.length) return nothing;
    // Going back, ink made since is off by default: not before we know.
    if (to < from) this.c.board.hold_ink();
    const ask = ++this.last;
    const a: Ask = { id: o.id, from, to, marks, frame: { w: o.w, h: o.h } };
    a.first = () => {
      a.first = undefined;
      then?.();
    };
    this.asks.set(ask, a);
    this.asks.delete(ask - 8);
    this.post(o.id, { type: "ink", marks: questions(marks, o) });
    setTimeout(() => {
      if (!a.first) return;
      if (ask === this.last) this.c.board.step_ink(o.id, from, to, [], []);
      a.first();
    }, PATIENCE_MS);
    return () => this.post(o.id, { type: "ink", ask });
  }

  /** The frame's answer: at once, and again when the step has settled. An
   * object can only speak for the marks it was asked about. */
  message(id: string, msg: { ask?: unknown; fates?: unknown }) {
    const a = this.asks.get(msg.ask as number);
    if (!a || a.id !== id || !Array.isArray(msg.fates)) return;
    const gone = goners(a.marks, msg.fates, a.frame);
    const ids = (on: boolean) => a.marks.filter((_, i) => gone[i] === on).flatMap((m) => m.ids);
    this.c.board.step_ink(id, a.from, a.to, ids(true), ids(false));
    a.first?.();
  }
}
