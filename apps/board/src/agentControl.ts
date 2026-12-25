// Board-app operations for the teacher's AI agent (docs/agent-capabilities.md):
// the parts of Rupok that are not the lesson document. Modes, the view,
// replay, celebrations, the current tool, the agent's own undo, PDF export,
// the Library, settings and the Smart Dock. live.ts calls `runBoardOp` for
// these and wraps the stamp operations with the device library ("My
// stamps") around the document op the core runs.
//
// The board enforces the rules before it gets here (live.ts): "Allow AI to
// edit live", Student view, and the agent's permission prompts in the chat.
// Settings and dock changes return an `undo`, which the AI chip's Undo runs.

import type { Controller } from "./controller";
import { type DockGroup, ISLAND_PLACES, type Mode, type ToolbarItem, DEFAULT_MODES, DOCK_PRESETS, TOOLBAR_ITEMS, CORE_TOOLS, SHAPES_PIN, dockWarnings, sanitizeMode, type DockConfig } from "./modes";
import { type Prefs, isView, mode, savedModeConfig, pages, prefs, setColor, setHlColor, setPrefs, setSizes, showToast, sizes, title, tool, type Tool } from "./state";
import { nextFrame } from "./objectSnapshot";
import { celebrate, type CelebrateKind, freshStamps } from "./stamps";
import { agentSettings, setAgentSetting } from "./agentSettings";
import { applyPreset, placeable, resetIslands, saveDock, savePreset, savedPresets } from "./components/DockEditor";
import { bakePlaces, islandPlaces, moveIsland, placeOf, splitPlace } from "./islands";
import { resetDock } from "./dock";
import { layout } from "./layout";
import { isBrush, setBrushOf } from "./brushes";
import { myStamps, resolveStamp } from "./stampLib";
import { deleteStamp as deleteLibStamp, saveStamp } from "./customStamps";
import { pagesFormNow, pagesPanelOpen, panelSide, setPagesPanel } from "./pagesPanel";
import { openPagesPanel } from "./components/classic/edge";
import { setPagesDrawer } from "./viewport";
import { closePartnerPanel, openPartnerPanel } from "./partner";
import { enterFloat, exitFloat, floatItems, floating } from "./float";
import { pillItems } from "./float/items";
import { CLOUD_ID } from "./partner/protocol";
import { teachingStyle, setTeachingStyle } from "./teachingStyle";

function b64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export class AgentOpError extends Error {
  constructor(message: string, public data?: unknown) {
    super(message);
  }
}

export interface BoardOpResult {
  result: unknown;
  /** Puts a settings or dock change back (the AI chip's Undo). */
  undo?: () => void;
  /** The board changed what it shows (refresh). */
  changed?: boolean;
}

/** Ops this module handles (the rest go to the core's `live_apply`). */
export const BOARD_OPS = new Set([
  "set_mode", "zoom_to", "fit_page", "start_replay", "stop_replay", "celebrate", "set_tool", "undo", "tidy_shapes", "edit_image", "export_pdf",
  "library_list", "library_open", "library_create_lesson", "library_move", "library_rename", "library_trash",
  "get_settings", "set_setting", "get_dock_layout", "set_dock_layout", "list_dock_items", "save_dock_preset", "apply_dock_preset",
  "swap_islands", "move_island", "show_pages_panel", "open_partner_panel", "close_partner_panel", "set_float_mode",
  "cloud_upload_lesson", "cloud_share_lesson", "cloud_open_lesson", "cloud_read_lesson", "get_teaching_style", "set_teaching_style",
]);

/** The largest cloud lesson `cloud_read_lesson` hands over (base64 grows it by a third; the live channel takes 64 MiB). */
const MAX_READ_LESSON = 40 * 1024 * 1024;

/** A cloud action for an agent, with what went wrong said for the agent to relay. */
async function guest<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e: any) {
    switch (e?.code) {
      case "declined":
        throw new AgentOpError("The teacher said no in Rupok's dialog. Don't ask again unless they bring it up.");
      case "cloud_signin_required":
        throw new AgentOpError("The teacher is not signed in to Rupok Cloud on the board. Rupok showed them a sign-in prompt: ask them to sign in, then try again.");
      case "rate_limited":
        throw new AgentOpError("Rupok is already asking the teacher something. Wait for their answer, then try again.");
      default:
        throw new AgentOpError(String(e?.message ?? e));
    }
  }
}

