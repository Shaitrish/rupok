//! The native ink layer (Windows only; Settings → About → Performance lab →
//! Native ink): the stroke being written, drawn without the browser.
//!
//! What a teacher feels on a big board is the distance from the pen to the
//! end of the ink. Through the browser a sample waits for the page's frame,
//! its GPU work and its compositor. Here:
//!
//! - an **ink thread** of its own, above normal priority, reads the
//!   digitiser's reports as the board sends them (digitiser.rs);
//! - it builds the stroke with the board's own code (`rupok_ink`), so the
//!   native ink and the board's are the same line, and draws it a little
//!   ahead of the newest sample (`ink_track::ahead`), redrawn with every
//!   sample;
//! - it draws only the piece that changed, with Direct2D, into a
//!   DirectComposition surface of a transparent window laid over the board.
//!   DWM shows it at its next refresh, whatever the page is doing.
//!
//! The board stays in charge. Its webview gets all input as always (the
//! window never takes a pointer), decides what a press is, builds and stores
//! the stroke. A press that writes is announced here
//! (apps/board/src/nativeInk.ts) and matched with the digitiser contact that
//! made it, whose path since the press is drawn at once. The browser's
//! samples keep coming and are checked against that contact: should they
//! disagree, or with no contact to match (a mouse, an unknown digitiser),
//! the stroke follows the browser's samples instead. At pen-up the board
//! draws the finished stroke and tells this layer to drop its copy.
//!
//! The window belongs to the main thread, where Tauri runs these commands;
//! everything drawn belongs to the ink thread. An error there is handed to
//! the board at its next call, and the board draws wet ink itself again
//! (docs/performance.md, "Native ink").

use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{Receiver, Sender, TryRecvError, channel};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Instant;

use rupok_ink::filter::OneEuroParams;
use rupok_ink::pressure::PressureCurve;
use rupok_ink::{Brush, BuilderConfig, InputPoint, StrokeBuilder, StrokePoint, StrokeStyle};
use windows::Win32::Foundation::{COLORREF, HINSTANCE, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
use windows::Win32::Graphics::Direct2D::Common::{D2D_RECT_F, D2D1_COLOR_F};
use windows::Win32::Graphics::Direct2D::{
    D2D1_ANTIALIAS_MODE_ALIASED, D2D1_CAP_STYLE_ROUND, D2D1_DASH_STYLE_SOLID, D2D1_ELLIPSE,
    D2D1_FACTORY_TYPE_SINGLE_THREADED, D2D1_LINE_JOIN_ROUND, D2D1_STROKE_STYLE_PROPERTIES,
    D2D1CreateFactory, ID2D1Device, ID2D1DeviceContext, ID2D1Factory, ID2D1Factory1,
    ID2D1StrokeStyle,
};
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
use windows::Win32::Graphics::Direct3D11::{
    D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_SDK_VERSION, D3D11CreateDevice, ID3D11Device,
};
use windows::Win32::Graphics::DirectComposition::{
    DCompositionCreateDevice2, IDCompositionDesktopDevice, IDCompositionTarget,
    IDCompositionVirtualSurface, IDCompositionVisual2,
};
use windows::Win32::Graphics::Dxgi::Common::{
    DXGI_ALPHA_MODE_PREMULTIPLIED, DXGI_FORMAT_B8G8R8A8_UNORM,
};
use windows::Win32::Graphics::Dxgi::IDXGIDevice;
use windows::Win32::Graphics::Gdi::ClientToScreen;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::{
    GetCurrentThread, GetCurrentThreadId, INFINITE, SetThreadPriority, THREAD_PRIORITY_HIGHEST,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetClientRect, HTTRANSPARENT,
    HWND_MESSAGE, LWA_ALPHA, MSG, MsgWaitForMultipleObjects, PM_REMOVE, PeekMessageW,
    PostThreadMessageW, QS_ALLINPUT, RegisterClassW, SW_SHOWNOACTIVATE, SWP_NOACTIVATE,
    SWP_NOZORDER, SetLayeredWindowAttributes, SetWindowPos, ShowWindow, WINDOW_EX_STYLE, WM_APP,
    WM_INPUT, WM_NCHITTEST, WNDCLASSW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_NOREDIRECTIONBITMAP,
    WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT, WS_POPUP,
};
use windows::core::{Interface, PCWSTR, w};
use windows_numerics::Vector2;

use crate::digitiser::{self, Digitisers};
use crate::ink_track::{Contacts, PREDICT_MS, Sample, StrokeStart, ahead};

/// More points than this in one stroke and the layer gives up (the board
/// draws the stroke itself): a redraw walks the whole stroke.
const MAX_POINTS: usize = 200_000;
/// Largest surface side (a window on an 8K screen).
const MAX_SIDE: i32 = 8192;
/// Without a new sample for this long, ink drawn ahead of the pen goes back
/// to the pen.
const SETTLE_MS: f64 = 24.0;
/// Thinnest line drawn, as a radius (`min_r` in rupok-render's ink.wgsl).
const MIN_R: f32 = 0.6;
/// Browser samples off the contact's path before the stroke changes over.
const MAX_MISSES: u32 = 2;
/// Strokes that changed over before raw input is left alone for good.
const MAX_CHANGEOVERS: u32 = 3;

const CLASS: PCWSTR = w!("RupokWetInk");

type Res<T> = Result<T, String>;

fn win<T>(what: &str, r: windows::core::Result<T>) -> Res<T> {
    r.map_err(|e| format!("{what}: {e}"))
}

unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    if msg == WM_NCHITTEST {
        // Never a target for the pointer: the board below gets every event.
        return LRESULT(HTTRANSPARENT as isize);
    }
    unsafe { DefWindowProcW(hwnd, msg, w, l) }
}

