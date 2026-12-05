# Partner panels: class platforms beside the board

`Status: 🚧 first version (draft 0) · Phase 3 · Difficulty: advanced`

A trusted learning platform's own page for the live class, docked beside the
board, that follows the lesson, sends slide pictures to students, puts their
notes and ink on the board, and runs live quizzes from quiz cards on the
slides. The first and, for now, only partner is **Course37**.

## Goal

Teachers in Bangladesh teach online classes on Rupok and run them on an LMS
(attendance, chat, raised hands, quizzes, payments). Today that means two
windows and alt-tab during class. A partner panel puts the platform's class
page next to the board, in Rupok's own frame, and gives it a narrow, checked
bridge to the board: it can read what the class sees and, only if the teacher
allows it, add to the board. It never gets the lesson file and never runs
code inside the board.

## User story

- *As a teacher*, I turn on Course37 in Settings → Partners, sign in once in
  the panel, and pick today's class. When I change slides, students see the
  new slide (with my ink) in the Course37 app.
- *As a teacher*, a student raises a hand; the panel button shows a badge,
  I give her the pen from the panel, and her ink appears on my slide as one
  undo step, attributed "Course37: Rahim". I take the pen back from the chip
  on the board.
- *As a teacher*, my slide has a quiz card my AI made. I press Next on the
  clicker: the quiz starts on every student's phone, the card counts down and
  shows the fastest answers, then the results, without showing the answer
  early.
- *As a teacher*, I never worry that the platform can see or change my lesson
  without me: it is off until I turn it on, and writing to the board is a
  separate switch.

## Scope (this version)

- **Spec:** [spec/partner-panel.md](../../spec/partner-panel.md) (draft 0,
  envelope `rupokPartner: 1`, Apache-2.0): transport, envelope, requests,
  events, limits, theme tokens and quiz cards `rupok.quiz/1`.
- **Panel SDK:** [packages/partner-sdk](../../packages/partner-sdk)
  (Apache-2.0, no dependencies): `connect()`, events, `renderPage`,
  `quizCards`, `addNote`, `grantPen`, ink, badge, toasts, status.
- **Host (board):** `apps/board/src/partner/`: the registry, a pure protocol
  module (validation, size caps, rate limits, grants, Student view refusal),
  the transports, the bridge's request handlers and events, page renders
  (pen-idle, serial, latest per page wins, cancelled on pen down) and the
  panel frame (`PartnerPanel.tsx`) docked like the AI chat.
- **Host (desktop):** a Tauri child webview labelled `partner`
  (`apps/desktop/src/partner*.rs`) with its own storage, a navigation guard
  (the partner's origin and sign-in origins only; everything else opens in
  the system browser) and one command, `partner_send`, granted to the panel's
  origin only. The board webview's own capability is limited to the `main`
  webview, so the panel inherits nothing. On Linux (WebKitGTK child webviews
  are unreliable) the panel is a borderless window that follows the main
  window instead; `RUPOK_PARTNER_WEBVIEW=child|window` overrides.
- **Host (web):** a sandboxed `<iframe>` with an "Open in window" pop-out;
  `postMessage` checked against the exact origin and source.
- **Smart Objects:** the ephemeral `app` channel (spec/smart-object.md,
  approved change R1): `rupok.app.send(data)` / `rupok.app.onMessage(cb)`,
  never stored, never replayed, and the optional data island
  `<script type="application/json" id="rupok-data">` the host reads for
  `lesson.objects`.
- **Quiz card template:**
  `skills/rupok-smart-objects/templates/live-quiz-card.html` (Apache-2.0, any
  platform can use it), validated with the examples.
