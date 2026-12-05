//! Full screen for Teach and the F key, on the board window (`present.rs`
//! holds the steps and why Windows needs them).

use std::sync::Mutex;

use tauri::{AppHandle, Manager, PhysicalPosition, Runtime, State, WebviewWindow, Window};

use crate::app::MAIN;
use crate::present::{PresentWindow, Presenter};

/// A monitor by its top-left corner (physical pixels).
type MonitorAt = (i32, i32);

#[derive(Default)]
pub struct PresentState(Mutex<Presenter<MonitorAt>>);

impl PresentState {
    fn lock(&self) -> std::sync::MutexGuard<'_, Presenter<MonitorAt>> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

struct Board<'a, R: Runtime>(&'a WebviewWindow<R>);

fn err(e: tauri::Error) -> String {
    e.to_string()
}

impl<R: Runtime> PresentWindow for Board<'_, R> {
    type Monitor = MonitorAt;

    fn is_fullscreen(&self) -> Result<bool, String> {
        self.0.is_fullscreen().map_err(err)
    }
    fn is_maximized(&self) -> Result<bool, String> {
        self.0.is_maximized().map_err(err)
    }
    fn current_monitor(&self) -> Option<MonitorAt> {
        let m = self.0.current_monitor().ok().flatten()?;
        Some((m.position().x, m.position().y))
    }
    fn maximize(&self) -> Result<(), String> {
        self.0.maximize().map_err(err)
    }
    fn unmaximize(&self) -> Result<(), String> {
        self.0.unmaximize().map_err(err)
    }
    fn set_fullscreen(&self, on: bool, monitor: Option<&MonitorAt>) -> Result<(), String> {
        match monitor {
            // Windows: the monitor the window was maximized on (an
            // un-maximized window can sit on another one). tao makes it
            // `Fullscreen::Borderless(Some(monitor))`: a borderless window
            // the size of that monitor, `MarkFullscreenWindow` for the taskbar.
            Some(&(x, y)) if on && cfg!(windows) => self
                .0
                .set_fullscreen_on_monitor(PhysicalPosition::new(f64::from(x), f64::from(y))),
            // macOS: native full screen (its own Space); Linux: the window
            // manager's full screen (`gtk_window_fullscreen`).
            _ => self.0.set_fullscreen(on),
        }
        .map_err(err)
    }
    fn focus(&self) -> Result<(), String> {
        self.0.set_focus().map_err(err)
    }
}

/// Full screen on or off for the board window. Returns whether it changed;
/// false when turning on means the window was already full screen (not
/// ours to end). `async`: the window calls go through the event loop in
/// order, as the OS needs them (un-maximize, then full screen).
#[tauri::command]
pub async fn window_fullscreen<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, PresentState>,
    on: bool,
) -> Result<bool, String> {
    let w = app
        .get_webview_window(MAIN)
        .ok_or("the board window is gone")?;
    state.lock().set(&Board(&w), on)
}

/// The board window is closing while full screen is ours: put the window
/// back first (so the window-state plugin saves the teacher's own size and
/// maximized state, not the monitor's), then close it. Returns true when the
/// close must wait (the caller prevents it).
pub fn restore_before_close<R: Runtime>(window: &Window<R>) -> bool {
    if window.label() != MAIN {
        return false;
    }
    // This runs on the main thread. `window_fullscreen` holds the lock while
    // it waits for the main thread (window getters): never block on it here,
    // or both wait forever. Busy means a change is under way: just close.
    let active = match window.state::<PresentState>().0.try_lock() {
        Ok(p) => p.active(),
        Err(std::sync::TryLockError::Poisoned(e)) => e.into_inner().active(),
        Err(std::sync::TryLockError::WouldBlock) => false,
    };
    if !active {
        return false;
    }
    let app = window.app_handle().clone();
    tauri::async_runtime::spawn(async move {
        if let Some(w) = app.get_webview_window(MAIN) {
            if let Err(e) = app.state::<PresentState>().lock().set(&Board(&w), false) {
                eprintln!("rupok: leaving full screen before closing: {e}");
            }
            // No longer ours (even on an error), so this close goes through.
            let _ = w.close();
        }
    });
    true
}