/// The owner's client area on screen: (x, y, width, height).
fn client_area(owner: HWND) -> Res<(i32, i32, i32, i32)> {
    let mut rc = RECT::default();
    win("GetClientRect", unsafe { GetClientRect(owner, &mut rc) })?;
    let mut origin = POINT::default();
    if !unsafe { ClientToScreen(owner, &mut origin) }.as_bool() {
        return Err("ClientToScreen failed".into());
    }
    let (w, h) = (rc.right - rc.left, rc.bottom - rc.top);
    if w <= 0 || h <= 0 || w > MAX_SIDE || h > MAX_SIDE {
        return Err(format!("the board window is {w}×{h}"));
    }
    Ok((origin.x, origin.y, w, h))
}

// ------------------------------------------------------------ main thread

/// What the board asks of the ink thread.
enum Cmd {
    Begin(StrokeStart),
    /// The browser's samples of a stroke.
    Points(u32, Vec<Sample>),
    /// The board shows the stroke (and any before it) itself.
    End(u32),
    Size(i32, i32),
    Stop,
}

/// What the ink thread tells the main thread.
#[derive(Default)]
struct Shared {
    thread: AtomicU32,
    ready: AtomicBool,
    /// Whether the last stroke followed the digitiser, not the browser.
    direct: AtomicBool,
    failed: Mutex<Option<String>>,
}

struct Layer {
    owner: HWND,
    hwnd: HWND,
    area: (i32, i32, i32, i32),
    cmds: Sender<Cmd>,
    shared: Arc<Shared>,
}

thread_local! {
    static LAYER: RefCell<Option<Layer>> = const { RefCell::new(None) };
}

