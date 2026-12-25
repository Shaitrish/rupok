// The floating Back and Next (components/FloatSteps.tsx): a see-through pair
// the teacher drags to any place on the screen. Pure, for the unit tests.

/** Stored in `rupok.floatSteps`. `x` and `y` are shares (0 to 1) of the room
 * the pair leaves free, so 1 is the right or bottom edge on any screen. */
export interface FloatSteps {
  on: boolean;
  x: number;
  y: number;
  /** How solid the buttons are at rest (0 to 1). */
  fill: number;
  /** Button size, px. */
  size: number;
}
export const FLOAT_STEPS: FloatSteps = { on: false, x: 1, y: 0.7, fill: 0.35, size: 80 };

/** Places a teacher or an agent can pick without dragging. */
export const FLOAT_PLACES = { left: { x: 0, y: 0.7 }, right: { x: 1, y: 0.7 } } as const;
export type FloatPlace = keyof typeof FLOAT_PLACES | "own";
export const floatPlace = (p: { x: number; y: number }): FloatPlace =>
  p.y !== 0.7 ? "own" : p.x === 0 ? "left" : p.x === 1 ? "right" : "own";

/** The pair's new share after a drag of `moved` px, with `room` px free. */
export function placeAfter(start: number, moved: number, room: number): number {
  const at = room > 0 ? start + moved / room : start;
  return Math.min(1, Math.max(0, at || 0));
}

/** A finger wobbles this much (px) in a tap on a big board. */
export const DRAG_PX = 14;
/** Down for longer without moving (ms): a hand that rests, not a tap. */
export const TAP_MS = 700;

export interface Press {
  touch: boolean;
  /** The furthest it went from where it started, px. */
  far: number;
  ms: number;
  /** The widest its contact was, px, and how wide a palm is on this board. */
  wide: number;
  palm: number;
  /** A pen or finger is writing on the board right now. */
  writing: boolean;
}

/** What a press on the pair is: a hand resting there while writing is nothing. */
export function pressDoes(p: Press): "step" | "move" | "nothing" {
  if (p.touch && (p.writing || p.wide >= p.palm)) return "nothing";
  if (p.far > DRAG_PX) return "move";
  return p.ms <= TAP_MS ? "step" : "nothing";
}
