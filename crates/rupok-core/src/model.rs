//! Plain data types mirrored to/from the Loro document.

use rupok_ink::{Aabb, StrokePoint};
use serde::{Deserialize, Serialize};

pub type ItemId = String;
pub type PageId = String;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum Pattern {
    #[default]
    Plain,
    Grid,
    Dots,
    Lines,
}

impl Pattern {
    pub fn as_str(self) -> &'static str {
        match self {
            Pattern::Plain => "plain",
            Pattern::Grid => "grid",
            Pattern::Dots => "dots",
            Pattern::Lines => "lines",
        }
    }
    pub fn parse(s: &str) -> Self {
        match s {
            "grid" => Pattern::Grid,
            "dots" => Pattern::Dots,
            "lines" => Pattern::Lines,
            _ => Pattern::Plain,
        }
    }
}

/// Slide bounds. `None` on a page means a pure infinite board.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Frame {
    pub w: f64,
    pub h: f64,
}

impl Frame {
    pub const SLIDE_16_9: Frame = Frame {
        w: 1920.0,
        h: 1080.0,
    };
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PageInfo {
    pub id: PageId,
    pub title: String,
    pub frame: Option<Frame>,
    pub pattern: Pattern,
    /// 0xRRGGBBAA
    pub bg_color: u32,
    pub item_count: usize,
    /// The page's background image (the optional `background` key).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub background: Option<PageBackground>,
    /// This page's own branding (the optional `branding` key), which
    /// replaces the lesson's; see [`crate::Lesson::page_branding`] for the
    /// branding a page actually shows.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub branding: Option<Branding>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PageSpec {
    pub title: String,
    pub frame: Option<Frame>,
    pub pattern: Pattern,
    pub bg_color: u32,
    #[serde(default)]
    pub background: Option<PageBackground>,
    #[serde(default)]
    pub branding: Option<Branding>,
}

impl Default for PageSpec {
    fn default() -> Self {
        Self {
            title: String::new(),
            frame: Some(Frame::SLIDE_16_9),
            pattern: Pattern::Plain,
            bg_color: 0xffffffff,
            background: None,
            branding: None,
        }
    }
}

/// The look of a page: colour, pattern and background image. A new page
/// copies it from the page it is added after ([`crate::Lesson::add_page_like`]),
/// and "Use for all pages" writes it to every page
/// ([`crate::Lesson::set_page_style`]).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PageStyle {
    pub pattern: Pattern,
    /// 0xRRGGBBAA
    pub bg_color: u32,
    #[serde(default)]
    pub background: Option<PageBackground>,
}

impl Default for PageStyle {
    fn default() -> Self {
        Self {
            pattern: Pattern::Plain,
            bg_color: 0xffffffff,
            background: None,
        }
    }
}

/// Longest branding text a reader keeps (characters, per field).
pub const MAX_BRAND_TEXT: usize = 120;
/// Longest asset name a reader accepts in `background` and `branding`.
pub const MAX_ASSET_NAME: usize = 128;

/// How a background image covers the page (the `fit` key).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum BgFit {
    /// The whole image, as large as fits (letterboxed in the page colour).
    #[default]
    Fit,
    /// Covers the page, cropped to it.
    Fill,
    /// Exactly the page, ignoring the image's aspect ratio.
    Stretch,
    /// Repeated at its natural size (one image pixel = one world unit).
    Tile,
    /// Centred at its natural size.
    Center,
}

impl BgFit {
    pub fn as_str(self) -> &'static str {
        match self {
            BgFit::Fit => "fit",
            BgFit::Fill => "fill",
            BgFit::Stretch => "stretch",
            BgFit::Tile => "tile",
            BgFit::Center => "center",
        }
    }
    /// Unknown values read as `fit`.
    pub fn parse(s: &str) -> Self {
        match s {
            "fill" => BgFit::Fill,
            "stretch" => BgFit::Stretch,
            "tile" => BgFit::Tile,
            "center" => BgFit::Center,
            _ => BgFit::Fit,
        }
    }
}

