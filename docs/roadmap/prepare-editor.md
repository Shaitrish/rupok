# Prepare as a slide editor

Status: steps 1 to 4 are built (RFC [0002](../../rfcs/0002-prepare-editing.md), proposed);
step 5 waits for the maintainer's choice of approach.

A teacher who lays out slides in Canva should find the same everyday tools in
Rupok's Prepare mode, and should be able to ask the AI in the sidebar for each
of them. Teach mode stays as it is.

## What Prepare already did

| Area | By hand | By an agent |
|---|---|---|
| Select | tap, lasso, select all, groups | `select_items`, `get_selection` |
| Move, resize | drag, corner and side handles, arrow keys | `move_items`, `scale_items` |
| Order | bring to front | `bring_to_front`, `send_to_back` |
| Align, distribute | – | `align_items` |
| Group, merge, duplicate, delete | toolbar and keys | `group_items`, `ungroup_items`, `delete_items` |
| Text | write, edit in place, colour, size | `add_text`, `update_text`, `restyle_items` |
| Shapes, tables | fill, dash, rows and columns, cell text | `add_shape`, `add_table`, `restyle_items` |
| Media, page design, branding | dialogs | `add_media`, `set_page_design`, `set_branding` |
| Smart Objects | place, move, resize, use | `add_smart_object`, `update_smart_object` |

Missing: everything about a picture except its box; a text's font, weight,
alignment and spacing; turning anything but a stamp; guides; a lock; align
buttons; and any way into a Smart Object but its HTML.

The in-app chat (`apps/board/src/apiTools.ts`) also lacked the arranging and
restyling tools the MCP server has.

## Order

1. **Pictures.** Crop, invert, remove white, flip, brightness, contrast,
   opacity, corners, replace. `edit_image`.
2. **Text.** Font, weight, alignment, line height, letter spacing, size and
   editing in place. `restyle_items`.
3. **Placing.** Turn, snapping guides, align and distribute buttons, back and
   front, lock. `rotate_items`, `lock_items`, `duplicate_items`.
4. **The chat.** Every one of these in the in-app chat's tools, running the
   same live operation as the button.
5. **Inside a Smart Object.** Change its words, and move or swap its pictures,
   without HTML. See below; not built.

## Two decisions

**A picture's edits are baked, and the recipe is kept.** The item's `asset` is
the finished picture and a new optional `edit` map says how it was made from
the original (`src`). Every reader, old or new, and every export shows the
right picture without knowing about edits, writing over it costs nothing on a
slow smartboard, and Crop opens again with the whole original.

**One operation per action.** The toolbar runs the live operation an agent
runs (with no agent name, so the change is the teacher's own). There is no
second code path to keep in step.

## Inside a Smart Object (proposal)

The HTML stays the source of truth, and only the format's existing
`update_smart_object` path writes it.

- The host numbers the elements written in the object's HTML and loads the
  same sandboxed frame with an edit script in place of the lesson's clicks.
- The teacher taps words to type, and drags, resizes or swaps a picture. The
  frame reports "element 12, new text"; it never sends HTML.
- The host checks the report (a known element, plain text, numbers in range),
  applies it to its own inert copy of the source, validates that and saves it
  as a new bundle: one undo step.
- What a script draws while running (a canvas, a chart) is not in the source.
  It is shown as "drawn by the slide: ask the AI".
- An agent gets the same through one operation that lists the numbered parts
  and changes them.

Sandbox flags, the content policy and the file format do not change.
Considered instead: turning a slide into separate board items (it loses build
steps and anything interactive), and AI only (no way to fix one word by hand).
