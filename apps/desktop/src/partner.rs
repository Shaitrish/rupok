//! Partner panels (spec/partner-panel.md): a trusted learning platform's page
//! docked beside the board in its own webview, with its own storage. This
//! module is the pure part, tested without a display: the partner registry
//! (mirroring `apps/board/src/partner/registry.ts`), which URLs the panel
//! webview may show, the message size caps, and the script that gives the
//! panel page `window.rupokPartnerHost`. The Tauri glue is
//! `partner_cmd.rs`.
//!
//! Trust: Rupok loads only registry origins (partners are added by pull
//! request), the panel webview can call exactly one command
//! (`partner_send`, through a runtime capability limited to the panel URL),
//! and it never navigates to the app's own URLs.

use url::Url;

/// A platform whose panel Rupok may show.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Partner {
    /// Registry id, as the board names it (`"course37"`).
    pub id: &'static str,
    /// Display name, used to attribute its edits (`"Course37: Rahim"`).
    pub name: &'static str,
    /// The panel's origin, `https://host` (no trailing slash).
    pub origin: &'static str,
    /// The panel's path on that origin; sub-paths belong to the panel too.
    pub path: &'static str,
    /// Other HTTPS origins the panel webview may navigate to (to sign in).
    pub sign_in: &'static [&'static str],
    /// A local panel for the partner's developers: allowed in debug builds
    /// only, never in a release.
    pub dev_origin: Option<&'static str>,
}

/// The registry. Partners are added by pull request.
pub const PARTNERS: &[Partner] = &[Partner {
    id: "course37",
    name: "Course37",
    origin: "https://admin.course37.com",
    path: "/rupok-panel",
    // Course37 signs in on its own origin.
    sign_in: &[],
    dev_origin: Some("http://localhost:3132"),
}];

/// Whether debug-only dev origins count (debug builds).
pub const DEV: bool = cfg!(debug_assertions);

/// Largest panel → board message (serialized JSON, bytes).
pub const MAX_SEND: usize = 256 * 1024;
/// Largest board → panel message (render results carry base64 images).
pub const MAX_DELIVER: usize = 8 * 1024 * 1024;
/// Panel → board messages allowed per second, all types together. The
/// board applies the spec's per-type limits; this only stops a flood
/// before it reaches the board's webview.
pub const MAX_SEND_PER_SEC: u32 = 400;

/// The registry entry for `id`.
pub fn partner(id: &str) -> Option<&'static Partner> {
    PARTNERS.iter().find(|p| p.id == id)
}

impl Partner {
    /// Origins the panel itself may be served from.
    pub fn panel_origins(&self, dev: bool) -> Vec<&'static str> {
        let mut v = vec![self.origin];
        if dev && let Some(d) = self.dev_origin {
            v.push(d);
        }
        v
    }

    /// The panel's URL on the registry origin.
    pub fn panel_url(&self) -> String {
        format!("{}{}", self.origin, self.path)
    }
}

/// What the panel webview may do with a navigation.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Nav {
    /// Load it in the panel.
    Allow,
    /// Not the partner's: open it in the system browser instead.
    External,
    /// Never: the app's own URLs, local files, script and data URLs.
    Block,
}

fn origin_of(u: &Url) -> String {
    u.origin().ascii_serialization()
}

