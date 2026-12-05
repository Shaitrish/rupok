//! Full screen for Teach (and the F key): the steps that make it really full
//! screen on every platform, and put the window back exactly as it was.
//!
//! Windows does not hide the taskbar for a window that is still *maximized*
//! when it goes full screen: the window grows to the whole monitor, but the
//! taskbar stays on top of it and covers the bottom of the board (Teach's
//! controller). Chromium restores a maximized window before its full screen
//! for this reason (`FullscreenHandler::SetFullscreenImpl`), and tao 0.37
//! does not: its `set_fullscreen` keeps `WS_MAXIMIZE` and even calls
//! `ShowWindow(SW_MAXIMIZE)` again while switching styles
//! (`platform_impl/windows/window_state.rs`). So on Windows we un-maximize
//! first, go full screen on the monitor the window was maximized on, and
//! maximize again when full screen ends.
//!
//! Plain logic over [`PresentWindow`], so it is tested without a display; the
//! Tauri window implements it in `present_cmd.rs`.

/// What the full-screen steps need from a window. Errors are messages.
pub trait PresentWindow {
    /// A monitor, as the platform names it (its top-left corner in physical
    /// pixels for Tauri).
    type Monitor: Clone + PartialEq + std::fmt::Debug;
    fn is_fullscreen(&self) -> Result<bool, String>;
    fn is_maximized(&self) -> Result<bool, String>;
    /// The monitor the window is on now (most of it), if known.
    fn current_monitor(&self) -> Option<Self::Monitor>;
    fn maximize(&self) -> Result<(), String>;
    fn unmaximize(&self) -> Result<(), String>;
    /// Full screen on (on `monitor`, else the current one) or off.
    fn set_fullscreen(&self, on: bool, monitor: Option<&Self::Monitor>) -> Result<(), String>;
    /// Bring the window to the front: Windows hides the taskbar only for
    /// the full-screen window that is in the foreground.
    fn focus(&self) -> Result<(), String>;
}

/// Platform rules that change the steps.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Platform {
    /// Un-maximize before full screen, maximize after (see the module docs).
    Windows,
    /// macOS and Linux: full screen straight from any window state.
    Other,
}

impl Platform {
    pub const fn current() -> Self {
        if cfg!(windows) {
            Platform::Windows
        } else {
            Platform::Other
        }
    }
}

/// The window as it was before we made it full screen.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Saved<M> {
    /// It was maximized (and we un-maximized it, on Windows).
    pub maximized: bool,
    /// The monitor it was on, where full screen went.
    pub monitor: Option<M>,
}

/// Full screen turned on by [`Presenter::enter`], until [`Presenter::leave`].
#[derive(Debug)]
pub struct Presenter<M> {
    saved: Option<Saved<M>>,
    platform: Platform,
}

impl<M: Clone + PartialEq + std::fmt::Debug> Default for Presenter<M> {
    fn default() -> Self {
        Self::new(Platform::current())
    }
}

impl<M: Clone + PartialEq + std::fmt::Debug> Presenter<M> {
    pub fn new(platform: Platform) -> Self {
        Self {
            saved: None,
            platform,
        }
    }

    /// True while a full screen we turned on is still ours to undo.
    pub fn active(&self) -> bool {
        self.saved.is_some()
    }

    /// Make `w` full screen. Returns false (and changes nothing) when it
    /// already is: that full screen belongs to whoever turned it on.
    pub fn enter<W: PresentWindow<Monitor = M>>(&mut self, w: &W) -> Result<bool, String> {
        if w.is_fullscreen()? {
            return Ok(false);
        }
        // Ours ended some other way (a video's own full screen, the OS):
        // put the window back first, so what we save is the teacher's.
        if self.active() {
            self.leave(w)?;
        }
        let maximized = w.is_maximized()?;
        let monitor = w.current_monitor();
        let restore_first = maximized && self.platform == Platform::Windows;
        if restore_first {
            w.unmaximize()?;
        }
        if let Err(e) = w.set_fullscreen(true, monitor.as_ref()) {
            if restore_first {
                let _ = w.maximize();
            }
            return Err(e);
        }
        // Best effort: the window is full screen either way.
        let _ = w.focus();
        self.saved = Some(Saved { maximized, monitor });
        Ok(true)
    }