function cloudId(v: unknown): string {
  const id = typeof v === "string" ? v.trim() : "";
  return CLOUD_ID.test(id) ? id : fail("cloud_id must be a Rupok Cloud lesson id (from cloud_upload_lesson, cloud_share_lesson or the class platform)");
}

const fail = (m: string): never => {
  throw new AgentOpError(m);
};
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const hexColor = (s: unknown): number | undefined => {
  if (typeof s !== "string" || !/^#?[0-9a-f]{6}$/i.test(s.trim())) return undefined;
  return ((parseInt(s.trim().replace("#", ""), 16) << 8) | 0xff) >>> 0;
};

/** Snapshot of the prefs a settings or dock change touches, for its undo. */
function prefsUndo(c: Controller, keys: (keyof Prefs)[]): () => void {
  const before: Partial<Prefs> = {};
  for (const k of keys) (before as any)[k] = structuredClone(prefs()[k]);
  return () => {
    setPrefs(before);
    c.applyPrefs();
    resetDock("prepare");
    resetDock("teach");
    c.updateInsets(mode() === "teach");
  };
}

const MODE_OF: Record<string, Mode> = { prepare: "prepare", teach: "teach", student: "view", view: "view" };

export async function runBoardOp(c: Controller, op: any, agent: string, lastAgentEdit: () => boolean): Promise<BoardOpResult> {
  switch (op.op) {
    // ------------------------------------------------------------ view
    case "set_mode": {
      const m = MODE_OF[String(op.mode)] ?? fail("mode must be prepare, teach or student");
      if (isView() && m !== "view") fail("The board is in Student view; only the teacher can leave it.");
      c.setMode(m);
      return { result: { mode: op.mode, page: c.board.page_index() + 1 }, changed: true };
    }
    case "fit_page":
      c.board.fit_page();
      return { result: { fitted: true }, changed: true };
    case "zoom_to": {
      const z = num(op.zoom) ?? 1;
      if (z < 0.1 || z > 8) fail("zoom must be between 0.1 and 8 (1 = the fitted slide)");
      const r = c.root.getBoundingClientRect();
      const fit = c.board.fit_zoom() || 1;
      const cam = c.board.camera();
      const zoom = fit * z;
      const cx = num(op.x) ?? cam[0] + r.width / 2 / cam[2];
      const cy = num(op.y) ?? cam[1] + r.height / 2 / cam[2];
      c.board.set_camera(cx - r.width / 2 / zoom, cy - r.height / 2 / zoom, zoom);
      return { result: { zoom: z, x: Math.round(cx), y: Math.round(cy) }, changed: true };
    }
    case "start_replay": {
      if (op.page !== undefined) {
        const n = num(op.page);
        if (!n || n < 1 || n > pages().length) fail(`page ${op.page} does not exist; the lesson has ${pages().length} page(s)`);
        c.board.goto_page(n! - 1);
      }
      const speed = Math.min(8, Math.max(0.5, num(op.speed) ?? 2));
      const d = c.board.replay_start();
      c.board.replay_play(true, speed);
      return { result: { page: c.board.page_index() + 1, duration_s: Math.round(d / 100) / 10, speed }, changed: true };
    }
    case "stop_replay":
      c.board.replay_stop();
      return { result: { stopped: true }, changed: true };
    case "tidy_shapes": {
      // Those items, or what the teacher selected.
      const ids = Array.isArray(op.item_ids) ? op.item_ids : [];
      if (ids.length) {
        if (!["lasso", "interact"].includes(tool())) c.setTool("lasso");
        c.board.select_json(JSON.stringify(ids));
      }
      const made = c.board.tidy_selection();
      if (!made) fail("nothing there reads as a shape: pass item_ids of the strokes of a rough box, circle, triangle, line or arrow (get_current_page lists them), or ask the teacher to select it");
      return { result: { shapes: made, page: c.board.page_index() + 1 }, changed: true };
    }
    case "edit_image": {
      // The board draws the finished picture, then the core writes it (pictures.ts).
      const { editImage } = await import("./pictures");
      return { result: await editImage(c, op, agent), changed: true };
    }
    case "celebrate": {
      const k = (op.kind ?? "stars") as CelebrateKind;
      if (!["stars", "confetti", "hearts"].includes(k)) fail("kind must be stars, confetti or hearts");
      celebrate(k);
      return { result: { celebrated: k } };
    }
    case "set_tool": {
      const tools: Tool[] = ["pen", "highlighter", "eraser", "lasso", "laser", "text", "shape", "stamp", "hand", "interact", "magic"];
      const t = (op.tool === "select" ? "lasso" : op.tool) as Tool;
      if (!tools.includes(t)) fail(`tool must be one of ${tools.join(", ")}`);
      if (isView() && t !== "hand" && t !== "interact") fail("Student view only pans and uses Smart Objects");
      const kind = t === "highlighter" ? "highlighter" : t === "shape" ? "shape" : "pen";
      if (op.brush !== undefined) {
        if (!isBrush(op.brush)) fail("brush must be a pen style such as pen, ballpoint, fountain, marker, pencil, chalk, brush, dashed, dotted, neon or rainbow");
        setBrushOf(kind, op.brush);
      }
      const col = op.color === undefined ? null : hexColor(op.color) ?? fail("color must look like #rrggbb");
      const w = op.width === undefined ? null : num(op.width);
      if (w !== null && (!w || w < 0.5 || w > 200)) fail("width must be 0.5 to 200");
      // The tool first: the engine gives colour and width to the current one.
      c.setTool(t);
      if (col !== null) {
        if (t === "highlighter") setHlColor(col);
        else setColor(col);
        c.board.set_color(col);
      }
      if (w) {
        setSizes({ ...sizes(), [t === "highlighter" ? "highlighter" : t === "eraser" ? "eraser" : "pen"]: w });
        c.board.set_width(w);
      }
      c.applyPrefs();
      return { result: { tool: t } };
    }
    case "undo": {
      if (!lastAgentEdit()) fail("Your last change is no longer the newest one on the board (the teacher has changed it since), so it was not undone. Fix it with another edit, or ask the teacher.");
      c.board.undo();
      return { result: { undone: true }, changed: true };
    }

    // ---------------------------------------------------------- export
    case "export_pdf": {
      const n = pages().length;
      const sel = parsePages(String(op.pages ?? "all"), c.board.page_index(), n);
      const layout = ({ slides: "slides", "handout-2": "handout2", "handout-3": "handout3", handout2: "handout2", handout3: "handout3" } as const)[String(op.layout ?? "slides") as "slides"] ?? fail("layout must be slides, handout-2 or handout-3");
      const steps = ({ finished: "finished", each: "each" } as const)[String(op.steps ?? "finished") as "each"] ?? fail("steps must be finished or each");
      // Slides are pictured in frames the browser only lays out while the board is in view.
      const inView = await Promise.race([nextFrame().then(() => true), new Promise<false>((r) => setTimeout(() => r(false), 2000))]);
      if (!inView) fail("Rupok's window is hidden, so its slides cannot be pictured. Ask the teacher to bring it to the front, then try again.");
      const { exportPdf } = await import("./export-pdf");
      const { bytes, pages: made } = await exportPdf(c, { pages: sel, layout, steps, printFriendly: !!op.print_friendly, includeInk: op.ink !== false, title: title() }, () => {}, new AbortController().signal);
      // The answer travels as base64 in one message (protocol.rs MAX_MESSAGE_BYTES, 64 MiB).
      if (bytes.length > 45 * 1024 * 1024) fail(`The PDF is ${Math.round(bytes.length / 1024 / 1024)} MB, too large to send. Export fewer pages at a time${steps === "each" ? ", or the finished slides" : ""}.`);
      let saved: string | null = null;
      if (op.download) {
        const { savePdfBytes } = await import("./platform");
        saved = await savePdfBytes(`${title().replace(/[\\/:*?"<>|]+/g, "-") || "lesson"}.pdf`, bytes);
      }
      return { result: { title: title(), pages: sel.length, pdf_pages: made, layout: op.layout ?? "slides", steps, bytes: bytes.length, saved_on_board: saved, pdf_base64: b64(bytes) } };
    }

    // ---------------------------------------------------------- library
    case "library_list":
    case "library_open":
    case "library_create_lesson":
    case "library_move":
    case "library_rename":
    case "library_trash":
      return library(c, op);

    // ---------------------------------------------------------- settings
    case "get_settings":
      return { result: { settings: agentSettings(), note: "change one with set_setting(key, value); AI keys, accounts, payments, storage and permissions are not listed: they are the teacher's alone" } };
    case "set_setting": {
      const { result, undo } = setAgentSetting(String(op.key), op.value);
      c.applyPrefs();
      c.updateInsets(false);
      return { result, undo, changed: true };
    }

    // -------------------------------------------------------------- dock
    case "get_dock_layout": {
      const m = dockMode(op.mode);
      const cfg = savedModeConfig(m);
      // Teach set to the small controller: this layout waits until that is off.
      const minimal = m === "teach" && prefs().teachMinimal
        ? { small_controller_only: true, note: "Teach shows only the small controller in the bottom-left corner (set_setting modes.teachMinimal false shows this layout)" }
        : {};
      return { result: { mode: m, dock: cfg.dock, tools: cfg.tools, warnings: dockWarnings(m, cfg), ...(cfg.dock.style === "islands" ? { islands: islandReport(m) } : {}), ...minimal } };
    }
    case "list_dock_items": {
      const items = [...TOOLBAR_ITEMS.map((t) => ({ id: t.id, label: t.label, key: t.key })), { id: SHAPES_PIN.id, label: SHAPES_PIN.label }]
        .filter((t) => t.id !== "rect" && t.id !== "ellipse" && t.id !== "line" && t.id !== "arrow" && t.id !== "shape")
        .map((t) => ({ ...t, always: CORE_TOOLS.includes(t.id as ToolbarItem), prepare: placeable("prepare").includes(t.id as any), teach: placeable("teach").includes(t.id as any) }));
      return {
        result: {
          items,
          positions: ["auto", "left", "right", "top", "bottom", "bottom-left", "bottom-right", "top-left", "top-right"],
          sizes: ["s", "m", "l"],
          presets: [...DOCK_PRESETS.map((p) => ({ name: p.name, hint: p.hint, builtin: true })), ...savedPresets().map((p) => ({ name: p.name, builtin: false }))],
          example: { position: "left", size: "l", groups: [{ label: "Ink", items: ["pen", "highlighter", "eraser"] }], split: { position: "right", groups: [{ items: ["undo", "redo"] }, { items: ["pager"] }] } },
          layout: layout(),
          styles: {
            dock: "The Smart Dock (Modern layout): one bar, groups separated.",
            islands: "The Classic layout: each group is an island along the bottom (or top) edge; the first at the left, the last at the right, the others in the middle. No top bar; the ☰ menu (menu) holds files, export, settings and help.",
          },
          classic_example: { style: "islands", position: "bottom", size: "l", groups: [{ label: "Menu", items: ["menu", "mode", "toolbox", "ai"] }, { label: "Tools", items: ["lasso", "pen", "eraser", "shapes", "hand", "recognize", "stamp", "undo", "redo"] }, { label: "Pages", items: ["pager"] }] },
        },
      };
    }
    case "set_dock_layout": {
      const m = dockMode(op.mode);
      const layout = op.layout;
      if (!layout || typeof layout !== "object" || Array.isArray(layout)) fail("layout must be an object, e.g. {\"position\": \"left\", \"groups\": [{\"items\": [\"pen\", \"eraser\"]}]}");
      const known = new Set(["position", "orientation", "minimized", "pinned", "groups", "split", "size", "sizes", "large", "style"]);
      if ("style" in layout && layout.style !== "islands" && layout.style !== "dock") fail("style must be \"islands\" (the Classic layout: each group is an island) or \"dock\" (the Smart Dock)");
      const unknown = Object.keys(layout).filter((k) => !known.has(k));
      if (unknown.length) fail(`unknown layout keys: ${unknown.join(", ")} (allowed: ${[...known].join(", ")})`);
      const placeableIds = new Set<string>([...placeable(m), "rect", "ellipse", "line", "arrow", "shape"]);
      const items = [...(layout.groups ?? []), ...(layout.split?.groups ?? [])].flatMap((g: any) => (Array.isArray(g) ? g : g?.items ?? []));
      const bad = items.filter((x: unknown) => typeof x !== "string" || !placeableIds.has(x));
      if (bad.length) fail(`not dock buttons in ${m === "teach" ? "Teach" : "Prepare"}: ${bad.join(", ")} (list_dock_items shows the ids)`);
      const undo = prefsUndo(c, ["modes"]);
      const cur = savedModeConfig(m);
      const dock: Partial<DockConfig> = { ...cur.dock, ...layout };
      // A new grouping replaces the old one; a layout without groups keeps them.
      if ("groups" in layout && !layout.groups) delete dock.groups;
      const next = sanitizeMode(m, { chrome: cur.chrome, tools: cur.tools, dock });
      setPrefs({ modes: { ...prefs().modes, [m]: next } });
      resetDock(m);
      c.updateInsets(mode() === "teach");
      return { result: { mode: m, dock: next.dock, warnings: dockWarnings(m, next) }, undo, changed: true };
    }
    case "save_dock_preset": {
      const name = String(op.name ?? "").trim();
      if (!name) fail("name is required");
      if (DOCK_PRESETS.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail(`“${name}” is a built-in layout; pick another name`);
      const modes = (op.modes ?? ["prepare", "teach"]).map((x: string) => dockMode(x)) as ("prepare" | "teach")[];
      const undo = prefsUndo(c, ["dockPresets"]);
      const p = savePreset(name, modes);
      return { result: { saved: p.name, modes: Object.keys(p.modes) }, undo };
    }
    case "show_pages_panel": {
      // The page thumbnails on their screen edge (pagesPanel.ts), as the edge tab does.
      if (op.open !== undefined && typeof op.open !== "boolean") fail("open must be true, false or left out (to toggle)");
      if (op.side !== undefined && op.side !== "left" && op.side !== "right") fail("side must be left or right");
      const before = { open: pagesPanelOpen(), side: panelSide() };
      const restore = prefsUndo(c, ["showPages", "pagesSide"]);
      const open = setPagesPanel(op.open, op.side);
      const undo = () => {
        restore(); // the docked column, and the side
        if (pagesFormNow() === "edge") before.open ? openPagesPanel(before.side) : setPagesDrawer(false);
      };
      return {
        result: { open, side: panelSide(), form: pagesFormNow() === "docked" ? "column" : "slide panel" },
        undo,
        changed: true,
      };
    }
    case "swap_islands": {
      if (op.swapped !== undefined && typeof op.swapped !== "boolean") fail("swapped must be true, false or left out (to swap)");
      const undo = prefsUndo(c, ["islandSwap"]);
      const to = op.swapped ?? !prefs().islandSwap;
      setPrefs({ islandSwap: to });
      return {
        result: { swapped: to, menu_island: to ? "right" : "left", layout: layout(), note: layout() === "classic" ? undefined : "Applies to the Classic layout (set_setting appearance.layout classic)" },
        undo,
        changed: true,
      };
    }
    case "move_island": {
      const m = dockMode(op.mode);
      const d = savedModeConfig(m).dock;
      if (d.style !== "islands") fail(`${m === "teach" ? "Teach" : "Prepare"} does not use the Classic islands (set_setting appearance.layout classic first)`);
      const undo = prefsUndo(c, ["modes", "islandSwap"]);
      if (op.reset === true) {
        resetIslands([m]);
        return { result: { mode: m, reset: true, islands: islandReport(m) }, undo, changed: true };
      }
      const gs = d.groups ?? [];
      const which = op.island ?? "all";
      let groups: DockGroup[];
      if (which === "all") {
        if (op.edge !== "top" && op.edge !== "bottom" && op.collapsed === undefined) fail("for all islands give edge (top or bottom) or collapsed");
        groups = bakePlaces(d, prefs().islandSwap).map((g) => {
          const [, slot] = splitPlace(g.place!);
          const place = op.edge === "top" || op.edge === "bottom" ? placeOf(op.edge, slot) : g.place;
          return { ...g, place, ...(typeof op.collapsed === "boolean" ? { collapsed: op.collapsed || undefined } : {}) };
        });
      } else {
        const i = typeof which === "number" ? which - 1 : gs.findIndex((g) => g.id === which || g.label?.toLowerCase() === String(which).toLowerCase());
        if (i < 0 || i >= gs.length) fail(`no island “${which}”; islands: ${gs.map((g, k) => `${k + 1} ${g.id}`).join(", ")}`);
        if (op.place !== undefined && !(ISLAND_PLACES as unknown[]).includes(op.place)) fail(`place must be one of ${ISLAND_PLACES.join(", ")}`);
        groups = op.place ? moveIsland(d, prefs().islandSwap, i, op.place) : bakePlaces(d, prefs().islandSwap);
        if (typeof op.collapsed === "boolean") groups[i] = { ...groups[i], collapsed: op.collapsed || undefined };
      }
      setPrefs({ islandSwap: false });
      saveDock(m, { groups });
      return { result: { mode: m, islands: islandReport(m) }, undo, changed: true };
    }
    case "apply_dock_preset": {
      const name = String(op.name ?? "").trim().toLowerCase();
      const p = [...DOCK_PRESETS, ...savedPresets()].find((x) => x.name.toLowerCase() === name)
        ?? fail(`no layout “${op.name}”; list_dock_items shows the layouts`);
      const undo = prefsUndo(c, ["modes", "hand"]);
      applyPreset(p!);
      return { result: { applied: p!.name, prepare: savedModeConfig("prepare").dock, teach: savedModeConfig("teach").dock }, undo, changed: true };
    }

    // ------------------------------------------- partner panels (partner/)
    // Only opening and closing: turning a partner on, signing in, "Can add
    // to the board" and the pen are the teacher's (docs/agent-capabilities.md).
    case "open_partner_panel": {
      if (isView()) fail("The board is in Student view; class panels are off there.");
      if (op.side !== undefined && op.side !== "left" && op.side !== "right") fail("side must be left or right");
      if (op.width !== undefined && (num(op.width) === undefined || op.width < 320 || op.width > 720)) fail("width must be between 320 and 720 pixels");
      if (op.partner !== undefined && typeof op.partner !== "string") fail("partner must be a registry id such as course37");
      try {
        const o = openPartnerPanel(c, { partner: op.partner, side: op.side, width: num(op.width) });
        return { result: { opened: o.partner, name: o.name, side: o.side, width: o.width }, changed: true };
      } catch (e: any) {
        throw new AgentOpError(String(e?.message ?? e));
      }
    }
    case "set_float_mode": {
      // Float over other apps (desktop): Rupok hides behind its mini toolbar.
      // The items are settings (`modes.float*`, set_setting).
      const on = typeof op.on === "boolean" ? op.on : !floating();
      try {
        await (on ? enterFloat() : exitFloat());
      } catch (e: any) {
        fail(String(e?.message ?? e));
      }
      return {
        result: { floating: on, items: pillItems(floatItems()) },
        undo: () => void (on ? exitFloat() : enterFloat()).catch(() => {}),
      };
    }
    case "close_partner_panel": {
      try {
        const { closed } = closePartnerPanel(c);
        return { result: { closed }, changed: true };
      } catch (e: any) {
        throw new AgentOpError(String(e?.message ?? e));
      }
    }

    // ------------------------------------- Rupok Cloud (cloud/share.ts)
    // In the teacher's own signed-in cloud. A share link always has the
    // teacher's yes in Rupok's own dialog first (partner/cloud.ts); signing
    // in, turning links off and storage stay the teacher's.
    case "cloud_upload_lesson": {
      if (isView()) fail("The board is in Student view; ask the teacher to switch to Prepare or Teach.");
      const { uploadForAgent } = await import("./partner/cloud");
      const r = await guest(() => uploadForAgent(agent));
      return {
        result: { cloud_id: r.cloudId, title: r.title, uploaded: r.uploaded },
        // Nothing to take back on the board: the cloud copy stays until the teacher trashes it.
        undo: () => showToast("The lesson stays in your Rupok Cloud. To remove it, move it to the trash in the Library.", 5000),
      };
    }
    case "cloud_share_lesson": {
      if (isView()) fail("The board is in Student view; ask the teacher to switch to Prepare or Teach.");
      const { shareOpenLesson } = await import("./partner/cloud");
      const r = await guest(() => shareOpenLesson({ kind: "agent", name: agent }));
      return { result: { cloud_id: r.cloudId, url: r.url, embed_url: r.embedUrl, role: "view and copy" } };
    }
    case "cloud_open_lesson": {
      const id = cloudId(op.cloud_id);
      if (isView()) fail("The board is in Student view; ask the teacher to switch to Prepare or Teach.");
      const { openForGuest } = await import("./partner/cloud");
      const r = await guest(() => openForGuest({ kind: "agent", name: agent }, id));
      return { result: { cloud_id: r.cloudId, opened: r.opened, title: r.title, pages: pages().length }, changed: true };
    }
    case "cloud_read_lesson": {
      const id = cloudId(op.cloud_id);
      const { downloadCloudLesson } = await import("./cloud/share");
      const bytes = await guest(() => downloadCloudLesson(id));
      if (bytes.length > MAX_READ_LESSON) fail(`that lesson is ${Math.round(bytes.length / 1048576)} MB; open it with cloud_open_lesson and read it with path "live" instead`);
      return { result: { cloud_id: id, bytes: bytes.length, rpk_base64: b64(bytes) } };
    }
    case "get_teaching_style": {
      const md = teachingStyle();
      return {
        result: {
          markdown: md,
          empty: !md.trim(),
          note: md.trim()
            ? "follow these preferences when you make slides; when the teacher gives feedback on slides, update them with set_teaching_style (keep it short)"
            : "no teaching style yet: after the teacher's first feedback on slides, write their preferences with set_teaching_style",
        },
      };
    }
    case "set_teaching_style": {
      if (typeof op.markdown !== "string") fail("markdown must be text");
      const before = teachingStyle();
      const err = setTeachingStyle(op.markdown);
      if (err) fail(err);
      return { result: { saved: true, chars: op.markdown.length }, undo: () => void setTeachingStyle(before) };
    }
  }
  throw new AgentOpError(`the board does not know \`${op.op}\``);
}

/** Where each island is now (for agents). */
function islandReport(m: "prepare" | "teach") {
  const d = savedModeConfig(m).dock;
  const places = islandPlaces(d, prefs().islandSwap);
  return (d.groups ?? []).map((g, i) => ({ island: g.id, label: g.label, place: places[i], collapsed: !!g.collapsed, items: g.items }));
}

function dockMode(m: unknown): "prepare" | "teach" {
  if (m === undefined || m === null) return mode() === "teach" ? "teach" : "prepare";
  if (m === "prepare" || m === "teach") return m;
  return fail("mode must be prepare or teach (the Student view has a fixed dock)");
}

/** `all`, `current`, `3`, `2-5`, `1,3,5` → 0-based page indexes. */
export function parsePages(spec: string, current: number, n: number): number[] {
  const s = spec.trim().toLowerCase();
  if (s === "all" || s === "") return Array.from({ length: n }, (_, i) => i);
  if (s === "current") return [current];
  const out: number[] = [];
  for (const part of s.split(",")) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part.trim());
    if (!m) fail(`pages: use all, current, a page like 3 or a range like 2-5 (got “${spec}”)`);
    const a = Number(m![1]), b = Number(m![2] ?? m![1]);
    if (a < 1 || b > n || a > b) fail(`pages ${part.trim()} is outside 1–${n}`);
    for (let i = a; i <= b; i++) if (!out.includes(i - 1)) out.push(i - 1);
  }
  return out;
}

