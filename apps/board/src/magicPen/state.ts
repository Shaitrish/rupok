// The magic pen's on-screen state, apart from index.ts so the board can show
// the pen without loading the model client.

import { createSignal } from "solid-js";

/** The pen tip, slide px, while it draws (MagicPenCursor.tsx). */
export const [penTip, setPenTip] = createSignal<{ x: number; y: number; page: number } | null>(null);
/** The magic pen is thinking or drawing. */
export const [penBusy, setPenBusy] = createSignal(false);
/** Where the pen waits while the model starts writing: shown at once, so the
 * class sees the request was heard. */
export const [penHome, setPenHome] = createSignal<{ x: number; y: number; page: number } | null>(null);
/** The magic pen tool's prompt card: where the drawing will go (slide px). */
/** `about`: the teacher picked the Magic pen with something selected, so the
 * prompt is about the selection (drawAboutSelection), not a new drawing. */
export const [penAsk, setPenAsk] = createSignal<{ page: number; x: number; y: number; w: number; h: number; about?: boolean } | null>(null);