impl Layer {
    /// Make the layer's window over `owner`'s client area and start the ink
    /// thread, which is ready a moment later.
    fn new(owner: HWND) -> Res<Layer> {
        let area = client_area(owner)?;
        let (x, y, w, h) = area;
        let hwnd = unsafe {
            let module = win("GetModuleHandleW", GetModuleHandleW(PCWSTR::null()))?;
            let instance = HINSTANCE::from(module);
            // Registering twice fails harmlessly: the class is already there.
            RegisterClassW(&WNDCLASSW {
                lpfnWndProc: Some(wndproc),
                hInstance: instance,
                lpszClassName: CLASS,
                ..Default::default()
            });
            // Layered + transparent: hit-testing skips the window entirely.
            // No redirection bitmap: its only content is the composition visual.
            win(
                "CreateWindowExW",
                CreateWindowExW(
                    WS_EX_NOREDIRECTIONBITMAP
                        | WS_EX_LAYERED
                        | WS_EX_TRANSPARENT
                        | WS_EX_NOACTIVATE
                        | WS_EX_TOOLWINDOW,
                    CLASS,
                    w!(""),
                    WS_POPUP,
                    x,
                    y,
                    w,
                    h,
                    Some(owner),
                    None,
                    Some(instance),
                    None,
                ),
            )?
        };
        let (cmds, inbox) = channel();
        let shared = Arc::new(Shared::default());
        let layer = Layer {
            owner,
            hwnd,
            area,
            cmds,
            shared: shared.clone(),
        };
        unsafe {
            // A layered window shows once it has attributes. Its pixels come
            // from the composition visual either way, so a refusal is not fatal.
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
            // It stays shown: showing a window costs the frame a stroke
            // starts in, and an empty surface gives DWM nothing to blend.
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        }
        let target = hwnd.0 as isize;
        std::thread::Builder::new()
            .name("ink".into())
            .spawn(move || {
                if let Err(e) = ink_thread(target, (w, h), &inbox, &shared) {
                    *shared.failed.lock().unwrap_or_else(PoisonError::into_inner) = Some(e);
                }
            })
            .map_err(|e| format!("the ink thread did not start: {e}"))?;
        Ok(layer)
    }

    /// The ink thread's error, once it has one.
    fn check(&self) -> Res<()> {
        let failed = self.shared.failed.lock();
        match failed.unwrap_or_else(PoisonError::into_inner).as_ref() {
            Some(e) => Err(e.clone()),
            None => Ok(()),
        }
    }

    fn send(&self, cmd: Cmd) -> Res<()> {
        if self.cmds.send(cmd).is_err() {
            self.check()?;
            return Err("the ink thread ended".into());
        }
        // Before its id is known the thread wakes itself once to look.
        let thread = self.shared.thread.load(Ordering::Acquire);
        if thread != 0 {
            let _ = unsafe { PostThreadMessageW(thread, WM_APP, WPARAM(0), LPARAM(0)) };
        }
        Ok(())
    }

    /// Follow the board window (moved, resized, another screen).
    fn place(&mut self) -> Res<()> {
        let area = client_area(self.owner)?;
        if area == self.area {
            return Ok(());
        }
        let (x, y, w, h) = area;
        win("SetWindowPos", unsafe {
            SetWindowPos(self.hwnd, None, x, y, w, h, SWP_NOACTIVATE | SWP_NOZORDER)
        })?;
        self.area = area;
        self.send(Cmd::Size(w, h))
    }
}

impl Drop for Layer {
    fn drop(&mut self) {
        let _ = self.send(Cmd::Stop);
        // The visual goes with its window.
        let _ = unsafe { DestroyWindow(self.hwnd) };
    }
}

fn with<T>(f: impl FnOnce(&mut Layer) -> Res<T>) -> Res<T> {
    let out = LAYER.with(|l| match l.try_borrow_mut() {
        Ok(mut l) => match l.as_mut() {
            Some(layer) => layer.check().and_then(|()| f(layer)),
            None => Err("the native layer is not running".into()),
        },
        Err(_) => Err("the native layer is busy".into()),
    });
    if out.is_err() {
        // Fail safe: whatever went wrong, the layer goes and the board
        // draws its own wet ink again.
        stop();
    }
    out
}

/// Make the layer over the window `owner` (its raw `HWND`), if it is not
/// there. True once it can take strokes: ask again until then.
pub fn start(owner: isize) -> Res<bool> {
    LAYER.with(|l| -> Res<()> {
        let mut l = l.borrow_mut();
        if l.is_none() {
            *l = Some(Layer::new(HWND(owner as *mut core::ffi::c_void))?);
        }
        Ok(())
    })?;
    with(|l| Ok(l.shared.ready.load(Ordering::Acquire)))
}

/// Destroy the layer (switched off, or after an error).
pub fn stop() {
    LAYER.with(|l| {
        // `try_borrow_mut`: never panic if an error path re-enters.
        if let Ok(mut l) = l.try_borrow_mut() {
            *l = None;
        }
    });
}

