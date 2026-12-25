//! Agent operations on the open lesson.
//!
//! An [`Op`] is what an MCP tool call becomes when a board is paired. The
//! server serialises it into an `op` message; the board runs it with
//! [`crate::apply`] (document operations), in the board engine (`add_shape`,
//! `add_table`: shape geometry lives there) or in the web app (`snapshot`,
//! `point_at` and the UI half of `set_board_theme`).
//!
//! Pages are 1-based; `page: None` means the page the board is showing.
//! Coordinates are slide pixels from the top-left of the 1920 × 1080 frame.

use rupok_core::Pattern;
use serde::{Deserialize, Serialize};

/// A background pattern name.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PatternName {
    Plain,
    Grid,
    Dots,
    Lines,
}

impl From<PatternName> for Pattern {
    fn from(p: PatternName) -> Self {
        match p {
            PatternName::Plain => Pattern::Plain,
            PatternName::Grid => Pattern::Grid,
            PatternName::Dots => Pattern::Dots,
            PatternName::Lines => Pattern::Lines,
        }
    }
}

/// A rectangle in slide pixels.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

/// Where `write_handwriting` writes: next to items, a region or a point.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Anchor {
    /// Write next to these items (e.g. the strokes of the problem).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub item_ids: Option<Vec<String>>,
    /// Write next to this region (slide pixels).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub region: Option<Rect>,
    /// Start exactly here (top-left of the writing, slide pixels).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub x: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub y: Option<f64>,
    /// `below` (default) or `right` of the items or region.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub side: Option<String>,
    /// Continue earlier writing: the `group` an earlier `write_handwriting`
    /// returned. The new lines go right below it, in its ink, and join its
    /// group (so a solution streamed line by line selects and moves as one).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub group: Option<String>,
}

/// Arguments of [`Op::SetPageDesign`].
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct PageDesignArgs {
    #[serde(default)]
    pub page: Option<u32>,
    /// Give every page this page's resulting look.
    #[serde(default)]
    pub all_pages: bool,
    /// `white`, `paper`, `chalkboard`, `blackboard` or `#rrggbb`.
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub pattern: Option<PatternName>,
    /// SVG markup (no scripts, external references or animation).
    #[serde(default)]
    pub background_svg: Option<String>,
    /// PNG or JPEG bytes, base64 (a `data:` URL is fine too).
    #[serde(default)]
    pub background_image: Option<String>,
    /// `fit`, `fill`, `stretch`, `tile` or `center`.
    #[serde(default)]
    pub background_fit: Option<String>,
    #[serde(default)]
    pub background_opacity: Option<f64>,
    /// A wash of the page colour over the image, for readable ink.
    #[serde(default)]
    pub background_dim: Option<bool>,
    #[serde(default)]
    pub remove_background: bool,
}

/// Arguments of [`Op::EditImage`]. What is not given stays as it is.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct EditImageArgs {
    #[serde(default)]
    pub page: Option<u32>,
    pub item_id: String,
    /// Keep only the part of the picture under this rectangle, in slide
    /// pixels, as the picture lies on the slide now.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub crop: Option<Rect>,
    /// Show the whole picture again.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub uncrop: bool,
    /// Light becomes dark and dark light; hues stay.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub invert: Option<bool>,
    /// Make a plain white background see-through.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub remove_white: Option<bool>,
    /// How far from white still counts, 0 to 1 (default 0.15).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub white_tolerance: Option<f64>,
    /// `none`, `h` (left to right), `v` (upside down) or `hv`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub flip: Option<String>,
    /// 1 is unchanged, 0 to 3.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub brightness: Option<f64>,
    /// 1 is unchanged, 0 to 3.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub contrast: Option<f64>,
    /// 0 to 1.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub opacity: Option<f64>,
    /// Corner radius as a fraction of the shorter side, 0 to 0.5.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub corners: Option<f64>,
    /// Replace the picture with the one of another image item on this page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replace_with_item: Option<String>,
    /// Replace the picture with PNG or JPEG bytes, base64.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub replace_with_image: Option<String>,
    /// Drop every edit: the picture as it was put in.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub reset: bool,
    /// The finished picture. Only the board fills this in: it draws the
    /// picture and runs the operation again.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub baked: Option<BakedPicture>,
}

/// A picture the board has finished, ready to be written ([`EditImageArgs`]).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BakedPicture {
    /// Name of the finished picture among the lesson's assets.
    pub asset: String,
    /// How it was made; none when it is the original.
    #[serde(default)]
    pub edit: Option<rupok_core::PictureEdit>,
    /// Its new box; none keeps the one it has.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub geom: Option<rupok_core::BoxGeom>,
}

/// Arguments of [`Op::SetBranding`].
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct BrandingArgs {
    #[serde(default)]
    pub page: Option<u32>,
    #[serde(default)]
    pub scope: Option<String>,
    #[serde(default)]
    pub logo_svg: Option<String>,
    /// PNG or JPEG bytes, base64.
    #[serde(default)]
    pub logo_image: Option<String>,
    /// `top-left`, `top-right`, `bottom-left` or `bottom-right`.
    #[serde(default)]
    pub logo_corner: Option<String>,
    /// Top-left of the logo as fractions (0..1) of the page.
    #[serde(default)]
    pub logo_x: Option<f64>,
    #[serde(default)]
    pub logo_y: Option<f64>,
    /// Width as a fraction of the page width (0.02..0.6).
    #[serde(default)]
    pub logo_width: Option<f64>,
    #[serde(default)]
    pub logo_opacity: Option<f64>,
    #[serde(default)]
    pub remove_logo: bool,
    /// Text; may use placeholders such as `{lesson}`, `{page}`, `{pages}`.
    #[serde(default)]
    pub school: Option<String>,
    #[serde(default)]
    pub teacher: Option<String>,
    #[serde(default)]
    pub class: Option<String>,
    #[serde(default)]
    pub date: Option<bool>,
    /// `top` (header) or `bottom` (footer).
    #[serde(default)]
    pub text_position: Option<String>,
    /// `left`, `center` or `right`.
    #[serde(default)]
    pub text_align: Option<String>,
    /// Hide (true) or show again (false) branding on this page.
    #[serde(default)]
    pub hidden: Option<bool>,
    /// Remove the branding (of the lesson, or the page's own).
    #[serde(default)]
    pub remove: bool,
}

/// One stroke for [`Op::DrawStroke`]: points in slide pixels, each
/// `[x, y]` or `[x, y, pressure]` (pressure 0..1, default 0.5).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct StrokeArg {
    pub points: Vec<Vec<f64>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub brush: Option<String>,
}

