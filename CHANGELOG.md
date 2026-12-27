# Changelog

What changed in each Rupok release, written for teachers first. Developer
notes come after each list. Downloads are on
[rupok.app/download](https://rupok.app/download/) and on
[GitHub Releases](https://github.com/Shaitrish/rupok/releases).

## Unreleased

### For teachers

- **Ink that keeps up with your hand on Windows smartboards:** the Windows app
  now reads the board's pen and touch itself and draws the line straight to
  the screen, instead of waiting for the browser inside the app. For the Pen
  and Ballpoint styles. If a board does not support it, writing works as it
  did. Settings → About → Performance lab → Native ink.

### For developers

- Native ink (`apps/desktop/src/native_ink.rs`): an ink thread with raw HID
  input, `rupok_ink`'s stroke builder, prediction and a DirectComposition
  virtual surface; on by default. See docs/performance.md, "Native ink".

## v0.2.16 (27 December 2026)

### For teachers

- **Big lessons are fast again.** A lesson with many Smart Object slides could
  make the board slow for minutes: steps came late and the computer worked hard
  and filled its memory. The board was saving the lesson over and over. It now
  saves once, in a pause after your last step.

### For developers

- Autosave never starts while the last one is still being stored
  (`autosaveTick.ts`). Build steps and page changes hold off autosave and the
  slide pictures in the Pages panel, as the pen does.

## v0.2.15 (25 December 2026)

### For teachers

- **Edit pictures in Prepare:** select a picture and Crop it, or open Adjust
  to invert it (a white textbook scan becomes light lines on your dark page),
  remove its white background, flip it, change brightness, contrast and
  opacity, or round its corners. Your original is kept: Crop opens again with
  the whole picture, and Original picture takes every change back.
- **Replace a picture** and the new one takes the same place and size.
- **More for text:** five looks (Plain, Round, Book, Code, Hand), weight, left,
  centre and right, line and letter spacing. Drag a side handle to make a text
  wider or narrower and it wraps to fit. Bangla letters stay joined.
- **Turn things:** drag the round handle above a picture, text or Smart Object.
- **Guides:** while you drag in Prepare, things snap to the slide's middle and
  edges and to each other.
- **Arrange:** line up with the slide or with each other, spread evenly, send to
  front or back, and lock something so it cannot move or be erased by accident.
- **Ask the AI for any of it:** "invert this picture", "crop to the diagram",
  "make the title bigger". The chat does the same as the buttons, and Ctrl+Z
  takes it back.
- **An Edit button in Classic:** tap **Edit** beside ☰, then tap a picture or a
  text to change it. The button is then **Done**: tap it to go back to teaching.
- **Change the words on a ready-made slide:** tap Edit, tap any words on the
  slide and type. Enter or a tap somewhere else keeps them, Esc puts the old
  ones back, and Ctrl+Z works. The slide's look, steps and buttons stay. The AI
  can fix a word the same way without making the slide again.
- **One Next button for steps and pages:** Next shows the slide's next step, and
  turns the page when nothing is left to show. Dots under the page number tell
  you how many things the slide will reveal and how many are out. Next is
  bigger, and filled mint while the slide still has something to show. Back, the
  arrow keys and your clicker go through steps and pages the same way.
- **Your writing goes with its step:** circle something on a slide, press Next,
  and when the slide puts something else there, the circle and the notes beside
  it go too. Press Back and they are there again. Marks on something that is
  still on the slide stay, and so does writing on an empty part of it. To keep a
  mark whatever changes, select it and tap **Keep on every step**. A PDF with a
  page per step shows each step you have been to with its own writing.
- **Start this slide again:** the ↻ button beside Back hides everything the
  slide revealed and plays its entrance animation again. Your writing is kept,
  and comes back with its step.
- **Nothing about the AI on your board:** the "AI chat" and "Solve what I
  select" labels in Teach are gone. Ask AI brings the chat back, and Solve this
  is in the bar you get when you select something. You see a note only when the
  AI needs your OK. In Classic the chat no longer covers the page buttons.
- **Export PDF knows about steps:** a slide that reveals things step by step now
  comes out finished, with everything on it, instead of however you left it in
  class. Or choose **One page per step**: every dot under the page number
  becomes its own PDF page, in the order Next shows them, with your ink and text
  on each. Works with handouts, page ranges and print-friendly. The dialog tells
  you how many pages you will get, remembers your choice, and your lesson stays
  at the step it was on.
- **A slide's own background colour fills the whole slide in PDFs**, as it does
  on the board. It could stop where the slide's text ended.
- **Switch tabs while a PDF is being made** and it waits for you to come back,
  instead of putting blurred slides in it.
- **Dropping a file that did not come along:** on some Linux desktops a drag
  hands Rupok only the file's address. The Library and the board now say so and
  point to Import, instead of doing nothing.
- Typing over a text is one Ctrl+Z, not two.
- **The Pages panel shows your slides:** a page made of a Smart Object (what
  the AI makes) used to be a green star, so a whole AI-made lesson looked like
  the same page again and again. Now each one shows a small picture of the
  slide with all its parts in place.
- **The Pages panel matches Classic:** a clear title row, and its buttons on
  their own row. With ten pages or more, Pin and Close used to fall outside it.
- **AI-made slides come out right in PDFs and shared pictures:** some were cut
  off at the right and bottom, or turned white on a dark page.
- **The web board starts after an update, also offline:** the copy saved in your
  browser could miss a part and stop with an error.
- Teach stays calm: the editing controls show in Prepare only. In Classic, tap
  Edit to get them.

### For developers

- New live operation and MCP tool `edit_object_text`: changes one piece of text
  inside a Smart Object's HTML and keeps the item, its step and its state. The
  board finds the words with a small script in the object's own frame; the
  sandbox, the content policy, the SDK and the file format are unchanged.
- New live operations and MCP tools `edit_image`, `rotate_items`, `lock_items`,
  `duplicate_items`; `restyle_items` takes font, weight, align, line height and
  letter spacing. The toolbar runs the same operations.
- Format, proposed and pending RFC 0002: `locked`, text style keys, and `edit`
  on images. `asset` is always the finished picture, so older versions show it
  right.
- New live operation and MCP tool `keep_ink`; ink of another step is marked
  `hidden` in page outlines. Format, proposed and pending RFC 0003: an optional
  `ink_steps` map says which build steps ink belongs to. Older versions show all
  ink.
- `thumbPictures.ts` queues the pictures: one at a time, only for thumbnails on
  screen, never while the pen writes or while the window is not being painted.
  A thumbnail shows the object's last step, so stepping through a slide in
  class takes no new picture.
- Object SDK snapshots: `rem` units and `:root` rules now follow the object's
  own root, and entrance animations are pictured finished.

## v0.2.14 (20 December 2026)

### For teachers

- **Scratch out to erase is gone:** with Smart shapes on, a quick zig-zag
  over your writing could erase it. Now it always stays as ink. To erase, use
  the eraser or your hand.
- **A smoother pen size slider:** a bigger handle that follows your finger, a
  track that shows thin to thick, and much more room for the thin sizes you
  write with. The sample line now shows on every colour, white included.
- **Tap the pen again to close its menu:** it always closes now, also after
  you pick a pen type and when you press slowly on a smartboard. The same
  goes for the highlighter, eraser and stamps.
- **Wiping with the side of your fist works on boards that report it as a
  pen,** and "Calibrate my board" recognises it in its second step.
- **The duster and eraser wipe what the AI wrote,** typed words included, not
  only ink. Text and pictures you added yourself stay.
- **Magic pen with the AI assistant you connected:** Claude, ChatGPT or Gemini
  on your own subscription draws too, no API key needed. Settings → AI →
  Magic pen → My AI assistant.
- **Put the magic pen away, or stop it, at any time:** the ask card has a ×,
  and while it works a small pill has Stop and a × that hides it and lets it
  go on. You can write while it draws.
- **Solve this is much faster:** the magic pen's AI solves it and writes each
  line as it thinks of it, in your own letter size, without opening the chat.
  When the page is full below, it goes on beside the solution.
- **Neater magic pen drawings:** writing stays small and keeps off every line,
  curve and word; drawings keep to the clear part of the page, or take a new
  page when it is full. Graphs are worked out by the board, so curves and
  axes are exact.
- **Bangla in a handwritten style:** what the AI writes in Bangla, labels and
  solutions, now looks hand-lettered beside its English and maths, instead of
  typed. Text you type yourself stays as it was.
- **Clearer calibration pictures:** "Calibrate my board" shows proper hands,
  with the part that touches the board marked.
- **No more text you did not ask for:** an arc in a corner becomes a neat
  angle mark without the degrees, and two crossing lines no longer turn into
  a graph. Turn graphs on in Settings → Pen & ink if you want them.
- **Tidy shape:** select a rough box, circle, triangle, line or arrow and tap
  Tidy shape to make it neat. A box drawn in four lines works too.

### For developers

- `Board.tidy_selection()` and the live op/MCP tool `tidy_shapes(item_ids?)`.
- `chat` channel: `pen`, `pen_warm`, `pen_cancel`, `pen_text`, `pen_done`
  (`crates/rupok-cli/src/chat/pen.rs`): the magic pen in its own agent
  session, beside the chat. Relays that have it say `pen: true` in `hello`.
- Magic pen commands `axes`, `plot` and `mark` (`magicPen/graph.ts`); writing
  is placed by `settle()` (`magicPen/parse.ts`). `prompts.ts` changed: the
  copy in rupok-cloud has to be deployed with it.
- Text items have an optional `hand` key (spec/rupok-format.md), and `add_text`
  a `hand` parameter: the Atma Light face, for Bangla the pen strokes have no
  letters for. Older versions show such text in the usual face.
- `write_handwriting` with Bangla lines writes those as `hand` text on the
  board (`writeMixed` in `aiAction/solveStream.ts`).
- `smartGraphs` is off by default, and turned off once on existing boards.
- Removed the `pen.scratchOut` setting, `recognize::is_scratch_out` and
  `SmartInk::scratch`. `Board.set_smart_ink(mode)` takes one argument, so
  rebuild the wasm package (`npm run wasm` in `apps/board`).
- `SizeSlider` (`InkOptions.tsx`) with the scale in `sizeCurve.ts`, shared by
  the Classic panels and the Smart Dock. The Classic islands no longer rebuild
  their buttons on every settings change (`places` in `Dock.tsx`).

## v0.2.13 (18 December 2026)

### For teachers

- **Erase with your hand while you write:** with the pen, highlighter,
  shapes, text or the magic pen, wipe once with the side of your fist, your
  thumb or a flat hand and it erases, like a board duster. No rubbing back
  and forth, and no switching to the eraser. A knuckle resting beside your
  writing finger never erases.
- **Calibrate my board, made for a wall:** big text and three plain steps:
  touch with one finger, wipe with the side of your fist, wipe with your
  flat hand. The result says in plain words what your board sees and what
  will erase, and "Copy board report" copies the details to send us.
- **Magic pen with any AI:** use your own key for Claude, ChatGPT, Gemini,
  Grok, OpenRouter, Groq, DeepSeek, Mistral, or a model on your own computer
  (Ollama, LM Studio): Settings → AI → Magic pen. The key stays on your
  device. A key you already set up keeps working.
- **Magic pen on your selection:** select something, then pick Magic pen:
  "What should the pen do with this?" opens right on it.
- **Magic pen moved into the pen's menu:** it is no longer a separate
  button next to the pen on the toolbar. Find it in the pen's menu and in
  Tools.
- **Smart repeat:** draw the same mark two or three times on a line or in a
  box (waves, column dividers, tick marks) and a faint continuation appears;
  tap it to fill it in, or keep writing and it fades. Off by default:
  Settings → Pen & ink.
- **Organisations in Rupok Cloud:** a school or coaching centre invites its
  teachers by email or a link, sets roles (owner, admin, teacher), sees its
  seats, shares storage and AI credits, and has a log of who did what.
  Students never take a seat. A school can let everyone on its own email
  domain join, once it proves the domain is its own.
- **Pen sound:** pick the sound of your pen (chalk, marker, pencil, stylus)
  in Settings → Pen & ink → Sound.

### For developers

- Gestures: in writing tools (`GestureHost.writing`), two or more touches
  close together moving as one, or one thumb-wide touch, erase after
  `wipeTravel` (30 px) with no rub; every touch must move, so a resting
  knuckle never counts. Tests in `apps/board/test/gestures.test.ts`.
- Calibration: `GestureCalibration.fist` / `.hand` (`WipeReading`), and
  `describeCalibration()` for the plain-words status.
- Magic pen providers: `apps/board/src/magicPen/providers.ts` (Anthropic and
  OpenAI-compatible streaming, https only except localhost); one prompt source
  in `prompts.ts`. Setting `ai.penAi`.
- Smart repeat: `apps/board/src/smartRepeat/` (detector on stroke geometry
  after pen-up, never while writing), setting `pen.smartRepeat`.
- Rupok Cloud: organisations, invites, roles, DNS-verified domain join and
  seats; `POST /api/v1/ai/draw` streams the magic pen's lines. Hosted billing
  stays in the private server; the open-core boundary is in
  [docs/roadmap/open-core.md](docs/roadmap/open-core.md).
- `.gitattributes` marks generated icons, built site pages and the website's
  3D scenes, so GitHub's language bar counts the app's code.

## v0.2.12 (17 December 2026)

### For teachers

- **Magic pen:** say "draw a plant cell", or pick the Magic pen (in the pen
  menu, Tools or the dock), drag a box on the page and type or say what you
  need. The pen draws it live in front of the class: the outline first, then
  each part, then the labels, instead of thinking for a long time and dropping
  a finished picture. Diagrams get an illustrator's brushes and colours;
  writing stays in your own pen. A "Magic pen is drawing · Stop" button (or
  Esc) stops it, and Undo takes the whole drawing back. Needs your Claude API
  key (Settings → AI). Voice text has a new Draw mode for it too.
- **One AI button for your selection:** select anything and tap **AI ▾**:
  Solve this, Convert to maths (handwritten maths becomes typed maths in its
  place), Fix this (a rough sketch or messy writing is redrawn clean in its
  place), Visualize this, Make a graph, Make a diagram, or ask in your own
  words, typed or spoken ("fill this table with odd numbers" writes into the
  table's own cells). Works on shapes and tables too.
- **Solve this writes straight on the board:** line by line, below the
  problem, with one Undo. No check dialog and no chat popping open (the check
  is still in Settings), and the "working" card is a small label you can drag
  away. Its writing is never bigger than the page can hold.
- **AI handwriting:** Print, Joined, a new Cursive hand, or My handwriting
  (Settings → AI). Solve this, the magic pen and voice text use it.
- **Writing sounds:** chalk scratches, a marker squeaks, a pencil hisses, the
  duster rubs, and you hear the magic pen write. Louder when you write faster
  or press harder. Off by default: Settings → Pen & ink → Sound.
- **No more wrong maths guesses:** the maths that floated over your
  handwriting (and read Bangla words as maths) is gone. Use Convert to maths
  instead. Smart shapes no longer snap letters you are still writing.
- **Pinch to zoom only with the Hand tool:** with the pen or the eraser, a
  thumb or a palm on the board no longer zooms it, so the duster works.
- **Settings you can see:** each pen and touch setting has a small moving
  picture of what it does, in plain words, in a wider Settings window.
- **Screen size, found by itself:** Rupok works out how big your screen is
  (the desktop app asks the screen; the web uses touch calibration or a large
  touch screen). On a classroom panel the AI writes big enough for the back
  row; on a laptop or in an online class it keeps a normal size. Touch screens
  get a short first-run setup; laptops none.
- **Pages: mark all, clear many:** in the Pages panel's select mode, All marks
  every page and Clear wipes what is on the marked pages, keeping the pages.
- **The board reopens where you were:** each lesson remembers its page.
- **Shapes use your pen style:** pick chalk for the pen and the next box or
  arrow is chalk too.
- **Voice typing never gets stuck:** "Finishing…" always ends, and when the
  browser hears no words it says why (often the wrong microphone). Voice text
  is always in Tools.
- **Cleaner AI chat panel**, three clearly different icon styles (Rupok, Line,
  Filled, now also in the Classic layout), readable dropdowns in the dark
  theme, and a calmer pen: smoothing starts at 5%.

### For developers

- Magic pen: `apps/board/src/magicPen/` (`parse.ts` line format: ellipse,
  circle, rect, line, arrow, curve, poly, arc, dots, label, text, with
  `fit=`, `center`, `brush=`, `hand=`; tests `apps/board/test/magic-pen.test.ts`).
  Claude Haiku without thinking for drawing from words, Sonnet with
  `between_tools` for selections; streamed, parsed line by line, drawn with the
  engine's draw-on reveal. Live op and MCP tool `magic_draw` (`prompt`,
  `about_selection`, `fix`, `x`, `y`, `w`, `h`), `set_tool` accepts `magic`,
  voice box `mode: "draw"`.
- wasm: `Board.reveal_tip`, `Board.reveal_draw_on`; dots draw on in 50 ms.
- Engine: two-finger pinch zooms only with the Hand tool, touch set to
  navigate, or a read-only viewer (`navigate_touches`).
- Handwriting: Hershey script simplex (`scripts.jhf`, Hershey licence, in
  `rupok-ink/src/write/font.rs`), `WriteOptions::script`, `write_handwriting`
  style `cursive`; a matched letter height is capped at a twentieth of the
  page height.
- The offline maths recogniser is removed (the Rust module, the wasm
  `MathInk` binding, the board chip and its setting); Solve this and To text
  read with the AI only.
- `inkSound.ts` / `inkSoundRules.ts` (Web Audio, settings `pen.inkSounds`,
  `pen.inkVolume`), `lastPage.ts`, `boardSize.ts` (desktop command
  `monitor_inches`, `apps/desktop/src/display.rs`), `voice/webspeech.ts`
  stop and no-answer watchdogs (`apps/board/test/webspeech.test.ts`).

## v0.2.11 (15 December 2026)

### For teachers

- **Next adds a page:** on the last page, the Next arrow (with a small mint
  +) adds a new page in the same look, so the separate + button is gone.
  Hold either arrow for: new page before, after or at the end, or all pages.
- **Dark pages for new lessons:** New lesson now asks for a page colour
  (White, Paper, Chalkboard, Dark grey, Blackboard or Black) and a pattern
  (Blank, 16:9 slides, Lined, Grid), and shows them together. New lessons
  start on a Blackboard page unless you saved your own page design. The
  first board you see, and Settings → New empty lesson, start dark too.
- **Start from a PDF:** New lesson has a "Start from a PDF" button (or drop
  the PDF on it). Every page becomes a slide you can write on. PowerPoint
  slides: save them as PDF first.
- **Opening a PDF no longer flickers:** a calm dark card shows each page as
  it comes in, with a progress bar, instead of the board flashing a blank
  white page for every page. Pages also come in faster. PDF pages stay
  white paper, so the pen writes dark on them.
- **Page setup from New lesson:** one click opens Page design, where you can
  save your own colour, pattern, background and logo for every new lesson.
  New lesson then starts from it.
- **The pen follows the page:** on a dark page the default pen writes white,
  on a light page dark grey, so your first line always shows. Text and
  shapes follow too. A colour you picked yourself never changes, and ink
  already on the page stays as it is.
- **A shorter ☰ menu (Classic):** "Toolbar at top", "Hide toolbar" and
  "Print" are gone; print from Export → PDF or print. On a wide but short
  big screen the menu no longer hides its last rows behind the toolbar.
- **Settings from the Library:** the Library's sidebar button is now
  Settings, all of it (where your lessons live is under General).
- **Write with your finger on a smartboard:** a finger now writes like the
  pen. While you write with the pen, touches still only move the board, so
  your resting hand leaves no marks; put the pen down and a second later
  your finger writes again. Pen only? Settings → Touch & gestures → Finger
  touches → Pan & zoom.
- **Grabbing the board no longer erases:** fingers that pinch, grab or drag
  the board move and zoom it. They never turn into the eraser.
- **Wipe with your fist or palm to erase:** press the front of your closed
  hand, your bunched fingers or your palm on the board and wipe, like a
  board duster. It erases as wide as your hand; lift it and you are back on
  the pen. One wipe is one Undo. If your board gets it wrong, run Settings →
  Touch & gestures → Calibrate my board.
- **Eraser: Everything:** the eraser has a third choice next to Rub out and
  Whole strokes. Everything also removes text, pictures and objects the
  eraser goes over, not only ink. One rub is one Undo.
- **Two-finger and three-finger taps and swipes work on a big board:** they
  were tuned for a phone, so on a smartboard most of them turned into a zoom.
  A tap can now be slower and less exact, a swipe slower, and the page no
  longer shifts under a tap. Pinch to zoom is unchanged.
- **See how each gesture works:** in Settings → Touch & gestures, a small
  moving drawing next to each gesture shows the fingers and what they do. It
  follows your choices: the number of swipe fingers, and what each tap is set to.
- **Choose what your gestures do:** in Settings → Touch & gestures, pick what
  a two-finger tap and a three-finger tap do: Undo, Redo, Next slide,
  Previous slide, Fit the slide, Pen / eraser, New page or Bring the dock.
  A two- or three-finger swipe can undo and redo instead of changing slides.
  Your AI can set these for you too.
- **Float over other apps** (desktop app): press **Float** next to Overlay
  (or Ctrl+Shift+M) and Rupok hides behind a small toolbar that stays on top
  of every app, even a full-screen slideshow. Tap the **marker** to draw over
  the screen and tap it again to use the app below (your ink stays); tap the
  **Rupok mark** to come back. Choose what the toolbar shows in Settings →
  Teaching modes: the marker, the class panel, Smart Objects.
- **Course37 while Rupok is hidden:** the class panel keeps running when Rupok
  floats. The toolbar shows its count (raised hands, questions) and its
  notices appear over the screen; one tap opens the panel.
- **The class panel opens over a black backdrop:** it slides in from the side
  and the board goes black behind it. Tap the black or press Esc to tuck it
  away (it stays connected). Prefer it beside the slide so you can keep
  writing? Settings → Partners → Open over a black backdrop: off.
- Your AI can float Rupok over other apps, bring it back, and choose the
  toolbar's items (it asks you first, like any mode change).

### For developers

- Float mode: `apps/desktop/src/overlay.rs` ("Float mode": commands
  `float_enter`, `float_exit`, `float_state`, `float_open`, `float_peek_end`;
  the overlay's ink and toolbar windows now also join every workspace),
  `apps/board/src/float/` (items, events, board side), the overlay toolbar's
  float layout; live op and MCP tool `set_float_mode`; settings
  `modes.float`, `modes.floatMarker`, `modes.floatPartner`,
  `modes.floatObjects`; test `apps/board/test/float.test.ts`.
- Partner panel: `drawer` pref (default on) and the `.partner-backdrop`.
- `inkColor.ts` (`inkFor`, `inkAfterPageChange`; test
  `apps/board/test/ink-color.test.ts`): the controller flips the auto pen on
  a page colour change, in `sync`, not per stroke. `BOARD_COLORS` gains Dark
  grey `#2b2d31` and Black `#000000`; templates no longer carry a colour
  (`startLook`, `DEFAULT_PAGE`).
- Touch: `TouchMode::Auto` lets a finger write unless a pen is down or
  lifted under `PEN_HOLD_MS` ago (engine.rs, mirrored in `wetInk.ts`).
  `gestures.ts` classifies contacts: one "now" size (`palmSize × dusterNow`)
  erases at once, a bunched group of 4+ (`dusterSpread`) erases as it moves,
  a grab (`grabSlack`) never does; checks in `apps/board/test/gestures.test.ts`
  ("classifier: …").
- `EraserMode::Everything` (`"all"`, setting `pen.eraserMode`): the eraser
  tool also removes box items its path goes inside; `area_erase` (the hand
  duster) stays ink only.
- Gesture limits sized for a smartboard (`thresholds`, `gestures.ts`): a tap
  may last 500 ms, its fingers land within 250 ms and stay within 28 px of
  where they landed (`Track.reach`, so jitter no longer adds up as `travel`
  did); the page is put back after a tap; swipes from about 100 px at
  0.5 px/ms (was 110 px at 0.6), inside 900 ms.
- Gesture drawings: a setting can carry `demo` (a small component left of its
  label, `settings/registry.ts`); `components/settings/GestureDemo.tsx` draws
  the eight touch ones, moved by CSS only (`settings.css`, `.gd`).
- Gesture actions: `GestureConfig` gains `tap2`, `tap3` (`GESTURE_ACTIONS`)
  and `swipeDoes`; `tapUndo` / `tapRedo` stay the taps' on/off. `GestureHost`
  has one `act(action, x, y)` in place of `next` / `prev` / `undo` / `redo` /
  `fit` / `summonDock`; the recogniser keeps editing actions out of the
  student view. Settings `touch.tap2Action`, `touch.tap3Action`,
  `touch.swipeAction` are agent-settable.

## v0.2.10 (15 December 2026)

### For teachers

- **Pick your AI first:** the AI chat asks which AI you want (an API key,
  Claude Desktop or another AI app, or Claude Code / Codex / Gemini CLI) and
  shows only that one's setup. No terminal commands for teachers.
- **Chat with an API key, nothing to install:** paste a Claude, OpenAI or
  other OpenAI-style key and chat inside Rupok in any browser. A Claude key
  added for handwriting to text works here too.
- **See which AI does what:** a line under the chat's title says what runs
  the chat, which app makes live edits, and what reads handwriting.
- **Add Rupok to Claude Desktop in one click** (desktop app): it writes the
  setting for you and keeps a backup.
- **Download starts straight away** on rupok.app: the buttons no longer fall
  back to the GitHub page when GitHub limits how often a school's address
  may ask for the latest version.

### For developers

- `apiChat.ts` (frames, permissions, routing via `chatSend`/`chatOnline`),
  `apiTools.ts` (tool list, quiz card port, system prompt), `apiClaude.ts`,
  `apiOpenAI.ts`; `live.runOp` runs one guarded agent op for any caller.
- Desktop: command `add_to_claude_desktop` (bridge.rs, tested `with_rupok`).
- Site: `LATEST_VERSION` in `site/icons.mjs` (bump it with every release) gives
  `bakedRelease()` direct installer links; `/download/#start` starts this
  device's installer.

## v0.2.9 (5 December 2026)

### For teachers

- **The Course37 class panel opens:** it now loads from course37.com, where
  Course37 serves it (v0.2.8 pointed at admin.course37.com, which is not
  the class panel, so the panel said "refused to connect").
- **Chat inside Rupok with Ask AI, no terminal:** once Claude Desktop (or
  another AI app) is connected, the Rupok helper it starts also runs the
  chat, answered by Claude Code, Codex, OpenCode or Gemini CLI on your
  computer. Restart Claude Desktop after updating. Ask AI now always opens
  the chat; the connection settings are in ☰ → Connect your AI, which shows
  "Connected" instead of the setup steps once an AI is connected.
- **Real quiz cards from any AI app:** asking for a quiz, MCQ, poll or live
  exam question places Rupok's quiz card (new `add_quiz_card` tool), which
  your class panel runs on the students' phones and which hides the answer
  until you reveal it. You start, move on and end it from the card (or the
  clicker, or the panel's Quiz tab), and the countdown, the answers and the
  leaderboard show on the board for everyone. A quiz an AI writes as its own
  Smart Object becomes the real card too, and AI apps are told to use
  icons and the theme fonts, never emoji.
- **Use a Smart Object with one tap:** tap it with the Hand tool, or tap it
  again once selected; a selected object also has a **Use** button.
- **Students see simulations:** slide pictures sent to the class panel show
  the Smart Object itself, not a placeholder card.
- **Students can erase their own ink** when they hold the pen (never yours).
- **The Course37 panel stays inside the app,** and its sign-in works inside
  rupok.app in browsers that ask before sharing sign-ins.
- **Phones:** the Classic islands no longer overlap on a phone held upright,
  and the page keeps clear of them.
- **Clearer mint everywhere:** the icons' mint part shows on both their
  light and dark parts in both themes, and focus rings, the active tool and
  the current page are a deeper mint on light surfaces.
- **Claude Desktop's agent mode** shows as "Claude", not
  "local-agent-mode-rupok".

## v0.2.8 (5 December 2026)

### For teachers

- **"Connect your AI" in the menu:** ☰ → Connect your AI (Classic) or ⋯ →
  Connect your AI app (Modern) opens the guided setup with **Copy setup
  prompt for your AI**, also in the desktop app.
- **Rupok Cloud's free plan is open:** sign in with Google for 500 MB and
  view-only student links. Paid plans come later.
- **The new Rupok icons now appear on boards set up before v0.2.7.** In
  v0.2.7 only new boards got them; yours switch once when you update. The
  old styles are still in Settings → Appearance → Icon style.
- **Live classes from the board, with your school system:** a school's class
  panel (Course37 first) docks beside the board. Start a quiz from a slide
  and see the results and the first three answers on the board; pass the pen
  to a student, who writes on their phone while the ink appears on your
  board in their colour; pick a student with a name spinner; keep comments,
  raised hands and the viewer count in view, and read a comment aloud or put
  it on the board. An "Up next" chip opens the next lesson.
- **Students follow along:** your slides and ink appear beside the YouTube
  or Facebook Live video on their phones, view-only. After class they get a
  class notes link instead of a PDF: view it, copy it to their own Rupok, or
  download a PDF. Changes reach them when your pen rests, not on every
  stroke.
- **Your AI can run the prep:** open the class panel, share the lesson, and
  remember your slide style (`get_teaching_style` / `set_teaching_style`).

### For developers

- New open bridge for school systems: `spec/partner-panel.md` (draft 0,
  envelope `rupokPartner: 1`) and `packages/partner-sdk` (Apache-2.0). The
  desktop app hosts the panel in a child webview with an injected
  `window.rupokPartnerHost`; the web board uses an iframe and postMessage.
- Smart Object SDK: the `app` channel (`rupok.app.send` / `onMessage`) and
  the `rupok-data` JSON island; quiz cards follow `rupok.quiz/1`
  (`skills/rupok-smart-objects/templates/live-quiz-card.html`).
- Student viewer embed at `/embed/?share=<token>&page=N`, framed only by
  allowed school origins.
- Live ops and MCP tools: `open_partner_panel`, `close_partner_panel`,
  `cloud_upload_lesson`, `cloud_share_lesson`, `cloud_open_lesson`,
  `get_teaching_style`, `set_teaching_style`; `get_lesson_outline` takes
  `cloud:<id>`.
- Fix: the data-island reader accepts unquoted attribute values with a `/`
  (`type=application/json`).

## v0.2.7 (5 December 2026)

From the second smartboard test.

### For teachers

- **Cleaner ink where lines cross:** writing over a line, retracing a
  letter (n, m, h, a Bangla matra) or scribbling no longer leaves a thin
  dark or light seam, while writing or after opening the lesson again.
- **Rub out with your thumb or palm, like a board duster:** a thumb now
  erases when you rub it back and forth, also right after writing with the
  pen and in Teach mode. A soft duster shape shows under your hand. Find it
  in the eraser menu: "Erase with palm or thumb"; calibration now measures
  your finger, thumb and palm.
- **Teach mode covers the Windows taskbar:** the bottom bar is no longer
  hidden behind it, and leaving Teach gives your window back as it was.
  New option in Settings → Teaching modes: **"Teach with only a small
  controller"**, one small bar in the bottom-left corner.
- **Slide thumbnails like Note3:** put the pages bar on the left or the
  right (Settings → Appearance → Pages). A small arrow tab on the screen
  edge shows and hides it, also in Teach mode. More room between
  thumbnails, and a clear mint ring on the current page.
- **Connect your AI in a few clicks:** the desktop app now includes the AI
  bridge, so there is nothing else to install. The new "Connect your AI"
  panel asks which AI you use and shows 2–3 steps, or press **"Copy setup
  prompt for your AI"**, paste it into Claude (or Codex) and it does the
  setup for you. Guide: [docs/connect-your-ai.md](docs/connect-your-ai.md).
- **New Rupok icons:** bold, filled icons with a mint tip that shows the
  working end of each tool, easy to see from the back of the room and on a
  class stream. The old styles are still in Settings → Appearance → Icon
  style. Bigger touch targets in the toolbars.

### For developers

- `rupok-render`: each ink fragment writes a coverage-stepped depth
  (`ink.wgsl`), and `compact()` keeps overlapping strokes in z-order
  (`draw_order`). Tests: `tests/ink_overlap.rs`.
- Palm eraser (`gestures.ts`): `sizeClass()`, thumb scrub while fingers
  draw, rescue after the pen pause, stale pen timeout, `migrateGestures()`
  (`v: 2`), thumb step in `calibrate()`.
- Desktop: `present.rs` + `window_fullscreen` (un-maximize, then full screen
  on the window's monitor); the window state no longer restores FULLSCREEN.
  `rupok-desktop mcp …` runs the MCP bridge (`bridge.rs`, `bridge_path`).
- New settings `modes.teachMinimal` and `appearance.pagesSide`; new live op
  and MCP tool `show_pages_panel`. `apps/board/src/connectAi.ts` builds the
  per-client setup steps and the setup prompt.
- Icons: `apps/board/icons/rupok/*.svg`, loaded by `Icon.tsx`; `iconStyle`
  gains `"rupok"` (the default; existing boards switch once, `iconsRev`).

## v0.2.6 (27 November 2026)

### For teachers

- **New Classic layout, now the default:** big buttons in three islands
  along the bottom, a ☰ menu, a page counter with a page grid, and floating
  pen and shape panels. It will feel familiar if you have used classroom
  whiteboard software. The first time you open Rupok you can pick Classic
  (recommended) or Modern; change it any time in Settings → Appearance →
  Layout. If you already chose Modern, you keep it.
- **Move the toolbar out of the way:** press and hold an empty spot on an
  island and drag it to the top or bottom. Tap the island twice to flip
  every island between top and bottom, so you can write at the bottom of the
  board. The arrow tabs at the outer edges swap the left and right islands,
  and "Hide toolbar" in ☰ folds an island into a small pill.
- **Clearer buttons:** new icons drawn for a board seen from across the
  room, tooltips in plain words with the key shown separately (for example
  "Hand: move the board" · Hold Space), and pen, shape, eraser and page
  panels with the same sizes and spacing.

- **Voice typing works in the desktop app** on Windows, Linux and macOS. The
  first time you tap the mic, Rupok offers "Download offline voice (base,
  ~148 MB)". After that, speech becomes text on your computer, in English
  and Bangla, even without internet. Audio never leaves the computer.
- **When the microphone does not work, Rupok says why and how to fix it:**
  blocked for the site (with the steps in Chrome or Edge), blocked by
  Windows, macOS or Linux privacy settings, no microphone, or the microphone
  busy in another app. "Try again" is right there.
- **Test microphone:** Settings → General → Voice input. Speak for 3
  seconds; it shows which speech recognition is used, the microphone
  permission, the input level and what was heard.

### For developers

- Classic layout: `apps/board/src/layout.ts`; islands, swap and fold are
  saved in the layout setting (`appearance.islandSwap`, per-island `place`
  and `collapsed`). New live ops and MCP tools `move_island` and
  `swap_islands`; `set_dock_layout` / `get_dock_layout` carry island
  placement. One shared panel spec (padding, rows, segmented controls,
  52 px tiles).
- The installers are built with `--features whisper` (`metal` on macOS) and
  `GGML_NATIVE=OFF`; `voice_status` reports `cpu_ok` / `cpu_note`.
- `voice_cmd::on_permission` grants the board window the microphone in
  WebView2, WKWebView and WebKitGTK. The AppImage bundles GStreamer.
- `apps/board/src/voice/diagnose.ts`: `micAdvice` (pure, tested) turns a
  failure plus the permission state and devices into steps.
- Brave, Chromium, Opera and Vivaldi no longer try Web Speech (the API
  without a service); new provider choice `"setup"` offers the model.

## v0.2.5 (27 November 2026)

### For teachers

- **Faster ink on big 4K boards:** while you write, Rupok now redraws only
  a small area under the pen instead of the whole screen. On a 4K test
  screen this cut full-screen redraws from every frame to about 3 % of
  frames and kept writing near 60 frames per second. Not yet measured on a
  real classroom board.
- **Ink sharpness (Auto / 100 / 75 / 50 %):** big boards draw ink at 75 %
  by default, which is much lighter on built-in graphics chips. Change it in
  Settings → About → Performance lab.
- **Performance lab:** switches for ink sharpness, the wet-ink layer, the
  Windows ink trail, a native Windows wet-ink layer (an experimental
  prototype, off by default) and flat panels. Every switch applies at once.
- **Board speed test:** Settings → About → Troubleshooting → Run board speed
  test. It writes by itself in several modes, asks you to write a few
  times, and saves a report to `Documents/Rupok/speed-test-<date>.txt`.
- **Smooth curves:** fast strokes no longer look like straight segments
  with corners. Rupok draws a smooth curve through the pen's points as you
  write, so a mouse or a slow touch screen gives round loops too. Lessons
  saved before keep their strokes as they were.
- **Linux app:** every pointer movement now reaches the board (up to the
  pointer's full rate, not one per frame).
- **Settings → About** shows which build you are running.

### For developers

- Wet tile in `rupok-render`; render-scale governor; Renderer Auto picks
  WebGPU in Chromium with a real GPU. See `docs/performance.md`.
- `crates/rupok-ink/src/curve.rs`: the curve is applied in the
  `StrokeBuilder` and stored as the stroke's points (no format change).
- Board test script: `docs/board-test.md`.

## v0.2.4 (24 November 2026)

### For teachers

- **Voice on the board:** a new Voice text tool on the dock (a microphone
  with a T, in Prepare and Teach). Tap the page and speak: your words
  appear on the slide while you talk, wrapped inside the box and never off
  the page. Say "comma", "full stop" or "new line" (কমা, দাঁড়ি, নতুন লাইন),
  or just pause for a new line. Tap the box or press Esc to finish, and the
  words become a normal text box you can edit, move and recolour (one undo
  step). In Teach, hold the dock button to talk and let go to place the
  words, or use Space or a clicker's blank key. Switch the box to Bangla,
  to hand-written (English), or to **Ask AI**, which sends what you said to
  your AI as a question. Settings → General → Voice on the board.
- **AI in action:** when your AI builds something, the class watches it
  work. A **live working card** appears exactly where the result will go,
  with what the AI is doing, its plan and a preview, and then the result
  lands in that spot: Smart Objects fade into place, handwriting writes
  itself and shapes are drawn on, with a small sparkle.
- **AI text fits the page:** text from the AI wraps, moves in from the
  edges and shrinks if needed, so it never runs off the slide or the
  window. Very long text continues on a new page.
- **Nicer AI handwriting:** smoother letters drawn in a hand's pen order,
  natural spacing, a gently wandering baseline, pressure that swells and
  tapers, a faster pace and a new joined style. Solve this can write the
  solution line by line as the AI works it out.
- **Class mode, fewer permission prompts:** on in Teach by default. Routine
  board edits by your AI go straight through, each with a "Claude added …
  · Undo" note so you can take it back with one tap. Deleting, clearing,
  replacing your ink, and changing settings, the dock or the mode still
  ask you first. Settings → AI & agents → AI in action.
- **The AI button is always there in Teach**, labelled *Ask AI* until an AI
  is connected, and tapping it always brings the chat back.
- **Students can ask AI** (off until you allow it): in Student view a
  student can ask the AI to show them something, with a limit per student;
  the answer lands on the student's own layer, never in your lesson.
- **Claude can control everything:** your AI can now do anything you can
  on the board: add, reorder, duplicate, rename and delete pages; select,
  move, align, restyle, resize, group and delete items; draw ink; edit
  text; switch modes, zoom, replay and celebrate; export a PDF; organise
  the Library; change allowed settings; and lay out your dock. AI keys,
  your account, payments and permission switches stay yours alone.
- **Custom stamps and Smart stamps:** make your own stamps (a picture, an
  emoji or a label) with a sparkle, a burst of stars, a sound or a counter,
  in the Stamps palette under **My stamps**, or ask your AI to make one.
  **Smart stamps** are small interactive stamps, like a dice that rolls when
  tapped. Stamps travel inside the lesson, so shared lessons show them, and
  you can import and export stamp packs.
- **Your own dock layout:** ⋯ → Customize dock (or hold the dock's grip).
  Drag buttons in and out, make your own groups, split the dock to both
  sides of the screen, change sizes and save named layouts such as
  Left-handed, Minimal teaching or Maths class. Or ask your AI: "make my
  dock like this".
- **Make AI smoother:** Settings → AI & agents → *Make AI smoother:
  pre-approve Rupok tools* has a ready-to-copy line for Claude Code, Codex
  and OpenCode, so your AI stops asking before every board edit.

### For developers

- Agent-first is now a rule (AGENTS.md rule 8): every setting, dock button
  and live op needs a row in `docs/agent-capabilities.md`, checked by
  `crates/rupok-cli/tests/agent_capabilities.rs`. 44 new MCP tools
  (`mcp_agent.rs`), new live ops in `rupok-live` (`items.rs`, `stamps.rs`)
  and board ops in `apps/board/src/agentControl.ts`; settings an agent may
  change are an allowlist (`agentSettings.ts`, 56 entries).
- Voice on the board: live ops and MCP tools `start_voice_text` and
  `stop_voice_text` (board only), engine call `add_text_box`; `add_text`
  with `w` wraps on the board with the board's font (`voice/wrap.ts`).
- AI in action: `show_progress` op and MCP tool (`rupok_live::progress`,
  `mcp_progress.rs`), text fitting in `rupok_live::fit` (`add_text`,
  `replace_items_with_text`, `update_text`, `write_handwriting`),
  `write_handwriting` `anchor.group`, the handwriting synthesiser rework in
  `rupok-ink/src/write`. Every MCP tool declares annotations
  (`readOnlyHint`, `destructiveHint` only for real deletes and ink
  replacement, `idempotentHint`, `openWorldHint: false`), checked by a test.
- Format (proposed, pending RFC): a root `stamps` map for custom stamps
  (`spec/rupok-format.md` § Custom stamps) and Smart stamps
  (`spec/smart-object.md`). Additive: older lessons open unchanged.
- The dock config (`modes.ts` `DockConfig`) gained ordered `groups`, a
  `split` dock, sizes and named layouts, additively.

## v0.2.3 (24 November 2026)

v0.2.2 was never published on its own, so this is the first update since
v0.2.1 and everything below is new to you.

**On v0.2.1 or older?** Download and install this version by hand once from
[rupok.app/download](https://rupok.app/download/). From now on Rupok tells
you when a new version is out.

### For teachers

- **Shapes and tables, in Prepare and Teach:** one Shapes button on the
  dock (or press S, or Insert ▾ → Shape… / Table…) opens a picker with
  rectangles, circles, triangles, stars, arrows, a connector that sticks to
  shapes, number lines, axes, Venn diagrams, flowchart boxes, speech bubbles
  and braces. Drag to draw a shape or tap to place it. Tables use a
  Word-style size grid; add or remove rows and columns later, and tap a cell
  to type in it.
- **Fill:** select a shape and tap Fill for a soft tint, a palette colour or
  a solid fill, or switch its outline between solid and dashed. Your writing
  stays on top of the fill.
- **Pen styles:** the pen menu now offers ballpoint, fountain, marker,
  pencil, chalk, brush, dashed, dotted, neon, rainbow and **magic ink**, which
  fades away a few seconds after you lift the pen (good for pointing while
  you explain). Each style shows a live sample; the highlighter and shapes
  have their own styles, and a selection can be restyled.
- **Stamps and celebrations:** a Stamps tool (K) with stars, ticks, crosses,
  👍, 💯, "Excellent", "Good job", numbered badges and any emoji. Hold the
  pen still for a moment to get your favourite stamps in a ring, and tap
  Celebrate for a short burst of stars and confetti after a great answer.
- **The web board works offline:** after the first visit, rupok.app/board
  starts without internet, opens lessons and draws, and the student viewer
  (`/open/`) works offline too. Install it as an app and every Smart Object
  library is kept offline as well.
- **Update notices:** the desktop app tells you when a new version is out,
  with the right installer for your computer and the release notes (never
  during Teach; "Skip this version" is remembered). An open web board offers
  "Reload" when a new version is live. Settings → About → Check for updates.
- **Quick tour:** a short, skippable tour the first time the board opens:
  pen and colours, pages, Insert, Teach mode and saving. Restart it from ⋯ →
  Quick tour or Settings → About.
- **Pricing page:** [rupok.app/pricing](https://rupok.app/pricing/) (and
  in Bangla, in taka) shows the Free plan and the paid plans that are
  coming. Paid plans are **coming soon**: nothing can be bought yet, and
  Rupok itself stays free.
- **Donate:** if Rupok helps your class, you can support it at
  [rupok.app/donate](https://rupok.app/donate/) by bKash or US bank
  transfer. The desktop app shows a small "Support Rupok" card at most
  twice (never in Teach), and ⋯ → Support Rupok is always there.
- **Zoom that stays on the slide:** a slide zooms from fit to 500 %, and
  you can only pan around the page, so the slide never gets lost in empty
  board. A pinch that goes smaller than fit springs back. The zoom chip
  shows 100 % for the fitted slide. Infinite pages zoom and pan freely as
  before.
- **Ink keeps up with the pen:** no "+" cursor under the pen on smartboards,
  wet ink reaches the pen tip instead of trailing behind it, and on Windows
  the system draws the last bit of ink right up to the pen. Autosave waits
  for a pause in your writing. Settings → About → Troubleshooting has a
  performance and pen-latency overlay to check your board.
- **Show pages anywhere:** press G, tap the page counter on the dock, or
  use ⋯ → Show pages, in Teach, Prepare and Student view. Big thumbnails
  slide in over the slide without moving it; tap one to jump (pin it to
  keep it open).
- **New pages look like the last one:** + adds a page right after the one
  you are on, with the same colour, pattern, background and branding. Insert
  before or after, a + between thumbnails, and a page menu (right-click or
  press and hold) to duplicate, move or delete. Mark several pages at once
  to delete, copy or move them together.
- **Page design:** looks such as chalkboard, lined notebook, graph paper and
  exam paper; your own background image (fit, fill, stretch, tile, centre,
  dimmed for readable ink); and your school's logo with the school, teacher,
  class and date on every page (or one). The text can fill itself in with
  the lesson title, page number and more. Save it as your default and every
  new lesson starts with it. Shown in Teach, Student view, replay,
  thumbnails and the PDF.
- **Design with AI:** ask your AI (or type /design in the chat) for a
  background or theme; it can set colours, draw a background and place your
  logo, and each change is one undo step.
- **Teach is truly full screen:** F5 or the mode switcher fills the whole
  screen, with no title bar in the desktop app. Esc or the exit button on
  the dock leaves Teach and full screen together.
- **The page is the board:** on slide pages, ink that starts outside the
  page does not draw, ink stops at the page edge, and shapes, text and moved
  items stay on the page. Turn it off in Settings → Pen & ink → Keep ink on
  the page. Infinite pages are never limited.
- **A real duster:** the eraser now rubs out only what it covers and splits
  strokes, like a board duster (Whole strokes is still one tap away). It has
  a duster size, a clear circle shows where it rubs, a finger erases with it
  even after you used a pen, and Clear page asks for a second tap.
- **Palm eraser** also works on boards that report every touch as a dot: a
  palm seen as two touches rubbing back and forth now erases.
- **Select in Teach:** Select & move is on the Teach dock. A finger tap
  picks handwriting more easily, and the selection toolbar can recolour,
  make ink thinner or thicker, make anything smaller or bigger (or drag a
  corner), duplicate, group, turn ink into text and delete, with big
  buttons. Each change is one undo step.
- On a touch board the Teach dock keeps finger-sized buttons.
- **Videos, audio and 3D models in class:** paste a YouTube link on the
  board (or Insert ▾ → Video / YouTube…) and it plays from
  youtube-nocookie.com with start and end times, mute, loop and autoplay.
  Drop an mp4, webm, mp3, m4a, ogg or wav file and it is saved in the lesson,
  so it plays offline. Drop a `.glb` 3D model to turn, zoom and animate it,
  and save camera views that the clicker steps through. In Teach, big
  buttons and Space or K play and pause; you can always write over a paused
  video. Offline, a video shows its poster and says it needs internet; PDFs
  show the poster with the link and a QR code.
- **Trusted web embeds:** PhET, GeoGebra, Desmos, published Google Slides
  and Docs, Wikipedia and Khan Academy links embed live. Other links are not
  embedded; Rupok offers to open them in the browser.
- The Smart Object library has a **Media** tab.
- **Website:** a privacy policy and terms of service at
  [rupok.app/privacy](https://rupok.app/privacy/) and
  [rupok.app/terms](https://rupok.app/terms/).

### For developers

- Shapes picker (proposed, pending RFC; spec "Shape geometry → Shapes
  picker kinds"): `fill` and `dash` inside a shape's `geom`, new box kinds
  `rrect`, `callout`, `brace`, `arrow2`, `carrow` and new `shape` values, in
  `crates/rupok-wasm/src/catalog.rs` and `engine/insert.rs`. Fills are DOM
  items under the ink (`<id>#fill`); dashed outlines are drawn as dash
  pieces. New live ops and MCP tools `add_shape` and `add_table`.
- Brushes and stamps (proposed, pending RFC; spec "Brushes"): an optional
  `brush` key on strokes (`rupok_ink::Brush`, drawn by `ink.wgsl` from the
  stored points only, so wet and dry ink match) and an optional `stamp` key
  on text items. PDF export paints brushes as vector layers. The ink vertex
  grew from 20 to 28 bytes; the common brushes stay on the fast path.
- Offline web app: a hand-written service worker (`apps/board/pwa/sw.js`)
  generated per build by `pwa/plugin.ts`, which also writes `/version.json`
  and `<meta name="rupok-build">`. Update notices in `src/updates/`, the
  shared release lookup in `src/release.ts`, the tour in `src/tour/`. See
  docs/offline.md. The desktop CSP allows `https://api.github.com`.
- Pricing: `/pricing/` and `/bn/pricing/` built from
  `site/pages/pricing-data.mjs` (`billingLive: false`, `cloudLive: false`),
  and an in-app plan panel and upgrade dialog (`src/cloud/billing.ts`) for
  the Rupok Cloud billing API, which stays off until it is launched.
- Donations: `/donate/` and `/bn/donate/` (`site/pages/donate.mjs`), the
  desktop donate card (`src/donate.ts`), the `open_donate_page` Tauri command
  (a fixed URL) and `.github/FUNDING.yml`.
- Slide camera bounds (`engine.rs`): fit to 5 × fit on framed pages, pan
  clamped to the page, pinch overshoot springs back; `set_camera` stays
  unbounded.
- Pen latency: `StrokeBuilder::tip` (wet ink ends at the raw pen point),
  `OneEuroParams::RAW` for smoothing 0, prediction capped at 12 ms, the
  delegated ink trail (`navigator.ink`) in `wetInk.ts`, and the
  pen-to-pixel harness `bench/latency/pen-latency.mjs` with budgets
  (docs/performance.md).
- Board engine: the partial eraser (`engine/duster.rs`, `set_eraser_mode`),
  ink kept on the page (`engine/clip.rs`, `set_clip_ink`) and selection
  editing (`engine/restyle.rs`: `restyle_selection`, `scale_selection`,
  `scale_selection_by`, `scale_cancel`).
- `rupok_core::NewItem` has a `z` (a cut stroke's pieces keep its place)
  and `Edits` has `text_colors`. The file format does not change.
- The desktop main window may set full screen
  (`core:window:allow-set-fullscreen`).
- Page design in the format (proposed, pending RFC; spec "Page design"):
  page keys `background` and `branding`, and `meta.branding`, additive plain
  map values that older readers ignore. `rupok_core`: `PageStyle`,
  `PageBackground`, `Branding`, `Lesson::{set_page_style, set_branding,
  set_page_branding, branding_for, add_page_like, duplicate_pages,
  remove_pages, move_pages, forget_history}`.
- New live ops and MCP tools `set_page_design` and `set_branding` (live or
  on a file); agent SVG is checked (no scripts, external references or
  animation).
- `bench/latency/pen-latency.mjs --lesson FILE.rpk` writes over a given
  lesson's first page.
- Media items: an optional `media` map on `image` items (proposed, pending
  RFC; spec/rupok-format.md "Media items"). Older readers show the poster.
  `rupok_format::media` is the embed allowlist; `rupok_format::model3d`
  builds the 3D viewer object. New MCP tools `add_youtube`, `add_media`,
  `add_3d_model`; live ops `add_media`, `add_model`. The desktop CSP allows
  frames from the trusted sites only. `rupoklib://three/addons/` adds
  `GLTFLoader`.
- Fixed: saving while an item was undone dropped its Smart Object bundle or
  image from memory, so redo brought it back broken.


## v0.2.1 (23 November 2026)

### For teachers

- **Smart Ink:** a small handwritten "+" stays as your ink instead of
  turning into an arrow.
- **Maths:** chemistry formulas such as H₂O and CO₂ come out upright
  (`\mathrm{H}_2\mathrm{O}`), as in a textbook, not in italics.
- **Website:** a better Bangla home page and corrected copy across the
  site.

### For developers

- Dependency updates in one batch (#12); Dependabot now groups updates
  weekly per ecosystem.

## v0.2.0 (23 November 2026)

The second early-alpha release. It brings a home for your lessons, a new
toolbar and header, AI that works with you on the board, and a Mac app.

### For teachers

- **Library.** All your lessons in one place: folders, search, thumbnails,
  recent lessons and templates. Lessons save themselves as you teach.
- **Smart Dock.** A new drawing toolbar you can drag anywhere. It snaps to
  edges and corners, remembers your recent colours, lets you pin the tools
  you use, opens away from your writing hand, and shrinks to a small bubble.
  Ink drawn next to it passes through.
- **New header.** Lesson title, save, share, export and modes in one tidy
  bar at the top.
- **Settings.** One searchable Settings window for appearance, pen and
  touch, the dock, each mode, files, keyboard, voice, AI and more.
- **Palm eraser and gestures.** Rub with the side of your hand or palm to
  erase; two- and three-finger gestures for undo, redo and moving around.
  You can calibrate them for your board.
- **PDF export with handouts.** Export the lesson as slides, or as A4
  handouts with two or three slides per page and ruled lines for notes.
- **Smart shapes.** Hand-drawn shapes snap clean, and Smart Ink turns
  sketches into graphs, flowcharts, logic gates and electric circuits.
- **Maths preview.** Write maths by hand and Rupok shows the typeset
  version above it. One tap turns it into neat maths; one undo brings your
  ink back. Nothing converts on its own.
- **LaTeX in Smart Objects.** Interactive objects can show proper maths.
- **Presets gallery.** Ready-made interactive objects for physics,
  chemistry, maths, ICT and history, with previews in light and dark.
- **AI chat with your own AI.** Chat inside Rupok with your own Claude,
  Codex or OpenCode. It can read the lesson, make Smart Objects and add
  slides.
- **Live AI editing.** Connect an AI agent and watch it edit the open
  lesson while you teach; every change can be undone.
- **Solve this.** Select a problem on the board and the AI writes a
  checked, step-by-step solution in handwriting below it. By default you
  check it first, before the class sees it.
- **Voice input.** Dictate text instead of typing, in the browser or, on
  the desktop, offline.
- **macOS app.** A universal app for Apple silicon and Intel Macs (macOS 11
  or later), with a menu bar, ⌘ shortcuts and `.rpk` files that open with a
  double-click. It is new: please tell us how it works on your Mac.
- **Lesson files AI can read.** Every `.rpk` now carries a plain-language
  summary of the lesson (`README.md`, `content.md`, `content.json`), so
  ChatGPT, Claude and other AI can read a lesson without Rupok.
- **Light and dark website**, a new download page, and a page about the RPK
  format at [rupok.app/rpk](https://rupok.app/rpk/).

**Rupok Cloud is coming soon:** sync between devices and share links that
students open with no account. Until it launches, the "Sign in with
Google" button in Settings and the Library stays switched off, and
everything works on your device without an account.

### Notes

- The installers are not code-signed yet. **Windows:** if SmartScreen says
  "Windows protected your PC", choose **More info**, then **Run anyway**.
  **Mac:** right-click Rupok and choose **Open**, then **Open** again; or
  open **System Settings → Privacy & Security** and choose **Open Anyway**.
- The macOS app and the overlay (drawing over other apps) are beta. The
  overlay on macOS has not been tried on a real Mac yet.

### For developers

- New crate `rupok-live`: the live agent bridge (WebSocket protocol v1)
  shared by the board and `rupok mcp --live`.
- `rupok agent`: an ACP client that relays the in-app chat to Claude Code,
  Codex or OpenCode, with MCP over loopback HTTP.
- `rupok-ink`: maths recognition (`math`) and text + LaTeX to handwriting
  (`write`); Smart Ink recognisers for graphs, diagrams, logic and science.
- `rupok-format`: readable entries (`readable.rs`, spec section "Readable
  entries", pending RFC). The board's autosave refreshes them at most once
  a minute; explicit saves, closing and exports always do.
- Skills: `rupok-live-board` and `read-rpk` (with `read_rpk.py`).
- The macOS build (universal `.dmg`, optional signing and notarisation) and
  WebKit e2e run in CI. The project now uses a CLA (CLA.md) instead of DCO
  sign-off.

## v0.1.0 (23 November 2026)

The first early-alpha release: the board in the browser at
[rupok.app](https://rupok.app) and a desktop app for Windows and Linux.

### For teachers

- Fast GPU pen and highlighter with pressure and palm rejection, shapes,
  eraser, lasso and laser pointer.
- Slides and PDF import: write on every page of a PDF.
- Teach mode (F5): the slide fills the screen with minimal tools.
- Student mode: open any `.rpk` lesson read-only and replay the class.
- Replay any page stroke by stroke, at 1–8× speed.
- Smart Objects: live simulations and quizzes made by your AI, plus 8
  presets (physics, chemistry, maths, ICT, history).
- Selection with handles, group and merge, copy and paste between lessons,
  page thumbnails.
- Desktop app for Windows (`.exe`, `.msi`) and Linux (`.deb`, AppImage),
  unsigned.

### For developers

- Rust core (Loro CRDT, wgpu) compiled natively and to WebAssembly; SolidJS
  board; Tauri 2 desktop shell.
- The `.rpk` package format and Smart Object specs (Apache-2.0), the Object
  SDK and the agent skill pack.
- `rupok` CLI with an MCP server, so Claude Code, Codex and OpenCode can
  build lessons.
