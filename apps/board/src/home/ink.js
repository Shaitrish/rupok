// Deterministic stroke animation for the landing explainers.
// A scene is a timeline of strokes, text and effects; render(t) draws the
// state at time t, so playback, looping and scrubbing are all the same call.

export const DPR = Math.min(devicePixelRatio || 1, 2);

// The pen's voice, shared by every chapter: noise band-passed low and wide,
// then low-passed so no hiss gets through. Soft in, slow out, quiet ceiling.
/** [band-pass Hz, Q] for chalk, marker or pencil. */
export const writeTone = (kind) => (kind === "marker" ? [520, 0.7] : kind === "pencil" ? [1000, 0.6] : [760, 0.6]);
/** Pen speed in ink px/ms → gain. */
export const writeLevel = (speed) => 0.09 * Math.min(1, Math.sqrt(Math.max(0, speed) / 0.8));
/** setTargetAtTime constants (s) for rising and falling gain. */
export const WRITE_IN = 0.03, WRITE_OUT = 0.09;
/** The low-pass that sits between the band-pass and the gain. */
export function writeLp(ac) {
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass"; lp.frequency.value = 1400; lp.Q.value = 0.5;
  return lp;
}

// The recorded stylus-on-glass loop, fetched once sound is on. Until it has loaded
// the filtered noise above stands in.
let sampleP = null, sample = null;
const REC_GAIN = 4; // the loop is levelled to -20 LUFS; this sits it with the noise ceiling
function loadSample(ac) {
  sampleP ??= fetch("/sfx/write-stylus.mp3").then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b))
    .then((buf) => (sample = buf)).catch(() => null);
  return sampleP;
}

/** A looping writing voice into `dest`; `noise` is the module's noise buffer for the stand-in. */
export function writeVoice(ac, dest, noise) {
  loadSample(ac);
  const gain = ac.createGain();
  gain.gain.value = 0;
  gain.connect(dest);
  let src = null, bp = null, lp = null, rec = false, cur = 0, kind = "chalk";
  const build = () => {
    if (src) { try { src.stop(); } catch { /* not started */ } src.disconnect(); bp?.disconnect(); lp?.disconnect(); }
    rec = !!sample;
    src = ac.createBufferSource(); src.buffer = sample ?? noise; src.loop = true;
    if (rec) { bp = lp = null; src.connect(gain); }
    else {
      bp = ac.createBiquadFilter(); bp.type = "bandpass"; [bp.frequency.value, bp.Q.value] = writeTone(kind);
      lp = writeLp(ac); src.connect(bp).connect(lp).connect(gain);
    }
    src.start(0, Math.random() * src.buffer.duration);
  };
  build();
  return {
    kind(k) { kind = k; if (bp) [bp.frequency.value, bp.Q.value] = writeTone(k); },
    /** Pen speed in ink px/ms; 0 when the pen is up. */
    speed(sp) {
      const v = writeLevel(sp) * (sample ? REC_GAIN : 1);
      if (Math.abs(v - cur) < 1e-3) return;
      // Each stroke starts fresh, at a random point of the recording, so no two sound alike.
      if (cur < 1e-3 && v > 0 && (sample || rec)) build();
      const t = ac.currentTime;
      // The recording follows the pen tightly: 12 ms in, 35 ms out (the noise stand-in stays softer).
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(v, t, rec ? (v > cur ? 0.012 : 0.035) : v > cur ? WRITE_IN : WRITE_OUT);
      if (rec) src.playbackRate.setTargetAtTime(0.9 + 0.2 * Math.min(1, sp / 0.8), t, 0.03); // a faster stroke pitches up a touch
      cur = v;
    },
    stop() {
      try { src.stop(); } catch { /* already stopped */ }
      src.disconnect(); bp?.disconnect(); lp?.disconnect(); gain.disconnect();
    },
  };
}

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Catmull-Rom through the points, k samples per segment. */
export function smooth(pts, k = 6) {
  if (pts.length < 3) return pts;
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** A hand's wobble: low-frequency drift, not jitter. */
export function wobble(pts, amp, seed = 1) {
  const r = rng(seed);
  let ox = 0, oy = 0, vx = 0, vy = 0;
  return pts.map(([x, y]) => {
    vx = vx * 0.85 + (r() - 0.5) * amp * 0.35;
    vy = vy * 0.85 + (r() - 0.5) * amp * 0.35;
    ox = (ox + vx) * 0.9;
    oy = (oy + vy) * 0.9;
    return [x + ox, y + oy];
  });
}

export const ellipse = (cx, cy, rx, ry, { n = 72, a0 = -Math.PI / 2, turn = 1.04, rot = 0 } = {}) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + turn * 2 * Math.PI * (i / n);
    const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
    return [cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)];
  });