/// Loopback and `*.localhost` hosts: the app's own content (Windows serves
/// it from `http://tauri.localhost`, its IPC from `ipc.localhost`) and local
/// servers (the board's dev server). Never shown in the panel.
fn local_host(u: &Url) -> bool {
    match u.host() {
        Some(url::Host::Domain(d)) => {
            let d = d.trim_end_matches('.').to_ascii_lowercase();
            d == "localhost" || d.ends_with(".localhost")
        }
        Some(url::Host::Ipv4(ip)) => ip.is_loopback() || ip.is_unspecified(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback() || ip.is_unspecified(),
        None => true,
    }
}

fn is_dev_origin(p: &Partner, origin: &str, dev: bool) -> bool {
    dev && p.dev_origin == Some(origin)
}

/// Is `url` the partner's panel page (its registry origin, or the dev
/// origin in debug builds; the panel path or below it)? Only there does the
/// page get `window.rupokPartnerHost` and the `partner_send` command.
pub fn panel_url_ok(partner_id: &str, url: &str) -> bool {
    panel_url_ok_in(partner_id, url, DEV)
}

pub(crate) fn panel_url_ok_in(partner_id: &str, url: &str, dev: bool) -> bool {
    let (Some(p), Ok(u)) = (partner(partner_id), Url::parse(url)) else {
        return false;
    };
    if !u.username().is_empty() || u.password().is_some() {
        return false;
    }
    let origin = origin_of(&u);
    let origin_ok = match u.scheme() {
        "https" => origin == p.origin || is_dev_origin(p, &origin, dev),
        "http" => is_dev_origin(p, &origin, dev),
        _ => false,
    };
    origin_ok && path_ok(u.path(), p.path)
}

fn path_ok(path: &str, panel: &str) -> bool {
    path == panel
        || path
            .strip_prefix(panel)
            .is_some_and(|rest| rest.starts_with('/'))
}

/// What the panel webview does with a navigation to `url`.
pub fn allowed(partner_id: &str, url: &str) -> Nav {
    allowed_in(partner_id, url, DEV)
}

pub(crate) fn allowed_in(partner_id: &str, url: &str, dev: bool) -> Nav {
    let Some(p) = partner(partner_id) else {
        return Nav::Block;
    };
    let Ok(u) = Url::parse(url) else {
        return Nav::Block;
    };
    match u.scheme() {
        // WebKit loads these for a new view and for `srcdoc` frames.
        "about" => match u.path() {
            "blank" | "srcdoc" => Nav::Allow,
            _ => Nav::Block,
        },
        "http" | "https" => {
            let origin = origin_of(&u);
            if is_dev_origin(p, &origin, dev) {
                return Nav::Allow;
            }
            if local_host(&u) || !u.username().is_empty() || u.password().is_some() {
                return Nav::Block;
            }
            let ours = origin == p.origin || p.sign_in.contains(&origin.as_str());
            if u.scheme() == "https" && ours {
                Nav::Allow
            } else {
                Nav::External
            }
        }
        // tauri:, ipc:, asset:, file:, data:, javascript:, blob:, …
        _ => Nav::Block,
    }
}

/// May `url` be handed to the system browser (a new window the panel asked
/// for, or a navigation away from the partner)? Web pages only, never local.
pub fn external_ok(url: &str) -> bool {
    Url::parse(url).is_ok_and(|u| matches!(u.scheme(), "http" | "https") && !local_host(&u))
}

/// Is a panel → board message of `len` serialized bytes small enough?
pub fn send_size_ok(len: usize) -> bool {
    len <= MAX_SEND
}

/// Is a board → panel message of `len` serialized bytes small enough?
pub fn deliver_size_ok(len: usize) -> bool {
    len <= MAX_DELIVER
}

/// Messages per one-second window, for the coarse flood guard on
/// `partner_send`. Time comes from the caller (ms), so it is testable.
#[derive(Debug, Default)]
pub struct RateWindow {
    start_ms: u64,
    count: u32,
}

impl RateWindow {
    /// Count one message at `now_ms`; false when over `per_sec`.
    pub fn allow(&mut self, now_ms: u64, per_sec: u32) -> bool {
        if now_ms.saturating_sub(self.start_ms) >= 1000 {
            self.start_ms = now_ms;
            self.count = 0;
        }
        self.count = self.count.saturating_add(1);
        self.count <= per_sec
    }
}

/// `msg` as a JavaScript expression for `eval` in the panel: JSON with the
/// two line separators escaped (JSON allows them raw in strings; older
/// JavaScript engines do not).
pub fn js_literal(json: &str) -> String {
    json.replace('\u{2028}', "\\u2028")
        .replace('\u{2029}', "\\u2029")
}

/// The script run that delivers `json` (one board → panel message) to the
/// panel's listeners. Does nothing on a page that is not the panel.
pub fn deliver_script(json: &str) -> String {
    format!(
        "window.rupokPartnerHost&&window.rupokPartnerHost.__deliver({})",
        js_literal(json)
    )
}

/// The initialization script of the panel webview. It runs before the
/// page's own scripts on every page the webview loads, and defines
/// `window.rupokPartnerHost` (spec/partner-panel.md, "Transport") only on
/// the panel itself: `origins` (exact `location.origin` values) and `path`
/// (or below it).
///
/// It also turns a click on a same-window link to another site into a new
/// window request, which the host opens in the system browser: WebKit asks
/// the navigation guard about frames as well as the page, so the guard
/// cannot open other sites itself there.
pub fn init_script(origins: &[&str], path: &str) -> String {
    let origins = format!(
        "[{}]",
        origins
            .iter()
            .map(|o| js_string(o))
            .collect::<Vec<_>>()
            .join(",")
    );
    INIT_SCRIPT
        .replace("__ORIGINS__", &origins)
        .replace("__PATH__", &js_string(path))
        .replace("__MAX__", &MAX_SEND.to_string())
}

/// `s` as a JavaScript string literal.
fn js_string(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 || c == '\u{2028}' || c == '\u{2029}' || c == '<' => {
                out.push_str(&format!("\\u{:04x}", c as u32))
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

const INIT_SCRIPT: &str = r#"(function () {
  "use strict";
  var ORIGINS = __ORIGINS__, PATH = __PATH__, MAX = __MAX__, QMAX = 200;
  try {
    if (window.top !== window) return;
    var here = location.pathname;
    if (ORIGINS.indexOf(location.origin) < 0) return;
    if (!(here === PATH || here.indexOf(PATH + "/") === 0)) return;
    if (Object.prototype.hasOwnProperty.call(window, "rupokPartnerHost")) return;
  } catch (e) { return; }
  var internals = window.__TAURI_INTERNALS__;
  var listeners = [], queue = [];
  function bytes(text) {
    if (text.length * 3 <= MAX) return text.length;
    try { return new TextEncoder().encode(text).length; } catch (e) { return text.length * 3; }
  }
  function dispatch(msg) {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](msg); } catch (e) { console.error("[rupok] partner listener", e); }
    }
  }
  var host = {
    version: 1,
    send: function (msg) {
      var text;
      try { text = JSON.stringify(msg); } catch (e) { console.warn("[rupok] partner message is not JSON", e); return; }
      if (typeof text !== "string") return;
      if (bytes(text) > MAX) { console.warn("[rupok] partner message over " + MAX + " bytes dropped"); return; }
      var ipc = window.__TAURI_INTERNALS__ || internals;
      if (!ipc || typeof ipc.invoke !== "function") { console.warn("[rupok] no bridge"); return; }
      ipc.invoke("partner_send", { message: JSON.parse(text) }).catch(function (e) {
        console.warn("[rupok] partner_send", e);
      });
    },
    addListener: function (fn) {
      if (typeof fn !== "function") return;
      listeners.push(fn);
      if (listeners.length === 1 && queue.length) {
        var q = queue;
        queue = [];
        for (var i = 0; i < q.length; i++) dispatch(q[i]);
      }
    },
    __deliver: function (msg) {
      if (!listeners.length) {
        if (queue.length >= QMAX) queue.shift();
        queue.push(msg);
        return;
      }
      dispatch(msg);
    }
  };
  Object.freeze(host);
  Object.defineProperty(window, "rupokPartnerHost", { value: host, writable: false, configurable: false, enumerable: false });
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    var t = (a.getAttribute("target") || "").toLowerCase();
    if (t && t !== "_self" && t !== "_top" && t !== "_parent") return;
    var u;
    try { u = new URL(a.href, location.href); } catch (x) { return; }
    if ((u.protocol === "https:" || u.protocol === "http:") && ORIGINS.indexOf(u.origin) < 0) {
      e.preventDefault();
      window.open(u.href, "_blank");
    }
  }, false);
})();
"#;

