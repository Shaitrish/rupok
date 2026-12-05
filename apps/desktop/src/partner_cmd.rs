//! The partner panel's webview (spec/partner-panel.md). The pure parts
//! (registry, URL rules, the injected script) are in `partner.rs`; the
//! board's side is `apps/board/src/partner/transport.ts`.
//!
//! The panel runs in its own webview, labelled [`PARTNER`], with its own
//! data directory (cookies, storage, cache) and its own web process:
//!
//! - Windows and macOS: a child webview of the board window, placed over the
//!   board's panel area (`Window::add_child`, tauri `unstable`).
//! - Linux: WebKitGTK child webviews are packed into the window's GTK box,
//!   which ignores their position and size, so the panel is a borderless
//!   window kept over the board's panel area instead (transient for the
//!   board window, following its moves). `RUPOK_PARTNER_WEBVIEW=child` or
//!   `=window` overrides the choice, for testing.
//!
//! The board places it (`partner_open`, `partner_set_bounds`,
//! `partner_set_visible`, `partner_close`) and talks to it with
//! `partner_deliver`; the panel page can call one command, `partner_send`,
//! granted to the panel URL only by a runtime capability. It never sees the
//! board's commands: `capabilities/main.json` is bound to the board's
//! webview, not its window.

use std::io::Write;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::ipc::CapabilityBuilder;
use tauri::webview::{NewWindowResponse, PageLoadEvent, PageLoadPayload, WebviewBuilder};
use tauri::{
    AppHandle, Emitter, EventTarget, LogicalPosition, LogicalSize, Manager, PhysicalPosition, Rect,
    State, Url, Webview, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

use crate::app::MAIN;
use crate::partner::{self, Nav, Partner};

/// Label of the panel's webview (and, where it has one, its own window).
pub const PARTNER: &str = "partner";
/// Panel → board: `{ partner, message }`.
const MESSAGE_EVENT: &str = "rupok://partner";
/// Panel webview status: `{ state, url? }`.
const STATE_EVENT: &str = "rupok://partner-state";
/// The same link opened in the browser twice within this is opened once.
const EXTERNAL_REPEAT: Duration = Duration::from_secs(2);

/// Where the panel goes, in the board's CSS pixels (logical pixels of the
/// board window's content area).
#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Bounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Bounds {
    fn sane(self) -> Self {
        let f = |v: f64, lo: f64, hi: f64| if v.is_finite() { v.clamp(lo, hi) } else { lo };
        Bounds {
            x: f(self.x, -16384.0, 16384.0),
            y: f(self.y, -16384.0, 16384.0),
            width: f(self.width, 1.0, 16384.0),
            height: f(self.height, 1.0, 16384.0),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Host {
    /// A child webview of the board window.
    Child,
    /// Its own borderless window over the board window (Linux).
    Window,
}

fn host_kind() -> Host {
    match std::env::var("RUPOK_PARTNER_WEBVIEW").as_deref() {
        Ok("child") => Host::Child,
        Ok("window") => Host::Window,
        _ if cfg!(target_os = "linux") => Host::Window,
        _ => Host::Child,
    }
}

#[derive(Clone)]
struct Open {
    partner: &'static Partner,
    url: String,
    bounds: Bounds,
    visible: bool,
    host: Host,
}

#[derive(Default)]
pub struct PartnerState {
    open: Mutex<Option<Open>>,
    /// Partners whose runtime capability was added (once per process).
    granted: Mutex<Vec<&'static str>>,
    rate: Mutex<partner::RateWindow>,
    last_external: Mutex<Option<(String, Instant)>>,
    epoch: Mutex<Option<Instant>>,
}

impl PartnerState {
    fn now_ms(&self) -> u64 {
        let mut e = lock(&self.epoch);
        let start = *e.get_or_insert_with(Instant::now);
        start.elapsed().as_millis() as u64
    }
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

#[derive(Clone, Serialize)]
struct Status<'a> {
    state: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    url: Option<&'a str>,
}

#[derive(Clone, Serialize)]
struct FromPanel {
    partner: &'static str,
    message: serde_json::Value,
}

/// Events go to the board's webview only.
fn to_board() -> EventTarget {
    EventTarget::webview(MAIN)
}

fn status(app: &AppHandle, state: &str, url: Option<&str>) {
    let _ = app.emit_to(to_board(), STATE_EVENT, Status { state, url });
}

/// Hand a web page to the system browser (a new window the panel asked for,
/// or, on Windows, a navigation away from the partner's site).
fn open_external(app: &AppHandle, url: &str) {
    if !partner::external_ok(url) {
        status(app, "blocked", Some(url));
        return;
    }
    let state = app.state::<PartnerState>();
    {
        let mut last = lock(&state.last_external);
        if let Some((u, at)) = &*last
            && u == url
            && at.elapsed() < EXTERNAL_REPEAT
        {
            return;
        }
        *last = Some((url.to_string(), Instant::now()));
    }
    match crate::cloud_auth::open_in_browser(url) {
        Ok(()) => status(app, "external", Some(url)),
        Err(_) => status(app, "blocked", Some(url)),
    }
}

/// The navigation guard. On Windows it sees only the page's own
/// navigations; WebKit (Linux, macOS) also asks about frames, so there a
/// navigation to another site is refused rather than opened (links the
/// teacher clicks reach the browser through the new-window handler: the
/// injected script turns same-window links to other sites into new windows).
fn nav_guard(app: AppHandle, p: &'static Partner) -> impl Fn(&Url) -> bool + Send + 'static {
    move |url| match partner::allowed(p.id, url.as_str()) {
        Nav::Allow => true,
        Nav::External if cfg!(windows) => {
            open_external(&app, url.as_str());
            false
        }
        Nav::External | Nav::Block => {
            status(&app, "blocked", Some(url.as_str()));
            false
        }
    }
}

fn page_load(app: &AppHandle, payload: &PageLoadPayload<'_>) {
    let state = match payload.event() {
        PageLoadEvent::Started => "loading",
        PageLoadEvent::Finished => "loaded",
    };
    status(app, state, Some(payload.url().as_str()));
}

fn ensure_capability(
    app: &AppHandle,
    state: &PartnerState,
    p: &'static Partner,
) -> Result<(), String> {
    let mut granted = lock(&state.granted);
    if granted.contains(&p.id) {
        return Ok(());
    }
    let mut cap = CapabilityBuilder::new(format!("partner-{}", p.id))
        .local(false)
        .webview(PARTNER)
        .permission("allow-partner-send");
    for origin in p.panel_origins(partner::DEV) {
        cap = cap
            .remote(format!("{origin}{}", p.path))
            .remote(format!("{origin}{}/*", p.path));
    }
    app.add_capability(cap).map_err(|e| e.to_string())?;
    granted.push(p.id);
    Ok(())
}

fn data_dir(app: &AppHandle, p: &Partner) -> Result<std::path::PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("partners")
        .join(p.id);
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    Ok(dir)
}

/// The panel's own window (Linux): over the board window's content at `b`.
fn place_window(win: &WebviewWindow, main: &WebviewWindow, b: Bounds) {
    let (Ok(origin), Ok(scale)) = (main.inner_position(), main.scale_factor()) else {
        return;
    };
    let _ = win.set_size(LogicalSize::new(b.width, b.height));
    let _ = win.set_position(PhysicalPosition::new(
        origin.x + (b.x * scale).round() as i32,
        origin.y + (b.y * scale).round() as i32,
    ));
}

fn place(app: &AppHandle, o: &Open) {
    let b = o.bounds;
    match o.host {
        Host::Child => {
            if let Some(wv) = app.get_webview(PARTNER) {
                let _ = wv.set_bounds(Rect {
                    position: LogicalPosition::new(b.x, b.y).into(),
                    size: LogicalSize::new(b.width, b.height).into(),
                });
            }
        }
        Host::Window => {
            if let (Some(win), Some(main)) = (
                app.get_webview_window(PARTNER),
                app.get_webview_window(MAIN),
            ) {
                place_window(&win, &main, b);
            }
        }
    }
}

fn show(app: &AppHandle, o: &Open) {
    match o.host {
        Host::Child => {
            if let Some(wv) = app.get_webview(PARTNER) {
                let _ = if o.visible { wv.show() } else { wv.hide() };
            }
        }
        Host::Window => {
            if let Some(win) = app.get_webview_window(PARTNER) {
                if !o.visible {
                    let _ = win.hide();
                    return;
                }
                let _ = win.show();
                // A window manager may place a window when it is mapped:
                // put it back over the board.
                if let Some(main) = app.get_webview_window(MAIN) {
                    place_window(&win, &main, o.bounds);
                }
            }
        }
    }
}

/// Destroy the panel's webview (and its own window, if it has one).
fn destroy(app: &AppHandle) {
    // A child webview's window is the board's, which is then not a
    // "webview window": this finds only a panel in its own window.
    if let Some(win) = app.get_webview_window(PARTNER) {
        let _ = win.destroy();
    } else if let Some(wv) = app.get_webview(PARTNER) {
        let _ = wv.close();
    }
}

/// A window's label is freed only once it is destroyed: wait for that
/// before making the next panel (another partner's).
fn wait_gone(app: &AppHandle) -> Result<(), String> {
    for _ in 0..100 {
        if app.get_webview(PARTNER).is_none() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    Err("the previous partner panel did not close".into())
}

fn open_child(app: &AppHandle, p: &'static Partner, url: Url, b: Bounds) -> Result<(), String> {
    let main = app.get_window(MAIN).ok_or("the board window is gone")?;
    let a = app.clone();
    let builder = WebviewBuilder::new(PARTNER, WebviewUrl::External(url))
        .data_directory(data_dir(app, p)?)
        .initialization_script(partner::init_script(&p.panel_origins(partner::DEV), p.path))
        .focused(false)
        .on_navigation(nav_guard(app.clone(), p))
        .on_new_window(move |url, _features| {
            open_external(&a, url.as_str());
            NewWindowResponse::Deny
        })
        .on_page_load(|wv, payload| page_load(wv.app_handle(), &payload));
    main.add_child(
        builder,
        LogicalPosition::new(b.x, b.y),
        LogicalSize::new(b.width, b.height),
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn open_window(app: &AppHandle, p: &'static Partner, url: Url, b: Bounds) -> Result<(), String> {
    let main = app
        .get_webview_window(MAIN)
        .ok_or("the board window is gone")?;
    let a = app.clone();
    let win = WebviewWindowBuilder::new(app, PARTNER, WebviewUrl::External(url))
        .title(format!("{} · Rupok", p.name))
        .decorations(false)
        .resizable(false)
        .minimizable(false)
        .maximizable(false)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .inner_size(b.width, b.height)
        // Transient for the board window: it stays above the board.
        .parent(&main)
        .map_err(|e| e.to_string())?
        .data_directory(data_dir(app, p)?)
        .initialization_script(partner::init_script(&p.panel_origins(partner::DEV), p.path))
        .on_navigation(nav_guard(app.clone(), p))
        .on_new_window(move |url, _features| {
            open_external(&a, url.as_str());
            NewWindowResponse::Deny
        })
        .on_page_load(|w, payload| page_load(w.app_handle(), &payload))
        .build()
        .map_err(|e| e.to_string())?;
    place_window(&win, &main, b);
    Ok(())
}

/// Open the partner's panel at `url` (its registry panel URL, with any
/// query) over `bounds`. The same panel again just moves it.
#[tauri::command]
pub async fn partner_open(
    app: AppHandle,
    state: State<'_, PartnerState>,
    partner: String,
    url: String,
    bounds: Bounds,
    visible: bool,
) -> Result<(), String> {
    let p = partner::partner(&partner).ok_or_else(|| format!("unknown partner {partner}"))?;
    if !partner::panel_url_ok(p.id, &url) {
        return Err(format!("{url} is not {}'s panel", p.name));
    }
    let bounds = bounds.sane();
    let parsed: Url = url.parse().map_err(|e| format!("{url}: {e}"))?;
    // Never hold the lock while waiting on the main thread (window getters,
    // `add_child`): `follow_main` takes it there.
    let reuse = {
        let mut open = lock(&state.open);
        match open.as_mut() {
            Some(o) if o.partner.id == p.id && app.get_webview(PARTNER).is_some() => {
                let go = o.url != url;
                o.url = url.clone();
                o.bounds = bounds;
                o.visible = visible;
                Some((o.clone(), go))
            }
            _ => {
                open.take();
                None
            }
        }
    };
    if let Some((o, go)) = reuse {
        // The same partner's panel: move it, and go to the new page.
        if go && let Some(wv) = app.get_webview(PARTNER) {
            wv.navigate(parsed).map_err(|e| e.to_string())?;
        }
        place(&app, &o);
        show(&app, &o);
        return Ok(());
    }
    destroy(&app);
    wait_gone(&app)?;
    ensure_capability(&app, &state, p)?;
    let host = host_kind();
    match host {
        Host::Child => open_child(&app, p, parsed, bounds)?,
        Host::Window => open_window(&app, p, parsed, bounds)?,
    }
    let o = Open {
        partner: p,
        url,
        bounds,
        visible,
        host,
    };
    show(&app, &o);
    *lock(&state.open) = Some(o);
    Ok(())
}

/// Close the panel (its webview, storage stays for next time).
#[tauri::command]
pub fn partner_close(app: AppHandle) {
    close_panel(&app);
}

/// Close the panel if one is open, and tell the board.
pub fn close_panel(app: &AppHandle) {
    let state = app.state::<PartnerState>();
    let was_open = lock(&state.open).take().is_some();
    destroy(app);
    if was_open {
        status(app, "closed", None);
    }
}

/// Move and size the panel (the board's panel area changed).
#[tauri::command]
pub fn partner_set_bounds(app: AppHandle, state: State<'_, PartnerState>, bounds: Bounds) {
    if let Some(o) = lock(&state.open).as_mut() {
        o.bounds = bounds.sane();
        place(&app, o);
    }
}

/// Show or hide the panel (hidden while a full-screen dialog is open: a
/// webview is drawn above the board's own HTML).
#[tauri::command]
pub fn partner_set_visible(app: AppHandle, state: State<'_, PartnerState>, visible: bool) {
    if let Some(o) = lock(&state.open).as_mut() {
        o.visible = visible;
        show(&app, o);
    }
}

/// Board → panel: one message for the panel's listeners. False when no
/// panel is open. Messages from the board are run on the main thread, in
/// the order they arrive.
#[tauri::command]
pub fn partner_deliver(
    app: AppHandle,
    webview: Webview,
    message: serde_json::Value,
) -> Result<bool, String> {
    if webview.label() != MAIN {
        return Err("only the board talks to the partner panel".into());
    }
    let Some(panel) = app.get_webview(PARTNER) else {
        return Ok(false);
    };
    let json = serde_json::to_string(&message).map_err(|e| e.to_string())?;
    if !partner::deliver_size_ok(json.len()) {
        return Err("too_large".into());
    }
    panel
        .eval(partner::deliver_script(&json))
        .map_err(|e| e.to_string())?;
    Ok(true)
}

/// Bytes `value` takes as JSON, without building the text.
fn json_len(value: &serde_json::Value) -> usize {
    struct Count(usize);
    impl Write for Count {
        fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
            self.0 += buf.len();
            Ok(buf.len())
        }
        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }
    let mut c = Count(0);
    match serde_json::to_writer(&mut c, value) {
        Ok(()) => c.0,
        Err(_) => usize::MAX,
    }
}

/// Panel → board: the one command the panel page may call (runtime
/// capability `partner-<id>`, panel URL only). Checked again here: the
/// caller is the panel webview, on the open partner's panel page, the
/// message is at most 256 KiB, and the panel is not flooding the board.
#[tauri::command]
pub fn partner_send(
    app: AppHandle,
    webview: Webview,
    state: State<'_, PartnerState>,
    message: serde_json::Value,
) -> Result<(), String> {
    if webview.label() != PARTNER {
        return Err("not the partner panel".into());
    }
    let id = lock(&state.open)
        .as_ref()
        .map(|o| o.partner.id)
        .ok_or("no partner panel is open")?;
    let url = webview.url().map_err(|e| e.to_string())?;
    if !partner::panel_url_ok(id, url.as_str()) {
        return Err("not the partner's panel page".into());
    }
    if !partner::send_size_ok(json_len(&message)) {
        return Err("too_large".into());
    }
    let now = state.now_ms();
    if !lock(&state.rate).allow(now, partner::MAX_SEND_PER_SEC) {
        return Err("rate_limited".into());
    }
    app.emit_to(
        to_board(),
        MESSAGE_EVENT,
        FromPanel {
            partner: id,
            message,
        },
    )
    .map_err(|e| e.to_string())
}

/// The board window moved or changed size: a panel in its own window
/// (Linux) follows it. A child webview moves with the window by itself.
pub fn follow_main(app: &AppHandle) {
    let state = app.state::<PartnerState>();
    if let Some(o) = lock(&state.open).as_ref()
        && o.host == Host::Window
    {
        place(app, o);
    }
}
