// What the mini toolbar shows while Rupok floats over other apps (desktop).
// Pure and import-free: the board (float/index.ts, Settings), the toolbar
// window (overlay/OverlayToolbar.tsx) and test/float.test.ts share it.
//
// The Rupok mark (back to the board) is always first and not a choice. The
// pen tools (colours, highlighter, eraser, undo, clear) appear only while the
// marker draws, so the toolbar stays small over the teacher's other app.

export type FloatItem = "marker" | "partner" | "objects";

/** In toolbar order. `partner`'s label is the class platform's name when one is on. */
export const FLOAT_ITEMS: readonly { id: FloatItem; label: string; bn: string; hint: string }[] = [
  { id: "marker", label: "Marker", bn: "মার্কার", hint: "Draw over any app on the screen; tap again to use the app below" },
  { id: "partner", label: "Class panel", bn: "ক্লাস প্যানেল", hint: "Comments, raised hands and live exams, over a black backdrop" },
  { id: "objects", label: "Smart Objects", bn: "স্মার্ট অবজেক্ট", hint: "Simulations and Smart Objects (Rupok comes back to add one)" },
];

export type FloatItems = Record<FloatItem, boolean>;

export const DEFAULT_FLOAT_ITEMS: Readonly<FloatItems> = { marker: true, partner: true, objects: true };

/** Untrusted (localStorage): anything odd falls back to the default. */
export function cleanFloatItems(raw: unknown): FloatItems {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...DEFAULT_FLOAT_ITEMS };
  for (const { id } of FLOAT_ITEMS) if (typeof r[id] === "boolean") out[id] = r[id] as boolean;
  return out;
}

/** The items the toolbar shows, in order. With every item off the toolbar
 * still has the Rupok mark, so it is never empty. */
export function pillItems(items: FloatItems): FloatItem[] {
  return FLOAT_ITEMS.filter((i) => items[i.id]).map((i) => i.id);
}

// Events between the board window, the toolbar window and the ink window
// (FLOAT_EVENT and FLOAT_OPEN_EVENT come from apps/desktop/src/overlay.rs).

/** Float mode started or ended (`boolean`). */
export const FLOAT_EVENT = "rupok://float";
/** Desktop → board: open this item (`"partner"` or `"objects"`). */
export const FLOAT_OPEN_EVENT = "rupok://float-open";
/** Board → toolbar: what the mini toolbar shows ({@link FloatToolbarState}). */
export const FLOAT_STATE_EVENT = "rupok://float-state";
/** Toolbar → board: send the state again (the toolbar page just loaded). */
export const FLOAT_HELLO_EVENT = "rupok://float-hello";
/** Board → ink window: a notice to show over the screen (`string`). */
export const FLOAT_TOAST_EVENT = "rupok://float-toast";

export interface FloatToolbarState {
  items: FloatItem[];
  /** The class platform's name ("Course37"), or "Class panel" when none is on. */
  partner: string;
  /** Its count (raised hands, unread questions); 0 shows none. */
  badge: number;
  tone: "accent" | "alert";
  /** Its status chip ("Quiz running"), or null. */
  status: string | null;
}

export const DEFAULT_TOOLBAR_STATE: FloatToolbarState = {
  items: pillItems(DEFAULT_FLOAT_ITEMS), partner: "Class panel", badge: 0, tone: "accent", status: null,
};
