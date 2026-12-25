// Glue between the Rust board engine (WASM) and the Solid UI: render loop,
// pointer input, DOM-item sync, Smart Object bridge, files and autosave.

import { reconcile } from "solid-js/store";
import init, { Board } from "./wasm/rupok.js";
import wasmUrl from "./wasm/rupok_bg.wasm?url";
import {
  type DomItem, type PageInfo, type Tool,
  setCamera, setCanRedo, setCanUndo, setItems, setPageIndex, setPages, setReplay, setSelection, setStats,
  setTitle, setRevision, guides, setGuides, items, prefs, setPrefs, showToast, tool, setTool, setEditingText, revision, setSavedRevision, color, setColor,
  editingText, selectionIds, setSelectionIds, setSelectionMeta, studentEntry, embedEntry, isView, setLessonOpened, mode, setModeSignal, modeConfig,
  smartFamilies, sizes, width,
} from "./state";
import { type Mode, type ToolbarItem, hasTopBar, layoutPins } from "./modes";
import { isClassic } from "./layout";
import { dockSide } from "./dock";
import { cssPx, isPhone, pagesDrawer, safeArea, setPagesDrawer, togglePagesDrawer } from "./viewport";
import { pagesRoom } from "./pagesSide";
import { inkAfterPageChange } from "./inkColor";
import { applyTemplate } from "./library/templates";
import { type DesignDefault, setDesignDefault, setLessonBranding } from "./design";
import { ObjectHost } from "./objects";
import { attachTrackpadPinch } from "./pinch";
import * as inkSound from "./inkSound";
import { pageKey, recallPage, rememberPage } from "./lastPage";
import { autosaveLoad, autosaveStore, designDefaultLoad } from "./storage";
import { dropPending, graphicsAdapter, noteFrame, noteSamples, notePen } from "./inkLatency";
import { gov, markGpuStart, renderScale, resetAutoScale, startOnWebgl, tileSize } from "./perf";
import { applyNativeInk, nativeInkDown, nativeInkMoved, nativeInkRaw, nativeInkState, nativeInkUp } from "./nativeInk";
import { attachTrail, drawsInk, notePointerDown, notePointerUp, penBusy, predictedFor, setPointerKind, trailAfterMove } from "./wetInk";
import { APP_NAME, FILE_EXT, LESSON_MIME } from "./brand";
import { forgetLessonPath, openLessonFiles, openLessonInto, saveLessonBytes } from "./platform";
import { attachMedia, fileKind, insertFile as insertMediaOrModel, mediaKey } from "./media/media";
import { onPresentFullscreenLost, presentFullscreen, toggleFullscreen } from "./fullscreen";
import { openShapesPicker, shapeToolName } from "./shapes";
import { brushOf, opacityOf } from "./brushes";
import { currentStamp, freshStamps, setQuickMenu, stampToPlace } from "./stamps";
import { resolveStamp, syncLessonStamps } from "./stampLib";
import { loadMyStamps, placeCustom } from "./customStamps";
import { repeatAccept, repeatCancel, repeatClear, repeatDown, repeatMove, repeatRevision, repeatTap, repeatUp } from "./smartRepeat";
import { setPenAsk } from "./magicPen/state";

/** Long-press with the pen (held still this long) opens the stamps menu. */
const QUICK_MENU_MS = 650;
const QUICK_MENU_SLOP = 8;

/** Clipboard JSON from `Board.export_items_json` starts with this. */
const CLIP_RE = /^\s*\{"rupok":"clipboard\/v1"/;
const CLIP_BOUNDS_RE = /^\s*\{"rupok":"clipboard\/v1","bounds":\[([^\]]*)\]/;
/** Blob types for media assets (images default to image/<ext>). */
const MEDIA_TYPES: Record<string, string> = {
  mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", ogg: "audio/ogg", wav: "audio/wav",
};
/** Offset of a duplicate or a repeated paste, world units. */
const PASTE_STEP = 24;

function editableTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
}

/** Inputs that take no typing (a slider, a checkbox): Ctrl/⌘ shortcuts such
 * as Undo still reach the board from them; plain keys stay with the input. */
const NON_TEXT_INPUTS = new Set(["range", "checkbox", "radio", "button", "color", "file", "submit", "reset"]);
const nonTextInput = (t: EventTarget | null) =>
  (t as HTMLElement | null)?.tagName === "INPUT" && NON_TEXT_INPUTS.has((t as HTMLInputElement).type);

export class Controller {
  board!: Board;
  objects = new ObjectHost(this);
  canvas!: HTMLCanvasElement;
  /** The wet tile's canvas (crates/rupok-render, "wet tile"); absent in the overlay. */
  wetCanvas: HTMLCanvasElement | null = null;
  root!: HTMLElement;
  world!: HTMLElement;
  private lastRev = -1;
  private lastPage = -1;
  /** The page colour the auto ink was last chosen for (inkColor.ts). */
  private inkBg = 0xffffffff;
  private lastCam = "";
  private frames = 0;
  private fpsT = performance.now();
  private fps = 0;
  private idleSince = performance.now();
  private spaceHeld = false;
  private toolBeforeSpace: Tool | null = null;
  fileHandle: any = null;
  /** Library hooks (src/library/session.ts): save to the lesson's file, adopt opened files. */
  libraryHooks: {
    beforeLoad?(): Promise<void>;
    loaded?(file: File, bytes: Uint8Array): void;
    saved?(bytes: Uint8Array, rev: number): void;
  } = {};

