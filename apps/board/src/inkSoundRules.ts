// The writing sounds' rules (inkSound.ts), apart from the audio so they are
// unit-tested (test/ink-sound.test.ts): each pen's sound colour, and how loud
// a stroke is.

export type SoundKind =
  | "chalk" | "marker" | "pencil" | "pen" | "ballpoint" | "fountain" | "brush" | "highlighter" | "eraser" | "duster";

interface Profile {
  type: BiquadFilterType;
  f: number;
  q: number;
  /** Loudness at full speed and pressure (before the volume). */
  base: number;
  /** Chalk grains: share of the loudness. */
  crackle?: number;
  /** A tap when the pen touches the board. */
  tap?: number;
}

export const PROFILES: Record<SoundKind, Profile> = {
  chalk: { type: "bandpass", f: 2600, q: 0.9, base: 0.55, crackle: 0.7, tap: 0.5 },
  marker: { type: "bandpass", f: 1500, q: 5, base: 0.32, tap: 0.15 },
  pencil: { type: "highpass", f: 3800, q: 0.7, base: 0.22, crackle: 0.2 },
  pen: { type: "bandpass", f: 2200, q: 2, base: 0.12 },
  ballpoint: { type: "bandpass", f: 3000, q: 2, base: 0.1 },
  fountain: { type: "bandpass", f: 2500, q: 3, base: 0.12 },
  brush: { type: "lowpass", f: 1200, q: 0.7, base: 0.16 },
  highlighter: { type: "bandpass", f: 1300, q: 4, base: 0.26 },
  eraser: { type: "lowpass", f: 700, q: 0.8, base: 0.42 },
  duster: { type: "bandpass", f: 450, q: 0.6, base: 0.6 },
};

/** The sound of a pen style. */
export function kindOfBrush(brush: string): SoundKind {
  return brush === "chalk" || brush === "marker" || brush === "pencil" || brush === "ballpoint" || brush === "fountain" || brush === "brush"
    ? brush
    : "pen";
}

/** How loud a stroke moving `v` px per ms at `pressure` (0–1) sounds, 0–1 of
 * the profile: silent when still, full from about 1 px/ms; pressure adds weight. */
export function loudness(v: number, pressure: number): number {
  if (!(v > 0.02)) return 0;
  const speed = Math.min(1, v) ** 0.6;
  const p = Math.min(1, Math.max(0, pressure || 0.5));
  return speed * (0.45 + 0.55 * p);
}

/** Which recording plays: "auto" matches the pen; the others give every pen one sound. */
export type SoundVoice = "auto" | "stylus" | "chalk" | "marker" | "pencil";
export const SOUND_VOICES: SoundVoice[] = ["auto", "stylus", "chalk", "marker", "pencil"];

/** The recorded loop a pen plays (public/sfx/ink/<file>.mp3) and how fast. The eraser
 * and the duster always rub, whatever the choice. */
export function recordingOf(kind: SoundKind, voice: SoundVoice): { file: string; rate: number } {
  if (kind === "eraser") return { file: "duster", rate: 1.15 };
  if (kind === "duster") return { file: "duster", rate: 1 };
  if (voice !== "auto") return { file: voice, rate: 1 };
  switch (kind) {
    case "chalk": case "marker": case "pencil": case "fountain": case "ballpoint": return { file: kind, rate: 1 };
    case "highlighter": return { file: "marker", rate: 0.85 };
    case "brush": return { file: "pencil", rate: 0.8 };
    default: return { file: "stylus", rate: 1 };
  }
}