// --------------------------------------------------------------- library

async function library(c: Controller, op: any): Promise<BoardOpResult> {
  const session = await import("./library/session");
  const actions = await import("./library/actions");
  const s = session.store() ?? fail("the Library is not ready on this board (no storage chosen yet)");
  const str = (v: unknown, what: string) => (typeof v === "string" && v.trim() ? v.trim() : fail(`${what} is required`));
  switch (op.op) {
    case "library_list": {
      const entries = await s!.walk(typeof op.folder === "string" ? op.folder : "");
      const q = typeof op.query === "string" ? op.query.toLowerCase() : "";
      const list = entries
        .filter((e) => !q || (e.title ?? e.name).toLowerCase().includes(q))
        .slice(0, 500)
        .map((e) => ({ id: e.path, kind: e.kind, name: e.name, title: e.title, pages: e.pages, modified: e.modified ? new Date(e.modified).toISOString() : undefined }));
      return { result: { open: session.current()?.path ?? null, count: list.length, items: list } };
    }
    case "library_open": {
      const id = str(op.id, "id");
      const st = await s!.stat(id);
      if (!st || st.kind !== "lesson") fail(`no lesson “${id}” in the Library; library_list shows the ids`);
      const ok = await session.openLesson(id, { quiet: true });
      if (!ok) fail(`could not open “${id}”`);
      return { result: { opened: id, title: title(), pages: pages().length }, changed: true };
    }
    case "library_create_lesson": {
      const name = str(op.title, "title");
      const tpl = (op.template ?? "blank") as "blank" | "slides" | "lined" | "grid";
      if (!["blank", "slides", "lined", "grid"].includes(tpl)) fail("template must be blank, slides, lined or grid");
      const prev = session.current()?.path ?? null;
      const path = await actions.newLesson(typeof op.folder === "string" ? op.folder : "", name, tpl);
      if (!op.open && prev && prev !== path) await session.openLesson(prev, { quiet: true });
      return { result: { id: path, title: name, opened: !!op.open || !prev }, changed: true };
    }
    case "library_move": {
      const id = str(op.id, "id");
      const to = await s!.move(id, typeof op.folder === "string" ? op.folder : "");
      session.bump();
      return { result: { id: to, moved_from: id } };
    }
    case "library_rename": {
      const id = str(op.id, "id");
      const to = await actions.renameItem(id, str(op.name, "name"));
      return { result: { id: to, renamed_from: id } };
    }
    case "library_trash": {
      const id = str(op.id, "id");
      if (session.current()?.path === id) fail("that lesson is open on the board; open another lesson first");
      await s!.trash(id);
      session.bump();
      return { result: { trashed: id, note: "the teacher can restore it from the Library's trash" } };
    }
  }
  return fail("unknown library op");
}

