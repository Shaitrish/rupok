# RFC 0003: Ink and build steps

| | |
|---|---|
| Status | Draft, not yet opened for comment |
| Created | 2026-12-25 |
| Author | shaitrish37 |
| Spec | [`spec/rupok-format.md` § Ink and build steps](../spec/rupok-format.md#ink-and-build-steps) (marked "proposed, pending RFC") |
| Reference | `crates/rupok-core` (`model.rs`, `doc.rs`), `crates/rupok-wasm` (`engine.rs`), `apps/board/src` (`inkSteps.ts`, `objectInk.ts`, `objectInkFrame.js`) |

## Summary

Add an optional root map `ink_steps` to `doc.loro`: for a stroke, the build
steps of a Smart Object it shows on, or that it shows on all of them.

The change is additive. No version gate changes. A reader that does not know
the map shows all ink on every step, as readers do today.

## Motivation

A teacher circles two boxes on a slide, numbers them and presses Next. The
slide replaces the boxes with a picture. The circles and numbers stay, now over
the picture, about nothing. The teacher erases them, and then Back shows the
boxes without the notes.

Ink about something that is still there must stay: an underline under the title,
or a circle round the first line of a list when Next adds the second line.

## Design

### Where it is kept

Beside the items, not in them. The entry is written when the step changes, long
after the stroke was made. As a key of the stroke it would be part of the
stroke's own history, and undoing the stroke would meet a change the user never
made.

A range of steps rather than a list of them: a step replaces a thing once, and
steps are in order. A thing that is replaced and later returns gives a stroke
that is missing on its return. That is rare, and `keep` covers it.

### Who decides

The document only says which steps. The writer decides how. The reference asks
the slide itself, at the moment of the step: a script of the board in the
object's sandboxed frame looks at what is drawn under each mark before and
after the step. The object's own code takes no part in it, the sandbox and its
policy stay as they are, and a frame can only speak for the marks it was asked
about.

- Something new on top of the mark's place, or the thing under it gone: the
  mark goes.
- The same words, picture or box, also dimmed or lit up: it stays.
- Empty slide: it goes with a mark it touches or nearly touches (a number, an
  arrow, a circle), and stays if there is none. Writing that covers more than a
  third of the slide is work of its own.

### Undo

The entries follow from an action and are not one. Writers keep them out of the
undo history, so one Undo after Next takes back the step, as before. "Keep on
every step" is the user's own action, and one undo step.

## Alternatives

- **One layer of ink for each step.** Simple, and wrong for the underline under
  the title: it would vanish on every Next.
- **Slides that say what each step replaces.** Every slide there is, and every
  tool that makes them, would have to change.
- **Ask the user.** In class there is no time for a question on each Next.

## Compatibility

- Old lesson, new reader: no map, so all ink shows. When the slide is stepped
  for the first time, ink that is there already counts as made at that step.
- New lesson, old reader: all ink shows on every step; nothing is lost.
- An old writer that deletes a stroke leaves its entry behind. Readers ignore
  it.

## Limits

- An object that draws on a canvas always looks the same from outside, so ink
  over it stays.
- On a page with several stepped objects a mark follows one of them.
