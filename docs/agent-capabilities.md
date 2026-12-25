# Agent capabilities: what your AI can do in Rupok

Rupok is **agent-first**: anything a teacher can do, their own AI agent
(Claude Code, Codex, OpenCode, Gemini CLI, or any MCP client) can do on
their behalf, through the live bridge and the MCP tools
([ai-agents.md](ai-agents.md)). This file is the checked list. A CI test
(`crates/rupok-cli/tests/agent_capabilities.rs`) fails when a setting,
a dock button or a live operation is missing here, or when a setting
marked *agent* is not in the board's allowlist
(`apps/board/src/agentSettings.ts`), or the other way round.

How to read the tables:

- **Before** is what an agent could do in v0.2.3; **Now** is this
  version. ✅ yes, ◐ partly, ✗ no, 🔒 teacher only (with the reason).
- **How** names the MCP tool (and the live op, when its name differs).
- **File** means the tool also edits a `.rpk` file in the workspace
  (`path: "lesson.rpk"`); **Live** means it works on the paired board
  (`path: "live"`, or no path).

Every change an agent makes to the lesson is **one undo step**, tagged with
the agent's name (`rupok-agent/1 {"agent": …, "op": …}`). The board refuses
everything but reads when the teacher turns off **Allow AI to edit live**,
refuses lesson changes, settings and mode changes in **Student view**, and
in the in-app chat the agent asks permission for edits, settings and mode
changes alike (Auto-approve covers them the same way).

## Summary

