import type { TextStyle } from "./handFont";
import type { PictureEdit } from "./pictureEdit";
import { createSignal } from "solid-js";
import { createStore } from "solid-js/store";
import { APP_SLUG } from "./brand";
import { type Mode, type ModeConfig, type ModesConfig, resolveMode, sanitizeDockPresets, sanitizeMode, sanitizeModes, shownMode } from "./modes";

export type Tool =
  | "pen" | "highlighter" | "eraser" | "lasso" | "hand" | "laser" | "interact" | "text"
  | "rect" | "ellipse" | "line" | "arrow" | "stamp"
  /** Voice text: speak and the words go on the board (voice/board.ts). */
  | "voice"
  /** Magic pen: drag a box, say or type what to draw (magicPen/). */
  | "magic"
  /** The Shapes picker's tool; which shape is shapes.ts `currentShape()`. */
  | "shape";

export interface DomItem {
  id: string;
  kind: "object" | "text" | "image" | "fill";
  x: number; y: number; w: number; h: number; rot: number; z: number;
  title?: string; bundle?: string; step?: number; steps?: number; state?: string;
  text?: string; size?: number; color?: string; asset?: string;
  /** A text item whose text is LaTeX maths. */
  latex?: boolean;
  /** A text item in the handwritten face (handFont.ts). */
  hand?: boolean;
  /** Face, weight, alignment and spacing of a text item (handFont.ts). */
  style?: TextStyle;
  /** How a picture was edited (pictureEdit.ts); `asset` is the result. */
  edit?: PictureEdit;
  /** Nothing moves, changes or erases it until it is unlocked. */
  locked?: boolean;
  /** An image item that is the poster of a video, audio clip or web embed
   * (spec/rupok-format.md "Media items"); `asset` is the poster. */
  media?: MediaInfo;
  /** A shape's fill (kind "fill", id `<stroke id>#fill`): SVG path data in its box. */
  path?: string;
  /** A text item that is a classroom stamp (stamps.ts). */
  stamp?: string;
  selected: boolean;
}

/** The `media` map of a media item. */
export interface MediaInfo {
  type: "youtube" | "video" | "audio" | "web";
  /** Canonical link (youtube, web) or the clip's asset name (video, audio). */
  src: string;
  title?: string;
  site?: string;
  start?: number;
  end?: number;
  muted?: boolean;
  loop?: boolean;
  autoplay?: boolean;
}

export interface PageInfo {
  id: string;
  title: string;
  frame: { w: number; h: number } | null;
  pattern: "plain" | "grid" | "dots" | "lines";
  bg_color: number;
  item_count: number;
  /** Page design (design.ts): the background image and this page's own branding. */
  background?: import("./design").PageBackground;
  branding?: import("./design").Branding;
}

