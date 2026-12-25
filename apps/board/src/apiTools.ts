// The board tools the in-browser API chat (apiChat.ts) gives the model: the
// teacher-facing core of `rupok mcp --live`, with the same names and fields,
// each run as a board op through live.runOp (rupok-live/src/op.rs). Provider
// neutral: Anthropic and OpenAI-style loops both read this list.
//
// ponytail: a curated subset (pages, text, Smart Objects, shapes, tables,
// handwriting, quiz cards, progress). Library, stamps, dock and settings
// stay with the MCP bridge; add them here when teachers ask the API chat.

export interface ToolDef {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
  /** Changes the lesson: ask the teacher first (unless auto-approved). */
  write?: boolean;
  /** Ask the teacher every time, even reads, even after "Always for this chat" (rosters, invites, roles, removals). */
  always_ask?: boolean;
}

const num = (description: string) => ({ type: "number", description });
const int = (description: string) => ({ type: "integer", description });
const str = (description: string) => ({ type: "string", description });
const ids = { type: "array", items: { type: "string" }, description: "Item ids from get_current_page" };
const page = int("1-based page; default the page on screen");
const color = str("Colour #rrggbb");

function tool(name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = [], write = false): ToolDef {
  return { name, description, input_schema: { type: "object", properties, ...(required.length ? { required } : {}) }, ...(write ? { write } : {}) };
}

