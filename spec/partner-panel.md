# Partner panels

| | |
|---|---|
| **Version** | Draft 0 (envelope `rupokPartner: 1`) |
| **Status** | Draft. Not stable: messages may change until version 1. Partners are added by pull request. |
| **License** | Apache-2.0 (see `spec/LICENSE`) |
| **Reference implementation** | `apps/board/src/partner/` (host), `packages/partner-sdk` (panel side) |

A **partner panel** is a web page from a trusted learning platform (an LMS or a
live-class app) that Rupok shows docked beside the board. The platform runs its
own class there: chat, attendance, live quizzes, read-aloud. Through the
**board bridge** described here the panel follows the lesson (pages, mode),
renders slide images for students, puts notes and student ink on the board,
and drives quiz cards on slides. The panel never sees the lesson file and
cannot run code inside the board.

The key words MUST, MUST NOT, SHOULD, SHOULD NOT and MAY are to be read as in
RFC 2119 and RFC 8174 when they appear in all capitals.

## Trust model

- **Registry.** Rupok only loads panels whose origin is listed in its built-in
  partner registry (`apps/board/src/partner/registry.ts`). Teachers cannot add
  origins; platforms are added by pull request. Each entry has an `id`, a
  display `name`, the panel `origin` and `path`, and the origins it may
  navigate to for sign-in.
- **Off by default.** A teacher turns a partner on in Settings → Partners and
  sees what it can do. Turning it on, signing in to it, the **Can add to the
  board** switch and giving a student the pen are teacher-only actions; AI
  agents cannot do them.
- **Grants.** `read` (lesson info, page renders, quiz cards) comes with turning
  the partner on. `write` (notes and student ink on the board) needs **Can add
  to the board**. Nothing works in Student view.
- **Isolation.** On desktop the panel runs in its own webview with its own
  storage and process; it can call only the two bridge commands. On the web it
  runs in a sandboxed iframe (`allow-scripts allow-same-origin allow-forms
  allow-popups`, no top navigation). Every board change it makes is one undo
  step, attributed `"<Partner>: <author>"`.

## Transport

The panel page uses whichever of these is present, in this order. The SDK
(`packages/partner-sdk`) hides the difference.

1. **Desktop app.** The host injects `window.rupokPartnerHost` before page
   scripts run:

   ```ts
   interface RupokPartnerHost {
     version: 1;
     send(message: object): void;                     // panel → board
     addListener(fn: (message: object) => void): void; // board → panel; messages queue until the first listener
   }
   ```

   Binary values cross as `{ "$bytes": "<base64>", "mime": "image/webp" }`.

2. **Web, framed.** `window.parent.postMessage(message, hostOrigin)`; the host
   answers with `postMessage(message, partnerOrigin)`. Binary values are
   `Blob`s (structured clone). The panel MUST check `event.source ===
   window.parent` and that `event.origin` is a Rupok origin
   (`https://rupok.app` in production).

3. **Web, pop-out window.** Same as 2 with `window.opener`.

## Envelope

Every message is a JSON object with `rupokPartner: 1` and a `type`.

- A **request** from the panel has an `id` (a string unique per connection).
  The host answers exactly once:
  `{ rupokPartner: 1, type: "result", id, ok: true, result }` or
  `{ rupokPartner: 1, type: "result", id, ok: false, error: { code, message } }`.
- A request without an `id` is fire-and-forget: the host sends no answer, even
  on error.
- An **event** from the host has no `id`.
- Unknown types and unknown fields MUST be ignored (requests with an `id` get
  error `unknown_type`). Within draft 0 changes are additive.

Error codes: `bad_request`, `unknown_type`, `not_granted`, `student_view`,
`not_found`, `too_large`, `rate_limited`, `pen_not_granted`, `internal`,
`declined` (the teacher said no to a confirmation), `cloud_signin_required`
(the request needs Rupok Cloud and the teacher is not signed in; Rupok shows
the teacher a sign-in prompt). For other Rupok Cloud failures (offline, out
of space) the host answers `internal` with a teacher-readable `message`.

## Shared types