  async init(root: HTMLElement, canvas: HTMLCanvasElement, world: HTMLElement, wetCanvas?: HTMLCanvasElement) {
    attachMedia(this);
    this.root = root;
    this.canvas = canvas;
    this.wetCanvas = wetCanvas ?? null;
    this.world = world;
    await init({ module_or_path: wasmUrl });
    // Auto starts WebGPU where the browser has it; a start that fails, or
    // never finishes, falls back to WebGL2 (perf.ts).
    const webgl = await startOnWebgl();
    const marked = !webgl && prefs().renderer === "auto";
    if (marked) markGpuStart(false);
    try {
      this.board = await Board.create(canvas, webgl, wetCanvas);
    } catch (e) {
      if (webgl) throw e;
      console.warn("WebGPU did not start; using WebGL2", e);
      this.board = await Board.create(canvas, true, wetCanvas);
    }
    if (marked) setTimeout(() => markGpuStart(true), 1500);
    // No GPU: every frame is drawn by the processor and ink will lag. Say
    // so once, where the teacher can do something about it.
    if (!studentEntry && !navigator.webdriver && graphicsAdapter().software) {
      setTimeout(() => showToast("This computer is drawing without its graphics card, so ink will lag. Update the graphics driver; see Settings → About → Graphics.", 9000), 4000);
    }
    // For bench/latency and for support: what the renderer is doing.
    (window as any).rupokPerf = {
      stats: () => ({ ...JSON.parse(this.board.stats_json()), scale: this.scale }),
      frameKind: () => this.board.last_frame_kind(),
      fullFrame: () => this.board.flush_ink(),
    };
    void loadMyStamps();
    // A pinch released below fit springs back; instantly with reduced motion.
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    this.board.set_reduced_motion(still.matches);
    still.addEventListener("change", () => this.board.set_reduced_motion(still.matches));
    this.applyPrefs();
    this.applyPerf();
    this.updateInsets(true);
    new ResizeObserver(() => this.resize()).observe(root);
    // The student viewer never reads or writes the teacher's autosave.
    const saved = studentEntry ? null : await autosaveLoad();
    const designLoaded = studentEntry ? null : designDefaultLoad().then((d) => setDesignDefault((d as DesignDefault | null)?.version === 1 ? (d as DesignDefault) : null));
    let restored = false;
    if (saved) {
      try {
        pageKey("autosave");
        this.board.load(saved);
        this.board.goto_page(recallPage((JSON.parse(this.board.pages_json()) as unknown[]).length));
        restored = true;
      } catch (e) {
        console.warn("autosave could not be restored", e);
      }
    }
    // A fresh board starts like New lesson: the teacher's default page design, else a dark page.
    if (!restored && designLoaded) {
      await designLoaded;
      applyTemplate(this.board, "Untitled lesson", "blank");
    }
    this.board.set_read_only(isView());
    this.board.set_snap(mode() === "prepare");
    document.documentElement.dataset.mode = mode();
    // Full screen ended by the browser (held Esc, its own UI): Teach ends too.
    onPresentFullscreenLost(() => mode() === "teach" && this.exitMode());
    this.setTool(isView() ? "hand" : tool());
    this.sync(true);
    setSavedRevision(this.board.revision());
    this.loop();
    if (!studentEntry) {
      // Never mid-stroke: a save serialises the whole lesson (tens to
      // hundreds of ms on a big one) and would also delay the next stroke's
      // first frame. Wait for a 1 s pause in the writing; after 30 s without
      // a save, a 0.4 s pause (longer than the gaps between strokes of a
      // word) will do; after 2 min, any gap (docs/performance.md).
      setInterval(() => {
        const due = performance.now() - this.lastAutosave;
        if (!penBusy(due > 120000 ? 0 : due > 30000 ? 400 : 1000)) void this.autosave();
      }, 250);
      window.addEventListener("beforeunload", () => this.autosave());
    }
    // Clicking into a Smart Object to use it dismisses the selection frame.
    window.addEventListener("blur", () =>
      setTimeout(() => {
        // Only in "use objects": elsewhere objects ignore the pointer, so focus
        // moving into one was not the teacher's doing.
        if (tool() === "interact" && document.activeElement instanceof HTMLIFrameElement && selectionIds().length) this.board.select_json("[]");
      }, 0),
    );
  }

  applyPrefs() {
    const p = prefs();
    this.board.set_touch_mode(p.touchMode);
    this.board.set_smoothing(p.smoothing);
    this.board.set_pressure_gamma(p.pressure);
    this.board.set_smart_ink(p.smartShapes);
    this.board.set_smart_families(smartFamilies(p));
    this.board.set_eraser_mode(p.eraserMode);
    this.board.set_clip_ink(p.keepInkOnPage);
    for (const k of ["pen", "highlighter", "shape"] as const) this.board.set_brush(k, brushOf(k, p), opacityOf(k, p));
  }

  /** Place a stamp centred on the board point (`x`, `y`, CSS px of the
   * board): the Stamps tool's current stamp unless one is given. */
  placeStamp(x: number, y: number, id = currentStamp().id, emoji = currentStamp().emoji): string | undefined {
    if (isView()) return undefined;
    if (resolveStamp(id)) {
      // A custom stamp: placed with its definition (one undo step).
      const placed = placeCustom(this, id, x, y);
      if (placed) {
        freshStamps.add(placed);
        this.sync(true);
      }
      return placed;
    }
    const s = stampToPlace(id, emoji);
    const placed = this.board.add_stamp(s.kind, s.text, x, y, s.w, s.h, s.color);
    if (placed) {
      freshStamps.add(placed);
      this.sync(false);
    }
    return placed;
  }

  /** Toolbar / M key: Smart shapes off, or back to the last on-mode. */
  toggleSmartInk() {
    const p = prefs();
    const cur = p.smartShapes;
    const on = cur === "off";
    setPrefs(cur === "off" ? { smartShapes: p.smartLast } : { smartShapes: "off", smartLast: cur });
    this.applyPrefs();
    showToast(
      !on ? "Smart shapes off"
        : p.smartLast === "hold" ? "Smart shapes on: hold the pen still to snap a shape"
          : "Smart shapes on: shapes snap when you lift the pen",
    );
  }

  private lastSize = { w: 0, h: 0 };
  /** Ink canvas pixels per screen pixel, per axis (perf.ts). */
  scale = 1;
  resize() {
    const r = this.root.getBoundingClientRect();
    const wasFit = !!this.fitCam && this.board.camera().join(",") === this.fitCam;
    const was = this.lastSize;
    this.lastSize = { w: r.width, h: r.height };
    const dpr = window.devicePixelRatio || 1;
    // The canvas is drawn at `scale` of the screen's pixels and stretched
    // to the board by CSS (.ink is 100 % wide and high).
    this.scale = renderScale(r.width, r.height, dpr);
    this.board.resize(r.width, r.height, dpr * this.scale);
    this.applyWetTile();
    // Teach keeps the slide fitted to the screen (window resize, fullscreen).
    // Elsewhere the slide re-fits when the screen turns (portrait ⇄ landscape)
    // or when it was still fitted, but never while text is being typed (an
    // on-screen keyboard resizing the window must not move the page).
    const turned = was.w > 0 && was.w > was.h !== r.width > r.height;
    if (mode() === "teach") this.updateInsets(true);
    else if (was.w > 0 && (turned || wasFit) && !editingText()) this.updateInsets(true);
  }

  // ----------------------------------------------------------------- modes

  private modeBeforeTeach: Mode = "prepare";
  private toolBeforeView: Tool = "pen";

  /** Switch mode: chrome and toolbar follow `modeConfig`, the Student view is
   * read-only, and Teach fits the slide to the screen. */
  setMode(m: Mode) {
    const prev = mode();
    if (m === prev) return;
    this.objects.text.end();
    // The embedded viewer (rupok.app/embed/) is read-only for good: never the editor in another site's frame.
    if (embedEntry && m !== "view") return;
    if (m === "teach") this.modeBeforeTeach = prev;
    // Teach is truly full screen: no title bar, no browser chrome.
    void presentFullscreen(m === "teach");
    setModeSignal(m);
    document.documentElement.dataset.mode = m;
    this.board.set_read_only(m === "view");
    this.board.set_snap(m === "prepare");
    // Teach: the slide touches the screen edges (no fit margin, no insets).
    this.board.set_fit_margin(m === "teach" ? 0 : 0.03);
    if (this.board.replay_state().length) this.board.replay_stop();
    // Keep the current tool only if the new mode's toolbar has it.
    const tools = modeConfig(m).tools;
    if (m === "view") this.toolBeforeView = tool();
    // Coming back from the Student view, pick up the tool used before it.
    const want = prev === "view" ? this.toolBeforeView : tool();
    if (m === "view") this.setTool("hand");
    else if (!tools.includes(want)) this.setTool((tools.find((t) => this.isDrawingTool(t)) as Tool) ?? "pen");
    else this.setTool(want);
    this.updateInsets(true);
  }

