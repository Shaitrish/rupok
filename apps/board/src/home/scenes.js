// The stories the explainers tell, as timelines (ink.js).
import { Timeline, ellipse, rrect, seg, smooth, wobble } from "./ink.js";

export const CHALK = {
  board: "#17191c", ink: "#eef0f2", mint: "#3ee6b0", coral: "#ff8787", sky: "#74c0fc", sun: "#ffd43b",
  muted: "#8b939e", paper: "#17191c", edge: "#eef0f2", mint50: "rgba(62,230,176,.16)", sky50: "rgba(116,192,252,.13)",
  coral50: "rgba(255,135,135,.16)", surface: "#23282e", line: "#3a4048", onMint: "#04241b",
};

const F = (w, s) => `${w} ${s}px "Inter Variable", Inter, system-ui, sans-serif`;
const resample = (pts, n) => {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = c[c.length - 1];
  return Array.from({ length: n }, (_, k) => {
    const d = (L * k) / (n - 1);
    let i = 1;
    while (i < c.length - 1 && c[i] < d) i++;
    const f = (d - c[i - 1]) / (c[i] - c[i - 1] || 1);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
  });
};
const poly = (ctx, pts, upto = pts.length) => {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < upto; i++) ctx.lineTo(pts[i][0], pts[i][1]);
};
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const pop = (p) => 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2);

function chip(ctx, x, y, label, pal, { fill = pal.mint, fg = pal.onMint ?? "#04241b", s = 1, font = F(700, 15) } = {}) {
  ctx.font = font;
  const w = ctx.measureText(label).width + 26;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -16, w, 32, 16);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.fillText(label, 0, 5);
  ctx.restore();
}

// ------------------------------------------------------------ plant cell ---
/** The magic pen draws a plant cell: outline, then each part, then labels. */
export function plantCell(tl, { x = 0, y = 0, k = 1, chalk = false, speed = 1.1 } = {}) {
  const T = (pts) => pts.map(([px, py]) => [x + px * k, y + py * k]);
  const o = { chalk, speed };
  tl.stroke(T(wobble(rrect(150, 70, 340, 270, 48), 2.2, 11)), { ...o, w: 5 * k, c: "ink" });
  tl.stroke(T(wobble(rrect(168, 88, 304, 234, 36), 1.6, 12)), { ...o, w: 2.4 * k, c: "mint" });
  tl.wait(150);
  tl.stroke(T(wobble(ellipse(332, 218, 92, 62, { rot: 0.08 }), 2, 13)), { ...o, w: 3 * k, c: "sky", fill: "sky50" });
  tl.stroke(T(wobble(ellipse(236, 152, 38, 35), 1.4, 14)), { ...o, w: 3.4 * k, c: "coral", fill: "coral50" });
  tl.stroke(T(ellipse(240, 154, 11, 10, { turn: 1 })), { ...o, w: 2 * k, c: "coral", fill: "coral", gap: 40 });
  for (const [cx, cy, r, seed] of [[418, 128, 0.42, 1], [420, 292, -0.3, 2], [232, 282, 0.2, 3], [318, 116, -0.12, 4]]) {
    tl.stroke(T(wobble(ellipse(cx, cy, 24, 12, { rot: r }), 1, 20 + seed)), { ...o, w: 2.6 * k, c: "mint", fill: "mint50", gap: 30 });
    for (const d of [-9, 0, 9]) {
      const ax = cx + Math.cos(r) * d, ay = cy + Math.sin(r) * d;
      tl.stroke(T(seg(ax - Math.sin(r) * 6, ay + Math.cos(r) * 6, ax + Math.sin(r) * 6, ay - Math.cos(r) * 6, 3)), { ...o, w: 1.8 * k, c: "mint", gap: 10 });
    }
  }
  tl.stroke(T(wobble(ellipse(436, 210, 21, 10, { rot: 1.25 }), 0.8, 31)), { ...o, w: 2.4 * k, c: "sun", gap: 20 });
  tl.stroke(T(smooth([[432, 194], [440, 200], [430, 206], [440, 213], [430, 220], [438, 226]], 3)), { ...o, w: 1.6 * k, c: "sun" });
  tl.wait(200);
  const lab = (pts, tx, ty, label, align) => {
    tl.stroke(T(pts), { ...o, w: 1.8 * k, c: "muted", gap: 30, speed: 1.6 });
    tl.text(label, x + tx * k, y + ty * k, { font: F(650, 17 * k), c: "ink", align, dur: 360, gap: 60 });
  };
  lab(seg(482, 96, 540, 74, 4), 548, 80, "Cell wall", "left");
  lab(seg(200, 138, 120, 112, 4), 112, 117, "Nucleus", "right");
  lab(seg(406, 236, 540, 262, 4), 548, 268, "Vacuole", "left");
  lab(seg(210, 288, 120, 320, 4), 112, 326, "Chloroplast", "right");
  return tl;
}

