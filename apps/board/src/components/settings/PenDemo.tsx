// Settings → Pen & ink: a small looping drawing left of a setting's row that
// shows what it does, drawn from the setting's current value (smoothing
// steadies the line, Smart shapes snaps it, the eraser rubs or lifts).
// Same box and rules as GestureDemo (settings.css, ".gd" and ".pd"): the
// motion is CSS only, the shapes are worked out once per value, and with
// reduced motion it is a still picture.

import { type Component, For, Show, createEffect, onMount } from "solid-js";
import { type BrushId, drawBrushPreview } from "../../brushes";
import { type Prefs, prefs } from "../../state";

type Pt = [number, number];
const pathOf = (pts: Pt[]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
/** Deterministic wobble, so a drawing never flickers when it redraws. */
const noise = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) - 0.5; };

/** The sample wave of the pen drawings, with how hard the pen presses (light, hard, light). */
function wave(n = 40): [number, number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [10 + 76 * t, 32 - 14 * Math.sin(t * Math.PI * 1.6 + 0.3), 0.12 + 0.88 * Math.sin(t * Math.PI)];
  });
}

/** Pen pressure: the wave as a filled outline whose width is pressure ^ gamma. */
function Pressure() {
  const outline = () => {
    const g = prefs().pressure, pts = wave(), l: Pt[] = [], r: Pt[] = [];
    pts.forEach(([x, y, p], i) => {
      const [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(pts.length - 1, i + 1)];
      const len = Math.hypot(bx - ax, by - ay) || 1, w = 0.6 + 4.4 * p ** g;
      const nx = -(by - ay) / len, ny = (bx - ax) / len;
      l.push([x + nx * w, y + ny * w]);
      r.unshift([x - nx * w, y - ny * w]);
    });
    return `${pathOf([...l, ...r])} Z`;
  };
  const centre = pathOf(wave().map(([x, y]) => [x, y]));
  return (
    <>
      <mask id="pd-pressure"><path class="pd-reveal" d={centre} pathLength="100" /></mask>
      <path class="pd-fill" d={outline()} mask="url(#pd-pressure)" />
    </>
  );
}

/** Smoothing: shaky pen samples (dots) and the line drawn from them. */
function Smoothing() {
  const raw: Pt[] = [];
  const corners: Pt[] = [[12, 44], [32, 16], [52, 44], [72, 16], [84, 30]];
  for (let s = 1; s < corners.length; s++) {
    const [ax, ay] = corners[s - 1], [bx, by] = corners[s];
    for (let k = 0; k < 8; k++) raw.push([ax + ((bx - ax) * k) / 8 + noise(s * 9 + k) * 5, ay + ((by - ay) * k) / 8 + noise(s * 9 + k + 50) * 5]);
  }
  const line = () => {
    const a = prefs().smoothing * 0.8;
    let [x, y] = raw[0];
    return pathOf(raw.map(([rx, ry]) => [(x = a * x + (1 - a) * rx), (y = a * y + (1 - a) * ry)]));
  };
  return (
    <>
      <For each={raw}>{([x, y]) => <circle class="pd-sample" cx={x} cy={y} r="1.1" />}</For>
      <path class="gd-ink pd-line" d={line()} pathLength="100" />
    </>
  );
}

/** Writing hand: the arm comes from this side, so menus open on the other. */
function Hand() {
  return (
    <g transform={prefs().hand === "left" ? "translate(96 0) scale(-1 1)" : undefined}>
      <path class="gd-ink pd-line" d="M46 30 Q54 22 60 30 T74 30" pathLength="100" />
      <path class="pd-arm" d="M100 70 L74 32" />
      <circle class="gd-f pd-tip" cx="74" cy="31" r="4" />
      <g class="pd-menu">
        <rect x="8" y="10" width="28" height="40" rx="5" />
        <path d="M14 20 H30 M14 30 H30 M14 40 H26" />
      </g>
    </g>
  );
}

/** Rough strokes that snap clean. */
interface Snap { rough: string[]; clean: string[]; text?: [number, number, string][]; end: Pt }