/// A page's background image, drawn over the page colour and pattern and
/// under everything else (the optional page key `background`; spec
/// `rupok-format.md`, "Page design").
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct PageBackground {
    /// Asset name `<blake3>.<ext>` (the bytes are `assets/<image>`).
    pub image: String,
    #[serde(default)]
    pub fit: BgFit,
    /// 0..1, default 1.
    #[serde(default = "one")]
    pub opacity: f64,
    /// Dim for readability: a wash of the page colour at 50 % over the image.
    #[serde(default)]
    pub dim: bool,
}

fn one() -> f64 {
    1.0
}

impl PageBackground {
    /// Clamp numbers into range; `None` when there is no usable image.
    pub fn sanitized(mut self) -> Option<Self> {
        if !valid_asset_name(&self.image) {
            return None;
        }
        self.opacity = unit(self.opacity, 1.0);
        Some(self)
    }
}

/// Where the branding text line sits (the `text_pos` key).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum BrandPos {
    Top,
    #[default]
    Bottom,
}

/// How the branding text line is aligned (the `text_align` key).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum BrandAlign {
    Left,
    #[default]
    Center,
    Right,
}

/// A school logo and a line of text (school, teacher, class, date) drawn
/// on pages behind the ink. Not an item: it cannot be selected or erased,
/// and only Page design edits it. Stored for the whole lesson in
/// `meta.branding`, and per page in the page's `branding` key, which
/// replaces the lesson's on that page (`off` hides it there).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Branding {
    /// Logo asset name `<blake3>.<ext>`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub logo: Option<String>,
    /// Logo box: top-left corner and width as fractions of the page frame
    /// (0..1); the height follows the image's aspect ratio.
    #[serde(default = "Branding::default_x")]
    pub logo_x: f64,
    #[serde(default = "Branding::default_y")]
    pub logo_y: f64,
    #[serde(default = "Branding::default_w")]
    pub logo_w: f64,
    #[serde(default = "one")]
    pub logo_opacity: f64,
    #[serde(default)]
    pub school: String,
    #[serde(default)]
    pub teacher: String,
    #[serde(default)]
    pub class: String,
    /// Show the date of the day the page is shown (or exported).
    #[serde(default)]
    pub date: bool,
    #[serde(default)]
    pub text_pos: BrandPos,
    #[serde(default)]
    pub text_align: BrandAlign,
    /// Page key only: no branding on this page.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub off: bool,
}

impl Default for Branding {
    fn default() -> Self {
        Self {
            logo: None,
            logo_x: Self::default_x(),
            logo_y: Self::default_y(),
            logo_w: Self::default_w(),
            logo_opacity: 1.0,
            school: String::new(),
            teacher: String::new(),
            class: String::new(),
            date: false,
            text_pos: BrandPos::Bottom,
            text_align: BrandAlign::Center,
            off: false,
        }
    }
}