// ------------------------------------------------------------ solve this ---
/** The teacher writes a problem, selects it, taps AI ▾ → Solve this, and the
 * working is written below it in handwriting. */
export function solveThis(tl, { x = 0, y = 0, k = 1, chalk = false, menuAt = null } = {}) {
  tl.hand("3x+5=20", x + 40 * k, y + 92 * k, 50 * k, { c: "ink", w: 4 * k, speed: 0.75 });
  tl.wait(250);
  const box = [x + 24 * k, y + 30 * k, 330 * k, 82 * k];
  tl.fx(500, (ctx, p, _, pal) => {
    ctx.strokeStyle = pal.mint;
    ctx.lineWidth = 2.2 * k;
    ctx.setLineDash([8 * k, 6 * k]);
    ctx.lineDashOffset = -performance.now() / 40;
    const pts = rrect(...box, 14 * k, 4);
    poly(ctx, pts, Math.max(2, Math.floor(pts.length * ease(p))));
    ctx.stroke();
  }, { until: 3600 });
  const mx = menuAt?.[0] ?? x + 372 * k, my = menuAt?.[1] ?? y + 34 * k;
  tl.fx(260, (ctx, p, _, pal) => chip(ctx, mx + 34 * k, my + 4 * k, "AI ▾", pal, { s: pop(p) * k }), { until: 3300 });
  const items = ["Solve this", "Convert to maths", "Fix this", "Visualize this", "Make a graph"];
  tl.fx(2600, (ctx, p, el, pal) => {
    const a = Math.min(1, el / 220);
    const sel = el > 1500;
    ctx.globalAlpha = a;
    ctx.translate(mx, my + 26 * k + (1 - a) * -8 * k);
    ctx.scale(k, k);
    ctx.fillStyle = pal.surface;
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(0, 0, 196, 20 + items.length * 34, 14);
    ctx.fill();
    ctx.stroke();
    // The highlight travels to Solve this, then it is tapped.
    const hy = 10 + 34 * (el < 700 ? Math.min(2, Math.floor(el / 230)) : el < 1100 ? Math.max(0, 2 - Math.floor((el - 700) / 160)) : 0);
    ctx.fillStyle = sel ? pal.mint : pal.mint50;
    ctx.beginPath();
    ctx.roundRect(8, hy, 180, 32, 9);
    ctx.fill();
    items.forEach((s, i) => {
      ctx.font = F(i === 0 ? 700 : 550, 15);
      ctx.fillStyle = sel && i === 0 ? pal.onMint ?? "#04241b" : pal.ink;
      ctx.fillText(s, 22, 31 + i * 34);
    });
    if (el > 1400 && el < 1800) {
      ctx.globalAlpha = 1 - (el - 1400) / 400;
      ctx.strokeStyle = pal.mint;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(150, 26, ((el - 1400) / 400) * 40, 0, 7);
      ctx.stroke();
    }
  }, { until: 2600 });
  tl.wait(-500);
  tl.fx(300, (ctx, p, el, pal) => {
    ctx.globalAlpha = Math.min(1, el / 200) * (el > 3800 ? Math.max(0, 1 - (el - 3800) / 300) : 1);
    ctx.font = F(650, 13 * k);
    ctx.fillStyle = pal.muted;
    ctx.fillText("Solving… writing it on the board", x + 42 * k, y + 146 * k);
  }, { until: 4100 });
  tl.hand("3x=15", x + 40 * k, y + 214 * k, 44 * k, { c: "mint", w: 3.6 * k, speed: 0.8, seed: 9 });
  tl.wait(120);
  const end = tl.hand("x=5", x + 40 * k, y + 296 * k, 44 * k, { c: "mint", w: 3.6 * k, speed: 0.8, seed: 17 });
  tl.stroke(wobble(seg(x + 30 * k, y + 312 * k, end + 8 * k, y + 312 * k, 20), 1.2, 4), { c: "mint", w: 3 * k, speed: 1.2, gap: 30 });
  tl.stroke(wobble(seg(x + 30 * k, y + 322 * k, end + 8 * k, y + 322 * k, 20), 1.2, 5), { c: "mint", w: 3 * k, speed: 1.2 });
  return tl;
}

