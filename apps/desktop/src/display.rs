//! The physical size of the connected screens, for the board's "Board size"
//! (apps/board/src/boardSize.ts): on a classroom panel the AI writes big
//! enough for the back row. Each screen's own report: its EDID on Linux, GDI
//! on Windows (which reads the EDID), CoreGraphics on macOS. A projector
//! reports no size and is left out.

/// Width and height in mm from a 128-byte EDID base block (bytes 21–22, in
/// cm). `None` for a projector (0) or a block that is not EDID.
pub fn edid_size_mm(edid: &[u8]) -> Option<(u32, u32)> {
    if edid.len() < 128 || edid[..8] != [0, 255, 255, 255, 255, 255, 255, 0] {
        return None;
    }
    let (w, h) = (u32::from(edid[21]) * 10, u32::from(edid[22]) * 10);
    (w > 0 && h > 0).then_some((w, h))
}

pub fn diagonal_inches((w, h): (u32, u32)) -> f64 {
    f64::from(w).hypot(f64::from(h)) / 25.4
}

/// The largest connected screen's diagonal, in inches.
// ponytail: the largest, not the one the window is on: a laptop plugged into
// a classroom panel teaches on the panel. Match the window's monitor if a
// room with two panels of different sizes ever needs it.
pub fn largest_screen_inches() -> Option<f64> {
    imp::sizes_mm()
        .into_iter()
        .map(diagonal_inches)
        // Under 8 inches is an aspect ratio written as a size, not a screen.
        .filter(|d| *d >= 8.0)
        .reduce(f64::max)
}

#[cfg(feature = "app")]
#[tauri::command]
pub fn monitor_inches() -> Option<f64> {
    largest_screen_inches()
}

#[cfg(target_os = "linux")]
mod imp {
    /// Every connected output's EDID (`/sys/class/drm/card0-HDMI-A-1/edid`…).
    pub fn sizes_mm() -> Vec<(u32, u32)> {
        let Ok(dir) = std::fs::read_dir("/sys/class/drm") else {
            return Vec::new();
        };
        dir.flatten()
            .filter(|e| {
                std::fs::read_to_string(e.path().join("status"))
                    .is_ok_and(|s| s.trim() == "connected")
            })
            .filter_map(|e| super::edid_size_mm(&std::fs::read(e.path().join("edid")).ok()?))
            .collect()
    }
}

#[cfg(all(windows, feature = "app"))]
mod imp {
    use windows::Win32::Graphics::Gdi::{
        CreateDCW, DISPLAY_DEVICE_ATTACHED_TO_DESKTOP, DISPLAY_DEVICEW, DeleteDC,
        EnumDisplayDevicesW, GetDeviceCaps, HORZSIZE, VERTSIZE,
    };
    use windows::core::{PCWSTR, w};

    /// HORZSIZE/VERTSIZE of each display on the desktop: Windows fills them
    /// from the monitor's EDID.
    pub fn sizes_mm() -> Vec<(u32, u32)> {
        let mut out = Vec::new();
        for i in 0u32..32 {
            let mut dev = DISPLAY_DEVICEW {
                cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32,
                ..Default::default()
            };
            // SAFETY: `dev` is a DISPLAY_DEVICEW with its `cb` set, as the call requires.
            if !unsafe { EnumDisplayDevicesW(PCWSTR::null(), i, &mut dev, 0) }.as_bool() {
                break;
            }
            if dev.StateFlags.0 & DISPLAY_DEVICE_ATTACHED_TO_DESKTOP.0 == 0 {
                continue;
            }
            // SAFETY: DeviceName is the NUL-terminated name the call above wrote.
            let dc = unsafe {
                CreateDCW(
                    w!("DISPLAY"),
                    PCWSTR(dev.DeviceName.as_ptr()),
                    PCWSTR::null(),
                    None,
                )
            };
            if dc.is_invalid() {
                continue;
            }
            // SAFETY: `dc` is the valid display DC created above, deleted once read.
            let (w, h) = unsafe {
                (
                    GetDeviceCaps(Some(dc), HORZSIZE),
                    GetDeviceCaps(Some(dc), VERTSIZE),
                )
            };
            // SAFETY: as above; nothing uses `dc` afterwards.
            let _ = unsafe { DeleteDC(dc) };
            if w > 0 && h > 0 {
                out.push((w as u32, h as u32));
            }
        }
        out
    }
}

#[cfg(target_os = "macos")]
mod imp {
    #[repr(C)]
    struct CGSize {
        width: f64,
        height: f64,
    }
    // CoreGraphics; xcap links the framework already (as capture.rs does).
    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGGetActiveDisplayList(max: u32, displays: *mut u32, count: *mut u32) -> i32;
        fn CGDisplayScreenSize(display: u32) -> CGSize;
    }

    pub fn sizes_mm() -> Vec<(u32, u32)> {
        let mut ids = [0u32; 16];
        let mut n = 0u32;
        // SAFETY: the buffer holds 16 ids and `n` receives how many were written.
        if unsafe { CGGetActiveDisplayList(16, ids.as_mut_ptr(), &mut n) } != 0 {
            return Vec::new();
        }
        ids[..(n as usize).min(16)]
            .iter()
            // SAFETY: an id from the active display list; returns 0 × 0 when unknown.
            .map(|&d| unsafe { CGDisplayScreenSize(d) })
            .filter(|s| s.width > 0.0 && s.height > 0.0)
            .map(|s| (s.width.round() as u32, s.height.round() as u32))
            .collect()
    }
}

#[cfg(not(any(
    target_os = "linux",
    target_os = "macos",
    all(windows, feature = "app")
)))]
mod imp {
    pub fn sizes_mm() -> Vec<(u32, u32)> {
        Vec::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn edid(w_cm: u8, h_cm: u8) -> Vec<u8> {
        let mut b = vec![0u8; 128];
        b[..8].copy_from_slice(&[0, 255, 255, 255, 255, 255, 255, 0]);
        b[21] = w_cm;
        b[22] = h_cm;
        b
    }

    #[test]
    fn reads_the_size_from_edid() {
        // A 75-inch panel: 166 × 93 cm.
        let mm = edid_size_mm(&edid(166, 93)).unwrap();
        assert_eq!(mm, (1660, 930));
        assert!((diagonal_inches(mm) - 74.9).abs() < 0.5);
        // A projector says 0; a short or foreign block is not EDID.
        assert_eq!(edid_size_mm(&edid(0, 0)), None);
        assert_eq!(edid_size_mm(&[0u8; 64]), None);
        assert_eq!(edid_size_mm(&vec![1u8; 128]), None);
    }
}
