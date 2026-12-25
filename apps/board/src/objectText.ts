// Tap the words of a slide in Prepare and type over them. The words are inside
// a Smart Object's sandboxed frame, so a small script there (objectTextFrame.js)
// finds them and shows the caret; here they are saved, with the same operation
// an AI uses (`edit_object_text`), as one undo step. What a frame says is only
// ever used on its own item.

import { createSignal } from "solid-js";
import type { Controller } from "./controller";
import { theme } from "./objects";
import { pageIndex, pages, showToast } from "./state";

/** The Smart Object whose words are being typed over: it takes the taps. */
export const [editingWords, setEditingWords] = createSignal<string | null>(null);

/** Longest text the operation takes (crates/rupok-live/src/items.rs). */
const MAX = 5000;

interface Words {
  id: string;
  page: string;
  /** As in the HTML, and which of how many places with these words. */
  text: string;
  nth: number;
  of: number;
  /** As the slide showed them, and as they are now. */
  shown: string;
  draft: string;
}

export class ObjectText {
  /** A tap the frame has not answered yet. */
  private asked: { id: string; other: () => void; timer: number } | null = null;
  private words: Words | null = null;

  constructor(private c: Controller, private post: (id: string, msg: Record<string, unknown>) => boolean) {
    // Any press on the app ends the typing; presses on the words stay in the frame.
    window.addEventListener("pointerdown", () => this.end(), { capture: true });
  }

  /** A tap at (x, y) of the object: type over the words there, or `other` on a
   * button or the like (and in a frame that does not answer). */
  tap(id: string, x: number, y: number, other: () => void) {
    this.answered();
    if (!this.post(id, { at: [x, y] })) return other();
    this.asked = { id, other, timer: window.setTimeout(() => this.answered()?.other(), 600) };
  }

  /** A tap waits for its answer, or words are being typed. */
  busy(): boolean {
    return !!(this.asked || this.words);
  }

  private answered() {
    const a = this.asked;
    if (a) clearTimeout(a.timer);
    this.asked = null;
    return a;
  }

  message(id: string, m: any) {
    if (this.asked?.id === id && m.found !== undefined) {
      const { other } = this.answered()!;
      const f = m.found;
      if (!f || typeof f.text !== "string" || typeof f.shown !== "string") return void (m.live && other());
      this.begin({ id, page: pages()[pageIndex()]?.id ?? "", text: f.text, nth: f.nth, of: f.of, shown: f.shown, draft: f.shown });
    } else if (this.words?.id === id) {
      if (typeof m.draft === "string") this.words.draft = m.draft.slice(0, MAX);
      if (!m.done) return;
      this.end(m.done === "cancel");
      // The press that ended it may be on the next words.
      if (Array.isArray(m.next)) this.tap(id, +m.next[0], +m.next[1], () => {});
    }
  }

  private begin(w: Words) {
    try {
      this.save(w, w.text); // the same words: only checks that they can be saved
    } catch {
      showToast("This slide's code writes these words. Ask the AI to change them.", 4500);
      return;
    }
    this.words = w;
    this.c.board.select_json("[]");
    setEditingWords(w.id);
    this.post(w.id, { edit: theme()["color.accent"] });
  }

  private save(w: Words, new_text: string) {
    const page = pages().findIndex((p) => p.id === w.page) + 1;
    return JSON.parse(this.c.board.live_apply(JSON.stringify({
      op: "edit_object_text", page, item_id: w.id, text: w.text, new_text, nth: w.nth, of: w.of,
    }), ""));
  }

  /** The object leaves the screen (another page): keep what was typed. */
  gone(id: string) {
    if (this.asked?.id === id) this.answered();
    if (this.words?.id === id) this.end(false, true);
  }

  /** Stop typing and keep the words, or put the old ones back. */
  end(cancel = false, gone = false) {
    const w = this.words;
    if (!w) return;
    this.words = null;
    setEditingWords(null);
    if (document.activeElement instanceof HTMLIFrameElement) document.activeElement.blur();
    if (!gone) this.post(w.id, { end: cancel ? "cancel" : "keep" });
    if (cancel || w.draft === w.shown) return;
    const save = () => {
      try {
        const r = this.save(w, w.draft);
        // The frame already shows new words of the slide itself; words in its
        // code need the slide to load again (World.tsx does that).
        if (r.in === "markup") this.c.objects.showing(w.id, r.bundle_id);
      } catch (e) {
        showToast("Couldn't save the new words, so the old ones are back.", 4500);
        console.warn("[rupok] edit_object_text", e);
        this.c.objects.reload(w.id);
      }
      this.c.sync(true);
    };
    if (gone) setTimeout(save); // not in the middle of the page change
    else save();
  }
}
