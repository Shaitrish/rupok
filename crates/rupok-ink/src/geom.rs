//! Points and boxes for handwriting synthesis ([`crate::write`]).

/// A 2-D point (y grows downwards, as on screen).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Pt {
    pub x: f32,
    pub y: f32,
}

impl Pt {
    pub const fn new(x: f32, y: f32) -> Self {
        Self { x, y }
    }

    pub fn dist(self, o: Pt) -> f32 {
        (self.x - o.x).hypot(self.y - o.y)
    }

    pub fn lerp(self, o: Pt, t: f32) -> Pt {
        Pt::new(self.x + (o.x - self.x) * t, self.y + (o.y - self.y) * t)
    }
}

/// Axis-aligned box. `EMPTY` grows with [`BBox::add`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BBox {
    pub x0: f32,
    pub y0: f32,
    pub x1: f32,
    pub y1: f32,
}

impl BBox {
    pub const EMPTY: BBox = BBox {
        x0: f32::INFINITY,
        y0: f32::INFINITY,
        x1: f32::NEG_INFINITY,
        y1: f32::NEG_INFINITY,
    };

    pub fn of(pts: &[Pt]) -> BBox {
        let mut b = BBox::EMPTY;
        for &p in pts {
            b.add(p);
        }
        b
    }

    pub fn of_strokes<'a>(strokes: impl IntoIterator<Item = &'a [Pt]>) -> BBox {
        let mut b = BBox::EMPTY;
        for s in strokes {
            for &p in s {
                b.add(p);
            }
        }
        b
    }

    pub fn add(&mut self, p: Pt) {
        self.x0 = self.x0.min(p.x);
        self.y0 = self.y0.min(p.y);
        self.x1 = self.x1.max(p.x);
        self.y1 = self.y1.max(p.y);
    }

    pub fn union(self, o: BBox) -> BBox {
        BBox {
            x0: self.x0.min(o.x0),
            y0: self.y0.min(o.y0),
            x1: self.x1.max(o.x1),
            y1: self.y1.max(o.y1),
        }
    }

    pub fn is_empty(self) -> bool {
        self.x0 > self.x1 || self.y0 > self.y1
    }

    pub fn w(self) -> f32 {
        (self.x1 - self.x0).max(0.0)
    }

    pub fn h(self) -> f32 {
        (self.y1 - self.y0).max(0.0)
    }

    /// The larger side.
    pub fn size(self) -> f32 {
        self.w().max(self.h())
    }
}
