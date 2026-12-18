// Feature and use-case pages, one search intent each (see docs/seo/keywords.md):
//   /smartboard-software/      best / free / open-source smartboard & IWB software
//   /ai-whiteboard/            AI whiteboard for teachers, AI smartboard software, MCP
//   /online-class-whiteboard/  online class whiteboard, whiteboard for online teaching
//   /for-teachers/             digital whiteboard for teachers: plan, teach, replay, share; note-taking
//   /touch-screen-whiteboard/  touch screen whiteboard, interactive flat panel software (+ /bn/ twin in bn.mjs)

const ART_BOARD = `<div class="art board" aria-hidden="true">
            <div class="panel">
              <div class="slide">
                <b>Ohm’s law</b>
                <svg viewBox="0 0 300 120" class="scribble"><path d="M10 90 C 60 20, 110 120, 160 60 S 250 10, 290 50" /></svg>
                <div class="mini-obj"><span class="chip">Live</span><span>V = I × R</span><em>12 V · 4 Ω → 3 A</em></div>
              </div>
            </div>
            <div class="stand"></div>
            <div class="cursor c1"><svg viewBox="0 0 24 24"><path d="M4 2l16 7-7 2.6L10 20z" /></svg><span>Any board</span></div>
          </div>`;

const ART_AI = `<div class="art ai" aria-hidden="true">
            <div class="bubble"><span class="who">You → Claude</span><p>“A projectile simulation for Class 9, with angle and speed sliders.”</p></div>
            <div class="arrow">↓</div>
            <div class="obj-card">
              <div class="obj-head"><span class="chip">Physics · live</span><span class="steps">2 / 4</span></div>
              <svg viewBox="0 0 260 120" class="traj"><path d="M14 110 H246" class="ground" /><path d="M20 108 C 70 0, 150 0, 200 108" class="arc" /><circle cx="110" cy="30" r="6" class="ball" /></svg>
              <div class="obj-foot">range <b>40.8 m</b></div>
            </div>
          </div>`;

const ART_ONLINE = `<div class="art online" aria-hidden="true">
            <div class="call">
              <div class="call-board"><b>y = x²</b><svg viewBox="0 0 200 90" class="scribble"><path d="M10 10 Q 100 160 190 10" /></svg></div>
              <div class="tiles"><span class="t1">R</span><span class="t2">S</span><span class="t3">A</span><span class="t4">+28</span></div>
            </div>
            <div class="rp-mini"><span class="play">▶</span><span class="bar"><i></i></span><span>12:40</span></div>
          </div>`;

const ART_TEACHER = `<div class="art teacher" aria-hidden="true">
            <div class="note sun"><b>Tonight</b><span>Prepare</span></div>
            <div class="note mint"><b>9:00</b><span>Teach</span></div>
            <div class="note coral"><b>After class</b><span>Replay</span></div>
          </div>`;

