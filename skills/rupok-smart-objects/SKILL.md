---
name: rupok-smart-objects
description: Create Rupok lessons, lesson slides and interactive class content (Smart Objects: live HTML diagrams, simulations, timelines, quizzes, games) for teachers, through the Rupok MCP tools or the `rupok` CLI. Use whenever the user asks for slides, a lesson, a class activity, an interactive explainer or a quiz for Rupok or a `.rpk` file, or mentions Smart Objects, `rupok`, `rupoklib://` or the Rupok board.
---

# Rupok lessons and Smart Objects

Rupok is a whiteboard and presentation app for teachers. A lesson is a `.rpk`
file of pages (1920 × 1080 slides). A page holds ink, text, images and
**Smart Objects**: self-contained HTML documents that run live in a sandboxed
iframe on the classroom board. The teacher writes on top of them with a pen,
and the presenter's Next button steps through them like slide builds.

You build lessons with the **Rupok MCP tools** (preferred) or the
**`rupok` CLI**. Authoritative specs: `spec/smart-object.md` (call
`read_object_spec`) and `spec/rupok-format.md`.

## Workflow

1. **Read the spec once.** Call `read_object_spec` before writing any object
   HTML. It returns `spec/smart-object.md`.
2. **Plan the lesson** with the teacher's goal, subject and grade in mind:
   one idea per page, 5–12 pages, a mix of text slides and objects. Call
   `get_teaching_style` first and follow the teacher's preferences
   (language, sizes, colours, how much per slide). Say the plan in a few
   lines before you build it.
3. **Create or inspect.** `create_lesson` for a new file, or
   `get_lesson_outline` before editing an existing one.
4. **Write each object** as one complete HTML file (see the template below).
5. **Validate, fix, repeat.** `validate_smart_object` (or
   `rupok validate file.html --steps N`). Fix **every error**; fix warnings
   unless you have a reason. Repeat until valid.
6. **Place it.** `add_smart_object` validates again and saves. On errors it
   saves nothing and returns diagnostics: fix and call again.
7. **Add titles and notes** with `add_text` (size ≥ 32).
8. **Report back**: file path, what is on each page, how many Next presses
   each object takes, and anything the teacher should check.