export const [tool, setTool] = createSignal<Tool>("pen");
export const [color, setColor] = createSignal<number>(0x1c2024ff);
export const [width, setWidth] = createSignal<number>(4);
export const [hlColor, setHlColor] = createSignal<number>(0xffe629ff);
/** Last chosen size per tool family. */
export const [sizes, setSizes] = createSignal<Record<string, number>>({ pen: 4, highlighter: 22, eraser: 64 });
export function sizeKey(t: string): string {
  return t === "highlighter" || t === "eraser" ? t : "pen";
}
export const [camera, setCamera] = createSignal<[number, number, number]>([0, 0, 1]);
export const [pages, setPages] = createSignal<PageInfo[]>([]);
export const [pageIndex, setPageIndex] = createSignal(0);
export const [items, setItems] = createStore<DomItem[]>([]);
export const [selection, setSelection] = createSignal<number[] | null>(null); // world bounds
/** Ids of the selected items (strokes and box items). */
export const [selectionIds, setSelectionIds] = createSignal<string[]>([], {
  equals: (a, b) => a.length === b.length && a.every((x, i) => x === b[i]),
});
/** Lines a dragged item snapped to, flat `[x0, y0, x1, y1, …]` in world units (Prepare). */
export const [guides, setGuides] = createSignal<number[]>([]);
/** What the selection holds (from the engine), for the selection toolbar. */
export const [selectionMeta, setSelectionMeta] = createSignal<{
  count: number; strokes: number; boxes: number; groups: number; grouped: boolean;
  /** Something in it is locked. */
  locked?: boolean;
  /** Ink kept on every build step. */
  keep?: boolean;
  /** One resizable shape stroke: its geometric bounds [x0, y0, x1, y1] (world) and name. */
  shape?: number[] | null; shapeName?: string | null;
  /** An axes-and-curve graph "Make it live" can replace. */
  live?: boolean;
  /** Shared colour (#rrggbbaa) and stroke width when uniform; all ink is highlighter. */
  style?: { color: string | null; width: number | null; highlighter: boolean; brush?: string | null };
  /** Selected shapes: shared fill, whether any can be filled, all dashed, table rows × cols. */
  shapeStyle?: { fill: string | null; fillable: boolean; dash: boolean; table: [number, number] | null } | null;
}>({ count: 0, strokes: 0, boxes: 0, groups: 0, grouped: false });
/** Opened as the student viewer (`/board/?view`): starts in the Student
 * mode and never touches the teacher's autosave. */
export const studentEntry = typeof location !== "undefined" && (new URLSearchParams(location.search).has("view") || /^\/embed(\/|$)/.test(location.pathname));
/** The embeddable student viewer: `/embed/?share=<token>` (the only Rupok
 * page other sites may frame; public/_headers), or the viewer with
 * `&embed=1`. Read-only, minimal chrome, talks to its parent page
 * (cloud/embed.ts, spec/partner-panel.md "Student viewer embed"). */
export const embedEntry = typeof location !== "undefined" &&
  (/^\/embed(\/|$)/.test(location.pathname) || (new URLSearchParams(location.search).has("view") && new URLSearchParams(location.search).get("embed") === "1"));
/** The board mode: Prepare, Teach or Student view (see modes.ts). */
export const [mode, setModeSignal] = createSignal<Mode>(studentEntry ? "view" : "prepare");
/** Student view: read-only. */
export const isView = () => mode() === "view";
/** Student entry: true once a lesson file has been opened. */
export const [lessonOpened, setLessonOpened] = createSignal(false);
export const [canUndo, setCanUndo] = createSignal(false);
export const [canRedo, setCanRedo] = createSignal(false);
export const [title, setTitle] = createSignal("Untitled lesson");
export const [replay, setReplay] = createSignal<{ t: number; d: number; playing: boolean } | null>(null);
export const [stats, setStats] = createSignal<{ backend: string; strokes: number; frameMs: number; fps: number } | null>(null);
export const [toast, setToast] = createSignal<string | null>(null);
export const [editingText, setEditingText] = createSignal<string | null>(null);
export const [activeObject, setActiveObject] = createSignal<string | null>(null);
export const [savedRevision, setSavedRevision] = createSignal(0);
export const [revision, setRevision] = createSignal(0);

let toastTimer: number | undefined;
export function showToast(msg: string, ms = 2600) {
  setToast(msg);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => setToast(null), ms);
}

/** A drop with only the file's address (some file managers and browsers on
 * Linux) or with nothing: a page may not read a file by its address. */
export const NO_FILE = "This drag did not include the file.";

