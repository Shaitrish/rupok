// Board sounds: chalk scratching a blackboard, a marker's felt squeak, a
// pencil's hiss, the duster rubbing, and the magic pen writing. Off unless
// the teacher turns "Writing sounds" on (Settings › Pen & ink).
//
// Each pen plays a short recorded loop (public/sfx/ink, fetched once sound is
// on; "Pen sound" can give every pen one of them). Until a loop has loaded, or
// if it cannot load, the pen is synthesised: filtered noise with its own
// colour, chalk with a crackle of grains. Chalk and markers tap when they touch. Loudness follows speed and
// pressure and falls silent the moment the pen stops, so a held pen is
// quiet. The pointer handlers only set a few audio parameters: nothing here
// can slow the ink.

import { prefs } from "./state";
import { brushOf } from "./brushes";

import { PROFILES, type SoundKind, kindOfBrush, loudness, recordingOf, SOUND_VOICES } from "./inkSoundRules";

export { kindOfBrush, type SoundKind };

// ---------------------------------------------------------------- audio

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let grains: AudioBuffer | null = null;

/** `rate` is set when the voice plays a recording (its playback rate at rest). */
interface Voice { kind: SoundKind; src: AudioBufferSourceNode; crackle?: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; cgain?: GainNode; x: number; y: number; t: number; rate?: number }
const voices = new Map<number, Voice>();

export const soundsOn = () => prefs().inkSounds;

// Recorded loops by file name: an AudioBuffer once decoded, null if it failed.
const recs = new Map<string, AudioBuffer | null>();
const REC_LEVEL = 0.8; // the loops are levelled to -20 LUFS
function fetchRecording(a: AudioContext, file: string) {
  if (recs.has(file)) return;
  recs.set(file, null);
  fetch(`${import.meta.env.BASE_URL}sfx/ink/${file}.mp3`)
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
    .then((b) => a.decodeAudioData(b))
    .then((buf) => { recs.set(file, buf); }, () => { /* stays null: the synthesised pen plays */ });
}

function audio(): AudioContext | null {
  if (!soundsOn()) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: "interactive" });
      master = ctx.createGain();
      master.connect(ctx.destination);
      const n = ctx.sampleRate * 2;
      noise = ctx.createBuffer(1, n, ctx.sampleRate);
      grains = ctx.createBuffer(1, n, ctx.sampleRate);
      const w = noise.getChannelData(0), g = grains.getChannelData(0);
      let tail = 0;
      for (let i = 0; i < n; i++) {
        w[i] = Math.random() * 2 - 1;
        // Sparse clicks that ring off fast: chalk grains breaking on the board.
        if (Math.random() < 0.0025) tail = 0.6 + Math.random() * 0.4;
        g[i] = tail * (Math.random() * 2 - 1);
        tail *= 0.93;
      }
      for (const v of SOUND_VOICES) if (v !== "auto") fetchRecording(ctx, v);
      for (const f of ["fountain", "ballpoint", "duster"]) fetchRecording(ctx, f);
    }
    if (ctx.state === "suspended") void ctx.resume();
    master!.gain.value = prefs().inkVolume;
    return ctx;
  } catch {
    return null;
  }
}

function loop(a: AudioContext, buf: AudioBuffer): AudioBufferSourceNode {
  const s = a.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.loopStart = Math.random();
  return s;
}

/** A pen touched the board (`id` is the pointer; the duster and the magic pen use their own). */
export function down(id: number, kind: SoundKind, x: number, y: number, t: number) {
  const a = audio();
  if (!a || !master) return;
  up(id);
  const p = PROFILES[kind];
  const r = recordingOf(kind, prefs().inkSoundVoice);
  const rec = recs.get(r.file);
  if (rec) {
    const filter = a.createBiquadFilter(); // a wide low-pass, so every voice has the same shape
    filter.type = "lowpass";
    filter.frequency.value = 16000;
    const gain = a.createGain();
    gain.gain.value = 0;
    const src = loop(a, rec);
    src.playbackRate.value = r.rate;
    src.connect(filter).connect(gain).connect(master);
    src.start(0, Math.random() * rec.duration); // each stroke starts somewhere new in the loop
    if (p.tap) tap(a, p.tap * p.base);
    voices.set(id, { kind, src, filter, gain, x, y, t, rate: r.rate });
    return;
  }
  const filter = a.createBiquadFilter();
  filter.type = p.type;
  filter.frequency.value = p.f;
  filter.Q.value = p.q;
  const gain = a.createGain();
  gain.gain.value = 0;
  const src = loop(a, noise!);
  src.connect(filter).connect(gain).connect(master);
  src.start(0, Math.random() * 1.5);
  const v: Voice = { kind, src, filter, gain, x, y, t };
  if (p.crackle) {
    v.crackle = loop(a, grains!);
    const hp = a.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1800;
    v.cgain = a.createGain();
    v.cgain.gain.value = 0;
    v.crackle.connect(hp).connect(v.cgain).connect(master);
    v.crackle.start(0, Math.random() * 1.5);
  }
  if (p.tap) tap(a, p.tap * p.base);
  voices.set(id, v);
}

