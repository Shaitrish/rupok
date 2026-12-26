# RFC 0004: Pictures of Smart Objects in the lesson

| | |
|---|---|
| Status | Draft, waiting for approval. `spec/rupok-format.md` is not changed yet |
| Created | 2026-12-26 |
| Author | shaitrish37 |
| Spec | `spec/rupok-format.md` § Thumbnails and layers (text below) |
| Reference | `apps/board/src/library/zip.ts` (`readPictures`, `patchLesson`), `apps/board/src/slidePictures.ts`, `crates/rupok-format/src/package.rs` (`Package::other`) |

## Summary

Add an optional folder `pictures/` to the package: one small picture of each
Smart Object at its last step, and an index that says what each was taken of.

The change is additive. No version gate changes. A reader that does not know
the folder ignores it.

## Motivation

A lesson of 23 Smart Object slides shows 23 thumbnails. To draw one, the board
runs the slide in a hidden frame, about a second each, and it did so every time
the lesson was opened. The slides had not changed since the day before.

Everything else on a thumbnail (ink, text, pictures, the background) is drawn
from the document in a moment. Only the Smart Object has to run to be seen.

## Design

### Proposed text

> - `pictures/`: OPTIONAL pictures of Smart Objects, for thumbnails. They are a
>   cache: readers MUST tolerate missing or stale ones and MUST NOT treat them
>   as content.
>   - `pictures/<item>.webp` or `pictures/<item>.png` shows the object item
>     `<item>` (its id, `[A-Za-z0-9_-]{1,64}`) at its last step, about 560
>     pixels wide. It is at most 2 MiB.
>   - `pictures/index.json` maps each item id to
>     `{"bundle": string, "mark": string, "type": "webp" | "png"}`: the bundle
>     the picture was taken of, a fingerprint of how it looked, and the file's
>     extension. Files that are not in the index are ignored.
>   - `mark` is the CRC-32, in base 36, of the UTF-8 text
>     `<files>` + `\n` + `<look>`. `<files>` is `<path>:<CRC-32 in decimal>` of
>     every file of the bundle except `manifest.json`, sorted, joined by `|`;
>     the CRC-32 is the one in the ZIP directory. `<look>` is the JSON text
>     `[state, w, h, background]`: the item's `state` or `""`, its size rounded
>     to whole numbers, and the page colour as `"#rrggbb"`.
>   - A picture whose `mark` does not match is stale. A reader MAY show it until
>     it has a new one.
>   - Writers MUST leave out pictures of bundles that are not in the package.

### Why the object and not the page

`thumbs/<n>.png` is already reserved for pictures of whole pages. They would go
stale all the time:

- a stroke on the slide changes the page's picture, but not the object's. With
  page pictures, every pen stroke in class would make the slide run again;
- `<n>` is the page's place, so moving a page makes the rest wrong;
- a page is drawn from the document and the object's picture together, so the
  thumbnail is always as new as the ink on it.

`thumbs/0.png`, the cover in the Library, stays. It now shows the slide.

### Who takes them

The board, once, when nobody is using it: not while presenting, and only after
a pause without a press, key, scroll, pen or build step. Any of these drops the
picture under way. An agent or the command line writes no pictures; the board
adds them the first time the lesson is open in Prepare and left alone. That
write is not an edit: the document and the manifest's `modified` stay.

## Alternatives

- **`thumbs/objects/…`.** Rupok Cloud refuses any name in `thumbs/` other than
  `<n>.png`, so lessons with pictures could not be uploaded.
- **Inside the bundle (`objects/<bundle>/…`).** Two items can share a bundle and
  look different, and a cache does not belong in the object's own files.
- **On the device instead of in the file.** Every device would take them again,
  and a lesson carried to the classroom PC would arrive without them.

## Compatibility

- Old lesson, new reader: no folder, so pictures are taken once.
- New lesson, old reader: the folder is ignored. Rupok before this change drops
  it when it saves, and the next newer version takes the pictures again.
- An agent that changes a slide leaves its old picture behind. The bundle's
  files no longer match `mark`, so it is taken again; the others are kept.
- `Package` now writes unknown entries back as they came, as § Versioning, rule
  3, has always asked. The conformance note about it can go.

## Size

A real lesson of 23 slides (8.3 MB), at 480 pixels wide: 211 KB in WebP, 887 KB
in PNG. WebKit cannot write WebP from a canvas, so the macOS and Linux apps
write PNG.

## Test vectors

`apps/board/test/lesson-pictures.test.ts` and
`unknown_entries_survive_read_then_write` in `crates/rupok-format`.

## Unresolved questions

- Rupok Cloud gets the folder with a whole-file upload, not with the small
  updates while a lesson is edited: one request for each picture would use up
  the user's uploads per minute.
