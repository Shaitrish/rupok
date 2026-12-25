//! The native ink layer's arithmetic (native_ink.rs), free of Windows so it is
//! tested everywhere: which contacts are on the digitiser, which of them is
//! the stroke the board started, and where the pen will be when the frame
//! reaches the glass.
//!
//! Positions are pixels of the screen unless said otherwise; times are
//! milliseconds of any one clock per source.

use serde::Deserialize;

/// How far ahead of the newest sample the wet ink is drawn. The digitiser,
/// the compositor and the panel together take longer than this, so the ink
/// closes on the pen without passing it.
pub const PREDICT_MS: f64 = 20.0;
/// Never predict further than this, whatever the speed.
const MAX_AHEAD_PX: f32 = 140.0;
/// The pen's speed is measured over this long a stretch.
const SPEED_MS: f64 = 16.0;
/// A contact the board has not claimed by now is not ink (a button, a palm,
/// another app): its path is not kept.
const CLAIM_MS: f64 = 600.0;
/// A stroke's press and its contact are at most this far apart: a board's
/// touch calibration, which raw reports do not have, moves them.
const CLAIM_PX: f32 = 60.0;
/// The browser's samples lie on the contact's path within this much.
const SAME_PATH_PX: f32 = 28.0;
/// Some panels stop reporting at a lift instead of saying so: a contact
/// silent for this long that nobody writes with is over.
const SILENT_MS: f64 = 150.0;
/// Longest path kept for one contact.
const MAX_TRACE: usize = 200_000;

/// One sample: position, pressure 0..=1, time.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sample {
    pub x: f32,
    pub y: f32,
    pub p: f32,
    pub t: f64,
}

/// What the board says about a stroke it started (nativeInk.ts).
#[derive(Clone, Debug, Deserialize)]
pub struct StrokeStart {
    pub seq: u32,
    pub rgb: [u8; 3],
    /// The page on screen: left, top, right, bottom, client pixels.
    pub clip: [f32; 4],
    /// The press: x, y (client pixels), pressure, time.
    pub point: [f64; 4],
    /// Client pixels of the page's (0, 0), and pixels per page unit.
    pub view: [f32; 3],
    /// The camera's zoom (CSS pixels per page unit).
    pub zoom: f32,
    /// Pen width in page units.
    pub width: f32,
    pub brush: String,
    pub smoothing: f32,
    pub gamma: f32,
    /// A pen with pressure, not a finger.
    pub pen: bool,
}

impl StrokeStart {
    /// Numbers from the page are finite and in range, or the stroke is refused.
    pub fn valid(&self) -> bool {
        self.clip.iter().all(|v| v.is_finite())
            && self.point.iter().all(|v| v.is_finite())
            && self.view.iter().all(|v| v.is_finite())
            && self.view[2] > 1e-4
            && self.zoom.is_finite()
            && self.zoom > 1e-4
            && self.width.is_finite()
            && self.width > 0.0
    }
}

/// Flat `[x, y, pressure, time, …]` as samples; anything not finite is left out.
pub fn samples(flat: &[f64]) -> impl Iterator<Item = Sample> + '_ {
    flat.as_chunks::<4>()
        .0
        .iter()
        .filter(|s| s.iter().all(|v| v.is_finite()))
        .map(|s| Sample {
            x: s[0] as f32,
            y: s[1] as f32,
            p: s[2] as f32,
            t: s[3],
        })
}

/// A digitiser's logical value on the screen: `min..=max` onto `lo..hi`.
pub fn scale(v: i64, min: i64, max: i64, lo: i32, hi: i32) -> f32 {
    let span = (max - min).max(1) as f64;
    (f64::from(lo) + (v - min) as f64 / span * f64::from(hi - lo)) as f32
}

/// A finger or pen on the digitiser, from its press to its lift.
#[derive(Debug)]
pub struct Contact {
    device: isize,
    id: u32,
    born: f64,
    /// Its newest report.
    seen: f64,
    pub path: Vec<Sample>,
    pub lifted: bool,
    /// The stroke that follows it.
    owner: Option<u32>,
    /// Nobody claimed it in time.
    ignored: bool,
}

impl Contact {
    /// Whether the point lies on the path (the browser's samples do, when
    /// contact and stroke are the same hand).
    pub fn passes(&self, x: f32, y: f32) -> bool {
        // The browser is a few samples behind, never thousands.
        let recent = &self.path[self.path.len().saturating_sub(256)..];
        if let [p] = recent {
            return (p.x - x).hypot(p.y - y) <= SAME_PATH_PX;
        }
        recent
            .windows(2)
            .any(|s| segment_distance(s[0], s[1], x, y) <= SAME_PATH_PX)
    }
}

fn segment_distance(a: Sample, b: Sample, x: f32, y: f32) -> f32 {
    let (dx, dy) = (b.x - a.x, b.y - a.y);
    let len2 = dx * dx + dy * dy;
    let k = if len2 > 0.0 {
        (((x - a.x) * dx + (y - a.y) * dy) / len2).clamp(0.0, 1.0)
    } else {
        0.0
    };
    (a.x + k * dx - x).hypot(a.y + k * dy - y)
}