/// Whether the layer exists on this thread.
fn running() -> bool {
    LAYER.with(|l| l.try_borrow().is_ok_and(|l| l.is_some()))
}

/// The board started a stroke.
pub fn begin(stroke: StrokeStart) -> Res<()> {
    if !stroke.valid() {
        return Err("the stroke's numbers are out of range".into());
    }
    with(|l| {
        l.place()?;
        l.send(Cmd::Begin(stroke))
    })
}

/// The browser's samples of stroke `seq`. A batch that arrives after the
/// layer was stopped has nothing to draw on.
pub fn points(seq: u32, samples: Vec<Sample>) -> Res<()> {
    if !running() {
        return Ok(());
    }
    with(|l| l.send(Cmd::Points(seq, samples)))
}

/// The board shows stroke `seq` itself now. True when the stroke followed
/// the digitiser directly.
pub fn end(seq: u32) -> Res<bool> {
    if !running() {
        return Ok(false);
    }
    with(|l| {
        l.send(Cmd::End(seq))?;
        Ok(l.shared.direct.load(Ordering::Relaxed))
    })
}

// ------------------------------------------------------------- ink thread

/// One point of the drawn line, in the layer's pixels: position and radius.
#[derive(Clone, Copy)]
struct Pt {
    x: f32,
    y: f32,
    r: f32,
}

fn union(a: Option<RECT>, b: Option<RECT>) -> Option<RECT> {
    match (a, b) {
        (Some(a), Some(b)) => Some(RECT {
            left: a.left.min(b.left),
            top: a.top.min(b.top),
            right: a.right.max(b.right),
            bottom: a.bottom.max(b.bottom),
        }),
        (a, b) => a.or(b),
    }
}

fn intersects(a: &RECT, b: &RECT) -> bool {
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
}

/// The pixels a run of points can touch (round caps included).
fn bounds_of(pts: &[Pt]) -> Option<RECT> {
    let mut out: Option<RECT> = None;
    for p in pts {
        if !(p.x.is_finite() && p.y.is_finite() && p.r.is_finite()) {
            continue;
        }
        let r = p.r.clamp(0.5, 512.0) + 2.0;
        out = union(
            out,
            Some(RECT {
                left: (p.x - r).floor() as i32,
                top: (p.y - r).floor() as i32,
                right: (p.x + r).ceil() as i32,
                bottom: (p.y + r).ceil() as i32,
            }),
        );
    }
    out
}

struct Stroke {
    start: StrokeStart,
    color: D2D1_COLOR_F,
    style: StrokeStyle,
    builder: StrokeBuilder,
    /// The browser's samples, in the layer's pixels.
    web: Vec<Sample>,
    /// Following a digitiser contact: from its screen pixels to the layer's
    /// (the window's place, and the board's touch calibration).
    shift: Option<(f32, f32)>,
    /// Samples of the path followed that the builder has.
    fed: usize,
    fed_at: f64,
    /// How long after `fed_at` the ink goes back to the pen.
    settle: f64,
    /// Draw even without a new sample.
    stale: bool,
    /// Ink is drawn ahead of the newest sample.
    leads: bool,
    misses: u32,
    /// The line as drawn, and how much of it is final.
    line: Vec<Pt>,
    settled: usize,
    /// Everything this stroke has drawn, for removing it.
    bounds: Option<RECT>,
}

impl Stroke {
    fn new(start: StrokeStart, contacts: &mut Contacts, origin: (i32, i32), now: f64) -> Stroke {
        let [x, y, p, t] = start.point;
        let press = Sample {
            x: x as f32,
            y: y as f32,
            p: p as f32,
            t,
        };
        let on_screen = (press.x + origin.0 as f32, press.y + origin.1 as f32);
        let contact = contacts.claim(start.seq, on_screen.0, on_screen.1, now);
        let first = contact.map(|c| c.path[0]);
        let shift = first.map(|c| (press.x - c.x, press.y - c.y));
        let style = StrokeStyle {
            width: start.width,
            brush: Brush::parse(&start.brush),
            ..Default::default()
        };
        let begun = Sample {
            t: first.map_or(press.t, |c| c.t),
            ..press
        };
        let [r, g, b] = start.rgb.map(|v| f32::from(v) / 255.0);
        Stroke {
            builder: builder(&start, style, begun),
            color: D2D1_COLOR_F { r, g, b, a: 1.0 },
            style,
            web: vec![press],
            shift,
            fed: 1,
            fed_at: now,
            settle: SETTLE_MS,
            stale: true,
            leads: false,
            misses: 0,
            line: Vec::new(),
            settled: 0,
            bounds: None,
            start,
        }
    }

