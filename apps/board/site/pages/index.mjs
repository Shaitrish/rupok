// Every page the site builder knows. Order = order in llms-full.txt.
import { BN } from "./bn.mjs";
import { COMPARE } from "./compare.mjs";
import { FEATURES } from "./features.mjs";
import { OPEN } from "./open.mjs";
import { RPK } from "./rpk.mjs";
import { DOWNLOAD } from "./download.mjs";
import { LEGAL } from "./legal.mjs";
import { PRICING } from "./pricing.mjs";
import { DONATE } from "./donate.mjs";

/** The home page. Its HTML is hand-written in index.html; the builder only
 * injects the FAQ and JSON-LD below (between <!-- site:… --> markers) and
 * writes /index.md. Keep `faq` in step with what the page says. */
export const HOME = {
  path: "/",
  lang: "en",
  alt: { bn: "/bn/" },
  html: false,
  updated: "2026-12-17",
  title: "Rupok — Smartboard & AI Whiteboard for Teachers, Free to Start",
  description:
    "Rupok is smartboard and whiteboard software for teachers. Write on your slides with fast GPU ink, drop in live lessons your AI made, and replay every class. Works on any board. Create a free account to start.",
  h1: "Rupok: teach with ink that comes alive",
  lede: "Rupok is smartboard and whiteboard software for teachers. Write on your slides, drop in live lessons your AI made, run live classes with quizzes and a pen you can pass to a student, and replay every class, stroke by stroke. It runs in Chrome, Edge or Safari on any smartboard, interactive panel, laptop or tablet. [Create a free account](https://rupok.app/api/v1/auth/google/start?return_to=%2Fboard%2F) or open it at [rupok.app/board](/board/).",
  sections: [
    {
      h2: "Draw: a pen that keeps up with you",
      blocks: ["GPU ink draws a stroke in under a millisecond, even two hours and thousands of strokes into a class. Pressure, palm rejection, highlighter, shapes and a laser pointer, on an 86-inch panel or a laptop."],
    },
    {
      h2: "Magic pen: say it, watch it drawn",
      blocks: ["Say “draw a plant cell”, or drag a box on the page and type what you need. The magic pen draws it live in front of the class: the outline first, then each part, then the labels. Select anything you wrote and tap AI to solve it, turn handwritten maths into typed maths, redraw a rough sketch clean in its place, or fill in a table. Writing stays in your own pen, in print, joined or cursive; turn on writing sounds and the class hears the chalk. Works with your own Claude API key. See [the AI whiteboard](/ai-whiteboard/)."],
    },
    {
      h2: "Classic layout: feels like the board you already know",
      blocks: ["Big buttons in three islands along the bottom, a ☰ menu, a pages bar on the left or right, and floating pen and shape panels, with two-tone icons drawn to be read from the back of the room. Move the toolbar to the top to write at the bottom; in Teach it can shrink to one small controller. The Modern layout is one switch away in Settings. On a touch screen or interactive panel, see [touch screen whiteboard](/touch-screen-whiteboard/)."],
    },
    {
      h2: "AI lessons: ask for a lesson, teach it a minute later",
      blocks: ["Connect the AI you already use (Claude, Codex, OpenCode) and ask for a simulation, a 3D model or a quiz. It lands on your slide as a live Smart Object you can write on and step through with your clicker. See [the AI whiteboard](/ai-whiteboard/)."],
    },
    {
      h2: "Live class: run the whole class from the board",
      blocks: [
        "Your school’s class panel docks beside the board, so the quiz, the comments and the students are where you teach.",
        { ul: [
          "**Quiz from the slide:** the questions live on your slides. Start one with a tap; the results and the first three to answer show on the board.",
          "**Pass the pen:** give the pen to any student. They write on their phone, the ink lands on your board in their colour, and you take it back with one tap.",
          "**Pick a student:** a name spinner on the board lands on someone at random.",
          "**Comments, raised hands and viewer count** in the panel; read a comment aloud or put it on the board.",
          "**Students follow along:** your slides and ink appear on their phones as you teach, view-only, beside the YouTube or Facebook Live video.",
          "**Class notes, not PDFs:** after class, one link to the live lesson. Students view it, copy it to their own Rupok or download a PDF; you can update it any time.",
          "**Your AI does the prep:** ask Claude to schedule the class, make the slides with a quiz, set the class options, and build tomorrow’s exam from today’s slides and results.",
        ] },
        "Live classes work with [Course37](https://course37.com) today. Want your school system or ed-tech platform connected? Email [rupok@shaitrish.com](mailto:rupok@shaitrish.com).",
      ],
    },
    {
      h2: "Replay: every class, on replay",
      blocks: ["Every stroke is saved with its timing. Students who missed the class open the lesson and watch it unfold exactly as it was taught, objects, ink and all."],
    },
    {
      h2: "Students: open the lesson, replay the class",
      blocks: ["Got a class notes link or an [.rpk file (Rich Presentation Kit)](/rpk/) from your teacher? Open it at [rupok.app/open](/open/): no account, no download, with every live object still working."],
    },
    {
      h2: "Pricing: start free, grow when you need to",
      blocks: [
        "A free account gets you the whole app and 100 MB of Rupok Cloud. Paid plans add storage, student links, history and hosted AI. See [all plans and prices](/pricing/).",
        { ul: [
          "**Free (৳0):** the full app and every feature, your own AI, and Rupok Cloud: 100 MB, 10 student links, 30 days of history.",
          "**Pro (coming soon, ৳299 or $7 a month):** 5 GB, unlimited student links, full history, 150 Rupok AI credits a month, priority support.",
          "**Coaching centre & online platform (coming soon):** 5 teachers, 10 GB each, from ৳1,199 or $29 a month.",
          "**Enterprise:** schools, universities and online ed-tech platforms: one invoice, white-label, self-hosting and SLA support. Email [rupok@shaitrish.com](mailto:rupok@shaitrish.com).",
        ] },
      ],
    },
    {
      h2: "More",
      blocks: [{ links: [
        { href: "/smartboard-software/", b: "Smartboard software", t: "Free software for any interactive panel or smart board." },
        { href: "/touch-screen-whiteboard/", b: "Touch screen whiteboard", t: "Finger writing and palm erasing on any interactive panel." },
        { href: "/online-class-whiteboard/", b: "Online class whiteboard", t: "Teach on Zoom, Meet or Teams; send a replay." },
        { href: "/for-teachers/", b: "For teachers", t: "Plan, teach, replay, share." },
        { href: "/compare/", b: "Compare", t: "Rupok vs Note3, SMART Notebook, OpenBoard, Jamboard and more." },
        { href: "/bn/", b: "বাংলা", t: "Rupok: শিক্ষকদের জন্য ফ্রি স্মার্ট বোর্ড সফটওয়্যার।" },
      ] }],
    },
  ],
  faqTitle: "Questions teachers ask",
  faq: [
    { q: "Is Rupok really free?", a: "Yes. The whole app is free, with every feature, on every device. A free account adds 100 MB of Rupok Cloud for sync and student links; paid plans add more. See [pricing](/pricing/)." },
    { q: "Does it work with my smartboard or interactive panel?", a: "Yes, with any brand: SMART, Promethean, BenQ, ViewSonic, Prestigio and others. Rupok runs in Chrome, Edge or Safari on the computer connected to the board, and uses its touch and pen like any browser app: a finger writes, a palm wipes like a duster. See [touch screen whiteboard](/touch-screen-whiteboard/)." },
    { q: "Do I need to install anything?", a: "No. Open [rupok.app/board](/board/) in Chrome, Edge or Safari. You can install it from the browser menu so it opens in its own window. There is also a desktop app for Windows, Mac and Linux: see [Download](/download/)." },
    { q: "What can the AI do on the board?", a: "Say “draw a plant cell” and the magic pen draws it live, part by part. Select anything and tap **AI ▾**: Solve this writes a step-by-step solution in handwriting, Convert to maths turns handwritten maths into typed maths, and Fix this redraws a rough sketch clean in its place. These use your own Claude API key. [More about the AI whiteboard](/ai-whiteboard/)." },
    { q: "How does the AI part work?", a: "Ask the AI you already use for a simulation, 3D model or quiz as a single HTML file, and paste it onto the board. Or chat with your own Claude, Codex or OpenCode inside Rupok: it can build whole lessons, edit the open board live, and write step-by-step solutions in handwriting. [More about the AI whiteboard](/ai-whiteboard/)." },
    { q: "Can I run a live class with Rupok?", a: "Yes, with a school system that connects to Rupok; [Course37](https://course37.com) does today. Its class panel docks beside the board: start a quiz from a slide and see the results and the fastest answers, pass the pen to a student’s phone, pick a student at random, and read comments and raised hands. Students watch the YouTube or Facebook Live video with your slides beside it, and get a class notes link afterwards. To connect your own school system or platform, email [rupok@shaitrish.com](mailto:rupok@shaitrish.com)." },
    { q: "How do students open my lessons?", a: "Save the lesson as a `.rpk` file and send it on WhatsApp, Gmail or Google Drive. Students open it at [rupok.app/open](/open/) on a phone or computer, with no account, and replay the class." },
    { q: "What is an RPK file?", a: "An RPK (Rich Presentation Kit) file, `.rpk`, is a Rupok lesson: its slides, the teacher’s ink with timing, live Smart Objects and a readable outline that AI can read, in one open ZIP package. Open one free at [rupok.app/open](/open/); see [the RPK file format](/rpk/)." },
    { q: "Does Rupok support Bangla?", a: "Bangla text and fonts work in lessons today, and a Bangla interface is coming. [বাংলায় পড়ুন](/bn/)." },
    { q: "How is Rupok different from SMART Notebook, OpenBoard or Note3?", a: "Rupok is free with every feature on any board, runs in the browser or as a desktop app, and adds AI-made Smart Objects and class replay. Those apps are stronger in other ways, such as mature desktop tools and content libraries. See [the honest comparison](/compare/)." },
  ],
};

const tag = (source) => (page) => ({ page, source });

export const PAGES = [
  tag("index.mjs")(HOME),
  ...BN.map(tag("bn.mjs")),
  ...OPEN.map(tag("open.mjs")),
  ...RPK.map(tag("rpk.mjs")),
  ...DOWNLOAD.map(tag("download.mjs")),
  ...PRICING.map(tag("pricing.mjs")),
  ...FEATURES.map(tag("features.mjs")),
  ...COMPARE.map(tag("compare.mjs")),
  ...DONATE.map(tag("donate.mjs")),
  ...LEGAL.map(tag("legal.mjs")),
];