// ---------------------------------------------------------- smartboard
const smartboard = {
  path: "/smartboard-software/",
  lang: "en",
  updated: "2026-12-17",
  title: "Free Smartboard Software for Teachers and Schools, Any Board | Rupok",
  description:
    "Free, open-core smart board and interactive whiteboard software for any panel, touch screen or projector. Write on PDF slides, draw with an AI magic pen, replay every class. No licence.",
  tag: "Smartboard software",
  h1: "Free smartboard software that works on any board",
  lede: "Rupok turns any interactive flat panel, smart board or projector into a teaching board: fast pen ink on your slides, live interactive lessons, and a replay of every class. Free and open core, with no licence keys and no account.",
  crumbs: [["Smartboard software"]],
  cta: [{ href: "/board/", label: "Open the board, it’s free" }, { href: "/compare/", label: "Compare software", kind: "ghost" }],
  fine: "Runs in Chrome, Edge or Safari on the computer connected to your board.",
  aside: ART_BOARD,
  sections: [
    {
      id: "any-board",
      h2: "Interactive whiteboard software, minus the licence",
      lede: "Most smartboard software is free only on its maker’s own hardware, or keeps the best features for a paid edition. Rupok gives every feature to every board.",
      blocks: [
        { cards: [
          { b: "Any brand", t: "SMART, Promethean, BenQ, ViewSonic, Prestigio or no-name panels, projectors with a pen, laptops and tablets." },
          { b: "Every feature free", t: "No “Plus” or “Professional” edition. Recording, PDF and AI aren’t locked away." },
          { b: "Nothing to install", t: "Open rupok.app/board in Chrome, Edge or Safari. Works on Windows, macOS, Linux and ChromeOS. Prefer an app? There’s a desktop app for Windows, Mac and Linux." },
        ] },
        "Teaching on a touch screen or an interactive flat panel? See [touch screen whiteboard software](/touch-screen-whiteboard/) for finger writing, palm erasing and panel setup.",
      ],
    },
    {
      id: "features",
      band: "mint",
      h2: "Everything a smartboard lesson needs",
      blocks: [
        { cols: [
          [
            { h3: "Write" },
            { ticks: [
              "GPU ink that draws a stroke in about a millisecond and stays smooth with 100,000 strokes.",
              "Pressure, palm rejection, highlighter, laser pointer, eraser and lasso. Rub with your palm to erase; swipe to change slides; tap with two fingers to undo.",
              "Smart shapes, offline: hand-drawn shapes, arrows, graphs, flowcharts, logic gates, number lines and tables snap clean, and letters you are still writing are left alone.",
              "Writing sounds, if you want them: chalk, marker, pencil and the duster, louder when you write faster.",
              "Two layouts. Classic: big buttons in three islands along the bottom, a ☰ menu and a pages bar on the left or right, with two-tone icons you can read from the back of the room. Modern: the Smart Dock you drag anywhere and shrink to a bubble. Keyboard shortcuts on a laptop.",
            ] },
            { h3: "Present" },
            { ticks: [
              "Import a PDF and write on every page. (Using PowerPoint? Save it as PDF first.)",
              "Teach mode keeps the slide fitted to the screen with minimal chrome, down to one small controller in the corner.",
              "Step through slides and live objects with a presentation clicker.",
            ] },
          ],
          [
            { h3: "Bring lessons to life" },
            { ticks: [
              "Smart Objects: live simulations, 3D models and quizzes on the slide. Your AI makes them ([see how](/ai-whiteboard/)).",
              "Write on top of a running simulation with the pen.",
              "Magic pen: say “draw a plant cell” and the AI draws it live, part by part, in front of the class. Select anything and tap **AI** to solve it in handwriting, turn handwritten maths into typed maths, or redraw a rough sketch clean (with your own Claude API key).",
              "Live classes with your school system ([Course37](https://course37.com) today): start a quiz from the slide, pass the pen to a student’s phone, pick a student at random ([more](/online-class-whiteboard/)).",
            ] },
            { h3: "Keep the class" },
            { ticks: [
              "Every stroke is saved with its timing: replay any page at 1–8×.",
              "Save the lesson as one `.rpk` file and share it; students open it at [rupok.app/open](/open/).",
              "Export the lesson as PDF slides, or as handouts with 2 or 3 slides per page and lines for notes.",
              "Keep every lesson in the Library, in folders by subject, course and chapter.",
            ] },
          ],
        ] },
      ],
    },
    {
      id: "open-source",
      h2: "Open-core smartboard software, so it stays free",
      blocks: [
        "Rupok is open core: the app is open source under the AGPL-3.0, and its `.rpk` lesson format is published under Apache-2.0. Only hosted billing and the cloud AI are closed. Nobody can take the free app away, put its features behind a paywall, or lock your lessons into one company’s app. A school can run it on every device forever.",
        "Rupok is made by Shaitrish in Bangladesh, and built in the open on [GitHub](https://github.com/Shaitrish/rupok) with a public roadmap.",
      ],
    },
    {
      id: "schools",
      band: "mint",
      h2: "Free smartboard software for schools",
      lede: "One tool for every room, with nothing to count or renew.",
      blocks: [
        { ticks: [
          "**No licence count.** Put Rupok on every panel, multimedia-classroom PC and teacher laptop. There are no keys, no activation and no per-device price.",
          "**Mixed hardware is fine.** Panels from different years and brands run the same software, so teachers learn one board.",
          "**Lessons move with the teacher.** A lesson is one `.rpk` file: prepare it at home, open it on any classroom board, send it to students.",
          "**Your IT setup stays simple.** A browser link, or the desktop app for Windows, Mac and Linux. Nothing phones home to unlock features.",
          "**For a whole school or platform:** one invoice, white-label, self-hosting and support. Email [rupok@shaitrish.com](mailto:rupok@shaitrish.com).",
        ] },
      ],
    },
    {
      id: "note-software",
      h2: "Note software for your smart board",
      blocks: [
        "Many interactive panels come with a “note” app for writing on the board, such as Prestigio’s Note3 (the updated EasiNote), often licensed per device. Rupok does the same job on any brand: pages that keep everything you write, PDF slides to write on, a pen, highlighter and eraser, and PDF export, free.",
        "Moving from a panel’s own note software? Export your lessons as PDF and drop them in. See [Rupok vs Note3](/compare/note3/) and [all comparisons](/compare/).",
      ],
    },
    {
      id: "setup",
      band: "sun",
      h2: "Set it up on your board in two minutes",
      blocks: [
        { steps: [
          { b: "Open Chrome, Edge or Safari on the board’s computer.", t: "The built-in PC (OPS module) of an interactive flat panel, or the laptop connected to your projector." },
          { b: "Go to rupok.app/board.", t: "Pin it to the taskbar or install it from the browser’s menu so it opens like an app." },
          { b: "Drop in your slides.", t: "Drag a PDF onto the board; every page becomes a slide." },
          { b: "Teach.", t: "Switch to Teach mode, pick up the pen, and press the clicker to move on." },
        ] },
        { note: "Panels running only their built-in Android system vary: Rupok needs a browser with WebGPU or WebGL2. A connected Windows, Linux or ChromeOS computer is the safe choice." },
      ],
    },
    {
      id: "compare",
      h2: "How Rupok compares",
      blocks: [
        { table: {
          hl: "row",
          caption: "Smartboard software for teachers, as of November 2026 (details and sources on each comparison page)",
          head: ["", "Price", "Any brand of board", "AI", "Replay"],
          rows: [
            ["**Rupok**", "yes: Free", "yes: Yes", "yes: AI Smart Objects", "yes: Stroke-by-stroke"],
            ["[SMART Notebook](/compare/smart-notebook/)", "part: Free basic; Plus US$59/yr", "part: Full touch needs Plus", "part: In Lumio (web)", "part: Plus only, no sound"],
            ["[ActivInspire](/compare/activinspire/)", "part: Free Personal; Pro US$1,249", "yes: Yes", "no: None found", "part: Professional only"],
            ["[OpenBoard](/compare/openboard/)", "yes: Free", "yes: Yes", "no: None", "part: Video podcast"],
            ["[Note3](/compare/note3/)", "no: €29 per device", "part: Windows devices", "no: None documented", "no: None documented"],
          ],
        } },
        { cta: [{ href: "/compare/", label: "See the full comparison", kind: "ghost" }] },
      ],
    },
  ],
  faq: [
    { q: "What is the best smartboard software for teachers?", a: "If your school is invested in one brand, its own software (SMART Notebook, ActivInspire) fits that hardware best. If you have mixed boards, want every feature free, or want AI-made interactive lessons and class replay, Rupok is built for that. See the [comparison](/compare/)." },
    { q: "Is Rupok really free?", a: "Yes. The whole app is free and open source, with no paid edition of the software. Rupok is open core: only hosted billing and the cloud AI are closed. A hosted add-on, Rupok Cloud (sync, share links and live classes), is coming with a free plan for every teacher." },
    { q: "Do I need to download smartboard software for my PC?", a: "No download is needed: Rupok runs in Chrome, Edge or Safari. You can install it from the browser menu so it opens in its own window. There is also a desktop app for Windows, Mac and Linux: see [Download](/download/)." },
    { q: "Does it work with SMART, Promethean, BenQ, ViewSonic or Prestigio boards?", a: "Yes. Rupok runs on the computer connected to the board and uses its touch and pen like any browser app, so the brand doesn’t matter." },
    { q: "Is there free smart board software for schools?", a: "Yes. Rupok is free for any number of devices, with every feature, and the app is open source, so a school can run it on every panel and laptop with no licence keys. See [free smartboard software for schools](#schools)." },
    { q: "What note software works on any smartboard?", a: "Rupok works as note software on any smartboard or interactive panel: write on blank pages or PDF slides, keep every page, export to PDF and replay the class. It runs in Chrome, Edge or Safari or as a desktop app, whatever the brand of board." },
    { q: "Does Rupok work offline?", a: "Yes, with the [desktop app](/download/) for Windows, Mac and Linux: drawing, slides, smart shapes, replay and PDF export work without internet (the AI features need it). The web version works offline too: after your first visit to [rupok.app/board](/board/), the board starts without internet, and you can install it as an app." },
    { q: "Can I use my PowerPoint slides?", a: "Save the presentation as a PDF (File → Save As → PDF in PowerPoint), then drop the PDF onto the board. Every slide becomes a page you can write on." },
    { q: "Does Rupok support Bangla?", a: "Yes, for lesson content: Bangla text and fonts work today. A Bangla interface is coming. [বাংলায় পড়ুন](/bn/)." },
  ],
  final: { h2: "Your board, minus the licence.", p: "Open Rupok on your smartboard and write your first line in five seconds.", cta: [{ href: "/board/", label: "Open the board" }] },
};