```ts
type Lesson = {
  key: string;            // stable for the open lesson document
  title: string;
  page: number;           // current page, 0-based
  pageCount: number;
  mode: "prepare" | "teach" | "view";
  frame: { width: number; height: number };   // slide size in board pixels (usually 1920×1080)
  pages: Array<{ id: string; title?: string }>;
  cloudId?: string;       // the lesson's Rupok Cloud id, when it lives in the teacher's Rupok Cloud
  shareUrl?: string;      // its view-only link, once shared with THIS partner through lesson.share
  embedUrl?: string;      // the embeddable viewer for that link (see "Student viewer embed")
};

type UpNextItem = {
  id: string;             // the partner's own id for the class (1..64 characters)
  title: string;          // ≤ 80, e.g. "ICT · Ch-3 Loops"
  subtitle?: string;      // ≤ 80, e.g. "Batch A"
  at: number;             // start time, ms since the epoch
  cloudId?: string;       // the Rupok Cloud lesson linked to the class
};

type Theme = {
  scheme: "light" | "dark";
  accent: string;                     // "#RRGGBB"
  fonts: { ui: string; bangla: string };
  tokens: Record<string, string>;     // resolved design tokens, see "Theme tokens"
};

type Grants = { read: boolean; write: boolean };

/** Ink points: flat [x, y, p, x, y, p, ...]; x, y in 0..1 of the slide frame, p pressure 0..1. */
type InkPoints = number[];
```

## Requests (panel → board)

| type | fields | result | grant |
|---|---|---|---|
| `hello` | `sdk: string` | `{ protocol: 1, host: { app: "rupok", version, platform: "desktop" \| "web" }, partner: { id, name }, grants, theme, lesson: Lesson \| null, panel: { visible: boolean, background: boolean } }` | — |
| `lesson.get` | — | `Lesson \| null` | read |
| `lesson.objects` | `page?: number`, `kind?: string` | `Array<{ itemId, page, title, data: object \| null }>` — `data` is the object's data island (see [Quiz cards](#quiz-cards)); with `kind`, only objects whose `data.kind` equals it | read |
| `page.render` | `page: number`, `width?: number` (≤ 1920, default 1280), `format?: "webp" \| "jpeg" \| "png"` | `{ page, width, height, revision, mime, data: Blob }` | read |
| `object.post` | `itemId`, `data: object` (≤ 64 KiB JSON) | `{ delivered: boolean }` | read |
| `board.addNote` | `author: string`, `text: string` (≤ 2000), `page?: number`, `color?: string` | `{ itemId }` | write |
| `pen.grant` | `author: string`, `color?: string` | `{}` | write |
| `pen.revoke` | — | `{}` | write |
| `ink.preview` | `strokeId`, `points: InkPoints`, `color`, `size`, `done?: boolean`, `page?: number` | — (send without `id`) | write + pen |
| `ink.commit` | `strokes: Array<{ points: InkPoints, color, size }>`, `page?: number` | `{ itemIds: string[] }` | write + pen |
| `ink.erase` | `itemIds: string[]` (≤ 200; ids from `ink.commit`) | `{ erased: string[] }` | write + pen |
| `panel.badge` | `count?: number` (0 clears), `tone?: "accent" \| "alert"` | `{}` | read |
| `panel.notify` | `text: string` (≤ 140), `tone?: "info" \| "alert"` | `{}` | read |
| `panel.status` | `text: string \| null` (≤ 80), `icon?: "speaking" \| "quiz" \| "live"` | `{}` | read |
| `lesson.share` | — | `{ cloudId: string, url: string, embedUrl: string }` | write |
| `lesson.open` | `cloudId: string` | `{ cloudId, opened: boolean }` (`opened: false` when it was already open) | write |
| `panel.upNext` | `items: UpNextItem[] \| null` (≤ 10; `null` or `[]` clears) | `{}` | read |
| `board.pickAnimation` | `names: string[]` (1..200, each ≤ 60), `chosen: string` (one of `names`) | `{}` | read |

Notes:

- `page.render` draws the page with its ink, text, images and shapes; Smart
  Objects appear as labelled cards. The host renders when the teacher's pen is
  idle and MAY queue the request (latest request per page wins).
- `size` is the pen width in pixels on a 1920-wide frame; the host scales it.
- `pen.grant` shows a chip on the board ("✎ Rahim has the pen · Take back").
  When the teacher takes it back the host sends `pen.changed { author: null }`.
  Ink is attributed to the granted `author`.
- `ink.preview` draws a temporary stroke that disappears on `done` or after 2 s
  without updates; `ink.commit` adds real strokes (one undo step per call).
  Both take an optional 0-based `page` (the slide the student drew on;
  default: the current page). A commit lands on that page; a preview shows
  only while that page is on screen.
- `ink.erase` (additive) removes strokes that this panel's students added with
  `ink.commit` in this session, and nothing else: other ids are ignored, so a
  student's eraser never touches the teacher's ink. Ids already gone (the
  teacher erased or undid them) are skipped; `erased` lists what was removed.
  One undo step per page.
- `panel.badge` shows a count on Rupok's own panel button (raised hands, unread
  questions); `panel.notify` shows a small Rupok toast even when the panel is
  closed; `panel.status` shows (or with `null` clears) one quiet status chip on
  the board edge, e.g. "Reading Rahim's comment" while read-aloud plays.