const SNAPS: Record<string, Snap> = {
  smartShapes: {
    rough: ["M49 11 C63 10 71 20 69 32 C67 45 55 50 45 49 C33 48 25 40 28 27 C30 17 39 11 52 13"],
    clean: ["M48 11 A19 19 0 1 1 47.9 11 Z"], end: [52, 13],
  },
  smartGraphs: {
    rough: ["M10 48 Q40 46 86 49", "M24 56 Q22 30 25 6", "M32 11 Q37 41 47 44 Q58 46 65 10"],
    clean: ["M8 48 H88 M84 45 L88 48 L84 51", "M24 56 V6 M21 10 L24 6 L27 10", "M32 10 Q48 78 64 10"],
    text: [[78, 30, "y = x²"]], end: [65, 10],
  },
  smartFlowchart: {
    rough: ["M32 13 C32 6 64 5 65 12 C66 19 33 20 31 12", "M48 20 L49 33 M45 30 L49 34 L52 30", "M34 38 L70 37 L63 52 L27 51 Z"],
    clean: ["M36.5 6 H59.5 A6.5 6.5 0 0 1 59.5 19 H36.5 A6.5 6.5 0 0 1 36.5 6 Z", "M48 19 V35 M45 32 L48 35 L51 32", "M35 37 H69 L62 52 H28 Z"],
    end: [27, 51],
  },
  smartGates: {
    rough: ["M31 17 L45 15 C61 17 62 42 46 45 L30 43 Z", "M16 24 L31 23 M16 37 L30 38", "M60 31 L80 30"],
    clean: ["M30 16 H45 A14 14 0 0 1 45 44 H30 Z", "M16 23 H30 M16 37 H30", "M59 30 H80"],
    text: [[42, 33, "AND"]], end: [80, 30],
  },
  smartNumberLine: {
    rough: ["M8 30 Q48 28 88 32", "M16 25 L17 35 M32 24 L32 35 M48 25 L47 34 M64 24 L65 35 M80 25 L80 36"],
    clean: ["M8 30 H88", "M16 25 V35 M32 25 V35 M48 25 V35 M64 25 V35 M80 25 V35"],
    text: [[16, 47, "−2"], [32, 47, "−1"], [48, 47, "0"], [64, 47, "1"], [80, 47, "2"]], end: [80, 36],
  },
  smartGeometry: {
    rough: ["M21 49 L85 47", "M22 48 L57 12", "M41 48 Q41 39 34 34"],
    clean: ["M22 48 H86", "M22 48 L58 12", "M40 48 A18 18 0 0 0 34.7 35.3"],
    text: [[54, 42, "45°"]], end: [34, 34],
  },
  smartTables: {
    rough: ["M7 13 L44 12 L45 48 L6 47 Z", "M7 25 L44 26 M6 36 L45 37 M25 12 L26 48", "M62 18 C72 18 75 28 73 34 C70 43 56 44 52 35 C48 26 54 18 63 19", "M78 17 C89 18 92 30 88 38 C84 45 72 45 68 37 C64 28 69 17 79 18"],
    clean: ["M6 12 H45 V48 H6 Z", "M6 24 H45 M6 36 H45 M25.5 12 V48", "M62 18 A13 13 0 1 1 61.9 18 Z", "M78 18 A13 13 0 1 1 77.9 18 Z"],
    end: [79, 18],
  },
  smartScience: {
    rough: ["M8 31 L26 30 L30 21 L37 40 L42 23 L50 39 L55 22 L61 37 L65 30 L88 31"],
    clean: ["M8 30 H26 L30 21 L36 39 L42 21 L48 39 L54 21 L60 39 L64 30 H88"],
    text: [[45, 54, "R"]], end: [88, 31],
  },
};

/** The snap state: off, on lift ("auto") or hold to snap, for this kind of Smart ink. */
function snapOf(key: string, p: Prefs): string {
  if (p.smartShapes === "off") return "off";
  return key === "smartShapes" || p[key as keyof Prefs] ? p.smartShapes : "off";
}

function SnapDrawing(props: { s: Snap }) {
  const s = props.s;
  return (
    // Shrunk to 84% about the centre, so no shape or label touches the box edge.
    <g transform="translate(7.68 4.8) scale(0.84)">
      <g class="pd-rough">
        <For each={s.rough}>{(d) => <path d={d} pathLength="100" />}</For>
      </g>
      <g class="pd-clean">
        <For each={s.clean}>{(d) => <path d={d} />}</For>
        <For each={s.text}>{([x, y, t]) => <text x={x} y={y}>{t}</text>}</For>
      </g>
      <circle class="gd-ring pd-hold" r="4" cx={s.end[0]} cy={s.end[1]} />
      <circle class="gd-f pd-hold-f" r="4" cx={s.end[0]} cy={s.end[1]} />
    </g>
  );
}

/** Eraser: rub out a band, lift whole strokes, or lift everything (text and pictures too). */
function Eraser() {
  return (
    <>
      <mask id="pd-rub">
        <rect width="96" height="60" fill="#fff" />
        <rect class="pd-band" x="0" y="23" width="102" height="14" fill="#000" />
      </mask>
      <path class="gd-ink" d="M10 10 H40" pathLength="100" />
      <g mask={prefs().eraserMode === "partial" ? "url(#pd-rub)" : undefined}>
        <path class="gd-ink pd-hit" d="M8 30 C14 12 22 48 30 30 S44 12 52 30" pathLength="100" />
      </g>
      <text class="pd-word" x="64" y="35">Aa</text>
      <g class="pd-pic">
        <rect x="74" y="20" width="18" height="20" rx="2" />
        <path d="M75 39 L81 31 L85 35 L88 32 L91 39 Z" />
      </g>
      <rect class="pd-eraser" x="-6" y="21" width="12" height="18" rx="3" />
    </>
  );
}