/** The pen moved: louder the faster and harder it goes; silent soon after it stops. */
export function move(id: number, x: number, y: number, t: number, pressure: number) {
  const v = voices.get(id);
  if (!v || !ctx) return;
  const dt = Math.max(1, t - v.t);
  const speed = Math.hypot(x - v.x, y - v.y) / dt;
  v.x = x; v.y = y; v.t = t;
  const p = PROFILES[v.kind];
  const amp = (v.rate ? REC_LEVEL : p.base) * loudness(speed, pressure);
  const now = ctx.currentTime;
  const set = (param: AudioParam | undefined, value: number) => {
    if (!param) return;
    param.cancelScheduledValues(now);
    param.setTargetAtTime(value, now, 0.015);
    // Held still, no more moves come: fade out on our own.
    param.setTargetAtTime(0, now + 0.07, 0.03);
  };
  set(v.gain.gain, amp);
  set(v.cgain?.gain, amp * (p.crackle ?? 0));
  // Faster strokes scratch higher.
  if (v.rate) v.src.playbackRate.setTargetAtTime(v.rate * (0.92 + 0.16 * Math.min(speed, 1.5) / 1.5), now, 0.03);
  else v.filter.frequency.setTargetAtTime(p.f * (0.85 + 0.3 * Math.min(speed, 1.5) / 1.5), now, 0.03);
}

/** The pen lifted. */
export function up(id: number) {
  const v = voices.get(id);
  if (!v || !ctx) return;
  voices.delete(id);
  const now = ctx.currentTime;
  for (const g of [v.gain, v.cgain]) {
    if (!g) continue;
    g.gain.cancelScheduledValues(now);
    g.gain.setTargetAtTime(0, now, 0.02);
  }
  v.src.stop(now + 0.2);
  v.crackle?.stop(now + 0.2);
}

/** The duster rubbing from (x0, y0) to (x1, y1): one voice while the hand is down. */
export function rub(x0: number, y0: number, x1: number, y1: number) {
  if (!voices.has(DUSTER)) down(DUSTER, "duster", x0, y0, performance.now());
  move(DUSTER, x1, y1, performance.now(), 0.8);
}
export const DUSTER = -1;
/** The magic pen's own voice (it draws without a pointer). */
export const MAGIC = -2;

/** The tap of chalk or a marker touching the board. */
function tap(a: AudioContext, level: number) {
  const s = a.createBufferSource();
  s.buffer = noise;
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = 1800;
  const g = a.createGain();
  const now = a.currentTime;
  g.gain.setValueAtTime(level, now);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
  s.connect(f).connect(g).connect(master!);
  s.start(now, Math.random());
  s.stop(now + 0.05);
}

/** The magic pen starts a new piece: a soft sparkle. */
export function sparkle() {
  const a = audio();
  if (!a || !master) return;
  const now = a.currentTime;
  [1760, 2349, 2637].forEach((f, i) => {
    const o = a.createOscillator(), g = a.createGain();
    o.type = "sine";
    o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.02);
    const at = now + i * 0.05;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.05, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
    o.connect(g).connect(master!);
    o.start(at);
    o.stop(at + 0.4);
  });
}

/** The sound for the tool in use, or null (no ink, no sound). */
export function kindForTool(tool: string, inking: boolean): SoundKind | null {
  if (tool === "eraser") return "eraser";
  if (!inking) return null;
  if (tool === "highlighter") return "highlighter";
  return kindOfBrush(brushOf(tool === "pen" ? "pen" : "shape"));
}
