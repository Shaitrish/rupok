# UI config (modes, toolbar, appearance)

A **UI config** is a small JSON file that tells the Rupok board which chrome
and which tools to show in each mode. A teacher imports it in
**Settings → Teaching modes → Import UI config**; **Export UI config** writes the
current setup in the same format. The format is meant to be written by people
and by AI agents ("make me a Teach mode with only a red and a blue pen and no
undo"). Later the desktop app and the MCP server will be able to write it
directly.

The board stores the same `modes` object in the browser's `localStorage`
under `rupok.prefs` → `modes`. Source of truth: `apps/board/src/modes.ts`.

Adding a setting to the Settings dialog is separate: see
[settings.md](settings.md) (one registry entry, no dialog edits).

## Modes

| Id | Name | What it is for |
|---|---|---|
| `prepare` | Prepare | Building the lesson: every tool and panel. |
| `teach` | Teach | Presenting. The slide fills the screen edge to edge with no margin (on resize, page change and fullscreen; a zoom or pan snaps back when released). In a window that is not 16:9 the page touches the limiting edges and the rest is painted in the page colour. Chrome floats over the slide and the toolbar fades after 3 idle seconds. F5 enters, Esc or the exit button leaves. With Settings → Teaching modes → *Teach with only a small controller* (`modes.teachMinimal`), Teach shows only one small dock in the bottom-left corner (pen, highlighter, eraser, laser, undo, pager, exit) instead of this config, which is kept for when it is off. |
| `view` | Student | Read-only: page through, zoom, use Smart Objects, replay. Opening `/board/?view` starts here. |

The desktop app also shows **Overlay** in the mode switcher (draw over any
app). It has no config.

## File format

```json
{
  "format": "rupok-ui-config",
  "version": 1,
  "modes": { "prepare": { … }, "teach": { … }, "view": { … } },
  "appearance": { "theme": "dark", "accent": "mint", "iconStyle": "linear", "toolbar": "bottom", "density": "large", "hand": "right" }
}
```

- `format` (required) is exactly `"rupok-ui-config"`. `version` (required) is
  `1`; a newer version is refused.
- `modes`, `appearance` and `gestures` are optional. A mode that is missing keeps the
  teacher's current setup.
- Readers ignore what they do not know: unknown keys, unknown tool ids,
  unknown chrome keys and invalid values are dropped, never fatal.

### A mode

```json
{
  "chrome": { "pages": false, "zoom": false },
  "tools": ["pen", "highlighter", "eraser", "laser", "undo", "pager", "exit"],
  "dock": { "position": "bottom", "orientation": "auto", "minimized": false, "pinned": ["pager", "exit"] }
}
```

- `tools` is everything the mode offers, **in order**: the tools on the dock
  and the ones in its ⋯ menu. Tool shortcuts work for these tools. A
  separator is drawn automatically between groups (ink, colours, create,
  point, history, navigation, exit). Duplicates are removed.
- `dock` says where the Smart Dock starts and which tools sit on it (below).
- `chrome` maps chrome keys to `true` (show) or `false` (hide). A key that is
  missing takes the mode's default (below).

### Dock

The drawing toolbar is the **Smart Dock**. It shows a few core tools, the
tools the mode pins, and what the moment needs: "Use object" and a step
pager while a Smart Object is on screen, replay controls during a replay,
text size while editing text. Everything else in `tools` waits in the ⋯ menu.

- **Core tools** (`pen`, `highlighter`, `eraser`, `laser`, `undo`) are
  always on the dock in `prepare` and `teach`. They cannot be removed: if
  `tools` leaves one out, it is added at the end.
- `pinned`: the other tools that sit on the dock, as tool ids, plus
  `"shapes"` for the one Shapes button (it opens the Shapes picker: basic
  shapes, lines and arrows, tables and teaching diagrams, plus the Smart
  shapes toggle). Pinning any shape id pins `"shapes"`. Pins that are not in `tools`, and core tools, are dropped.
  When `pinned` is missing but `tools` is given (a config written before the
  dock), every tool in `tools` is pinned, so the dock shows them all.
- `position`: where the dock starts. `"auto"` (follow Settings → Appearance → Dock side:
  `appearance.toolbar`), `"bottom"`, `"top"`, `"left"`, `"right"`,
  `"bottom-left"`, `"bottom-right"`, `"top-left"`, `"top-right"`, or
  `{ "x": 0..1, "y": 0..1 }` to float it (fractions of the free screen area;
  0 is flush left/top, 1 flush right/bottom). On the left and right edges it
  stands vertical.
- `orientation`: `"auto"` (vertical on the left and right edges), or
  `"horizontal"` / `"vertical"` to force one.
- `minimized`: start as the small round bubble (tap it to open the dock).
- `groups` (optional): the teacher's own order and grouping of the dock's
  buttons, `[{ "id": "ink", "label": "Ink", "items": ["pen", "highlighter",
  "eraser"] }, …]`. Groups are separated on the dock. Items are tool ids
  (below), `"shapes"` (the Shapes button), and the action buttons
  `"celebrate"`, `"pages"`, `"solve"` and `"settings"`; an item also joins
  `tools`. With `groups`, `pinned` is ignored on import (and written as the
  flat list). Core tools left out go back into the first group.
- `split` (optional): a second dock, `{ "position": "right", "orientation":
  "auto", "groups": [ … ] }`, e.g. undo and the pager on the other edge of a
  big board. A button sits on one dock only.
- `size` (`"s"`, `"m"`, `"l"`), `sizes` (per button, `{ "pen": "l" }`) and
  `large` (large icons, for low vision) (all optional).
- `style` (optional): `"dock"` (the Smart Dock, the default) or
  `"islands"`, the **Classic layout** (below).

### The Classic layout (`style: "islands"`)

The Classic layout is familiar to teachers who come from classroom
whiteboard software: no top bar, and big buttons in separate islands along
the bottom edge. It is a dock style, not a separate mode, so everything
above applies: the teacher (Customize dock) and their AI (`set_dock_layout`)
rearrange it like any dock.

- Each group of `groups` is one island. The first sits at the left, the
  last at the right, the others in the middle (one group: in the middle).
  An island's own `place` (`bottom-left`, `bottom-centre`, `bottom-right`,
  `top-left`, `top-centre`, `top-right`) puts it there instead, and
  `collapsed: true` folds it to a small pill (tap it to show it again). The
  teacher moves an island by pressing and holding its background, then
  dragging it to one of the six spots; a double tap on the background moves
  every island to the other edge; ☰ → Toolbar at top / bottom and Hide
  toolbar do the same for all of them.
  `appearance.islandSwap` (the arrow tab at a side island's outer edge,
  Settings → Appearance, or the agent's `swap_islands`) trades the first
  and last islands' sides; they slide across.
  On narrow screens the middle island moves above the other two.
- `position`: `"bottom"` (default) or `"top"`; other positions are treated
  as the bottom edge. `orientation`, `minimized` and `split` are ignored.
- `size`: `"l"` (56 px buttons, 32 px icons; the Classic default), `"m"`
  (48 / 28) or `"s"` (44 / 24, never smaller: a 44 px hit area). `large`
  adds 4 px to every icon.
- Pen, eraser and undo always stay (a layout that leaves one out gets it
  back in the island with the pen). Highlighter and laser are in the pen
  panel and the Tools box; anything the mode offers that is on no island is
  in the Tools box.
- The top bar is not drawn. The ☰ menu (`menu`) holds File (new, open,
  save, save as, Library), Import, Export (PDF, the lesson file, share),
  Print, Settings, Help, Mode (modes, fullscreen, theme, the Modern layout)
  and Exit. The lesson title shows for a moment when the page changes.
- Pen, highlighter and shapes open titled panels: thickness with a live
  dot, illustrated pen types, 15 colours and an eyedropper.
- The page button (`pager`'s counter) opens a grid of thumbnails above it.
  A swipe from the left or right screen edge (finger or pen, starting
  within 20 px of the edge, at least 56 px inward within 0.6 s) slides in
  the slide panel: numbered thumbnails with add, duplicate and star, and
  organise, starred-only and delete at the top.
- The Student view follows Prepare: when Prepare uses islands, the student
  view shows ☰ and zoom, pan, objects and replay, and the pager.

The **Classic** dock preset sets it for Prepare and Teach;
**Settings → Appearance → Layout** (`appearance.layout`) switches between
Modern and Classic and brings back the teacher's own Modern dock.
Classic is the default on the teacher board: a new board starts in it, and
the first-run "Which layout do you prefer?" has Classic preselected
(dismissing it keeps Classic). A teacher who picked Modern keeps Modern. The
student view, share links and the overlay keep their own chrome.

```json
"teach": {
  "dock": {
    "style": "islands", "size": "l",
    "groups": [
      { "id": "left", "label": "Menu", "items": ["menu", "mode", "toolbox", "ai"] },
      { "id": "centre", "label": "Tools", "items": ["lasso", "pen", "eraser", "shapes", "hand", "recognize", "stamp", "undo", "redo"] },
      { "id": "right", "label": "Pages", "items": ["addpage", "pager"] }
    ]
  }
}
```

The editor for all of this is **Customize dock** (the dock's ⋯ menu, a long
press on its grip, or Settings → Teaching modes). Named layouts the teacher
saves there go in the file's top-level `dockPresets`:
`[{ "name": "Big board", "modes": { "teach": { …dock… } }, "hand": "left" }]`.

Teachers drag the dock by its grip; it snaps to the edges and corners and
remembers where it was left per mode and per screen size (in the browser,
`rupok.dock`, not in this file). Changing a mode's `dock` (here or in
Settings → Teaching modes) resets that memory, so the config takes effect.

### Tool ids

| Id | Entry | Allowed in |
|---|---|---|
| `pen`, `highlighter`, `eraser` | Ink tools | prepare, teach |
| `lasso` | Select & move | prepare, teach |
| `laser` | Laser pointer | prepare, teach |
| `text` | Text (key `T`) | prepare, teach |
| `stamp` | Stamps (key `K`) | prepare, teach |
| `voice` | Voice text: speak and the words go on the board; hold for push-to-talk ([Voice on the board](ai-agents.md#voice-on-the-board)) | prepare, teach; view only with Settings → Voice on the board → "Students may ask the AI by voice" (Ask AI only) |
| `magic` | Magic pen: drag a box (or tap) on the page, then type or say what to draw; the AI draws it there live. Needs a Claude API key | prepare, teach |
| `shape` | The Shapes picker's tool: every shape and table (key `S` opens the picker) | prepare, teach |
| `rect`, `ellipse`, `line`, `arrow` | Single shape tools (keys `R`, `O`, `N`, `A`) | prepare, teach |
| `hand` | Hand: move the board (hold Space) | all |
| `interact` | Use Smart Objects | all |
| `smartink` | Smart shapes on/off: switches between Off and the last on-mode (Auto by default; set in Settings → Pen & ink → Smart shapes). Key `M` | prepare, teach |
| `undo`, `redo` | Undo / redo buttons | prepare, teach |
| `replay` | Replay this page (a labelled button in `view`) | all |
| `pager` | Back / next with a page indicator (steps through Smart Object builds in `teach`) | all |
| `exit` | Leave the mode (back to where Teach was entered from) | teach |
| `menu` | ☰ main menu: File, Import, Export, Print, Settings, Help, Mode, Exit (Classic) | all |
| `mode` | Mode: Prepare, Teach, Student (and Draw over apps in the desktop app) | all |
| `toolbox` | Tools: text, highlighter, laser, table, image, Smart Object, video, replay, celebrate, page design, and what is on no island | prepare, teach |
| `share` | Share the lesson (a Rupok Cloud link, or the file) | prepare, teach |
| `zoom` | Zoom: in, out, fit, fullscreen. In `teach` it turns the fit lock off, like the zoom chip | all |
| `addpage` | A new page after this one (same look) | prepare, teach |
| `recognize` | Recognise ink: Smart shapes on/off and when they snap, To text, Solve this | prepare, teach |
| `ai` | Ask AI: Connect AI, or the chat with the teacher's agent (a dot while one is connected). In Classic it replaces the floating AI button | prepare, teach |

### Chrome keys

| Key | Element | Allowed in |
|---|---|---|
| `switcher` | Mode switcher (top left) | all |
| `logo` | Rupok logo | all |
| `title` | Lesson title (read-only in `view`) | all |
| `pagesToggle` | Button that shows/hides the pages panel | all |
| `history` | Undo and redo in the top bar | prepare, teach |
| `insert` | The **Insert ▾** menu: Image, PDF, Smart Object, Text | prepare, teach |
| `replay` | Replay button in the top bar | all |
| `open` | Open file in the ⋯ menu (an "Open lesson" button on the bar in `view`) | all |
| `theme` | Light / dark: in the ⋯ menu (a button on the bar in `view`) | all |
| `fullscreen` | Fullscreen in the ⋯ menu | all |
| `settings` | Settings button | prepare, teach |
| `save` | The quiet save state next to the title ("Saved" / "Unsaved"; click to save), and Save, Download a copy, Export PDF and Share in the ⋯ menu | prepare, teach |
| `ai` | AI assistant status icon (Connect AI; a mint dot when connected, pulsing while the AI edits) | prepare, teach |
| `overflow` | The ⋯ menu: files, export, theme, fullscreen, keyboard shortcuts, help | all |
| `pages` | Pages panel (the teacher can still hide it) | all |
| `zoom` | Zoom chip. In `teach` it also turns the fit lock off: zooming then sticks instead of snapping back | all |
| `stats` | Renderer statistics, when enabled in Settings → About → Performance overlay | all |
| `colors` | The three recent colours on the dock (the full palette is a tap on the active pen away) | prepare, teach |
| `sizes` | Ink sizes in the pen, highlighter and eraser popover | prepare, teach |

The top bar is not drawn at all when every top-bar key is off (`switcher`,
`logo`, `title`, `pagesToggle`, `history`, `insert`, `replay`, `open`,
`theme`, `fullscreen`, `settings`, `save`, `ai`, `overflow`); the slide then
gets that space. In Teach (no bar) a connected AI shows as one small status
button at the top right.

How the top bar uses these keys:

- **The ⋯ menu** holds what a teacher rarely needs mid-lesson. With
  `overflow: false` the everyday ones (open, export PDF, theme, fullscreen)
  come back as icons on the bar instead.
- **Always reachable.** Theme and fullscreen are always in ⋯. When `settings`
  or `ai` is off, Settings and Connect AI move into ⋯ rather than vanishing,
  so a config cannot lock a teacher out. Keys for things a mode should not do
  (`insert`, `history`, `replay`, `open`, `save`) hide them everywhere.
- **Narrow windows.** The bar never overflows. As it runs out of room it hides
  button labels, then moves Replay, Insert, Undo/Redo, Settings, the AI
  status, the mode switcher and the pages button into ⋯, in that order (the ⋯
  button appears even with `overflow: false` once something has moved).

### Defaults

| Mode | Chrome on | Tools | Pinned on the dock |
|---|---|---|---|
| `prepare` | everything except `logo` | `pen highlighter eraser rect ellipse line arrow smartink text lasso laser hand interact undo redo` | `shapes text lasso` |
| `teach` | `colors sizes` | `pen highlighter eraser lasso laser smartink undo pager exit` | `lasso smartink pager exit` |
| `view` | `switcher title pagesToggle open theme fullscreen overflow pages zoom` | `pager hand interact replay` | `pager hand interact replay` |

`position` is `"auto"` in `prepare` and `teach` and `"bottom"` in `view`;
`orientation` is `"auto"` and `minimized` is `false` everywhere.

### Appearance

All optional; invalid values are ignored.

| Key | Values |
|---|---|
| `theme` | `system`, `light`, `dark` |
| `accent` | `mint`, `graphite`, `blue`, `grass`, `coral`, `sun` |
| `iconStyle` | `rupok` (the default: Rupok's colour icons), `linear` (Line), `bold` (Filled). The old `line-duotone` and `broken` are read as `linear`. |
| `toolbar` | `bottom`, `left`, `right`: where the dock starts in modes whose `dock.position` is `"auto"` |
| `density` | `compact`, `comfortable`, `large` |
| `hand` | `right`, `left`: the writing hand. Dock popovers open away from it, so the arm never covers them |
| `layout` | `modern`, `classic`: on import, `classic` applies the Classic preset (a file's own `modes` win) |
| `islandSwap` | `true`, `false`: Classic, the first and last islands trade sides (the menu island on the right) |

### Gestures

Classroom touch gestures for interactive boards (**Settings → Touch & gestures**).
All optional; a key that is missing keeps the teacher's current setting, and
invalid values are ignored (numbers are clamped to their range). The board
stores them in `localStorage` under `rupok.gestures`. Source of truth:
`apps/board/src/gestures.ts` (`GestureConfig`).

```json
"gestures": {
  "palmErase": true, "palmSize": 28, "eraserScale": 1, "handCluster": true, "thumbScrub": true,
  "swipe": true, "swipeFingers": 2, "swipeDoes": "slides", "flick": true, "swipeSensitivity": 0.5,
  "tapUndo": true, "tap2": "undo", "tapRedo": true, "tap3": "redo", "doubleTapFit": true, "longPressDock": true,
  "largeTargets": false, "hints": true
}
```

| Key | Values | Default | What it does | Button or shortcut |
|---|---|---|---|---|
| `palmErase` | `true`, `false` | `true` | "Erase with fist or palm": wiping with a fist, bunched fingers or a palm erases ink and what an AI wrote (typed text included; the teacher's own text and pictures stay), like a board duster, in every mode (not the student view); a thumb erases once it rubs back and forth. Fingers that pinch or grab never erase. Lifting the hand leaves the current tool as it was. A duster shape shows under the hand from touch-down and fades when it lifts. Objects, images and text are never erased. One rub is one undo step. A pen touching the board ends the rub (the pen wins). | Eraser tool, `E` |
| `palmSize` | 12–200 (CSS px) | `28` | "Thumb and palm size": contact diameter from which one touch is a thumb or a palm, on boards that report touch size (a thumb on a 65–86" board is about 24–44 CSS px, a fingertip 13–24). A thumb-sized touch erases once it rubs back and forth, also while fingers draw; a touch twice this wide (a fist or a palm; also 1.6× the learned finger, and never more than 0.8× a calibrated palm) erases as soon as it moves. So a board that reports one size for every touch never erases with a finger. "Calibrate my board" (finger, thumb, palm) sets it. A stored `40` from v0.2.6 or before, without a calibration, is taken as the old default and becomes `28`. | |
| `eraserScale` | 0.5–2 | `1` | Eraser radius relative to the hand on the board. | Eraser sizes |
| `handCluster` | `true`, `false` | `true` | For boards that don't report touch size (most IR frames, Linux): 4 or more touches bunched together (within 60 CSS px of their centre: bunched fingers, a fist) erase as soon as they move as one; 2 or 3 touches close together, or a looser group (a flat palm), erase once they rub there and back. Touches that close or open (a grab, a pinch) never erase. | |
| `thumbScrub` | `true`, `false` | `true` | "Fast rub with one touch": one touch scrubbing fast back and forth erases, only when fingers don't draw (Finger touches: Pan & zoom, the Pan tool). For boards that don't report touch size, where a thumb looks like a finger. | |
| `swipe` | `true`, `false` | `true` | A fast horizontal swipe with `swipeFingers` fingers: left for the next slide or Smart Object step, right for the previous. Never while the pen draws. | `→` `←`, Page Down / Up, the pager |
| `swipeFingers` | `2`, `3` | `2` | Fingers of a swipe. With 3, a 3-finger rub is still a hand eraser. | |
| `swipeDoes` | `"slides"`, `"undo"` | `"slides"` | "Swipe does": with `"undo"` a swipe left undoes and a swipe right redoes, instead of changing slides. The one-finger flick always changes slides. | Undo, Redo |
| `flick` | `true`, `false` | `true` | In Teach and the student view, a one-finger flick also changes the slide, when fingers don't draw (a pen board, the Pan or Use objects tool). Never inside a Smart Object in use. | as `swipe` |
| `swipeSensitivity` | 0–1 | `0.5` | 0 is strict (a long, fast swipe: about 200 px at 1.2 px/ms), 1 is eager (about 50 px at 0.2 px/ms). The swipe must stay within 30° of horizontal. | |
| `tapUndo` | `true`, `false` | `true` | Two-finger tap on or off (it does `tap2`). With `doubleTapFit` on it waits 450 ms for a second tap. | Undo, `Ctrl Z` |
| `tap2` | `"undo"`, `"redo"`, `"next"`, `"prev"`, `"fit"`, `"eraser"`, `"newPage"`, `"dock"` | `"undo"` | "Two-finger tap does": undo, redo, next or previous slide, fit the slide, switch between the eraser and the tool before it, a new page after this one, or bring the Smart Dock. Undo, redo, eraser and new page never run in the student view. | the same buttons |
| `tapRedo` | `true`, `false` | `true` | Three-finger tap on or off (it does `tap3`). | Redo, `Ctrl Shift Z` |
| `tap3` | as `tap2` | `"redo"` | "Three-finger tap does". | the same buttons |
| `doubleTapFit` | `true`, `false` | `true` | Two-finger double-tap: fit the slide to the screen. | `0` |
| `longPressDock` | `true`, `false` | `true` | Two fingers held still for 0.65 s: the Smart Dock comes next to them. | Drag the dock |
| `largeTargets` | `true`, `false` | `false` | Bigger buttons, switches, sliders and selection handles. | Settings |
| `hints` | `true`, `false` | `true` | A short hint the first time each gesture fires, with a link to turn it off. | |
| `calibration` | object or `null` | `null` | Written by "Calibrate my board": `finger`, `thumb` (0: skipped), `palm` (px), `contacts`, `spread` (px), `reportsSize`, `at`. With `reportsSize: false` contact size is ignored and hand clusters erase. Exports leave it out (it belongs to one board). | |

Example: a pen-only IR board in a large room, with three-finger swipes and
nothing that could surprise a class:

```json
"gestures": { "swipeFingers": 3, "swipeSensitivity": 0.3, "thumbScrub": false, "tapRedo": false, "largeTargets": true }
```

## Example: a large classroom panel

A Teach mode for an 86-inch panel: big controls, the dock on the left where
a teacher can reach it, select and redo pinned, and the zoom chip kept. The
student view gets no pages panel.

```json
{
  "format": "rupok-ui-config",
  "version": 1,
  "modes": {
    "teach": {
      "chrome": { "colors": true, "sizes": true, "zoom": true },
      "tools": ["pen", "highlighter", "eraser", "lasso", "laser", "undo", "redo", "pager", "exit"],
      "dock": { "position": "left", "pinned": ["lasso", "redo", "pager", "exit"] }
    },
    "view": {
      "chrome": { "pages": false, "pagesToggle": false },
      "tools": ["pager", "replay"]
    }
  },
  "appearance": { "density": "large", "hand": "left" }
}
```

## JSON Schema

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Rupok UI config",
  "type": "object",
  "required": ["format", "version"],
  "properties": {
    "format": { "const": "rupok-ui-config" },
    "version": { "type": "integer", "minimum": 1, "maximum": 1 },
    "modes": {
      "type": "object",
      "properties": {
        "prepare": { "$ref": "#/$defs/mode" },
        "teach": { "$ref": "#/$defs/mode" },
        "view": { "$ref": "#/$defs/mode" }
      }
    },
    "appearance": {
      "type": "object",
      "properties": {
        "theme": { "enum": ["system", "light", "dark"] },
        "accent": { "enum": ["mint", "graphite", "blue", "grass", "coral", "sun"] },
        "iconStyle": { "enum": ["rupok", "linear", "bold"] },
        "toolbar": { "enum": ["bottom", "left", "right"] },
        "density": { "enum": ["compact", "comfortable", "large"] },
        "hand": { "enum": ["right", "left"] },
        "layout": { "enum": ["modern", "classic"] },
        "islandSwap": { "type": "boolean" }
      }
    },
    "gestures": {
      "type": "object",
      "properties": {
        "palmErase": { "type": "boolean" },
        "palmSize": { "type": "number", "minimum": 12, "maximum": 200 },
        "eraserScale": { "type": "number", "minimum": 0.5, "maximum": 2 },
        "handCluster": { "type": "boolean" },
        "thumbScrub": { "type": "boolean" },
        "swipe": { "type": "boolean" },
        "swipeFingers": { "enum": [2, 3] },
        "swipeDoes": { "enum": ["slides", "undo"] },
        "flick": { "type": "boolean" },
        "swipeSensitivity": { "type": "number", "minimum": 0, "maximum": 1 },
        "tapUndo": { "type": "boolean" },
        "tap2": { "enum": ["undo", "redo", "next", "prev", "fit", "eraser", "newPage", "dock"] },
        "tapRedo": { "type": "boolean" },
        "tap3": { "enum": ["undo", "redo", "next", "prev", "fit", "eraser", "newPage", "dock"] },
        "doubleTapFit": { "type": "boolean" },
        "longPressDock": { "type": "boolean" },
        "largeTargets": { "type": "boolean" },
        "hints": { "type": "boolean" },
        "calibration": { "type": ["object", "null"] }
      }
    }
  },
  "$defs": {
    "mode": {
      "type": "object",
      "properties": {
        "chrome": {
          "type": "object",
          "propertyNames": {
            "enum": ["switcher", "logo", "title", "pagesToggle", "history", "insert", "replay", "open", "theme",
                     "fullscreen", "settings", "save", "ai", "overflow", "pages", "zoom", "stats", "colors", "sizes"]
          },
          "additionalProperties": { "type": "boolean" }
        },
        "tools": {
          "type": "array",
          "uniqueItems": true,
          "items": {
            "enum": ["pen", "highlighter", "eraser", "lasso", "laser", "text", "voice", "stamp", "rect", "ellipse", "line", "arrow",
                     "hand", "interact", "smartink", "undo", "redo", "replay", "pager", "exit",
                     "menu", "mode", "toolbox", "share", "zoom", "addpage", "recognize", "ai", "partner"]
          }
        },
        "dock": {
          "type": "object",
          "properties": {
            "position": {
              "oneOf": [
                { "enum": ["auto", "bottom", "top", "left", "right", "bottom-left", "bottom-right", "top-left", "top-right"] },
                {
                  "type": "object",
                  "required": ["x", "y"],
                  "properties": { "x": { "type": "number", "minimum": 0, "maximum": 1 }, "y": { "type": "number", "minimum": 0, "maximum": 1 } }
                }
              ]
            },
            "orientation": { "enum": ["auto", "horizontal", "vertical"] },
            "style": { "enum": ["dock", "islands"] },
            "groups": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "id": { "type": "string" }, "label": { "type": "string" }, "items": { "type": "array" },
                  "place": { "enum": ["bottom-left", "bottom-centre", "bottom-right", "top-left", "top-centre", "top-right"] },
                  "collapsed": { "type": "boolean" }
                }
              }
            },
            "minimized": { "type": "boolean" },
            "pinned": {
              "type": "array",
              "uniqueItems": true,
              "items": {
                "enum": ["shapes", "lasso", "text", "voice", "stamp", "rect", "ellipse", "line", "arrow", "hand", "interact", "smartink",
                         "redo", "replay", "pager", "exit"]
              }
            }
          }
        }
      }
    }
  }
}
```

The schema accepts every id everywhere; the board then drops what a mode does
not allow (see the "Allowed in" columns), for example ink tools in `view`.
