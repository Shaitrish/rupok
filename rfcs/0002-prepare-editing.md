# RFC 0002: Editing in Prepare (edited pictures, text style, lock)

| | |
|---|---|
| Status | Draft, not yet opened for comment |
| Created | 2026-12-25 |
| Author | shaitrish37 |
| Spec | [`spec/rupok-format.md` § Items](../spec/rupok-format.md#edited-pictures) (`locked`, Text style, Edited pictures; marked "proposed, pending RFC") |
| Reference | `crates/rupok-core` (`model.rs`, `doc.rs`), `crates/rupok-live` (`items.rs`), `apps/board/src` (`pictureEdit.ts`, `pictures.ts`, `handFont.ts`, `components/EditControls.tsx`) |
| Roadmap | [prepare-editor](../docs/roadmap/prepare-editor.md) |

## Summary

Add optional keys to items in `doc.loro`:

- `edit` on an `image`: how the finished picture in `asset` was made from an
  original, so that it can be edited again;
- `font`, `weight`, `align`, `line` and `spacing` on a `text`;
- `locked` on any item.

The change is additive. No version gate changes. A reader that does not know
the keys shows the finished picture, the same words in its usual look, and an
item that can be moved.

## Motivation

A teacher prepares a dark lesson from a textbook. The scan is white, has the
page number and half of the next exercise in it, and shines in a dark room.
Today the teacher opens another app, crops and inverts the picture, saves it
and adds it again, and starts over when the crop was too tight.

A title cannot be centred or set bold. A diagram placed behind the writing
moves when the lasso touches it.

These are everyday edits in any slide editor. A lesson must carry them, so
that a shared `.rpk` looks the same on another device and in the PDF.

## Design

### Edited pictures

`asset` is always the finished picture. `edit` is a `Map` **value** with the
name of the original (`src`) and the steps from it. The table, the order of
the steps and the reader rules are in the spec.

The alternative, storing only the steps and letting each reader apply them,
was rejected for three reasons:

- An older reader would show the white, uncropped original in the middle of a
  dark class.
- Removing white and inverting while keeping hues is work on every pixel. Done
  at drawing time it costs frames on a slow smartboard, where the pen matters
  most.
- Thumbnails, PDF export, snapshots for an AI and third-party readers would
  each need the same picture code, and would differ.

The price is a second file in the package. The original was there already, and
identical bytes are stored once.

One edit writes `asset`, `edit` and, when the crop changed, the box, in one
commit: one undo step. Two people editing one picture at once resolve as
last-writer-wins on each key, so `asset` and `edit` could come from different
people. The page then shows one of the two finished pictures, and the next
edit starts from the recipe that won. Nothing is lost.

`crop` is in fractions of the original, so it does not depend on the size on
the page. The box of the item is the box of the finished picture. Cropping
keeps the picture's scale on the page; it cuts, it does not zoom.

### Text style

Five flat keys rather than one map, like `size`, `color` and `hand`: two
people changing the font and the alignment both keep their change.

`font` names a kind of face (`serif`, `geometric`, `mono`), not a font file. A
lesson stays small and shows on a device without that font, and each reader
picks a face that covers its scripts. Names can be added; unknown ones show
the usual face.

`align` also says that the text is set in its box and wraps at `w`. Text
without it keeps today's behaviour exactly, so no old lesson reflows.

### Lock

`locked: true` on an item. Editors do not move, change, erase or delete it. A
user can always unlock it; it protects from accidents, not from people. An
agent is refused with a message that says how to unlock.

## Compatibility

**Version gates.** None change (rule 1 of Versioning).

**Old readers, new files.** They ignore the keys (rule 2). Pictures look
right. Text shows in the usual face from the left edge, and long aligned text
may run past its box. Locked items can be moved.

**Old writers rewriting new files.** Loro keeps the unknown keys (rule 3). An
old Rupok keeps only assets it knows to be used, so it drops the original
named by `src`. The finished picture stays. A new reader that does not find
`src` edits from the finished picture: the earlier crop can no longer be
widened. An old Rupok that restyles or moves an item does not touch the keys.

**New readers, old files.** Nothing to migrate.

## Test vectors

Asset names are shortened: `<scan>` is the original, `<dark>` the finished
picture.

```json
{
  "a": {
    "kind": "image", "z": 1.0, "created": 1766620800000.0,
    "x": 250.0, "y": 330.0, "w": 680.0, "h": 520.0, "rot": 0.0,
    "asset": "<dark>.png",
    "edit": { "src": "<scan>.png", "crop": [0.14, 0.12, 0.72, 0.78], "white": 0.15, "invert": true }
  },
  "b": {
    "kind": "text", "z": 2.0, "created": 1766620800000.0,
    "x": 120.0, "y": 90.0, "w": 1680.0, "h": 120.0, "rot": 0.0,
    "text": "শ্রেণি বর্তনী", "size": 96.0, "color": 4059297279,
    "weight": 700, "align": "center", "line": 1.2,
    "locked": true
  }
}
```

| Stored | What a reader uses |
|---|---|
| `edit: {"crop": [0, 0, 1, 1]}` (no `src`) | no `edit`; the picture is `asset` |
| `edit: {"src": "../x.png"}` | no `edit` (not one path segment) |
| `edit: {"src": "<scan>.png", "crop": [0.5, 0, 0.8, 1]}` | no `edit` (runs past the right edge) |
| `edit: {"src": "<scan>.png", "opacity": 7}` | no `edit` |
| `font: "papyrus"` | the usual face |
| `weight: 5000` | the usual weight |
| `line: 0` | the usual line height |
| `locked: 1` | not locked |

Tests: `crates/rupok-core/src/doc.rs` (round trip, malformed values),
`crates/rupok-live/src/agent_ops_tests.rs` (one undo step, locked items
refused), `apps/board/test/picture-edit.test.ts` (crop and pixel steps).

## Alternatives

- **Steps only, applied by each reader:** see Edited pictures.
- **Finished picture only, no recipe:** simplest, but a crop could not be
  widened again, and inverting a JPEG twice loses quality.
- **One `style` map on text:** two people changing different settings at once
  would lose one of them.
- **Font files in the package:** exact looks everywhere, at the price of size,
  licences and one more untrusted input.

## Unresolved questions

1. Should `locked` name what is locked (moving only, or everything)? This
   draft locks everything.
2. Should a writer drop the original when the teacher asks for a small file?
   The page stays right; only editing again is lost.
3. Rich text (one bold word in a sentence) is out of scope. It needs a text
   container and its own RFC.