  /** Leave Teach (Esc / exit button) to the mode it was entered from. */
  exitMode() {
    this.setMode(mode() === "teach" ? (this.modeBeforeTeach === "teach" ? "prepare" : this.modeBeforeTeach) : "prepare");
  }

  private isDrawingTool(t: ToolbarItem): boolean {
    return !["undo", "redo", "pager", "replay", "exit", "smartink"].includes(t);
  }

  /** In Teach, a zoom or pan snaps back to the fitted slide once released
   * ("fit lock"); showing the zoom chip in Teach turns the lock off. */
  private pointersDown = 0;
  private lastNav = 0;
  private fitCam = "";
  private snapBack(now: number) {
    // Classic: a Zoom button on the islands is the zoom chip.
    if (mode() !== "teach" || modeConfig().chrome.zoom || layoutPins(modeConfig().dock).includes("zoom") || this.pointersDown > 0 || now - this.lastNav < 700) return;
    const cam = this.board.camera().join(",");
    if (this.fitCam && cam !== this.fitCam) {
      this.board.fit_page();
      this.fitCam = this.board.camera().join(",");
    }
  }

  // ------------------------------------------------------------------ loop

  /** Apply the Performance lab settings (render scale, wet-ink layer, flat
   * panels, native ink) now, without a reload. */
  applyPerf() {
    resetAutoScale();
    document.documentElement.toggleAttribute("data-flat-panels", prefs().flatPanels);
    this.resize();
    void applyNativeInk((hidden) => this.board.set_wet_hidden(hidden));
  }

  /** Called at the start of every frame, before the board draws (the speed
   * test's scripted pen feeds its samples here, as the browser delivers a
   * real pen's just before the frame). */
  beforeFrame: ((now: number) => void) | null = null;

  /** Size the wet tile for the canvas, or switch it off (Settings → About →
   * Performance lab → Wet-ink layer). The renderer moves it; `placeWetTile`
   * follows with CSS. */
  applyWetTile() {
    const c = this.wetCanvas;
    if (!c) return;
    if (!this.board.has_wet_tile()) {
      // The tile could not be set up: everything is drawn in the main canvas.
      c.style.display = "none";
      return;
    }
    const size = prefs().wetLayer;
    const on = size !== "off";
    const [w, h] = this.board.canvas_size();
    const [tw, th] = tileSize(w, h, on ? size : "medium");
    this.board.set_wet_tile(on, tw, th);
    c.style.display = on ? "" : "none";
    // One tile pixel covers what one main-canvas pixel covers.
    const k = this.lastSize.w / Math.max(1, w), ky = this.lastSize.h / Math.max(1, h);
    c.style.width = `${tw * k}px`;
    c.style.height = `${th * ky}px`;
    this.tileKey = "";
  }

  private tileKey = "";
  /** Move the wet tile's canvas to where the renderer drew it. */
  private placeWetTile() {
    const c = this.wetCanvas;
    if (!c) return;
    const r = this.board.wet_tile_rect();
    if (!r.length) return;
    const key = `${r[0]},${r[1]}`;
    if (key === this.tileKey) return;
    this.tileKey = key;
    const [w, h] = this.board.canvas_size();
    c.style.transform = `translate(${(r[0] * this.lastSize.w) / Math.max(1, w)}px, ${(r[1] * this.lastSize.h) / Math.max(1, h)}px)`;
  }

