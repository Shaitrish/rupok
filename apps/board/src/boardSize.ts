// How big this device's screen is, so the AI writes big enough for the back
// row on a classroom panel. Detected, never asked: the desktop app reads the
// screen's own report (apps/desktop/src/display.rs); on the web a calibrated
// finger tells it, else a large touch screen counts as a 75-inch panel and
// anything else as a laptop or monitor. Settings → Touch → Board size
// overrides it, kept per device in localStorage `rupok.device` (never in an
// exported config: the next board is another size).
//
// readableCapPx() is what the AI's writing reads (magic pen, Solve this).

import { createSignal } from "solid-js";
import { gestures } from "./gesturePrefs";
import { desktopInvoke, isDesktop } from "./platform";
import { jsonStore } from "./settings/bind";

/** The Settings choices; "auto" uses what was detected. */
export const BOARD_SIZES: { value: string; label: string; inches?: number }[] = [
  { value: "auto", label: "Automatic" },
  { value: "laptop", label: "Laptop or monitor", inches: 15 },
  { value: "55", label: "55 inch panel", inches: 55 },
  { value: "65", label: "65 inch panel", inches: 65 },
  { value: "75", label: "75 inch panel", inches: 75 },
  { value: "86", label: "86 inch panel", inches: 86 },
];

export const device = jsonStore("rupok.device", {
  /** One of BOARD_SIZES; "" (older versions) is automatic. */
  board: "auto",
  /** The first-run setup was finished or skipped on this device. */
  setupDone: false,
});

/** What the desktop app read from the screens (inches), 0 when it can't. */
const [screenInches, setScreenInches] = createSignal(0);
if (isDesktop) void desktopInvoke<number | null>("monitor_inches").then((d) => setScreenInches(d ?? 0), () => {});

/** A touch screen, as the teacher's own finger or pen would use it. */
export const touchScreen = () => navigator.maxTouchPoints > 1 && matchMedia("(any-pointer: coarse)").matches;

/** The screen size a reported finger width (CSS px) says: a fingertip touch is about 9 mm wide. */
export function measuredInches(fingerPx: number): number {
  const d = fingerPx > 3 ? Math.hypot(screen.width, screen.height) / (fingerPx / 9) / 25.4 : 0;
  return d >= 10 && d <= 110 ? d : 0; // outside that, the board's touch sizes are not real
}

export type Detected = { inches: number; from: "screen" | "finger" | "guess" };

export function detected(): Detected {
  if (screenInches()) return { inches: screenInches(), from: "screen" };
  const m = measuredInches(gestures().calibration?.finger ?? 0);
  if (m) return { inches: m, from: "finger" };
  const panel = matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 1 && Math.max(screen.width, screen.height) >= 1900;
  return { inches: panel ? 75 : 15, from: "guess" };
}

export function boardInches(): number {
  return BOARD_SIZES.find((b) => b.value === device.read().board)?.inches ?? detected().inches;
}

/** A panel the room reads from afar (40 inch and up), not a laptop or a monitor. */
export const isPanel = () => boardInches() >= 40;

/** CSS px per mm of this screen: its diagonal in CSS px over its diagonal in mm. */
export const pxPerMm = (): number => Math.hypot(screen.width, screen.height) / (boardInches() * 25.4);

/**
 * Cap height, in CSS px, that the back row of a classroom reads on this
 * panel: 1 mm of letter per 150 mm from 7 m (47 mm; about 54 px on a full HD
 * 75-inch panel). null on a laptop or monitor: in an online class students
 * watch on their own screens, so the writing keeps its page-relative size.
 */
export function readableCapPx(): number | null {
  return isPanel() ? Math.round((7000 / 150) * pxPerMm()) : null;
}

/** One plain line for Settings: what Rupok thinks this screen is, and why. */
export function describeScreen(): string {
  const d = detected();
  const n = Math.round(d.inches);
  if (d.from === "screen") return d.inches >= 40 ? `This screen reports ${n} inch: a classroom panel.` : `This screen reports ${n} inch: a laptop or monitor.`;
  if (d.from === "finger") return `Your calibration puts this screen at about ${n} inch.`;
  return d.inches >= 40 ? "A large touch screen, taken as a 75 inch classroom panel." : "A laptop or monitor.";
}

// For the console and e2e tests.
if (typeof window !== "undefined") (window as any).rupokBoard = { inches: boardInches, detected, readableCapPx };
