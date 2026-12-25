// When the board saves the open lesson by itself. No DOM here, so node can
// test it.
//
// Never mid-stroke or between two quick steps: a save serialises the whole
// lesson (tens to hundreds of ms on a big one) and would delay what comes
// next. It waits for a 1 s pause; after 30 s without a save, a 0.4 s pause
// (longer than the gaps between strokes of a word) will do; after 2 min, any
// gap (docs/performance.md).
//
// Never two at once: until the browser has stored a save, the lesson still
// counts as unsaved. A lesson that takes as long to save as the time between
// two looks would be saved again and again, each save holding up the one
// before it: a full core and gigabytes of memory for minutes.

/** Look this often. */
export const AUTOSAVE_LOOK_MS = 250;

/** `save` stores the lesson if it changed; `busy(ms)`: the board was in use
 * within the last `ms`; `since()`: ms since the last save. */
export function autosaveTick(save: () => Promise<unknown>, busy: (ms: number) => boolean, since: () => number): () => void {
  let saving = false;
  return () => {
    const due = since();
    if (saving || busy(due > 120000 ? 0 : due > 30000 ? 400 : 1000)) return;
    saving = true;
    void save().finally(() => (saving = false));
  };
}
