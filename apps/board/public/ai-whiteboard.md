# The AI whiteboard for teachers

> Rupok is a free AI whiteboard for teachers. Say “draw a plant cell” and the magic pen draws it live; select a problem and the AI solves it in handwriting; drop AI-made simulations on your board.

Canonical: https://rupok.app/ai-whiteboard/ · Language: en · Updated: 2026-12-17

Say what you need and the magic pen draws it live in front of the class. Select a problem and the AI solves it on the board in handwriting. Ask for a simulation, a 3D model or a quiz and teach it a minute later. No new panel to buy: Rupok brings AI to the board you already have.

## Magic pen: say it, watch it drawn

New in v0.2.12, and since v0.2.13 with any AI you choose. The AI draws the way a teacher does, one line at a time, so the class watches the picture being built.

1. **Ask.** Say “draw a plant cell”, or pick the Magic pen, drag a box on the page and type or say what you need.
2. **Watch it drawn.** The outline first, then each part, then the labels, live on the board. Diagrams get an illustrator’s brushes; writing stays in your own pen.
3. **Keep it or take it back.** Stop it at any time with the Stop button or Esc. One Undo takes the whole drawing back.

*The magic pen uses your own Claude API key (Settings → AI), billed to your Anthropic account.*

## One AI button for anything you select

Select ink, a shape or a table and tap **AI ▾**.

- **Solve this**: A step-by-step solution, written line by line in handwriting below the problem, with one Undo.
- **Convert to maths**: Handwritten maths becomes typed maths, in its place.
- **Fix this**: A rough sketch or messy writing is redrawn clean, in its place.
- **Visualize, graph, diagram**: Turn a selection into a picture, a graph or a diagram beside it.
- **Your own words**: Typed or spoken: “fill this table with odd numbers” writes into the table’s own cells.
- **Your handwriting style**: AI writing in Print, Joined, Cursive or My handwriting, sized for the back row on a classroom panel.

## From prompt to lesson in a minute

1. **Ask.** “Make a projectile-motion simulation for Class 9 with angle and speed sliders, Earth vs Moon vs Mars.”
2. **It lands on your slide.** Your AI writes a Smart Object: one self-contained HTML file that runs live on the board.
3. **Teach it.** Use it with touch, write on top of it with the pen, and press Next on your clicker to reveal each step.
4. **It’s in the replay.** Students who open the lesson file get the same live object, still working.

## What teachers make with it

These all ship with Rupok as examples. Try them on the [home page](https://rupok.app/#lessons).

- **Physics:** projectile motion, Ohm’s law circuits with moving electrons.
- **Chemistry:** water, methane and benzene in 3D; methane burning at particle level.
- **Maths:** y = a·sin(bx + c) with sliders.

- **ICT:** a binary counter that reveals place values one by one.
- **History:** a timeline of computing, one era per click.
- **Quizzes:** four questions with instant feedback and a score.

## Bring your own AI

- **Any chatbot**: Ask ChatGPT, Claude or Gemini for “a single self-contained HTML file”, then paste it onto the board or drop the .html file in.
- **Agents over MCP**: Claude Code, Codex and OpenCode build whole lessons through Rupok’s MCP server, and check every object before saving it.
- **Claude connector**: Manage lessons from Claude itself, with no install: coming soon with Rupok Cloud.

## Your AI, on the board

Rupok works with your own AI subscription. Nothing is sent to Rupok.

- **Chat inside Rupok** with your own Claude, Codex or OpenCode: pick the model, @mention pages, use /commands, and keep your chat history. In the desktop app there’s no terminal to open.
- **Live edits.** Your AI sees the open page, points at things and edits the board while you teach. Every change can be undone.
- **Handwriting to text.** Handwriting becomes text, and handwritten maths typed maths, through Claude with your own API key.
- **Writing sounds.** Turn them on and the class hears the chalk, the marker and the magic pen write. Off by default.
- **Voice input** in text boxes, the chat and search, in English or Bangla.

## Connect Claude, Codex or OpenCode (MCP)

The `rupok` command-line tool includes an MCP server. Your agent can create lessons, add pages and add validated Smart Objects, but only inside the folder you choose.

```sh
git clone https://github.com/Shaitrish/rupok && cd rupok
cargo install --path crates/rupok-cli      # installs the `rupok` command
claude mcp add rupok -- rupok mcp --workspace ~/Lessons   # Claude Code
```

- **Codex CLI:** in `~/.codex/config.toml`, add `[mcp_servers.rupok]` with `command = "rupok"` and `args = ["mcp", "--workspace", "/home/me/Lessons"]`.
- **OpenCode:** in `opencode.json`, add `"mcp": { "rupok": { "type": "local", "command": ["rupok", "mcp", "--workspace", "/home/me/Lessons"] } }`.
- **Any MCP client:** command `rupok`, arguments `mcp --workspace <folder>`, transport stdio.

Then ask: *“Make me a 6-slide Rupok lesson on binary numbers for Grade 7, with an interactive counter.”* The [agent guide](https://github.com/Shaitrish/rupok/blob/main/skills/AGENTS.md) lists all 12 tools. You need [Rust](https://rustup.rs) to build the CLI today; release builds are coming.

## Safe in a classroom

- **Sandboxed.** Every Smart Object runs in a locked-down frame. It can’t read your files, your other tabs or the rest of the lesson.
- **Offline by default.** Objects can’t reach the internet unless the lesson explicitly allows a specific site.
- **Checked before it lands.** The MCP server validates every object and rejects broken or unsafe ones, so the agent fixes them first.
- **Open spec.** The [Smart Object spec](https://github.com/Shaitrish/rupok/blob/main/spec/smart-object.md) is public (Apache-2.0), so anyone can audit it or build objects.

## Questions people ask

### What is an AI whiteboard?

A whiteboard where AI helps you teach. In Rupok, the magic pen draws diagrams live from your words, an AI menu solves, converts or cleans up whatever you select, and your AI makes interactive Smart Objects (simulations, 3D models, quizzes) that run live on your slide while you teach with the pen.

### What is Rupok’s magic pen?

Say or type what you need, such as “draw a plant cell”, and the AI draws it live on the board: the outline, then each part, then the labels. You can stop it at any time and undo it in one step. It uses your own Claude API key.

### Can the AI solve a maths problem on the board?

Yes. Select the problem and tap **AI ▾ → Solve this**: the solution is written line by line in handwriting below it. **Convert to maths** turns handwritten maths into typed maths in its place.

### Do I need to buy an AI smartboard?

No. Rupok runs on the board you already have, in Chrome, Edge or Safari. The AI is the assistant you already use.

### Which AI works with Rupok?

Any AI that can write an HTML file: ChatGPT, Claude or Gemini (paste the file onto the board). Claude Code, Codex and OpenCode can build whole lessons through Rupok’s MCP server, chat with you inside Rupok, and edit the open board live.

### Does it cost anything?

Rupok is free. You use your own AI: the magic pen and the AI menu use your Claude API key, billed to your Anthropic account, and Smart Objects can come from any AI plan, free ones included. Optional Rupok AI credits are planned for the paid Pro plan.

### Can a Smart Object steal data or go online?

No. Objects run in a sandboxed frame with no access to your files or the rest of the page, and network access is blocked unless the lesson allows a specific site.
