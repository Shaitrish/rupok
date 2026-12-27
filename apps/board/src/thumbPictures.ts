// Pictures of Smart Objects for the page thumbnails (components/PageThumb.tsx).
// Taking one costs a hidden frame on the board's own thread, so they are taken
// one at a time, only for thumbnails on screen, and never while the pen
// writes or the slide moves on: one that is under way when the pen comes down
// or a step is taken is dropped, and taken again after a pause. The same goes
// for a window that is not being painted (covered, minimised): objects that
// draw in animation frames would be pictured empty. No DOM here, so node can
// test it.

/** Where the pictures come from, and when the queue has to wait. */
export interface PictureSource<T, P> {
  /** Take the picture; null when the object did not answer or `signal` fired. */
  take(what: T, signal: AbortSignal): Promise<P | null>;
  /** The pen wrote or the slide moved on within the last `ms` (0: the pen is down now). */
  busy(ms: number): boolean;
  /** Watch the window's frames; the returned function says whether they kept coming. */
  frames(): () => boolean;
}

/** Pictures kept: about 0.6 MB each at thumbnail size. */
const KEEP = 72;
/** Wait after the last stroke or step before the first picture starts. */
const QUIET_MS = 1200;
/** An object already pictured (its state keeps changing in class) waits this long. */
const AGAIN_MS = 1500;
const RETRY_MS = 250;
/** How long frames are watched before a picture, and the pause when there are none. */
const LOOK_MS = 300;
const UNPAINTED_MS = 1000;
const TRIES = 2;
/** A picture that lost its frames this often is kept anyway: the object is just heavy. */
const LOST = 3;

interface Job<T, W> { what: T; id: string; after: number; waiting: Map<W, () => void> }

/** `W` is who waits for a picture: a thumbnail's canvas. */
export class ThumbPictures<T, P, W> {
  private kept = new Map<string, P>();
  /** The last picture of each object, shown until its new one is ready. */
  private last = new Map<string, string>();
  private failed = new Map<string, number>();
  private lost = new Map<string, number>();
  private paintedAt = 0;
  private jobs = new Map<string, Job<T, W>>();
  private shown = new Set<W>();
  private running = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  private src: PictureSource<T, P>;

  constructor(src: PictureSource<T, P>) {
    this.src = src;
  }

  /** The picture for `key`, or the object's previous one (or null) while it is
   * taken; `redraw` then runs. `id` names the object, `key` how it looks. */
  get(id: string, key: string, what: T, who: W, redraw: () => void): P | null {
    const hit = this.kept.get(key);
    if (hit !== undefined) {
      this.kept.delete(key); // most recently used last
      this.kept.set(key, hit);
      this.last.set(id, key);
      return hit;
    }
    const old = this.kept.get(this.last.get(id) ?? "") ?? null;
    if ((this.failed.get(key) ?? 0) < TRIES) {
      let job = this.jobs.get(key);
      if (!job) this.jobs.set(key, (job = { what, id, after: old ? Date.now() + AGAIN_MS : 0, waiting: new Map() }));
      job.waiting.set(who, redraw);
      this.pump();
    }
    return old;
  }

  /** `who` is about to ask for everything it shows again. */
  forget(who: W) {
    for (const [key, job] of this.jobs) {
      job.waiting.delete(who);
      if (!job.waiting.size) this.jobs.delete(key);
    }
  }

  /** Whether `who` is on screen: only those get pictures. */
  show(who: W, on: boolean) {
    if (on) this.shown.add(who);
    else this.shown.delete(who);
    if (on) this.pump();
  }

  private next(): [string, Job<T, W>] | number | null {
    let soonest = Infinity;
    for (const [key, job] of this.jobs) {
      if (![...job.waiting.keys()].some((w) => this.shown.has(w))) continue;
      if (job.after <= Date.now()) return [key, job];
      soonest = Math.min(soonest, job.after);
    }
    return soonest === Infinity ? null : soonest - Date.now();
  }

  private pump() {
    clearTimeout(this.timer);
    if (this.running) return;
    const next = this.next();
    if (next === null) return;
    if (typeof next === "number") this.timer = setTimeout(() => this.pump(), next);
    else if (this.src.busy(QUIET_MS)) this.timer = setTimeout(() => this.pump(), RETRY_MS);
    else void this.run(...next);
  }

  /** Whether the window is being painted, watching it for a moment unless it just was. */
  private async painted(): Promise<boolean> {
    if (Date.now() - this.paintedAt < UNPAINTED_MS) return true;
    const flowing = this.src.frames();
    await new Promise((r) => setTimeout(r, LOOK_MS));
    return flowing();
  }

  private async run(key: string, job: Job<T, W>) {
    this.running = true;
    const from = Date.now();
    const disturbed = () => this.src.busy(Date.now() - from);
    const painted = await this.painted();
    if (!painted || disturbed() || !this.jobs.has(key)) {
      this.running = false;
      this.timer = setTimeout(() => this.pump(), painted ? 0 : UNPAINTED_MS);
      return;
    }
    const flowing = this.src.frames();
    const stop = new AbortController();
    const watch = setInterval(() => disturbed() && stop.abort(), 30);
    const pic = await this.src.take(job.what, stop.signal).catch(() => null);
    clearInterval(watch);
    this.running = false;
    if (flowing()) this.paintedAt = Date.now();
    else if (pic !== null) {
      const n = (this.lost.get(key) ?? 0) + 1;
      this.lost.set(key, n);
      if (n < LOST) return void (this.timer = setTimeout(() => this.pump(), UNPAINTED_MS));
    }
    if (pic !== null) {
      this.kept.set(key, pic);
      this.last.set(job.id, key);
      while (this.kept.size > KEEP) this.kept.delete(this.kept.keys().next().value as string);
    } else if (!stop.signal.aborted) {
      this.failed.set(key, (this.failed.get(key) ?? 0) + 1);
    }
    if (pic !== null || (this.failed.get(key) ?? 0) >= TRIES) {
      this.jobs.delete(key);
      if (pic !== null) for (const redraw of job.waiting.values()) redraw();
    }
    this.pump();
  }
}