// ------------------------------------------------------------------ AI
const ai = {
  path: "/ai-whiteboard/",
  lang: "en",
  updated: "2026-12-17",
  title: "AI Whiteboard for Teachers: Magic Pen, Solve This, Live Lessons | Rupok",
  description:
    "Rupok is a free AI whiteboard for teachers. Say “draw a plant cell” and the magic pen draws it live; select a problem and the AI solves it in handwriting; drop AI-made simulations on your board.",
  tag: "AI whiteboard",
  h1: "The AI whiteboard for teachers",
  lede: "Say what you need and the magic pen draws it live in front of the class. Select a problem and the AI solves it on the board in handwriting. Ask for a simulation, a 3D model or a quiz and teach it a minute later. No new panel to buy: Rupok brings AI to the board you already have.",
  crumbs: [["AI whiteboard"]],
  cta: [{ href: "/board/", label: "Open the board" }, { href: "#mcp", label: "Connect your AI", kind: "ghost" }],
  fine: "Works with the AI you already use. No Rupok AI credits needed.",
  aside: ART_AI,
  sections: [
    {
      id: "magic-pen",
      h2: "Magic pen: say it, watch it drawn",
      lede: "New in v0.2.12, and since v0.2.13 with any AI you choose. The AI draws the way a teacher does, one line at a time, so the class watches the picture being built.",
      blocks: [
        { steps: [
          { b: "Ask.", t: "Say “draw a plant cell”, or pick the Magic pen, drag a box on the page and type or say what you need." },
          { b: "Watch it drawn.", t: "The outline first, then each part, then the labels, live on the board. Diagrams get an illustrator’s brushes; writing stays in your own pen." },
          { b: "Keep it or take it back.", t: "Stop it at any time with the Stop button or Esc. One Undo takes the whole drawing back." },
        ] },
        { note: "The magic pen uses your own Claude API key (Settings → AI), billed to your Anthropic account." },
      ],
    },
    {
      id: "ai-menu",
      band: "mint",
      h2: "One AI button for anything you select",
      lede: "Select ink, a shape or a table and tap **AI ▾**.",
      blocks: [
        { cards: [
          { b: "Solve this", t: "A step-by-step solution, written line by line in handwriting below the problem, with one Undo." },
          { b: "Convert to maths", t: "Handwritten maths becomes typed maths, in its place." },
          { b: "Fix this", t: "A rough sketch or messy writing is redrawn clean, in its place." },
          { b: "Visualize, graph, diagram", t: "Turn a selection into a picture, a graph or a diagram beside it." },
          { b: "Your own words", t: "Typed or spoken: “fill this table with odd numbers” writes into the table’s own cells." },
          { b: "Your handwriting style", t: "AI writing in Print, Joined, Cursive or My handwriting, sized for the back row on a classroom panel." },
        ] },
      ],
    },
    {
      id: "how",
      h2: "From prompt to lesson in a minute",
      blocks: [
        { steps: [
          { b: "Ask.", t: "“Make a projectile-motion simulation for Class 9 with angle and speed sliders, Earth vs Moon vs Mars.”" },
          { b: "It lands on your slide.", t: "Your AI writes a Smart Object: one self-contained HTML file that runs live on the board." },
          { b: "Teach it.", t: "Use it with touch, write on top of it with the pen, and press Next on your clicker to reveal each step." },
          { b: "It’s in the replay.", t: "Students who open the lesson file get the same live object, still working." },
        ] },
      ],
    },
    {
      id: "examples",
      band: "mint",
      h2: "What teachers make with it",
      lede: "These all ship with Rupok as examples. Try them on the [home page](/#lessons).",
      blocks: [
        { cols: [
          [{ ticks: ["**Physics:** projectile motion, Ohm’s law circuits with moving electrons.", "**Chemistry:** water, methane and benzene in 3D; methane burning at particle level.", "**Maths:** y = a·sin(bx + c) with sliders."] }],
          [{ ticks: ["**ICT:** a binary counter that reveals place values one by one.", "**History:** a timeline of computing, one era per click.", "**Quizzes:** four questions with instant feedback and a score."] }],
        ] },
      ],
    },
    {
      id: "any-ai",
      h2: "Bring your own AI",
      blocks: [
        { cards: [
          { b: "Any chatbot", t: "Ask ChatGPT, Claude or Gemini for “a single self-contained HTML file”, then paste it onto the board or drop the .html file in." },
          { b: "Agents over MCP", t: "Claude Code, Codex and OpenCode build whole lessons through Rupok’s MCP server, and check every object before saving it." },
          { b: "Claude connector", t: "Manage lessons from Claude itself, with no install: coming soon with Rupok Cloud." },
        ] },
      ],
    },
    {
      id: "on-board",
      band: "mint",
      h2: "Your AI, on the board",
      lede: "Rupok works with your own AI subscription. Nothing is sent to Rupok.",
      blocks: [
        { ticks: [
          "**Chat inside Rupok** with your own Claude, Codex or OpenCode: pick the model, @mention pages, use /commands, and keep your chat history. In the desktop app there’s no terminal to open.",
          "**Live edits.** Your AI sees the open page, points at things and edits the board while you teach. Every change can be undone.",
          "**Handwriting to text.** Handwriting becomes text, and handwritten maths typed maths, through Claude with your own API key.",
          "**Writing sounds.** Turn them on and the class hears the chalk, the marker and the magic pen write. Off by default.",
          "**Voice input** in text boxes, the chat and search, in English or Bangla.",
        ] },
      ],
    },
    {
      id: "mcp",
      band: "sun",
      h2: "Connect Claude, Codex or OpenCode (MCP)",
      lede: "The `rupok` command-line tool includes an MCP server. Your agent can create lessons, add pages and add validated Smart Objects, but only inside the folder you choose.",
      blocks: [
        { code: "git clone https://github.com/Shaitrish/rupok && cd rupok\ncargo install --path crates/rupok-cli      # installs the `rupok` command\nclaude mcp add rupok -- rupok mcp --workspace ~/Lessons   # Claude Code" },
        { ul: [
          "**Codex CLI:** in `~/.codex/config.toml`, add `[mcp_servers.rupok]` with `command = \"rupok\"` and `args = [\"mcp\", \"--workspace\", \"/home/me/Lessons\"]`.",
          "**OpenCode:** in `opencode.json`, add `\"mcp\": { \"rupok\": { \"type\": \"local\", \"command\": [\"rupok\", \"mcp\", \"--workspace\", \"/home/me/Lessons\"] } }`.",
          "**Any MCP client:** command `rupok`, arguments `mcp --workspace <folder>`, transport stdio.",
        ] },
        "Then ask: *“Make me a 6-slide Rupok lesson on binary numbers for Grade 7, with an interactive counter.”* The [agent guide](https://github.com/Shaitrish/rupok/blob/main/skills/AGENTS.md) lists all 12 tools. You need [Rust](https://rustup.rs) to build the CLI today; release builds are coming.",
      ],
    },
    {
      id: "safe",
      h2: "Safe in a classroom",
      blocks: [
        { ticks: [
          "**Sandboxed.** Every Smart Object runs in a locked-down frame. It can’t read your files, your other tabs or the rest of the lesson.",
          "**Offline by default.** Objects can’t reach the internet unless the lesson explicitly allows a specific site.",
          "**Checked before it lands.** The MCP server validates every object and rejects broken or unsafe ones, so the agent fixes them first.",
          "**Open spec.** The [Smart Object spec](https://github.com/Shaitrish/rupok/blob/main/spec/smart-object.md) is public (Apache-2.0), so anyone can audit it or build objects.",
        ] },
      ],
    },
  ],
  faq: [
    { q: "What is an AI whiteboard?", a: "A whiteboard where AI helps you teach. In Rupok, the magic pen draws diagrams live from your words, an AI menu solves, converts or cleans up whatever you select, and your AI makes interactive Smart Objects (simulations, 3D models, quizzes) that run live on your slide while you teach with the pen." },
    { q: "What is Rupok’s magic pen?", a: "Say or type what you need, such as “draw a plant cell”, and the AI draws it live on the board: the outline, then each part, then the labels. You can stop it at any time and undo it in one step. It uses your own Claude API key." },
    { q: "Can the AI solve a maths problem on the board?", a: "Yes. Select the problem and tap **AI ▾ → Solve this**: the solution is written line by line in handwriting below it. **Convert to maths** turns handwritten maths into typed maths in its place." },
    { q: "Do I need to buy an AI smartboard?", a: "No. Rupok runs on the board you already have, in Chrome, Edge or Safari. The AI is the assistant you already use." },
    { q: "Which AI works with Rupok?", a: "Any AI that can write an HTML file: ChatGPT, Claude or Gemini (paste the file onto the board). Claude Code, Codex and OpenCode can build whole lessons through Rupok’s MCP server, chat with you inside Rupok, and edit the open board live." },
    { q: "Does it cost anything?", a: "Rupok is free. You use your own AI: the magic pen and the AI menu use your Claude API key, billed to your Anthropic account, and Smart Objects can come from any AI plan, free ones included. Optional Rupok AI credits are planned for the paid Pro plan." },
    { q: "Can a Smart Object steal data or go online?", a: "No. Objects run in a sandboxed frame with no access to your files or the rest of the page, and network access is blocked unless the lesson allows a specific site." },
  ],
  final: { h2: "Ask for a lesson. Teach it a minute later.", p: "Open the board, paste in what your AI made, and pick up the pen.", cta: [{ href: "/board/", label: "Open the board" }] },
};