- **Agents:** `open_partner_panel` and `close_partner_panel` (live ops and MCP
  tools, Control access); quiz cards are authored with the existing Smart
  Object tools ([ai-agents.md](../ai-agents.md#class-platforms-partner-panels)).

## Non-goals

- Teachers adding their own origins. Partners are added by pull request to
  the registry, after review.
- Video. Streaming stays on the platform (YouTube Live, Zoom, Meet, Facebook
  Live).
- Giving the panel the lesson file, Smart Object code or the teacher's AI.
- Letting an AI agent turn a partner on, sign in, allow board writes or give
  a student the pen ([agent-capabilities.md](../agent-capabilities.md)).

## Design

### Trust model, in plain words

- **Only listed platforms.** Rupok loads a panel only from an origin in its
  built-in registry (`apps/board/src/partner/registry.ts`, mirrored in the
  desktop app for the navigation guard). Each entry names the platform, its
  panel address and the sites it may go to for sign-in.
- **Off until the teacher says so.** Settings → Partners shows what the
  platform can do before the teacher turns it on. Turning it on gives
  `read`: lesson info, page pictures, quiz cards. **Can add to the board** is
  a second switch and gives `write`: notes and student ink.
- **Nothing in Student view.** The bridge refuses every request there.
- **Every change is one undo step**, attributed `"<Partner>: <author>"`.
- **Its own box.** On desktop the panel has its own webview, storage and
  process and can call one command; on the web a sandboxed frame. A partner
  panel is not a Smart Object: `allow-same-origin` keeps the partner on its
  *own* origin (so its sign-in cookies work), which is not the board's.

### Quiz card flow

```text
card (Smart Object)            board (host)                panel (partner)
 hello ─ rupok.app.send ─▶  object.message {itemId} ─▶   registers the card
                         ◀─ object.post {state}    ◀──   QuizCardState
 Start / Next / presenter Next ─▶ object.message ──▶     quiz engine acts
 renders latest state, counts down from endsAt; the answer shows only after reveal
```

The card's questions live in its data island (`kind: "rupok.quiz/1"`); the
panel reads them with `lesson.objects` and syncs them to its quiz engine.
The `item id` the panel sees always comes from the frame that sent the
message, never from the message.

### Pen gating

Nothing the bridge does runs on the pen path. Writes wait until the pen has
been idle 150 ms; page renders wait 400 ms and an idle frame, run one at a
time, and stop when the pen goes down. `page.dirty` is sent at most every
2 s per page, only while the pen is idle.

## Implementation tasks

1. Spec draft 0 and the panel SDK with tests. *(done)*
2. Smart Object `app` channel and data island (spec, SDK, host). *(done)*
3. Board host: registry, protocol, transports, bridge, renders, ink (with an
   optional target page), panel frame, Settings → Partners, ☰ entry, dock
   button. *(written; build, tests and benches pending)*
4. Desktop child webview with the navigation guard and the runtime
   capability. *(written; build and Windows smartboard checks pending)*
5. Quiz card template and the skill docs. *(done)*
6. Agent ops and MCP tools. *(done)*
7. A `--partner` scenario in `bench/latency/pen-latency.mjs`: a fake panel
   that renders every 2 s, posts to a card 10 times a second and sends 60 Hz
   ink previews while the bench writes. *(to do)*
8. **Windows smartboard checks** on the founder's board: child webview
   placement and DPI, the native wet-ink layer never drawing over the panel,
   touch and pen in the panel, sign-in cookies in the panel's own storage.
   *(intermediate)*
9. **More partners**: a registry entry, sign-in origins and a review
   checklist, by pull request. *(good-first-issue per partner)*
10. **Student-device pen on the web**: ink from a student's own device without
   the teacher's desktop relaying it. *(advanced)*
11. **Partner-signed manifests**: a signed description of what a partner's
    panel asks for, shown in the consent. *(advanced, needs an RFC)*
12. Spec version 1 once Course37 has run real classes on draft 0. *(RFC)*
13. **Lesson linked before class** (Course37 contract §9). *(written, not
    built or tested: no build or test was run on the development laptop)*
    - Bridge: `lesson.get` gains `cloudId`, `shareUrl`, `embedUrl`;
      `lesson.share` (native confirm, "Don't ask again for Course37",
      sign-in prompt, reuses a "can view and copy" link), `lesson.open
      {cloudId}` (asks when the open lesson has unsaved changes),
      `panel.upNext` (the native **Up next** chip; a tap sends
      `upNext.selected`), `board.pickAnimation` (the name spinner). Spec,
      host (`partner/bridge.ts`, `partner/cloud.ts`, `partner/consent.tsx`,
      `PickSpinner.tsx`), SDK (`shareLesson`, `openLesson`, `upNext`,
      `pickAnimation`) and tests.
    - Background panel: loaded hidden ~4 s after start, in idle time, when
      the partner is on and Settings → Partners → "Load in the background"
      is on (default). Desktop uses `partner_open` with `visible: false`.
    - Live class sync (`partner/classSync.ts`): while the panel's class is
      connected and the open lesson was shared through `lesson.share`, one
      Rupok Cloud push 2.5 s after the pen rests or right after a page
      change, in idle time; the ordinary autosave push is held meanwhile.
    - Student viewer embed: `rupok.app/embed/?share=<token>&page=N`
      (`embed/index.html`, `cloud/embed.ts`, `EmbedBar.tsx`,
      `cloud/embedOrigins.ts`), page arrows, Download PDF and Make a copy;
      `goto`/`refresh` from course37.com, `*.course37.com` and localhost;
      `ready`/`page`/`error` back. Frameable only at `/embed/`
      (`public/_headers`); the editor stays unframeable. Live updates use
      Rupok Cloud's relay socket when `LIVE_SYNC` is on (it stays off until
      the founder approves), else a coalesced pull on `refresh`.
    - Agents: `cloud_upload_lesson`, `cloud_share_lesson` (the teacher
      confirms the first time), `cloud_open_lesson`, `get_lesson_outline`
      with `path: "cloud:<id>"` (data islands included), and
      `get_teaching_style` / `set_teaching_style` (board, or
      `teaching-style.md` in the workspace).
    - **Pending verification:** board `tsc` and `vite build` (check
      `dist/embed/index.html`), `node --test` for `partner.test.ts`,
      `embed.test.ts` and the partner SDK, `cargo test -p rupok-live -p
      rupok-cli` (agent capabilities, tool annotations, e2e), `cargo fmt`,
      `cargo clippy`, the pen-latency bench (normal and `--writing`) with
      the background panel and class sync on, `wrangler dev` with
      `LIVE_SYNC=on` and `ALLOWED_ORIGINS=http://127.0.0.1:3737` for the
      embed's socket, Cloudflare's `! X-Frame-Options` on `/embed/` after
      a deploy, and the hidden child webview on the Windows smartboard.
14. Live outline (`path: "live"`) with Smart Objects' data islands.
    *(to do; file and cloud outlines have them)*
15. A Settings → AI editor for the teaching style. *(to do; agents and the
    board store have it)*

## Acceptance criteria and tests

- `apps/board/test/partner.test.ts`: size caps, rate limits, grants, Student
  view refusal, render queue (latest per page wins, cancelled on pen down),
  `lesson.share`/`lesson.open`/`panel.upNext`/`board.pickAnimation`
  validation, Up next times, the spinner reel, share consent, the class
  sync pacer.
- `apps/board/test/embed.test.ts`: allowed parent origins, viewer messages,
  and `public/_headers` `frame-ancestors` matching `embedOrigins.ts`.
- Class sync: no cloud push while the pen is down; one push per pen rest.
- `packages/partner-sdk/test` and `packages/object-sdk/test` (`app` channel:
  16 KiB cap, queued before ready, never in `init`).
- Desktop: unit tests for the navigation guard (`allowed(url)`), including
  `tauri://` and `tauri.localhost` always refused.
- The quiz card template validates with the examples
  (`cargo test -p rupok-format --test examples`).
- Pen latency (`bench/latency`) and `rupok-bench` budgets unchanged with a
  panel that renders every 2 s, posts to a card 10 times a second and sends
  60 Hz ink previews.

## Performance budget

| Metric | Budget |
|---|---|
| Pen move → wet update while a panel is connected | p99 ≤ 0.5 ms (unchanged) |
| Wet frame p99 while a panel is connected | ≤ 4 ms (unchanged) |
| A page render | never while the pen is down; one at a time |

## Open questions

- Should the registry move to a signed, updatable list instead of code?
- Read-aloud of student comments: the board's status chip is enough, or
  should the board duck its own sounds?
- One partner panel at a time, or several platforms side by side?

## References

- [spec/partner-panel.md](../../spec/partner-panel.md),
  [spec/smart-object.md](../../spec/smart-object.md) ("Bridge protocol", the
  `app` message)
- [packages/partner-sdk](../../packages/partner-sdk),
  `apps/board/src/partner/`, `apps/desktop/src/partner*.rs`
- `skills/rupok-smart-objects/templates/live-quiz-card.html`
- Related: [live-quiz](./live-quiz.md), [live-broadcast](./live-broadcast.md),
  [browser-panel](./browser-panel.md), [tauri-desktop](./tauri-desktop.md)
