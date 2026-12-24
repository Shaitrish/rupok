//! Guides: while a selection is dragged in Prepare it lines up with the page
//! and with the items around it, as in any slide editor.
//!
//! The lines are read once, at the start of a drag. The board draws the ones
//! the selection sits on ([`Engine::guides`]).

use super::*;

/// How near an edge or a centre has to be to pull, screen px.
const REACH_PX: f32 = 7.0;
/// A press that hardly moved is a tap: it never jumps to a guide.
const TAP_PX: f32 = 3.0;
/// Most items to line up with.
const MAX_ITEMS: usize = 300;

/// A position to line up with on one axis, and the span on the other axis
/// of what it belongs to.
#[derive(Clone, Copy)]
struct Line {
    at: f32,
    span: [f32; 2],
}

#[derive(Default)]
pub(super) struct Snap {
    on: bool,
    /// Vertical lines (x), then horizontal ones (y), of the drag in progress.
    lines: Option<[Vec<Line>; 2]>,
    /// The guides the selection is on: flat `[x0, y0, x1, y1, …]`.
    guides: Vec<f32>,
}

impl<S: InkSink> Engine<S> {
    /// Snapping is for laying a page out: on in Prepare, off in class.
    pub fn set_snap(&mut self, on: bool) {
        self.snap.on = on;
    }

    /// The guides to draw, flat `[x0, y0, x1, y1, …]` in world units.
    pub fn guides(&self) -> &[f32] {
        &self.snap.guides
    }

    pub(super) fn snap_end(&mut self) {
        self.snap.lines = None;
        self.snap.guides.clear();
    }

    fn snap_lines(&self) -> [Vec<Line>; 2] {
        let mut out = [Vec::new(), Vec::new()];
        let mut add = |b: [f32; 4]| {
            for axis in 0..2 {
                let (lo, hi) = (b[axis], b[axis + 2]);
                let span = [b[1 - axis], b[3 - axis]];
                for at in [lo, (lo + hi) / 2.0, hi] {
                    out[axis].push(Line { at, span });
                }
            }
        };
        if let Some(f) = self.slide_frame() {
            add([0.0, 0.0, f.w as f32, f.h as f32]);
        }
        let moving: HashSet<&str> = self.selection.iter().map(String::as_str).collect();
        self.scene
            .ordered()
            .into_iter()
            .rev()
            // Handwriting has no edges worth lining up with; shapes do.
            .filter(|it| match &it.data {
                ItemData::Stroke(s) => s.geom.is_some(),
                _ => true,
            })
            .filter(|it| !moving.contains(it.id.as_str()))
            .take(MAX_ITEMS)
            .for_each(|it| add(it.data.aabb()));
        out
    }