- `lesson.share` gives the partner a view-only link to the open lesson in
  Rupok Cloud. The host:
  1. needs the teacher signed in to Rupok Cloud, else answers
     `cloud_signin_required` and shows the teacher a sign-in prompt;
  2. asks the teacher in a Rupok dialog, "Share '<title>' with <Partner>
     students (view only)?", with a **Don't ask again for <Partner>** choice
     (kept on the teacher's device, teacher only). It does not ask again for
     a lesson the teacher already shared with this partner. No: `declined`;
  3. uploads the lesson to the teacher's Rupok Cloud if it is not there yet
     (from then on the lesson is edited there);
  4. reuses the lesson's active "can view and copy" link, or creates one.
     Students can view the lesson, download a PDF and make their own copy;
     they can never change the teacher's lesson.
  The answer can take minutes (the teacher reads a dialog, an upload runs):
  panels SHOULD wait at least 5 minutes. One `lesson.share` or `lesson.open`
  runs at a time; another meanwhile gets `rate_limited`.
- `lesson.open` opens a lesson from the teacher's own Rupok Cloud (needs
  sign-in: `cloud_signin_required`; a lesson the teacher can't open:
  `not_found`). When the board has changes not saved yet, the host asks the
  teacher first (they are saved before the other lesson opens; No:
  `declined`). Afterwards the host sends `lesson.changed`.
- `panel.upNext` shows Rupok's own **Up next** chip on the board edge, e.g.
  "ICT · Ch-3 Loops · 8:00 PM · Open & start", for the first item, with the
  others one tap away. Tapping one sends `upNext.selected { id }` and shows
  the panel; the panel then opens the lesson (`lesson.open`) and starts the
  class. The chip goes when the teacher closes it or the panel sends `null`.
- `board.pickAnimation` plays a short (about 2.5 s) name spinner over the
  board that lands on `chosen`, for "pick a student at random". The partner
  picks; Rupok only shows it. It is not saved, not undoable and not part of
  the lesson; it is on the board, so it is on the stream. It starts when the
  teacher's pen is idle; a new one replaces the one playing.

## Events (board → panel)

| type | fields |
|---|---|
| `lesson.changed` | `lesson: Lesson \| null` (another lesson opened, pages added, removed or renamed) |
| `page.changed` | `page`, `pageCount` |
| `mode.changed` | `mode` |
| `page.dirty` | `page`, `revision` — the page's content changed; sent at most every 2 s per page and only while the pen is idle. `revision` increases monotonically per page for the open lesson (it is the `revision` a later `page.render` of the unchanged page returns) |
| `object.ready` | `itemId`, `page` — an object on screen loaded |
| `object.message` | `itemId`, `page`, `data` — an object called `rupok.app.send(data)` |
| `grants.changed` | `grants` |
| `pen.changed` | `author: string \| null` |
| `theme.changed` | `theme` |
| `panel.visibility` | `visible: boolean` |
| `upNext.selected` | `id` — the teacher tapped this Up next item |

## Limits

| | |
|---|---|
| Message size | 256 KiB (desktop), 4 MiB with a `Blob` (web) |
| `object.post` | 10 per second per object, latest wins |
| `ink.preview` | 30 per second |
| `board.addNote` | 2 per second |
| `page.render` | one at a time per panel |
| `lesson.share`, `lesson.open` | one at a time |
| `panel.upNext` | 2 per second |
| `board.pickAnimation` | 1 per second |

Over a limit the host drops fire-and-forget messages and answers requests with
`rate_limited`.

## Background panel

When the teacher has turned a partner on, Rupok MAY load its panel hidden at
start-up (Settings → Partners → **Load in the background**, on by default),
so the platform can show **Up next** and badges before the teacher opens it.
The `hello` result then carries `panel: { visible: false, background: true }`
(additive; absent means visible). The panel gets `panel.visibility
{ visible: true }` when the teacher opens it. A background panel SHOULD do
little: no page renders, no polling faster than once a minute.

## Live class sync

While a panel is connected and the open lesson was shared with that
partner through `lesson.share`, Rupok pushes the lesson's changes to Rupok
Cloud in batches: one update after the pen has been idle about 2.5 s, or
when the teacher changes page, in idle time. Nothing is sent per stroke.
Students who watch the lesson through its link (the viewer, live or after
a refresh) see it a few seconds later; slide pictures (`page.render`) follow
`page.dirty` as before.

## Student viewer embed

The share link from `lesson.share` opens Rupok's student viewer. Partners
MAY embed that viewer in their own student pages:

```html
<iframe src="https://rupok.app/embed/?share=<token>&page=0"
        allow="fullscreen" referrerpolicy="origin"></iframe>
```