9. **Learn from feedback.** When the teacher corrects your slides ("too
   much text", "bigger fonts"), fix them, then merge the preference into
   the teaching style as one short bullet with `set_teaching_style` (read
   it first; write the whole Markdown back). No student data or secrets.

## MCP tools

The server is `rupok mcp --workspace <dir>`. Paths are relative to that
workspace. Pages are **1-based**. Coordinates are slide pixels from the
top-left of the 1920 × 1080 frame.

| Tool | Parameters | Use |
|---|---|---|
| `list_lessons` | none | Find `*.rpk` files in the workspace. |
| `create_lesson` | `path`, `title`, `pages?` (1–200, default 1) | New lesson of blank slides. Fails if the file exists. |
| `get_lesson_outline` | `path` | Pages and items (ids, kinds, geometry, bundle ids, steps). Call before editing. |
| `add_page` | `path`, `title?`, `index?` (1-based), `pattern?` | Add a blank slide. |
| `add_smart_object` | `path`, `page`, `html`, `title`, `width?` (1280), `height?` (720), `steps?` (0), `x?`, `y?` (centred), `network_hosts?` | Validate and place an object. Returns `item_id` and `bundle_id`. |
| `update_smart_object` | `path`, `bundle_id`, `html`, `steps?`, `network_hosts?` | Replace an object's HTML (all placements update). |
| `add_youtube` | `path`, `page`, `url`, `title?`, `start?`, `end?` (seconds), `muted?`, `loop?`, `autoplay?`, `x?`, `y?`, `width?`, `height?` | A YouTube video (youtube-nocookie.com, poster offline). Don't build a Smart Object for this: objects have no network. |
| `add_media` | `path`, `page`, `url?` or `file?`, same options | A YouTube link, a trusted embed (PhET, GeoGebra, Desmos, published Google Slides/Docs, Wikipedia, Khan Academy), or a video/audio file from the workspace (stored in the lesson, plays offline). Other sites are refused. |
| `add_3d_model` | `path`, `page`, `file` (`.glb`, ≤ 18 MB), `title?`, `x?`, `y?`, `width?`, `height?` | A built-in 3D viewer object (orbit, zoom, animations, saved views as steps). Prefer it to hand-writing a three.js loader. |
| `add_text` | `path`, `page`, `text`, `x`, `y`, `w?`, `size?` (32), `color?` (`#rrggbb`), `hand?` (handwritten face, Bangla too) | Text box. Keep `size` ≥ 24, titles 48–72. |
| `delete_item` | `path`, `page`, `item_id` | Remove one item. |
| `set_page_background` | `path`, `page`, `pattern` (`plain`/`grid`/`dots`/`lines`), `color?` | Page background. |
| `validate_smart_object` | `html`, `steps?`, `network_hosts?`, `width?`, `height?` | Check without saving. |
| `read_object_spec` | none | The authoring spec (Markdown). |

**CLI equivalents** (when MCP is not connected):

```sh
rupok new lesson.rpk --title "Binary numbers" --pages 6
rupok validate counter.html --steps 10        # exit 1 on errors; --json for machine output
rupok add-object lesson.rpk counter.html --page 2 --steps 10 --w 1280 --h 720
rupok info lesson.rpk
```

## Live on the board (during class)

If the teacher has Rupok open and pairs it with you (they click **Connect AI**
and give you a 6-digit code: call `connect_board`), the same tools edit the
open lesson live with `path: "live"`, and live tools let you see the board
(`get_current_page`, `get_page_snapshot`, `get_selection`) and present
(`add_page_after_current`, `go_to_page`, `step_object`, `point_at`,
`replace_items_with_text`, `set_board_theme`). Follow the
`rupok-live-board` skill: new content on a new page, confirm before
destructive edits, keep objects themed to the page.

## The object contract

- **One HTML file**, everything inline (CSS, JS, SVG, data). No build step.
- **Offline.** No CDNs, no web fonts from the network, no remote images. Use
  `rupoklib://` libraries or inline code; the host provides the theme fonts. Any remote resource is a validation error unless
  its host is in `network_hosts` (avoid; lessons must work without Wi-Fi).
- **Sandboxed.** `sandbox="allow-scripts"`, opaque origin: no
  `localStorage`/`sessionStorage`/`indexedDB`/cookies, no `alert`/`confirm`,
  no popups, no `window.top`/`parent.document`.
- **The host injects the SDK** as `window.rupok` before your scripts run.
  Do not include it yourself.
- **Fills its frame** at any size: the iframe viewport *is* the object.
  No scrolling.

## SDK quick reference (`window.rupok`)

```js
rupok.steps.setCount(n)            // declare build steps (0 = static); call at startup
rupok.steps.onChange((step, info) => render(step))  // initial call + every change
rupok.steps.current / .count
rupok.steps.next() / .prev() / .goto(n)   // e.g. your own Next button
rupok.ready.then((info) => {...})  // init done (info.standalone in a plain browser)
rupok.state.load()                 // saved JSON value or undefined (after ready)
rupok.state.save(value)            // JSON value, ≤ 256 KiB, debounced 200 ms; only after ready
rupok.theme.get("color.accent", "#2563eb")   // also CSS vars: var(--rupok-color-accent, #2563eb)
rupok.quiz.submit({ questionId: "q1", answer: "b", correct: true, score: 3 })
rupok.mode                         // "edit" | "present" | "replay" | "student"
rupok.log("info", "anything")      // shows up for the teacher/agent
rupok.tex(el, "v_x = \\hl{14.1}\\,\\text{m/s}")  // typeset LaTeX into el; cheap to repeat
rupok.math.render(el)              // typeset $…$ etc. under el (usually automatic)
rupok.app.send(data)               // ephemeral JSON (≤ 16 KiB) to the class panel beside the board; never stored
rupok.app.onMessage((data) => …)   // messages from that panel (≤ 64 KiB); returns unsubscribe
```

**App channel.** `rupok.app` talks to an app the teacher attached to the
board, such as a class platform's panel (Course37) running a live quiz. It is
ephemeral: nothing is saved, replayed or exported, and with no panel nothing
answers, so the object must still look right on its own. Use it only for
objects made to work with a panel (the live quiz card below); everything else
uses steps and `rupok.state`.

Theme CSS variables: `--rupok-color-bg`, `--rupok-color-fg`, `--rupok-color-accent`,
`--rupok-color-accent2`, `--rupok-color-muted`, `--rupok-color-success`,
`--rupok-color-danger`, `--rupok-font-body`, `--rupok-font-heading`,
`--rupok-font-mono`, `--rupok-radius`, plus `--rupok-color-surface`,
`--rupok-color-line`, `--rupok-color-accent-text`, `--rupok-color-on-accent`
and `--rupok-color-accent-soft`. Always write a fallback:
`var(--rupok-color-fg, #1d2433)`.

**Accent contrast.** The host picks accent tokens that suit the page (light or
dark), so use the right one:
- `--rupok-color-accent` only for fills and strokes (bars, lines, dots, button
  backgrounds);
- text in the accent colour: `--rupok-color-accent-text`, never
  `--rupok-color-accent`;
- labels and icons on an accent button: `--rupok-color-on-accent` (dark text on
  mint, not white);
- highlights: `--rupok-color-accent-soft` background behind
  `--rupok-color-accent-text`.

## Maths (LaTeX) is built in

Write formulas as LaTeX and the SDK typesets them with KaTeX, offline. Don't
load KaTeX yourself and don't fake maths with `<sup>`, `<sub>` or Unicode
look-alikes.

```html
<p>Kinetic energy: $E_k = \tfrac{1}{2} m v^2$</p>           <!-- inline -->
<p>$$R = \frac{v^2 \hl{\sin 2\theta}}{g}$$</p>              <!-- display, \hl highlights -->
<span data-tex="2^7 = 128">128</span>                        <!-- fallback until typeset -->
```

- `$…$` / `\(…\)` inline, `$$…$$` / `\[…\]` display. Text set later with
  `innerHTML` or `textContent` is typeset too.
- Live values: ``rupok.tex(el, `v = ${v}\\,\\text{m/s}`)`` on every change (the same
  formula again costs nothing).
- `\hl{…}` marks the term that changes (accent text on the soft accent), in
  light and dark.
- Maths takes the text colour. `<code>`, `<pre>` and `[data-no-math]` are left
  alone; `$5 and $10` stays text; `\$` is a literal dollar.
- A canvas can't hold LaTeX: put formula labels in HTML over the canvas.
- Opt out: `<meta name="rupok-math" content="off">` (the API still works).

**Fonts.** The host provides **Inter** (variable, 100–900, Latin) and **Hind
Siliguri** (400–700, Bengali and Latin) inside every object, even on machines
without them installed. Use `font-family: var(--rupok-font-body)`; Bangla falls
through to Hind Siliguri by itself. Canvas text drawn before a font has loaded
uses the fallback, so before the first canvas draw:
`await document.fonts.load('700 1em "Inter Variable"')` (and `"Hind Siliguri"`
for Bangla).

## Steps: render state, not events

Step `0` is the initial view; step `count` is fully revealed. The presenter
can jump, go back or reload at any step, so `render(step)` must draw exactly
that step from scratch:

```js
function render(step) {
  parts.forEach((el, i) => el.classList.toggle("shown", i < step));
}
rupok.steps.setCount(parts.length);
rupok.steps.onChange(render);
```

Pass the same number as `steps` to `add_smart_object`. The validator warns
(`steps`) when `steps > 0` but the HTML never mentions `rupok`.

## Template

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Photosynthesis</title>
<style>
  :root {
    --bg: var(--rupok-color-bg, #ffffff);
    --fg: var(--rupok-color-fg, #1d2433);
    --accent: var(--rupok-color-accent, #2563eb);
    --muted: var(--rupok-color-muted, #64748b);
    --font: var(--rupok-font-body, system-ui, sans-serif);
  }
  /* Designed at 1280 x 720; 1rem = 16px there and scales with the frame. */
  html { font-size: min(calc(100vw * 16 / 1280), calc(100vh * 16 / 720)); }
  html, body { margin: 0; height: 100%; overflow: hidden; }
  body { background: var(--bg); color: var(--fg); font-family: var(--font);
         padding: 3rem 4rem; box-sizing: border-box; }
  h1 { font-size: 3rem; margin: 0 0 1.5rem; }
  .part { font-size: 1.75rem; opacity: 0; transition: opacity .4s; }
  .part.shown { opacity: 1; }
  button { font: inherit; min-height: 4rem; padding: 0 1.5rem; touch-action: manipulation; }
</style>
</head>
<body>
  <h1>Photosynthesis</h1>
  <p class="part">Light + water + carbon dioxide</p>
  <p class="part">make glucose and oxygen.</p>
<script>
  const parts = document.querySelectorAll(".part");
  function render(step) {
    parts.forEach((el, i) => el.classList.toggle("shown", i < step));
  }
  rupok.steps.setCount(parts.length);
  rupok.steps.onChange(render);
</script>
</body>
</html>
```

Complete, tested examples live in `examples/objects/` (binary counter,
computing timeline, networking quiz), and templates to copy in
`skills/rupok-smart-objects/templates/` (the live quiz card). They also show an optional
`window.rupok || {…}` fallback that lets a file preview when opened directly
in a browser; it is not needed inside rupok.

## Live quiz cards (`rupok.quiz/1`)

A **live quiz card** is a Smart Object on a slide that holds a quiz the whole
class answers on their phones. The class panel docked beside the board (for
example Course37) reads the questions, runs the quiz, and drives the card,
which shows the countdown, how many answered, the fastest answers, the
results and the leaderboard. Protocol: `spec/partner-panel.md`, "Quiz cards".

**With the Rupok MCP tools, call `add_quiz_card`** (title + questions): it
builds the card from the template below. An object you add with
`add_smart_object` that carries a `rupok.quiz/1` island is replaced by the
template card too, unless the island has `"customCard": true`. Never pair a
drawn "quiz" slide with an exam made in another app (such as Course37's
`course37_create_live_exam`): the board cannot show that exam.

**Start from the template**
`skills/rupok-smart-objects/templates/live-quiz-card.html` (Apache-2.0,
validated, light and dark, big type for a smartboard and a stream). Copy it
whole and change only the data island, unless the teacher asks for a
different look. Then:

1. Put the questions in the **data island** (the one
   `<script type="application/json" id="rupok-data">` in the file):

   ```json
   { "kind": "rupok.quiz/1",
     "title": "Networking basics",
     "readySec": 5, "resultsSec": 8,
     "questions": [
       { "id": "q1",
         "question": "Which device forwards packets between networks?",
         "options": ["Hub", "Switch", "Router", "Repeater"],
         "correctOptions": [2],
         "explanation": "Routers work at layer 3.",
         "timeLimitSec": 20, "points": 1000 } ] }
   ```

   - `question`, `options` (2–6) and `correctOptions` (0-based indexes; `[]`
     makes a poll) are required; `id` keeps a question's identity when you
     edit the card later. `explanation`, `timeLimitSec` (default 20) and
     `points` are optional. `$…$` LaTeX works in questions, options and
     explanations; Bangla works as is.
   - Valid JSON only (double quotes, no trailing commas, no comments), at most
     64 KiB. Keep option text short: four options of up to about 40
     characters read best from the back of the room.
   - Keep `"kind": "rupok.quiz/1"` and the `id="rupok-data"` attribute exactly.
2. Set the `<title>`, and place it full slide:
   `add_smart_object` with `width: 1920`, `height: 1080`, `x: 0`, `y: 0`,
   and **`steps` = number of questions + 1** (the template calls
   `rupok.steps.setCount(questions + 1)` itself).
3. One quiz card per slide, on its own slide (no other objects or text under
   it). Several quizzes in a lesson: several slides.

**Rules the template already follows (keep them if you change it)**

- **Never show the answers early.** The card never reads `correctOptions`
  for display and never shows a question before the panel sends it; it marks
  the right option only when a `reveal` arrives. The island is still in the
  lesson file, so never put it in a lesson meant for students to download.
- It draws **only the latest state** the panel sends
  (`rupok.app.onMessage`), counts down locally from `endsAt`, and sends
  `{ kind: "rupok.quiz/1", action }` with `rupok.app.send` for `hello` (on
  load), `start`, `next`, `pause`, `resume`, `end` and `reset`.
- **The presenter's clicker runs it.** Step 0 → 1 sends `start`; every later
  forward step sends `next` (the panel decides: next question, or the results
  after the last one); going back sends nothing. After the last step the next
  press leaves the slide. The card resets its step to 0 when the panel says a
  fresh quiz is ready, and moves it to the last step when the quiz finishes.
- Start / Next / Pause (Resume) / End buttons appear only when they apply
  (Reset only after the quiz); hidden in Student view and replays.
- Without a panel it shows the title, the question count and "Open your class
  panel to run this quiz". Only the teacher can turn a class platform on
  (Settings → Partners); once it is on, the panel opens from the ☰ menu, or
  live with `open_partner_panel` (see the `rupok-live-board` skill).
- Reading a lesson later: `get_lesson_outline` returns each object's data
  island as `data` (for a quiz card: the questions, options and answers)
  for a workspace file or a Rupok Cloud lesson (`path: "cloud:<id>"`; not
  yet for `path: "live"`). Use it to make a follow-up exam from yesterday's
  quiz. It holds the answers, so never paste it where students see it.

## Design rules (projectors and touch boards)

- **Size**: slides are 1920 × 1080. Objects are usually 960 × 540 to
  1920 × 1080 (16:9). Use 1920 × 1080 at `x: 0, y: 0` for a full slide.
- **Scale with the frame**: `rem` tied to the viewport (template above),
  `vw`/`vh`, flex or grid. For canvas or WebGL, use `ResizeObserver` and
  `devicePixelRatio`.
- **Text**: body ≥ 24px at nominal size (≥ 1.5rem in the template), headings
  ≥ 48px, at most about 40 words per step.
- **Contrast**: at least 4.5:1. Use the theme variables. Never rely on colour
  alone: add labels or icons.
- **Touch first**: no hover-only behaviour, tap targets ≥ 64px, `click` or
  pointer events, `touch-action: manipulation`. Don't capture the
  presenter's keys (arrows, Space, PageUp/PageDown).
- **The pen draws on top**: leave calm, empty space for the teacher's
  handwriting. No busy full-bleed backgrounds; no endless motion behind text.
- **Icons, not emoji**: no emoji as icons or decoration (they look like
  clip art on a projector). Use Lucide (`<i data-lucide="smartphone">`, then
  `lucide.createIcons()`) or a small inline SVG with `stroke="currentColor"`.
- **Fonts and colour**: only `var(--rupok-font-heading)` and
  `var(--rupok-font-body)` (they carry Bangla), two weights at most; the
  `--rupok-color-*` variables with one accent; no gradients, neon or glow.
- **Motion**: short transitions (≤ 600 ms); honour `prefers-reduced-motion`.
- **Accuracy**: dates, facts and formulas must be correct for the stated
  grade. Prefer fewer, true statements.

## Libraries (`rupoklib://`, offline)

| Name | Entry | Use |
|---|---|---|
| `three` | `rupoklib://three/three.module.js` | `import * as THREE from "rupoklib://three/three.module.js"` (see notes) |
| `d3` | `rupoklib://d3/d3.min.js` | global `d3` |
| `katex` | `rupoklib://katex/katex.min.js` + `katex.min.css` | global `katex` (maths); extra `auto-render.min.js` |
| `mermaid` | `rupoklib://mermaid/mermaid.min.js` | global `mermaid` (diagrams) |
| `chart.js` | `rupoklib://chart.js/chart.umd.min.js` | global `Chart` |
| `gsap` | `rupoklib://gsap/gsap.min.js` | global `gsap` |
| `p5` | `rupoklib://p5/p5.min.js` | global `p5`, **p5.js 2.x** |
| `matter-js` | `rupoklib://matter-js/matter.min.js` | global `Matter` (physics) |
| `animejs` | `rupoklib://animejs/anime.min.js` | global `anime`, **Anime.js 4** |
| `tailwind` | `rupoklib://tailwind/tailwind.js` | utility classes |
| `lucide` | `rupoklib://lucide/lucide.min.js` | global `lucide`, `lucide.createIcons()` |

Prefer plain HTML, CSS and SVG when they are enough. Write `rupoklib://` URLs
as literal strings: the host rewrites that text to its library address, so a
URL assembled at run time will not load.

**Library API notes.** These are the current major versions. Older tutorials
(and your memory) often show the previous API, which fails here.

- **Anime.js 4, not v3.** There is no `anime({ targets, … })` call and no
  `anime.timeline()`. Use the functions on the global:
  ```js
  const { animate, createTimeline, stagger } = anime;
  animate(".dot", { x: "16rem", delay: stagger(80), duration: 600, ease: "outQuad" });
  const tl = createTimeline({ autoplay: false });
  tl.add(".a", { opacity: [0, 1] }).add(".b", { y: -20 }, "-=200");
  ```
  Targets are the first argument; easing is `ease` (`"outQuad"`, `"inOutSine"`,
  no `easeOut…` prefix); callbacks are `onComplete`, `onUpdate` (not
  `complete`, `update`). For steps, seek instead of replaying: `tl.seek(ms)`.
- **p5.js 2.x, not 1.x.** `preload()` is gone: load assets in
  `async function setup() { img = await loadImage(…); }`. `curveVertex()` is
  now `splineVertex()` and `curve()` is `spline()`. `bezierVertex(x, y)` takes
  one point per call (three calls make a cubic segment), and
  `quadraticVertex()` is gone (use `bezierOrder(2)`). Global and instance mode
  (`new p5(sketch, element)`) both work.
- **three.js** (r187). Import only
  `rupoklib://three/three.module.js`; it loads its sibling `three.core.js`
  itself, so never import `three.core.js` on its own, and never the bare
  specifier `"three"` (there is no import map). Four addons are available, with
  their imports already pointing at the same `three.module.js`, so they share
  one instance:
  `rupoklib://three/addons/controls/OrbitControls.js`,
  `rupoklib://three/addons/controls/TrackballControls.js`,
  `rupoklib://three/addons/renderers/CSS2DRenderer.js`,
  `rupoklib://three/addons/environments/RoomEnvironment.js`.
  Any other addon: inline it. Use a `<script type="module">` with a static
  `import` or `await import("rupoklib://three/three.module.js")`.
- **KaTeX: you don't need it.** Maths is built into the SDK (see "Maths
  (LaTeX) is built in"): write `$…$`. Load `rupoklib://katex/…` yourself only
  for KaTeX features beyond the SDK.

## Fixing validation diagnostics

| Code | Severity | Fix |
|---|---|---|
| `network` | error | Remove the CDN/remote URL. Use `rupoklib://` or inline the code/data. |
| `entry` | error | The HTML is missing or not UTF-8; send the full document. |
| `title` | error | Give the object a non-empty title (≤ 200 characters). |
| `size` | error | `width`/`height` must be 50–8000. |
| `steps` | error / warning | ≤ 500 steps. Warning: you declared steps but never use `rupok`. |
| `permissions` | error | `network_hosts` entries are plain hostnames (`api.example.org`). |
| `size_bytes` | error | Bundle over 25 MiB: shrink or drop embedded media. |
| `lib` | warning | Unknown `rupoklib://` name; use one from the table. |
| `storage` | warning | Replace `localStorage`/`indexedDB` with `rupok.state`. |
| `sandbox` | warning | Remove `window.top` / `parent.document` / `top.location`. |

## Checklist before placing

- [ ] Valid: zero errors, warnings understood.
- [ ] `setCount(n)` matches the `steps` you pass; every step renders from
      scratch; step 0 makes sense on its own.
- [ ] Readable from the back of the room; works by touch only.
- [ ] Looks right at half size and at full slide size.
- [ ] Saves only after `rupok.ready`; no storage, no network, no `alert`.
- [ ] Facts checked.
- [ ] Formulas are LaTeX (`$…$`, `rupok.tex`), not hand-styled HTML.
- [ ] Accent-coloured text uses `--rupok-color-accent-text`; text on accent
      buttons uses `--rupok-color-on-accent`.
