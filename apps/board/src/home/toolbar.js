// toolbar.js — Rupok's Classic toolbar, painted on the boards of the landing film.
//
// The board app's Classic layout: three rounded islands along the bottom of
// the board (left: ☰ menu, mode, tools, AI chat; centre: the drawing tools
// with the pen selected; right: page navigation and a new page), drawn with
// the app's own Rupok icons (icons/rupok/*.svg, the same files the app
// renders) in their per-tool colours (apps/board/src/styles.css → .icon.rp).
// The icons are parsed into Path2D once, so painting is synchronous and crisp
// at any size. Geometry is the app's at 1920 px wide (islands 68 px tall,
// 12 px from the edges, 56 px buttons, 28 px icons), scaled to the board.
//
//   toolbarCanvas(px, dark, opts)  → a cached transparent canvas, px wide,
//                                    px * TOOLBAR_ASPECT tall (the bottom strip)
//   drawToolbar(g, x, y, w, h, dark, opts) → paints it along the bottom of a
//                                    board rect; returns the strip height
//   toolbarPlane(THREE, opts)      → a mesh for a 3D screen (see below)
//   toolbarHit(u, v, opts)         → which button a point on the strip hits
//
// opts: { active: "pen", items: [...centre island ids], scale: 1, page: "1 / 1" }

import menu from "../../icons/rupok/menu.svg?raw";
import monitor from "../../icons/rupok/monitor.svg?raw";
import toolbox from "../../icons/rupok/toolbox.svg?raw";
import ai from "../../icons/rupok/ai.svg?raw";
import select from "../../icons/rupok/select.svg?raw";
import pen from "../../icons/rupok/pen.svg?raw";
import highlighter from "../../icons/rupok/highlighter.svg?raw";
import eraser from "../../icons/rupok/eraser.svg?raw";
import shapes from "../../icons/rupok/shapes.svg?raw";
import hand from "../../icons/rupok/hand.svg?raw";
import magicPen from "../../icons/rupok/magicPen.svg?raw";
import stamp from "../../icons/rupok/stamp.svg?raw";
import laser from "../../icons/rupok/laser.svg?raw";
import undo from "../../icons/rupok/undo.svg?raw";
import redo from "../../icons/rupok/redo.svg?raw";
import prev from "../../icons/rupok/prev.svg?raw";
import next from "../../icons/rupok/next.svg?raw";
import plus from "../../icons/rupok/plus.svg?raw";

const SRC = { menu, monitor, toolbox, ai, select, pen, highlighter, eraser, shapes, hand, magicPen, stamp, laser, undo, redo, prev, next, plus };

/** Strip height / width: 80 px (68 px islands + 12 px under them) on a 1920 px board. */
export const TOOLBAR_ASPECT = 80 / 1920;
export const CENTRE = ["select", "pen", "highlighter", "eraser", "shapes", "hand", "magicPen", "stamp", "undo", "redo"];
const LEFT = ["menu", "monitor", "toolbox", "ai"];

// The app's icon colours (styles.css, .icon.rp, mint accent).
const THEME = {
  dark: {
    line: "#edeef0", a: "#0ca678", "h-blue": "#1c7ed6", "h-sun": "#f59f00", "h-red": "#e03131", "h-orange": "#e8590c", "h-gray": "#868e96",
    island: "#1b1c1f", edge: "rgba(255,255,255,0.09)", shadow: "rgba(0,0,0,0.55)", dim: "rgba(237,238,240,0.42)",
    onBg: "#0b2b23", onEdge: "#3ee6b0", onLine: "#63e6be", onA: "#0ca678", dot: "#ffffff", ring: "#868e96",
    box: "#2a2c30", text: "#edeef0", plusFill: "#0ca678", plusLine: "#ffffff",
  },
  light: {
    line: "#1c2024", a: "#63e6be", "h-blue": "#74c0fc", "h-sun": "#ffe066", "h-red": "#ffa8a8", "h-orange": "#ffc078", "h-gray": "#ced4da",
    island: "#ffffff", edge: "rgba(0,0,40,0.10)", shadow: "rgba(20,24,40,0.20)", dim: "rgba(28,32,36,0.38)",
    onBg: "#e6fcf5", onEdge: "#0ca678", onLine: "#087f5b", onA: "#63e6be", dot: "#1c2024", ring: "#868e96",
    box: "#f0f0f3", text: "#1c2024", plusFill: "#63e6be", plusLine: "#1c2024",
  },
};