#[cfg(test)]
mod tests {
    use super::*;

    const PANEL: &str = "https://admin.course37.com/rupok-panel";

    #[test]
    fn registry_has_course37_only() {
        assert_eq!(PARTNERS.len(), 1);
        let p = partner("course37").unwrap();
        assert_eq!(p.name, "Course37");
        assert_eq!(p.panel_url(), PANEL);
        assert!(partner("other").is_none());
        assert_eq!(p.panel_origins(false), vec!["https://admin.course37.com"]);
        assert_eq!(
            p.panel_origins(true),
            vec!["https://admin.course37.com", "http://localhost:3132"]
        );
    }

    #[test]
    fn panel_urls() {
        for ok in [
            PANEL,
            "https://admin.course37.com/rupok-panel?lang=bn&theme=dark",
            "https://admin.course37.com/rupok-panel#q",
            "https://admin.course37.com/rupok-panel/",
            "https://admin.course37.com/rupok-panel/class/42",
            "https://ADMIN.course37.com:443/rupok-panel",
        ] {
            assert!(panel_url_ok_in("course37", ok, false), "{ok}");
        }
        for bad in [
            "https://admin.course37.com/rupok-panelx",
            "https://admin.course37.com/rupok",
            "https://admin.course37.com/",
            "https://admin.course37.com/x/../rupok-panelx",
            "http://admin.course37.com/rupok-panel",
            "https://admin.course37.com:8443/rupok-panel",
            "https://evil.com/rupok-panel",
            "https://admin.course37.com.evil.com/rupok-panel",
            "https://admin.course37.com@evil.com/rupok-panel",
            "https://user@admin.course37.com/rupok-panel",
            "tauri://localhost/rupok-panel",
            "not a url",
            "",
        ] {
            assert!(!panel_url_ok_in("course37", bad, false), "{bad}");
        }
        assert!(!panel_url_ok_in("other", PANEL, false));
        // `..` is resolved before the check.
        assert!(panel_url_ok_in(
            "course37",
            "https://admin.course37.com/x/../rupok-panel",
            false
        ));
    }