`<token>` is the last path segment of the share link
(`https://rupok.app/s/<token>`); `embedUrl` in `lesson.share` and `Lesson`
is this address. `/embed/` serves only the read-only viewer (no editor, no
library) with a small bar: page arrows, **Download PDF** and **Make a copy**.
It may be framed only by the origins listed below (`Content-Security-Policy:
frame-ancestors`); every other Rupok page refuses framing.

Messages (`window.postMessage`, JSON objects with `rupokViewer: 1`):

| direction | message |
|---|---|
| parent → viewer | `{ rupokViewer: 1, type: "goto", page }` — show page `page` (0-based) |
| parent → viewer | `{ rupokViewer: 1, type: "refresh" }` — fetch the latest version now (send it on the platform's "slides updated" events; the viewer coalesces them to at most one fetch every 5 s) |
| viewer → parent | `{ rupokViewer: 1, type: "ready", page, pageCount, title }` — the lesson is open |
| viewer → parent | `{ rupokViewer: 1, type: "page", page, pageCount }` — the page shown changed |
| viewer → parent | `{ rupokViewer: 1, type: "error", code, message }` — the link is turned off, expired or can't be opened |

The viewer accepts messages only from `window.parent`, and only from an
allowed origin: `https://course37.com`, `https://*.course37.com`, and on
`http://localhost:<port>` / `http://127.0.0.1:<port>` for development. It
posts back only to the parent origin it heard from (or the parent's origin
as the browser reports it, when it is allowed). Unknown types are ignored.

Live updates: when Rupok Cloud's live relay is on, the viewer listens on
`GET /api/v1/lessons/<id>/live?share=<token>` (a WebSocket) and imports each
update as it arrives; otherwise it fetches the latest version on `refresh`.

Tenant domains. A school on its own domain (served by the partner) is added
like a partner: by pull request to Rupok's embed allowlist
(`apps/board/src/cloud/embedOrigins.ts`, `EXTRA_EMBED_ORIGINS`) **and** the
`frame-ancestors` list of `/embed/` in `apps/board/public/_headers` (a test
keeps the two in step). Until then, the partner SHOULD open the share link
in a new tab or an in-app browser instead of framing it, or frame it from a
page on one of its listed domains.

## Theme tokens

So a panel looks like part of Rupok, `theme.tokens` carries resolved values of:
`--surface`, `--surface-2`, `--text`, `--text-muted`, `--border`, `--accent`,
`--accent-contrast`, `--danger`, `--radius-panel` (20px), `--radius-tile`
(12px), `--row-height` (64px), `--title-row-height` (60px), `--pad` (20px),
`--shadow-2`, `--font-ui`, `--font-bangla`. Panels SHOULD set them as CSS
custom properties on `:root` and re-apply on `theme.changed`. Rupok draws the
panel frame (title row, close, resize); the panel draws only its content.

## Quiz cards

A quiz card is a Smart Object on a slide that holds questions for a live quiz.
It uses the Smart Object `app` channel (`spec/smart-object.md`, "Bridge
protocol") to talk to the partner panel through the board.

### Data island

The card's HTML contains exactly one

```html
<script type="application/json" id="rupok-data">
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
</script>
```

`question`, `options` (2–6) and `correctOptions` (0-based, empty for a poll)
are required; `$…$` LaTeX is allowed in text. The host returns this object as
`data` from `lesson.objects`. The card MUST NOT show which option is correct
before the panel sends a reveal.

### Card → panel (`object.message`)

`{ kind: "rupok.quiz/1", action: "hello" | "start" | "next" | "pause" | "resume" | "end" | "reset" }`

The card sends `hello` when it loads; the panel answers with the current state.
Buttons on the card and its build steps (the presenter's Next key) send the
other actions; the partner decides what each means for its quiz engine.

### Panel → card (`object.post`)

```ts
type QuizCardState = {
  kind: "rupok.quiz/1";
  partner: string;                       // "Course37"
  status: "offline" | "syncing" | "ready" | "lobby" | "running" | "paused" | "finished" | "locked" | "error";
  message?: string;                      // short status line for "error" / "locked"
  phase?: "ready" | "question" | "results" | null;
  index?: number; total?: number;        // current question, 0-based
  endsAt?: number;                       // local epoch ms when the current phase ends (panel corrects clock skew)
  players?: number;                      // joined / ready
  answered?: number;
  question?: { text: string; options: string[] };
  feed?: Array<{ name: string; ms: number }>;            // first answerers, fastest first
  reveal?: { correct: number[]; counts: number[]; explanation?: string };
  leaderboard?: Array<{ rank: number; name: string; score: number }>;
};
```

The card renders from the latest state only and counts down locally from
`endsAt`. Partners MUST accept actions only from cards they registered (by
`itemId`) and treat them idempotently.

## Versioning

`rupokPartner` changes only for incompatible envelope changes. Within a
version, new request types, events and fields may be added; both sides ignore
what they don't know.