/// Declarative behaviour of a custom stamp (no code): what happens when it
/// is placed. Unknown values are refused with a clear error.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct StampBehavior {
    /// `none`, `pop` (default), `sparkle`, `bounce`, `spin` or `fade-in`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub animation: Option<String>,
    /// A short burst around the stamp: `none`, `stars`, `confetti`,
    /// `hearts` or `sparkles`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub burst: Option<String>,
    /// Burst colours `#rrggbb` (at most 6). Default: the stamp's colour.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub burst_colors: Vec<String>,
    /// Show a number badge counting this stamp's placements on the page.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub counter: bool,
    /// A short built-in sound (respects the board's mute): `none`, `chime`,
    /// `pop`, `ding`, `tada`, `clap` or `whoosh`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sound: Option<String>,
    /// Fade the stamp away this many seconds after it is placed (1–600).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fade_after: Option<f64>,
}

/// A custom stamp definition, as given to `create_stamp` / `update_stamp`
/// (every field optional for an update) and as stored (spec: Custom
/// stamps). See [`crate::stamps`].
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct StampDef {
    /// `a-z`, `0-9`, `-`, at most 32 bytes; generated from the name when
    /// omitted. Built-in stamp ids are reserved.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub keywords: Vec<String>,
    /// `svg`, `emoji`, `text` or `smart` (a tiny Smart Object).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub art: Option<String>,
    /// SVG markup (sanitised: no scripts, handlers, external references or
    /// animation). `currentColor` takes the stamp's colour.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub svg: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub emoji: Option<String>,
    /// A short label drawn as a pill (`text` art).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    /// `#rrggbb`: the pill colour, or the tint of `currentColor` in SVG.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// Default height in slide pixels (24–600).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<f64>,
    #[serde(default, alias = "behaviour", skip_serializing_if = "Option::is_none")]
    pub behavior: Option<StampBehavior>,
    /// `smart` art: the Smart Object HTML (sandboxed, offline, no network).
    /// Not stored in the definition: it becomes a bundle in the lesson.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub html: Option<String>,
    /// `smart` art: the bundle in the lesson (set by Rupok).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bundle: Option<String>,
    /// `smart` art: width and height of a placement (40–800, default 200).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub width: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum Op {
    // ------------------------------------------------------------- reads
    /// Outline of one page (default: the current page) with item ids, text,
    /// objects, ink bounds and the selection.
    GetPage {
        #[serde(default)]
        page: Option<u32>,
    },
    /// Outline of every page (same shape as the file `get_lesson_outline`).
    GetOutline,
    /// The items the teacher has selected on the current page.
    GetSelection,
    /// A PNG of a page, rendered by the board app.
    Snapshot {
        #[serde(default)]
        page: Option<u32>,
        /// Only this region (slide pixels).
        #[serde(default)]
        region: Option<Rect>,
        /// Frame these items (with a margin) instead of the whole page.
        #[serde(default)]
        item_ids: Option<Vec<String>>,
        /// Image width in pixels (default 1280, max 1920).
        #[serde(default)]
        width: Option<u32>,
    },

    // -------------------------------------------------------- presenting
    GoToPage {
        page: u32,
    },
    /// A temporary laser ring or highlight box (board app only, not saved).
    PointAt {
        x: f64,
        y: f64,
        #[serde(default)]
        w: Option<f64>,
        #[serde(default)]
        h: Option<f64>,
        #[serde(default)]
        label: Option<String>,
        #[serde(default)]
        seconds: Option<f64>,
    },
    /// Page colour and pattern of the current page; `ui` (light, dark,
    /// system) is the app theme and is handled by the board app.
    SetBoardTheme {
        #[serde(default)]
        page_color: Option<String>,
        #[serde(default)]
        pattern: Option<PatternName>,
        #[serde(default)]
        ui: Option<String>,
    },

    // ------------------------------------------------------------ writes
    AddPage {
        #[serde(default)]
        title: Option<String>,
        /// 1-based position; `None` appends.
        #[serde(default)]
        index: Option<u32>,
        #[serde(default)]
        pattern: Option<PatternName>,
        #[serde(default)]
        color: Option<String>,
    },
    AddPageAfterCurrent {
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        pattern: Option<PatternName>,
        #[serde(default)]
        color: Option<String>,
        /// Show the new page right away.
        #[serde(default)]
        show: bool,
    },
    AddText {
        #[serde(default)]
        page: Option<u32>,
        text: String,
        x: f64,
        y: f64,
        #[serde(default)]
        w: Option<f64>,
        #[serde(default)]
        size: Option<f64>,
        #[serde(default)]
        color: Option<String>,
        /// In the handwritten face.
        #[serde(default)]
        hand: bool,
    },
    AddSmartObject {
        #[serde(default)]
        page: Option<u32>,
        html: String,
        title: String,
        #[serde(default)]
        width: Option<f64>,
        #[serde(default)]
        height: Option<f64>,
        #[serde(default)]
        steps: Option<u32>,
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
        #[serde(default)]
        network_hosts: Option<Vec<String>>,
    },
    /// A YouTube video or a trusted web embed (PhET, GeoGebra, Desmos,
    /// Google Slides/Docs, Wikipedia, Khan Academy) by `url`, or a video or
    /// audio file (`file_base64`) stored in the lesson.
    AddMedia {
        #[serde(default)]
        page: Option<u32>,
        #[serde(default)]
        url: Option<String>,
        #[serde(default)]
        file_base64: Option<String>,
        #[serde(default)]
        file_name: Option<String>,
        #[serde(default)]
        title: Option<String>,
        /// Play from / to, seconds.
        #[serde(default)]
        start: Option<f64>,
        #[serde(default)]
        end: Option<f64>,
        #[serde(default)]
        muted: Option<bool>,
        #[serde(default, rename = "loop")]
        looped: Option<bool>,
        #[serde(default)]
        autoplay: Option<bool>,
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
        #[serde(default)]
        width: Option<f64>,
        #[serde(default)]
        height: Option<f64>,
    },
    /// A 3D model (`.glb`, or `.gltf` with everything embedded) as the
    /// built-in viewer Smart Object.
    AddModel {
        #[serde(default)]
        page: Option<u32>,
        file_base64: String,
        #[serde(default)]
        file_name: Option<String>,
        #[serde(default)]
        title: Option<String>,
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
        #[serde(default)]
        width: Option<f64>,
        #[serde(default)]
        height: Option<f64>,
    },
    UpdateSmartObject {
        bundle_id: String,
        html: String,
        #[serde(default)]
        steps: Option<u32>,
        #[serde(default)]
        network_hosts: Option<Vec<String>>,
    },
    DeleteItem {
        #[serde(default)]
        page: Option<u32>,
        item_id: String,
    },
    SetPageBackground {
        #[serde(default)]
        page: Option<u32>,
        #[serde(default)]
        pattern: Option<PatternName>,
        #[serde(default)]
        color: Option<String>,
    },
    /// Page design (spec: Page design): the colour, pattern and background
    /// image of a page, or of every page with `all_pages`, as one undo step.
    /// With nothing to change it returns the page's design.
    SetPageDesign(Box<PageDesignArgs>),
    /// Branding: a logo and a header or footer line on every page
    /// (`scope: "lesson"`, default) or on one page (`scope: "page"`), as one
    /// undo step. Only the given fields change. With nothing to change it
    /// returns the branding.
    SetBranding(Box<BrandingArgs>),
    /// Remove items (typically handwriting) and put a text box in their place.
    ReplaceItemsWithText {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        text: String,
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
        #[serde(default)]
        size: Option<f64>,
        #[serde(default)]
        color: Option<String>,
    },
    /// Write lines (text with inline LaTeX) on the board as handwriting
    /// strokes, placed next to the anchor without covering anything, as one
    /// undo step. The board animates them stroke by stroke.
    WriteHandwriting {
        #[serde(default)]
        page: Option<u32>,
        lines: Vec<String>,
        #[serde(default)]
        anchor: Option<Anchor>,
        /// `teacher` (the teacher's calibrated hand where taught), `neat`
        /// (print), `joined` (print, letters linked) or `cursive` (a script hand).
        #[serde(default)]
        style: Option<String>,
        /// Pen speed multiplier, 0.25 to 4 (default 1).
        #[serde(default)]
        speed: Option<f64>,
        /// Ink colour `#rrggbb`. Default: the anchor ink's colour.
        #[serde(default)]
        color: Option<String>,
        /// Height of a capital or digit in slide pixels. Default: matches the
        /// anchor's handwriting.
        #[serde(default)]
        size: Option<f64>,
        /// `all` (write everything) or `one-line-per-click` (the teacher
        /// reveals each line with Next). Handled by the board's animation.
        #[serde(default)]
        step_mode: Option<String>,
    },
    /// Draw a shape (one of the Shapes picker's ids: `rect`, `circle`,
    /// `arrow`, `venn2`, …) in the box `x, y, w, h`; segment shapes (line,
    /// arrows) go from `(x, y)` to `(x + w, y + h)`. Run by the board app's
    /// engine, which owns shape geometry.
    AddShape {
        #[serde(default)]
        page: Option<u32>,
        shape: String,
        x: f64,
        y: f64,
        w: f64,
        h: f64,
        /// Line colour `#rrggbb`. Default: readable on the page.
        #[serde(default)]
        color: Option<String>,
        /// Fill colour `#rrggbb` or `#rrggbbaa` (closed shapes). Default: none.
        #[serde(default)]
        fill: Option<String>,
        /// Line width in slide pixels. Default 4.
        #[serde(default)]
        width: Option<f64>,
        #[serde(default)]
        dashed: Option<bool>,
        /// Text centred inside the shape (e.g. a flowchart step).
        #[serde(default)]
        text: Option<String>,
    },
    /// Draw a table of `rows` × `cols` (1–10 each) at `x, y`, optionally with
    /// cell text (`cells[row][col]`). Run by the board app's engine.
    AddTable {
        #[serde(default)]
        page: Option<u32>,
        x: f64,
        y: f64,
        rows: u32,
        cols: u32,
        #[serde(default)]
        w: Option<f64>,
        #[serde(default)]
        h: Option<f64>,
        #[serde(default)]
        cells: Option<Vec<Vec<String>>>,
        #[serde(default)]
        color: Option<String>,
        /// Fill of the header row `#rrggbb[aa]`. Default: none.
        #[serde(default)]
        header_fill: Option<String>,
        /// Cell text size in slide pixels. Default: fits the rows (24–40).
        #[serde(default)]
        text_size: Option<f64>,
    },
    /// A "working" card on the board while the agent builds something: the
    /// spot where the result will appear, the current step, the plan and an
    /// optional live preview. Run by the board app; not saved in the lesson.
    /// See [`crate::progress`].
    ShowProgress(Box<crate::progress::ProgressArgs>),
    /// Move a Smart Object's build step: absolute `step`, or `delta` (default +1).
    StepObject {
        #[serde(default)]
        page: Option<u32>,
        #[serde(default)]
        item_id: Option<String>,
        #[serde(default)]
        step: Option<u32>,
        #[serde(default)]
        delta: Option<i32>,
    },

    // ------------------------------------------------------------ pages
    /// Every page: number, id, title, look and item count (lighter than
    /// `get_outline`).
    ListPages,
    /// Move pages (1-based) together so the first ends at position `to`
    /// (1-based, in the order after the move), keeping their order.
    MovePages {
        pages: Vec<u32>,
        to: u32,
    },
    /// Delete pages; a lesson keeps at least one page.
    DeletePages {
        pages: Vec<u32>,
    },
    /// Copy pages, each right after its original.
    DuplicatePages {
        pages: Vec<u32>,
    },
    SetPageTitle {
        #[serde(default)]
        page: Option<u32>,
        title: String,
    },

    // ------------------------------------------------------------ items
    /// Select items on the board (board only; the teacher sees the handles).
    SelectItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
    },
    /// Move items by (`dx`, `dy`), or so their bounds' top-left lands at
    /// (`x`, `y`).
    MoveItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        #[serde(default)]
        dx: Option<f64>,
        #[serde(default)]
        dy: Option<f64>,
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
    },
    /// Align (`left`, `center`, `right`, `top`, `middle`, `bottom`) and/or
    /// distribute (`horizontal`, `vertical`) items; groups move as one.
    AlignItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        #[serde(default)]
        align: Option<String>,
        #[serde(default)]
        distribute: Option<String>,
        /// `items` (default: their common bounds) or `page` (the slide frame).
        #[serde(default)]
        relative_to: Option<String>,
    },
    /// Restyle ink, shapes, text and stamps.
    RestyleItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        width: Option<f64>,
        #[serde(default)]
        brush: Option<String>,
        /// Shape fill `#rrggbb[aa]`, or `none` to remove it.
        #[serde(default)]
        fill: Option<String>,
        #[serde(default)]
        opacity: Option<f64>,
        #[serde(default)]
        dashed: Option<bool>,
        /// Font size of text items.
        #[serde(default)]
        text_size: Option<f64>,
        /// Text: `default`, `serif`, `geometric`, `mono` or `hand`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        font: Option<String>,
        /// Text: 100 to 900 (the board's own is 500, bold is 700).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        weight: Option<u32>,
        /// Text: `left`, `center` or `right`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        align: Option<String>,
        /// Text: line height as a multiple of the size, 0.8 to 3 (1.25).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        line_height: Option<f64>,
        /// Text: extra space between letters as a fraction of the size, -0.1
        /// to 1 (0).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        letter_spacing: Option<f64>,
    },
    /// Crop, recolour, flip, round, fade, replace or reset a picture. The
    /// board draws the finished picture; see [`EditImageArgs`].
    EditImage(Box<EditImageArgs>),
    /// Turn text, stamps, pictures and Smart Objects about their own centre:
    /// `to` an angle or `by` one more, in degrees clockwise.
    RotateItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        to: Option<f64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        by: Option<f64>,
    },
    /// Lock items (with their groups) so nothing moves, changes or erases
    /// them, or unlock them with `locked: false`.
    LockItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        locked: Option<bool>,
    },
    /// Show ink on every build step of the slide, or (`keep: false`) let it
    /// go with what it was drawn about, as new ink does.
    KeepInk {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        keep: Option<bool>,
    },
    /// Copy items on the same page, moved by (`dx`, `dy`).
    DuplicateItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        dx: Option<f64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        dy: Option<f64>,
    },
    /// Scale items by `factor` about the centre of their bounds.
    ScaleItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        factor: f64,
    },
    GroupItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
    },
    UngroupItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
    },
    /// Bring items to the `front` (default) or send them to the `back`.
    ReorderItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
        #[serde(default)]
        to: Option<String>,
    },
    DeleteItems {
        #[serde(default)]
        page: Option<u32>,
        item_ids: Vec<String>,
    },
    /// Draw ink strokes from points (one stroke via `points`, or several
    /// via `strokes`), as one undo step.
    DrawStroke {
        #[serde(default)]
        page: Option<u32>,
        #[serde(default)]
        points: Option<Vec<Vec<f64>>>,
        #[serde(default)]
        strokes: Option<Vec<StrokeArg>>,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        width: Option<f64>,
        #[serde(default)]
        brush: Option<String>,
        #[serde(default)]
        opacity: Option<f64>,
        /// `pen` (default) or `highlighter`.
        #[serde(default)]
        tool: Option<String>,
    },
    /// Change a text box: its text, size, colour, position or the width it
    /// wraps at.
    UpdateText {
        #[serde(default)]
        page: Option<u32>,
        item_id: String,
        #[serde(default)]
        text: Option<String>,
        #[serde(default)]
        size: Option<f64>,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
        #[serde(default)]
        w: Option<f64>,
    },
    /// Change words inside one Smart Object, in place: only those words change
    /// in its HTML, and its step and saved state stay.
    EditObjectText {
        #[serde(default)]
        page: Option<u32>,
        item_id: String,
        /// The words as the slide shows them.
        text: String,
        new_text: String,
        /// Which one, from 1, when the words are there more than once.
        #[serde(default)]
        nth: Option<u32>,
        /// How many the caller sees (the board, which can count them on the
        /// slide). A different count in the HTML is refused.
        #[serde(default)]
        of: Option<u32>,
    },

    // ----------------------------------------------------------- stamps
    /// Built-in stamps and the lesson's custom stamps (the board adds the
    /// teacher's device library).
    ListStamps,
    CreateStamp(Box<StampDef>),
    /// Change a custom stamp; only the given fields change. `base` is the
    /// definition from the board's device library when the lesson does not
    /// have it yet (set by the board, not by agents).
    UpdateStamp {
        #[serde(flatten)]
        def: Box<StampDef>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        base: Option<Box<StampDef>>,
    },
    /// Delete a custom stamp. Placements keep it in the lesson unless
    /// `remove_placements`. `in_library` is set by the board.
    DeleteStamp {
        id: String,
        #[serde(default)]
        remove_placements: bool,
        #[serde(default, skip_serializing_if = "std::ops::Not::not")]
        in_library: bool,
    },
    /// Place a stamp (built-in or custom) at (`x`, `y`), `size` high.
    /// `def` is a custom stamp from the board's device library (set by the
    /// board, not by agents).
    AddStamp {
        #[serde(default)]
        page: Option<u32>,
        stamp: String,
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
        #[serde(default)]
        size: Option<f64>,
        #[serde(default)]
        color: Option<String>,
        /// The emoji of the `emoji` stamp, a badge number, a label's words.
        #[serde(default)]
        text: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        def: Option<Box<StampDef>>,
    },

    // ------------------------------------------- board app (live only)
    /// Switch mode: `prepare`, `teach` or `student`.
    SetMode {
        mode: String,
    },
    /// Zoom the view (`zoom`: 1 = 100 %) around (`x`, `y`) in slide pixels.
    ZoomTo {
        #[serde(default)]
        zoom: Option<f64>,
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
    },
    /// Fit the page to the screen.
    FitPage,
    StartReplay {
        #[serde(default)]
        page: Option<u32>,
        /// 0.5–8, default 2.
        #[serde(default)]
        speed: Option<f64>,
    },
    StopReplay,
    /// Make rough strokes neat shapes: `item_ids`, or the teacher's selection.
    TidyShapes {
        #[serde(default)]
        item_ids: Option<Vec<String>>,
    },
    /// A short burst of stars and confetti across the board (not saved).
    Celebrate {
        #[serde(default)]
        kind: Option<String>,
    },
    /// The teacher's current tool and its colour, width and pen style.
    SetTool {
        tool: String,
        #[serde(default)]
        color: Option<String>,
        #[serde(default)]
        width: Option<f64>,
        #[serde(default)]
        brush: Option<String>,
    },
    /// Undo the agent's own last change, if it is still the newest.
    Undo,
    /// Make a PDF of the lesson on the board; it answers the bytes
    /// (`pdf_base64`) and, with `download`, also saves it on the board.
    ExportPdf {
        /// `all` (default), `current`, or a range like `2-5`.
        #[serde(default)]
        pages: Option<String>,
        /// `slides` (default), `handout-2` or `handout-3`.
        #[serde(default)]
        layout: Option<String>,
        /// Slides with build steps: `finished` (default) or `each`.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        steps: Option<String>,
        #[serde(default)]
        ink: Option<bool>,
        #[serde(default)]
        print_friendly: Option<bool>,
        #[serde(default)]
        download: bool,
    },
    LibraryList {
        #[serde(default)]
        folder: Option<String>,
        #[serde(default)]
        query: Option<String>,
    },
    LibraryOpen {
        id: String,
    },
    LibraryCreateLesson {
        title: String,
        #[serde(default)]
        folder: Option<String>,
        /// `blank`, `slides`, `lined` or `grid`.
        #[serde(default)]
        template: Option<String>,
        #[serde(default)]
        open: bool,
    },
    LibraryMove {
        id: String,
        folder: Option<String>,
    },
    LibraryRename {
        id: String,
        name: String,
    },
    LibraryTrash {
        id: String,
    },
    GetSettings,
    SetSetting {
        key: String,
        value: serde_json::Value,
    },
    GetDockLayout {
        #[serde(default)]
        mode: Option<String>,
    },
    SetDockLayout {
        #[serde(default)]
        mode: Option<String>,
        layout: serde_json::Value,
    },
    ListDockItems,
    SaveDockPreset {
        name: String,
        #[serde(default)]
        modes: Option<Vec<String>>,
    },
    ApplyDockPreset {
        name: String,
    },
    /// The Classic layout: the first and last islands trade sides (the menu
    /// island on the right). `swapped` sets it; omitted, it toggles.
    SwapIslands {
        #[serde(default)]
        swapped: Option<bool>,
    },
    /// Show or hide the page thumbnails on their screen edge, as the edge
    /// tab does: `open` true or false (omitted: toggle). `side` (`left` or
    /// `right`) also moves them to that edge and keeps it (the setting
    /// `appearance.pagesSide`).
    ShowPagesPanel {
        #[serde(default)]
        open: Option<bool>,
        #[serde(default)]
        side: Option<String>,
    },
    /// The Classic layout: move an island (`island`: its id, label or
    /// 1-based number, or "all") to a `place` (`bottom-left` … `top-right`)
    /// or every island to an `edge` (top, bottom), fold it (`collapsed`), or
    /// `reset` them all to the bottom.
    MoveIsland {
        #[serde(default)]
        mode: Option<String>,
        #[serde(default)]
        island: Option<serde_json::Value>,
        #[serde(default)]
        place: Option<String>,
        #[serde(default)]
        edge: Option<String>,
        #[serde(default)]
        collapsed: Option<bool>,
        #[serde(default)]
        reset: Option<bool>,
    },
    /// Open the class panel of a partner platform (spec/partner-panel.md)
    /// beside the board: only a partner in Rupok's built-in registry that the
    /// teacher has turned on in Settings → Partners. `partner` is its id
    /// (`course37`; default: the one turned on), `side` is `left` or `right`,
    /// `width` 320–720 CSS pixels. Turning a partner on, signing in to it,
    /// letting it add to the board and giving a student the pen stay the
    /// teacher's.
    OpenPartnerPanel {
        #[serde(default)]
        partner: Option<String>,
        #[serde(default)]
        side: Option<String>,
        #[serde(default)]
        width: Option<f64>,
    },
    /// Close the partner class panel.
    ClosePartnerPanel,
    /// Float over other apps (the desktop app): the board hides behind a
    /// small toolbar that stays on top of every app, with the marker (ink
    /// over the screen), the class panel and Smart Objects; the teacher picks
    /// which (settings `modes.floatMarker`, `modes.floatPartner`,
    /// `modes.floatObjects`). `on` true or false (omitted: toggle). Refused
    /// in Student view and outside the desktop app.
    SetFloatMode {
        #[serde(default)]
        on: Option<bool>,
    },

    // ------------------------------------------- Rupok Cloud (live only)
    /// Put the lesson open on the board in the teacher's Rupok Cloud (an
    /// upload when it is still local; from then on it is edited there).
    /// Needs the teacher signed in to Rupok Cloud on the board. Returns
    /// `cloud_id`.
    CloudUploadLesson,
    /// A view-only link ("can view and copy": students view, download a PDF
    /// and make their own copy) to the lesson open on the board, uploading
    /// it first if needed. The board asks the teacher in its own dialog the
    /// first time for each lesson. Returns `url`, `embed_url`, `cloud_id`.
    CloudShareLesson,
    /// Open a lesson from the teacher's Rupok Cloud by its id (the open
    /// lesson is saved first; with unsaved changes the board asks).
    CloudOpenLesson {
        cloud_id: String,
    },
    /// Read a lesson file from the teacher's Rupok Cloud (own or shared with
    /// them) without opening it: `rpk_base64`. Used by `get_lesson_outline`
    /// with `path: "cloud:<id>"`.
    CloudReadLesson {
        cloud_id: String,
    },
    /// The teacher's slide preferences (Markdown) kept on the board.
    GetTeachingStyle,
    /// Replace the teacher's slide preferences (Markdown, at most 32 KiB).
    SetTeachingStyle {
        markdown: String,
    },

    // ------------------------------------------------- voice (live only)
    /// Start "Voice text" on the board: the teacher's speech appears as text
    /// in a box at `x, y` (slide pixels; default the last place or the middle
    /// of the page), `w` wide, wrapped inside the page. `mode` is `text`
    /// (default) or `ask` (the speech becomes a prompt to the AI chat);
    /// `style` is `typed` (default) or `handwriting`; `lang` is a BCP 47 tag
    /// (`en-US`, `bn-BD`). Run by the board app, which owns the microphone.
    StartVoiceText {
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
        #[serde(default)]
        w: Option<f64>,
        #[serde(default)]
        lang: Option<String>,
        #[serde(default)]
        mode: Option<String>,
        #[serde(default)]
        style: Option<String>,
    },
    /// Stop "Voice text": what was said becomes a text item (one undo step),
    /// or is thrown away with `cancel`. Run by the board app.
    StopVoiceText {
        #[serde(default)]
        cancel: Option<bool>,
    },
    /// The magic pen: a fast model draws `prompt` ("a plant cell with
    /// labels") live on the page, outline first, then each part, then the
    /// labels, in the box `x, y, w, h` (slide pixels; default from `x, y` to
    /// the page's edges, or the whole page). With `about_selection` the pen
    /// sees a picture of the teacher's selection and draws beside it
    /// ("Visualize this", "make a graph of this"). Returns when the drawing
    /// is done. Run by the board app with the teacher's Claude key
    /// (apps/board/src/magicPen/).
    MagicDraw {
        prompt: String,
        #[serde(default)]
        about_selection: Option<bool>,
        /// With `about_selection`: "Fix this", the selection is redrawn clean
        /// in its own place (the rough original is removed; one Undo brings it back).
        #[serde(default)]
        fix: Option<bool>,
        #[serde(default)]
        x: Option<f64>,
        #[serde(default)]
        y: Option<f64>,
        #[serde(default)]
        w: Option<f64>,
        #[serde(default)]
        h: Option<f64>,
    },
}