/** Keep ink on the page: a stroke that runs off the slide stops at its edge. */
function KeepOnPage() {
  return (
    <>
      <clipPath id="pd-page"><rect x="12" y="10" width="62" height="40" /></clipPath>
      <rect class="gd-slide" x="12" y="10" width="62" height="40" rx="2" />
      <path class="gd-ink pd-line" d="M24 40 Q40 18 60 30 T98 14" pathLength="100" clip-path={prefs().keepInkOnPage ? "url(#pd-page)" : undefined} />
    </>
  );
}

/** Scratch out: a zig-zag over a word erases both. */
function Scratch() {
  return (
    <>
      <path class="gd-ink pd-word-ink" d="M16 38 Q20 24 26 36 Q30 46 34 34 Q38 22 44 36 L48 28 Q54 24 56 34 Q58 42 64 32 L70 26 L72 40 Q76 30 82 34" pathLength="100" />
      <path class="gd-ink pd-scribble" d="M14 32 L30 26 L18 40 L44 24 L30 42 L62 24 L46 42 L76 26 L64 40 L84 32" pathLength="100" />
    </>
  );
}

/** Pen style or marker opacity: the dock's brush sketch (brushes.ts), drawn into a canvas. */
function Brush(props: { marker?: boolean }) {
  let cv!: HTMLCanvasElement;
  onMount(() => createEffect(() => {
    const p = prefs(); // redraw when the style or the opacity changes
    const n = getComputedStyle(cv).color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0];
    const rgba = ((n[0] << 24) | (n[1] << 16) | (n[2] << 8) | 255) >>> 0;
    drawBrushPreview(cv, (props.marker ? "marker" : p.penBrush) as BrushId, rgba, props.marker ? 12 : 6);
  }));
  return (
    <>
      <Show when={props.marker}>
        <svg viewBox="0 0 96 60"><path class="pd-text" d="M14 18 H82 M14 30 H70 M14 42 H78" /></svg>
      </Show>
      <canvas ref={cv} class="pd-canvas" classList={{ marker: !!props.marker }} />
    </>
  );
}

/** Hold the pen for stamps: hold still, and the favourites ring the pen. */
function StampMenu() {
  const star = (cx: number, cy: number, r: number) =>
    `${pathOf(Array.from({ length: 10 }, (_, i) => {
      const a = (i * Math.PI) / 5 - Math.PI / 2, d = i % 2 ? r * 0.45 : r;
      return [cx + d * Math.cos(a), cy + d * Math.sin(a)] as Pt;
    }))} Z`;
  return (
    <>
      <Show when={prefs().stampQuickMenu}>
        <For each={[0, 1, 2, 3, 4]}>
          {(i) => <path class="pd-star" style={{ "animation-delay": `${i * 60}ms` }} d={star(48 + 20 * Math.cos((i * 2 * Math.PI) / 5 - Math.PI / 2), 30 + 20 * Math.sin((i * 2 * Math.PI) / 5 - Math.PI / 2), 5)} />}
        </For>
      </Show>
      <circle class="gd-ring pd-hold" r="5" cx="48" cy="30" />
      <circle class="gd-f pd-hold-f" r="5" cx="48" cy="30" />
    </>
  );
}

/** Stamp sounds: a stamp lands, and rings out when sounds are on. */
function StampSound() {
  return (
    <>
      <path class="pd-star pd-land" d="M40 14 L44.1 24.3 L55.2 25.1 L46.6 32.2 L49.4 43 L40 37 L30.6 43 L33.4 32.2 L24.8 25.1 L35.9 24.3 Z" />
      <Show when={prefs().stampSounds}>
        <path class="pd-wave" d="M62 22 Q67 30 62 38" />
        <path class="pd-wave w2" d="M70 16 Q78 30 70 44" />
      </Show>
    </>
  );
}

const DRAW: Record<string, Component> = {
  pressure: Pressure, smoothing: Smoothing, hand: Hand, eraser: Eraser, keepInk: KeepOnPage, scratch: Scratch,
  stampMenu: StampMenu, stampSound: StampSound,
};

function PenDemo(props: { kind: string }) {
  const k = props.kind;
  const snap = SNAPS[k];
  const state = () =>
    snap ? snapOf(k, prefs())
    : k === "eraser" ? prefs().eraserMode
    : k === "scratch" ? (prefs().smartShapes !== "off" && prefs().scratchOut ? "on" : "off")
    : "";
  return (
    // Drawn afresh when the value changes, so every part restarts in step.
    <Show when={state()} keyed fallback={<Box k={k} />}>
      {(s) => <Box k={k} state={s} />}
    </Show>
  );
}

function Box(props: { k: string; state?: string }) {
  const k = props.k;
  const D = DRAW[k] ?? (() => <SnapDrawing s={SNAPS[k]} />);
  return (
    <div class="gd pd" data-kind={k} data-state={props.state} aria-hidden="true">
      <Show when={k === "style" || k === "marker"} fallback={<svg viewBox="0 0 96 60"><D /></svg>}>
        <Brush marker={k === "marker"} />
      </Show>
    </div>
  );
}

/** For a setting's `demo`. */
export const penDemo = (kind: string): Component => () => <PenDemo kind={kind} />;