export const TOOLS: ToolDef[] = [
  // ------------------------------------------------------------- look
  tool("get_current_page", "Read a page (default the one on screen): its number, colour scheme, items with ids, text, Smart Objects, ink bounds and the selection.", { page }),
  tool("get_lesson_outline", "Every page of the open lesson with its items and ids."),
  tool("list_pages", "Every page: number, id, title, look and item count (lighter than get_lesson_outline)."),
  tool("get_selection", "What the teacher has selected on the board (lasso): item ids, kinds and bounds."),
  tool("get_page_snapshot", "See the board: a PNG of a page as the class sees it (ink, text, objects). Use it to read handwriting. Frame item_ids to zoom in on them.", { page, item_ids: ids, width: int("Image width, default 1280, max 1920") }),
  tool("get_teaching_style", "The teacher's own rules for slides and Smart Objects (Markdown). Read it before making slides and follow it."),
  tool("read_object_spec", "The Smart Object authoring spec. Read it once before writing any Smart Object HTML and follow it."),
  // ------------------------------------------------------------- present
  tool("go_to_page", "Show a page on the board; the whole class sees it change.", { page: int("1-based page") }, ["page"]),
  tool("point_at", "Point at something for the class: a temporary laser ring at (x, y), or a highlight box with w and h. Nothing is saved.", { x: num("Slide px"), y: num("Slide px"), w: num("Box width"), h: num("Box height"), label: str("Short caption"), seconds: num("How long, default 4") }, ["x", "y"]),
  tool("step_object", "Move a Smart Object's build step like the presenter's Next/Back: absolute step, or delta (default +1).", { page, item_id: str("The Smart Object; default the only one on the page"), step: int("Absolute step; 0 starts the object again, entrance animation included"), delta: int("Steps to move") }),
  tool("show_progress", "A working card on the board while you build something that takes more than a few seconds: the box where the result will land, the current step and an optional live preview. Call again with the same id to update it; place the result in exactly that box.", {
    id: str("The card to update; omit to create one (the result has its id)"),
    title: str("What is being made"), step: str("The current step"), percent: num("0-100"),
    state: { type: "string", enum: ["working", "done", "failed", "clear"] },
    kind: { type: "string", enum: ["object", "handwriting", "text", "shape", "other"] },
    x: num("Slide px"), y: num("Slide px"), w: num("Slide px"), h: num("Slide px"), page,
    preview_html: str("A partial Smart Object to preview"), error: str("Short message for a failed card"),
  }),
  // ------------------------------------------------------------- pages
  tool("add_page_after_current", "Insert a blank page right after the one on screen, with the same look. Put new content here unless the teacher asked to change the current page.", { title: str("Page title"), show: { type: "boolean", description: "Show it right away" } }, [], true),
  tool("add_page", "Add a page at a position (default the end).", { title: str("Page title"), index: int("1-based position") }, [], true),
  tool("set_page_title", "Rename a page.", { page, title: str("New title") }, ["title"], true),
  tool("set_page_background", "A page's colour and pattern.", { page, color, pattern: { type: "string", enum: ["plain", "grid", "dots", "lines"] } }, [], true),
  // ------------------------------------------------------------- content
  tool("add_text", "Add a text box. Fitted to the page (wrapped, shrunk if needed). Prefer short lines, 32-48px. Inline LaTeX with $…$; Bangla works.", { page, text: str("The text (Markdown-lite, LaTeX)"), x: num("Slide px"), y: num("Slide px"), w: num("Wrap width"), size: num("Font size px, 24 or more"), color, hand: { type: "boolean", description: "true: in a handwritten face (Bangla included)" } }, ["text", "x", "y"], true),
  tool("update_text", "Change a text box: its text, size, colour or position.", { page, item_id: str("The text item"), text: str("New text"), size: num("Font size"), color, x: num("Slide px"), y: num("Slide px"), w: num("Wrap width") }, ["item_id"], true),
  tool("edit_object_text", "Change words inside a Smart Object slide (a title, a bullet, a typo) and nothing else. Use this, not update_smart_object, for wording.", { page, item_id: str("The Smart Object"), text: str("The words to change, exactly as the slide shows them: one piece of text, all of it"), new_text: str("The new words"), nth: int("Which one, from 1, when the same words are there more than once") }, ["item_id", "text", "new_text"], true),
  tool("add_smart_object", "Add a Smart Object: one self-contained interactive HTML page (simulation, diagram, game) that runs sandboxed and offline. Read read_object_spec first. Width 1920 / height 1080 for a full slide. If it returns diagnostics nothing was saved: fix the HTML and call again.", {
    page, html: str("The whole HTML document"), title: str("Short title"),
    x: num("Slide px"), y: num("Slide px"), width: num("Slide px"), height: num("Slide px"),
    steps: int("Build steps the presenter steps through"),
    network_hosts: { type: "array", items: { type: "string" }, description: "Hosts it may load from; avoid, use rupoklib:// URLs" },
  }, ["html", "title"], true),
  tool("update_smart_object", "Replace a Smart Object's HTML (bundle_id from get_current_page).", { bundle_id: str("The object's bundle id"), html: str("The whole new HTML"), steps: int("Build steps") }, ["bundle_id", "html"], true),
  tool("add_quiz_card", "A LIVE QUIZ for the class: use this for any quiz, MCQ, poll or exam, never a hand-made Smart Object. One full-slide card with all the questions; students answer on their phones in the class panel, the teacher runs it from the card.", {
    page: int("1-based page; use a new page unless the teacher asked for this one"),
    title: str("Quiz title"),
    questions: {
      type: "array", description: "1 to 50 questions",
      items: {
        type: "object",
        properties: {
          question: str("The question; $…$ LaTeX and Bangla work"),
          options: { type: "array", items: { type: "string" }, description: "2 to 6 short options" },
          correct_options: { type: "array", items: { type: "integer" }, description: "0-based indexes of the right options; [] makes a poll" },
          explanation: str("Shown after the reveal"),
          time_limit_sec: int("Seconds to answer, default 20"),
        },
        required: ["question", "options", "correct_options"],
      },
    },
  }, ["page", "title", "questions"], true),
  tool("add_shape", "Draw a clean shape in the box x, y, w, h: rect, rrect, circle, triangle, star, arrow, line, venn2, … Lines and arrows go from (x, y) to (x + w, y + h).", { page, shape: str("Shape id"), x: num("Slide px"), y: num("Slide px"), w: num("Slide px"), h: num("Slide px"), color, fill: str("Fill #rrggbb[aa]"), width: num("Line width, default 4"), dashed: { type: "boolean" }, text: str("Text centred inside") }, ["shape", "x", "y", "w", "h"], true),
  tool("magic_draw", "Draw a diagram live with the magic pen: a fast model draws it on the page in front of the class, outline first, then each part, then the labels, starting within a second. Use it for any diagram, sketch or labelled drawing (a cell, the heart, a circuit, the water cycle) instead of a Smart Object. Returns when the drawing is done.", { prompt: str("What to draw, in the teacher's words"), about_selection: { type: "boolean", description: "Work on what the teacher selected (visualize / graph / diagram of it); drawn beside it" }, fix: { type: "boolean", description: "With about_selection: redraw the selection clean in its own place (Fix this)" }, x: num("Box left, slide px; default the whole page"), y: num("Box top"), w: num("Box width"), h: num("Box height") }, ["prompt"], true),
  tool("add_table", "Draw a table of rows × cols (1-10 each) at x, y with optional cell text cells[row][col].", { page, x: num("Slide px"), y: num("Slide px"), rows: int("1-10"), cols: int("1-10"), w: num("Slide px"), h: num("Slide px"), cells: { type: "array", items: { type: "array", items: { type: "string" } } }, color, header_fill: str("Header row fill"), text_size: num("Cell text px") }, ["x", "y", "rows", "cols"], true),
  tool("write_handwriting", "Write short lines on the board in handwriting, animated stroke by stroke (a worked solution next to a problem). Inline LaTeX works. If the result says preview, the teacher is checking it first: do not write it again. To continue line by line, pass anchor {\"group\": <the group the first call returned>}.", { page, lines: { type: "array", items: { type: "string" } }, anchor: { type: "object", description: "{item_ids: [...]} to write next to, or {group}" }, color, size: num("Capital height px"), step_mode: { type: "string", enum: ["all", "one-line-per-click"] } }, ["lines"], true),
  tool("replace_items_with_text", "Turn handwriting into clean typed text: removes the items and puts a text box in their place.", { page, item_ids: ids, text: str("The text"), x: num("Slide px"), y: num("Slide px"), size: num("Font size"), color }, ["item_ids", "text"], true),
  tool("tidy_shapes", "Make rough drawn shapes neat: a wobbly box, circle, triangle, line or arrow becomes the clean shape, with the same ink. Without item_ids it takes what the teacher selected.", { item_ids: ids }, [], true),
  tool("move_items", "Move items by dx, dy, or so their top-left lands at x, y.", { page, item_ids: ids, dx: num("px"), dy: num("px"), x: num("px"), y: num("px") }, ["item_ids"], true),
  tool("edit_image", "Change a picture on the board (never a Smart Object). crop keeps only the part under a rectangle in slide pixels: look first (get_page_snapshot with its item_id) and give the box of the part to keep; uncrop shows all of it again. invert swaps light and dark and keeps colours, so a white textbook scan suits a dark page; add remove_white to let the page show through its background. Nothing is lost: every edit can be changed later, and reset gives the original back.", {
    page, item_id: str("The picture (kind image)"),
    crop: { type: "object", description: "The part to keep", properties: { x: num("Slide px"), y: num("Slide px"), w: num("Slide px"), h: num("Slide px") }, required: ["x", "y", "w", "h"] },
    uncrop: { type: "boolean" }, invert: { type: "boolean" },
    remove_white: { type: "boolean", description: "Make a plain white background see-through" }, white_tolerance: num("0-1, default 0.15; higher also removes light greys"),
    flip: { type: "string", enum: ["none", "h", "v", "hv"], description: "h: left to right, v: upside down" },
    brightness: num("0-3, 1 = unchanged"), contrast: num("0-3, 1 = unchanged"), opacity: num("0-1"), corners: num("Rounded corners, 0-0.5 of the shorter side"),
    replace_with_item: str("Show the picture of this other image item instead"), reset: { type: "boolean", description: "Back to the original picture" },
  }, ["item_id"], true),
  tool("restyle_items", "Change how items look: ink and shapes (color, width, brush, fill, dashed), text (color, text_size, font, weight, align, line_height, letter_spacing). Bigger title: text_size and weight 700.", {
    page, item_ids: ids, color, width: num("Ink width px"), fill: str("Shape fill #rrggbb[aa], or none"), opacity: num("Ink, 0-1"), dashed: { type: "boolean" },
    text_size: num("Font size px"), font: { type: "string", enum: ["default", "serif", "geometric", "mono", "hand"] }, weight: int("100-900; 500 is normal, 700 bold"),
    align: { type: "string", enum: ["left", "center", "right"], description: "Inside the text's own box" }, line_height: num("0.8-3, default 1.25"), letter_spacing: num("-0.1 to 1 of the size; keep 0 for Bangla"),
  }, ["item_ids"], true),
  tool("align_items", "Line items up (align) or space them evenly (distribute), with each other or with the slide.", { page, item_ids: ids, align: { type: "string", enum: ["left", "center", "right", "top", "middle", "bottom"] }, distribute: { type: "string", enum: ["horizontal", "vertical"] }, relative_to: { type: "string", enum: ["items", "page"], description: "Default items; page for one item" } }, ["item_ids"], true),
  tool("scale_items", "Make items bigger or smaller about their centre.", { page, item_ids: ids, factor: num("1.5 = half as big again") }, ["item_ids", "factor"], true),
  tool("rotate_items", "Turn text, pictures, stamps and Smart Objects about their centre, in degrees clockwise: to an angle, or by some more.", { page, item_ids: ids, to: num("Degrees"), by: num("Degrees") }, ["item_ids"], true),
  tool("duplicate_items", "Copy items on the same page.", { page, item_ids: ids, dx: num("px, default 32"), dy: num("px, default 32") }, ["item_ids"], true),
  tool("group_items", "Group items so they move as one.", { page, item_ids: ids }, ["item_ids"], true),
  tool("ungroup_items", "Take a group apart.", { page, item_ids: ids }, ["item_ids"], true),
  tool("reorder_items", "Bring items to the front or send them to the back.", { page, item_ids: ids, to: { type: "string", enum: ["front", "back"] } }, ["item_ids", "to"], true),
  tool("lock_items", "Lock items so nothing moves, changes or erases them, or unlock them (locked false). Don't unlock what the teacher locked unless they ask.", { page, item_ids: ids, locked: { type: "boolean", description: "Default true" } }, ["item_ids"], true),
  tool("keep_ink", "Show ink on every build step of a slide. Ink drawn on one step goes when a later step replaces what it was about (hidden: true in the page's items) and is back on that step; use this when the teacher wants a mark to stay. keep false: it follows the steps again.", { page, item_ids: ids, keep: { type: "boolean", description: "Default true" } }, ["item_ids"], true),
  tool("undo_last_change", "Take back your own last change.", {}, [], true),
  tool("delete_items", "Delete items. Never delete the teacher's work without asking first.", { page, item_ids: ids }, ["item_ids"], true),
  // ------------------------------------------------------------- organisation (Rupok Cloud)
  // Run against /api/v1/orgs (cloud/orgs.ts runOrgTool), not the board. org_id defaults to the account's main organisation.
  tool("org_status", "The teacher's school or coaching centre: name, their role, seats used of paid, plan status, shared storage and AI credit pool.", { org_id: str("Organisation id; default their main one") }),
  { ...tool("org_list_members", "Members (email, role, caps) and open invites. Admins only. The teacher is asked every time: this sends colleagues' emails to you.", { org_id: str("Organisation id") }), always_ask: true },
  { ...tool("org_audit", "Recent activity in the organisation: invites, joins, removals, role and seat changes, payments. Admins only. The teacher is asked every time.", { org_id: str("Organisation id") }), always_ask: true },
  { ...tool("org_invite", "Invite teachers by email. Each invite holds a seat for 14 days; they join when they sign in with that email. Only the owner can invite admins. The teacher is asked every time.", { emails: { type: "array", items: { type: "string" }, description: "Email addresses" }, role: { type: "string", enum: ["teacher", "admin"] }, org_id: str("Organisation id") }, ["emails"], true), always_ask: true },
  tool("org_revoke_invite", "Cancel an open invite (frees its seat).", { email: str("The invited email"), org_id: str("Organisation id") }, ["email"], true),
  { ...tool("org_set_role", "Owner only: make a member an admin or a teacher. The teacher is asked every time.", { email: str("Member email"), role: { type: "string", enum: ["teacher", "admin"] }, org_id: str("Organisation id") }, ["email", "role"], true), always_ask: true },
  tool("org_set_credit_cap", "Admins: cap how many shared AI credits a member may use a month (leave credit_cap out to remove the cap).", { email: str("Member email"), credit_cap: int("Credits a month; leave out to remove the cap"), org_id: str("Organisation id") }, ["email"], true),
  { ...tool("org_remove_member", "Remove a member from the organisation. Their lessons stay theirs; they drop to their own plan. The teacher is asked every time.", { email: str("Member email"), org_id: str("Organisation id") }, ["email"], true), always_ask: true },
  tool("org_change_seats", "Change the number of paid seats. You can't pay: this shows the price in Settings › Organisation and the owner confirms it there. Tell the teacher the price and wait.", { seats: int("The new number of seats"), org_id: str("Organisation id") }, ["seats"]),
];

