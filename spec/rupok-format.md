# Rupok Rich Presentation Kit (`.rpk`) lesson package format

| | |
|---|---|
| **Version** | 1 (package `version` 1, document `meta.format` 1, point codec 1) |
| **Status** | Draft for Phase 0. Changes go through RFCs (see [Change process](#change-process)). |
| **Media type** | `application/vnd.rupok.lesson+zip` |
| **File extension** | `.rpk` |
| **License** | This specification is Apache-2.0 (see `spec/LICENSE`). Anyone may build compatible readers and writers. |
| **Reference implementation** | `crates/rupok-format` (package), `crates/rupok-core` (document), `crates/rupok-ink` (point codec) |

RPK stands for **Rich Presentation Kit**. A `.rpk` file is one Rupok lesson: its pages, every ink stroke with timing, text,
images and live Smart Objects. The document inside is a
[Loro](https://loro.dev) CRDT snapshot that keeps its full edit history, so
one file is the lesson, its undo history and its class recording.

The key words MUST, MUST NOT, REQUIRED, SHOULD, SHOULD NOT, RECOMMENDED, MAY
and OPTIONAL are to be read as described in RFC 2119 and RFC 8174 when, and
only when, they appear in all capitals.

## Contents

- [Conventions](#conventions)
- [Package layout](#package-layout)
- [manifest.json](#manifestjson)
- [doc.loro](#docloro)
- [Stroke points](#stroke-points)
- [Stroke width and rendering](#stroke-width-and-rendering)
- [Brushes](#brushes)
- [Stamps](#stamps)
- [Custom stamps](#custom-stamps)
- [Assets](#assets)
- [Smart Object bundles](#smart-object-bundles)
- [Thumbnails and layers](#thumbnails-and-layers)
- [Readable entries](#readable-entries)
- [Reader limits and safety](#reader-limits-and-safety)
- [Versioning and forward compatibility](#versioning-and-forward-compatibility)
- [Change process](#change-process)
- [Conformance notes](#conformance-notes)

## Conventions

| Term | Meaning |
|---|---|
| **World unit** | The page coordinate unit. 1 world unit = 1 CSS pixel at 100 % zoom. Origin is the top-left corner of the page frame; x grows right, y grows **down**. |
| **Colour** | A `u32` in `0xRRGGBBAA` order (alpha in the low byte), stored as a Loro `i64` because Loro has no unsigned type. Example: `0x1d2433ff` is stored as `488911871`. |
| **Wall-clock time** | Milliseconds since the Unix epoch (UTC), stored as a Loro `f64` (`Double`). |
| **`i64` / `f64` / `String` / `Binary`** | Loro value types. `Map`, `MovableList` are Loro containers. |
| **Number reading rule** | Where this spec says a key is `f64`, readers MUST also accept `i64`. Where it says `i64`, readers MUST also accept a non-negative, in-range `f64` (truncated). |

## Package layout

A package is a ZIP archive (PKWARE APPNOTE). Entries use the *Stored* or
*Deflate* method. ZIP64 MAY be used.

```text
mimetype                    REQUIRED  first entry, Stored, exact media type bytes
manifest.json               REQUIRED  package metadata (JSON)
README.md                   optional  what this file is + readable outline (derived)
content.md                  optional  readable outline of the lesson (derived)
content.json                optional  the same outline, structured (derived)
doc.loro                    REQUIRED  Loro snapshot with full history
assets/<blake3>.<ext>       optional  content-addressed media
objects/<bundle>/...        optional  Smart Object bundles, one directory each
thumbs/<n>.png              optional  page thumbnails (cache)
layers/<peer>.loro          optional  student annotation layers (reserved)
```

### `mimetype`

- Writers MUST write `mimetype` as the **first** entry, with the *Stored*
  method, no extra field, and content exactly
  `application/vnd.rupok.lesson+zip` (32 bytes, ASCII, no trailing newline).
  The media type then sits at byte offset 38 of the file, so tools can sniff
  it without a ZIP library, as with EPUB and ODF.
- Readers MUST reject a package with no `mimetype` entry or with any other
  content.

### Compression

Writers SHOULD deflate `manifest.json`, `doc.loro`, `layers/*` and
uncompressed media. Writers SHOULD store (not deflate) entries that are
already compressed. The reference writer stores files whose extension is one
of `png jpg jpeg webp avif gif mp3 mp4 m4a opus ogg webm woff woff2 zip pdf`,
and stores all `thumbs/*`. Readers MUST accept either method for any entry
except `mimetype`.

### Entry names

Entry names are UTF-8, use `/` as the separator and MUST satisfy the
[path rules](#path-rules). Names are case-sensitive. Directory entries (names
ending in `/`) carry no meaning; writers SHOULD NOT emit them and readers MUST
skip them. Writers MUST NOT emit two entries with the same name.

## manifest.json

A UTF-8 JSON object. It is a *summary* for file browsers, sync and search
tools that do not want to decode `doc.loro`. Where the two disagree,
`doc.loro` is authoritative.

| Key | Type | Req. | Meaning |
|---|---|---|---|
| `format` | string | yes | MUST be `"rupok-lesson"`. |
| `version` | integer (u32) | yes | Package format version. This spec defines `1`. |
| `title` | string | yes | Lesson title, copied from `meta.title`. |
| `created` | number | yes | Wall-clock creation time, copied from `meta.created`. |
| `modified` | number | yes | Wall-clock time this package was written. |
| `generator` | string | yes | Name and version of the writing software, e.g. `"rupok 0.1.0"`. |
| `pages` | integer | yes | Page count at write time. |
| `course` | object | no | Where the lesson sits in a course. Omitted when unset. |

`course` is an object whose keys are all optional strings. Writers omit empty
strings.

| Key | Meaning |
|---|---|
| `subject` | e.g. `"ICT"` |
| `course` | e.g. `"Grade 9 Computing"` |
| `chapter` | e.g. `"Number systems"` |

Example:

```json
{
  "format": "rupok-lesson",
  "version": 1,
  "title": "Binary numbers",
  "created": 1763870400000.0,
  "modified": 1763874000000.0,
  "generator": "rupok 0.1.0",
  "pages": 2,
  "course": { "subject": "ICT", "chapter": "Number systems" }
}
```

Readers MUST reject a manifest that is not valid JSON or lacks a required
key. Readers MUST ignore unknown keys. Writers SHOULD preserve unknown keys
they read.

## doc.loro

`doc.loro` is a Loro 1.x document exported in **snapshot** mode, including
the full operation history. It MUST NOT be empty.

- Writers MUST NOT export shallow or trimmed snapshots: the history is the
  class recording and the undo stack across sessions.
- Writers SHOULD enable Loro change timestamps (`set_record_timestamp(true)`).
- Each user-visible action (one stroke, one move, one page added) SHOULD be
  exactly one Loro commit, and writers SHOULD NOT merge consecutive changes
  (the reference sets the change merge interval to 0). This keeps undo,
  replay and sync deltas at action granularity.

### Root containers

```text
meta   : Map          { format, title, created }
pages  : MovableList  [ Map page, ... ]      presentation order
stamps : Map          { <stamp id>: String JSON, ... }   custom stamps (proposed; see Custom stamps)
ink_steps : Map       { <stroke id>: Map value, ... }    ink of build steps (proposed; see Ink and build steps)
```

Other root containers are reserved. Readers MUST ignore unknown root
containers and unknown keys at every level.

### `meta`

| Key | Type | Req. | Meaning |
|---|---|---|---|
| `format` | `i64` | yes | Document schema version. This spec defines `1`. |
| `title` | `String` | yes | Lesson title. |
| `created` | `f64` | yes | Wall-clock creation time. |
| `branding` | `Map` | no | The lesson's branding, shown on every page (proposed; see [Page design](#page-design)). |

Readers MUST reject a document whose `meta.format` is missing or greater than
the highest version they support.

### Pages

Each element of `pages` is a `Map`:

| Key | Type | Req. | Default when missing | Meaning |
|---|---|---|---|---|
| `id` | `String` | yes | `""` | Page id, unique within the document, opaque. |
| `title` | `String` | yes | `""` | Page title (may be empty). |
| `frame_w` | `f64` | no | absent | Slide frame width in world units. |
| `frame_h` | `f64` | no | absent | Slide frame height in world units. |
| `bg_pattern` | `String` | yes | `"plain"` | One of `plain`, `grid`, `dots`, `lines`. Readers MUST treat unknown values as `plain`. |
| `bg_color` | `i64` (colour) | yes | `0xffffffff` | Page background colour. |
| `items` | `Map<String, Map>` | yes | none | Items keyed by item id. |
| `background` | `Map` | no | absent | Background image (proposed; see [Page design](#page-design)). |
| `branding` | `Map` | no | absent | This page's own branding (proposed; see [Page design](#page-design)). |

- `frame_w` and `frame_h` are present together or absent together. When both
  are present the page is a **slide**: the frame spans `[0, frame_w] ×
  [0, frame_h]`, and presenting fits the frame to the screen. When absent, the
  page is an **infinite board**. A reader that finds only one of the two MUST
  treat the page as an infinite board.
- New pages default to a 1920 × 1080 slide, `plain`, white (`0xffffffff`).
- Page order is the order of the movable list. Moving a page is a list move,
  so concurrent edits keep the page identity.

### Page design

> **Status: proposed, pending RFC.** These keys are additive and optional;
> the reference reader and writer use them today. Readers that do not know
> them ignore them (rule 2 of [Versioning](#versioning-and-forward-compatibility))
> and show the page with its colour and pattern only.

A page can carry a background image, and a lesson (or a page) a **branding**:
a logo and a line of text drawn on the page behind the ink. Neither is an
item: they are not selected, moved, erased or replayed, and only a page
design editor changes them.

The three keys hold a `Map` **value** (one op replaces the whole map, so an
undo restores the previous design exactly). Readers MUST also accept a `Map`
container. Unknown keys inside them MUST be ignored.

**Page key `background`:**

| Key | Type | Default | Meaning |
|---|---|---|---|
| `image` | `String` | none | Asset name `<blake3>.<ext>` (see [Assets](#assets)). Required: a map without a valid name (1–128 bytes, one path segment, no control characters) is no background. |
| `fit` | `String` | `"fit"` | `fit` (whole image, as large as fits, centred), `fill` (covers the page, centred, cropped), `stretch` (exactly the page), `tile` (repeated from the top-left at the image's size, one pixel = one world unit), `center` (the image's size, centred). Unknown values read as `fit`. |
| `opacity` | `f64` | `1` | 0–1, clamped. |
| `dim` | `bool` | `false` | "Dim for readability": the page colour at 50 % opacity over the image. |

**Branding** (`meta.branding`, and the page key `branding`):

| Key | Type | Default | Meaning |
|---|---|---|---|
| `logo` | `String` | absent | Logo asset name. |
| `logo_x`, `logo_y` | `f64` | `0.025`, `0.035` | The logo's top-left corner as fractions (0–1) of the page frame's width and height. |
| `logo_w` | `f64` | `0.1` | The logo's width as a fraction of the frame width, clamped to 0.02–0.6. Its height follows the image's aspect ratio. |
| `logo_opacity` | `f64` | `1` | 0–1, clamped. |
| `school`, `teacher`, `class` | `String` | `""` | Text, at most 120 characters each (readers cut longer text on a character boundary). |
| `date` | `bool` | `false` | Show the date of the day the page is shown, printed or exported. |
| `text_pos` | `String` | `"bottom"` | `top` (header) or `bottom` (footer). |
| `text_align` | `String` | `"center"` | `left`, `center` or `right`. |
| `off` | `bool` | `false` | Page key only: no branding on this page. |

- A page shows its own `branding` when present (none when `off` is true),
  else `meta.branding`.
- **Placeholders.** `school`, `teacher` and `class` may contain
  `{name}` tokens that renderers fill in where the line is drawn, so one
  design fits every lesson and page. Names are lowercase ASCII letters:

  | Token | Becomes |
  |---|---|
  | `{lesson}` | `meta.title` |
  | `{page}`, `{pages}` | the page's 1-based number and the lesson's page count |
  | `{date}` | the date of showing, printing or exporting |
  | `{teacher}` | the teacher's name as the app knows it (empty if unknown) |
  | `{school}` | the `school` value (empty inside `school` itself) |
  | `{subject}`, `{course}`, `{chapter}` | the lesson's course: `manifest.json` `course`, or where the app keeps the lesson (empty if unknown) |

  Unknown tokens stay as written. A part that is empty after filling in is
  left out of the line, and runs of spaces collapse to one. Readable
  entries show the text as stored, tokens included.
- **Layers**, bottom to top: page colour; background image (clipped to the
  frame) and its dim wash; the `bg_pattern`; DOM items (images, text, Smart
  Objects); the branding (logo, then text); ink. Branding above the items
  keeps a logo visible on imported PDF slides.
- The text line is the set parts of `school`, `teacher`, `class` and the
  date, joined by ` · `, in a box inset 2.5 % of the frame width from the
  sides and 1.8 % of its height from the top or bottom edge, `0.026 ×
  frame height` high type (28 units on a 1080-high slide) in a box 1.6 times
  that, dark on light page colours and light on dark ones.
- A page without a frame uses a 1920 × 1080 frame at the origin for these
  layouts.
- Every asset named here is referenced: writers MUST keep it in `assets/`
  like an image item's, and store it once however many pages use it.
- A new page added after another SHOULD copy its `bg_pattern`, `bg_color`,
  frame, `background` and `branding` (the reference does).

### Items

Every item map has these keys:

| Key | Type | Req. | Default | Meaning |
|---|---|---|---|---|
| `kind` | `String` | yes | none | `stroke`, `text`, `image` or `object`. |
| `z` | `f64` | yes | `0` | Stacking order. Higher is drawn on top. |
| `created` | `f64` | yes | `0` | Wall-clock creation time. Drives replay order. |
| `locked` | `bool` | no | `false` | *Proposed, pending RFC.* The item is kept as it is: editors MUST NOT move, change, erase or delete it until the user unlocks it. It is drawn and replayed like any item. Writers omit it when false. |

**Stacking.** Items are drawn in ascending `z`. Ties are broken by item id,
compared as byte strings, so every replica agrees on the order. A new item
gets `z = (max z on the page) + 1`; "bring to front" assigns a new top `z`.

**Box geometry.** `text`, `image` and `object` items share these keys:

| Key | Type | Default | Meaning |
|---|---|---|---|
| `x`, `y` | `f64` | `0` | Top-left corner of the unrotated box, world units. |
| `w`, `h` | `f64` | `0` | Box size, world units. |
| `rot` | `f64` | `0` | Rotation in radians about the box centre. Positive is clockwise on screen (y points down). |

#### `kind: "stroke"`

| Key | Type | Req. | Default | Meaning |
|---|---|---|---|---|
| `tool` | `String` | yes | `"pen"` | `pen` or `highlighter`. Readers MUST render unknown tools as `pen`. |
| `color` | `i64` (colour) | yes | `0x000000ff` | Ink colour, including alpha. |
| `width` | `f64` | yes | `2.0` | Nominal full width in world units (see [width](#stroke-width-and-rendering)). |
| `opacity` | `f64` | yes | `1.0` | Extra opacity in `[0, 1]`, multiplied into the colour's alpha. |
| `pts` | `Binary` | yes | empty stroke | Points in the [stroke point codec](#stroke-points). |
| `ox`, `oy` | `f64` | no | `0` | Translation applied at render time. |
| `shape` | `String` | no | absent | Set when a shape tool or Smart Ink made the stroke: `rect`, `ellipse`, `line`, `arrow`, and from Smart Ink also `circle`, `square`, `triangle`, `diamond`, `pentagon`, `hexagon` or `star`; the Shapes picker (proposed, pending RFC) adds the values in [Shapes picker kinds](#shapes-picker-kinds-proposed). Readers MUST accept other values. |
| `geom` | `Map` | no | absent | Editable geometry of a shape stroke (see [Shape geometry](#shape-geometry)). |
| `brush` | `String` | no | absent | Pen style (proposed, pending RFC; see [Brushes](#brushes)). Absent is the plain pen. Readers MUST draw unknown values as a plain stroke. |

- Moving a stroke changes `ox`/`oy` and never rewrites `pts`. This keeps moves
  cheap and the recorded timing intact. Writers MAY omit `ox`/`oy` when both
  are zero.
- `shape` is a hint for editing tools. The geometry is always `pts`;
  renderers MUST draw `pts` and MAY ignore `shape` and `geom`.
- A highlighter stroke is written with pressure `1.0` at every point, so it
  has constant width.

##### Shape geometry

`geom` lets an editor resize a shape stroke without stretching its line:
it transforms the geometry and regenerates `pts` from it at the same
`width`. It is in the same coordinate frame as `pts` (the drawn shape is
moved by `ox`/`oy` like the points), and is an optional, additive key:
readers that don't know it just draw `pts`.

| Key | Type | Req. | Default | Meaning |
|---|---|---|---|---|
| `kind` | `String` | yes | none | `rect`, `ellipse`, `line`, `arrow` or `poly`. |
| `x`, `y` | `f64` | yes | none | See below. |
| `w`, `h` | `f64` | yes | none | See below. |
| `rot` | `f64` | no | `0` | Rotation in radians about the box centre, clockwise on screen. |
| `v` | `List<f64>` | for `poly` | empty | Vertices `[x0, y0, x1, y1, …]` normalised to the box (0..1). |
| `fill` | `i64` (colour) | no | absent | *Proposed, pending RFC.* Fill colour of a closed shape (`rect`, `ellipse`, `poly`, `stadium`, `rrect`, `callout`, `table`), including alpha. Drawn inside the closed outline `pts` traces (a `table`: its box), even-odd, **under all ink** of the page, at the shape's place among non-ink items. Readers that don't know it draw no fill. |
| `dash` | `bool` | no | `false` | *Proposed, pending RFC.* Draw the outline dashed: `pts` is cut by arc length into dashes `2.5 × width + 8` long with gaps `1.8 × width + 7` (world units). Readers that don't know it draw the outline solid. Writers omit it when false. |

- `rect`, `ellipse`, `poly`: `x`, `y` is the top-left corner of the
  unrotated box and `w`, `h` (≥ 0) its size. An ellipse is inscribed in
  the box; a `poly` is the closed polyline through its vertices in order (a
  pentagram lists its five tips in star order), at least 3 vertices, at
  most 64.
- `line`, `arrow`: the segment from (`x`, `y`) to (`x + w`, `y + h`); `w`
  and `h` may be negative. For `arrow` the second end is the tip.
- A writer that changes `pts` other than by regenerating them from `geom`
  MUST remove `geom`. Moving a stroke changes only `ox`/`oy`, so `geom`
  stays valid. Resizing a shape stroke rewrites `pts` (and `geom`) in one
  change and resets `ox`/`oy`; regenerated points keep the stroke's
  pressure and spread its original duration over their arc length, so replay
  timing is unchanged.
- Readers MUST treat a malformed `geom` (missing or non-finite numbers,
  an odd or oversized `v`, an unknown `kind`) as absent, and MUST ignore
  unknown keys inside it.

###### Templates (Smart Ink)

Smart Ink also writes *template* kinds. They use the box like `rect` (the
unrotated box, turned by `rot` about its centre) unless noted, with the
numbers below in `v`. `pts` is always the drawn template, so a reader that
knows none of them still shows it. A part a single polyline cannot draw
(a cell's second plate) is a second stroke with the same `kind` and box,
told apart by `v`; related strokes and their text labels share a `group`.

| `kind` | `shape` | `v` |
|---|---|---|
| `axes` | `axes` | `[ox, oy, ux, uy]`: origin and tick spacing as fractions of `w` / `h`. Arrows on +x (right) and +y (up). |
| `numberline` | `numberline` | Pairs `[t, n]`: a tick at fraction `t` of `w`, labelled `n` (−16…16). The line is at `y + h/2`; `h` may be 0. |
| `stadium` | `terminator` | none. Straight sides joined by half circles. |
| `arc` | `angle` | `[a0, sweep]`: radians, from `a0` (clockwise on screen) through `sweep`, on the ellipse inscribed in the box. |
| `table` | `table` | Pairs `[axis, f]`: a divider across the box, upright at fraction `f` of `w` (`axis` 0) or level at fraction `f` of `h` (`axis` 1). |
| `gate-and`, `gate-nand`, `gate-or`, `gate-nor`, `gate-xor`, `gate-xnor`, `gate-not` | `and-gate`, … | `[inputs, part]`. Facing +x before `rot`; pins at the box's left (inputs) and right (output). XOR/XNOR: part 1 is the back curve with the input pins. |
| `resistor` | `resistor` | `[lead, teeth]`: lead length as a fraction of `w`, number of zig-zag points. |
| `cell` | `cell` | `[part, lead]`: part 0 is the left lead and long plate, part 1 the short plate and right lead. |
| `bulb` | `bulb` | none. A circle of radius `h/2` with an X and leads to both sides. |
| `switch` | `switch` | `[part, pivot, contact, flip]`: fractions of `w`; the wire is at the bottom (`flip` 0) or top. Part 1 is the right lead. |
| `harpoon` | `equilibrium` | none. A segment like `arrow` with one barb on the left of travel; ⇌ is two of them in a group. |
| `path` | `graph-quad`, `graph-sine`, `graph-exp` | Points normalised to the box, like `poly`, drawn as an open smooth curve (uniform Catmull–Rom). |
| `polyline` | `right-angle` | Points normalised to the box, drawn as an open polyline. |

Smart Ink also stores `shape` values `parallelogram` (a `poly`),
`graph-line` (a `line` grouped with `axes`), `venn` (`ellipse` circles in a
group) and `benzene` (a `poly` hexagon with an `ellipse` or `line` strokes
in a group).

###### Shapes picker kinds (proposed)

> **Status: proposed, pending RFC.** Additive like the templates: `pts`
> is always the drawing, so a reader that knows none of these still shows
> the shape.

The board's Shapes picker writes these box kinds (the box turned by `rot`
like `rect`). `v` has an even length, like every `geom`.

| `kind` | `shape` | `v` |
|---|---|---|
| `rrect` | `rounded-rect` | `[r, 0]`: corner radius as a fraction of `min(w, h)` (0..0.5). |
| `callout` | `callout` | `[tx, ty]`: the tail's tip as fractions of `w` / `h` (`ty` ≥ 1, below the box); a rounded body with a tail from its bottom edge. |
| `brace` | `brace` | `[side, 0]`: `0` `{` (cusp left), `1` `}`, `2` cusp at the top, `3` cusp at the bottom. |
| `arrow2` | `double-arrow` | none. An arrow along the box's centre line with heads at both ends. |
| `carrow` | `curved-arrow` | none. A quadratic curve from the box's bottom-left to its bottom-right corner bulging to the top edge, with a head at the end. |

It also stores these `shape` values on existing kinds: `square`,
`circle`, `right-triangle`, `trapezoid`, `parallelogram` (`poly`, `rect`,
`ellipse`), the flowchart `process` (`rect`), `decision` (`poly`),
`data` (`poly`, input/output) and `terminator` (`stadium`), `venn`
(`ellipse` circles in a group), `table-header` (a filled `rect` under a
table's first row, grouped with it), and `table`, `numberline` and `axes`
with their labels as text items in a group.

`from`, `to` (`String`, optional): on a `line` or `arrow`, the ids of the
items its first and second end are attached to (a *connector*). An editor
that moves or resizes one of those items SHOULD move the attached end with
it, in the same change; a connector moved without its items SHOULD drop
the links. Readers MUST treat an id that names no item as no link, and
copies of a connector start without links.

#### `kind: "text"`

Box geometry, plus:

| Key | Type | Req. | Default | Meaning |
|---|---|---|---|---|
| `text` | `String` | yes | `""` | Plain text. `\n` is a line break. |
| `size` | `f64` | yes | `32.0` | Font size in world units. |
| `color` | `i64` (colour) | yes | `0x000000ff` | Text colour. |
| `latex` | `bool` | no | `false` | `text` is LaTeX maths (no delimiters), shown typeset (KaTeX subset). Readers that can't typeset show `text` as is. Writers omit it when false. |
| `hand` | `bool` | no | `false` | Shown in a handwritten face (Rupok uses Atma Light). Readers without one show the text in their usual face. Writers omit it when false. |
| `stamp` | `String` | no | absent | A classroom stamp (proposed, pending RFC; see [Stamps](#stamps)). `text` holds what a reader without stamps shows. |
| `font`, `weight`, `align`, `line`, `spacing` | | no | absent | How the text is set (proposed, pending RFC; see [Text style](#text-style)). |

##### Text style

> **Status: proposed, pending RFC.** Additive, optional keys
> ([draft RFC 0002](../rfcs/0002-prepare-editing.md)). A reader that does not
> know them shows the same words in its usual look.

| Key | Type | Default | Meaning |
|---|---|---|---|
| `font` | `String` | absent | `serif`, `geometric` or `mono`: a kind of face, not a font file. Absent is the reader's usual face. Readers MUST show unknown names in the usual face. |
| `weight` | `i64` | absent | Weight, 100 to 900 as in CSS. Absent is the reader's usual weight. |
| `align` | `String` | absent | `left`, `center` or `right`. The text is set in its box: each line is aligned in the width `w`, and lines wrap at `w`. Absent: lines start at the left edge and `w` does not limit them. |
| `line` | `f64` | absent | Line height as a multiple of `size`, 0.8 to 3. |
| `spacing` | `f64` | absent | Extra space after each letter as a fraction of `size`, -0.1 to 1. |

- A value of the wrong type or out of range reads as absent.
- `hand` wins over `font`. Stamps and `latex` text ignore these keys.
- Letter spacing MUST NOT break shaping: scripts that join letters (Bangla)
  are spaced between clusters, or not at all.

#### `kind: "image"`

Box geometry, plus:

| Key | Type | Req. | Default | Meaning |
|---|---|---|---|---|
| `asset` | `String` | yes | `""` | Asset name `<blake3>.<ext>`; the bytes are at `assets/<asset>`. |
| `media` | `Map` | no | absent | Makes the image the poster of a video, an audio clip or a web embed. See [Media items](#media-items). |
| `edit` | `Map` | no | absent | How `asset` was made from an original picture (proposed, pending RFC; see [Edited pictures](#edited-pictures)). |

##### Edited pictures

> **Status: proposed, pending RFC.** An additive, optional key
> ([draft RFC 0002](../rfcs/0002-prepare-editing.md)). A reader that does not
> know it shows `asset`, which is the finished picture.

`asset` always holds the **finished** picture: cropped, inverted and so on.
Every reader draws `asset` and nothing else, so a reader never needs `edit` to
show the page. `edit` lets an editor open the picture again with nothing lost.

| Key | Type | Req. | Default | Meaning |
|---|---|---|---|---|
| `src` | `String` | yes | none | Asset name of the original picture. |
| `crop` | `List` of 4 `f64` | no | the whole picture | `[x, y, w, h]`: the part of the original that shows, as fractions of its width and height. |
| `white` | `f64` | no | absent | White becomes see-through. The value, 0 to 1, is how far from white still counts. |
| `invert` | `bool` | no | `false` | Light becomes dark and dark light; hues stay. |
| `brightness`, `contrast` | `f64` | no | `1` | 0 to 3; 1 changes nothing. |
| `flip` | `String` | no | absent | `h` (left and right swapped), `v` (top and bottom) or `hv`. |
| `radius` | `f64` | no | `0` | Corner radius as a fraction of the finished picture's shorter side, 0 to 0.5. |
| `opacity` | `f64` | no | `1` | 0 to 1. |

- The steps apply in the order of the table. Turning is not a step: it is the
  item's `rot`.
- Writers MUST write `asset` and `edit` together, MUST omit steps that change
  nothing, and MUST omit `edit` when `asset` is the original itself.
- Readers MUST treat a malformed `edit` (no `src`, a wrong type, a number out
  of range) as absent.
- When `src` is not in the package, an editor starts from `asset`.
- `edit` on an item with `media` has no meaning; readers ignore it.

##### Media items

> **Status: proposed, pending RFC.** An additive, optional key, approved for
> the reference implementation; the normative wording below is a draft for
> the format RFC (see ROADMAP).

A **media item** is an `image` item with a `media` map. Its `asset` is the
**poster**: the picture shown before it plays, offline, in thumbnails and in
PDF exports. A reader that does not know `media` shows the poster as a plain
image, so older readers degrade gracefully, and writers MUST always give a
media item a poster.

| Key | Type | Req. | Default | Meaning |
|---|---|---|---|---|
| `type` | `String` | yes | none | `youtube`, `video`, `audio` or `web`. |
| `src` | `String` | yes | none | `youtube`, `web`: a canonical `https` link (below). `video`, `audio`: an asset name `<blake3>.<ext>`; the clip is at `assets/<src>`. At most 2048 bytes. |
| `title` | `String` | no | `""` | Title for people and the readable outline. At most 300 bytes. |
| `site` | `String` | no | `""` | The trusted site of a `web` embed (`phet`, `geogebra`, `desmos`, `google`, `wikipedia`, `khan`), or `youtube`. |
| `start`, `end` | `f64` | no | absent | Play from / to, seconds, in `[0, 86400]`; `end > start` when both are present. |
| `muted` | `bool` | no | `false` | Start muted. |
| `loop` | `bool` | no | `false` | Play again from `start` at the end. |
| `autoplay` | `bool` | no | `false` | Start playing when the page is shown while presenting. |

- Writers omit `title`, `site` and the flags when empty or false.
- `youtube` links are stored as `https://www.youtube.com/watch?v=<id>` (an
  11-character id); `web` links in the canonical form of their site.
- Readers MUST treat a malformed `media` map (a missing `type` or `src`, an
  unknown `type`, non-finite or out-of-order times) as absent: the item is
  then its poster image. Readers MUST ignore unknown keys inside it.
- A clip named by `src` is an asset like any other (content-addressed,
  sniffed by content, never trusted by extension). Readers SHOULD accept
  MP4/M4A, WebM, Ogg, MP3 and WAV. The reference writer refuses clips over
  200 MiB.
- **Hosts never embed `src` as is.** A host that plays `youtube` and `web`
  items MUST re-check the link against its own allowlist of trusted sites
  and build the frame URL itself; it MUST NOT load a link from a package in
  a frame that shares the host's origin. The reference allowlist and URL
  builder is `crates/rupok-format/src/media.rs`: YouTube (played from
  `youtube-nocookie.com`), PhET, GeoGebra, Desmos, published Google
  Slides/Docs/Sheets/Forms, Wikipedia and Khan Academy. Links to other sites
  are not embedded.
- 3D models are not media items: they are Smart Objects (a viewer bundle with
  the model inside), see `spec/smart-object.md`.

#### `kind: "object"` (Smart Object)

Box geometry, plus:

| Key | Type | Req. | Default | Meaning |
|---|---|---|---|---|
| `bundle` | `String` | yes | `""` | Bundle id; the bundle is at `objects/<bundle>/`. |
| `title` | `String` | yes | `""` | Display title (layers panel, accessibility). |
| `step` | `i64` (u32) | yes | `0` | Current build step, `0 ≤ step ≤ steps`. See `spec/smart-object.md`. |
| `state` | `String` | no | absent | JSON text the object saved with `rupok.state.save()`. At most 256 KiB. |

Several items MAY share one bundle. Each item has its own `step` and `state`.

#### Ink and build steps

> **Status: proposed, pending RFC**
> ([RFC 0003](../rfcs/0003-ink-and-build-steps.md)). The container is additive
> and optional; a reader that does not know it shows all ink on every step.

A step of a Smart Object can replace what the user drew about. The root map
`ink_steps` says which steps a stroke is about. Its key is the stroke's item
id; its value is a Map **value** (not a container), one of:

| Value | The stroke shows |
|---|---|
| `{ keep: true }` | always. The user chose this. |
| `{ object: String, from: i64, to?: i64 }` | while `from <= step <= to`, where `step` is that of the item `object` on the same page. Without `to`: from `from` on. |
| none | always. |

- Readers MUST show a stroke whose `object` is not a Smart Object on the same
  page, and MUST ignore an entry whose id is not a stroke.
- A stroke in a group that also has an item of another kind (a label, a
  picture) MUST be shown whatever its entry says: the drawing is one thing.
- A stroke that does not show stays in the document. Readers MUST NOT let it
  be selected, erased or moved while it does not show, and SHOULD keep it in
  exports of the step it belongs to.
- When `step` changes from `p`, writers SHOULD give each such stroke of the
  page that has no entry `{ object, from: p }`: until then a stroke without one
  was made at the current step.
- How a writer finds out what a step replaced is up to it. The entries it
  writes for this follow from the step and SHOULD NOT be undo steps of their
  own; `keep` is one.
- Duplicating a page copies the entries, with the ids of the copies.

### Ids

Page and item ids are opaque strings. Readers MUST NOT parse them. The
reference writer generates `<base36(peer id)>-<base36(counter)>`, for example
`396ebcagx1dr1-5`. Loro gives each session a random 64-bit peer id, so ids from
different devices do not collide. Writers MUST keep page ids unique within a
document and item ids unique within a page.

### Replay

- The **item timeline** of a page is its items sorted by `created`, ties broken
  by id. Point *i* of a stroke happened at `created + dt[i]` (see
  [Stroke points](#stroke-points)), so a player can redraw a class stroke by
  stroke and point by point.
- Writers SHOULD set a stroke's `created` to the wall-clock time of its first
  point (pen down).
- Erased items are gone from the current state but remain in the Loro history.
  A player that must show ink that was later erased uses the history, for
  example by checking out earlier versions. Loro change timestamps give the
  wall-clock time of each change.

### Example

The JSON view (`get_deep_value`) of a small document. `pts` is shown as a byte
array; in Loro it is a `Binary` value.

```json
{
  "meta": { "format": 1, "title": "Binary numbers", "created": 1763870400000.0 },
  "pages": [
    {
      "id": "396ebcagx1dr1-1", "title": "",
      "frame_w": 1920.0, "frame_h": 1080.0,
      "bg_pattern": "plain", "bg_color": 4294967295,
      "items": {
        "396ebcagx1dr1-2": {
          "kind": "stroke", "z": 1.0, "created": 1763870401000.0,
          "tool": "pen", "color": 488911871, "width": 3.0, "opacity": 1.0,
          "pts": [1, 3, 192, 2, 128, 5, 128, 0, 16, 23, 153, 8, 48, 7, 255, 8]
        },
        "396ebcagx1dr1-3": {
          "kind": "text", "z": 2.0, "created": 1763870402000.0,
          "x": 96.0, "y": 64.0, "w": 800.0, "h": 80.0, "rot": 0.0,
          "text": "Place values", "size": 48.0, "color": 488911871
        },
        "396ebcagx1dr1-4": {
          "kind": "image", "z": 3.0, "created": 1763870403000.0,
          "x": 0.0, "y": 0.0, "w": 320.0, "h": 240.0, "rot": 0.0,
          "asset": "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262.png"
        },
        "396ebcagx1dr1-5": {
          "kind": "object", "z": 4.0, "created": 1763870404000.0,
          "x": 320.0, "y": 270.0, "w": 1280.0, "h": 720.0, "rot": 0.0,
          "bundle": "binary-counter", "title": "Binary counter",
          "step": 0, "state": "{\"value\":5}"
        }
      }
    },
    {
      "id": "396ebcagx1dr1-6", "title": "Board",
      "bg_pattern": "grid", "bg_color": 4261214207,
      "items": {}
    }
  ]
}
```

The second page has no `frame_w`/`frame_h`, so it is an infinite board.

## Stroke points

The `pts` value of a stroke is a compact, versioned byte string. Typical cost
is 4 to 6 bytes per point.

### Layout (codec version 1)

```text
u8             version      = 1
varint         n            number of points, n ≤ 1,048,576 (2^20)
repeat n times:
  zigzag-varint  dx         quantised x, delta from the previous point
  zigzag-varint  dy         quantised y, delta from the previous point
  u8             p          pressure × 255
  varint         ddt        milliseconds since the previous point
```

| Primitive | Definition |
|---|---|
| `varint` | Unsigned LEB128: 7 data bits per byte, least significant group first, high bit set on every byte except the last. At most 10 bytes for a `u64`. |
| `zigzag-varint` | A signed `i64` `v` mapped to `u64` as `(v << 1) ^ (v >> 63)` (arithmetic shift), then written as a `varint`. Decoding: `(u >> 1) ^ -(u & 1)`. So 0→0, −1→1, 1→2, −2→3, … |

### Encoding

For each point, in stroke order, with `qx_prev = qy_prev = 0` and
`dt_prev = 0` before the first point:

1. **Position.** `qx = round(x × 16)`, `qy = round(y × 16)` (quantum
   1/16 world unit; `round` is half away from zero). Write
   `dx = qx − qx_prev` and `dy = qy − qy_prev`. The first point's delta is
   therefore its absolute position.
2. **Pressure.** `p = round(clamp(pressure, 0, 1) × 255)` as one byte.
3. **Time.** `dt` is milliseconds since the stroke started (`u32`). Writers
   MUST make it non-decreasing: `dt' = max(dt, dt_prev)`. Write
   `ddt = dt' − dt_prev`.

Writers MUST write `version = 1` and MUST NOT write bytes after the last
point.

### Decoding

1. Read `version`. An empty buffer or a version other than `1` is an error.
2. Read `n`. Readers MUST reject `n > 1,048,576` **before** allocating.
3. For each point: `x = Σdx / 16`, `y = Σdy / 16`, `pressure = p / 255`,
   `dt = Σddt`, clamped to `u32::MAX`.
4. Running out of bytes inside the header or a point is an error.
5. Bytes after the *n*-th point are reserved for future revisions. Version 1
   readers MUST ignore them.

A stroke whose `pts` fails to decode is corrupt.

### Worked example

Three points:

| # | x | y | pressure | dt (ms) |
|---|---|---|---|---|
| 0 | 10.0 | 20.0 | 0.5 | 0 |
| 1 | 10.5 | 19.25 | 0.6 | 8 |
| 2 | 12.0 | 19.0 | 1.0 | 16 |

| Field | Value | Zigzag | Bytes |
|---|---|---|---|
| version | 1 | | `01` |
| n | 3 | | `03` |
| P0 dx | qx = 160, dx = 160 | 320 | `C0 02` |
| P0 dy | qy = 320, dy = 320 | 640 | `80 05` |
| P0 p | round(127.5) = 128 | | `80` |
| P0 ddt | 0 | | `00` |
| P1 dx | qx = 168, dx = 8 | 16 | `10` |
| P1 dy | qy = 308, dy = −12 | 23 | `17` |
| P1 p | round(153.0) = 153 | | `99` |
| P1 ddt | 8 | | `08` |
| P2 dx | qx = 192, dx = 24 | 48 | `30` |
| P2 dy | qy = 304, dy = −4 | 7 | `07` |
| P2 p | 255 | | `FF` |
| P2 ddt | 8 | | `08` |

Result, 16 bytes:

```text
01 03 C0 02 80 05 80 00 10 17 99 08 30 07 FF 08
```

Decoding gives back the positions and times exactly; P0's pressure becomes
128 / 255 ≈ 0.50196. An empty stroke encodes as `01 00`.

## Stroke width and rendering

Stored strokes MUST look the same in every conforming renderer, so the width
mapping is part of the format (users tune the *input* pressure curve, which is
not stored).

```text
MIN_WIDTH_RATIO = 0.35
radius(p, width) = 0.5 × width × (0.35 + 0.65 × clamp(p, 0, 1))
```

At `p = 0` the line is 35 % of `width`; at `p = 1` it is exactly `width`.
Example: `width = 4` gives radius 0.7 at `p = 0` and radius 2.0 at `p = 1`.

Renderers MUST draw a stroke as:

1. **Geometry.** Point *i* is the disc centred at `(x[i] + ox, y[i] + oy)`
   with radius `radius(p[i], width)`. Consecutive points are joined by the
   convex hull of their two discs (a tapered capsule). A one-point stroke is a
   single disc. The stroke is the union of these shapes.
2. **Colour.** Fill with the stroke colour, alpha = `A × clamp(opacity, 0, 1)`,
   where `A` is the colour's alpha byte.
3. **Coverage.** The union is composited once. A translucent stroke MUST NOT
   get darker where it overlaps itself.

Renderers MAY enforce a minimum on-screen radius (the reference uses about
0.6 device pixels) so zoomed-out ink stays visible.

## Brushes

> **Status: proposed, pending RFC.** The `brush` key is additive and
> optional; the reference writer emits it today. A reader that ignores it
> draws the stroke as described in [Stroke width and
> rendering](#stroke-width-and-rendering), which is always readable ink.

`brush` names how a stroke's points become ink. Values are short lowercase
ASCII words (`a-z`, `0-9`, `-`, at most 32 bytes); writers MUST NOT write
other values and readers MUST treat them as absent. Writers omit the key for
the plain pen. Readers MUST draw a value they do not know as a plain stroke
and MUST keep it when they rewrite the stroke.

Each brush changes only what is listed. Everything is a function of the
stored points and the page position, never of how densely the stroke is
sampled, so a stroke looks the same however it is simplified.

| Value | Radius at a point (`w` = `width`, `p` = pressure) | Look |
|---|---|---|
| `ballpoint` | `0.5 w` | Constant width. |
| `fountain` | `radius(p, w) × (0.16 + 0.84 × a)` | A flat nib at −0.698 rad: `a = |d × n|`, where `n = (cos −0.698, sin −0.698)` and `d` is the unit direction from the point one `w` back along the path (or the first point) to this point; before the path has gone `0.25 w`, the direction of its first stretch longer than 0.5. |
| `marker` | `0.5 w × (0.45 + 0.55 × a)` | The same with a chisel at −1.05 rad. Usually written with `opacity` < 1. |
| `pencil` | `0.5 w × (0.6 + 0.4 p)` | A fine paper grain lowers the coverage. |
| `chalk` | `radius(p, w)` | A broken edge and dusty body from a texture scaled to `w`. |
| `brush` | `0.5 w × (0.15 + 0.85 p) × taper` | Tapered ends: `taper = 0.12 + 0.88 × (1 − (1 − t)²)` with `t = min(1, s / 3w)`, `s` the distance along the path to the nearer end. A soft edge about a third of the radius deep. |
| `dashed` | `radius(p, w)` | Round-capped dashes along the path: centres at `w + k × 4w` of distance from the first point, each dash's straight part `2w` long. |
| `dotted` | `radius(p, w)` | Dots centred every `2w` of distance, starting at the first point. |
| `neon` | `radius(p, w)` | A light core and a glow reaching `1.6 ×` the radius past the line. |
| `rainbow` | `radius(p, w)` | The colour's hue turns once every `max(40 w, 160)` world units of distance, starting at red; the colour's alpha and `opacity` still apply. |

`radius(p, w)` is the plain-pen radius. `magic` (disappearing ink) is a
board-only style and is never written. Strokes with `dashed`, `dotted` or
`rainbow` are written unsimplified, so the pattern does not shift; writers
SHOULD do the same. Renderers that cannot draw a texture or a glow MAY
approximate it (the reference PDF export draws pencil and chalk as the plain
shape at 80–85 % opacity and the glow as a wider translucent outline).

## Stamps

> **Status: proposed, pending RFC.** The `stamp` key on text items is
> additive and optional; the reference writer emits it today.

A stamp is a text item with a `stamp` key naming its picture: `star`,
`tick`, `cross`, `heart`, `question`, `badge` (a numbered circle; `text` is
the number), `excellent`, `good-job`, `try-again`, `important` (pills
showing `text`), `arrow-right`, `arrow-down`, `arrow-left`, `arrow-up`,
`thumbs-up`, `hundred`, `trophy` and `emoji` (`text` is the emoji). Values
follow the `brush` naming rules. The stamp fills its box (`x`, `y`, `w`,
`h`, `rot`) in `color` (emoji keep their own colours). `text` MUST be what a
reader without stamps should show instead (`⭐`, `✅`, `Excellent!`, the
number or the emoji), and `size` about `0.7 h`. Readers that do not know a
stamp value draw `text`. Replay shows a stamp at its `created` time, like
any item.

## Custom stamps

> **Status: proposed, pending RFC.** The root `stamps` map is additive and
> optional; the reference writer emits it today. A reader that ignores it
> draws a custom stamp's `text` (its emoji, label or name), which is always
> readable.

A teacher (or their AI agent) can define stamps of their own. A lesson
stores the definitions its stamps use in the root container `stamps`, a
`Map` from stamp id to the definition as a JSON `String` (at most 256 KiB).
Ids follow the `brush` naming rules (`a-z`, `0-9`, `-`, at most 32 bytes)
and MUST NOT be a built-in stamp name. Readers MUST skip entries that are not
strings, have a bad id, are too large or do not parse.

| Key | Type | Meaning |
|---|---|---|
| `name` | string, 1–40 chars | Shown in palettes. |
| `keywords` | string[] (≤ 12, each ≤ 24 chars) | Search words. |
| `art` | `svg`, `emoji`, `text` or `smart` | What the stamp shows. |
| `svg` | string (≤ 64 KiB) | `art: svg`: SVG markup, sanitised as for page design (no scripts, event handlers, external references, animation or `foreignObject`). `currentColor` takes the placement's `color`. Readers MUST draw it as an image (never inline in a document that can run script). |
| `emoji` | string | `art: emoji`. |
| `text` | string, 1–24 chars | `art: text`: a pill with this label, in `color`. |
| `color` | `#rrggbb` | Default colour. |
| `size` | number, 24–600 | Default height in world units. |
| `behavior` | map | Optional, all keys optional: `animation` (`none`, `pop`, `sparkle`, `bounce`, `spin`, `fade-in`), `burst` (`none`, `stars`, `confetti`, `hearts`, `sparkles`), `burst_colors` (≤ 6 `#rrggbb`), `counter` (bool: draw the placement's number among this stamp's placements on the page, in stacking order), `sound` (`none`, `chime`, `pop`, `ding`, `tada`, `clap`, `whoosh`), `fade_after` (1–600 s: an interactive reader removes a stamp placed in that session after this long). Readers MAY ignore behaviour. |
| `bundle` | string | `art: smart`: the Smart Object bundle (`objects/<bundle>/`) that is the stamp. |
| `width`, `height` | number, 40–800 | `art: smart`: the placement's size. |

Placements:

- `svg`, `emoji` and `text` stamps are text items whose `stamp` key is the
  definition's id ([Stamps](#stamps)); `text` is the emoji, the label or the
  name, and `size` about `0.7 h`.
- A `smart` stamp is an object item placing its `bundle` (see Smart stamps
  in smart-object.md). Bundles are shared by every placement and
  deduplicated by content.

Writers SHOULD store only definitions the lesson uses; a stamp and its new
definition are written in one change.

## Assets

Media referenced by items lives under `assets/`, named by content:

```text
assets/<hash>.<ext>
  hash = lowercase hex of the 32-byte BLAKE3 hash of the file bytes (64 chars)
  ext  = 1–8 lowercase ASCII letters or digits; "bin" when unknown
```

- Writers MUST name assets this way. Identical bytes get the same name, so an
  image used on ten pages is stored once.
- The reference writer derives `ext` from the given extension by keeping
  ASCII letters and digits, taking the first 8 and lowercasing (`"PNG"` →
  `png`).
- Image items, page backgrounds and branding logos reference assets by
  name without the `assets/` prefix.
- Readers SHOULD NOT trust that the name matches the content. A reader MAY
  verify the hash and MUST then treat a mismatch as a missing asset.
- An asset that nothing references (no item, page `background` or
  branding `logo`) is garbage. Writers MAY drop it. The `src` of an image's
  `edit` counts as a reference.
- Readers MUST NOT pick a decoder from the extension alone. They MUST sniff
  the content and refuse types they do not support.

## Smart Object bundles

Each directory `objects/<bundle>/` holds one Smart Object bundle. The format
of a bundle (its `manifest.json`, entry HTML, sandbox, bridge and validation)
is defined in [`spec/smart-object.md`](smart-object.md).

- `<bundle>` is one path segment. Writers SHOULD use `[a-z0-9-]{1,64}`.
- Every bundle directory MUST contain `manifest.json`. A reader that cannot
  parse a bundle's manifest MUST treat that bundle as missing.
- Entries directly under `objects/` (no bundle directory) are not part of any
  bundle. Readers MUST ignore them.
- Object items reference bundles by `<bundle>`.
- Bundles are untrusted code. Hosts MUST validate a bundle and run it only in
  the sandbox described in `spec/smart-object.md`. Reading a package MUST NOT
  execute anything.

## Thumbnails and layers

- `thumbs/<n>.png`: OPTIONAL PNG previews of pages, where `<n>` is the
  0-based page index at write time. They are a cache: readers MUST tolerate
  missing or stale thumbnails and MUST NOT treat them as content.
- `layers/<peer>.loro`: **reserved** for per-student annotation layers (a
  student's ink on top of a teacher's lesson, kept separate from the lesson
  document). Each is a Loro snapshot. Its internal layout will be defined by a
  future revision. Readers MUST NOT fail because of layers. Writers MUST
  preserve layers they read.

## Readable entries

> **Status: proposed, pending RFC.** These entries are additive and
> optional; the reference writer emits them today. The normative wording
> below is a draft for the format RFC (see ROADMAP).

A package MAY carry three plain-text entries at the top level so that
people, file browsers, search tools and language models can understand a
lesson without a Loro library:

| Entry | Content |
|---|---|
| `README.md` | UTF-8 Markdown. Starts with: *This is a Rupok lesson (Rich Presentation Kit, `.rpk`).* followed by links to the format (`https://rupok.app/rpk/`) and the agent skill (`https://rupok.app/skills/read-rpk.md`), then the outline (cut at about 24 KiB with a pointer to `content.md`). |
| `content.md` | UTF-8 Markdown outline of the lesson (below). At most about 128 KiB. |
| `content.json` | The same outline as JSON (below). At most 128 KiB. |

The name `README.md` is chosen over `LLM.md` because every person, file
manager, code host and model already treats a README as "read this first".

**Derived, never authoritative.** They are generated from `doc.loro` (plus
`manifest.json` and the object bundles) every time a package is written.

- Writers that emit them MUST regenerate all three on every write and MUST
  NOT copy them unchanged from a package they read. The reference writer
  places them right after `manifest.json`, deflated.
- Readers MUST NOT treat them as content: where they disagree with
  `doc.loro`, `doc.loro` wins. A reader MAY ignore them entirely, and MUST
  accept packages without them.
- They MUST NOT contain personal data beyond what `manifest.json` and the
  lesson's visible content hold: no object `state`, no Loro peer ids or
  history, no author identity.
- Writers SHOULD cap text (the reference keeps 1000 bytes per text item, 80
  entries of each kind per page, 300 pages) and mark the outline as
  truncated when they do.

**Outline.** The lesson's branding text, if any (school, teacher, class,
whether the date shows, and the logo's entry path: the branding is visible
on every page, so it is lesson content, not personal data beyond it). Then
per page its background image and own branding, and in reading order (top
to bottom, then left to right):

- typed `text` (LaTeX text as display maths);
- handwriting as a count of freehand pen strokes and highlighter strokes,
  plus, where an offline recogniser read a cluster of ink as maths with
  high confidence, the LaTeX it read, marked as a machine reading;
- shapes and Smart Ink templates by `shape` value and plain-English name
  (`axes` → "coordinate axes", `and-gate` → "AND gate"), in stacking order;
- images by entry path (`assets/<asset>`) and size;
- media items (proposed, pending RFC) by kind, title, link (`youtube`, `web`)
  or clip entry path (`video`, `audio`), and start/end times;
- Smart Objects by title, step count, the bundle's `description` and the
  entry HTML path (`objects/<bundle>/<entry>`).

**`content.json`** is an object with `format` (`"rupok-lesson-content"`),
`version` (`1`), `about`, `spec`, `title`, `created` and `modified` (ISO
8601 UTC, from the manifest), `generator`, optional `course`, `page_count`,
`truncated`, optional `branding` (`{school?, teacher?, class?, date?,
logo?}`, the lesson's) and `pages`. Each page has `number` (1-based),
optional `title`, `layout` (`slide` with `width`/`height`, or `board`),
`background` (the pattern), optional `background_image`, `branding` (the
page's own) and `branding_hidden`, `text`
(`[{text, latex?}]`), `ink` (`{strokes, highlighter?, recognized?:
[{latex, confidence, strokes}]}`), `shapes` (`[{kind, name, count}]`),
`images` (`[{file, width, height}]`), optional `media` (`[{kind, title?,
url?, file?, site?, start?, end?, poster?}]`, proposed, pending RFC) and
`objects` (`[{title, bundle, steps, description?, html?}]`). Readers MUST
ignore unknown keys.

## Reader limits and safety

A `.rpk` file can come from anyone (a shared link, an e-mail, a student).
Readers MUST treat every package as untrusted input.

### Path rules

Every entry name MUST satisfy all of the following. Readers MUST reject the
whole package if any non-directory entry violates them.

- not empty, and at most 512 bytes;
- does not start with `/`;
- contains no `\` and no control characters (Unicode `Cc`);
- every `/`-separated segment is non-empty and is neither `.` nor `..`.

Writers SHOULD additionally keep names portable: no `:`, no segment ending in
`.` or a space, and no Windows device names (`CON`, `NUL`, …). A reader that
extracts entries to a file system MUST also refuse names that would escape
the target directory on that platform (for example drive prefixes like `C:`
on Windows).

### Size and count limits

| Limit | Value | Check |
|---|---|---|
| Entries | ≤ 50,000 | central directory count, before reading |
| One entry, uncompressed | ≤ 1 GiB (2^30 bytes) | declared size, and again while reading |
| All entries, uncompressed | ≤ 4 GiB (2^32 bytes) | running total while reading |
| Points per stroke | ≤ 1,048,576 | point codec header |
| Smart Object bundle | ≤ 25 MiB (all files) | Smart Object validation |
| Smart Object `state` | ≤ 256 KiB | bridge |

- Readers MUST NOT trust declared sizes (zip bombs). They MUST cap the number
  of bytes actually inflated per entry and in total, and stop at the limit.
- Readers MUST NOT pre-allocate more than a bounded amount per entry based on
  declared sizes (the reference caps it at 64 MiB).
- Readers MUST reject a package with duplicate entry names, because ZIP tools
  disagree about which copy wins.
- Writers SHOULD stay within these limits so every reader can open the file.

### Other safety rules

- Reading MUST NOT execute code, follow links or fetch from the network.
- Smart Objects run only in the sandbox from `spec/smart-object.md`.
- A corrupt item MUST NOT stop the rest of the document from loading.
  Readers SHOULD skip it and report it.

## Versioning and forward compatibility

There are four independent version gates:

| Gate | Where | Current | Reader rule |
|---|---|---|---|
| Package | `manifest.json` `version` | 1 | Reject if greater than supported. |
| Document | `doc.loro` `meta.format` | 1 | Reject if missing or greater than supported. |
| Point codec | first byte of `pts` | 1 | Treat the stroke as corrupt if unknown. |
| Smart Object | bundle `manifest.json` `schema` | 1 | See `spec/smart-object.md`. |

Rules:

1. **Additive changes keep the version.** New optional keys, new optional
   entries, new `bg_pattern` values and new item kinds are additive.
2. **Readers MUST ignore what they do not understand**: unknown ZIP entries,
   unknown manifest keys, unknown root containers, unknown keys in `meta`,
   pages and items, and items with an unknown `kind` (skip them for rendering
   and hit-testing).
3. **Writers MUST preserve what they do not understand** when they rewrite a
   package or edit a document: unknown entries, unknown manifest keys, and
   unknown keys and items in the Loro document. Loro preserves unknown
   document data automatically as long as the writer edits the document
   in place.
4. **Breaking changes bump a version.** A change that would make a current
   reader misread data (a key's meaning or type changes, a required key is
   added, the codec layout changes) MUST bump the relevant gate.
5. **Defaults are part of the format.** A reader that meets a missing key MUST
   use the default listed in this spec.

## Change process

This spec is a contract between independent implementations, so it changes
deliberately:

1. Open an issue describing the problem.
2. Write an RFC as a pull request (see `CONTRIBUTING.md`). It states the
   change, the version impact, a migration path and test vectors.
3. Change the spec, the reference implementation and the tests **in the same
   pull request**. The spec and `crates/rupok-format`, `crates/rupok-core` and
   `crates/rupok-ink` MUST NOT drift apart.

Editorial fixes (typos, clearer wording with no change in meaning) do not need
an RFC.

## Conformance notes

Known gaps between this spec and the reference implementation at the time of
writing. Each is a bug in the implementation, not in the spec, and is tracked
for fixing:

- **Unknown item kinds** make `Lesson::items()` fail for the whole page
  (`CoreError::Corrupt("unknown kind …")`). A stroke with undecodable `pts`
  does the same. The spec requires skipping them.
- **Duplicate entry names** are accepted; the last copy silently wins.
- **`mimetype`** is checked for presence and content, but not for being the
  first entry.
- **`manifest.format`** is not checked against `"rupok-lesson"`.
- **Unknown ZIP entries and unknown manifest keys** are ignored on read (as
  required) but dropped on rewrite. The spec says writers preserve them.
- **A bundle with a missing or invalid `manifest.json`** makes
  `Package::read` fail for the whole package. The spec says to treat that
  bundle as missing.
- **Writer limits.** `Package::write` does not enforce the reader limits, so it
  can produce a file that `Package::read` rejects (for example an asset over
  1 GiB).
- **Point codec varints.** Overlong varints (more than 64 bits of payload) are
  truncated, not rejected. Trailing bytes are ignored, which matches the
  spec.
- **Thumbnails** are read and written, but nothing generates them yet.