impl Branding {
    pub const MIN_LOGO_W: f64 = 0.02;
    pub const MAX_LOGO_W: f64 = 0.6;
    fn default_x() -> f64 {
        0.025
    }
    fn default_y() -> f64 {
        0.035
    }
    fn default_w() -> f64 {
        0.1
    }
    /// The "hide branding on this page" marker.
    pub fn hidden() -> Self {
        Self {
            off: true,
            ..Self::default()
        }
    }
    /// Clamp numbers into range, cap the text, drop a bad logo name.
    pub fn sanitized(mut self) -> Self {
        if self.logo.as_deref().is_some_and(|l| !valid_asset_name(l)) {
            self.logo = None;
        }
        self.logo_w = if self.logo_w.is_finite() {
            self.logo_w.clamp(Self::MIN_LOGO_W, Self::MAX_LOGO_W)
        } else {
            Self::default_w()
        };
        self.logo_x = unit(self.logo_x, Self::default_x());
        self.logo_y = unit(self.logo_y, Self::default_y());
        self.logo_opacity = unit(self.logo_opacity, 1.0);
        for t in [&mut self.school, &mut self.teacher, &mut self.class] {
            *t = cap_chars(t.trim(), MAX_BRAND_TEXT);
        }
        self
    }
    /// The text parts that are set, in reading order (without the date).
    pub fn text_parts(&self) -> Vec<&str> {
        [&self.school, &self.teacher, &self.class]
            .into_iter()
            .map(|s| s.as_str())
            .filter(|s| !s.is_empty())
            .collect()
    }
    /// True when it draws nothing (no logo, no text, no date).
    pub fn is_empty(&self) -> bool {
        self.off || (self.logo.is_none() && self.text_parts().is_empty() && !self.date)
    }
}

/// An asset name as items use it: 1–128 bytes, one path segment, no
/// control characters.
pub fn valid_asset_name(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= MAX_ASSET_NAME
        && !s.contains(['/', '\\'])
        && s != "."
        && s != ".."
        && !s.chars().any(char::is_control)
}

fn unit(v: f64, default: f64) -> f64 {
    if v.is_finite() {
        v.clamp(0.0, 1.0)
    } else {
        default
    }
}

fn cap_chars(s: &str, max: usize) -> String {
    s.chars().take(max).collect()
}

/// Position/size for box-shaped items (world units).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Default)]
pub struct BoxGeom {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    #[serde(default)]
    pub rot: f64,
}

impl BoxGeom {
    pub fn aabb(&self) -> Aabb {
        // Rotation-aware AABB.
        let (s, c) = self.rot.sin_cos();
        let (hw, hh) = (self.w / 2.0, self.h / 2.0);
        let (cx, cy) = (self.x + hw, self.y + hh);
        let ex = (hw * c).abs() + (hh * s).abs();
        let ey = (hw * s).abs() + (hh * c).abs();
        [
            (cx - ex) as f32,
            (cy - ey) as f32,
            (cx + ex) as f32,
            (cy + ey) as f32,
        ]
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct StrokeData {
    pub tool: String,
    /// 0xRRGGBBAA
    pub color: u32,
    pub width: f32,
    pub opacity: f32,
    pub points: Vec<StrokePoint>,
    /// Translation applied at render time (moving a stroke never rewrites points).
    pub offset: [f32; 2],
    /// Set when produced by a shape tool or Smart Ink ("rect", "ellipse",
    /// "line", "arrow", "circle", "triangle", …).
    pub shape: Option<String>,
    /// Editable geometry of a shape stroke (the optional `geom` key), so the
    /// shape can be resized by regenerating `points` at a constant width.
    pub geom: Option<ShapeGeom>,
    /// Pen style (the optional `brush` key: `fountain`, `chalk`, `dashed`, …,
    /// see [`rupok_ink::Brush`]). `None` is the plain pen; unknown names are
    /// kept as they are and drawn as a plain pen.
    pub brush: Option<String>,
}

/// Geometry of a shape stroke, in the same coordinate frame as its points
/// (the rendered shape is moved by the stroke's offset like the points).
///
/// - `rect`, `ellipse`: the unrotated box (`x`, `y` top-left, `w`, `h`)
///   rotated by `rot` radians about its centre.
/// - `line`, `arrow`: the segment from (`x`, `y`) to (`x + w`, `y + h`);
///   `w`/`h` may be negative; for arrows the second end is the tip.
/// - `poly`: a closed polyline through `v` (flat `[x0, y0, x1, y1, …]`,
///   normalised to the box, 0..1), rotated by `rot` about the box centre.
/// - Smart Ink templates (`axes`, `numberline`, `gate-and`, …) use the box
///   the same way, with kind-specific numbers in `v` (see
///   `spec/rupok-format.md`, Shape geometry).
///
/// `from` / `to` link a connector (`line`, `arrow`) to the items its ends
/// are attached to, so it follows them when they move.
///
/// `fill` and `dash` are style: a soft fill under a closed shape and a dashed
/// outline. They travel with the geometry (a cut shape loses both).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct ShapeGeom {
    pub kind: String,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    #[serde(default)]
    pub rot: f64,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub v: Vec<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    /// Fill colour (0xRRGGBBAA) of a closed shape, drawn under the ink
    /// (the optional `fill` key, proposed, pending RFC).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fill: Option<u32>,
    /// Draw the outline dashed (the optional `dash` key, proposed, pending RFC).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub dash: bool,
}

impl ShapeGeom {
    /// Longest vertex list a reader accepts (pairs).
    pub const MAX_VERTICES: usize = 64;