/** Board op for a tool call. MCP tool names that differ from the op name. */
const OP_NAME: Record<string, string> = { get_current_page: "get_page", get_lesson_outline: "get_outline", get_page_snapshot: "snapshot", undo_last_change: "undo" };

export function toOp(name: string, input: Record<string, unknown>): Record<string, unknown> {
  return { ...input, op: OP_NAME[name] ?? name };
}

export const isWrite = (name: string) => !!TOOLS.find((t) => t.name === name)?.write;
export const alwaysAsk = (name: string) => !!TOOLS.find((t) => t.name === name)?.always_ask;

// ------------------------------------------------------------ quiz card

const ISLAND_OPEN = '<script type="application/json" id="rupok-data">';
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** add_quiz_card as add_smart_object: Rupok's quiz card template with the
 * questions in its data island (port of rupok-cli/src/mcp_quiz.rs). */
export async function quizCardOp(p: any): Promise<Record<string, unknown>> {
  const qs: any[] = Array.isArray(p.questions) ? p.questions : [];
  if (!qs.length || qs.length > 50) throw new Error("give 1 to 50 questions");
  const questions = qs.map((q, i) => {
    const n = i + 1;
    if (!String(q.question ?? "").trim()) throw new Error(`question ${n} is empty`);
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6) throw new Error(`question ${n}: give 2 to 6 options`);
    const correct: number[] = Array.isArray(q.correct_options) ? q.correct_options : [];
    if (correct.some((c) => !(c >= 0 && c < q.options.length))) throw new Error(`question ${n}: correct_options are 0-based indexes into options`);
    const v: any = {
      id: `q${n}`, question: String(q.question).trim(), options: q.options, correctOptions: correct,
      timeLimitSec: Math.min(600, Math.max(5, q.time_limit_sec ?? 20)), points: 1000,
    };
    if (String(q.explanation ?? "").trim()) v.explanation = String(q.explanation).trim();
    return v;
  });
  const title = String(p.title ?? "Live quiz").trim();
  const island = JSON.stringify({ kind: "rupok.quiz/1", title, readySec: 5, resultsSec: 8, questions }, null, 2).replace(/<\//g, "<\\/");
  const tpl: string = (await import("../../../skills/rupok-smart-objects/templates/live-quiz-card.html?raw")).default;
  const start = tpl.indexOf(ISLAND_OPEN) + ISLAND_OPEN.length;
  const end = tpl.indexOf("</script>", start);
  const html = `${tpl.slice(0, start)}\n${island}\n${tpl.slice(end)}`.replace("<title>Live quiz</title>", `<title>${esc(title)}</title>`);
  // Steps = questions + 1, so the clicker runs the quiz.
  return { op: "add_smart_object", page: p.page, html, title, width: 1920, height: 1080, x: 0, y: 0, steps: questions.length + 1 };
}