// --------------------------------------------------------------- fix this ---
/** A rough sketch is redrawn clean in its place. */
export function fixThis(tl, { x = 0, y = 0, k = 1 } = {}) {
  const tri = [[120, 250], [250, 60], [380, 250], [120, 250]].map(([a, b]) => [x + a * k, y + b * k]);
  const clean = resample(tri, 120);
  const rough = wobble(resample(tri, 120), 9 * k, 77).map(([a, b], i) => [a + Math.sin(i / 7) * 4 * k, b + Math.cos(i / 9) * 4 * k]);
  const circ = ellipse(x + 520 * k, y + 170 * k, 78 * k, 78 * k, { n: 119, turn: 1 });
  const roughC = wobble(ellipse(x + 516 * k, y + 176 * k, 84 * k, 70 * k, { n: 119, turn: 1.12, rot: 0.3 }), 8 * k, 41);
  const draw = (r, c) => (ctx, p, el, pal) => {
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 4 * k;
    ctx.lineCap = ctx.lineJoin = "round";
    poly(ctx, r, Math.max(2, Math.floor(r.length * p)));
    ctx.stroke();
  };
  tl.fx(900, draw(rough), { until: 2300 });
  tl.fx(900, draw(roughC), { until: 1400, gap: 300 });
  tl.fx(260, (ctx, p, _, pal) => chip(ctx, x + 330 * k, y + 330 * k, "AI ▾  Fix this", pal, { s: pop(p) * k }), { until: 1800 });
  tl.wait(300);
  const morph = (r, c, col) => (ctx, p, el, pal) => {
    const e = ease(p);
    ctx.strokeStyle = e > 0.6 ? pal[col] : pal.ink;
    ctx.lineWidth = 4 * k;
    ctx.lineCap = ctx.lineJoin = "round";
    poly(ctx, r.map(([a, b], i) => [a + (c[i][0] - a) * e, b + (c[i][1] - b) * e]));
    ctx.stroke();
  };
  tl.fx(700, morph(rough, clean, "mint"));
  tl.wait(-500);
  tl.fx(700, morph(roughC, resample(circ, 120), "sky"));
  return tl;
}

// --------------------------------------------------------- chalk wiped ---
/** A chalk lesson, then the duster: what every classroom loses each period. */
export function chalkLesson(tl, { x = 0, y = 0, k = 1 } = {}) {
  tl.text("Newton’s second law", x + 60 * k, y + 80 * k, { font: F(750, 40 * k), dur: 900 });
  tl.stroke(wobble(seg(x + 56 * k, y + 98 * k, x + 470 * k, y + 98 * k, 40), 1.5, 2), { chalk: true, w: 4 * k, c: "sun", speed: 1.2 });
  // A block pushed by a force.
  tl.stroke(wobble(rrect(x + 150 * k, y + 200 * k, 150 * k, 100 * k, 6 * k, 4), 2, 8), { chalk: true, w: 4 * k, speed: 0.9 });
  tl.text("m", x + 212 * k, y + 262 * k, { font: F(700, 34 * k), dur: 200 });
  tl.stroke(wobble(seg(x + 300 * k, y + 250 * k, x + 470 * k, y + 250 * k, 30), 1.4, 9), { chalk: true, w: 4 * k, c: "coral", speed: 1 });
  tl.stroke(smooth([[x + 446 * k, y + 232 * k], [x + 472 * k, y + 250 * k], [x + 446 * k, y + 268 * k]], 3), { chalk: true, w: 4 * k, c: "coral" });
  tl.text("F", x + 480 * k, y + 262 * k, { font: F(700, 34 * k), c: "coral", dur: 150 });
  tl.stroke(wobble(seg(x + 60 * k, y + 330 * k, x + 560 * k, y + 330 * k, 40), 1.2, 3), { chalk: true, w: 3 * k, c: "muted", speed: 1.6 });
  tl.text("F = m × a", x + 160 * k, y + 410 * k, { font: F(800, 58 * k), dur: 700 });
  return tl;
}

/** The duster sweeps across, leaving chalk dust. */
export function duster(tl, { x = 0, y = 0, w = 700, h = 480, dur = 1400 } = {}) {
  tl.fx(dur, (ctx, p, el, pal) => {
    const e = ease(p);
    const bx = x - 140 + (w + 280) * e;
    ctx.fillStyle = pal.board ?? pal.paper;
    ctx.fillRect(x, y, Math.max(0, bx - x), h);
    // Dust smear left behind.
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = pal.ink;
    for (let i = 0; i < 9; i++) ctx.fillRect(x, y + 30 + i * (h / 9), Math.max(0, bx - x - 40), 12);
    ctx.globalAlpha = 1;
    // The duster.
    ctx.save();
    ctx.translate(bx, y + h / 2 + Math.sin(e * 18) * 20);
    ctx.rotate(0.08);
    ctx.fillStyle = "#b5835a";
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(-46, -110, 92, 220, 18);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#eef0f2";
    ctx.beginPath();
    ctx.roundRect(28, -104, 14, 208, 6);
    ctx.fill();
    ctx.restore();
  }, { until: dur });
  tl.fx(10, (ctx, p, el, pal) => {
    ctx.fillStyle = pal.board ?? pal.paper;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = pal.ink;
    for (let i = 0; i < 9; i++) ctx.fillRect(x, y + 30 + i * (h / 9), w - 40, 12);
  });
  return tl;
}