export const seg = (x0, y0, x1, y1, n = 16) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);

export function rrect(x, y, w, h, r, n = 10) {
  const pts = [];
  const arc = (cx, cy, a0) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (Math.PI / 2) * (i / n);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  arc(x + w - r, y + r, -Math.PI / 2);
  arc(x + w - r, y + h - r, 0);
  arc(x + r, y + h - r, Math.PI / 2);
  arc(x + r, y + r, Math.PI);
  pts.push([x + w - r, y]);
  // Densify the long edges so wobble bends them.
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) out.push(...seg(...pts[i], ...pts[i + 1], Math.max(1, Math.round(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) / 8))).slice(0, -1));
  out.push(pts[pts.length - 1]);
  return out;
}

// ------------------------------------------------------ handwriting font ---
// Digits and maths signs as pen strokes in a box 0.6 wide, 1 tall (baseline 1).
const G = {
  "0": [ellipse(0.3, 0.5, 0.26, 0.48, { n: 24, turn: 1.02 })],
  "1": [[[0.1, 0.24], [0.32, 0.02], [0.32, 1]]],
  "2": [[[0.04, 0.24], [0.14, 0.06], [0.32, 0], [0.5, 0.08], [0.54, 0.26], [0.42, 0.5], [0.04, 1], [0.6, 0.99]]],
  "3": [[[0.04, 0.12], [0.24, 0], [0.48, 0.06], [0.52, 0.25], [0.28, 0.45], [0.52, 0.58], [0.56, 0.8], [0.36, 1], [0.04, 0.9]]],
  "4": [[[0.44, 1], [0.44, 0], [0.02, 0.68], [0.62, 0.68]]],
  "5": [[[0.55, 0.01], [0.14, 0], [0.09, 0.44], [0.34, 0.37], [0.55, 0.55], [0.55, 0.84], [0.32, 1], [0.04, 0.92]]],
  "6": [[[0.5, 0.04], [0.22, 0.28], [0.06, 0.66], [0.2, 0.98], [0.46, 0.95], [0.56, 0.72], [0.36, 0.54], [0.08, 0.64]]],
  "7": [[[0.02, 0.01], [0.6, 0], [0.22, 1]]],
  "8": [ellipse(0.3, 0.26, 0.22, 0.25, { n: 20, a0: Math.PI / 2 }), ellipse(0.3, 0.75, 0.27, 0.25, { n: 20, a0: -Math.PI / 2 })],
  "9": [ellipse(0.3, 0.28, 0.25, 0.27, { n: 20, a0: 0 }), [[0.55, 0.28], [0.48, 1]]],
  x: [[[0.04, 0.38], [0.56, 1]], [[0.56, 0.38], [0.04, 1]]],
  y: [[[0.04, 0.38], [0.3, 0.84]], [[0.56, 0.38], [0.12, 1.32]]],
  "+": [[[0.3, 0.36], [0.3, 0.96]], [[0.02, 0.66], [0.58, 0.66]]],
  "-": [[[0.06, 0.66], [0.54, 0.66]]],
  "=": [[[0.04, 0.54], [0.56, 0.54]], [[0.04, 0.8], [0.56, 0.8]]],
};
const ADV = { " ": 0.34, "1": 0.5, "-": 0.66, "=": 0.72, "+": 0.72 };

// ------------------------------------------------------------- timeline ---
const len = (pts) => {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return c;
};

