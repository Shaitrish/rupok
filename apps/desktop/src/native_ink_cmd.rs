//! Commands of the native ink layer (native_ink.rs; the board's side is
//! apps/board/src/nativeInk.ts). Plain (not async) commands: Tauri runs them
//! on the main thread, which owns the layer's window. Every error goes back
//! to the board, which then switches the layer off and draws wet ink itself;
//! on other systems they all say no.

use tauri::{Runtime, Window};

use crate::ink_track::StrokeStart;

#[cfg(not(windows))]
const WINDOWS_ONLY: &str = "the native ink layer is for Windows";

/// Make the layer over the board window. True once it is ready for strokes:
/// the board asks again until then.
/// A `Window`, not a `WebviewWindow`: with the partner panel's child webview
/// in it, the board window is no longer a "webview window".
#[tauri::command]
pub fn native_ink_start<R: Runtime>(window: Window<R>) -> Result<bool, String> {
    #[cfg(windows)]
    {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        crate::native_ink::start(hwnd.0 as isize)
    }
    #[cfg(not(windows))]
    {
        let _ = window;
        Err(WINDOWS_ONLY.into())
    }
}

/// A press that writes, with everything the layer needs to draw the stroke
/// as the board does.
#[tauri::command]
pub fn native_ink_begin(stroke: StrokeStart) -> Result<(), String> {
    #[cfg(windows)]
    {
        crate::native_ink::begin(stroke)
    }
    #[cfg(not(windows))]
    {
        let _ = stroke;
        Err(WINDOWS_ONLY.into())
    }
}

/// The browser's samples of stroke `seq`: flat `[x, y, pressure, time, …]`,
/// pixels of the board window's client area.
#[tauri::command]
pub fn native_ink_points(seq: u32, pts: Vec<f64>) -> Result<(), String> {
    #[cfg(windows)]
    {
        crate::native_ink::points(seq, crate::ink_track::samples(&pts).collect())
    }
    #[cfg(not(windows))]
    {
        let _ = (seq, pts);
        Err(WINDOWS_ONLY.into())
    }
}

/// The board shows stroke `seq` itself now: the layer drops its copy. True
/// when the stroke came straight from the digitiser.
#[tauri::command]
pub fn native_ink_end(seq: u32) -> Result<bool, String> {
    #[cfg(windows)]
    {
        crate::native_ink::end(seq)
    }
    #[cfg(not(windows))]
    {
        let _ = seq;
        Err(WINDOWS_ONLY.into())
    }
}

/// Destroy the layer (the setting was switched off, or after an error).
#[tauri::command]
pub fn native_ink_stop() -> Result<(), String> {
    #[cfg(windows)]
    crate::native_ink::stop();
    Ok(())
}