/// Every contact now on the digitisers, and those just lifted.
#[derive(Debug, Default)]
pub struct Contacts {
    list: Vec<Contact>,
}

impl Contacts {
    /// A device reported contact `id` at `s`, touching or not.
    pub fn report(&mut self, device: isize, id: u32, touching: bool, s: Sample) {
        let mut live = self
            .list
            .iter_mut()
            .find(|c| c.device == device && c.id == id && !c.lifted);
        if let Some(c) = &mut live {
            c.lifted = c.owner.is_none() && s.t - c.seen > SILENT_MS;
            c.seen = s.t;
        }
        let live = live.filter(|c| !c.lifted);
        match (live, touching) {
            (Some(c), true) => {
                if c.owner.is_none() && s.t - c.born > CLAIM_MS {
                    c.ignored = true;
                    c.path.clear();
                } else if !c.ignored && c.path.len() < MAX_TRACE {
                    c.path.push(s);
                }
            }
            (Some(c), false) => c.lifted = true,
            (None, true) => {
                // Lifted contacts wait for a late claim, then go.
                self.list
                    .retain(|c| !c.lifted || c.owner.is_some() || s.t - c.born <= CLAIM_MS);
                self.list.push(Contact {
                    device,
                    id,
                    born: s.t,
                    seen: s.t,
                    path: vec![s],
                    lifted: false,
                    owner: None,
                    ignored: false,
                });
            }
            (None, false) => {}
        }
    }

    /// The device says nothing touches it any more.
    pub fn lift_all(&mut self, device: isize) {
        for c in self.list.iter_mut().filter(|c| c.device == device) {
            c.lifted = true;
        }
    }

    /// Give stroke `seq` the contact that was pressed at (x, y) of the
    /// screen: the nearest, and not one that ended long ago. `now` is on the
    /// contacts' clock.
    pub fn claim(&mut self, seq: u32, x: f32, y: f32, now: f64) -> Option<&Contact> {
        let gap = |c: &Contact| (c.path[0].x - x).hypot(c.path[0].y - y);
        let c = self
            .list
            .iter_mut()
            .filter(|c| c.owner.is_none() && !c.ignored && !c.path.is_empty())
            .filter(|c| now - c.born <= CLAIM_MS && gap(c) <= CLAIM_PX)
            .min_by(|a, b| gap(a).total_cmp(&gap(b)))?;
        c.owner = Some(seq);
        Some(c)
    }

    /// The contact stroke `seq` follows.
    pub fn of(&self, seq: u32) -> Option<&Contact> {
        self.list.iter().find(|c| c.owner == Some(seq))
    }

    /// Stroke `seq` is over, or follows the browser instead.
    pub fn release(&mut self, seq: u32) {
        self.list.retain_mut(|c| {
            if c.owner != Some(seq) {
                return true;
            }
            c.owner = None;
            c.ignored = true;
            c.path.clear();
            !c.lifted
        });
    }
}

