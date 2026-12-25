// Runs in every Smart Object's frame, before the SDK and the object's own code
// (ObjectHost.wrap). When a build step changes, the board (inkSteps.ts) asks
// what became of the things under the teacher's ink: replaced, or still there.
// It sends the ink's points before the step, and asks again after it. This
// only looks: nothing in the object changes.
(() => {
  "use strict";
  const board = window.parent;
  /** Bigger than this part of the slide, an unchanging plain panel is its ground. */
  const GROUND = 0.15;
  /** Fainter than this is not there; a dimmed line is. */
  const FAINT = 0.1;
  /** Another look, for steps that are animated or built by a script. */
  const SETTLED_MS = 900;
  const EMPTY = 0, STAY = 1, GONE = 2, BRUSH = 3;

  /** A canvas has nothing to compare but itself. */
  const ids = new WeakMap();
  let count = 0;
  const idOf = (el) => ids.get(el) ?? (ids.set(el, ++count), count);

  let marks = [];
  let before = [];
  let timer = 0;

  const alpha = (c) => {
    if (c === "transparent") return 0;
    const m = /^(?:rgba|hsla)\(.*[,/]\s*([\d.]+)(%?)\s*\)$|\/\s*([\d.]+)(%?)\s*\)$/.exec(c);
    if (!m) return 1;
    return m[1] ? m[1] / (m[2] ? 100 : 1) : m[3] / (m[4] ? 100 : 1);
  };

  /** What is under each point of each mark, top first: `{ el, key, solid }`. */
  function look() {
    const at = animationsAtEnd();
    // Decoration often ignores the pointer, and it is as much there as the rest.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("*{pointer-events:auto!important}");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    const shown = new Map();
    const opacity = (el) => {
      if (!el) return 1;
      let o = shown.get(el);
      if (o === undefined) shown.set(el, (o = Number(getComputedStyle(el).opacity) * opacity(el.parentElement)));
      return o;
    };
    const range = document.createRange();
    /** The element's own words, each with where its lines are. */
    const words = (el) => {
      const out = [];
      const s = getComputedStyle(el);
      if (alpha(s.color) < FAINT && s.webkitBackgroundClip !== "text") return out;
      for (const n of el.childNodes) {
        if (n.nodeType !== 3 || !n.data.trim()) continue;
        range.selectNodeContents(n);
        const thing = { el, key: `t:${n.data.trim().replace(/\s+/g, " ")}`, solid: true };
        for (const r of range.getClientRects()) out.push([r.left - 6, r.top - 6, r.right + 6, r.bottom + 6, thing]);
      }
      return out;
    };
    const area = innerWidth * innerHeight;
    /** What the element is without its words: a picture, a drawing, a box. */
    const body = (el) => {
      const tag = el.localName;
      if (/^(img|image|video|canvas|input|textarea|select|progress|meter)$/.test(tag)) {
        return { el, key: `${tag}:${el.currentSrc || el.getAttribute("href") || el.getAttribute("src") || idOf(el)}`, solid: true };
      }
      if (el.ownerSVGElement) return tag === "svg" || tag === "g" ? null : { el, key: `s:${tag}:${el.getAttribute("d") || idOf(el)}`, solid: true };
      const s = getComputedStyle(el);
      const bg = alpha(s.backgroundColor), pic = s.backgroundImage !== "none";
      const edge = ["Top", "Right", "Bottom", "Left"].some((d) => parseFloat(s[`border${d}Width`]) > 0 && alpha(s[`border${d}Color`]) >= FAINT);
      if (bg < FAINT && !pic && !edge) return null;
      const r = el.getBoundingClientRect();
      // The slide's own colour changing is not something arriving.
      if (r.width * r.height > area * 0.9 && !/url\(/.test(s.backgroundImage)) return null;
      return {
        el, solid: bg > 0.5 || pic, big: r.width * r.height > area * GROUND,
        key: `p:${s.backgroundColor}:${s.backgroundImage}:${Math.round(r.width / 16)}x${Math.round(r.height / 16)}`,
      };
    };
    // Each element is worked out once, however many points are on it.
    const known = new Map();
    const thing = (el, x, y) => {
      let k = known.get(el);
      if (!k) known.set(el, (k = opacity(el) < FAINT ? { words: [], body: null } : { words: words(el), body: body(el) }));
      const w = k.words.find((r) => x > r[0] && y > r[1] && x < r[2] && y < r[3]);
      return w ? w[4] : k.body;
    };
    try {
      return marks.map((pts) => {
        const out = [];
        for (let i = 0; i + 1 < pts.length; i += 2) {
          const [x, y] = [pts[i], pts[i + 1]];
          const on = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
          out.push(on ? document.elementsFromPoint(x, y).map((el) => thing(el, x, y)).filter(Boolean) : []);
        }
        return out;
      });
    } finally {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
      at();
    }
  }

  /** Put every transition and entrance at its end, to see where the step
   * leads; returns the way back. Both happen before anything is painted. */
  function animationsAtEnd() {
    const moved = [];
    for (const a of document.getAnimations?.() ?? []) {
      const end = a.effect?.getComputedTiming().endTime;
      if (a.playState !== "running" || a.currentTime === null || !Number.isFinite(end) || a.playbackRate <= 0) continue;
      moved.push([a, a.currentTime]);
      try { a.currentTime = end; } catch { moved.pop(); }
    }
    return () => { for (const [a, t] of moved) a.currentTime = t; };
  }

  const same = (a, b) =>
    a.key === b.key ||
    // A word of the line lights up in a box of its own, or the panel grows.
    (a.key.startsWith("t:") && b.key.startsWith("t:") ? a.key.includes(b.key.slice(2)) || b.key.includes(a.key.slice(2))
      : a.el === b.el && a.key[0] === b.key[0] && /^[ps]:/.test(a.key));

  /** One point: what was on top there, and what is now. */
  function fate(was, now) {
    const [old, top] = [was[0], now[0]];
    if (top && !was.some((t) => same(t, top)) && (top.solid || !old)) return GONE; // something new is over it
    if (!old) return EMPTY;
    if (!now.some((t) => same(old, t))) return GONE;
    return old.big ? EMPTY : STAY;
  }

  function answer(m) {
    const now = look();
    const fates = before.map((points, i) => {
      const n = [0, 0, 0];
      points.forEach((was, j) => { n[fate(was, now[i][j])]++; });
      if (n[GONE] > n[STAY] && n[GONE] >= points.length * 0.08) return GONE;
      return n[STAY] ? (n[STAY] * 3 < points.length ? BRUSH : STAY) : EMPTY;
    });
    board.postMessage({ rupok: 1, type: "ink", ask: m.ask, fates }, "*");
  }

  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== board || !m || m.rupok !== 1 || m.type !== "ink") return;
    e.stopImmediatePropagation();
    clearTimeout(timer);
    if (m.marks) {
      marks = m.marks;
      before = look();
    } else {
      answer(m);
      timer = setTimeout(answer, SETTLED_MS, m);
    }
  }, true);
})();
