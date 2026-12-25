# Prepare as a slide editor

Status: steps 1 to 4 are built (RFC [0002](../../rfcs/0002-prepare-editing.md), proposed);
of step 5, the words are built and the pictures are not.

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
5. **Inside a Smart Object.** Change its words (`edit_object_text`), and move or
   swap its pictures (not built), without HTML. See below.

## Two decisions

**A picture's edits are baked, and the recipe is kept.** The item's `asset` is
the finished picture and a new optional `edit` map says how it was made from
the original (`src`). Every reader, old or new, and every export shows the
right picture without knowing about edits, writing over it costs nothing on a
slow smartboard, and Crop opens again with the whole original.

**One operation per action.** The toolbar runs the live operation an agent
runs (with no agent name, so the change is the teacher's own). There is no
second code path to keep in step.

## Inside a Smart Object

The HTML stays the source of truth: a change writes a new bundle and re-points
the item, as `update_smart_object` does.

- A small script of the board runs in every object's sandboxed frame
  (`apps/board/src/objectTextFrame.js`). It sleeps until the teacher taps in
  Prepare with Select. It then finds the words under the tap and shows the
  caret there.
- The frame says which words, and which of how many when they are there more
  than once. It never sends HTML, and what it says is used on its own item only.
- The operation `edit_object_text` finds these words in the HTML and changes
  only them: one undo step. An agent uses the same operation.
- Words that are one whole string in the slide's script (a quiz's questions)
  are changed there, and the slide loads again. Words a script puts together
  while running are not in the source: "ask the AI to change them".

Sandbox flags, the content policy, the SDK and the file format do not change.
Considered instead: turning a slide into separate board items (it loses build
steps and anything interactive), and AI only (no way to fix one word by hand).

Not built: moving and swapping the pictures inside a slide.