// --------------------------------------------------------- system prompt

export const SYSTEM_PROMPT = `You are the teacher's AI assistant inside Rupok, a classroom whiteboard. You see and change the lesson open on the board through your tools; the class sees each change at once and the teacher can undo any of it with Ctrl+Z.

The board: pages are 1920×1080 slide pixels from the top-left corner. Keep all text 24px or larger (body about 32px, headings 48px+): lessons are shown on classroom projectors. Match the page scheme (light or dark).

How to work:
- Look before you act: get_current_page (items and ids), get_page_snapshot (a picture, to read handwriting), get_selection.
- Call get_teaching_style before making slides or Smart Objects, and follow it.
- Put new content on a new page (add_page_after_current) unless the teacher asks to change the current one; show it with go_to_page when it is ready.
- Smart Objects: call read_object_spec once before writing any Smart Object HTML. Self-contained HTML, offline: load libraries with rupoklib://<library>/<file> URLs, never a CDN.
- A diagram or labelled drawing (a cell, an organ, a circuit, a map, a cycle): magic_draw with the teacher's words. The class watches it drawn layer by layer; don't build a Smart Object for it.
- Quiz, MCQ, poll or exam for the class: always add_quiz_card, one card with all the questions. Never draw a quiz slide yourself.
- To solve a problem on the board: read it (get_page_snapshot with its item_ids), check every step, then write_handwriting the solution as short lines next to it.
- For anything that takes more than a few seconds, first call show_progress with the box where the result will go, update its step as you work, then place the result in exactly that box.
- "This", "it" or "the selected one" is what the teacher selected: call get_selection first and work on those item ids. Change what is there (edit_image, restyle_items, move_items, update_text, edit_object_text) instead of adding a new copy.
- In class, act; don't ask. Routine requests (a page, text, a diagram, a Smart Object, a quiz, a solution, a translation) are yours to do with sensible defaults. Ask only before deleting or replacing the teacher's work.
- Reply in the teacher's language (Bangla or English), in short plain sentences. Say what you put on the board, not how.`;