    #[test]
    fn dev_origin_only_in_debug_builds() {
        let dev = "http://localhost:3132/rupok-panel";
        assert!(panel_url_ok_in("course37", dev, true));
        assert!(!panel_url_ok_in("course37", dev, false));
        assert!(!panel_url_ok_in(
            "course37",
            "http://localhost:3133/rupok-panel",
            true
        ));
        assert!(!panel_url_ok_in(
            "course37",
            "http://127.0.0.1:3132/rupok-panel",
            true
        ));
        assert_eq!(allowed_in("course37", dev, true), Nav::Allow);
        assert_eq!(allowed_in("course37", dev, false), Nav::Block);
        assert_eq!(
            allowed_in("course37", "http://localhost:3132/login", true),
            Nav::Allow
        );
        // The public constant follows the build profile.
        assert_eq!(super::panel_url_ok("course37", dev), cfg!(debug_assertions));
    }

    #[test]
    fn navigation_guard() {
        let a = |u: &str| allowed_in("course37", u, false);
        // The partner's own site, any path (sign-in included).
        assert_eq!(a(PANEL), Nav::Allow);
        assert_eq!(
            a("https://admin.course37.com/login?next=/rupok-panel"),
            Nav::Allow
        );
        assert_eq!(a("about:blank"), Nav::Allow);
        assert_eq!(a("about:srcdoc"), Nav::Allow);
        // Other sites go to the browser.
        assert_eq!(a("https://course37.com/pricing"), Nav::External);
        assert_eq!(a("https://www.youtube.com/watch?v=x"), Nav::External);
        assert_eq!(a("http://admin.course37.com/rupok-panel"), Nav::External);
        assert_eq!(a("https://admin.course37.com.evil.com/"), Nav::External);
        // Never: the app itself, local servers and non-web schemes.
        for never in [
            "tauri://localhost/board/",
            "tauri://localhost",
            "http://tauri.localhost/board/",
            "https://tauri.localhost/",
            "http://ipc.localhost/partner_send",
            "http://asset.localhost/x",
            "https://x.tauri.localhost/",
            "http://localhost:3737/board/",
            "http://localhost:3132/rupok-panel",
            "http://127.0.0.1:3737/board/",
            "http://[::1]:3737/",
            "http://0.0.0.0:3737/",
            "ipc://localhost/x",
            "asset://localhost/x",
            "file:///etc/passwd",
            "data:text/html,<p>x</p>",
            "javascript:alert(1)",
            "blob:https://admin.course37.com/1234",
            "about:config",
            "https://user:pw@admin.course37.com/",
            "mailto:a@b.c",
            "garbage",
        ] {
            assert_eq!(a(never), Nav::Block, "{never}");
        }
        assert_eq!(allowed_in("nobody", PANEL, false), Nav::Block);
    }