/** Turns to a clean page: a band sweeps down. */
export function clear(tl, { x = 0, y = 0, w = 1200, h = 700, dur = 450 } = {}) {
  tl.fx(dur, (ctx, p, el, pal) => {
    ctx.fillStyle = pal.board ?? pal.paper;
    ctx.fillRect(x, y, w, h * ease(p));
  });
  return tl;
}

/** Replays a range of items again, faster, from now. */
export function replayOf(tl, from, to, speed = 4) {
  const src = tl.items.filter((it) => it.t0 >= from && it.t1 <= to && it.kind !== "fx");
  const base = tl.t;
  for (const it of src) tl.items.push({ ...it, t0: base + (it.t0 - from) / speed, t1: base + (it.t1 - from) / speed });
  tl.t = base + (to - from) / speed;
  return tl;
}

/** The strokes become the logo: the mint half slides into place. */
export function logoForm(tl, { cx = 600, cy = 330, s = 4.2, word = true } = {}) {
  const dark = new Path2D("M12 18A6 6 0 0 1 18 12H44L12 44Z");
  const mint = new Path2D("M52 20V46A6 6 0 0 1 46 52H20Z");
  tl.fx(1800, (ctx, p, el, pal) => {
    const e = ease(Math.min(1, p * 1.2));
    ctx.translate(cx - 32 * s, cy - 32 * s);
    ctx.scale(s, s);
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.fillStyle = ctx.strokeStyle = pal.ink;
    ctx.globalAlpha = Math.min(1, p * 3);
    ctx.fill(dark);
    ctx.stroke(dark);
    const slide = (1 - e) * 22;
    ctx.translate(slide, slide);
    ctx.fillStyle = ctx.strokeStyle = pal.mint;
    ctx.fill(mint);
    ctx.stroke(mint);
  });
  if (word) tl.text("rupok", cx, cy + 40 * s, { font: F(800, 15 * s), align: "center", dur: 600 });
  return tl;
}

// ------------------------------------------------------------- H2O, flat ---
/** H₂O as a flat diagram, drawn accurately: 104.5° between the O–H bonds. */
export function waterFlat(tl, { cx = 320, cy = 190, r = 120, k = 1, speed = 0.9 } = {}) {
  const half = (104.5 / 2) * (Math.PI / 180);
  const H = [-1, 1].map((sg) => [cx + Math.sin(half) * r * sg, cy + Math.cos(half) * r]);
  for (const [hx, hy] of H) tl.stroke(wobble(seg(cx, cy, hx, hy, 24), 1, hx), { w: 5 * k, c: "ink", speed, gap: 40 });
  tl.stroke(wobble(ellipse(cx, cy, 50 * k, 50 * k), 1.3, 3), { w: 4 * k, c: "coral", fill: "coral50", speed });
  for (const [hx, hy] of H) tl.stroke(wobble(ellipse(hx, hy, 30 * k, 30 * k), 1, hy), { w: 4 * k, c: "sky", fill: "sky50", speed, gap: 30 });
  tl.text("O", cx, cy + 10 * k, { font: F(800, 30 * k), align: "center", c: "coral", dur: 160 });
  for (const [hx, hy] of H) tl.text("H", hx, hy + 9 * k, { font: F(800, 24 * k), align: "center", c: "sky", dur: 120, gap: 40 });
  // The angle arc and its label.
  const a0 = Math.PI / 2 - half, a1 = Math.PI / 2 + half;
  tl.stroke(Array.from({ length: 30 }, (_, i) => [cx + Math.cos(a0 + ((a1 - a0) * i) / 29) * 78 * k, cy + Math.sin(a0 + ((a1 - a0) * i) / 29) * 78 * k]), { w: 2.4 * k, c: "mint", speed: 0.6 });
  tl.text("104.5°", cx, cy + 112 * k, { font: F(750, 20 * k), align: "center", c: "mint", dur: 300 });
  return tl;
}

export { Timeline };