// ------------------------------------------------------------- online
const online = {
  path: "/online-class-whiteboard/",
  lang: "en",
  title: "Online Class Whiteboard: Free Whiteboard for Online Teaching | Rupok",
  description:
    "Teach online classes on Zoom, Google Meet or Teams with a free whiteboard: write on slides with a pen tablet, add live AI activities, then send students a replay they open in the browser.",
  tag: "Online classes",
  h1: "A whiteboard for online classes that students can replay",
  lede: "Share Rupok in Zoom, Google Meet or Teams and teach with a pen tablet, a touchscreen or a mouse. After class, send one small file to the class group: students replay every stroke in their browser, with the live activities still working.",
  crumbs: [["Online class whiteboard"]],
  cta: [{ href: "/board/", label: "Open the board" }, { href: "#setup", label: "How to set it up", kind: "ghost" }],
  fine: "Free. No account for you or your students.",
  aside: ART_ONLINE,
  sections: [
    {
      id: "setup",
      h2: "Set up your online class in three minutes",
      blocks: [
        { steps: [
          { b: "Open the board.", t: "Go to [rupok.app/board](/board/) in Chrome, Edge or Safari and drop in your PDF slides." },
          { b: "Share the window.", t: "In Zoom, Meet or Teams, share the Rupok tab or window. Teach mode keeps the slide fitted with minimal chrome." },
          { b: "Teach with a pen.", t: "A pen tablet (Wacom, XP-Pen, Huion), a pen-enabled laptop or an Android tablet with a stylus gives you pressure-sensitive ink. A touchscreen or a mouse works too." },
          { b: "Send the replay.", t: "Save the lesson as a `.rpk` file and post it in the class WhatsApp group, Google Classroom or email." },
        ] },
      ],
    },
    {
      id: "replay",
      band: "mint",
      split: true,
      h2: "A replay instead of a recording",
      copy: [
        "A screen recording is a heavy video your students have to download. Rupok saves your strokes, not pixels, so the lesson file is usually much smaller than a video of the same class.",
        "Students open it at [rupok.app/open](/open/), press play and watch the class unfold at 1–8× speed. They can pause, zoom in on a diagram, and use the simulations themselves.",
      ],
      blocks: [
        { cards: [
          { b: "Small files", t: "Strokes, not video, so it works on mobile data." },
          { b: "Still interactive", t: "Simulations and quizzes keep working in the replay." },
          { b: "No account", t: "Students just open the file in their browser." },
        ] },
      ],
    },
    {
      id: "tips",
      h2: "Tips for teaching online with a digital whiteboard",
      blocks: [
        { ticks: [
          "**Use a pen.** Even a cheap pen tablet makes handwriting and diagrams far clearer than a mouse.",
          "**Share one window, not your whole screen,** so notifications stay private.",
          "**Use the laser pointer** to show where you are without leaving marks.",
          "**Prepare live objects in advance:** ask your AI for the simulation the night before, so class time is for teaching.",
          "**Draw live with the magic pen:** say “draw the water cycle” and students watch it drawn part by part on the shared screen. On a laptop, AI writing keeps a normal size.",
          "**Keep slides simple:** big text survives video compression on slow connections.",
        ] },
      ],
    },
    {
      id: "live",
      band: "sun",
      h2: "Live classes with your school system",
      blocks: [
        "If your school or coaching centre runs its classes on [Course37](https://course37.com), its class panel docks beside the board. Start a quiz from a slide and see the results and the first three answers on the board, pass the pen to a student who writes on their phone, pick a student at random, and keep the comments and raised hands in view. Students watch your YouTube or Facebook Live video with your slides beside it, sharp at any zoom, and get a class notes link afterwards: view it, copy it, or download a PDF.",
        "Other school systems can connect through the open [partner panel spec](https://github.com/Shaitrish/rupok/blob/main/spec/partner-panel.md). Live classes without a school system, from a plain Rupok link, are coming with Rupok Cloud.",
      ],
    },
  ],
  faq: [
    { q: "What is the best whiteboard for online teaching?", a: "One you can write on comfortably with a pen, that shares cleanly over video, and that leaves students something to review. Rupok does all three for free, and adds live AI-made activities and a replay file." },
    { q: "Does Rupok work with Zoom, Google Meet and Microsoft Teams?", a: "Yes. Share the Rupok tab or window like any other app. Nothing needs to be installed in the meeting." },
    { q: "Do I need a pen tablet?", a: "No, but it helps a lot. Rupok supports pen pressure from pen tablets and pen-enabled screens in Chrome, Edge or Safari; touch and mouse work too." },
    { q: "How do students watch the class later?", a: "Send them the `.rpk` lesson file. They open it at rupok.app/open on a phone or computer and press play. No account is needed. With a connected school system such as Course37, they get a class notes link instead." },
    { q: "Can students answer quizzes or write on my board during an online class?", a: "Yes, when your classes run on a school system that connects to Rupok, such as [Course37](https://course37.com). Quizzes start from your slides and the answers come from students’ phones; you can pass the pen to one student at a time and take it back with one tap." },
    { q: "Is Rupok a digital whiteboard or an interactive whiteboard?", a: "Both: a digital whiteboard you can use on a laptop for online classes, and interactive whiteboard software for a [smartboard](/smartboard-software/) or [touch screen](/touch-screen-whiteboard/) in a classroom." },
  ],
  final: { h2: "Teach online with a pen tonight.", p: "Free, in your browser, with nothing for students to install.", cta: [{ href: "/board/", label: "Open the board" }] },
};