const PREF_KEY = `${APP_SLUG}.prefs`;
export type Accent = "mint" | "graphite" | "blue" | "grass" | "coral" | "sun";
export type SmartShapes = "off" | "auto" | "hold";
export interface Prefs {
  theme: "light" | "dark" | "system";
  accent: Accent;
  /** "rupok": our own filled icons (icons/rupok/); the rest are Solar weights. */
  iconStyle: import("./icons.generated").IconVariant | "rupok";
  toolbar: "bottom" | "left" | "right";
  density: "compact" | "comfortable" | "large";
  touchMode: "auto" | "draw" | "navigate";
  smoothing: number;
  pressure: number;
  showStats: boolean;
  /** The old renderer switch; `renderer` replaced it (kept so saved prefs load). */
  forceWebgl: boolean;
  /** Which renderer to start: Auto is WebGPU where there is one (perf.ts). */
  renderer: "auto" | "webgpu" | "webgl";
  /** Ink canvas pixels per screen pixel: Auto adapts (perf.ts). */
  renderScale: "auto" | "100" | "75" | "50";
  /** Draw changing ink in a small canvas under the pen (the wet tile), and its size. */
  wetLayer: "off" | "small" | "medium" | "large";
  /** Let Windows draw the ink trail ahead of our frames (wetInk.ts). */
  inkTrail: boolean;
  /** Windows app: wet ink drawn by a native layer (nativeInk.ts). */
  nativeWetInk: boolean;
  /** Panels without the frosted-glass blur (less work for the compositor). */
  flatPanels: boolean;
  showPages: boolean;
  /** Smart Ink shapes (pen only): off, snap on pen-up, or hold still to snap. */
  smartShapes: SmartShapes;
  /** The on-mode the toolbar toggle switches back to. */
  smartLast: Exclude<SmartShapes, "off">;
  /** Smart repeat: a pattern drawn 2–3 times shows a faint continuation a tap fills in (smartRepeat/). */
  smartRepeat: boolean;
  /** Smart ink families (Settings → Pen & ink → Smart ink). */
  smartGraphs: boolean;
  smartFlowchart: boolean;
  smartGates: boolean;
  smartNumberLine: boolean;
  smartGeometry: boolean;
  smartTables: boolean;
  smartScience: boolean;
  /** Per-mode chrome and toolbar (docs/ui-config.md); missing modes use the defaults. */
  modes?: Partial<ModesConfig>;
  /** Writing hand: dock popovers open away from it, so the arm never covers them. */
  hand: "right" | "left";
  /** Eraser and palm duster: rub out only what they cover, or whole strokes. */
  eraserMode: "partial" | "stroke" | "all";
  /** Slide pages are the board: ink, shapes and placed items stay on them. */
  keepInkOnPage: boolean;
  /** The pages drawer stays open after a jump (Teach, phones, "Show pages"). */
  pagesPinned: boolean;
  /** The screen edge the pages panel and its edge tab sit on (pagesSide.ts). */
  pagesSide: import("./pagesSide").PagesSide;
  /** Pen style of each ink tool (brushes.ts). */
  penBrush: string;
  hlBrush: string;
  shapeBrush: string;
  /** Opacity of marker strokes. */
  markerOpacity: number;
  /** The stamps in the long-press quick menu, in order (stamps.ts ids). */
  stampFavorites: string[];
  /** Long-press with the pen opens the stamps quick menu. */
  stampQuickMenu: boolean;
  /** Custom stamps may play their short sound (Settings → Pen & ink → Stamps). */
  stampSounds: boolean;
  /** Board sounds while writing and erasing (inkSound.ts). */
  inkSounds: boolean;
  inkVolume: number;
  /** Which recording the pens play: "auto" matches each pen (inkSoundRules.ts). */
  inkSoundVoice: "auto" | "stylus" | "chalk" | "marker" | "pencil";
  /** The teacher's saved dock layouts (Customize dock → Save layout). */
  dockPresets?: import("./modes").DockPreset[];
  /** The Modern docks kept while the Classic layout is on, so switching
   * back restores the teacher's own dock (layout.ts). */
  modernDocks?: Partial<Record<"prepare" | "teach", import("./modes").DockConfig>>;
  /** Classic: the first and last islands trade sides (the menu island on the right). */
  islandSwap: boolean;
  /** The first-run "Which layout do you prefer?" was answered. */
  layoutChosen?: boolean;
  /** Teach shows only a small controller in the bottom-left corner
   * (modes.ts → MINIMAL_TEACH); the teacher's own Teach layout is kept. */
  teachMinimal: boolean;
  /** 3: the Rupok icons were turned on once (they replaced Linear as the default; v0.2.7 stored 2 without switching). */
  iconsRev?: number;
  /** 1: the Magic pen moved off the dock into the pen's panel (v0.2.13). */
  magicDockRev?: number;
}
const defaults: Prefs = {
  theme: "system", accent: "mint", iconStyle: "rupok", iconsRev: 3, magicDockRev: 1, toolbar: "bottom", density: "comfortable",
  touchMode: "auto", smoothing: 0.05, pressure: 0.8, showStats: false, forceWebgl: true, showPages: true,
  renderer: "auto", renderScale: "auto", wetLayer: "medium", inkTrail: true, nativeWetInk: true, flatPanels: false,
  smartShapes: "off", smartLast: "auto", smartRepeat: false, hand: "right", eraserMode: "partial", keepInkOnPage: true, pagesPinned: false, pagesSide: "left",
  smartGraphs: false, smartFlowchart: true, smartGates: true, smartNumberLine: true,
  smartGeometry: true, smartTables: true, smartScience: false,
  islandSwap: false, teachMinimal: false, penBrush: "pen", hlBrush: "pen", shapeBrush: "pen", markerOpacity: 0.8,
  stampFavorites: ["star", "tick", "cross", "thumbs-up", "hundred", "excellent"], stampQuickMenu: true, stampSounds: true, inkSounds: false, inkVolume: 0.6, inkSoundVoice: "auto",
};