    /// End the full screen [`enter`](Self::enter) turned on and put the
    /// window back: maximized again if it was. Returns false when there was
    /// nothing of ours to end.
    pub fn leave<W: PresentWindow<Monitor = M>>(&mut self, w: &W) -> Result<bool, String> {
        let Some(saved) = self.saved.take() else {
            return Ok(false);
        };
        if w.is_fullscreen()? {
            w.set_fullscreen(false, None)?;
        }
        if saved.maximized && self.platform == Platform::Windows && !w.is_maximized()? {
            w.maximize()?;
        }
        Ok(true)
    }

    /// Full screen on or off at the teacher's (or Teach's) request. Off ends
    /// ours and restores the window; a full screen that is not ours (the
    /// macOS green button) just ends. Returns whether anything changed.
    pub fn set<W: PresentWindow<Monitor = M>>(&mut self, w: &W, on: bool) -> Result<bool, String> {
        if on {
            return self.enter(w);
        }
        if self.active() {
            return self.leave(w);
        }
        if w.is_fullscreen()? {
            w.set_fullscreen(false, None)?;
            return Ok(true);
        }
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// A window that records every call and models the Windows rule: a
    /// window that is maximized while full screen keeps the taskbar on top.
    #[derive(Default)]
    struct Fake {
        fullscreen: RefCell<bool>,
        maximized: RefCell<bool>,
        monitor: RefCell<Option<u8>>,
        fullscreen_on: RefCell<Option<u8>>,
        calls: RefCell<Vec<String>>,
        fail_fullscreen: bool,
    }

    impl Fake {
        fn maximized_on(monitor: u8) -> Self {
            let f = Fake::default();
            *f.maximized.borrow_mut() = true;
            *f.monitor.borrow_mut() = Some(monitor);
            f
        }
        fn calls(&self) -> Vec<String> {
            self.calls.borrow().clone()
        }
        /// Full screen that covers the taskbar on Windows.
        fn covers_taskbar(&self) -> bool {
            *self.fullscreen.borrow() && !*self.maximized.borrow()
        }
    }

    impl PresentWindow for Fake {
        type Monitor = u8;
        fn is_fullscreen(&self) -> Result<bool, String> {
            Ok(*self.fullscreen.borrow())
        }
        fn is_maximized(&self) -> Result<bool, String> {
            Ok(*self.maximized.borrow())
        }
        fn current_monitor(&self) -> Option<u8> {
            *self.monitor.borrow()
        }
        fn maximize(&self) -> Result<(), String> {
            self.calls.borrow_mut().push("maximize".into());
            *self.maximized.borrow_mut() = true;
            Ok(())
        }
        fn unmaximize(&self) -> Result<(), String> {
            self.calls.borrow_mut().push("unmaximize".into());
            *self.maximized.borrow_mut() = false;
            // A restored window may sit on another monitor (its normal rect).
            *self.monitor.borrow_mut() = Some(9);
            Ok(())
        }
        fn set_fullscreen(&self, on: bool, monitor: Option<&u8>) -> Result<(), String> {
            if self.fail_fullscreen {
                return Err("no full screen".into());
            }
            self.calls
                .borrow_mut()
                .push(format!("fullscreen {on} {monitor:?}"));
            *self.fullscreen.borrow_mut() = on;
            *self.fullscreen_on.borrow_mut() = if on { monitor.copied() } else { None };
            Ok(())
        }
        fn focus(&self) -> Result<(), String> {
            self.calls.borrow_mut().push("focus".into());
            Ok(())
        }
    }

    #[test]
    fn windows_unmaximizes_first_so_the_taskbar_hides() {
        let w = Fake::maximized_on(2);
        let mut p = Presenter::new(Platform::Windows);
        assert!(p.enter(&w).unwrap());
        assert!(
            w.covers_taskbar(),
            "a maximized full screen keeps the taskbar on top"
        );
        // Full screen on the monitor it was maximized on, not where the
        // restored window landed.
        assert_eq!(*w.fullscreen_on.borrow(), Some(2));
        assert_eq!(
            w.calls(),
            ["unmaximize", "fullscreen true Some(2)", "focus"]
        );
    }

    #[test]
    fn leaving_restores_maximized_exactly() {
        let w = Fake::maximized_on(1);
        let mut p = Presenter::new(Platform::Windows);
        p.enter(&w).unwrap();
        assert!(p.active());
        assert!(p.leave(&w).unwrap());
        assert!(!*w.fullscreen.borrow());
        assert!(*w.maximized.borrow());
        assert!(!p.active());
        assert_eq!(
            w.calls()[3..],
            ["fullscreen false None".to_string(), "maximize".to_string()]
        );
    }

    #[test]
    fn a_normal_window_stays_normal() {
        let w = Fake::default();
        let mut p = Presenter::new(Platform::Windows);
        p.enter(&w).unwrap();
        p.leave(&w).unwrap();
        assert!(!*w.maximized.borrow());
        assert_eq!(
            w.calls(),
            ["fullscreen true None", "focus", "fullscreen false None"]
        );
    }

    #[test]
    fn macos_and_linux_never_touch_maximize() {
        let w = Fake::maximized_on(1);
        let mut p = Presenter::new(Platform::Other);
        p.enter(&w).unwrap();
        p.leave(&w).unwrap();
        assert!(*w.maximized.borrow());
        assert!(w.calls().iter().all(|c| !c.contains("maximize")));
    }

    #[test]
    fn a_full_screen_that_is_not_ours_is_left_alone() {
        let w = Fake::default();
        *w.fullscreen.borrow_mut() = true;
        let mut p = Presenter::new(Platform::Windows);
        assert!(!p.enter(&w).unwrap());
        assert!(!p.leave(&w).unwrap());
        assert!(*w.fullscreen.borrow());
        assert!(w.calls().is_empty());
    }

    #[test]
    fn a_failed_full_screen_puts_maximize_back() {
        let w = Fake {
            fail_fullscreen: true,
            ..Fake::maximized_on(1)
        };
        let mut p = Presenter::new(Platform::Windows);
        assert!(p.enter(&w).is_err());
        assert!(*w.maximized.borrow());
        assert!(!p.active());
    }

    #[test]
    fn set_off_ends_any_full_screen_but_restores_only_ours() {
        let w = Fake::default();
        *w.fullscreen.borrow_mut() = true;
        let mut p = Presenter::new(Platform::Windows);
        assert!(p.set(&w, false).unwrap());
        assert!(!*w.fullscreen.borrow());
        assert!(!p.set(&w, false).unwrap());
        assert_eq!(w.calls(), ["fullscreen false None"]);
    }

    #[test]
    fn entering_again_after_it_ended_elsewhere_keeps_the_teachers_state() {
        let w = Fake::maximized_on(1);
        let mut p = Presenter::new(Platform::Windows);
        p.set(&w, true).unwrap();
        *w.fullscreen.borrow_mut() = false; // ended by the OS, still un-maximized
        p.set(&w, true).unwrap();
        p.set(&w, false).unwrap();
        assert!(
            *w.maximized.borrow(),
            "back to maximized, as the teacher had it"
        );
    }

    #[test]
    fn full_screen_ended_elsewhere_still_restores_maximize() {
        let w = Fake::maximized_on(1);
        let mut p = Presenter::new(Platform::Windows);
        p.enter(&w).unwrap();
        // e.g. a video's own full screen ended and took the window's with it.
        *w.fullscreen.borrow_mut() = false;
        assert!(p.leave(&w).unwrap());
        assert!(*w.maximized.borrow());
        assert!(!w.calls().contains(&"fullscreen false None".to_string()));
    }
}