export class Timeline {
  constructor() {
    this.items = [];
    this.t = 0;
  }
  wait(ms) {
    this.t += ms;
    return this;
  }
  /** A pen stroke drawn at `speed` px per ms. */
  stroke(pts, { w = 3, c = "ink", speed = 0.75, gap = 90, fill = null, chalk = false, tag = null } = {}) {
    const cum = len(pts);
    const t0 = this.t, t1 = t0 + Math.max(60, cum[cum.length - 1] / speed);
    this.items.push({ kind: "stroke", pts, cum, w, c, fill, chalk, t0, t1, tag });
    this.t = t1 + gap;
    return this;
  }
  /** Text revealed left to right, as if written. */
  text(str, x, y, { font = "600 18px Inter Variable, Inter, sans-serif", c = "ink", dur = 420, gap = 120, align = "left", tag = null } = {}) {
    const t0 = this.t;
    this.items.push({ kind: "text", str, x, y, font, c, align, t0, t1: t0 + dur, tag });
    this.t = t0 + dur + gap;
    return this;
  }
  /** Handwritten digits and signs from the stroke font. */
  hand(str, x, y, size, { c = "ink", w = 3.2, speed = 0.55, seed = 3, gap = 40, tag = null } = {}) {
    let cx = x;
    [...str].forEach((ch, i) => {
      for (const s of G[ch] ?? []) {
        const pts = wobble(smooth(s.map(([u, v]) => [cx + u * size, y + (v - 1) * size]), 5), size * 0.03, seed + i * 7);
        this.stroke(pts, { w, c, speed, gap: 30, tag });
      }
      cx += (ADV[ch] ?? 0.7) * size;
      this.t += gap;
    });
    return cx;
  }
  /** A custom effect: draw(ctx, p, k) with p in 0..1 from t0 to t1, then held until `until`. */
  fx(dur, draw, { until = Infinity, gap = 0, tag = null } = {}) {
    const t0 = this.t;
    this.items.push({ kind: "fx", draw, t0, t1: t0 + dur, until: until === Infinity ? Infinity : t0 + until, tag });
    this.t = t0 + dur + gap;
    return this;
  }
  /** Same as fx but does not advance the clock (runs in parallel). */
  at(t0, dur, draw, until = Infinity) {
    this.items.push({ kind: "fx", draw, t0, t1: t0 + dur, until: until === Infinity ? Infinity : t0 + until });
    return this;
  }
}

/** Where the pen is at time t: the tip of whatever is being drawn. */
export function tip(tl, t) {
  let last = null;
  for (const it of tl.items) {
    if (it.kind === "stroke") {
      if (t < it.t0) break;
      if (t <= it.t1) return { ...pointAt(it, (t - it.t0) / (it.t1 - it.t0)), active: true, c: it.c };
      last = { ...pointAt(it, 1), active: false, c: it.c, end: it.t1 };
    } else if (it.kind === "text") {
      if (t < it.t0) break;
      if (t <= it.t1) return { x: textX(it, (t - it.t0) / (it.t1 - it.t0)), y: it.y - 6, active: true, c: it.c };
      last = { x: textX(it, 1), y: it.y - 6, active: false, c: it.c, end: it.t1 };
    }
  }
  return last;
}
let measureCtx;
function textW(it) {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  measureCtx.font = it.font;
  return (it._w ??= measureCtx.measureText(it.str).width);
}
const textX = (it, p) => (it.align === "center" ? it.x - textW(it) / 2 : it.align === "right" ? it.x - textW(it) : it.x) + textW(it) * p;

function pointAt(it, p) {
  const L = it.cum[it.cum.length - 1] * p;
  let i = 1;
  while (i < it.cum.length - 1 && it.cum[i] < L) i++;
  const a = it.pts[i - 1], b = it.pts[i], f = (L - it.cum[i - 1]) / (it.cum[i] - it.cum[i - 1] || 1);
  return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, i, f };
}