// ----------------------------------------------------------- teachers
const teachers = {
  path: "/for-teachers/",
  lang: "en",
  updated: "2026-12-17",
  title: "Digital Whiteboard for Teachers: Notes, Lessons and Replay | Rupok",
  description:
    "Rupok is a free digital whiteboard and note-taking app for teachers: prepare lessons the night before, teach on the smartboard, and share a replay with students. Open core, with Bangla text.",
  tag: "Digital whiteboard for teachers",
  h1: "Plan it, teach it, replay it",
  lede: "Rupok follows a teacher’s day. Prepare slides and live activities at home, teach on the classroom board, and send students the class, stroke by stroke, so nothing you write is wiped away.",
  crumbs: [["For teachers"]],
  cta: [{ href: "/board/", label: "Open the board" }, { href: "/open/", label: "How students open lessons", kind: "ghost" }],
  fine: "Free and open core. No account.",
  aside: ART_TEACHER,
  sections: [
    {
      id: "day",
      h2: "A teaching day with Rupok",
      blocks: [
        { cols: [
          [
            { h3: "The night before: Prepare" },
            "Drop in your PDF slides, add text and images, and ask your AI for the interactive parts: a circuit, a titration, a quiz. Prepare mode has the full toolbar and page list.",
            { h3: "In class: Teach" },
            "Teach mode keeps the slide fitted to the board and the chrome out of the way. Write with the pen, use the live objects with touch, press the clicker to move on. Teaching a live class through your school system? Start the quiz from the slide and pass the pen to a student’s phone.",
          ],
          [
            { h3: "After class: Share" },
            "Save the lesson as one `.rpk` file and post it in the class group. Students open it at [rupok.app/open](/open/) in Student mode: read-only, with replay. With a connected school system, students get a class notes link instead.",
            { h3: "Next year: Reuse" },
            "Open last year’s lesson, replay how you explained it, and build on it. Your lessons are files you own, in an open format.",
          ],
        ] },
      ],
    },
    {
      id: "notes",
      band: "mint",
      h2: "Notes that don’t get wiped",
      blocks: [
        "On a chalkboard, the best explanation of the year is gone by the next period. In Rupok every page is kept, and every stroke is stored with its timing, so a page can be replayed exactly as you wrote it.",
        { cards: [
          { b: "Every page kept", t: "Add as many pages as the class needs; reorder and duplicate them." },
          { b: "Replay at 1–8×", t: "Students who missed class watch it unfold in order." },
          { b: "PDF and handouts", t: "Print the slides with your ink, or handouts with lines for notes." },
        ] },
      ],
    },
    {
      id: "subjects",
      h2: "For every subject",
      blocks: [
        { cols: [
          [{ ticks: ["**Maths:** graphs with sliders, step-by-step working revealed with the clicker.", "**Physics and chemistry:** simulations and 3D molecules you can write on.", "**ICT:** binary, networks and logic, made interactive."] }],
          [{ ticks: ["**Languages:** Bangla and English text side by side on the same slide.", "**History and geography:** timelines and maps, one step per click.", "**Any subject:** quizzes with instant feedback."] }],
        ] },
      ],
    },
    {
      id: "bangladesh",
      band: "sun",
      h2: "Made in Bangladesh, for every classroom",
      blocks: [
        "Rupok is made by Shaitrish in Bangladesh. Bangla text and fonts work in lessons today, voice typing works in Bangla, and a full Bangla interface is coming. It runs on the multimedia-classroom PCs and interactive panels schools already have. [বাংলায় পড়ুন →](/bn/)",
      ],
    },
  ],
  faq: [
    { q: "What is the best digital whiteboard for teachers?", a: "One that follows your whole day: preparing at home, teaching at the board, and leaving students something to review. Rupok is a free digital whiteboard that does all three, on a smartboard, a touch screen, a laptop or in an online class. See [how it compares](/compare/)." },
    { q: "Is Rupok a note-taking app for teachers?", a: "It’s a whiteboard first, made for presenting at the board, but it keeps everything: pages, ink, live objects and the timing of every stroke. Many teachers use it as their teaching notebook." },
    { q: "Can students edit my lesson?", a: "No. Students open lessons in Student mode, which is read-only. They can replay it, use the live objects, and save their own copy to their Library." },
    { q: "Where are my lessons saved?", a: "On your device, in the Library: folders by subject, course and chapter. In the browser they’re kept in browser storage (or a folder you pick in Chrome or Edge); in the desktop app they’re plain `.rpk` files in a real folder, which Google Drive or OneDrive can sync. Cloud sync is coming with Rupok Cloud." },
    { q: "Does it work on a laptop without a smartboard?", a: "Yes. Use a mouse, touchscreen or pen tablet, and present through a projector or in an online class." },
  ],
  final: { h2: "The board that understands.", p: "Open the board and write your first line in five seconds.", cta: [{ href: "/board/", label: "Open the board" }] },
};