| Area | Before | Now |
|---|---|---|
| Pages | ◐ add, go to, background, design | ✅ list, insert, delete, reorder, duplicate, rename, navigate, design |
| Ink | ◐ handwriting solutions only | ✅ draw, erase (delete), restyle, recolour, scale, pen styles, highlighter |
| Shapes and tables | ✅ add (live) | ✅ add, fill, dash, restyle, scale |
| Text | ◐ add | ✅ add, edit, style, ink to text |
| Stamps | ✗ | ✅ built-in and custom stamps, Smart stamps, celebrations |
| Images, PDF, media, Smart Objects | ◐ | ◐ media and objects ✅; PDF import and pictures 🔒 (files from the teacher's computer) |
| Selection | ◐ read | ✅ select, group, move, align, distribute, reorder, delete |
| Undo | ✗ | ✅ the agent's own last change; teacher's history 🔒 |
| Modes, view, replay | ◐ go to page, point | ✅ Prepare/Teach/Student, zoom, fit, replay, tool, pages panel (side, show, hide) |
| Library, export, save | ◐ workspace files | ✅ list, open, create, move, rename, trash, export PDF |
| Settings | ◐ theme | ✅ allowlisted settings (63), dock layout; secrets 🔒 |
| Smart Dock | ✗ | ✅ position, groups, split dock, sizes, named layouts |
| Layout (Modern, Classic islands) | ✗ | ✅ switch layouts, rearrange and resize the islands |
| Solve this, To text, maths, voice | ◐ | ✅ write handwriting, ink to text, Voice on the board (start, stop); recognition and dictation 🔒 (local input) |
| Cloud and payments | ✗ | ◐ upload, open and read cloud lessons; a view-only link with the teacher's confirmation; organisation members, invites, roles and caps; seat prices (the owner pays); account, turning links off, payments 🔒 |
| Class platforms (partner panels) | ✗ | ◐ open and close the class panel; turning a partner on, signing in, letting it add to the board and giving a student the pen 🔒 |
| Teaching style (slide preferences) | ✗ | ✅ read and update |

## Pages

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| List pages | ◐ outline | ✅ | `list_pages` | ✅ | ✅ |
| Add / insert a page | ✅ | ✅ | `add_page` (index), `add_page_after_current` | ✅ / – | ✅ |
| Delete pages | ✗ | ✅ | `delete_pages` | ✅ | ✅ |
| Reorder pages | ✗ | ✅ | `move_pages` | ✅ | ✅ |
| Duplicate pages | ✗ | ✅ | `duplicate_pages` | ✅ | ✅ |
| Rename a page | ✗ | ✅ | `set_page_title` | ✅ | ✅ |
| Navigate | ✅ | ✅ | `go_to_page` | – | ✅ |
| Colour and pattern | ✅ | ✅ | `set_page_background`, `set_board_theme` | ✅ | ✅ |
| Page design, branding | ✅ | ✅ | `set_page_design`, `set_branding` | ✅ | ✅ |
| Clear a page | ✗ | ✅ | `delete_items` with every id from `get_current_page` | ✅ | ✅ |
| Save my design as the default for new lessons | ✗ | 🔒 | Teacher only: it changes every future lesson on this device. | | |
| Star a page (Classic slide panel) | ✗ | 🔒 | Teacher only: a personal bookmark on this device, not part of the lesson. | | |

## Ink, pens and erasing

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Draw ink (pen, highlighter, any pen style) | ✗ | ✅ | `draw_stroke` (points, colour, width, brush, opacity, tool) | ✅ | ✅ |
| Write a solution in handwriting | ✅ | ✅ | `write_handwriting` | – | ✅ |
| Erase strokes | ✗ | ✅ | `delete_items` (whole strokes) | ✅ | ✅ |
| Partial erasing, the palm duster | ✗ | 🔒 | Teacher only: physical input (a rub on the board); agents delete whole strokes. | | |
| Recolour, re-thicken, change the pen style | ✗ | ✅ | `restyle_items` (color, width, brush, opacity) | ✅ | ✅ |
| Scale | ✗ | ✅ | `scale_items` | ✅ | ✅ |
| The teacher's current tool, colour, width, style | ✗ | ✅ | `set_tool` | – | ✅ |
| Smart ink snapping while drawing | ✗ | ◐ | Setting `pen.smartShapes` via `set_setting`; the snap itself needs a pen. | | |
| Laser pointer | ◐ | ✅ | `point_at` (ring or box, with a label) | – | ✅ |

## Shapes, tables, text

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Shapes, lines, arrows, diagrams | ✅ | ✅ | `add_shape` | – | ✅ |
| Tables | ✅ | ✅ | `add_table` | – | ✅ |
| Shape fill, dashed outline | ◐ at creation | ✅ | `restyle_items` (fill, dashed) | ✅ | ✅ |
| Tidy shape (a rough drawing becomes the clean shape) | ✗ | ✅ | `tidy_shapes` | – | ✅ |
| Add text | ✅ | ✅ | `add_text` | ✅ | ✅ |
| Edit text, size, colour, position | ✗ | ✅ | `update_text`, `restyle_items` (text_size, color) | ✅ | ✅ |
| Change the words inside a Smart Object slide (tap them in Prepare) | ✗ | ✅ | `edit_object_text` | ✅ | ✅ |
| Text font, weight, alignment, line height, letter spacing, box width | ✗ | ✅ | `restyle_items` (font, weight, align, line_height, letter_spacing), `update_text` (w) | ✅ | ✅ |
| Ink to text | ✅ | ✅ | `replace_items_with_text`, `replace_strokes_with_text` | ✅ | ✅ |
| Maths (LaTeX) text | ◐ | ◐ | `write_handwriting` with `$…$`; typeset LaTeX text boxes are made by the recogniser (below). | | |

## Stamps and celebrations

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Place a built-in stamp (star, tick, badge, emoji…) | ✗ | ✅ | `add_stamp` | ✅ | ✅ |
| List stamps | ✗ | ✅ | `list_stamps` (built-in, lesson, My stamps) | ✅ | ✅ |
| Make a custom stamp (SVG, emoji, label; behaviour) | ✗ | ✅ | `create_stamp` | ✅ | ✅ |
| Make a Smart stamp (agent-written logic, sandboxed) | ✗ | ✅ | `create_stamp` with `art: "smart"`, `html` | ✅ | ✅ |
| Change, delete a custom stamp | ✗ | ✅ | `update_stamp`, `delete_stamp` | ✅ | ✅ |
| Move, resize, turn, delete a placed stamp | ✗ | ✅ | `move_items`, `scale_items`, `delete_items` | ✅ | ✅ |
| Celebrate | ✗ | ✅ | `celebrate` (stars, confetti, hearts) | – | ✅ |
| The quick-menu favourites | ✗ | 🔒 | Teacher only: a personal picker; agents place stamps directly. | | |
| Import / export a stamp pack | ✗ | 🔒 | Teacher only: picks a file on the teacher's computer. Agents make stamps with `create_stamp`. | | |

## Images, PDF, media, Smart Objects

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| YouTube, trusted embeds, video and audio files | ✅ | ✅ | `add_youtube`, `add_media` | ✅ | ✅ |
| 3D models | ✅ | ✅ | `add_3d_model` (`add_model`) | ✅ | ✅ |
| Smart Objects: add, update, step, start again | ✅ | ✅ | `add_smart_object`, `update_smart_object`, `step_object` (step 0 starts again) | ✅ | ✅ / ✅ / live |
| Smart Object presets | ◐ | ◐ | Agents write their own objects (`read_object_spec`). | | |
| Insert a picture, import a PDF | ✗ | 🔒 | Teacher only: files from the teacher's computer or clipboard. (Agents draw diagrams as SVG Smart Objects or stamps.) | | |
| Crop, invert, remove white, flip, brightness, contrast, opacity, corners, replace, reset a picture | ✗ | ✅ | `edit_image` (the board draws the finished picture; `replace_with_item` or `replace_with_image` instead of the teacher's file picker) | – | ✅ |
| Move, resize, delete media and objects | ◐ delete | ✅ | `move_items`, `scale_items`, `delete_items` | ✅ | ✅ |

## Selection, arranging, undo

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Read the selection | ✅ | ✅ | `get_selection` | – | ✅ |
| Select items | ✗ | ✅ | `select_items` | – | ✅ |
| Group, ungroup | ✗ | ✅ | `group_items`, `ungroup_items` | ✅ | ✅ |
| Move | ✗ | ✅ | `move_items` | ✅ | ✅ |
| Align, distribute | ✗ | ✅ | `align_items` | ✅ | ✅ |
| Bring to front, send to back | ✗ | ✅ | `bring_to_front`, `send_to_back` (`reorder_items`) | ✅ | ✅ |
| Delete | ◐ one | ✅ | `delete_items`, `delete_item` | ✅ | ✅ |
| Turn | ✗ | ✅ | `rotate_items` (text, stamps, pictures, Smart Objects) | ✅ | ✅ |
| Lock, unlock | ✗ | ✅ | `lock_items`; a locked item refuses every other tool | ✅ | ✅ |
| Keep ink on every build step | ✗ | ✅ | `keep_ink`; ink not on the current step has `hidden: true` | ✅ | ✅ |
| Snapping guides while dragging | ✗ | 🔒 | Teacher only: physical input; agents place exactly (`align_items`, `move_items` x/y). | | |
| Duplicate items | ✗ | ✅ | `duplicate_items` | ✅ | ✅ |
| Copy and paste | ✗ | 🔒 | Teacher only: the clipboard is the teacher's; agents use `duplicate_items`. | | |
| Undo | ✗ | ✅ | `undo_last_change` (`undo`): only the agent's own newest change | – | ✅ |
| Undo / redo the teacher's history | ✗ | 🔒 | Teacher only: an agent must never take back the teacher's own work. | | |

## Modes, view, presenting

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Prepare, Teach, Student view | ✗ | ✅ | `set_mode` (leaving Student view is refused) | – | ✅ |
| Zoom, fit | ✗ | ✅ | `zoom_to`, `fit_page` | – | ✅ |
| Replay a page | ✗ | ✅ | `start_replay`, `stop_replay` | – | ✅ |
| Theme (light, dark) | ✅ | ✅ | `set_board_theme` (ui), `set_setting` | – | ✅ |
| Fullscreen, the overlay over other apps | ✗ | 🔒 | Teacher only: the browser and the OS allow it only from a user gesture. | | |
| Float over other apps (desktop app): Rupok hides behind a mini toolbar on top of every app | ✗ | ✅ | `set_float_mode` (`on`: true, false or toggle; refused in Student view and in a browser; a mode change, so the teacher is asked) | – | ✅ |
| Choose the mini toolbar's items (marker, class panel, Smart Objects) | ✗ | ✅ | `set_setting` `modes.floatMarker`, `modes.floatPartner`, `modes.floatObjects` | – | ✅ |
| Draw with the mini toolbar's marker over other apps | ✗ | 🔒 | Teacher only: ink over the teacher's screen and other programs is the teacher's hand; agents draw on the board (`draw_stroke`). | | |
| Pages drawer | ✗ | ✅ | `set_setting` `appearance.pagesPanel`, `appearance.pagesPinned` | – | ✅ |
| Page thumbnails on the left or right edge; show or hide them (the edge tab) | ✗ | ✅ | `show_pages_panel` (`open`: true, false or toggle; `side`: left or right), `set_setting` `appearance.pagesSide` | – | ✅ |
| Layout: Modern or Classic | ✗ | ✅ | `set_setting` `appearance.layout`, or `apply_dock_preset` `Classic` / `Default` | – | ✅ |
| Rearrange, resize, move the Classic islands | ✗ | ✅ | `set_dock_layout` with `style: "islands"` (each group is an island), `get_dock_layout` | – | ✅ |
| Swap the side islands (menu island left or right) | ✗ | ✅ | `swap_islands` (`swapped`: true, false, or toggle), `set_setting` `appearance.islandSwap` | – | ✅ |
| Move an island (bottom or top, left, centre, right), all islands to the top or bottom, fold one to a pill, reset | ✗ | ✅ | `move_island` (`island`, `place`, `edge`, `collapsed`, `reset`), or `set_dock_layout` groups with `place` and `collapsed` | – | ✅ |

## Library, export, save, sharing

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Workspace lessons (list, create, read) | ✅ | ✅ | `list_lessons`, `create_lesson`, `get_lesson_outline` | ✅ | – |
| The board's Library: list | ✗ | ✅ | `library_list` | – | ✅ |
| Open a lesson | ✗ | ✅ | `library_open` | – | ✅ |
| Create a lesson | ✗ | ✅ | `library_create_lesson` | – | ✅ |
| Move, rename | ✗ | ✅ | `library_move`, `library_rename` | – | ✅ |
| Move to the trash | ✗ | ✅ | `library_trash` (restorable) | – | ✅ |
| Delete forever, empty the trash | ✗ | 🔒 | Teacher only: cannot be undone. | | |
| Export PDF | ✗ | ✅ | `export_pdf` (saved in the workspace; `download` also on the board) | – | ✅ |
| Export `.rpk` | ◐ | ✅ | Lesson files in the workspace are `.rpk`; live lessons save themselves (autosave). | ✅ | ✅ |
| Choose the storage folder or browser storage | ✗ | 🔒 | Teacher only: storage location and file-system permission. | | |
| Put the open lesson in Rupok Cloud | ✗ | ✅ | `cloud_upload_lesson` → `cloud_id` (needs the teacher signed in on the board; otherwise Rupok shows them a sign-in prompt) | – | ✅ |
| A view-only link for students ("can view and copy") | ✗ | ✅ | `cloud_share_lesson` → `url`, `embed_url`. The teacher confirms in Rupok's own dialog the first time for each lesson: sharing puts the lesson in front of other people, so an agent may ask but only the teacher agrees. | – | ✅ |
| Open a lesson from Rupok Cloud by id | ✗ | ✅ | `cloud_open_lesson` (`cloud_id`); with unsaved changes the board asks | – | ✅ |
| Read a cloud lesson without opening it | ✗ | ✅ | `get_lesson_outline` with `path: "cloud:<id>"` (live op `cloud_read_lesson`; quiz cards' data islands included) | – | ✅ |
| Sign in to Rupok Cloud, editor links, turning links off, QR codes | ✗ | 🔒 | Teacher only: the teacher's cloud account, and who may change their lessons. | | |
| Plans, payments, receipts | ✗ | 🔒 | Teacher only: account and payment actions. | | |

## Organisation (Rupok Cloud teams)

A school or coaching centre on Rupok Cloud (Settings → Rupok Cloud →
Organisation). These tools are in the board's in-app AI chat (not yet in
`rupok mcp`); they run against the cloud as the signed-in teacher, so the
server's roles apply: admins manage teachers,
only the owner manages admins, seats and ownership. Every change lands in
the organisation's audit log under the teacher's name.

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Status: seats used of paid, plan, shared storage and AI credits | ✗ | ✅ | `org_status` | – | ✅ |
| Members and open invites | ✗ | ✅ | `org_list_members` (admins); asks **every time**: it sends colleagues' emails to the teacher's AI provider | – | ✅ |
| Activity (audit log) | ✗ | ✅ | `org_audit` (admins); asks **every time** (it names people) | – | ✅ |
| Invite teachers (one or many) | ✗ | ✅ | `org_invite` (`emails`, `role`); asks **every time**. The copyable links stay in the panel, not in the chat. | – | ✅ |
| Cancel an invite | ✗ | ✅ | `org_revoke_invite`; asks first | – | ✅ |
| Make a member an admin or a teacher | ✗ | ✅ | `org_set_role` (owner); asks **every time** | – | ✅ |
| Cap a member's shared AI credits | ✗ | ✅ | `org_set_credit_cap`; asks first | – | ✅ |
| Remove a member | ✗ | ✅ | `org_remove_member`; asks **every time**, even after "Always for this chat" | – | ✅ |
| Change the number of seats | ✗ | ◐ | `org_change_seats` only opens the panel with the price on screen. The board then shows a confirm button the owner must press (or, in Bangladesh, the payment page they pay on). The agent never gets the quote that confirms the price. | – | ✅ |
| Make or rename the organisation, verify a joining domain, storage caps, transfer ownership, leave | ✗ | 🔒 | Teacher only: who owns and who may join an account that holds other people's lessons. | | |

## Solve this, To text, maths, voice

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Solve this | ✅ | ✅ | `write_handwriting` (the agent is the solver) | – | ✅ |
| Show the AI working (a live card where the result will land) | ✗ | ✅ | `show_progress` | – | ✅ |
| To text (ink to text) | ✅ | ✅ | `replace_items_with_text` | ✅ | ✅ |
| Teach Rupok my handwriting | ✗ | 🔒 | Teacher only: needs the teacher's own writing (physical input). | | |
| Voice dictation | ✗ | 🔒 | Teacher only: the microphone. Language and style are settings (below). | | |
| Voice on the board (speech becomes text or an AI question) | ✗ | ✅ | `start_voice_text`, `stop_voice_text` (the board's own microphone, which the teacher allows) | – | ✅ |
| Magic pen (a diagram drawn live, layer by layer) | ✗ | ✅ | `magic_draw`, or `start_voice_text` with `mode: "draw"` | – | ✅ |
| Visualize a selection (Visualize this, Make a graph, Make a diagram, own words) | ✗ | ✅ | `magic_draw` with `about_selection: true` | – | ✅ |
| Fix this (redraw a rough drawing or handwriting clean, in place) | ✗ | ✅ | `magic_draw` with `about_selection: true, fix: true` | – | ✅ |

## Class platforms (partner panels)

A trusted learning platform's page docked beside the board
([spec/partner-panel.md](../spec/partner-panel.md)); only platforms in
Rupok's built-in registry (today Course37), only after the teacher turns
one on.

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Open the class panel, choose its side and width | ✗ | ✅ | `open_partner_panel` (`partner`, `side`, `width`); refused in Student view and while the partner is off | – | ✅ |
| Close the class panel | ✗ | ✅ | `close_partner_panel` | – | ✅ |
| Live quiz cards on slides (`rupok.quiz/1`) | ✗ | ✅ | `add_quiz_card` (the questions; it places Rupok's quiz card full slide), or `add_smart_object` / `update_smart_object` with the questions in the card's data island (rupok-smart-objects skill, "Live quiz cards"); the panel runs the quiz | ✅ | ✅ |
| Turn a partner on (and agree to what it may do) | ✗ | 🔒 | Teacher only: a permission. The consent lists what the platform can read and do on the board. | | |
| Sign in to the partner | ✗ | 🔒 | Teacher only: the teacher's account on that platform. | | |
| **Can add to the board** (notes, student ink) | ✗ | 🔒 | Teacher only: a permission for an outside platform to change the lesson. | | |
| Give a student the pen, take it back | ✗ | 🔒 | Teacher only: a permission for a person outside the room to write on the board. The panel asks; the teacher takes it back from the board's chip. | | |
| Share today's lesson with the class platform's students | ✗ | ✅ | `cloud_share_lesson` (teacher confirms), then the platform's own tool (e.g. `course37_update_live_class` with `rupokLesson`) | – | ✅ |
| "Don't ask again" for a partner's share requests, loading the panel in the background | ✗ | 🔒 | Teacher only: permissions for an outside platform (Settings → Partners). | | |

## Teaching style

The teacher's standing preferences for slides, as short Markdown, so every
agent makes slides the way they like.

| Feature | Before | Now | How | File | Live |
|---|---|---|---|---|---|
| Read the teaching style | ✗ | ✅ | `get_teaching_style` (on the board, or `teaching-style.md` in the workspace without one) | ✅ | ✅ |
| Update it from the teacher's feedback | ✗ | ✅ | `set_teaching_style` (`markdown`, ≤ 32 KiB; the AI chip's Undo puts the old one back) | ✅ | ✅ |

## Live operations

Every operation of the live protocol (`crates/rupok-live/src/op.rs`), by
where it runs. **Document** operations run in `rupok_live::apply` on the
board and on files; **board** operations run in the board app
(`apps/board/src/agentControl.ts`, `live.ts`, `snapshot.ts`).

| Operation | Runs in | Access |
|---|---|---|
| `get_page`, `get_outline`, `get_selection` | document | read |
| `snapshot` | board | read |
| `go_to_page`, `point_at` | board / document | control |
| `show_progress` | board (`aiAction/`, the working card; not saved) | control |
| `set_board_theme` | document + board | control or write |
| `add_page`, `add_page_after_current`, `add_text`, `add_smart_object`, `update_smart_object`, `add_media`, `add_model`, `delete_item`, `set_page_background`, `set_page_design`, `set_branding`, `replace_items_with_text`, `write_handwriting`, `step_object` | document | write |
| `add_shape`, `add_table` | board engine | write |
| `list_pages` | document | read |
| `move_pages`, `delete_pages`, `duplicate_pages`, `set_page_title` | document | write |
| `select_items` | document (the board selects) | control |
| `move_items`, `align_items`, `restyle_items`, `scale_items`, `rotate_items`, `group_items`, `ungroup_items`, `lock_items`, `keep_ink`, `duplicate_items`, `reorder_items`, `delete_items`, `draw_stroke`, `update_text`, `edit_object_text` | document | write |
| `edit_image` | board (`pictures.ts` draws the finished picture), then document | write |
| `list_stamps` | document + board library | read |
| `create_stamp`, `update_stamp`, `delete_stamp`, `add_stamp` | document + board library | write |
| `set_mode`, `zoom_to`, `fit_page`, `start_replay`, `stop_replay`, `celebrate`, `set_tool`, `export_pdf`, `library_open` | board | control |
| `show_pages_panel` | board (`pagesPanel.ts`; with `side` it changes a setting, so Class mode still asks) | control |
| `undo` | board | write |
| `start_voice_text`, `stop_voice_text` | board (`voice/board.ts`, the microphone) | write |
| `tidy_shapes` | board | write |
| `magic_draw` | board (`magicPen/`: the connected assistant's subscription, Rupok Cloud credits, or the teacher's own key for any provider; the result's `via` says which) | write |
| `library_list`, `get_settings`, `get_dock_layout`, `list_dock_items` | board | read |
| `library_create_lesson`, `library_move`, `library_rename`, `library_trash`, `set_setting`, `set_dock_layout`, `save_dock_preset`, `apply_dock_preset`, `swap_islands`, `move_island` | board | write |
| `open_partner_panel`, `close_partner_panel` | board (`partner/`, the class panel; not saved) | control |
| `set_float_mode` | board (`float/`, the desktop app's mini toolbar; not saved) | control |
| `cloud_read_lesson`, `get_teaching_style` | board (`cloud/share.ts`, `teachingStyle.ts`) | read |
| `cloud_share_lesson`, `cloud_open_lesson` | board (the teacher confirms in Rupok's dialog) | control |
| `cloud_upload_lesson`, `set_teaching_style` | board | write |

## Settings

Every entry of the settings registry (`apps/board/src/settings/defs/`),
except the read-only keyboard shortcut list (`keyboard.*`). *agent*: an
agent reads it with `get_settings` and changes it with `set_setting`;
the AI chip's Undo puts it back.

| Setting | Who | How, or why teacher only |
|---|---|---|
| `appearance.layout` | agent | `set_setting` |
| `appearance.islandSwap` | agent | `set_setting`, or `swap_islands` |
| `appearance.islandsReset` | agent | `move_island` with `reset: true` (this entry is a button) |
| `appearance.theme` | agent | `set_setting` |
| `appearance.accent` | agent | `set_setting` |
| `appearance.density` | agent | `set_setting` |
| `appearance.dockSide` | agent | `set_setting` |
| `appearance.iconStyle` | agent | `set_setting` |
| `appearance.pagesPanel` | agent | `set_setting` |
| `appearance.pagesSide` | agent | `set_setting`, or `show_pages_panel` with `side` |
| `appearance.pagesPinned` | agent | `set_setting` |
| `appearance.pageDesign` | agent | `set_page_design`, `set_branding` (this entry only opens the sheet) |
| `appearance.pageDesignDefault` | teacher only | Changes every future lesson on this device; agents design each lesson. |
| `pen.style` | agent | `set_setting`, or `set_tool` with `brush` |
| `pen.markerOpacity` | agent | `set_setting` |
| `pen.pressure` | agent | `set_setting` |
| `pen.smoothing` | agent | `set_setting` |
| `pen.hand` | agent | `set_setting` |
| `pen.eraserMode` | agent | `set_setting` |
| `pen.keepInkOnPage` | agent | `set_setting` |
| `pen.smartShapes` | agent | `set_setting` |
| `pen.smartRepeat` | agent | `set_setting` (accepting a faint copy is the teacher's tap; an agent draws with `draw_stroke`) |
| `pen.stampQuickMenu` | agent | `set_setting` |
| `pen.stampSounds` | agent | `set_setting` |
| `pen.inkSounds` | agent | `set_setting` |
| `pen.inkVolume` | agent | `set_setting` |
| `pen.inkSoundVoice` | agent | `set_setting` |
| `pen.stampFavorites` | teacher only | A personal picker; agents place stamps with `add_stamp`. |
| `pen.teachHandwriting` | teacher only | Needs the teacher's own handwriting (physical input). |
| `modes.teachMinimal` | agent | `set_setting` (Teach with only the small controller in the bottom-left corner) |
| `modes.shapeAfterTeach` | agent | `set_setting` |
| `modes.shapeAfterPrepare` | agent | `set_setting` |
| `modes.float` | agent | `set_float_mode` (the Float now button; desktop app) |
| `modes.floatMarker` | agent | `set_setting` (desktop app) |
| `modes.floatPartner` | agent | `set_setting` (desktop app) |
| `modes.floatObjects` | agent | `set_setting` (desktop app) |
| `modes.editor` | agent | `get_dock_layout`, `set_dock_layout` (this entry is the editor section) |
| `modes.dockReset` | agent | `apply_dock_preset` with `Default` |
| `touch.boardSize` | agent | `set_setting` |
| `touch.setup` | teacher only | The first-run steps need the teacher at the board (physical input). |
| `touch.fingers` | agent | `set_setting` |
| `touch.palmEraser` | agent | `set_setting` |
| `touch.palmSize` | agent | `set_setting` |
| `touch.eraserScale` | agent | `set_setting` |
| `touch.handCluster` | agent | `set_setting` |
| `touch.thumbScrub` | agent | `set_setting` |
| `touch.swipe` | agent | `set_setting` |
| `touch.swipeFingers` | agent | `set_setting` |
| `touch.swipeAction` | agent | `set_setting` |
| `touch.flick` | agent | `set_setting` |
| `touch.swipeSensitivity` | agent | `set_setting` |
| `touch.floatSteps` | agent | `set_setting` (extra Back and Next that float on the board in Teach) |
| `touch.floatStepsPlace` | agent | `set_setting` (left or right; dragging is the teacher's) |
| `touch.floatStepsFill` | agent | `set_setting` |
| `touch.floatStepsSize` | agent | `set_setting` |
| `touch.tapUndo` | agent | `set_setting` |
| `touch.tap2Action` | agent | `set_setting` |
| `touch.tapRedo` | agent | `set_setting` |
| `touch.tap3Action` | agent | `set_setting` |
| `touch.doubleTapFit` | agent | `set_setting` |
| `touch.longPressDock` | agent | `set_setting` |
| `touch.largeTargets` | agent | `set_setting` |
| `touch.hints` | agent | `set_setting` |
| `touch.calibrate` | teacher only | Needs the teacher's hand on the board (physical input). |
| `touch.showHintsAgain` | teacher only | Tips for the person at the board, not for an agent. |
| `files.pdfLayout` | agent | `set_setting` |
| `files.pdfSteps` | agent | `set_setting` |
| `files.pdfInk` | agent | `set_setting` |
| `files.pdfPrintFriendly` | agent | `set_setting` |
| `files.exportPdf` | agent | `export_pdf` (this entry only opens the dialog) |
| `files.quizAnswers` | teacher only | Students' answers: privacy. |
| `files.newLesson` | agent | `library_create_lesson` (this entry replaces the board) |
| `general.role` | teacher only | Who uses this device (teacher or student) is the person's choice. |
| `general.author` | teacher only | Personal data (the teacher's name). |
| `general.library` | teacher only | Storage location and file-system permission. |
| `general.saveLocation` | teacher only | Storage location (this device or the cloud account). |
| `general.cloudAccount` | teacher only | The cloud account (sign in, sign out). |
| `general.cloudUsage` | teacher only | The cloud account. |
| `general.cloudPlan` | teacher only | Plans and payments. |
| `general.cloudOrg` | teacher only | The organisation panel. Agents use the `org_*` tools (see "Organisation"); paying for seats is the owner's click. |
| `general.cloudReceipts` | teacher only | Payments. |
| `general.partners` | teacher only | Permissions and accounts: turning a partner on (and its consent), signing in to it, **Can add to the board** and giving a student the pen are the teacher's. Agents open and close the panel with `open_partner_panel` and `close_partner_panel`. |
| `general.voiceInput` | teacher only | The microphone: a permission. |
| `general.voiceLang` | agent | `set_setting` |
| `general.voiceProvider` | teacher only | Privacy: where the teacher's voice is sent. |
| `general.voicePrivacy` | teacher only | Privacy: what happens to recordings. |
| `general.voiceModel` | teacher only | Downloads a large speech model to this device. |
| `general.voiceTest` | teacher only | The microphone: a local check only the teacher runs (it listens for 3 seconds). |
| `general.voicePunctuation` | agent | `set_setting` |
| `general.voiceMode` | agent | `set_setting` |
| `general.voiceBoardMode` | agent | `set_setting` |
| `general.voiceBoardTalk` | agent | `set_setting` |
| `general.voiceBoardStyle` | agent | `set_setting` |
| `general.voiceBoardPause` | agent | `set_setting` |
| `general.voiceBoardStudent` | teacher only | Permission: whether students may ask the AI by voice. |
| `ai.connect` | teacher only | Security: pairing with an agent. |
| `ai.allowEdit` | teacher only | Permission: whether the AI may edit live. |
| `ai.handwriting` | teacher only | Privacy and AI keys: which service reads handwriting. |
| `ai.claudeKey` | teacher only | An AI key. |
| `ai.penAi` | teacher only | AI keys and credits: which service the magic pen uses and bills. An agent draws with `magic_draw` either way and sees which in its `via`. |
| `ai.chatOpen` | teacher only | Opens the chat for the person; the agent is already in it. |
| `ai.chatAgent` | teacher only | Security: which program runs on the teacher's computer. |
| `ai.chatPermissions` | teacher only | Permission: whether board edits need approval. |
| `ai.chatAllowNoPrompt` | teacher only | Permission. |
| `ai.chatAttach` | agent | `set_setting` |
| `ai.chatPosition` | agent | `set_setting` |
| `ai.solveStyle` | agent | `set_setting` |
| `ai.solveCalibrate` | teacher only | Needs the teacher's own handwriting (physical input). |
| `ai.solveSpeed` | agent | `set_setting` |
| `ai.solvePreview` | teacher only | The teacher's check on AI output: an agent never turns off its own review. |
| `ai.solveTeachStep` | agent | `set_setting` |
| `ai.solveStudents` | teacher only | Permission: whether students may use the AI. |
| `ai.classMode` | teacher only | Permission: which AI edits go through without asking. |
| `ai.preapprove` | teacher only | Permission: pre-approving tools in the teacher's own agent settings. |
| `ai.progress` | agent | `set_setting` |
| `ai.celebrate` | agent | `set_setting` |
| `ai.sound` | agent | `set_setting` |
| `ai.streamSolve` | agent | `set_setting` |
| `ai.studentsAsk` | teacher only | Permission: whether students may ask the AI. |
| `ai.studentLimit` | teacher only | Permission: how much students may ask the AI. |
| `about.info` | teacher only | Read-only information. |
| `about.updates` | teacher only | Installing app updates. |
| `about.tour` | teacher only | A walkthrough for the person at the board. |
| `about.support` | teacher only | Donations and payments. |
| `about.renderer` | teacher only | Needs a restart and can leave the board blank on some hardware. |
| `about.stats` | agent | `set_setting` |
| `about.speedTest` | teacher only | Takes over the board for a few minutes and needs the teacher to write on it. |
| `about.renderScale` | agent | `set_setting` |
| `about.wetLayer` | agent | `set_setting` |
| `about.inkTrail` | agent | `set_setting` |
| `about.flatPanels` | agent | `set_setting` |
| `about.nativeWetInk` | teacher only | An experimental native layer of the Windows app: a failure needs someone at the board. |
| `about.graphics` | teacher only | Read-only information. |

## Dock buttons

Everything that can sit on the Smart Dock (`modes.ts → TOOLBAR_ITEMS`, plus
the Shapes button). Agents place any of them with `set_dock_layout`
(`list_dock_items` lists them); the teacher does it in **Customize dock**.
What each button does is in the tables above.

| Button | Agent path for what it does |
|---|---|
| `pen` | `set_tool`, `draw_stroke` |
| `highlighter` | `set_tool`, `draw_stroke` (tool highlighter) |
| `eraser` | `delete_items` |
| `lasso` | `select_items` |
| `laser` | `point_at` |
| `text` | `add_text`, `update_text` |
| `voice` | `start_voice_text`, `stop_voice_text`, `magic_draw` |
| `magic` | `set_tool` (tool `magic`), `magic_draw` |
| `shape` | `add_shape`, `add_table` |
| `stamp` | `add_stamp`, `create_stamp` |
| `rect` | `add_shape` |
| `ellipse` | `add_shape` |
| `line` | `add_shape` |
| `arrow` | `add_shape` |
| `hand` | `zoom_to`, `fit_page` |
| `interact` | `step_object` |
| `smartink` | `set_setting` `pen.smartShapes` |
| `undo` | `undo_last_change` (the agent's own) |
| `redo` | teacher only: the teacher's history |
| `replay` | `start_replay`, `stop_replay` |
| `pager` | `go_to_page` |
| `exit` | `set_mode` |
| `celebrate` | `celebrate` |
| `pages` | `list_pages`, `show_pages_panel`, `set_setting` `appearance.pagesPinned` |
| `solve` | `write_handwriting` |
| `settings` | `get_settings`, `set_setting` |
| `shapes` | `add_shape`, `add_table` |
| `menu` | the ☰ menu's entries each have their own path: `library_create_lesson`, `library_open`, `export_pdf`, `get_settings`, `set_mode` |
| `mode` | `set_mode` |
| `toolbox` | `set_tool`, `add_text`, `add_smart_object`, `add_media`, `start_replay`, `celebrate` |
| `share` | `cloud_upload_lesson`, `cloud_share_lesson` (view-only links, the teacher confirms); editor links and turning links off are teacher only |
| `zoom` | `zoom_to`, `fit_page` |
| `addpage` | `add_page_after_current` |
| `recognize` | `set_setting` `pen.smartShapes`, `replace_items_with_text`, `write_handwriting` |
| `ai` | teacher only: Connect AI and the chat are the teacher's (the agent is already in them) |
| `partner` | `open_partner_panel`, `close_partner_panel` (turning the partner on is teacher only) |

## Adding a feature

A new user-facing feature ships with its agent path in the same pull
request (AGENTS.md, rule 8): a live op and an MCP tool (file and live where
it makes sense), docs in [ai-agents.md](ai-agents.md) and the
`rupok-live-board` skill, tests, and a row here. When an agent must not do
it, add the row as *teacher only* with the reason.