/// How an op touches the board, for the teacher's "Allow AI to edit live"
/// toggle and the Student view.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Access {
    /// Reads only; always allowed while paired.
    Read,
    /// Changes what the class sees but not the lesson (navigation, pointer, theme).
    Control,
    /// Changes the lesson document.
    Write,
}

impl Op {
    /// The snake_case name, as in the `op` tag and the commit message.
    pub fn name(&self) -> &'static str {
        match self {
            Op::GetPage { .. } => "get_page",
            Op::GetOutline => "get_outline",
            Op::GetSelection => "get_selection",
            Op::Snapshot { .. } => "snapshot",
            Op::GoToPage { .. } => "go_to_page",
            Op::PointAt { .. } => "point_at",
            Op::SetBoardTheme { .. } => "set_board_theme",
            Op::AddPage { .. } => "add_page",
            Op::AddPageAfterCurrent { .. } => "add_page_after_current",
            Op::AddText { .. } => "add_text",
            Op::AddSmartObject { .. } => "add_smart_object",
            Op::UpdateSmartObject { .. } => "update_smart_object",
            Op::AddMedia { .. } => "add_media",
            Op::AddModel { .. } => "add_model",
            Op::DeleteItem { .. } => "delete_item",
            Op::SetPageBackground { .. } => "set_page_background",
            Op::SetPageDesign(_) => "set_page_design",
            Op::SetBranding(_) => "set_branding",
            Op::ReplaceItemsWithText { .. } => "replace_items_with_text",
            Op::StepObject { .. } => "step_object",
            Op::WriteHandwriting { .. } => "write_handwriting",
            Op::AddShape { .. } => "add_shape",
            Op::AddTable { .. } => "add_table",
            Op::StartVoiceText { .. } => "start_voice_text",
            Op::StopVoiceText { .. } => "stop_voice_text",
            Op::MagicDraw { .. } => "magic_draw",
            Op::ListPages => "list_pages",
            Op::MovePages { .. } => "move_pages",
            Op::DeletePages { .. } => "delete_pages",
            Op::DuplicatePages { .. } => "duplicate_pages",
            Op::SetPageTitle { .. } => "set_page_title",
            Op::SelectItems { .. } => "select_items",
            Op::MoveItems { .. } => "move_items",
            Op::AlignItems { .. } => "align_items",
            Op::RestyleItems { .. } => "restyle_items",
            Op::EditImage(_) => "edit_image",
            Op::RotateItems { .. } => "rotate_items",
            Op::LockItems { .. } => "lock_items",
            Op::KeepInk { .. } => "keep_ink",
            Op::DuplicateItems { .. } => "duplicate_items",
            Op::ScaleItems { .. } => "scale_items",
            Op::GroupItems { .. } => "group_items",
            Op::UngroupItems { .. } => "ungroup_items",
            Op::ReorderItems { .. } => "reorder_items",
            Op::DeleteItems { .. } => "delete_items",
            Op::DrawStroke { .. } => "draw_stroke",
            Op::UpdateText { .. } => "update_text",
            Op::EditObjectText { .. } => "edit_object_text",
            Op::ListStamps => "list_stamps",
            Op::CreateStamp(_) => "create_stamp",
            Op::UpdateStamp { .. } => "update_stamp",
            Op::DeleteStamp { .. } => "delete_stamp",
            Op::AddStamp { .. } => "add_stamp",
            Op::SetMode { .. } => "set_mode",
            Op::ZoomTo { .. } => "zoom_to",
            Op::FitPage => "fit_page",
            Op::StartReplay { .. } => "start_replay",
            Op::StopReplay => "stop_replay",
            Op::TidyShapes { .. } => "tidy_shapes",
            Op::Celebrate { .. } => "celebrate",
            Op::SetTool { .. } => "set_tool",
            Op::Undo => "undo",
            Op::ExportPdf { .. } => "export_pdf",
            Op::LibraryList { .. } => "library_list",
            Op::LibraryOpen { .. } => "library_open",
            Op::LibraryCreateLesson { .. } => "library_create_lesson",
            Op::LibraryMove { .. } => "library_move",
            Op::LibraryRename { .. } => "library_rename",
            Op::LibraryTrash { .. } => "library_trash",
            Op::GetSettings => "get_settings",
            Op::SetSetting { .. } => "set_setting",
            Op::GetDockLayout { .. } => "get_dock_layout",
            Op::SetDockLayout { .. } => "set_dock_layout",
            Op::ListDockItems => "list_dock_items",
            Op::SaveDockPreset { .. } => "save_dock_preset",
            Op::ApplyDockPreset { .. } => "apply_dock_preset",
            Op::SwapIslands { .. } => "swap_islands",
            Op::MoveIsland { .. } => "move_island",
            Op::ShowPagesPanel { .. } => "show_pages_panel",
            Op::OpenPartnerPanel { .. } => "open_partner_panel",
            Op::ClosePartnerPanel => "close_partner_panel",
            Op::SetFloatMode { .. } => "set_float_mode",
            Op::CloudUploadLesson => "cloud_upload_lesson",
            Op::CloudShareLesson => "cloud_share_lesson",
            Op::CloudOpenLesson { .. } => "cloud_open_lesson",
            Op::CloudReadLesson { .. } => "cloud_read_lesson",
            Op::GetTeachingStyle => "get_teaching_style",
            Op::SetTeachingStyle { .. } => "set_teaching_style",
            Op::ShowProgress(_) => "show_progress",
        }
    }

    pub fn access(&self) -> Access {
        match self {
            Op::GetPage { .. }
            | Op::GetOutline
            | Op::GetSelection
            | Op::Snapshot { .. }
            | Op::ListPages
            | Op::ListStamps
            | Op::LibraryList { .. }
            | Op::GetSettings
            | Op::GetDockLayout { .. }
            | Op::ListDockItems
            | Op::CloudReadLesson { .. }
            | Op::GetTeachingStyle => Access::Read,
            Op::GoToPage { .. }
            | Op::PointAt { .. }
            | Op::SelectItems { .. }
            | Op::SetMode { .. }
            | Op::ZoomTo { .. }
            | Op::FitPage
            | Op::StartReplay { .. }
            | Op::StopReplay
            | Op::Celebrate { .. }
            | Op::SetTool { .. }
            | Op::ExportPdf { .. }
            | Op::LibraryOpen { .. }
            | Op::ShowPagesPanel { .. }
            | Op::OpenPartnerPanel { .. }
            | Op::ClosePartnerPanel
            | Op::SetFloatMode { .. }
            // Sharing asks the teacher in the board's own dialog; opening is
            // like `library_open`.
            | Op::CloudShareLesson
            | Op::CloudOpenLesson { .. }
            | Op::ShowProgress(_) => Access::Control,
            Op::SetBoardTheme {
                page_color,
                pattern,
                ..
            } => {
                if page_color.is_some() || pattern.is_some() {
                    Access::Write
                } else {
                    Access::Control
                }
            }
            _ => Access::Write,
        }
    }

    /// Ops the board app runs itself (UI state, the library, settings):
    /// [`crate::apply`] refuses them and lesson files cannot run them.
    pub fn board_only(&self) -> bool {
        matches!(
            self,
            Op::Snapshot { .. }
                | Op::PointAt { .. }
                | Op::SetMode { .. }
                | Op::ZoomTo { .. }
                | Op::FitPage
                | Op::StartReplay { .. }
                | Op::StopReplay
                | Op::TidyShapes { .. }
                | Op::Celebrate { .. }
                | Op::SetTool { .. }
                | Op::Undo
                | Op::ExportPdf { .. }
                | Op::LibraryList { .. }
                | Op::LibraryOpen { .. }
                | Op::LibraryCreateLesson { .. }
                | Op::LibraryMove { .. }
                | Op::LibraryRename { .. }
                | Op::LibraryTrash { .. }
                | Op::GetSettings
                | Op::SetSetting { .. }
                | Op::GetDockLayout { .. }
                | Op::SetDockLayout { .. }
                | Op::ListDockItems
                | Op::SaveDockPreset { .. }
                | Op::ApplyDockPreset { .. }
                | Op::SwapIslands { .. }
                | Op::MoveIsland { .. }
                | Op::ShowPagesPanel { .. }
                | Op::OpenPartnerPanel { .. }
                | Op::ClosePartnerPanel
                | Op::SetFloatMode { .. }
                | Op::CloudUploadLesson
                | Op::CloudShareLesson
                | Op::CloudOpenLesson { .. }
                | Op::CloudReadLesson { .. }
                | Op::GetTeachingStyle
                | Op::SetTeachingStyle { .. }
                | Op::StartVoiceText { .. }
                | Op::StopVoiceText { .. }
                | Op::MagicDraw { .. }
                | Op::EditImage(_)
                | Op::ShowProgress(_)
        )
    }

    /// A short label for the board's activity feed, e.g. `added text`.
    pub fn label(&self) -> &'static str {
        match self {
            Op::GetPage { .. } | Op::GetOutline | Op::GetSelection => "read the board",
            Op::Snapshot { .. } => "looked at the board",
            Op::GoToPage { .. } => "changed page",
            Op::PointAt { .. } => "pointed at the board",
            Op::SetBoardTheme { .. } => "changed the board theme",
            Op::AddPage { .. } | Op::AddPageAfterCurrent { .. } => "added a page",
            Op::AddText { .. } => "added text",
            Op::AddSmartObject { .. } => "added a Smart Object",
            Op::UpdateSmartObject { .. } => "updated a Smart Object",
            Op::AddMedia { .. } => "added media",
            Op::AddModel { .. } => "added a 3D model",
            Op::DeleteItem { .. } => "deleted an item",
            Op::SetPageBackground { .. } => "changed the background",
            Op::SetPageDesign(_) => "changed the page design",
            Op::SetBranding(_) => "changed the branding",
            Op::ReplaceItemsWithText { .. } => "turned ink into text",
            Op::StepObject { .. } => "stepped a Smart Object",
            Op::WriteHandwriting { .. } => "wrote on the board",
            Op::AddShape { .. } => "drew a shape",
            Op::AddTable { .. } => "drew a table",
            Op::StartVoiceText { .. } => "started voice text",
            Op::StopVoiceText { .. } => "stopped voice text",
            Op::MagicDraw { .. } => "drew with the magic pen",
            Op::ListPages => "read the lesson",
            Op::MovePages { .. } => "moved pages",
            Op::DeletePages { .. } => "deleted pages",
            Op::DuplicatePages { .. } => "duplicated pages",
            Op::SetPageTitle { .. } => "renamed a page",
            Op::SelectItems { .. } => "selected items",
            Op::MoveItems { .. } => "moved items",
            Op::AlignItems { .. } => "aligned items",
            Op::RestyleItems { .. } => "restyled items",
            Op::EditImage(_) => "edited a picture",
            Op::RotateItems { .. } => "turned items",
            Op::LockItems {
                locked: Some(false),
                ..
            } => "unlocked items",
            Op::LockItems { .. } => "locked items",
            Op::KeepInk { .. } => "set which steps ink shows on",
            Op::DuplicateItems { .. } => "duplicated items",
            Op::ScaleItems { .. } => "resized items",
            Op::GroupItems { .. } => "grouped items",
            Op::UngroupItems { .. } => "ungrouped items",
            Op::ReorderItems { .. } => "reordered items",
            Op::DeleteItems { .. } => "deleted items",
            Op::DrawStroke { .. } => "drew on the board",
            Op::UpdateText { .. } | Op::EditObjectText { .. } => "edited text",
            Op::ListStamps => "read the stamps",
            Op::CreateStamp(_) => "made a stamp",
            Op::UpdateStamp { .. } => "changed a stamp",
            Op::DeleteStamp { .. } => "deleted a stamp",
            Op::AddStamp { .. } => "placed a stamp",
            Op::SetMode { .. } => "changed the mode",
            Op::ZoomTo { .. } => "zoomed",
            Op::FitPage => "fitted the page",
            Op::StartReplay { .. } => "started a replay",
            Op::StopReplay => "stopped the replay",
            Op::TidyShapes { .. } => "made a drawing neat",
            Op::Celebrate { .. } => "celebrated",
            Op::SetTool { .. } => "changed the tool",
            Op::Undo => "undid its change",
            Op::ExportPdf { .. } => "exported a PDF",
            Op::LibraryList { .. } => "read the library",
            Op::LibraryOpen { .. } => "opened a lesson",
            Op::LibraryCreateLesson { .. } => "created a lesson",
            Op::LibraryMove { .. } => "moved a lesson",
            Op::LibraryRename { .. } => "renamed a lesson",
            Op::LibraryTrash { .. } => "moved a lesson to the trash",
            Op::GetSettings => "read the settings",
            Op::SetSetting { .. } => "changed a setting",
            Op::GetDockLayout { .. } => "read the dock",
            Op::SetDockLayout { .. } => "changed the dock",
            Op::ListDockItems => "read the dock",
            Op::SaveDockPreset { .. } => "saved a dock layout",
            Op::ApplyDockPreset { .. } => "changed the dock",
            Op::SwapIslands { .. } => "swapped the islands",
            Op::MoveIsland { .. } => "moved an island",
            Op::ShowPagesPanel { .. } => "showed or hid the pages",
            Op::OpenPartnerPanel { .. } => "opened the class panel",
            Op::ClosePartnerPanel => "closed the class panel",
            Op::SetFloatMode { .. } => "floated Rupok over other apps or brought it back",
            Op::CloudUploadLesson => "put the lesson in Rupok Cloud",
            Op::CloudShareLesson => "asked to share the lesson",
            Op::CloudOpenLesson { .. } => "opened a cloud lesson",
            Op::CloudReadLesson { .. } => "read a cloud lesson",
            Op::GetTeachingStyle => "read the teaching style",
            Op::SetTeachingStyle { .. } => "updated the teaching style",
            Op::ShowProgress(_) => "showed its progress",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_shape() {
        let op: Op =
            serde_json::from_str(r#"{"op":"add_text","text":"Hi","x":10,"y":20}"#).unwrap();
        assert_eq!(
            op,
            Op::AddText {
                page: None,
                text: "Hi".into(),
                x: 10.0,
                y: 20.0,
                w: None,
                size: None,
                color: None,
                hand: false,
            }
        );
        assert_eq!(op.access(), Access::Write);
        let v = serde_json::to_value(Op::GetOutline).unwrap();
        assert_eq!(v, serde_json::json!({"op": "get_outline"}));
        let t: Op = serde_json::from_str(r#"{"op":"set_board_theme","ui":"dark"}"#).unwrap();
        assert_eq!(t.access(), Access::Control);
        let t: Op =
            serde_json::from_str(r#"{"op":"set_board_theme","page_color":"chalkboard"}"#).unwrap();
        assert_eq!(t.access(), Access::Write);
        assert!(serde_json::from_str::<Op>(r#"{"op":"format_disk"}"#).is_err());
        assert_eq!(Op::GetSelection.name(), "get_selection");
        let s: Op = serde_json::from_str(
            r##"{"op":"add_shape","shape":"circle","x":1,"y":2,"w":30,"h":30,"fill":"#a7f3d0"}"##,
        )
        .unwrap();
        assert_eq!((s.name(), s.access()), ("add_shape", Access::Write));
        let t: Op =
            serde_json::from_str(r#"{"op":"add_table","x":0,"y":0,"rows":3,"cols":4}"#).unwrap();
        assert_eq!(t.name(), "add_table");
        let v: Op =
            serde_json::from_str(r#"{"op":"start_voice_text","x":100,"y":200,"lang":"bn-BD"}"#)
                .unwrap();
        assert_eq!((v.name(), v.access()), ("start_voice_text", Access::Write));
        let v: Op = serde_json::from_str(r#"{"op":"stop_voice_text"}"#).unwrap();
        assert_eq!(v, Op::StopVoiceText { cancel: None });
        let v: Op = serde_json::from_str(r#"{"op":"magic_draw","prompt":"a cell"}"#).unwrap();
        assert_eq!(
            (v.name(), v.access(), v.board_only()),
            ("magic_draw", Access::Write, true)
        );
    }

    #[test]
    fn show_pages_panel_is_a_board_control() {
        let o: Op = serde_json::from_str(r#"{"op":"show_pages_panel","open":true,"side":"right"}"#)
            .unwrap();
        assert_eq!(
            o,
            Op::ShowPagesPanel {
                open: Some(true),
                side: Some("right".into()),
            }
        );
        assert_eq!(
            (o.name(), o.access(), o.board_only()),
            ("show_pages_panel", Access::Control, true)
        );
        // Both fields are optional: the bare op toggles.
        let t: Op = serde_json::from_str(r#"{"op":"show_pages_panel"}"#).unwrap();
        assert_eq!(
            t,
            Op::ShowPagesPanel {
                open: None,
                side: None,
            }
        );
    }

    #[test]
    fn partner_panel_ops_are_board_controls() {
        let o: Op = serde_json::from_str(
            r#"{"op":"open_partner_panel","partner":"course37","side":"right","width":420}"#,
        )
        .unwrap();
        assert_eq!(
            o,
            Op::OpenPartnerPanel {
                partner: Some("course37".into()),
                side: Some("right".into()),
                width: Some(420.0)
            }
        );
        assert_eq!(
            (o.name(), o.access()),
            ("open_partner_panel", Access::Control)
        );
        assert!(o.board_only());
        let o: Op = serde_json::from_str(r#"{"op":"open_partner_panel"}"#).unwrap();
        assert_eq!(
            o,
            Op::OpenPartnerPanel {
                partner: None,
                side: None,
                width: None
            }
        );
        let c: Op = serde_json::from_str(r#"{"op":"close_partner_panel"}"#).unwrap();
        assert_eq!(
            (c.name(), c.access(), c.board_only()),
            ("close_partner_panel", Access::Control, true)
        );
        assert_eq!(
            serde_json::to_value(Op::ClosePartnerPanel).unwrap(),
            serde_json::json!({"op": "close_partner_panel"})
        );
        // Turning a partner on, its sign-in, board writes and the pen are the
        // teacher's: there is no op for them.
        let f: Op = serde_json::from_str(r#"{"op":"set_float_mode","on":true}"#).unwrap();
        assert_eq!(f, Op::SetFloatMode { on: Some(true) });
        assert_eq!(
            (f.name(), f.access(), f.board_only()),
            ("set_float_mode", Access::Control, true)
        );
        let t: Op = serde_json::from_str(r#"{"op":"set_float_mode"}"#).unwrap();
        assert_eq!(t, Op::SetFloatMode { on: None });
        for op in ["enable_partner", "grant_pen", "partner_sign_in"] {
            assert!(serde_json::from_str::<Op>(&format!(r#"{{"op":"{op}"}}"#)).is_err());
        }
    }

    #[test]
    fn cloud_and_teaching_style_ops_run_on_the_board() {
        let cases = [
            (
                r#"{"op":"cloud_upload_lesson"}"#,
                "cloud_upload_lesson",
                Access::Write,
            ),
            (
                r#"{"op":"cloud_share_lesson"}"#,
                "cloud_share_lesson",
                Access::Control,
            ),
            (
                r#"{"op":"cloud_open_lesson","cloud_id":"AbCdEfGh12"}"#,
                "cloud_open_lesson",
                Access::Control,
            ),
            (
                r#"{"op":"cloud_read_lesson","cloud_id":"AbCdEfGh12"}"#,
                "cloud_read_lesson",
                Access::Read,
            ),
            (
                r#"{"op":"get_teaching_style"}"#,
                "get_teaching_style",
                Access::Read,
            ),
            (
                r##"{"op":"set_teaching_style","markdown":"# Slides\n- big text"}"##,
                "set_teaching_style",
                Access::Write,
            ),
        ];
        for (json, name, access) in cases {
            let o: Op = serde_json::from_str(json).unwrap();
            assert_eq!((o.name(), o.access()), (name, access), "{json}");
            assert!(o.board_only(), "{name}");
        }
        assert_eq!(
            serde_json::to_value(Op::CloudShareLesson).unwrap(),
            serde_json::json!({"op": "cloud_share_lesson"})
        );
        // The board asks the teacher; there is no "skip the question" field,
        // and no op that turns sharing consent off.
        assert!(
            serde_json::from_str::<Op>(r#"{"op":"cloud_open_lesson"}"#).is_err(),
            "cloud_id is required"
        );
        assert!(serde_json::from_str::<Op>(r#"{"op":"set_share_no_ask"}"#).is_err());
    }
}