// ------------------------------------------------------- icon parsing ---
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
function parseTransform(t) {
  let m = [1, 0, 0, 1, 0, 0];
  for (const [, fn, args] of (t || "").matchAll(/(translate|scale)\(([^)]*)\)/g)) {
    const v = args.trim().split(/[\s,]+/).map(Number);
    m = mul(m, fn === "translate" ? [1, 0, 0, 1, v[0] || 0, v[1] || 0] : [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
  }
  return m;
}
const attr = (s, k) => new RegExp(`(?:^|\\s)${k}="([^"]*)"`).exec(s)?.[1];
const PARSED = new Map();
/** One icon as a list of Path2D parts in 24-unit space, in paint order. */
function parsed(name) {
  if (PARSED.has(name)) return PARSED.get(name);
  const parts = [], stack = [[1, 0, 0, 1, 0, 0]];
  for (const [, close, tag, rest, self] of (SRC[name] || "").matchAll(/<(\/?)(g|path|circle)\b([^>]*?)(\/?)>/g)) {
    if (tag === "g") {
      if (close) stack.pop(); else if (!self) stack.push(mul(stack[stack.length - 1], parseTransform(attr(rest, "transform"))));
      continue;
    }
    if (close) continue;
    let p;
    if (tag === "path") p = new Path2D(attr(rest, "d") || "");
    else { p = new Path2D(); p.arc(+attr(rest, "cx"), +attr(rest, "cy"), +attr(rest, "r"), 0, Math.PI * 2); }
    const m = stack[stack.length - 1];
    const path = new Path2D();
    path.addPath(p, new DOMMatrix(m));
    const cls = (attr(rest, "class") || "").split(/\s+/).filter(Boolean);
    const hue = cls.find((c) => c.startsWith("h-")) || (cls.includes("a") ? "a" : null);
    const stroke = attr(rest, "fill") === "none" ? +(attr(rest, "stroke-width") || 2) * Math.hypot(m[0], m[1]) : 0;
    parts.push({ path, hue, stroke });
  }
  PARSED.set(name, parts);
  return parts;
}

/** Paint one Rupok icon, s px square, centred at (cx, cy). */
function icon(g, name, cx, cy, s, T, { line = T.line, a = T.a, flat = false } = {}) {
  g.save();
  g.translate(cx - s / 2, cy - s / 2);
  g.scale(s / 24, s / 24);
  for (const pt of parsed(name)) {
    const col = pt.hue === null ? line : flat ? null : pt.hue === "a" ? a : T[pt.hue];
    if (!col) continue;
    if (pt.stroke) { g.strokeStyle = col; g.lineWidth = pt.stroke; g.lineJoin = g.lineCap = "round"; g.stroke(pt.path); }
    else { g.fillStyle = col; g.fill(pt.path); }
  }
  g.restore();
}

function rr(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
}
function chevron(g, cx, cy, s, dir, col) {
  g.save(); g.strokeStyle = col; g.lineWidth = s * 0.11; g.lineCap = g.lineJoin = "round";
  g.beginPath(); g.moveTo(cx - dir * s * 0.12, cy - s * 0.24); g.lineTo(cx + dir * s * 0.12, cy); g.lineTo(cx - dir * s * 0.12, cy + s * 0.24); g.stroke(); g.restore();
}

// ------------------------------------------------------------ layout ---
/** Button centres and islands in 1920-wide units for a centre list of n items. */
function layout(items, scale) {
  const S = 58 * scale, IH = 68 * scale, M = 12 * scale, top = 80 - 12 * scale - IH; // islands sit 12·scale above the bottom
  const n = items.length, cw = n * S + 14 * scale, cx0 = 960 - cw / 2;
  const btn = (x, id, island) => ({ x, y: top + IH / 2, id, island });
  const left = { x: M, w: 280 * scale, btns: [btn(M + 22 * scale, "more", 0), ...LEFT.map((id, i) => btn(M + (72 + 58 * i) * scale, id, 0))] };
  const centre = { x: cx0, w: cw, btns: items.map((id, i) => btn(cx0 + 7 * scale + S * (i + 0.5), id, 1)) };
  const rw = 234 * scale, rx = 1920 - M - rw;
  const right = { x: rx, w: rw, btns: [btn(rx + 33 * scale, "prev", 2), btn(rx + 98 * scale, "page", 2), btn(rx + 162 * scale, "next", 2), btn(rx + 210 * scale, "plus", 2)] };
  return { top, IH, S, islands: [left, centre, right] };
}

/** Paint the strip into g, in 1920-unit space already transformed by the caller. */
function paint(g, dark, opts) {
  const T = dark ? THEME.dark : THEME.light;
  const scale = opts.scale ?? 1, items = opts.items ?? CENTRE, active = opts.active ?? "pen", disabled = opts.disabled ?? ["redo"];
  const L = layout(items, scale), B = 56 * scale, IC = 28 * scale;
  for (const isl of L.islands) {
    g.save();
    g.shadowColor = T.shadow; g.shadowBlur = 14 * scale; g.shadowOffsetY = 3 * scale;
    rr(g, isl.x, L.top, isl.w, L.IH, 18 * scale); g.fillStyle = T.island; g.fill();
    g.restore();
    rr(g, isl.x + 0.5, L.top + 0.5, isl.w - 1, L.IH - 1, 18 * scale); g.strokeStyle = T.edge; g.lineWidth = 1.2; g.stroke();
    for (const b of isl.btns) {
      if (b.id === "more") { chevron(g, b.x, b.y, 22 * scale, 1, T.dim); continue; }
      if (b.id === "prev" || b.id === "next") { chevron(g, b.x, b.y, 30 * scale, b.id === "next" ? 1 : -1, T.line); continue; }
      if (b.id === "page") {
        rr(g, b.x - 34 * scale, b.y - B / 2, 68 * scale, B, 12 * scale); g.fillStyle = T.box; g.fill();
        g.fillStyle = T.text; g.font = `600 ${Math.round(20 * scale)}px "Inter Variable", Inter, Jost, system-ui, sans-serif`;
        g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(opts.page ?? "1 / 1", b.x, b.y + 1 * scale);
        g.textAlign = "left"; g.textBaseline = "alphabetic";
        continue;
      }
      if (b.id === "plus") {
        g.beginPath(); g.arc(b.x, b.y, 14 * scale, 0, Math.PI * 2); g.fillStyle = T.plusFill; g.fill();
        g.lineWidth = 2.4 * scale; g.strokeStyle = T.plusLine; g.stroke();
        icon(g, "plus", b.x, b.y, 17 * scale, T, { line: T.plusLine });
        continue;
      }
      const on = b.id === active, off = disabled.includes(b.id);
      if (on) {
        rr(g, b.x - B / 2, b.y - B / 2, B, B, 14 * scale); g.fillStyle = T.onBg; g.fill();
        rr(g, b.x - B / 2 + 1, b.y - B / 2 + 1, B - 2, B - 2, 13 * scale); g.strokeStyle = T.onEdge; g.lineWidth = 2 * scale; g.stroke();
      }
      icon(g, b.id, b.x, b.y, IC, T, on ? { line: T.onLine, a: T.onA } : off ? { line: T.dim, flat: true } : {});
      // The app's small marks: the pen's colour, the eraser's size, the shapes' menu.
      if (on && (b.id === "pen" || b.id === "highlighter")) {
        g.beginPath(); g.arc(b.x + 16 * scale, b.y + 16 * scale, 5 * scale, 0, Math.PI * 2);
        g.fillStyle = b.id === "pen" ? T.dot : T["h-sun"]; g.fill();
      }
      if (b.id === "eraser") { g.beginPath(); g.arc(b.x + 15 * scale, b.y + 16 * scale, 4 * scale, 0, Math.PI * 2); g.strokeStyle = T.ring; g.lineWidth = 1.6 * scale; g.stroke(); }
      if (b.id === "shapes") {
        g.beginPath(); g.moveTo(b.x + 19 * scale, b.y + 15 * scale); g.lineTo(b.x + 19 * scale, b.y + 19 * scale); g.lineTo(b.x + 15 * scale, b.y + 19 * scale); g.closePath();
        g.fillStyle = T.dim; g.fill();
      }
    }
  }
}

const CACHE = new Map();
/** The bottom strip as a transparent canvas, px wide (cached per look). */
export function toolbarCanvas(px, dark, opts = {}) {
  px = Math.max(64, Math.round(px));
  const key = `${px}|${dark}|${opts.active ?? "pen"}|${(opts.items ?? CENTRE).join(",")}|${opts.scale ?? 1}|${opts.page ?? ""}|${(opts.disabled ?? ["redo"]).join(",")}`;
  let c = CACHE.get(key);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = px; c.height = Math.ceil(px * TOOLBAR_ASPECT);
  const g = c.getContext("2d"), k = px / 1920;
  g.setTransform(k, 0, 0, k, 0, 0);
  paint(g, dark, opts);
  if (CACHE.size > 24) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, c);
  return c;
}