    /// Finite numbers, a known size, sane vertex list: anything else is
    /// treated as absent (the stroke still draws from its points).
    pub fn is_valid(&self) -> bool {
        let nums = [self.x, self.y, self.w, self.h, self.rot];
        nums.iter().all(|v| v.is_finite() && v.abs() < 1e9)
            && !self.kind.is_empty()
            && self.kind.len() <= 16
            && self.v.len().is_multiple_of(2)
            && self.v.len() <= 2 * Self::MAX_VERTICES
            && self.v.iter().all(|v| v.is_finite() && v.abs() <= 16.0)
            && (self.kind != "poly" || self.v.len() >= 6)
            && [&self.from, &self.to].iter().all(|l| {
                l.as_ref()
                    .is_none_or(|id| !id.is_empty() && id.len() <= 256)
            })
    }
}

impl StrokeData {
    /// The stroke's pen style.
    pub fn brush(&self) -> rupok_ink::Brush {
        rupok_ink::Brush::of(self.brush.as_deref())
    }
    /// How far ink reaches from the points (the brush's width, nib and glow).
    pub fn max_radius(&self) -> f32 {
        let b = self.brush();
        self.points
            .iter()
            .map(|p| b.radius(p.p, self.width))
            .fold(0.0, f32::max)
            * b.reach()
    }
    pub fn aabb(&self) -> Aabb {
        let b = rupok_ink::bounds(&self.points, self.max_radius());
        [
            b[0] + self.offset[0],
            b[1] + self.offset[1],
            b[2] + self.offset[0],
            b[3] + self.offset[1],
        ]
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TextData {
    pub geom: BoxGeom,
    pub text: String,
    pub size: f64,
    pub color: u32,
    /// `text` is LaTeX maths, shown typeset (the optional `latex` key).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub latex: bool,
    /// Shown in a handwritten face (the optional `hand` key): what an AI
    /// writes where the board has no pen strokes for the script, like Bangla.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub hand: bool,
    /// A classroom stamp (the optional `stamp` key: `star`, `tick`, `badge`,
    /// …). `text` holds what a reader without stamps shows instead: the
    /// emoji or the label.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stamp: Option<String>,
    /// Font, weight, alignment and spacing (optional keys of the item).
    #[serde(default, skip_serializing_if = "TextStyle::is_plain")]
    pub style: TextStyle,
}

/// How a text item is set, beyond its size and colour (the optional `font`,
/// `weight`, `align`, `line` and `spacing` keys of a text item; proposed,
/// pending RFC). `None` is the board's own look; readers that don't know a
/// key show the text in it.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct TextStyle {
    /// `serif`, `geometric` or `mono`; unknown names show the usual face.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub font: Option<String>,
    /// CSS weight, 100 to 900.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weight: Option<u32>,
    /// `left`, `center` or `right`: the text is set in its box and wraps at
    /// its width. Without the key it starts at the left and runs as far as
    /// the page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub align: Option<String>,
    /// Line height as a multiple of the font size, 0.8 to 3.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line: Option<f64>,
    /// Extra space between letters as a fraction of the font size, -0.1 to 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub spacing: Option<f64>,
}

impl TextStyle {
    pub const FONTS: &'static [&'static str] = &["serif", "geometric", "mono"];