    /// Draw the stroke from the browser's samples from now on.
    fn follow_browser(&mut self) {
        self.shift = None;
        self.builder = builder(&self.start, self.style, self.web[0]);
        self.fed = 1;
        self.settled = 0;
        self.stale = true;
    }

    /// Take the samples that arrived, and say what to draw again.
    fn advance(
        &mut self,
        contacts: &Contacts,
        now: f64,
        buf: &mut Vec<StrokePoint>,
    ) -> Option<RECT> {
        let (path, (dx, dy), lifted) = match self.shift {
            Some(shift) => {
                let c = contacts.of(self.start.seq)?;
                (&c.path, shift, c.lifted)
            }
            None => (&self.web, (0.0, 0.0), false),
        };
        let fresh = path.len() > self.fed;
        let overdue = self.leads && (lifted || now - self.fed_at >= self.settle);
        if !(fresh || overdue || self.stale) {
            return None;
        }
        let [ox, oy, scale] = self.start.view;
        for s in &path[self.fed.min(path.len())..] {
            self.builder.push(input(
                &self.start,
                Sample {
                    x: s.x + dx,
                    y: s.y + dy,
                    ..*s
                },
            ));
        }
        self.fed = path.len();
        if fresh {
            // A slow source (a 30 Hz mouse board) is not a pen that stopped.
            self.settle = (1.5 * (now - self.fed_at)).clamp(SETTLE_MS, 60.0);
            self.fed_at = now;
        }
        self.stale = false;
        // The pen has moved on since its newest sample.
        let lead = (fresh && !lifted)
            .then(|| ahead(path, PREDICT_MS))
            .flatten()
            .and_then(|(ax, ay)| {
                let tip = self
                    .builder
                    .tip()
                    .or(self.builder.points().last().copied())?;
                Some(StrokePoint {
                    x: tip.x + ax / scale,
                    y: tip.y + ay / scale,
                    ..tip
                })
            });
        self.leads = lead.is_some();
        self.builder.wet(lead.as_slice(), buf);
        // The final part stays as drawn; the rest of the line is replaced.
        let keep = self.settled.saturating_sub(1).min(self.line.len());
        let old = bounds_of(&self.line[keep..]);
        self.line.truncate(keep);
        let (style, line) = (self.style, &mut self.line);
        line.extend(buf.iter().skip(keep).map(|p| Pt {
            x: ox + p.x * scale,
            y: oy + p.y * scale,
            r: (style.brush.radius(p.p, style.width) * scale).max(MIN_R),
        }));
        self.settled = self.builder.settled();
        let new = bounds_of(&self.line[keep..]);
        self.bounds = union(self.bounds, new);
        union(old, new)
    }
}

/// A sample in the layer's pixels as the board's engine has it: page units.
fn input(start: &StrokeStart, s: Sample) -> InputPoint {
    let [ox, oy, scale] = start.view;
    InputPoint {
        x: (s.x - ox) / scale,
        y: (s.y - oy) / scale,
        pressure: s.p,
        t_ms: s.t,
    }
}

/// The builder the board's engine makes for this stroke (engine.rs,
/// `builder_cfg` and `pointer_down`).
fn builder(start: &StrokeStart, style: StrokeStyle, first: Sample) -> StrokeBuilder {
    let cfg = BuilderConfig {
        curve: PressureCurve {
            gamma: start.gamma,
            ..Default::default()
        },
        filter: OneEuroParams::from_smoothing(start.smoothing),
        zoom: start.zoom,
        smooth: true,
    };
    StrokeBuilder::begin(style, cfg, input(start, first), start.pen)
}