export function render(ctx, tl, t, pal, hidden = new Set()) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const it of tl.items) {
    if (t < it.t0 || (it.tag && hidden.has(it.tag))) continue;
    const p = Math.min(1, (t - it.t0) / (it.t1 - it.t0));
    if (it.kind === "stroke") {
      const { i, x, y } = pointAt(it, p);
      if (it.fill && p >= 1) {
        ctx.globalAlpha = Math.min(1, (t - it.t1) / 300) * (it.fillAlpha ?? 1);
        ctx.fillStyle = pal[it.fill] ?? it.fill;
        ctx.beginPath();
        it.pts.forEach(([px, py], k) => (k ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = pal[it.c] ?? it.c;
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(it.pts[0][0], it.pts[0][1]);
        for (let k = 1; k < i; k++) ctx.lineTo(it.pts[k][0], it.pts[k][1]);
        ctx.lineTo(x, y);
      };
      if (it.chalk) {
        // Chalk: a soft wide pass and a dry narrow one, slightly apart.
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = it.w * 1.6;
        path();
        ctx.stroke();
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = it.w * 0.8;
        ctx.setLineDash([it.w * 2.2, it.w * 0.5]);
        path();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      } else {
        ctx.lineWidth = it.w;
        path();
        ctx.stroke();
      }
    } else if (it.kind === "text") {
      ctx.font = it.font;
      ctx.fillStyle = pal[it.c] ?? it.c;
      ctx.textAlign = it.align;
      const w = textW(it);
      const left = it.align === "center" ? it.x - w / 2 : it.align === "right" ? it.x - w : it.x;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left - 4, it.y - 60, w * p + 4, 90);
      ctx.clip();
      ctx.fillText(it.str, it.x, it.y);
      ctx.restore();
      ctx.textAlign = "left";
    } else if (it.kind === "fx") {
      if (t > it.until) continue;
      ctx.save();
      it.draw(ctx, p, t - it.t0, pal);
      ctx.restore();
    }
  }
}

/** The magic pen (or a teacher's pen) at the tip. */
export function drawPen(ctx, x, y, pal, { magic = false, down = true } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.62);
  const lift = down ? 0 : -6;
  ctx.translate(0, lift);
  ctx.fillStyle = magic ? pal.mint : pal.ink;
  ctx.strokeStyle = pal.edge ?? pal.ink;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-5, -12);
  ctx.lineTo(-5, -50);
  ctx.quadraticCurveTo(-5, -56, 0, -56);
  ctx.quadraticCurveTo(5, -56, 5, -50);
  ctx.lineTo(5, -12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.paper;
  ctx.fillRect(-5, -20, 10, 4);
  ctx.restore();
}

// ------------------------------------------------------------- player ---
/** Loops a scene on a canvas while it is on screen. */
export function player(canvas, build, { W, H, pal, hold = 2200, magic = true, pen = true, onFrame, bg } = {}) {
  const ctx = canvas.getContext("2d");
  let tl = build();
  let L = tl.t + hold;
  let visible = false, start = performance.now(), raf = 0, scrub = null;
  const fit = () => {
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * DPR));
    canvas.height = Math.max(1, Math.round(r.height * DPR));
  };
  const frame = (now) => {
    raf = 0;
    const t = scrub ?? (now - start) % L;
    const s = Math.min(canvas.width / W, canvas.height / H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (bg) {
      ctx.fillStyle = pal()[bg] ?? bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.setTransform(s, 0, 0, s, (canvas.width - W * s) / 2, (canvas.height - H * s) / 2);
    const P = pal();
    // Fade out before the loop restarts.
    ctx.globalAlpha = 1;
    const out = L - t < 350 && scrub == null ? (L - t) / 350 : 1;
    ctx.globalAlpha = out;
    render(ctx, tl, t, P);
    const tp = tip(tl, t);
    if (pen && tp && (tp.active || t - tp.end < 500)) {
      ctx.globalAlpha = out * (tp.active ? 1 : 1 - (t - tp.end) / 500);
      drawPen(ctx, tp.x, tp.y, P, { magic, down: tp.active });
    }
    ctx.globalAlpha = 1;
    onFrame?.(t, tp, L);
    if (visible) raf = requestAnimationFrame(frame);
  };
  fit();
  new ResizeObserver(() => {
    fit();
    if (!raf) raf = requestAnimationFrame(frame);
  }).observe(canvas);
  new IntersectionObserver(([e]) => {
    const was = visible;
    visible = e.isIntersecting;
    if (visible && !was) {
      start = performance.now();
      if (!raf) raf = requestAnimationFrame(frame);
    }
  }, { threshold: 0.15 }).observe(canvas);
  return {
    get length() { return L; },
    seek(t) { scrub = t; if (!raf) raf = requestAnimationFrame(frame); },
    play() { scrub = null; start = performance.now(); },
    rebuild() { tl = build(); L = tl.t + hold; },
  };
}