    pub fn is_plain(&self) -> bool {
        *self == Self::default()
    }

    /// Drops what a reader treats as absent: bad names, numbers out of range.
    pub fn cleaned(self) -> Self {
        let within = |v: Option<f64>, lo: f64, hi: f64| v.filter(|v| (lo..=hi).contains(v));
        Self {
            font: self.font.filter(|f| crate::doc::valid_name(f)),
            weight: self.weight.filter(|w| (100..=900).contains(w)),
            align: self
                .align
                .filter(|a| matches!(a.as_str(), "left" | "center" | "right")),
            line: within(self.line, 0.8, 3.0),
            spacing: within(self.spacing, -0.1, 1.0),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ImageData {
    pub geom: BoxGeom,
    /// Content address: `<blake3-hex>.<ext>` inside the package `assets/`.
    /// For a media item this is its poster.
    pub asset: String,
    /// Set when the image is the poster of a video, audio clip or web embed
    /// (the optional `media` key). Readers that don't know the key show the
    /// poster as a plain image.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub media: Option<MediaData>,
    /// How `asset` was made from the picture the teacher put in (the
    /// optional `edit` key). Readers show `asset` and need not know it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub edit: Option<PictureEdit>,
}

/// The recipe of an edited picture (the `edit` map of an image item;
/// proposed, pending RFC). `asset` always holds the finished picture; an
/// editor starts again from `src`. Applied in this order: crop, remove
/// white, invert, brightness, contrast, flip, corners, opacity.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct PictureEdit {
    /// Asset name of the original picture.
    pub src: String,
    /// The part of the original that shows, `[x, y, w, h]` as fractions.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crop: Option<[f64; 4]>,
    /// `h`, `v` or `hv`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub flip: Option<String>,
    /// Light becomes dark and dark light; hues stay.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub invert: bool,
    /// White becomes see-through. How far from white still counts, 0 to 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub white: Option<f64>,
    /// 1 leaves the picture as it is, 0 to 3.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub brightness: Option<f64>,
    /// 1 leaves the picture as it is, 0 to 3.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub contrast: Option<f64>,
    /// 0 to 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opacity: Option<f64>,
    /// Corner radius as a fraction of the shorter side, 0 to 0.5.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub radius: Option<f64>,
}

impl PictureEdit {
    /// An asset name and numbers in range. Anything else reads as no recipe:
    /// the item is then just its finished picture.
    pub fn is_valid(&self) -> bool {
        let within = |v: Option<f64>, hi: f64| v.is_none_or(|v| (0.0..=hi).contains(&v));
        !self.src.is_empty()
            && self.src.len() <= 128
            && !self.src.contains(['/', '\\'])
            && !self.src.chars().any(char::is_control)
            && self.crop.is_none_or(|[x, y, w, h]| {
                [x, y].iter().all(|v| (0.0..1.0).contains(v))
                    && [w, h].iter().all(|v| *v > 0.0 && *v <= 1.0)
                    && x + w <= 1.000_001
                    && y + h <= 1.000_001
            })
            && self
                .flip
                .as_deref()
                .is_none_or(|f| matches!(f, "h" | "v" | "hv"))
            && within(self.white, 1.0)
            && within(self.brightness, 3.0)
            && within(self.contrast, 3.0)
            && within(self.opacity, 1.0)
            && within(self.radius, 0.5)
    }
}

/// What a media item plays (the `media` map of an image item; proposed,
/// pending RFC). The image `asset` is the poster.
///
/// - `youtube`: `src` is a canonical `https://www.youtube.com/watch?v=<id>`
///   link; the board plays it from `youtube-nocookie.com`.
/// - `web`: `src` is an `https` link on a trusted site (see
///   `rupok_format::media`); `site` names it.
/// - `video`, `audio`: `src` is an asset name (`<blake3>.<ext>`) in the
///   package, so the clip plays offline.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct MediaData {
    /// `youtube`, `video`, `audio` or `web`. Readers MUST treat other values
    /// as a plain image (show the poster).
    #[serde(rename = "type")]
    pub kind: String,
    pub src: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub title: String,
    /// Trusted site id of a `web` embed (`phet`, `geogebra`, …).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub site: String,
    /// Play from / to, in seconds.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub start: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub end: Option<f64>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub muted: bool,
    #[serde(default, rename = "loop", skip_serializing_if = "std::ops::Not::not")]
    pub looped: bool,
    /// Start playing when the page is shown.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub autoplay: bool,
}

impl MediaData {
    /// The kinds this build plays.
    pub const KINDS: &'static [&'static str] = &["youtube", "video", "audio", "web"];
    /// Longest `src` (a URL or an asset name) a reader accepts.
    pub const MAX_SRC: usize = 2048;
    pub const MAX_TITLE: usize = 300;