/** Paint the toolbar along the bottom of the board rect (x, y, w, h); returns the strip height. */
export function drawToolbar(g, x, y, w, h, dark, opts = {}) {
  const sh = w * TOOLBAR_ASPECT;
  if (w < 40) return sh;
  const tr = g.getTransform?.();
  const dev = tr ? Math.hypot(tr.a, tr.b) : 1;
  const c = toolbarCanvas(Math.min(4096, w * dev), dark, opts);
  const a = g.globalAlpha;
  g.globalAlpha = a * (opts.alpha ?? 1);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(c, x, y + h - sh, w, sh);
  g.globalAlpha = a;
  return sh;
}

/** Which toolbar button the point (u, v) of the strip hits (u, v in 0..1 of the strip); null if none. */
export function toolbarHit(u, v, opts = {}) {
  const L = layout(opts.items ?? CENTRE, opts.scale ?? 1);
  const x = u * 1920, y = v * 80, r = 30 * (opts.scale ?? 1);
  if (y < L.top || y > L.top + L.IH) return null;
  for (const isl of L.islands) for (const b of isl.btns) if (Math.abs(x - b.x) < r) return b.id;
  return null;
}

// ----------------------------------------------------------- 3D plane ---
// The strip as a plane over a 3D screen (under its glass), colour-exact through
// the renderer's Neutral tone curve like the modules' own screen shaders.
const INV_NEUTRAL = /* glsl */ `
vec3 rkInvNeutral(vec3 c) {
  float pk = max(c.r, max(c.g, c.b));
  if (pk > 0.76) { float np = min(pk, 0.935); float px = 0.0576 / (1.0 - np) - 0.24 + 0.76; c *= px / pk; }
  float mn = min(c.r, min(c.g, c.b));
  float off = mn < 0.04 ? sqrt(max(mn, 0.0) / 6.25) - mn : 0.04;
  return c + off;
}`;
const VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS = INV_NEUTRAL + /* glsl */ `
uniform sampler2D uMap; uniform float uAlpha; uniform float uDim; uniform float uExp; varying vec2 vUv;
void main() {
  vec4 t = texture2D(uMap, vUv);
  if (t.a * uAlpha < 0.004) discard;
  vec3 c = t.a > 0.0 ? t.rgb / t.a : t.rgb; // premultiplied canvas → straight
  // Neutral(exposure · x) = c: the strip shows its canvas colours after the tone curve.
  gl_FragColor = vec4(rkInvNeutral(c * uDim) / uExp, t.a * uAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * A plane carrying the toolbar for a screen `width` metres wide: its bottom
 * edge is the mesh origin's y (place it at the screen's bottom edge, a hair in
 * front of the screen and behind the glass). px: texture width (default 2048).
 * Returns { mesh, set({ dark, alpha, active }), dispose() }.
 */
export function toolbarPlane(THREE, { width, px = 2048, dark = true, opts = {}, anisotropy = 8 } = {}) {
  const h = width * TOOLBAR_ASPECT;
  const geo = new THREE.PlaneGeometry(width, h);
  geo.translate(0, h / 2, 0);
  let look = { dark, ...opts };
  const canvasOf = () => toolbarCanvas(px, look.dark, look);
  const tex = new THREE.CanvasTexture(canvasOf());
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = anisotropy;
  tex.premultiplyAlpha = true;
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const uniforms = { uMap: { value: tex }, uAlpha: { value: 1 }, uDim: { value: 1 }, uExp: { value: 1 } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, premultipliedAlpha: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  mesh.onBeforeRender = (r) => { uniforms.uExp.value = Math.max(0.05, r.toneMappingExposure || 1); };
  let sig = "";
  const set = ({ dark: d = look.dark, alpha, dim, ...rest } = {}) => {
    look = { ...look, dark: d, ...rest };
    const s = `${look.dark}|${look.active}|${look.page}|${(look.items || []).join()}`;
    if (s !== sig) { sig = s; tex.image = canvasOf(); tex.needsUpdate = true; }
    if (alpha !== undefined) { uniforms.uAlpha.value = alpha; mesh.visible = alpha > 0.004; }
    if (dim !== undefined) uniforms.uDim.value = dim;
  };
  set({});
  return { mesh, set, height: h, dispose: () => { geo.dispose(); mat.dispose(); tex.dispose(); } };
}
