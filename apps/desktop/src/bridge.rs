//! Rupok's AI bridge, built into the desktop app.
//!
//! A teacher's AI app (Claude Desktop, Claude Code, Codex…) starts
//! `rupok-desktop mcp --live` from the app's own install folder: the same MCP
//! server as the `rupok` command line (`rupok_cli`), so the teacher needs no
//! separate install. `main` checks [`is_bridge_call`] before Tauri starts, so
//! no window opens and the single-instance plugin never sees the call.
//!
//! The board's Connect AI panel asks for [`bridge_exe`] (command
//! `bridge_path`) to show the exact command for this computer
//! (docs/connect-your-ai.md).

use std::ffi::OsString;
use std::path::PathBuf;

/// True when the app was started as the AI bridge: `rupok-desktop mcp …`.
/// Only the exact word `mcp` counts, so a lesson file the operating system
/// hands over (a path, usually ending in `.rpk`) never matches.
pub fn is_bridge_call(args: &[OsString]) -> bool {
    args.get(1).is_some_and(|a| a == "mcp")
}

/// The program an AI app should start for the bridge: this executable, or
/// for an AppImage the AppImage file itself (`$APPIMAGE`), since the running
/// executable sits in a temporary mount that is gone after the app exits.
pub fn bridge_exe(current: Option<PathBuf>, appimage: Option<OsString>) -> Option<PathBuf> {
    appimage
        .filter(|a| !a.is_empty())
        .map(PathBuf::from)
        .or(current)
}

/// The exact path of the bridge program on this computer, for the Connect
/// AI panel. (Defined here, not re-exported: `generate_handler!` needs the
/// command's own module path.)
#[cfg(feature = "app")]
#[tauri::command]
pub fn bridge_path() -> Result<String, String> {
    bridge_exe(std::env::current_exe().ok(), std::env::var_os("APPIMAGE"))
        .map(|p| p.display().to_string())
        .ok_or_else(|| "could not find the Rupok program".into())
}

/// Run the bridge (`rupok mcp …`) with these arguments and exit.
#[cfg(feature = "app")]
pub fn run(args: Vec<OsString>) -> std::process::ExitCode {
    let mut argv = vec![OsString::from("rupok")];
    argv.extend(args.into_iter().skip(1));
    rupok_cli::cli::main_from(argv)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(a: &[&str]) -> Vec<OsString> {
        a.iter().map(OsString::from).collect()
    }

    #[test]
    fn only_the_mcp_word_starts_the_bridge() {
        assert!(is_bridge_call(&args(&["rupok-desktop", "mcp", "--live"])));
        assert!(is_bridge_call(&args(&["rupok-desktop.exe", "mcp"])));
        assert!(!is_bridge_call(&args(&["rupok-desktop"])));
        assert!(!is_bridge_call(&args(&[
            "rupok-desktop",
            "C:\\Lessons\\mcp.rpk"
        ])));
        assert!(!is_bridge_call(&args(&["rupok-desktop", "MCP"])));
        assert!(!is_bridge_call(&args(&[
            "rupok-desktop",
            "lesson.rpk",
            "mcp"
        ])));
    }

    #[test]
    fn appimage_wins_over_the_mounted_executable() {
        let exe = Some(PathBuf::from("/tmp/.mount_Rupok/usr/bin/rupok-desktop"));
        assert_eq!(
            bridge_exe(exe.clone(), Some(OsString::from("/home/t/Rupok.AppImage"))),
            Some(PathBuf::from("/home/t/Rupok.AppImage"))
        );
        assert_eq!(bridge_exe(exe.clone(), Some(OsString::new())), exe);
        assert_eq!(bridge_exe(exe.clone(), None), exe);
        assert_eq!(bridge_exe(None, None), None);
    }
}