    #[test]
    fn external_links() {
        assert!(external_ok("https://course37.com/help"));
        assert!(external_ok("http://example.com/"));
        assert!(!external_ok("http://localhost:3737/"));
        assert!(!external_ok("http://tauri.localhost/"));
        assert!(!external_ok("file:///tmp/x"));
        assert!(!external_ok("javascript:alert(1)"));
    }

    #[test]
    fn size_caps() {
        assert!(send_size_ok(MAX_SEND));
        assert!(!send_size_ok(MAX_SEND + 1));
        assert!(deliver_size_ok(MAX_DELIVER));
        assert!(!deliver_size_ok(MAX_DELIVER + 1));
        assert_eq!(MAX_SEND, 262_144);
    }

    #[test]
    fn rate_window() {
        let mut r = RateWindow::default();
        for i in 0..3 {
            assert!(r.allow(5000 + i, 3));
        }
        assert!(!r.allow(5100, 3));
        assert!(!r.allow(5999, 3));
        assert!(r.allow(6000, 3));
    }

    #[test]
    fn deliver_script_is_one_safe_call() {
        let s = deliver_script("{\"type\":\"page.changed\",\"t\":\"a\u{2028}b\u{2029}\"}");
        assert!(s.starts_with("window.rupokPartnerHost&&window.rupokPartnerHost.__deliver({"));
        assert!(s.ends_with("})"));
        assert!(!s.contains('\u{2028}') && !s.contains('\u{2029}'));
        assert!(s.contains("a\\u2028b\\u2029"));
    }

    #[test]
    fn init_script_guards() {
        let p = partner("course37").unwrap();
        let s = init_script(&p.panel_origins(false), p.path);
        // Only on the panel's own origin(s) and path, only in the top frame.
        assert!(s.contains(
            r#"var ORIGINS = ["https://admin.course37.com"], PATH = "/rupok-panel", MAX = 262144"#
        ));
        assert!(s.contains("if (window.top !== window) return;"));
        assert!(s.contains("ORIGINS.indexOf(location.origin) < 0) return;"));
        assert!(s.contains(r#"here === PATH || here.indexOf(PATH + "/") === 0"#));
        // The host object: frozen, not writable, not configurable.
        assert!(s.contains("Object.freeze(host)"));
        assert!(s.contains("writable: false, configurable: false"));
        // The one command, and the size cap before it.
        assert!(s.contains(r#"invoke("partner_send", { message: JSON.parse(text) })"#));
        assert!(s.contains("bytes(text) > MAX"));
        // Messages wait for the first listener, a bounded queue.
        assert!(s.contains("QMAX = 200"));
        assert!(s.contains("listeners.length === 1 && queue.length"));
        assert!(!s.contains("__ORIGINS__") && !s.contains("__PATH__") && !s.contains("__MAX__"));
        assert_eq!(js_string("a\"b\\c</"), r#""a\"b\\c\u003c/""#);
        let dev = init_script(&p.panel_origins(true), p.path);
        assert!(dev.contains(r#"["https://admin.course37.com","http://localhost:3132"]"#));
    }
}