    /// A known kind, a sane `src` and finite, ordered times. Anything else
    /// is treated as absent: the item is then just its poster image.
    pub fn is_valid(&self) -> bool {
        let time_ok =
            |t: Option<f64>| t.is_none_or(|v| v.is_finite() && (0.0..=86_400.0).contains(&v));
        Self::KINDS.contains(&self.kind.as_str())
            && !self.src.is_empty()
            && self.src.len() <= Self::MAX_SRC
            && !self.src.chars().any(char::is_control)
            && self.title.len() <= Self::MAX_TITLE
            && self.site.len() <= 32
            && time_ok(self.start)
            && time_ok(self.end)
            && match (self.start, self.end) {
                (Some(s), Some(e)) => e > s,
                _ => true,
            }
    }

    /// The asset `src` names, for `video` and `audio`.
    pub fn src_asset(&self) -> Option<&str> {
        matches!(self.kind.as_str(), "video" | "audio").then_some(self.src.as_str())
    }
}

/// A live Smart Object placed on a page. The bundle itself lives in the
/// package under `objects/<bundle>/`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ObjectData {
    pub geom: BoxGeom,
    pub bundle: String,
    pub title: String,
    /// Current build step (presenter clicker position inside the object).
    pub step: u32,
    /// Opaque JSON saved by the object through `rupok.state.save()`.
    pub state: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub enum ItemData {
    Stroke(StrokeData),
    Text(TextData),
    Image(ImageData),
    Object(ObjectData),
}

impl ItemData {
    pub fn kind(&self) -> &'static str {
        match self {
            ItemData::Stroke(_) => "stroke",
            ItemData::Text(_) => "text",
            ItemData::Image(_) => "image",
            ItemData::Object(_) => "object",
        }
    }
    pub fn aabb(&self) -> Aabb {
        match self {
            ItemData::Stroke(s) => s.aabb(),
            ItemData::Text(t) => t.geom.aabb(),
            ItemData::Image(i) => i.geom.aabb(),
            ItemData::Object(o) => o.geom.aabb(),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Item {
    pub id: ItemId,
    /// Stacking order; ties broken by id so every replica agrees.
    pub z: f64,
    /// Creation wall-clock time (ms since Unix epoch) — drives replay order.
    pub created: f64,
    /// Group id: items sharing one select, move, copy and delete together.
    /// Optional `group` key in the document; opaque, unique within a page.
    pub group: Option<String>,
    /// Kept as it is: not moved, changed or erased until it is unlocked (the
    /// optional `locked` key; proposed, pending RFC).
    pub locked: bool,
    pub data: ItemData,
}

/// The build steps a stroke shows on (the root `ink_steps` map; proposed,
/// pending RFC). Ink made on one step of a slide goes when a later step
/// replaces what it was about, and is back when that is back.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InkSteps {
    /// The teacher's choice: on every step.
    Keep,
    /// While the page's Smart Object `object` is at step `from` to `to`
    /// (`None`: to its last).
    On {
        object: ItemId,
        from: u32,
        to: Option<u32>,
    },
}

/// The strokes among a page's items that follow its build steps: all but
/// those grouped with something else, so a labelled drawing stays whole.
pub fn loose_ink<'a>(items: impl Iterator<Item = &'a Item> + Clone) -> Vec<&'a Item> {
    let ink = |i: &&Item| matches!(i.data, ItemData::Stroke(_));
    let mixed: std::collections::HashSet<&str> = items
        .clone()
        .filter(|i| !ink(i))
        .filter_map(|i| i.group.as_deref())
        .collect();
    items
        .filter(ink)
        .filter(|i| i.group.as_deref().is_none_or(|g| !mixed.contains(g)))
        .collect()
}

