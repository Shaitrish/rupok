<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/rupok-lockup-dark.svg">
    <img src="brand/rupok-lockup.svg" alt="Rupok — The board that understands" height="96">
  </picture>
</p>

<p align="center"><b>The board that understands.</b><br>
An open-source smartboard and online-class board for teachers. Other boards save what you write; Rupok understands it.<br>
Select your writing and ask the AI to solve, fix or draw it. The magic pen draws diagrams live, line by line, in front of the class.</p>

<p align="center"><a href="https://rupok.app"><b>rupok.app</b></a> · works in Chrome, Edge and Safari, installable as an app · desktop app for Windows, macOS and Linux</p>

> **Status: early alpha (v0.2.15).** Use it in the browser at
> [rupok.app](https://rupok.app), or download the desktop apps for Windows,
> macOS and Linux (unsigned for now) from
> [Releases](https://github.com/Shaitrish/rupok/releases/latest) or
> [rupok.app/download](https://rupok.app/download/). What changed is in
> [CHANGELOG.md](CHANGELOG.md); what is done, in progress and open for help
> is in [ROADMAP.md](ROADMAP.md).

---

## For teachers

Rupok is free board software for the classroom smartboard and for online
classes, and a free alternative to paid board apps like Note3.

### It understands what you write

- **Magic pen.** Say or type "draw a plant cell" (or drag a box with the
  Magic pen tool first). The pen draws it live: the outline, then each part,
  then the labels, with an illustrator's brushes and colours. Stop it any
  time; one Undo takes it all back.
- **AI on your selection.** Select anything and tap **AI ▾**: *Solve this*
  (the working is written line by line on the board, in handwriting),
  *Convert to maths* (handwriting becomes typed maths in place), *Fix this*
  (a rough sketch is redrawn clean in place), *Visualize*, *Make a graph*,
  *Make a diagram*, or ask in your own words, typed or spoken.
- **Smart Ink.** Rough shapes, arrows, graphs, flowcharts and logic gates
  snap into clean ones as you draw.
- **AI handwriting.** The AI writes in Print, Joined, Cursive or your own
  handwriting, sized for the back row on a classroom panel and normal size
  on a laptop.
- **Live lessons from your AI.** Ask your own AI agent (Claude, Codex,
  OpenCode…) for "a binary counter for Grade 7" or "a quiz on networking".
  It builds a **Smart Object**: a live, interactive diagram, simulation,
  quiz or game on your slide instead of a static PDF. Write on top of it, and
  step through it with your clicker like slide animations.
- **Smart repeat.** Draw the same mark two or three times on a line or in a
  box (waves, dividers, ticks) and a faint continuation appears; one tap
  fills it in. Off by default.
- **Voice in English and Bangla.** Dictate text, ask the AI, or tell the
  magic pen what to draw.

### Made for the board and for online academies

- **Write naturally.** A GPU ink engine keeps the pen fast and smooth on an
  86-inch panel, a laptop or a pen tablet: palm rejection, pressure,
  chalk, marker and pencil brushes, optional writing sounds. Wipe once with
  the side of your fist or a flat hand to erase, like a duster, even while
  the pen is on.
- **Teach mode.** Fills the whole screen (the Windows taskbar too), with
  big icons you can see from the back of the room and slide thumbnails that
  slide out from either edge.
- **Online academies.** A school's or coaching centre's class panel
  (Course37 first) docks beside the board: quizzes from the slide, pass the
  pen to a student's phone, students follow your slides.
- **Rupok Cloud.** Sign in with Google: 100 MB free for every teacher, and
  share links your students open with no account (live lesson, replay, make
  a copy). Schools and coaching centres can invite their teachers into one
  organisation with shared storage and seats.
- **Your files stay yours.** Lessons are single `.rpk` files in a folder you
  choose, readable by people and any AI (each one carries a Markdown and
  JSON outline; see [the RPK format](https://rupok.app/rpk/) and the
  [`read-rpk` skill](skills/read-rpk/SKILL.md)). Works offline. Every class
  can be replayed stroke by stroke for students who missed it.
- **Safe by design.** Smart Objects run in a locked-down sandbox: no
  network, no access to your files.

### What works today, and what's next

| | Feature |
|---|---|
| ✅ | Fast pen ink with pressure, smoothing, palm rejection, thumb and palm duster |
| ✅ | Pages, slides, PDFs and infinite boards; undo/redo; lasso; text, images and tables |
| ✅ | Board in the browser, plus desktop apps for Windows, macOS and Linux; draw over any app (overlay, beta) |
| ✅ | Library, Smart Dock, Settings, Teach mode, PDF export with handouts, `.rpk` lessons with full class history |
| ✅ | AI agents make lessons and Smart Objects through the Rupok MCP server; one-click "Connect your AI" |
| ✅ | AI chat in the app with your own Claude, Codex or OpenCode, editing the open lesson live |
| ✅ | Smart Ink, Solve this, voice input in English and Bangla |
| ✅ | Rupok Cloud free plan (100 MB, student share links); live classes through a school's class panel, Course37 first |
| ✅ | Magic pen, one AI button for any selection, AI handwriting styles, writing sounds (v0.2.12) |
| ✅ | Magic pen and the AI menu with any AI: Claude, ChatGPT, Gemini, Grok, OpenRouter, Groq, DeepSeek, Mistral or a local model (v0.2.13) |
| ✅ | Hand eraser: one wipe with the side of a fist or a flat hand; a clearer board calibration; Smart repeat (v0.2.13) |
| ✅ | Magic pen and Solve this through the AI assistant you connected (Claude, ChatGPT, Gemini subscription), with no API key; exact graphs; handwritten-style Bangla; Tidy shape (v0.2.14) |
| ✅ | Edit pictures, text and AI-made slides on the board; one Next button for steps and pages; ink that goes with its step; PDF with a page per step (v0.2.15) |
| ✅ | Organisations in Rupok Cloud: invite teachers, roles, seats, shared storage and AI credits, audit log (v0.2.13) |
| 🚧 | Rupok Cloud AI credits, so the magic pen works with no key at all (with paid plans) |
| 🚧 | Self-hosting the whole of Rupok with Docker |
| 📋 | Sync between devices, live broadcast to students, subject tools (ruler, protractor, compass), Bangla interface, Android app |

The full list, with a plan for every item, is in **[ROADMAP.md](ROADMAP.md)**.

### Connect your AI

The magic pen, Solve this and the AI button use your own key for any AI:
Claude, ChatGPT, Gemini, Grok, OpenRouter, Groq, DeepSeek, Mistral, or a
model on your computer with Ollama or LM Studio (Settings → AI → Magic pen).
The key stays on your device. Or pick My AI assistant there to use the Claude,
ChatGPT or Gemini subscription you connected, with no key. Rupok Cloud AI credits, with no key at all,
come with the paid plans.

To let your AI agent build lessons and drive the board:

Use Claude Desktop, Claude Code, Codex or another AI app with MCP? You don't
need to install anything else: the Rupok desktop app (v0.2.7 or newer)
includes the AI bridge.

1. In Rupok, open **Connect AI** and pick your AI app.
2. Press **Copy setup prompt for your AI** and paste it into your AI. It
   checks the bridge, adds Rupok to its settings (showing you each change
   first), and tells you when to restart it.
3. Type the 6-digit code shown on your board when your AI asks for it.

Using Rupok in the browser at [rupok.app](https://rupok.app)? Install the
desktop app once for the bridge; Chrome and Edge ask you to allow the
connection the first time. The step-by-step guide, with fixes for common
problems, is **[docs/connect-your-ai.md](docs/connect-your-ai.md)**.

Then ask your AI: *"Make me a 6-slide Rupok lesson on binary numbers for
Grade 7, with an interactive counter."*

**For developers** (needs [Rust](https://rustup.rs)): the same bridge as a
standalone `rupok` command, for making lesson files without the app.

```sh
git clone https://github.com/shaitrish/rupok && cd rupok
cargo install --path crates/rupok-cli          # installs the `rupok` command
claude mcp add rupok -- rupok mcp --workspace ~/Lessons   # Claude Code
```

For Codex, OpenCode and others, see [`skills/AGENTS.md`](skills/AGENTS.md).
For Claude Code, copy [`skills/rupok-smart-objects`](skills/rupok-smart-objects/)
into `~/.claude/skills/`.

Check any Smart Object by hand:

```sh
rupok validate examples/objects/binary-counter.html --steps 10
```

---

## Support Rupok

Rupok is free and open source, with no ads or tracking, and it stays free
whether or not you donate. Donations pay for signing certificates (so Windows
and macOS stop warning on install), servers, test devices and development
time. **[Donate at rupok.app/donate](https://rupok.app/donate/)** by bKash or
US bank transfer. Starring the repo, sharing Rupok with a teacher, reporting
bugs and translating help just as much.

## For contributors

Rupok is a Rust core compiled natively and to WebAssembly, a SolidJS UI, and
a Tauri 2 desktop shell. Read [AGENTS.md](AGENTS.md) for conventions
(it is written for AI coding agents, but it is the shortest tour for humans
too) and [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow.

### Architecture

```text
 Teacher's AI agent (Claude Code, Codex, OpenCode…)
        │ MCP over stdio
        ▼
 ┌───────────────────────┐          ┌───────────────────────────────────────┐
 │ rupok CLI + MCP      │          │ Board UI: SolidJS (apps/board)        │
 │ crates/rupok-cli        │          │   Smart Object host: sandboxed        │
 └──────────┬────────────┘          │   iframes + SDK (packages/object-sdk) │
            │                       │ Desktop shell: Tauri 2                │
            │                       └───────────────────┬───────────────────┘
            │                                           │ wasm-bindgen
            │                       ┌───────────────────▼───────────────────┐
            │                       │ rupok-wasm: board engine                │
            │                       │ tools, gestures, selection, replay    │
            │                       └──────┬───────────────────────┬────────┘
            ▼                              ▼                       ▼
 ┌───────────────────────┐   ┌───────────────────────┐ ┌───────────────────────┐
 │ rupok-format            │──▶│ rupok-core              │ │ rupok-render            │
 │ .rpk zip, Smart Object│   │ Loro CRDT lesson doc, │ │ wgpu ink: WebGPU,     │
 │ bundles, validation   │   │ undo, merge, timeline │ │ WebGL2, Vulkan, Metal,│
 └───────────────────────┘   └──────────┬────────────┘ │ DX12                  │
                                        ▼              └───────────────────────┘
                             ┌───────────────────────┐
                             │ rupok-ink               │
                             │ filter, pressure,     │
                             │ simplify, point codec │
                             └───────────────────────┘
```

### Repository layout

| Path | What | License |
|---|---|---|
| `crates/rupok-ink` | Ink pipeline and the stroke point codec | AGPL-3.0-or-later |
| `crates/rupok-core` | Lesson document on Loro, spatial scene index | AGPL-3.0-or-later |
| `crates/rupok-format` | `.rpk` package, Smart Object bundles and validator | Apache-2.0 |
| `crates/rupok-render` | GPU ink renderer (wgpu) | AGPL-3.0-or-later |
| `crates/rupok-wasm` | Board engine and wasm-bindgen API | AGPL-3.0-or-later |
| `crates/rupok-live` | Live agent bridge: operations shared by the MCP server and an open board | AGPL-3.0-or-later |
| `crates/rupok-cli` | The `rupok` CLI and MCP server | AGPL-3.0-or-later |
| `bench/` | Performance harness and budgets | AGPL-3.0-or-later |
| `apps/board` | Board UI (Vite + SolidJS), magic pen in `src/magicPen/` | AGPL-3.0-or-later |
| `apps/desktop` | Desktop app (Tauri 2) with the built-in AI bridge | AGPL-3.0-or-later |
| `packages/object-sdk` | Smart Object SDK (`@rupok/object-sdk`) | Apache-2.0 |
| `packages/partner-sdk` | SDK for school and LMS class panels that dock beside the board | Apache-2.0 |
| `spec/` | `.rpk` (Rich Presentation Kit) format and Smart Object specs | Apache-2.0 |
| `skills/` | Skill pack and instructions for AI agents | Apache-2.0 |
| `examples/objects/` | Example Smart Objects (validated in CI) | AGPL-3.0-or-later |
| `docs/roadmap/` | A plan for every planned feature | AGPL-3.0-or-later |
| `DESIGN.md`, `brand/` | Design system and logo | AGPL-3.0-or-later |

### Build and test

The Rust toolchain (1.100, with `rustfmt`, `clippy` and the
`wasm32-unknown-unknown` target) is pinned in `rust-toolchain.toml`; rustup
installs it on first use.

```sh
cargo test --workspace                       # all Rust tests
cargo run -p rupok-bench --release             # performance budgets (add -- --check to fail on a miss)
cargo fmt --all --check && cargo clippy --workspace -- -D warnings
cargo build -p rupok-wasm --target wasm32-unknown-unknown --release
node --test "packages/object-sdk/test/*.test.mjs"   # SDK tests (Node 22+)
```

Run the board UI (needs [Bun](https://bun.sh) or npm, and
`cargo install wasm-bindgen-cli --version 0.2.130`):

```sh
cd apps/board
bun install
bun run wasm      # builds rupok-wasm and generates src/wasm/
bun run dev
```

### Performance

Pen latency is the feature we care about most, so it has its own budgets in
CI (`bench/latency`, `cargo run -p rupok-bench --release -- --check`). The
method, the full numbers and the per-frame design are in
[docs/performance.md](docs/performance.md).

Measured for v0.2.5 on a **development laptop, not a classroom board**
(Ryzen 5 5625U with integrated Radeon graphics, Chrome, a 3840×2160 screen,
a simulated 240 Hz pen, 8 s of handwriting), against v0.2.4:

| While writing | v0.2.4 | v0.2.5 |
|---|---|---|
| Frames per second, median / slowest 5 % | 56.8 / 20.0 | 59.9 / 41.8 |
| Pen to frame submitted, p50 / p95 | 14.1 / 57.6 ms | 10.1 / 20.9 ms |
| Frames that redrew the whole 4K canvas | 100 % | 3.2 % |
| Screen area the compositor redrew per frame | 86.5 % | 14.1 % |
| Ink pixels that change when the pen lifts | 0.00 % | 0.00 % |

Not measured yet: Windows, WebView2 and Intel graphics on a real classroom
panel. If you have a board, Settings → About → Troubleshooting → **Run board
speed test** writes a report you can attach to an issue; see
[docs/board-test.md](docs/board-test.md).

### Good first issues

- Issues labelled
  [`good-first-issue`](https://github.com/shaitrish/rupok/labels/good-first-issue).
- [Known issues](ROADMAP.md#known-issues-good-first-fixes) in ROADMAP.md:
  small, well-specified fixes found while writing the specs.
- Tasks tagged `good-first-issue` inside the plans in
  [`docs/roadmap/`](docs/roadmap/).
- New example Smart Objects for your subject in `examples/objects/`.

### Specs

- [`spec/rupok-format.md`](spec/rupok-format.md): the lesson file format.
- [`spec/smart-object.md`](spec/smart-object.md): Smart Objects, the sandbox
  and the bridge protocol.

Changes to either go through an RFC ([CONTRIBUTING.md](CONTRIBUTING.md#rfcs)).

## License

The app is **AGPL-3.0-or-later** ([LICENSE](LICENSE)). The specs, the
`rupok-format` crate, the Smart Object SDK and the skill pack are
**Apache-2.0**, so anyone can build compatible tools, objects and agents.
[COPYING.md](COPYING.md) explains the split. Your lessons and the Smart
Objects you make are yours.

Rupok is made by [Shaitrish](https://github.com/shaitrish) and contributors.
Please read our [Code of Conduct](CODE_OF_CONDUCT.md) and
[Security policy](SECURITY.md).