/// The layer's graphics: one surface as large as the window, of which only
/// the tiles with ink exist.
struct Canvas {
    size: (i32, i32),
    device: IDCompositionDesktopDevice,
    // Kept alive: the target shows the visual, the visual the surface.
    _target: IDCompositionTarget,
    _visual: IDCompositionVisual2,
    surface: IDCompositionVirtualSurface,
    caps: ID2D1StrokeStyle,
}

impl Canvas {
    unsafe fn new(hwnd: HWND, size: (i32, i32)) -> Res<Canvas> {
        unsafe {
            let mut d3d: Option<ID3D11Device> = None;
            win(
                "D3D11CreateDevice",
                D3D11CreateDevice(
                    None,
                    D3D_DRIVER_TYPE_HARDWARE,
                    Default::default(),
                    D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                    None,
                    D3D11_SDK_VERSION,
                    Some(&mut d3d),
                    None,
                    None,
                ),
            )?;
            let d3d = d3d.ok_or("no Direct3D device")?;
            let dxgi: IDXGIDevice = win("IDXGIDevice", d3d.cast())?;
            // A few small quads, ahead of the page's work on a busy GPU.
            // Refused on some systems: then it takes its turn.
            let _ = dxgi.SetGPUThreadPriority(7);
            let factory: ID2D1Factory1 = win(
                "D2D1CreateFactory",
                D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, None),
            )?;
            let d2d: ID2D1Device = win("ID2D1Factory1::CreateDevice", factory.CreateDevice(&dxgi))?;
            // A composition device made from a Direct2D device hands out
            // Direct2D contexts from `IDCompositionSurface::BeginDraw`.
            let device: IDCompositionDesktopDevice =
                win("DCompositionCreateDevice2", DCompositionCreateDevice2(&d2d))?;
            let target = win(
                "CreateTargetForHwnd",
                device.CreateTargetForHwnd(hwnd, true),
            )?;
            let visual = win("CreateVisual", device.CreateVisual())?;
            win("SetRoot", target.SetRoot(&visual))?;
            let surface = win(
                "CreateVirtualSurface",
                device.CreateVirtualSurface(
                    size.0 as u32,
                    size.1 as u32,
                    DXGI_FORMAT_B8G8R8A8_UNORM,
                    DXGI_ALPHA_MODE_PREMULTIPLIED,
                ),
            )?;
            win("SetContent", visual.SetContent(&surface))?;
            win("Commit", device.Commit())?;
            let caps = win(
                "CreateStrokeStyle",
                // The base interface's: plain caps and joins, no transform type.
                ID2D1Factory::CreateStrokeStyle(
                    &factory,
                    &D2D1_STROKE_STYLE_PROPERTIES {
                        startCap: D2D1_CAP_STYLE_ROUND,
                        endCap: D2D1_CAP_STYLE_ROUND,
                        dashCap: D2D1_CAP_STYLE_ROUND,
                        lineJoin: D2D1_LINE_JOIN_ROUND,
                        miterLimit: 1.0,
                        dashStyle: D2D1_DASH_STYLE_SOLID,
                        dashOffset: 0.0,
                    },
                    None,
                ),
            )?;
            Ok(Canvas {
                size,
                device,
                _target: target,
                _visual: visual,
                surface,
                caps,
            })
        }
    }

    fn resize(&mut self, w: i32, h: i32) -> Res<()> {
        unsafe {
            win("Resize", self.surface.Resize(w as u32, h as u32))?;
            win("Commit", self.device.Commit())?;
        }
        self.size = (w, h);
        Ok(())
    }

    /// No ink: give the tiles back, so DWM has nothing to blend.
    fn empty(&self) -> Res<()> {
        unsafe {
            // The ink is already cleared: tiles that stay are no reason to fail.
            let _ = self.surface.Trim(None);
            win("Commit", self.device.Commit())
        }
    }

    /// Draw `rect` of the surface again: cleared, then every stroke that
    /// touches it. Only this rectangle is updated and recomposed.
    fn redraw(&self, rect: RECT, strokes: &[Stroke]) -> Res<()> {
        let rect = RECT {
            left: rect.left.max(0),
            top: rect.top.max(0),
            right: rect.right.min(self.size.0),
            bottom: rect.bottom.min(self.size.1),
        };
        if rect.right <= rect.left || rect.bottom <= rect.top {
            return Ok(());
        }
        unsafe {
            let mut offset = POINT::default();
            let dc: ID2D1DeviceContext = win(
                "IDCompositionSurface::BeginDraw",
                self.surface.BeginDraw(Some(&rect), &mut offset),
            )?;
            // The context draws into an atlas: surface pixel (x, y) is at
            // (x + dx, y + dy), and nothing outside the rectangle is ours.
            let (dx, dy) = ((offset.x - rect.left) as f32, (offset.y - rect.top) as f32);
            let drawn = (|| -> Res<()> {
                let area = D2D_RECT_F {
                    left: offset.x as f32,
                    top: offset.y as f32,
                    right: (offset.x + rect.right - rect.left) as f32,
                    bottom: (offset.y + rect.bottom - rect.top) as f32,
                };
                dc.PushAxisAlignedClip(&area, D2D1_ANTIALIAS_MODE_ALIASED);
                dc.Clear(Some(&D2D1_COLOR_F::default()));
                for s in strokes {
                    if !s.bounds.as_ref().is_some_and(|b| intersects(b, &rect)) {
                        continue;
                    }
                    let brush = match dc.CreateSolidColorBrush(&s.color, None) {
                        Ok(b) => b,
                        Err(e) => {
                            dc.PopAxisAlignedClip();
                            return Err(format!("CreateSolidColorBrush: {e}"));
                        }
                    };
                    // Ink is cut at the page's edges, as the engine cuts it.
                    let [left, top, right, bottom] = s.start.clip;
                    let page = D2D_RECT_F {
                        left: left + dx,
                        top: top + dy,
                        right: right + dx,
                        bottom: bottom + dy,
                    };
                    dc.PushAxisAlignedClip(&page, D2D1_ANTIALIAS_MODE_ALIASED);
                    if let [p] = s.line[..] {
                        dc.FillEllipse(
                            &D2D1_ELLIPSE {
                                point: Vector2::new(p.x + dx, p.y + dy),
                                radiusX: p.r,
                                radiusY: p.r,
                            },
                            &brush,
                        );
                    }
                    for seg in s.line.windows(2) {
                        let (a, b) = (seg[0], seg[1]);
                        // Only segments that reach the rectangle.
                        if bounds_of(seg).is_none_or(|sb| !intersects(&sb, &rect)) {
                            continue;
                        }
                        dc.DrawLine(
                            Vector2::new(a.x + dx, a.y + dy),
                            Vector2::new(b.x + dx, b.y + dy),
                            &brush,
                            a.r + b.r,
                            &self.caps,
                        );
                    }
                    dc.PopAxisAlignedClip();
                }
                dc.PopAxisAlignedClip();
                Ok(())
            })();
            // Always closed, or the surface stays locked.
            let ended = self.surface.EndDraw();
            drawn?;
            win("IDCompositionSurface::EndDraw", ended)?;
            win("Commit", self.device.Commit())
        }
    }
}

