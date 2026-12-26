// Pictures of Smart Objects for the page thumbnails (slidePictures.ts).
// One the lesson file already has is shown as it is. Taking one costs a hidden
// frame on the board's own thread, so they are taken one at a time, those on
// screen first, the rest once the board is left alone, and never while the pen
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
  /** The picture the lesson file has of it, and whether it still looks like that. */
  saved?(what: T): SavedPicture<P> | null;
  /** A picture was taken (not one from the file). */
  taken?(what: T, pic: P): void;
}

export interface SavedPicture<P> {
  fresh: boolean;
  /** Decode it; null (and it is not offered again) when that fails. */
  load(): Promise<P | null>;
}

/** Pictures kept: about 0.6 MB each at thumbnail size. */
const KEEP = 72;
/** Wait after the last stroke or step before the first picture starts. */
const QUIET_MS = 1200;
/** The same for one nobody is looking at. */
const AHEAD_MS = 5000;
/** An object already pictured (its state keeps changing in class) waits this long. */
const AGAIN_MS = 1500;
const RETRY_MS = 250;
/** How long frames are watched before a picture, and the pause when there are none. */
const LOOK_MS = 300;
const UNPAINTED_MS = 1000;
const TRIES = 2;
/** A picture that lost its frames this often is kept anyway: the object is just heavy. */
const LOST = 3;

interface Job<T, W> { what: T; id: string; after: number; waiting: Map<W, () => void>; ahead?: boolean }

/** `W` is who waits for a picture: a thumbnail's canvas. */
export class ThumbPictures<T, P, W> {
  private kept = new Map<string, P>();
  /** The last picture of each object, shown until its new one is ready. */
  private last = new Map<string, string>();
  private failed = new Map<string, number>();
  private lost = new Map<string, number>();
  private paintedAt = 0;
  private jobs = new Map<string, Job<T, W>>();
  private loading = new Map<string, Promise<void>>();
  private shown = new Set<W>();
  private running = false;
  /** Goes up with every lesson. */
  private epoch = 0;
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
    const saved = this.src.saved?.(what);
    if (saved && (saved.fresh || !old)) void this.load(id, saved.fresh ? key : `old ${id}`, saved).then(redraw);
    if (saved?.fresh) return old;
    if ((this.failed.get(key) ?? 0) < TRIES) {
      let job = this.jobs.get(key);
      if (!job) {
        // How it looked before is not wanted any more, only how it looks now.
        const before = [...this.jobs].find(([, j]) => j.id === id && j.ahead && !j.waiting.size);
        if (before) this.jobs.delete(before[0]);
        this.jobs.set(key, (job = { what, id, after: old ? Date.now() + AGAIN_MS : 0, waiting: new Map(), ahead: !!before }));
      }
      job.waiting.set(who, redraw);
      this.pump();
    }
    return old;
  }

  /** Take this one too, though nobody waits for it: after a longer pause. */
  ahead(id: string, key: string, what: T) {
    if (this.kept.has(key) || (this.failed.get(key) ?? 0) >= TRIES || this.src.saved?.(what)?.fresh) return;
    const job = this.jobs.get(key);
    if (job) job.ahead = true;
    else this.jobs.set(key, { what, id, after: 0, waiting: new Map(), ahead: true });
    this.pump();
  }

  /** Another lesson: its objects may go by the same names. */
  clear() {
    for (const m of [this.kept, this.last, this.failed, this.lost, this.jobs, this.loading]) m.clear();
    this.epoch++;
  }

  /** Everything that waits asks again (the file's pictures were just read). */
  again() {
    for (const redraw of [...this.jobs.values()].flatMap((j) => [...j.waiting.values()])) redraw();
  }

  /** A picture from the lesson file: no hidden frame. */
  private load(id: string, key: string, saved: SavedPicture<P>): Promise<void> {
    let p = this.loading.get(key);
    if (!p) {
      const epoch = this.epoch;
      p = saved.load().catch(() => null).then((pic) => {
        if (epoch !== this.epoch) return;
        this.loading.delete(key);
        if (pic !== null) this.keep(id, key, pic);
      });
      this.loading.set(key, p);
    }
    return p;
  }

  private keep(id: string, key: string, pic: P) {
    this.kept.set(key, pic);
    this.last.set(id, key);
    while (this.kept.size > KEEP) this.kept.delete(this.kept.keys().next().value as string);
  }

  /** `who` is about to ask for everything it shows again. */
  forget(who: W) {
    for (const [key, job] of this.jobs) {
      job.waiting.delete(who);
      if (!job.waiting.size && !job.ahead) this.jobs.delete(key);
    }
  }

  /** Whether `who` is on screen: only those get pictures. */
  show(who: W, on: boolean) {
    if (on) this.shown.add(who);
    else this.shown.delete(who);
    if (on) this.pump();
  }

  /** What is on screen first, then what was asked for ahead. */
  private next(): [string, Job<T, W>, number] | number | null {
    let soonest = Infinity;
    let ahead: [string, Job<T, W>, number] | null = null;
    for (const [key, job] of this.jobs) {
      const seen = [...job.waiting.keys()].some((w) => this.shown.has(w));
      if (!seen && !job.ahead) continue;
      if (job.after > Date.now()) soonest = Math.min(soonest, job.after);
      else if (seen) return [key, job, QUIET_MS];
      else ahead ??= [key, job, AHEAD_MS];
    }
    return ahead ?? (soonest === Infinity ? null : soonest - Date.now());
  }

  private pump() {
    clearTimeout(this.timer);
    if (this.running) return;
    const next = this.next();
    if (next === null) return;
    if (typeof next === "number") this.timer = setTimeout(() => this.pump(), next);
    else if (this.src.busy(next[2])) this.timer = setTimeout(() => this.pump(), RETRY_MS);
    else void this.run(next[0], next[1]);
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
    const epoch = this.epoch;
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
    const watch = setInterval(() => (disturbed() || epoch !== this.epoch) && stop.abort(), 30);
    const pic = await this.src.take(job.what, stop.signal).catch(() => null);
    clearInterval(watch);
    this.running = false;
    if (epoch !== this.epoch) return this.pump(); // of the lesson that was open before
    if (flowing()) this.paintedAt = Date.now();
    else if (pic !== null) {
      const n = (this.lost.get(key) ?? 0) + 1;
      this.lost.set(key, n);
      if (n < LOST) return void (this.timer = setTimeout(() => this.pump(), UNPAINTED_MS));
    }
    if (pic !== null) {
      this.keep(job.id, key, pic);
      this.src.taken?.(job.what, pic);
    } else if (!stop.signal.aborted) {
      this.failed.set(key, (this.failed.get(key) ?? 0) + 1);
    }
    if (pic !== null || (this.failed.get(key) ?? 0) >= TRIES) {
      // Not `job`: a thumbnail drawn again meanwhile waits in a new one.
      const waiting = this.jobs.get(key)?.waiting;
      this.jobs.delete(key);
      if (pic !== null && waiting) for (const redraw of waiting.values()) redraw();
    }
    this.pump();
  }
}