  private loop = () => {
    const t0 = performance.now();
    this.beforeFrame?.(t0);
    const drew = this.board.frame();
    if (drew) this.placeWetTile();
    noteFrame(drew, performance.now() - t0, drew ? this.board.last_frame_kind() : 0);
    // The render scale follows real frame times; it changes between strokes.
    gov.frame(t0, drew);
    if (this.pointersDown === 0 && !penBusy(400) && gov.settle()) this.resize();
    this.rect = null;
    this.sync(false);
    // Snapping guides show while something is dragged in Prepare.
    if (this.pointersDown > 0 || guides().length) setGuides(Array.from(this.board.guides()));
    const now = performance.now();
    this.snapBack(now);
    if (drew) {
      this.frames++;
      this.idleSince = now;
    } else if (now - this.idleSince > 1500) {
      if (this.board.maintain()) this.idleSince = now;
    }
    if (now - this.fpsT > 500) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsT));
      this.frames = 0;
      this.fpsT = now;
      if (prefs().showStats) {
        const s = JSON.parse(this.board.stats_json());
        setStats({ backend: s.backend, strokes: s.strokes, frameMs: s.frameMs, fps: this.fps });
      }
      const r = this.board.replay_state();
      setReplay(r.length ? { t: r[0], d: r[1], playing: r[2] > 0 } : null);
    }
    requestAnimationFrame(this.loop);
  };

  /** Pull engine state into the UI when the camera or document changed. */
  sync(force: boolean) {
    const cam = this.board.camera();
    const key = cam.join(",");
    if (key !== this.lastCam) nativeInkMoved();
    if (force || key !== this.lastCam) {
      this.lastCam = key;
      const [x, y, z] = cam;
      this.world.style.transform = `scale(${z}) translate(${-x}px, ${-y}px)`;
      this.world.style.setProperty("--zoom", String(z));
      setCamera([x, y, z]);
    }
    const rev = this.board.revision();
    if (force || rev !== this.lastRev) {
      // A page change refits in the engine: remember Teach's fitted camera.
      if (mode() === "teach" && this.board.page_index() !== this.lastPage) this.fitCam = key;
      this.lastPage = this.board.page_index();
      this.lastRev = rev;
      setRevision(rev);
      const list: DomItem[] = JSON.parse(this.board.dom_items_json());
      setItems(reconcile(list, { key: "id" }));
      const pageList = JSON.parse(this.board.pages_json()) as PageInfo[];
      setPages(pageList);
      setLessonBranding(JSON.parse(this.board.branding_json()));
      syncLessonStamps(this.board.stamp_defs_json());
      setPageIndex(this.board.page_index());
      rememberPage(this.board.page_index());
      // Teach paints the letterbox around the slide in the page colour.
      const bg = pageList[this.board.page_index()]?.bg_color ?? 0xffffffff;
      document.documentElement.style.setProperty("--board-page", "#" + (bg >>> 8).toString(16).padStart(6, "0"));
      if (bg !== this.inkBg) this.penForBoard(bg);
      const b = this.board.selection_bounds();
      setSelection(b.length ? Array.from(b) : null);
      setSelectionIds(JSON.parse(this.board.selection_json()) as string[]);
      setSelectionMeta(JSON.parse(this.board.selection_meta_json()));
      setCanUndo(this.board.can_undo());
      setCanRedo(this.board.can_redo());
      setTitle(this.board.title());
      this.objects.syncItems(list);
      // Undo, Redo or an agent changed the page: Smart repeat drops a stale faint copy.
      repeatRevision();
    }
  }

  // ----------------------------------------------------------------- tools

  setTool(t: Tool) {
    repeatClear();
    // Student view: only panning and using Smart Objects.
    if (isView() && t !== "interact" && t !== "voice") t = "hand";
    // Leaving "use objects": take keyboard focus back from any object iframe so
    // shortcuts and the clicker reach the board again.
    if (t !== "interact" && document.activeElement instanceof HTMLIFrameElement) document.activeElement.blur();
    setTool(t);
    if (t === "interact" || t === "text" || t === "stamp" || t === "voice" || t === "magic") {
      // A just-placed object stays selected in "use objects" so it can be
      // resized right away; the text tool starts fresh.
      this.board.set_tool("lasso");
      // The Magic pen with something selected: ask about the selection, in place.
      const sel = t === "magic" ? this.board.selection_bounds() : [];
      if (sel.length === 4) setPenAsk({ page: this.board.page_index() + 1, x: sel[0], y: sel[1], w: sel[2] - sel[0], h: sel[3] - sel[1], about: true });
      else if (t === "text" || t === "stamp" || t === "voice" || t === "magic") this.board.select_json("[]");
    } else {
      this.board.set_tool(t === "shape" ? shapeToolName() : t);
      // A colour or size picked with another tool went to that tool's style
      // in the engine: the pen writes with what the dock shows.
      if (t === "pen") {
        this.board.set_color(color());
        this.board.set_width(sizes().pen ?? width());
      }
    }
  }

  /** Tools in which a selection is shown and can be edited. */
  selecting(): boolean {
    const t = tool();
    return t === "lasso" || t === "interact";
  }

  // ------------------------------------------------------------- selection

  deleteSelection() {
    if (selectionIds().length) this.board.delete_selection();
  }

  duplicateSelection() {
    const ids = selectionIds();
    if (ids.length) this.board.duplicate_items(ids, PASTE_STEP, PASTE_STEP);
  }

  bringSelectionToFront() {
    const ids = selectionIds();
    if (ids.length) this.board.bring_to_front_many(ids);
  }

  groupSelection() {
    if (selectionIds().length < 2) return showToast("Select two or more items to group");
    if (this.board.group_selection()) showToast(`Grouped ${selectionIds().length} items`);
  }

  ungroupSelection() {
    const n = this.board.ungroup_selection();
    showToast(n ? `Ungrouped ${n === 1 ? "the group" : `${n} groups`}` : "Nothing to ungroup");
  }

  /** Merge selected ink into one unit; with box items, group instead. */
  mergeSelection() {
    const n = selectionIds().length;
    const r = this.board.merge_selection();
    if (r === "merged") showToast(`Merged ${n} strokes: they move and erase as one`);
    else if (r === "grouped") showToast("Only ink can be merged, so the selection was grouped instead");
    else showToast("Select two or more strokes to merge");
  }

  // ------------------------------------------------------------- clipboard

  /** In-app clipboard: always works, even when the system clipboard is blocked. */
  private clip: string | null = null;
  private pasteCount = 0;
  private pendingSystemCopy: string | null = null;

  /** Copy (or cut) the selection to the in-app clipboard and, when the
   * browser allows, the system clipboard as marked `text/plain`, so a paste
   * works in another tab or lesson. */
  copySelection(cut: boolean) {
    const ids = selectionIds();
    if (!ids.length) return;
    const json = this.board.export_items_json(ids);
    this.clip = json;
    // A paste after a cut lands in place; after a copy it is offset.
    this.pasteCount = cut ? -1 : 0;
    if (cut) this.board.delete_selection();
    // The native copy/cut event that follows the shortcut writes the system
    // clipboard; if it never comes, fall back to the async API.
    this.pendingSystemCopy = json;
    setTimeout(() => {
      if (this.pendingSystemCopy === json) {
        this.pendingSystemCopy = null;
        navigator.clipboard?.writeText(json).catch(() => {});
      }
    }, 0);
    const n = ids.length;
    showToast(`${cut ? "Cut" : "Copied"} ${n} item${n === 1 ? "" : "s"}`);
  }

  /** Paste clipboard JSON. Repeated pastes step down-right; items that would
   * land off-screen (e.g. from another tab) are centred in view instead. */
  paste(json: string) {
    if (isView()) return;
    this.pasteCount++;
    const step = Math.max(0, this.pasteCount) * PASTE_STEP;
    let dx = step, dy = step;
    const m = json.match(CLIP_BOUNDS_RE);
    if (m) {
      const [x0, y0, x1, y1] = m[1].split(",").map(Number);
      const [vx0, vy0, vx1, vy1] = this.visibleWorld();
      const onScreen = x1 + dx > vx0 && x0 + dx < vx1 && y1 + dy > vy0 && y0 + dy < vy1;
      if (!onScreen && [x0, y0, x1, y1].every(Number.isFinite)) {
        dx = (vx0 + vx1) / 2 - (x0 + x1) / 2;
        dy = (vy0 + vy1) / 2 - (y0 + y1) / 2;
      }
    }
    try {
      if (!this.selecting()) this.setTool("lasso");
      const ids = this.board.import_items_json(json, dx, dy);
      if (!ids.length) showToast("Nothing to paste");
    } catch (e: any) {
      showToast(`Could not paste: ${e?.message ?? e}`, 5000);
    }
  }

  /** The unobstructed part of the screen in world units: [x0, y0, x1, y1]. */
  visibleWorld(): [number, number, number, number] {
    const r = this.root.getBoundingClientRect();
    const [cx, cy, z] = this.board.camera();
    const [t, rt, b, l] = this.insets;
    return [cx + l / z, cy + t / z, cx + (r.width - rt) / z, cy + (r.height - b) / z];
  }

  private attachClipboard() {
    const handleCopy = (e: ClipboardEvent) => {
      if (!this.pendingSystemCopy || editableTarget(e.target)) return;
      e.clipboardData?.setData("text/plain", this.pendingSystemCopy);
      e.preventDefault();
      this.pendingSystemCopy = null;
    };
    window.addEventListener("copy", handleCopy);
    window.addEventListener("cut", handleCopy);
    // Registered before the app's own paste handler (files, HTML): a Rupok
    // clipboard is handled here and stops there.
    window.addEventListener("paste", (e) => {
      if (editableTarget(e.target)) return;
      if (isView()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      const text = e.clipboardData?.getData("text/plain") ?? "";
      const files = e.clipboardData?.files.length ?? 0;
      if (CLIP_RE.test(text)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.paste(text);
      } else if (!files && !text.trim() && this.clip) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.paste(this.clip);
      }
    });
  }

  // ----------------------------------------------------------------- input

  attachInput(el: HTMLElement) {
    attachTrail(this.canvas);
    const pos = (e: PointerEvent) => {
      const r = this.rootRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const flat = (list: PointerEvent[]) => {
      const out = new Float64Array(list.length * 4);
      const r = this.rootRect();
      list.forEach((e, i) => {
        out[i * 4] = e.clientX - r.left;
        out[i * 4 + 1] = e.clientY - r.top;
        out[i * 4 + 2] = e.pressure;
        out[i * 4 + 3] = e.timeStamp;
      });
      return out;
    };

    el.addEventListener("pointerdown", (e) => {
      // A press on the board ends text editing (preventDefault below would
      // otherwise keep the focus, and the next keys, in the text).
      if (editingText() && document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (tool() === "text" && e.button === 0) {
        const [x, y] = pos(e);
        const id = this.board.add_text(x, y, "Text", 40);
        if (id) setEditingText(id);
        this.setTool("lasso");
        return;
      }
      if (tool() === "stamp" && e.button === 0 && !isView()) {
        // Tap, tap, tap: the Stamps tool stays on.
        const [x, y] = pos(e);
        this.placeStamp(x, y);
        e.preventDefault();
        return;
      }
      // A press the quick menu took may have ended over the menu, where
      // this layer never saw its pointerup: the id is free again.
      this.menuPointers.delete(e.pointerId);
      el.setPointerCapture(e.pointerId);
      this.pointersDown++;
      notePointerDown();
      notePen(true);
      setPointerKind(e.pointerType);
      this.rect = null;
      const [x, y] = pos(e);
      if (e.pointerType === "touch") this.fingers.add(e.pointerId);
      else this.fingers.delete(e.pointerId);
      // The hand landed before the pen: the engine drops what it began.
      if (e.pointerType === "pen" && prefs().touchMode === "auto") {
        for (const id of this.fingers) if (this.inking.has(id)) this.inking.set(id, false);
      }
      this.inking.set(e.pointerId, drawsInk(e, x, y));
      this.board.pointer_down(e.pointerId, x, y, e.pressure, e.timeStamp, e.pointerType, e.button);
      // Smart repeat follows the stroke (samples only; it looks after pen-up).
      repeatDown(e.pointerId, x, y, e.timeStamp, this.inking.get(e.pointerId) ?? false, e.pointerType === "touch");
      // Writing sounds (off unless the teacher turns them on).
      if (inkSound.soundsOn()) {
        const k = inkSound.kindForTool(tool(), this.inking.get(e.pointerId) ?? false);
        if (k) inkSound.down(e.pointerId, k, x, y, e.timeStamp);
      }
      // The Windows app's native layer draws this stroke wet.
      // A finger with another one down navigates, whatever the tool.
      const inks = this.inking.get(e.pointerId) ?? false;
      const others = [...this.inking].filter(([id, ink]) => id !== e.pointerId && (ink || e.pointerType === "touch"));
      nativeInkDown(e, this.rootRect(), inks, inks && !others.length && !this.board.replay_state().length);
      e.preventDefault();
      this.armQuickMenu(e, x, y);
    });
    el.addEventListener("pointermove", (e) => {
      if (!el.hasPointerCapture(e.pointerId)) {
        this.hover(e);
        return;
      }
      if (this.hold && this.hold.id === e.pointerId) {
        const [mx, my] = pos(e);
        if (Math.hypot(mx - this.hold.x, my - this.hold.y) > QUICK_MENU_SLOP) this.disarmQuickMenu();
      }
      const c = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      const samples = c.length ? c : [e];
      this.board.pointer_move(e.pointerId, flat(samples), flat(predictedFor(e)));
      noteSamples(e, samples);
      // No frame of the board shows these: they would wait for the pen-up's.
      if (nativeInkState() === "drawing") dropPending();
      const [tx, ty] = pos(e);
      trailAfterMove(e, this.inking.get(e.pointerId) ?? false, tx, ty);
      inkSound.move(e.pointerId, tx, ty, e.timeStamp, e.pressure);
      repeatMove(e.pointerId, tx, ty);
      this.hover(e);
    });
    // Raw samples, ahead of the frame: only the native ink layer uses them.
    el.addEventListener("pointerrawupdate", (e) => nativeInkRaw(e as PointerEvent));
    const released = (e: PointerEvent) => {
      inkSound.up(e.pointerId);
      this.inking.delete(e.pointerId);
      this.fingers.delete(e.pointerId);
      nativeInkUp(e.pointerId);
      notePointerUp(e.pointerId);
      this.pointersDown = Math.max(0, this.pointersDown - 1);
      if (this.pointersDown === 0) notePen(false);
      this.lastNav = performance.now();
    };
    const up = (e: PointerEvent) => {
      if (this.hold?.id === e.pointerId) this.disarmQuickMenu();
      if (this.menuPointers.delete(e.pointerId)) return;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      released(e);
      const [ux, uy] = pos(e);
      if (repeatTap(e.pointerId, ux, uy, e.timeStamp)) {
        // A tap on Smart repeat's faint copy fills it in; the dot it began is dropped.
        this.board.pointer_cancel(e.pointerId);
        repeatAccept(this.board);
      } else {
        this.board.pointer_up(e.pointerId);
        repeatUp(e.pointerId);
      }
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", (e) => {
      if (this.hold?.id === e.pointerId) this.disarmQuickMenu();
      if (this.menuPointers.delete(e.pointerId)) return;
      released(e);
      this.board.pointer_cancel(e.pointerId);
      repeatCancel(e.pointerId);
    });
    // The pen held still opens the stamps quick menu: the dot it started is
    // dropped, and the rest of that press belongs to the menu.
    this.openQuickMenu = (id: number) => {
      if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
      this.inking.delete(id);
      this.fingers.delete(id);
      nativeInkUp(id);
      notePointerUp(id);
      this.pointersDown = Math.max(0, this.pointersDown - 1);
      if (this.pointersDown === 0) notePen(false);
      this.board.pointer_cancel(id);
      repeatCancel(id);
      this.menuPointers.add(id);
    };
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    // Tap a Smart Object to use it (its buttons and sliders take the next
    // taps): with the Hand tool, or with Select once it is already selected,
    // the way a second click opens a text box. Dragging still pans or moves it.
    // In Prepare with Select, a tap on its words types over them, and only a
    // tap on something to use (a button, a slider, a canvas) uses it.
    let tapObj: { it: DomItem; x: number; y: number; use: boolean } | null = null;
    el.addEventListener("pointerdown", (e) => {
      tapObj = null;
      const t = tool();
      if (!e.isPrimary || (t !== "hand" && t !== "lasso")) return;
      const hit = this.itemAt(e.clientX, e.clientY);
      if (hit?.kind !== "object") return;
      const sel = selectionIds();
      tapObj = { it: hit, x: e.clientX, y: e.clientY, use: t === "hand" || (sel.length === 1 && sel[0] === hit.id) };
    }, { capture: true });
    el.addEventListener("pointerup", (e) => {
      const t = tapObj;
      tapObj = null;
      if (!t || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 8) return;
      const use = () => {
        if (!t.use) return;
        this.board.select_json("[]");
        this.objects.activate(t.it.id);
        showToast("Using the Smart Object: tap its buttons. Pick a pen to write again.", 3200);
      };
      if (mode() === "prepare" && tool() === "lasso" && !t.it.locked) this.objects.text.tap(t.it.id, ...this.inItem(t.it, t.x, t.y), use);
      else use();
    });
    el.addEventListener("dblclick", (e) => {
      // Double-click a text item to edit it.
      const hit = this.itemAt(e.clientX, e.clientY);
      if (hit?.kind === "text" && !hit.stamp && !hit.locked) setEditingText(hit.id);
      else if (hit?.kind === "object" && !this.objects.text.busy()) this.objects.activate(hit.id);
    });

    this.root.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.lastNav = performance.now();
        const r = this.root.getBoundingClientRect();
        if (e.ctrlKey || e.metaKey) {
          this.board.zoom_at(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
        } else {
          this.board.pan(-e.deltaX, -e.deltaY);
        }
      },
      { passive: false },
    );
    // Safari and the macOS app send a trackpad pinch as gesture events.
    attachTrackpadPinch(this.root, (f, x, y) => {
      this.lastNav = performance.now();
      this.board.zoom_at(f, x, y);
    });
  }

  // ------------------------------------------------------ stamps quick menu

  private hold: { id: number; x: number; y: number; timer: number } | null = null;
  private menuPointers = new Set<number>();
  private openQuickMenu: (id: number) => void = () => {};

  private armQuickMenu(e: PointerEvent, x: number, y: number) {
    this.disarmQuickMenu();
    if (!prefs().stampQuickMenu || isView() || e.button !== 0 || tool() !== "pen" || this.pointersDown > 1) return;
    // Only a press that draws ink (not a finger that navigates).
    if (!this.inking.get(e.pointerId)) return;
    const id = e.pointerId;
    const timer = window.setTimeout(() => {
      if (this.hold?.id !== id) return;
      this.hold = null;
      this.openQuickMenu(id);
      setQuickMenu({ x, y });
    }, QUICK_MENU_MS);
    this.hold = { id, x, y, timer };
  }

  private disarmQuickMenu() {
    if (this.hold) clearTimeout(this.hold.timer);
    this.hold = null;
  }

  eraserCursor: ((x: number, y: number, show: boolean) => void) | null = null;
  private eraserShown = false;
  private hover(e: PointerEvent) {
    if (e.pointerType !== "touch" || e.buttons) setPointerKind(e.pointerType);
    // Only touch the eraser ring's style when it shows (or must hide): a
    // style write on every pen move forced a style recalc on the next one.
    const show = tool() === "eraser";
    if (this.eraserCursor && (show || this.eraserShown)) {
      const r = this.rootRect();
      this.eraserCursor(e.clientX - r.left, e.clientY - r.top, show);
      this.eraserShown = show;
    }
  }

  /** Pointer ids whose press draws ink (for the OS ink trail). */
  private inking = new Map<number, boolean>();
  /** Pointer ids that are touches (they are not reused while down). */
  private fingers = new Set<number>();
  /** The board's client rect, read once per frame (cleared in the loop). */
  private rect: DOMRect | null = null;
  private rootRect(): DOMRect {
    return (this.rect ??= this.root.getBoundingClientRect());
  }

  /** A point of the screen in an item's own box, from its top-left corner.
   * A turned item turns about the middle of its box. */
  private inItem(it: DomItem, clientX: number, clientY: number): [number, number] {
    const r = this.root.getBoundingClientRect();
    const [cx, cy, z] = this.board.camera();
    const dx = cx + (clientX - r.left) / z - it.x - it.w / 2;
    const dy = cy + (clientY - r.top) / z - it.y - it.h / 2;
    const [c, s] = [Math.cos(it.rot || 0), Math.sin(it.rot || 0)];
    return [dx * c + dy * s + it.w / 2, dy * c - dx * s + it.h / 2];
  }

  itemAt(clientX: number, clientY: number): DomItem | undefined {
    return [...items].reverse().find((it) => {
      if (it.kind === "fill") return false;
      const [x, y] = this.inItem(it, clientX, clientY);
      return x >= 0 && x <= it.w && y >= 0 && y <= it.h;
    });
  }

  // -------------------------------------------------------------- keyboard

  attachKeys() {
    this.attachClipboard();
    window.addEventListener("keydown", (e) => {
      if (editableTarget(e.target) && !((e.ctrlKey || e.metaKey) && nonTextInput(e.target))) return;
      if (mediaKey(e)) return; // play/pause the focused video (media/media.ts)
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      // Modes: F5 presents (Teach), Alt+1/2/3 picks a mode. By key position:
      // on a Mac, Option+1 types "¡", not "1".
      if (e.key === "F5") { e.preventDefault(); this.setMode("teach"); return; }
      const digit = /^Digit[1-3]$/.test(e.code) ? e.code.slice(5) : e.key;
      if (e.altKey && !mod && ["1", "2", "3"].includes(digit)) {
        e.preventDefault();
        this.setMode((["prepare", "teach", "view"] as const)[Number(digit) - 1]);
        return;
      }
      // The pages drawer: G shows or hides it; Esc closes it first.
      if (!mod && !e.altKey && k === "g") { e.preventDefault(); togglePagesDrawer(); return; }
      if (e.key === "Escape" && pagesDrawer()) { setPagesDrawer(false); return; }
      if (isView()) {
        this.viewKeys(e, mod, k);
        return;
      }
      if (mode() === "teach" && e.key === "Escape" && !selectionIds().length && !this.board.replay_state().length) {
        this.exitMode();
        return;
      }
      if (mod && k === "g") { e.preventDefault(); if (this.selecting()) e.shiftKey ? this.ungroupSelection() : this.groupSelection(); return; }
      if (mod && k === "e") { e.preventDefault(); if (this.selecting()) this.mergeSelection(); return; }
      if (mod && (k === "c" || k === "x") && !e.shiftKey && !e.altKey) {
        // Let the native copy/cut event follow so it can fill the system clipboard.
        if (this.selecting() && selectionIds().length) this.copySelection(k === "x");
        return;
      }
      if (mod && k === "d") { e.preventDefault(); if (this.selecting()) this.duplicateSelection(); return; }
      if (mod && k === "z") { e.preventDefault(); e.shiftKey ? this.board.redo() : this.board.undo(); return; }
      if (mod && k === "y") { e.preventDefault(); this.board.redo(); return; }
      if (mod && k === "s") { e.preventDefault(); this.saveFile(); return; }
      if (mod && k === "o") { e.preventDefault(); this.openFile(); return; }
      if (mod && k === "a") { e.preventDefault(); this.setTool("lasso"); this.board.select_all(); return; }
      if (mod) return;
      if (e.key === " " && !this.spaceHeld) {
        this.spaceHeld = true;
        this.toolBeforeSpace = tool();
        this.setTool("hand");
        e.preventDefault();
        return;
      }
      if (["PageDown", "ArrowRight", "ArrowDown"].includes(e.key)) { e.preventDefault(); this.next(); return; }
      if (["PageUp", "ArrowLeft", "ArrowUp"].includes(e.key)) { e.preventDefault(); this.prev(); return; }
      if (e.key === "Delete" || e.key === "Backspace") { if (this.selecting()) this.deleteSelection(); return; }
      if (e.key === "Escape") { this.board.select_json("[]"); if (this.board.replay_state().length) this.board.replay_stop(); return; }
      const map: Record<string, Tool> = {
        p: "pen", h: "highlighter", e: "eraser", v: "lasso", l: "laser", i: "interact",
        t: "text", r: "rect", o: "ellipse", a: "arrow", n: "line", k: "stamp",
      };
      // Tool keys work for the tools this mode's toolbar has (all in Prepare).
      if (map[k] && (mode() === "prepare" || modeConfig().tools.includes(map[k]))) { this.setTool(map[k]); return; }
      if (k === "m" && (mode() === "prepare" || modeConfig().tools.includes("smartink"))) { this.toggleSmartInk(); return; }
      // S: the Shapes picker (shapes.ts), where the mode has the shape tool.
      if (k === "s" && (mode() === "prepare" || modeConfig().tools.includes("shape"))) { openShapesPicker(); return; }
      if (k === "f") this.toggleFullscreen();
      if (k === "0") this.board.fit_page();
      if (k === "=" || k === "+") this.zoomBy(1.25);
      if (k === "-") this.zoomBy(0.8);
    });
    window.addEventListener("keyup", (e) => {
      if (isView()) return;
      if (e.key === " " && this.spaceHeld) {
        this.spaceHeld = false;
        if (this.toolBeforeSpace) this.setTool(this.toolBeforeSpace);
      }
    });
  }

  /** Student view keys: navigation, zoom, fullscreen, open. No editing. */
  private viewKeys(e: KeyboardEvent, mod: boolean, k: string) {
    if (mod) {
      if (k === "o") { e.preventDefault(); this.openFile(); }
      else if (k === "s" || k === "d") e.preventDefault();
      return;
    }
    if (["PageDown", "ArrowRight", "ArrowDown", " "].includes(e.key)) { e.preventDefault(); this.next(); return; }
    if (["PageUp", "ArrowLeft", "ArrowUp"].includes(e.key)) { e.preventDefault(); this.prev(); return; }
    if (e.key === "Escape") { if (this.board.replay_state().length) this.board.replay_stop(); else this.setTool("hand"); return; }
    if (k === "i") this.setTool(tool() === "interact" ? "hand" : "interact");
    if (k === "f") this.toggleFullscreen();
    if (k === "0") this.board.fit_page();
    if (k === "=" || k === "+") this.zoomBy(1.25);
    if (k === "-") this.zoomBy(0.8);
  }

  /** Change the board colour (the auto pen follows it on the next sync). */
  setBoardColor(rgba: number) {
    const page = JSON.parse(this.board.pages_json())[this.board.page_index()];
    this.board.set_background(page?.pattern ?? "plain", rgba);
  }

  /** The page colour changed (another page, a new colour, a new lesson): the
   * auto pen follows it, white on dark, graphite on light. A colour picked by
   * hand and ink already on the page stay as they are. Text and shapes use
   * the pen colour. */
  private penForBoard(bg: number) {
    const next = inkAfterPageChange(color(), this.inkBg, bg);
    this.inkBg = bg;
    if (next === color()) return;
    setColor(next);
    if (tool() !== "highlighter") this.board.set_color(next);
  }

  /** Zoom chip percentage: relative to fit, so 100 % is the fitted slide. */
  zoomPct(z: number): number {
    const fit = this.board?.fit_zoom() ?? 0;
    return Math.round((fit > 0 ? z / fit : z) * 100);
  }

  zoomBy(f: number) {
    this.lastNav = performance.now();
    const r = this.root.getBoundingClientRect();
    this.board.zoom_at(f, r.width / 2, r.height / 2);
  }

  toggleFullscreen() {
    void toggleFullscreen();
  }

  /** Screen margins covered by chrome: top, right, bottom, left (CSS px). */
  insets: [number, number, number, number] = [0, 0, 0, 0];
  /** Width taken by the docked AI chat panel (ChatPanel.tsx), and its side. */
  chatInset = 0;
  chatSide: "left" | "right" = "right";
  /** Width taken by the Page design sheet while it is open (0 when closed). */
  sheetInset = 0;
  /** Width taken by a docked partner panel (components/PartnerPanel.tsx), its
   * side, and whether Teach keeps the slide beside it ("Keep beside slide"). */
  partnerInset = 0;
  partnerSide: "left" | "right" = "right";
  partnerKeepBeside = true;
  /** Told the chrome's top and bottom margins after each `updateInsets` (the
   * partner panel fits between them, clear of bars and islands). */
  insetsHook: ((top: number, bottom: number) => void) | null = null;

  /** Screen margins covered by chrome, so fit/placement use the visible area. */
  updateInsets(fit = false) {
    const p = prefs();
    // Chrome sizes come from the CSS (phones use larger cells: viewport.ts).
    const tb = cssPx("--tb", p.density === "compact" ? 40 : p.density === "large" ? 56 : 48) + 2 * cssPx("--tb-pad", 6); // cell + 2 × padding
    const bar = cssPx("--bar", 48);
    const phone = isPhone();
    const safe = safeArea();
    const inset = phone ? 8 : 12, gap = phone ? 8 : 12;
    const cfg = modeConfig();
    const classic = isClassic();
    let top = safe.top + inset + (hasTopBar(cfg) && !classic ? bar + gap : 0), bottom = safe.bottom + inset + gap, left = safe.left + inset, right = safe.right + inset;
    // The edge the Smart Dock is docked to (dock.ts); "none" when it floats or is minimised.
    const side = dockSide();
    const dock = cfg.tools.length > 0;
    if (!dock || side === "none") bottom = safe.bottom + inset;
    else if (classic) {
      // The islands' real height on each edge (they grow on very large screens,
      // a folded island is a small pill, islands may sit on both edges, and on
      // a narrow screen an edge's islands stack on two or three lines).
      const rowH = (edge: string) => {
        const rs = Array.from(document.querySelectorAll<HTMLElement>(`.islands-row.${edge} .island, .islands-row.${edge} .isl-pill`), (n) => n.getBoundingClientRect());
        return rs.length ? Math.max(0, Math.max(...rs.map((r) => r.bottom)) - Math.min(...rs.map((r) => r.top))) : 0;
      };
      const hb = document.querySelector(".islands") ? rowH("bottom") : tb, ht = rowH("top");
      if (hb) bottom += hb;
      else bottom = safe.bottom + inset;
      if (ht) top += ht + gap;
    } else if (side === "bottom") bottom += tb;
    else if (side === "top") top += tb + gap;
    else if (side === "left") left += tb + gap;
    else if (side === "right") right += tb + gap;
    // On a phone the pages panel is a drawer over the board: no room kept for it.
    if (p.showPages && cfg.chrome.pages && !phone && !classic) {
      if (p.pagesSide === "right") right = Math.max(right, pagesRoom(inset, gap)) + (dock && side === "right" ? tb + gap : 0);
      else left = Math.max(left, pagesRoom(inset, gap)) + (dock && side === "left" ? tb + gap : 0);
    }
    // The docked chat panel (Prepare only; it is an overlay in Teach).
    if (this.chatInset > 0 && this.chatSide === "right") right = Math.max(right, inset + this.chatInset);
    if (this.chatInset > 0 && this.chatSide === "left") left += this.chatInset;
    // The Page design sheet (PageDesign.tsx) keeps the slide beside it in view.
    if (this.sheetInset > 0 && !phone) right = Math.max(right, this.sheetInset);
    this.insetsHook?.(top, bottom);
    // Teach: chrome floats over the slide, which fills the screen.
    if (mode() === "teach") top = right = bottom = left = 0;
    // A docked partner panel keeps the slide beside it (in Teach too, with "Keep beside slide").
    if (this.partnerInset > 0 && (mode() !== "teach" || this.partnerKeepBeside)) {
      if (this.partnerSide === "right") right = Math.max(right, inset + this.partnerInset);
      else left = Math.max(left, inset + this.partnerInset);
    }
    this.insets = [top, right, bottom, left];
    this.board.set_insets(top, right, bottom, left);
    if (fit) {
      this.board.fit_page();
      this.fitCam = this.board.camera().join(",");
    }
  }

  /** Run before the presenter's Next; one returning true consumes it (e.g.
   * writing the next line of an AI solution, solve/index.ts). */
  nextHooks: (() => boolean)[] = [];

  /** One build step on or back, going through the page's objects in order;
   * false when there is none left that way. Student view cannot change object
   * steps (read-only). */
  stepPage(d: 1 | -1): boolean {
    this.sync(false);
    if (isView()) return false;
    const objs = items.filter((i) => i.kind === "object" && (d > 0 ? this.objects.stepsOf(i) > (i.step ?? 0) : (i.step ?? 0) > 0));
    const o = objs[d > 0 ? 0 : objs.length - 1];
    if (o) this.objects.setStep(o.id, (o.step ?? 0) + d);
    return !!o;
  }

  /** Presenter "next": advance the topmost unfinished Smart Object, else next
   * page. `add`: on the last page, add a page like it (the dock's Next; keys
   * and clickers never add pages). */
  next(add = false) {
    if (this.nextHooks.some((h) => h())) return;
    if (this.stepPage(1)) return;
    const n = JSON.parse(this.board.pages_json()).length;
    const i = this.board.page_index();
    if (i + 1 < n) this.board.goto_page(i + 1);
    else if (add && !isView()) this.board.add_page_like(false);
  }

  prev() {
    if (this.stepPage(-1)) return;
    const i = this.board.page_index();
    if (i > 0) this.board.goto_page(i - 1);
  }

  // ----------------------------------------------------------------- files

  async autosave() {
    if (studentEntry) return;
    const rev = this.board.revision();
    if (rev === this.savedAutosaveRev) {
      // Nothing to save: "overdue" counts from the first unsaved change.
      this.lastAutosave = performance.now();
      return;
    }
    try {
      // The readable summary inside is refreshed at most once a minute here;
      // explicit saves, closing and exports call save().
      const bytes = this.board.save_autosave();
      this.lastAutosave = performance.now();
      await autosaveStore(bytes);
      this.savedAutosaveRev = rev;
      this.libraryHooks.saved?.(bytes, rev);
    } catch (e) {
      console.warn("autosave failed", e);
    }
  }
  private savedAutosaveRev = -1;
  private lastAutosave = performance.now();

  async saveFile() {
    const bytes = this.board.save();
    const name = (this.board.title() || "lesson").replace(/[\\/:*?"<>|]+/g, "-") + `.${FILE_EXT}`;
    try {
      // A new or just-opened lesson (importFiles clears fileHandle) asks where to save.
      if (!this.fileHandle) forgetLessonPath();
      const saved = await saveLessonBytes(name, bytes);
      if (!saved) return;
      this.fileHandle = saved;
      setSavedRevision(revision());
      showToast(`Saved ${saved.split(/[\\/]/).pop()}`);
    } catch (e: any) {
      showToast(`Save failed: ${e?.message ?? e}`);
    }
  }

  async openFile() {
    await openLessonInto(this, await openLessonFiles());
  }

  async importFiles(files: File[]) {
    for (const f of files) {
      const name = f.name.toLowerCase();
      try {
        if (name.endsWith(`.${FILE_EXT}`)) {
          const bytes = new Uint8Array(await f.arrayBuffer());
          await this.libraryHooks.beforeLoad?.();
          this.board.load(bytes);
          this.fileHandle = null;
          setLessonOpened(true);
          showToast(`Opened ${f.name}`);
          this.libraryHooks.loaded?.(f, bytes);
        } else if (isView()) {
          showToast(`Open a .${FILE_EXT} lesson file to view it`);
        } else if (name.endsWith(".pdf")) {
          const { importPdf } = await import("./pdf");
          await importPdf(this, f);
        } else if (name.endsWith(".html") || name.endsWith(".htm")) {
          const html = await f.text();
          const m = html.match(/<title>([^<]*)<\/title>/i);
          const steps = Number(html.match(/data-rupok-steps=["']?(\d+)/)?.[1] ?? 0);
          this.addObject(html, m?.[1]?.trim() || f.name.replace(/\.html?$/i, ""), 1280, 720, steps);
        } else if (f.type.startsWith("image/")) {
          await this.insertImage(f);
        } else if (fileKind(f)) {
          await insertMediaOrModel(f); // video, audio, glTF (media/media.ts)
        }
      } catch (e: any) {
        showToast(`Could not import ${f.name}: ${e?.message ?? e}`, 5000);
      }
    }
  }

  addObject(html: string, title: string, w: number, h: number, steps: number): string | null {
    try {
      const id = this.board.add_object_html(html, title, w, h, steps);
      this.setTool("interact");
      showToast(`Added “${title}”. Press I to use it, P to write on it.`);
      return id;
    } catch (e: any) {
      showToast(`Smart Object rejected:\n${e}`, 7000);
      return null;
    }
  }

  /** Replace items with a Smart Object at build step `step` with saved
   * `state`, as one undo step. */
  replaceWithObject(ids: string[], html: string, title: string, w: number, h: number, steps: number, step: number, state?: unknown): string | null {
    try {
      const id = this.board.replace_with_object_html(ids, html, title, w, h, steps, step, state === undefined ? undefined : JSON.stringify(state));
      this.setTool("interact");
      showToast(`“${title}” is live. Drag the curve or the sliders; Undo brings your sketch back.`);
      return id;
    } catch (e: any) {
      showToast(`Smart Object rejected:\n${e}`, 7000);
      return null;
    }
  }

  async addImageFile(f: File | Blob, maxW = 1280, maxH = 720) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const bmp = await createImageBitmap(f);
    const s = Math.min(1, maxW / bmp.width, maxH / bmp.height);
    const ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg").replace("svg+xml", "svg");
    const [w, h] = [Math.round(bmp.width * s), Math.round(bmp.height * s)];
    bmp.close();
    this.board.add_image(bytes, ext, w, h);
  }

  /** Insert an image the teacher picked or dropped: it lands selected, in
   * Select mode, ready to move or resize. */
  async insertImage(f: File | Blob) {
    if (!this.selecting()) this.setTool("lasso");
    await this.addImageFile(f);
  }

  assetUrls = new Map<string, string>();
  assetUrl(name: string): string {
    let u = this.assetUrls.get(name);
    if (!u) {
      const bytes = this.board.asset(name);
      if (!bytes) return "";
      const ext = name.split(".").pop() || "";
      const type = MEDIA_TYPES[ext] ?? (ext === "svg" ? "image/svg+xml" : ext === "jpg" ? "image/jpeg" : `image/${ext}`);
      u = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
      this.assetUrls.set(name, u);
    }
    return u;
  }
}

export const controller = new Controller();
