// Live class sync (spec/partner-panel.md, "Live class sync"): while a
// partner panel is connected and the open lesson was shared with it
// (`lesson.share`), the lesson's changes reach Rupok Cloud in batches, never
// per stroke (founder rule): one push after the pen has rested ~2.5 s, or on
// a page change, in idle time. Meanwhile the autosave's own cloud pushes
// (every ~1 s pause) are held back (library/session.ts `setCloudHold`).
//
// `CloudPacer` is the pure rule (test/partner.test.ts); `ClassSync` wires it
// to the board with a 500 ms timer that does nothing while the pen writes.

/** Pen rest before a push. */
export const SYNC_IDLE_MS = 2500;
/** Pen rest before a page-change push (between strokes, never during one). */
export const SYNC_PAGE_IDLE_MS = 150;
/** Never two pushes closer than this. */
export const SYNC_MIN_GAP_MS = 1000;

export interface PacerInput {
  now: number;
  /** The board's revision and the last saved (pushed) one. */
  revision: number;
  saved: number;
  page: number;
  /** The pen has rested SYNC_IDLE_MS / SYNC_PAGE_IDLE_MS. */
  idleLong: boolean;
  idleShort: boolean;
  /** A push is still running. */
  busy: boolean;
}

export class CloudPacer {
  private page = -1;
  private last = -Infinity;

  /** Is a push due now? */
  due(i: PacerInput): boolean {
    const turned = this.page >= 0 && i.page !== this.page;
    const dirty = i.revision !== i.saved;
    if (!dirty) {
      this.page = i.page;
      return false;
    }
    if (i.busy || i.now - this.last < SYNC_MIN_GAP_MS) return false;
    if (i.idleLong || (turned && i.idleShort)) {
      this.page = i.page;
      this.last = i.now;
      return true;
    }
    return false;
  }

  reset() {
    this.page = -1;
    this.last = -Infinity;
  }
}

export interface ClassSyncDeps {
  /** Sync now? (panel connected and the open lesson shared with it). */
  active: () => boolean;
  revision: () => number;
  saved: () => number;
  page: () => number;
  penBusy: (idleMs: number) => boolean;
  /** Push the open lesson to Rupok Cloud (library/session.ts `pushCloudNow`). */
  push: () => Promise<void>;
  /** Hold the autosave's own cloud pushes while active. */
  hold: (fn: (() => boolean) | null) => void;
}

export class ClassSync {
  private pacer = new CloudPacer();
  private timer: ReturnType<typeof setInterval> | undefined;
  private busy = false;
  private d: ClassSyncDeps;

  constructor(d: ClassSyncDeps) {
    this.d = d;
  }

  start() {
    if (this.timer !== undefined) return;
    this.d.hold(() => this.d.active());
    this.timer = setInterval(() => this.tick(), 500);
  }

  stop() {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
    this.d.hold(null);
    this.pacer.reset();
  }

  private tick() {
    // Cheap while the pen writes: one comparison, nothing else.
    if (this.d.penBusy(0) || !this.d.active()) return;
    const due = this.pacer.due({
      now: Date.now(),
      revision: this.d.revision(),
      saved: this.d.saved(),
      page: this.d.page(),
      idleLong: !this.d.penBusy(SYNC_IDLE_MS),
      idleShort: !this.d.penBusy(SYNC_PAGE_IDLE_MS),
      busy: this.busy,
    });
    if (!due) return;
    this.busy = true;
    const run = () => {
      // The pen may have come back while we waited for idle time.
      if (this.d.penBusy(SYNC_PAGE_IDLE_MS)) {
        this.busy = false;
        return;
      }
      this.d.push().catch((e) => console.warn("[rupok partner] class sync", e)).finally(() => (this.busy = false));
    };
    const ric = (globalThis as any).requestIdleCallback as ((cb: () => void, o: { timeout: number }) => number) | undefined;
    if (ric) ric(run, { timeout: 1000 });
    else setTimeout(run, 50);
  }
}