/** Smart ink families that are on, as the engine's comma-separated list. */
export function smartFamilies(p: Prefs): string {
  const on: [boolean, string][] = [
    [p.smartGraphs, "graphs"], [p.smartFlowchart, "flowchart"], [p.smartGates, "gates"],
    [p.smartNumberLine, "numberline"], [p.smartGeometry, "geometry"], [p.smartTables, "tables"],
    [p.smartScience, "science"],
  ];
  return on.filter(([v]) => v).map(([, n]) => n).join(",");
}

/** The default of every pref (Settings → "Reset this section"). */
export const PREF_DEFAULTS: Readonly<Prefs> = defaults;

function loadPrefs(): Prefs {
  try {
    const stored = JSON.parse(localStorage.getItem(PREF_KEY) || "{}");
    const saved = { ...defaults, ...stored };
    // v0.2.12 defaults: 5% smoothing. Boards that still had the old
    // default move to the new one, once.
    if (stored.defaultsV !== 2) {
      if (stored.smoothing === 0.25) saved.smoothing = defaults.smoothing;
      saved.defaultsV = 2;
    }
    // Graphs are asked for now: two crossing lines turned into axes by
    // themselves. Boards that had it on turn it off, once.
    if (stored.smartV !== 1) {
      saved.smartGraphs = false;
      (saved as any).smartV = 1;
    }
    // Offline maths recognition was removed; drop its old pref.
    delete (saved as any).smartMath;
    const known = ["mint", "graphite", "blue", "grass", "coral", "sun"];
    if (!known.includes(saved.accent)) saved.accent = "mint";
    if (!["off", "auto", "hold"].includes(saved.smartShapes)) saved.smartShapes = "off";
    if (!["auto", "hold"].includes(saved.smartLast)) saved.smartLast = "auto";
    if (saved.hand !== "left") saved.hand = "right";
    if (saved.eraserMode !== "stroke" && saved.eraserMode !== "all") saved.eraserMode = "partial";
    saved.keepInkOnPage = saved.keepInkOnPage !== false;
    saved.pagesSide = saved.pagesSide === "right" ? "right" : "left";
    for (const k of ["penBrush", "hlBrush", "shapeBrush"] as const) if (typeof saved[k] !== "string") saved[k] = "pen";
    if (!(typeof saved.markerOpacity === "number" && saved.markerOpacity >= 0.2 && saved.markerOpacity <= 1)) saved.markerOpacity = 0.8;
    if (!Array.isArray(saved.stampFavorites)) saved.stampFavorites = [...defaults.stampFavorites];
    saved.stampFavorites = saved.stampFavorites.filter((v: unknown) => typeof v === "string").slice(0, 8);
    saved.stampQuickMenu = saved.stampQuickMenu !== false;
    saved.smartRepeat = saved.smartRepeat === true;
    saved.stampSounds = saved.stampSounds !== false;
    saved.inkSounds = saved.inkSounds === true;
    if (!(typeof saved.inkVolume === "number" && saved.inkVolume >= 0 && saved.inkVolume <= 1)) saved.inkVolume = 0.6;
    if (!["auto", "stylus", "chalk", "marker", "pencil"].includes(saved.inkSoundVoice)) saved.inkSoundVoice = "auto";
    if (!["auto", "webgpu", "webgl"].includes(saved.renderer)) saved.renderer = "auto";
    if (!["auto", "100", "75", "50"].includes(saved.renderScale)) saved.renderScale = "auto";
    if (!["off", "small", "medium", "large"].includes(saved.wetLayer)) saved.wetLayer = "medium";
    saved.inkTrail = saved.inkTrail !== false;
    // Native ink was a prototype, off by default, and a start that failed
    // turned it off for good: every board starts with it on, once.
    if (stored.nativeInkV !== 1) {
      saved.nativeWetInk = true;
      (saved as any).nativeInkV = 1;
    }
    saved.nativeWetInk = saved.nativeWetInk !== false;
    saved.flatPanels = saved.flatPanels === true;
    saved.dockPresets = sanitizeDockPresets(saved.dockPresets);
    saved.modes = sanitizeModes(saved.modes);
    if (saved.modernDocks && typeof saved.modernDocks === "object") {
      const md: Prefs["modernDocks"] = {};
      for (const m of ["prepare", "teach"] as const) {
        const d = saved.modernDocks[m];
        if (d && typeof d === "object") md[m] = sanitizeMode(m, { dock: d }).dock;
      }
      saved.modernDocks = md;
    } else delete saved.modernDocks;
    // Linear was the default until the Rupok icons; a stored "linear" is that
    // default, so switch once. A teacher who picks a Solar style keeps it.
    // Read the stored prefs, not `saved`: the defaults already carry iconsRev 2,
    // so checking `saved` never switched a board saved by v0.2.6 or before.
    // 3: v0.2.7 stored 2 without switching, so those boards switch now.
    // The Magic pen sat on the dock next to the pen; it lives in the pen's
    // panel now, so take it off docks saved before (once).
    if (stored?.magicDockRev !== 1) {
      const drop = (d: any) => {
        if (!d || typeof d !== "object") return;
        if (Array.isArray(d.pinned)) d.pinned = d.pinned.filter((t: unknown) => t !== "magic");
        for (const g of [...(Array.isArray(d.groups) ? d.groups : []), ...(Array.isArray(d.split?.groups) ? d.split.groups : [])]) {
          if (Array.isArray(g?.items)) g.items = g.items.filter((t: unknown) => t !== "magic");
        }
      };
      for (const m of ["prepare", "teach"] as const) {
        drop(saved.modes?.[m]?.dock);
        drop(saved.modernDocks?.[m]);
      }
      saved.magicDockRev = 1;
    }
    if (stored?.iconsRev !== 3) {
      saved.iconStyle = "rupok";
      saved.iconsRev = 3;
    }
    // Duotone and Broken looked like Linear at dock size: they became Line.
    if (saved.iconStyle === "line-duotone" || saved.iconStyle === "broken") saved.iconStyle = "linear";
    if (!["rupok", "linear", "bold"].includes(saved.iconStyle)) saved.iconStyle = "rupok";
    saved.layoutChosen = saved.layoutChosen === true;
    saved.islandSwap = saved.islandSwap === true;
    saved.teachMinimal = saved.teachMinimal === true;
    // Classic previews before v0.2.6 had Share and Zoom on the left island:
    // they moved into the ☰ menu (an island the teacher arranged is kept).
    for (const m of ["prepare", "teach"] as const) {
      const g = saved.modes?.[m]?.dock?.style === "islands" ? saved.modes[m].dock.groups?.[0] : undefined;
      const was = g?.items.join(",");
      if (g && (was === "menu,mode,toolbox,share,zoom" || was === "menu,mode,toolbox,share,zoom,ai" || was === "menu,mode,toolbox,zoom,ai")) {
        g.items = ["menu", "mode", "toolbox", "ai"];
        saved.modes[m].dock.pinned = saved.modes[m].dock.pinned.filter((p: string) => p !== "share" && p !== "zoom");
        saved.modes[m].tools = saved.modes[m].tools.filter((t: string) => t !== "share" && t !== "zoom");
      }
    }
    return saved;
  } catch {
    return defaults;
  }
}
export const [prefs, setPrefsSignal] = createSignal<Prefs>(loadPrefs());
/** The configuration a mode is shown with: the stored one (else the
 * default), or the small controller when Teach is set to show only that. */