/// How far the pen will have moved `ms` after its newest sample.
///
/// The pen's velocity carried on, less what the last stretch says about it
/// stopping (slower than the stretch before) and turning, so the ink does not
/// shoot past the end of a line or round the outside of a corner. `None`
/// when there is nothing worth drawing.
pub fn ahead(path: &[Sample], ms: f64) -> Option<(f32, f32)> {
    let last = *path.last()?;
    let before = |t: f64| path.iter().rev().find(|s| s.t <= t).copied();
    let mid = before(last.t - SPEED_MS)?;
    let first = before(mid.t - SPEED_MS)?;
    // A gap in the samples (a stalled digitiser): the speed is not known.
    if last.t - first.t > 6.0 * SPEED_MS {
        return None;
    }
    let speed = |a: Sample, b: Sample| {
        let dt = (b.t - a.t) as f32;
        ((b.x - a.x) / dt, (b.y - a.y) / dt)
    };
    let (vx, vy) = speed(mid, last);
    let (ux, uy) = speed(first, mid);
    let (v, u) = (vx.hypot(vy), ux.hypot(uy));
    if !(v > 0.05 && u > 0.0) {
        return None;
    }
    let slowing = (v / u).min(1.0);
    let straight = ((vx * ux + vy * uy) / (v * u)).clamp(0.0, 1.0);
    let far = (v * ms as f32 * slowing * straight * straight).min(MAX_AHEAD_PX);
    (far > 0.5).then(|| (vx / v * far, vy / v * far))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(x: f32, y: f32, t: f64) -> Sample {
        Sample { x, y, p: 0.5, t }
    }

    #[test]
    fn a_stroke_gets_the_nearest_contact_and_all_of_its_path() {
        let mut c = Contacts::default();
        c.report(1, 7, true, at(500.0, 500.0, 0.0));
        c.report(1, 8, true, at(100.0, 100.0, 2.0));
        c.report(1, 8, true, at(110.0, 100.0, 10.0));
        // Pressed 6 px away (touch calibration), claimed two samples late.
        let got = c.claim(1, 106.0, 100.0, 18.0).expect("contact");
        assert_eq!((got.id, got.path.len()), (8, 2));
        // One contact, one stroke.
        assert!(c.claim(2, 106.0, 100.0, 18.0).is_none());
        c.report(1, 8, true, at(120.0, 100.0, 20.0));
        assert_eq!(c.of(1).unwrap().path.len(), 3);
    }

    #[test]
    fn a_tap_that_already_lifted_is_still_claimed() {
        let mut c = Contacts::default();
        c.report(1, 1, true, at(50.0, 50.0, 0.0));
        c.report(1, 1, false, at(50.0, 50.0, 12.0));
        assert!(c.claim(1, 50.0, 50.0, 30.0).unwrap().lifted);
        c.release(1);
        assert!(c.of(1).is_none() && c.list.is_empty());
    }

    #[test]
    fn far_late_and_unclaimed_contacts_are_left_alone() {
        let mut c = Contacts::default();
        for i in 0..10 {
            c.report(1, 1, true, at(50.0, 50.0, f64::from(i) * 100.0));
        }
        assert!(c.claim(1, 50.0, 50.0, 900.0).is_none(), "too late");
        assert!(c.list[0].ignored && c.list[0].path.is_empty());
        // The same finger pressed again is a new contact.
        c.lift_all(1);
        c.report(1, 1, true, at(70.0, 50.0, 1000.0));
        assert!(c.claim(2, 400.0, 50.0, 1001.0).is_none(), "too far");
        assert!(c.claim(2, 70.0, 50.0, 1001.0).is_some());
    }

    #[test]
    fn a_press_after_a_lift_nobody_reported_is_a_new_contact() {
        let mut c = Contacts::default();
        c.report(1, 0, true, at(50.0, 50.0, 0.0));
        c.claim(1, 50.0, 50.0, 5.0).unwrap();
        c.release(1);
        c.report(1, 0, true, at(300.0, 50.0, 400.0));
        assert_eq!(c.claim(2, 300.0, 50.0, 405.0).unwrap().path.len(), 1);
        // A stroke's own contact may rest as long as it likes.
        c.report(1, 0, true, at(310.0, 50.0, 2000.0));
        assert_eq!(c.of(2).unwrap().path.len(), 2);
    }

    #[test]
    fn the_browsers_samples_are_told_from_another_hands() {
        let mut c = Contacts::default();
        for i in 0..20 {
            c.report(1, 1, true, at(i as f32 * 40.0, 0.0, i as f64 * 8.0));
        }
        let got = c.claim(1, 0.0, 0.0, 160.0).unwrap();
        assert!(got.passes(420.0, 5.0), "between two samples");
        assert!(!got.passes(420.0, 90.0));
    }

    #[test]
    fn a_steady_line_is_drawn_ahead_by_its_speed() {
        // 2 px/ms for 20 ms: 40 px, along the line.
        let line: Vec<_> = (0..20)
            .map(|i| at(i as f32 * 16.0, 0.0, i as f64 * 8.0))
            .collect();
        let (x, y) = ahead(&line, 20.0).unwrap();
        assert!((x - 40.0).abs() < 0.01 && y.abs() < 0.01, "{x} {y}");
        // Nothing to go on at the start, and nothing for a resting pen.
        assert!(ahead(&line[..3], 20.0).is_none());
        let rest: Vec<_> = (0..20).map(|i| at(5.0, 5.0, i as f64 * 8.0)).collect();
        assert!(ahead(&rest, 20.0).is_none());
    }

    #[test]
    fn stopping_and_turning_hold_the_prediction_back() {
        let len = |p: &[Sample]| ahead(p, 20.0).map_or(0.0, |(x, y)| x.hypot(y));
        // 2 px/ms, then 0.5 px/ms: a quarter of the already short step.
        let mut stop: Vec<_> = (0..10)
            .map(|i| at(i as f32 * 16.0, 0.0, i as f64 * 8.0))
            .collect();
        stop.push(at(148.0, 0.0, 80.0));
        stop.push(at(152.0, 0.0, 88.0));
        assert!(len(&stop) < 3.0, "{}", len(&stop));
        // A square corner: straight on is the one place the pen is not going.
        let mut corner: Vec<_> = (0..10)
            .map(|i| at(i as f32 * 16.0, 0.0, i as f64 * 8.0))
            .collect();
        corner.push(at(144.0, 16.0, 80.0));
        corner.push(at(144.0, 32.0, 88.0));
        assert!(len(&corner) < 1.0, "{}", len(&corner));
    }

    #[test]
    fn logical_units_land_on_the_right_screen() {
        assert_eq!(scale(0, 0, 32767, 1920, 5760), 1920.0);
        assert_eq!(scale(32767, 0, 32767, 1920, 5760), 5760.0);
    }
}
