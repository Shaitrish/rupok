// Narration: with Sound on, a voice reads each beat of the film as you scroll past it.
// English page only. Lines are small mp3s in /narration, fetched only once sound is on.

// [file, chapter id, scroll progress through that chapter where the line starts]
const LINES = [
  ["hero-0", "ch-hero", 0],
  ["hero-1", "ch-hero", 0.44],
  ["say-0", "ch-hero", 0.8],
  ["say-1", "ch-say", 0.34],
  ["say-2", "ch-say", 0.46],
  ["say-3", "ch-say", 0.56],
  ["say-4", "ch-say", 0.78],
  ["sketch-0", "ch-sketch", 0.08],
  ["sketch-1", "ch-sketch", 0.4],
  ["sketch-2", "ch-sketch", 0.78],
  ["hand-0", "ch-hand", 0.14],
  ["hand-1", "ch-hand", 0.4],
  ["hand-2", "ch-hand", 0.54],
  ["hand-3", "ch-hand", 0.78],
  ["academy-0", "ch-academy", 0.12],
  ["academy-1", "ch-academy", 0.43],
  ["academy-2", "ch-academy", 0.72],
  ["night-0", "ch-night", 0.06],
  ["night-1", "ch-night", 0.3],
  ["night-2", "ch-night", 0.47],
  ["night-3", "ch-night", 0.64],
  ["night-4", "ch-night", 0.86],
  ["next-0", "ch-next", 0.16],
  ["next-1", "ch-next", 0.84],
];

export function narrate(shared) {
  const lines = LINES.map(([file, ch, p]) => ({ file, sec: document.getElementById(ch), p })).filter((l) => l.sec);
  const yOf = (l) => {
    const b = l.sec.getBoundingClientRect();
    return b.top + scrollY + Math.max(0, l.sec.offsetHeight - innerHeight) * l.p;
  };
  const clips = new Map();
  const clip = (i) => {
    const f = lines[i]?.file;
    if (!f) return null;
    if (!clips.has(f)) { const a = new Audio(`/narration/${f}.mp3`); a.preload = "auto"; clips.set(f, a); }
    return clips.get(f);
  };
  let at = -1, playing = null, queued = false;

  function stop() {
    const a = playing;
    playing = null;
    if (!a) return;
    // a short fade so a cut-off line does not click
    let v = a.volume;
    const step = () => { v -= 0.2; if (v <= 0) { a.pause(); a.volume = 1; } else { a.volume = v; setTimeout(step, 30); } };
    step();
  }
  function play(i) {
    stop();
    const a = clip(i);
    if (!a) return;
    a.currentTime = 0; a.volume = 1;
    a.play().catch(() => {});
    playing = a;
    clip(i + 1); // warm the next line
  }
  function update() {
    queued = false;
    const y = scrollY + 2;
    let i = -1;
    for (let k = 0; k < lines.length; k++) if (yOf(lines[k]) <= y) i = k;
    if (i > at && shared.soundOn) play(i); // forward only; scrolling back is silent
    at = i;
  }
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener("rupok:sound", (e) => {
    if (!e.detail?.on) { stop(); return; }
    update();
    if (at >= 0) play(at);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });
  update();
}