    /// `total` (how far the selection was dragged), moved onto the nearest
    /// line within reach on each axis.
    pub(super) fn snap_move(&mut self, total: [f32; 2]) -> [f32; 2] {
        self.snap.guides.clear();
        let zoom = self.camera.zoom.max(1e-4);
        if !self.snap.on || total[0].hypot(total[1]) * zoom < TAP_PX {
            return total;
        }
        let Some(b) = self.scene.bounds_of(&self.selection) else {
            return total;
        };
        let lines = match self.snap.lines.take() {
            Some(l) => l,
            None => self.snap_lines(),
        };
        let mut t = total;
        let mut on: [Option<Line>; 2] = [None, None];
        for axis in 0..2 {
            let (lo, hi) = (b[axis] + total[axis], b[axis + 2] + total[axis]);
            let mut best = REACH_PX / zoom;
            for l in &lines[axis] {
                for p in [lo, (lo + hi) / 2.0, hi] {
                    let d = l.at - p;
                    if d.abs() < best {
                        best = d.abs();
                        t[axis] = total[axis] + d;
                        on[axis] = Some(*l);
                    }
                }
            }
        }
        for (axis, l) in on.into_iter().enumerate() {
            if let Some(l) = l {
                let across = 1 - axis;
                let lo = l.span[0].min(b[across] + t[across]);
                let hi = l.span[1].max(b[across + 2] + t[across]);
                self.snap.guides.extend(if axis == 0 {
                    [l.at, lo, l.at, hi]
                } else {
                    [lo, l.at, hi, l.at]
                });
            }
        }
        self.snap.lines = Some(lines);
        t
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::tests::{MockSink, draw, engine};

    fn text_at(e: &mut Engine<MockSink>, x: f64, y: f64) -> ItemId {
        e.add_text_box(x, y, 200.0, "Word", 40.0, 0x1c2024ff, 1.0)
            .expect("a text box")
    }

    /// Drag the selected item by its middle; its left edge afterwards.
    fn drag(e: &mut Engine<MockSink>, dx: f32, dy: f32) -> f32 {
        let b = e.selection_bounds().unwrap();
        let c = [(b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0];
        draw(e, 1, PointerKind::Mouse, c, [c[0] + dx, c[1] + dy]);
        e.selection_bounds().unwrap()[0]
    }

    #[test]
    fn a_drag_in_prepare_lines_up_with_the_items_around_it() {
        let mut e = engine();
        text_at(&mut e, 300.0, 200.0);
        let id = text_at(&mut e, 700.0, 500.0);
        e.set_tool(ToolKind::Lasso);
        e.select(vec![id.clone()]);
        // Off, as in Teach: it lands where it was dropped.
        assert!((drag(&mut e, -396.0, 0.0) - 304.0).abs() < 0.1);
        assert!(e.undo());
        e.select(vec![id]);
        // On, as in Prepare: the left edges meet.
        e.set_snap(true);
        assert!((drag(&mut e, -396.0, 0.0) - 300.0).abs() < 0.1);
        assert!(e.guides().is_empty(), "the guides go when the drag ends");
        // One drag, one undo step.
        assert!(e.undo());
        assert!((e.selection_bounds().unwrap()[0] - 700.0).abs() < 0.1);
        // A tap that wobbles does not jump to a guide.
        assert!((drag(&mut e, 2.0, 0.0) - 702.0).abs() < 0.1);
    }

    #[test]
    fn a_drag_shows_the_guide_it_is_on() {
        let mut e = engine();
        let id = text_at(&mut e, 700.0, 500.0);
        e.set_tool(ToolKind::Lasso);
        e.set_snap(true);
        e.select(vec![id]);
        let b = e.selection_bounds().unwrap();
        let (cx, cy) = ((b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0);
        e.pointer_down(1, cx, cy, 0.5, 0.0, PointerKind::Mouse, 0, 0.0);
        // The page is 1920 wide: its middle is at 960.
        let to = [963.0, f64::from(cy + 90.0)];
        e.pointer_move(1, &[to[0], to[1], 0.5, 10.0], &[], 10.0);
        let g = e.guides().to_vec();
        assert!(
            g.chunks(4)
                .any(|l| (l[0] - 960.0).abs() < 0.1 && l[0] == l[2]),
            "{g:?}"
        );
        e.pointer_cancel(1, 20.0);
        assert!(e.guides().is_empty());
    }

    #[test]
    fn a_locked_item_stays_put() {
        let mut e = engine();
        let id = text_at(&mut e, 300.0, 200.0);
        let op = format!(r#"{{"op":"lock_items","item_ids":["{id}"]}}"#);
        crate::live::apply(&mut e, &op, "", 1.0).unwrap();
        e.set_tool(ToolKind::Lasso);
        e.select_all();
        assert!(e.selection().is_empty(), "select all leaves it out");
        // A tap still picks it, so it can be unlocked.
        draw(
            &mut e,
            1,
            PointerKind::Mouse,
            [340.0, 220.0],
            [340.0, 220.0],
        );
        assert_eq!(e.selection(), [id.clone()]);
        draw(
            &mut e,
            1,
            PointerKind::Mouse,
            [340.0, 220.0],
            [460.0, 220.0],
        );
        e.select(vec![id.clone()]);
        e.move_items(&[id.clone()], 50.0, 0.0);
        e.delete_selection();
        e.set_eraser_mode(EraserMode::Everything);
        e.set_tool(ToolKind::Eraser);
        draw(
            &mut e,
            1,
            PointerKind::Mouse,
            [250.0, 220.0],
            [520.0, 220.0],
        );
        e.clear_page();
        let items = e.lesson.items(&e.page).unwrap();
        assert_eq!(items.len(), 1);
        let ItemData::Text(t) = &items[0].data else {
            panic!()
        };
        assert_eq!((t.geom.x, t.geom.y), (300.0, 200.0));
    }
}