// -------------------------------------------------------- touch screen
const touch = {
  path: "/touch-screen-whiteboard/",
  lang: "en",
  alt: { bn: "/bn/touch-screen-whiteboard/" },
  updated: "2026-12-17",
  title: "Touch Screen Whiteboard Software for Interactive Panels | Rupok",
  description:
    "Free whiteboard software for touch screens and interactive flat panels. Write with a finger or a pen, wipe with your palm like a duster, big buttons for the classroom. Any brand of panel.",
  tag: "Touch screens and panels",
  h1: "Whiteboard software made for touch screens",
  lede: "Rupok is a free whiteboard for interactive flat panels, touch-screen boards, touch monitors and laptops. Write with your finger or the pen, wipe with your palm to erase, and change slides with a swipe. It runs on the panel’s own PC or the computer connected to it, whatever the brand.",
  crumbs: [["Touch screen whiteboard"]],
  cta: [{ href: "/board/", label: "Open the board on your panel" }, { href: "#setup", label: "Set up a panel", kind: "ghost" }],
  fine: "Free. Chrome, Edge or Safari, or the desktop app for Windows, Mac and Linux.",
  aside: ART_BOARD,
  sections: [
    {
      id: "touch",
      h2: "Your hand is the tool",
      blocks: [
        { ticks: [
          "**A finger writes like the pen.** While you write with the pen, touches only move the board, so your resting hand leaves no marks.",
          "**Wipe to erase.** Press your palm, your bunched fingers or a closed fist on the board and wipe, like a duster. It erases as wide as your hand, and one wipe is one Undo.",
          "**Taps and swipes you choose.** A two- or three-finger tap can undo, redo, change slide, fit the slide or switch pen and eraser; a swipe changes slides.",
          "**No accidental zoom.** Pinch zooms only with the Hand tool, so a thumb or palm on the board never zooms it while you write or erase.",
          "**Calibrated for your board.** Settings → Touch & gestures → Calibrate my board, with a small moving picture beside each gesture showing what it does.",
        ] },
      ],
    },
    {
      id: "classroom",
      band: "mint",
      h2: "Sized for the classroom, not the desk",
      blocks: [
        { cards: [
          { b: "Big buttons", t: "The Classic layout puts big buttons in three islands along the bottom, with two-tone icons you can read from the back of the room. Move the toolbar to the top to write at the bottom." },
          { b: "Knows the screen size", t: "Rupok works out how big your screen is. On a classroom panel the AI writes big enough for the back row; on a laptop it keeps a normal size." },
          { b: "Ready in a minute", t: "Touch screens get a short first-run setup; laptops none." },
        ] },
      ],
    },
    {
      id: "setup",
      h2: "Interactive flat panel software, on any brand",
      lede: "SMART, Promethean, BenQ, ViewSonic, Prestigio or an unbranded panel: Rupok uses the panel’s touch and pen like any browser app.",
      blocks: [
        { steps: [
          { b: "Use the panel’s PC.", t: "Switch the panel to its built-in PC (OPS module) or to the laptop plugged into it." },
          { b: "Open the board.", t: "Go to [rupok.app/board](/board/) in Chrome, Edge or Safari, or [download the desktop app](/download/) for Windows, Mac or Linux." },
          { b: "Run the first-run setup.", t: "Pick how your finger and pen should behave, and calibrate if the palm eraser misfires." },
          { b: "Teach.", t: "Drop in a PDF, switch to Teach mode and pick up the pen." },
        ] },
        { note: "Panels running only their built-in Android system vary by model: Rupok needs a browser with WebGPU or WebGL2. A Windows, Linux or ChromeOS PC is the safe choice." },
      ],
    },
    {
      id: "ai",
      band: "sun",
      h2: "AI on the panel",
      blocks: [
        "Say “draw a plant cell” and the magic pen draws it live on the panel, part by part. Select a problem and tap **AI** to solve it in handwriting, or a rough sketch to redraw it clean. With your own Claude API key. [More about the AI whiteboard](/ai-whiteboard/).",
      ],
    },
  ],
  faq: [
    { q: "What is the best whiteboard software for a touch screen?", a: "One built for fingers and palms, not a mouse: big buttons, finger writing, palm erasing, and gestures that don’t zoom by accident. Rupok is free and does all of that on any touch screen or interactive panel." },
    { q: "Can I write with my finger?", a: "Yes. A finger writes like the pen. If you prefer to write only with the pen, set Settings → Touch & gestures → Finger touches to Pan & zoom." },
    { q: "How do I erase without picking the eraser?", a: "Wipe the board with your palm, bunched fingers or a closed fist, like a duster. Lift your hand and you are back on the pen." },
    { q: "Does Rupok run on the panel’s built-in Android?", a: "It depends on the model: Rupok needs a browser with WebGPU or WebGL2. On the panel’s Windows PC module or a connected computer it works on any brand." },
    { q: "Does it work on a touch-screen laptop or monitor?", a: "Yes. Any touch screen that Chrome, Edge or Safari can use works, and the desktop app runs on Windows, Mac and Linux." },
    { q: "Is it free?", a: "Yes. Every feature, on every panel, with no licence keys. See [free smartboard software](/smartboard-software/)." },
  ],
  final: { h2: "Put your hand on the board.", p: "Open Rupok on your panel and write your first line in five seconds.", cta: [{ href: "/board/", label: "Open the board" }] },
};

export const FEATURES = [smartboard, ai, online, teachers, touch];