// ----------------------------------------------------------------- stamps

/** Board-side half of the stamp ops: the device library joins the core op. */
export async function prepareStampOp(op: any): Promise<any> {
  switch (op.op) {
    case "add_stamp": {
      const lib = myStamps().find((s) => s.id === op.stamp);
      return lib ? { ...op, def: lib } : op;
    }
    case "update_stamp": {
      const lib = myStamps().find((s) => s.id === op.id);
      return lib ? { ...op, base: lib } : op;
    }
    case "delete_stamp":
      return { ...op, in_library: myStamps().some((s) => s.id === op.id) };
  }
  return op;
}

/** After the core ran a stamp op: keep the device library in step. */
export async function finishStampOp(op: any, result: any): Promise<any> {
  switch (op.op) {
    case "list_stamps":
      return { ...result, library: myStamps().map(({ html: _h, svg, ...s }) => ({ ...s, svg: svg && svg.length > 2000 ? `(${svg.length} bytes of SVG)` : svg, source: "library" })) };
    case "create_stamp":
    case "update_stamp": {
      const def = { ...(result.stamp ?? {}), html: op.html ?? myStamps().find((s) => s.id === result.id)?.html };
      try {
        await saveStamp(def);
        return { ...result, in_library: true };
      } catch (e: any) {
        return { ...result, in_library: false, library_error: String(e?.message ?? e) };
      }
    }
    case "delete_stamp": {
      const gone = await deleteLibStamp(op.id);
      return { ...result, deleted_from_library: gone };
    }
    case "add_stamp":
      if (result?.item_id) freshStamps.add(result.item_id);
      return { ...result, name: resolveStamp(op.stamp)?.name };
  }
  return result;
}

export const isStampOp = (name: string) => ["list_stamps", "create_stamp", "update_stamp", "delete_stamp", "add_stamp"].includes(name);

// Automated browsers only (the e2e suites): run a board op as an agent
// would, without a paired agent. Never exposed to a teacher's browser.
if (typeof navigator !== "undefined" && navigator.webdriver) {
  (window as any).rupokBoardOp = async (op: unknown) => {
    const { controller } = await import("./controller");
    if (!BOARD_OPS.has((op as { op: string }).op)) {
      const r = JSON.parse(controller.board.live_apply(JSON.stringify(op), "e2e"));
      controller.sync(true);
      return r;
    }
    return (await runBoardOp(controller, op, "e2e", () => false)).result;
  };
}