export const modeConfig = (m: Mode = mode()): ModeConfig => shownMode(prefs().modes, m, prefs().teachMinimal);
/** The teacher's own configuration of a mode (stored, else default): what
 * the editors and the agent ops read and change. */
export const savedModeConfig = (m: Mode): ModeConfig => resolveMode(prefs().modes, m);
export function setPrefs(p: Partial<Prefs>) {
  const next = { ...prefs(), ...p };
  setPrefsSignal(next);
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(next));
  } catch { /* storage unavailable */ }
}

export const ACCENTS: { id: Accent; label: string; color: string }[] = [
  { id: "mint", label: "Mint", color: "#20c997" },
  { id: "graphite", label: "Graphite", color: "#111418" },
  { id: "blue", label: "Blue", color: "#1c7ed6" },
  { id: "grass", label: "Grass", color: "#37b24d" },
  { id: "coral", label: "Coral", color: "#ff6b57" },
  { id: "sun", label: "Sun", color: "#fcc419" },
];

/** Page (board surface) colours. Ink defaults adapt to dark boards. */
export const BOARD_COLORS: { rgba: number; label: string; pattern: string }[] = [
  { rgba: 0xffffffff, label: "White", pattern: "rgba(30, 60, 120, 0.10)" },
  { rgba: 0xfbf7edff, label: "Paper", pattern: "rgba(120, 90, 40, 0.14)" },
  { rgba: 0x1f3b30ff, label: "Chalkboard", pattern: "rgba(255, 255, 255, 0.10)" },
  { rgba: 0x2b2d31ff, label: "Dark grey", pattern: "rgba(255, 255, 255, 0.11)" },
  { rgba: 0x17191cff, label: "Blackboard", pattern: "rgba(255, 255, 255, 0.10)" },
  { rgba: 0x000000ff, label: "Black", pattern: "rgba(255, 255, 255, 0.12)" },
];

export const PEN_COLORS = [0x1c2024ff, 0x3e63ddff, 0xe5484dff, 0x30a46cff, 0xf76b15ff, 0x8e4ec6ff, 0xffffffff];
export const HL_COLORS = [0xffe629ff, 0x86ead4ff, 0x8ec8f6ff, 0xf5a9b8ff, 0xffc182ff];
export const WIDTHS = [2, 4, 8, 16];

export function hex(rgba: number): string {
  return "#" + (rgba >>> 8).toString(16).padStart(6, "0");
}