/// Several document edits applied as **one** change (one undo step) with
/// [`crate::Lesson::apply_edits`]: a Smart Ink composite (strokes rewritten,
/// raw ink removed, labels added in a group), a move that drags attached
/// connectors along, or a resize of a whole group.
#[derive(Clone, Debug, Default)]
pub struct Edits {
    /// Move items by (dx, dy) (strokes accumulate an offset).
    pub translate: Vec<(ItemId, f64, f64)>,
    /// Rewrite strokes in place (see [`crate::Lesson::edit_strokes`]).
    pub strokes: Vec<(ItemId, StrokeData)>,
    /// New geometry (and font size, for text) of box items.
    pub boxes: Vec<(ItemId, BoxGeom, Option<f64>)>,
    /// Set (`Some`) or clear (`None`) items' group.
    pub groups: Vec<(ItemId, Option<String>)>,
    pub remove: Vec<ItemId>,
    /// Added on top, in order (unless an item sets its own `z`).
    pub add: Vec<NewItem>,
    /// Recolour text items (0xRRGGBBAA); other kinds are skipped.
    pub text_colors: Vec<(ItemId, u32)>,
    /// Replace the text of text items; other kinds are skipped.
    pub texts: Vec<(ItemId, String)>,
    /// Restyle text items (font, weight, …) and set or clear their
    /// handwritten face (`hand`); other kinds are skipped.
    pub text_styles: Vec<(ItemId, TextStyle, bool)>,
    /// Give image items a new picture and its recipe (`None`: the picture as
    /// it was put in); other kinds are skipped.
    pub pictures: Vec<(ItemId, String, Option<PictureEdit>)>,
    /// Lock or unlock items.
    pub locks: Vec<(ItemId, bool)>,
    /// Set (`Some(json)`) or remove (`None`) custom stamp definitions in the
    /// lesson's root `stamps` map (see [`crate::Lesson::stamp_defs`]), so a
    /// stamp placed with a new definition is one change.
    pub stamp_defs: Vec<(String, Option<String>)>,
}

impl Edits {
    pub fn is_empty(&self) -> bool {
        self.translate.is_empty()
            && self.strokes.is_empty()
            && self.boxes.is_empty()
            && self.groups.is_empty()
            && self.remove.is_empty()
            && self.add.is_empty()
            && self.text_colors.is_empty()
            && self.texts.is_empty()
            && self.text_styles.is_empty()
            && self.pictures.is_empty()
            && self.locks.is_empty()
            && self.stamp_defs.is_empty()
    }
}

/// An item to add with [`crate::Lesson::add_items`].
#[derive(Clone, Debug, PartialEq)]
pub struct NewItem {
    pub data: ItemData,
    pub created: f64,
    pub group: Option<String>,
    /// Stacking order to keep (a piece of a cut stroke stays where the
    /// stroke was); `None` puts the item on top.
    pub z: Option<f64>,
}