/// The ink thread: contacts and commands in, pixels out, until `Cmd::Stop`.
fn ink_thread(target: isize, size: (i32, i32), inbox: &Receiver<Cmd>, shared: &Shared) -> Res<()> {
    let clock = Instant::now();
    let now = || clock.elapsed().as_secs_f64() * 1000.0;
    let hwnd = HWND(target as *mut core::ffi::c_void);
    let sink = unsafe {
        // Not fatal: without it the thread competes as an equal.
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
        let module = win("GetModuleHandleW", GetModuleHandleW(PCWSTR::null()))?;
        win(
            "CreateWindowExW",
            CreateWindowExW(
                WINDOW_EX_STYLE(0),
                CLASS,
                w!(""),
                WS_POPUP,
                0,
                0,
                0,
                0,
                Some(HWND_MESSAGE),
                None,
                Some(HINSTANCE::from(module)),
                None,
            ),
        )?
    };
    let mut canvas = unsafe { Canvas::new(hwnd, size)? };
    // Without raw input every stroke follows the browser's samples.
    let mut trusted = match digitiser::listen(sink) {
        Ok(()) => true,
        Err(e) => {
            eprintln!("rupok: no raw digitiser input: {e}");
            false
        }
    };
    shared
        .thread
        .store(unsafe { GetCurrentThreadId() }, Ordering::Release);
    // A command from before the id was known (a stop) woke nobody: look at
    // the inbox once before waiting.
    let _ = unsafe { PostThreadMessageW(GetCurrentThreadId(), WM_APP, WPARAM(0), LPARAM(0)) };
    shared.ready.store(true, Ordering::Release);

    let mut digitisers = Digitisers::default();
    let mut contacts = Contacts::default();
    let mut strokes: Vec<Stroke> = Vec::new();
    let mut changeovers = 0;
    let mut buf = Vec::new();
    loop {
        let wait = if strokes.iter().any(|s| s.leads) {
            SETTLE_MS as u32 + 1
        } else {
            INFINITE
        };
        unsafe {
            MsgWaitForMultipleObjects(None, false, wait, QS_ALLINPUT);
            let mut msg = MSG::default();
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                if msg.message == WM_INPUT && trusted {
                    digitisers.read(msg.lParam, now(), &mut contacts);
                }
                // Raw input must reach DefWindowProc, which frees it.
                DispatchMessageW(&msg);
            }
        }
        let mut dirty: Option<RECT> = None;
        let mut ended = false;
        let stop = loop {
            match inbox.try_recv() {
                Ok(Cmd::Begin(start)) => {
                    if strokes.len() >= 8 {
                        return Err("too many strokes waiting for the board".into());
                    }
                    let mut origin = POINT::default();
                    let _ = unsafe { ClientToScreen(hwnd, &mut origin) };
                    let s = Stroke::new(start, &mut contacts, (origin.x, origin.y), now());
                    shared.direct.store(s.shift.is_some(), Ordering::Relaxed);
                    strokes.push(s);
                }
                Ok(Cmd::Points(seq, samples)) => {
                    // Not there: already handed over (a late batch).
                    let Some(s) = strokes.iter_mut().find(|s| s.start.seq == seq) else {
                        continue;
                    };
                    // Each batch is a request of its own: one that was
                    // overtaken is too old to draw.
                    for p in samples {
                        if s.web.last().is_none_or(|l| p.t >= l.t) {
                            s.web.push(p);
                        }
                    }
                    if s.web.len() > MAX_POINTS {
                        return Err("the stroke is too long for the native layer".into());
                    }
                    let (Some((dx, dy)), Some(p)) = (s.shift, s.web.last()) else {
                        continue;
                    };
                    let same = contacts
                        .of(seq)
                        .is_some_and(|c| c.passes(p.x - dx, p.y - dy));
                    s.misses = if same { 0 } else { s.misses + 1 };
                    if s.misses >= MAX_MISSES {
                        s.follow_browser();
                        contacts.release(seq);
                        shared.direct.store(false, Ordering::Relaxed);
                        changeovers += 1;
                        trusted &= changeovers < MAX_CHANGEOVERS;
                    }
                }
                Ok(Cmd::End(seq)) => {
                    // This stroke and any older one whose end was lost.
                    strokes.retain(|s| {
                        let over = s.start.seq <= seq;
                        if over {
                            dirty = union(dirty, s.bounds);
                            contacts.release(s.start.seq);
                            ended = true;
                        }
                        !over
                    });
                }
                Ok(Cmd::Size(w, h)) => canvas.resize(w, h)?,
                Err(TryRecvError::Empty) => break false,
                Ok(Cmd::Stop) | Err(TryRecvError::Disconnected) => break true,
            }
        };
        if stop {
            break;
        }
        for s in &mut strokes {
            dirty = union(dirty, s.advance(&contacts, now(), &mut buf));
        }
        if let Some(d) = dirty {
            canvas.redraw(d, &strokes)?;
        }
        if ended && strokes.is_empty() {
            canvas.empty()?;
        }
    }
    // Raw input ends with the window it goes to.
    let _ = unsafe { DestroyWindow(sink) };
    Ok(())
}
