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

/// `claude_desktop_config.json` with Rupok's bridge set in `mcpServers.rupok`;
/// everything else in the file stays as it was.
#[cfg(any(feature = "app", test))]
pub fn with_rupok(existing: &str, exe: &str, args: &[String]) -> Result<String, String> {
    let mut v: serde_json::Value = if existing.trim().is_empty() {
        serde_json::json!({})
    } else {
        serde_json::from_str(existing)
            .map_err(|e| format!("Claude's config file is not valid JSON ({e}); fix it in Claude → Settings → Developer → Edit Config"))?
    };
    let root = v
        .as_object_mut()
        .ok_or("Claude's config file is not a JSON object")?;
    let servers = root
        .entry("mcpServers")
        .or_insert_with(|| serde_json::json!({}));
    let servers = servers
        .as_object_mut()
        .ok_or("\"mcpServers\" in Claude's config file is not an object")?;
    servers.insert(
        "rupok".into(),
        serde_json::json!({ "command": exe, "args": args }),
    );
    serde_json::to_string_pretty(&v).map_err(|e| e.to_string())
}

/// Where Claude Desktop keeps its config on this computer (the Microsoft
/// Store app keeps it in its package folder), if Claude is installed.
#[cfg(feature = "app")]
fn claude_config() -> Option<PathBuf> {
    let env = |k: &str| std::env::var_os(k).map(PathBuf::from);
    let dir = if cfg!(windows) {
        let store = env("LOCALAPPDATA").and_then(|l| {
            std::fs::read_dir(l.join("Packages"))
                .ok()?
                .flatten()
                .find_map(|e| {
                    let d = e.path().join("LocalCache/Roaming/Claude");
                    (e.file_name().to_string_lossy().starts_with("Claude_") && d.is_dir())
                        .then_some(d)
                })
        });
        store.or_else(|| env("APPDATA").map(|a| a.join("Claude")))?
    } else if cfg!(target_os = "macos") {
        env("HOME")?.join("Library/Application Support/Claude")
    } else {
        env("XDG_CONFIG_HOME")
            .or_else(|| env("HOME").map(|h| h.join(".config")))?
            .join("Claude")
    };
    dir.is_dir().then(|| dir.join("claude_desktop_config.json"))
}

/// Add Rupok's bridge to Claude Desktop's config (the Connect AI panel's
/// one-click setup). Keeps a `.backup` copy of the old file. Returns the path.
#[cfg(feature = "app")]
#[tauri::command]
pub fn add_to_claude_desktop(args: Vec<String>) -> Result<String, String> {
    if args.first().map(String::as_str) != Some("mcp") {
        return Err("the bridge arguments must start with mcp".into());
    }
    let exe = bridge_path()?;
    let path = claude_config()
        .ok_or("Claude Desktop is not installed on this computer (or it has never been opened)")?;
    let old = std::fs::read_to_string(&path).unwrap_or_default();
    let new = with_rupok(&old, &exe, &args)?;
    if !old.is_empty() {
        let mut backup = path.clone().into_os_string();
        backup.push(".backup");
        std::fs::write(&backup, &old).map_err(|e| format!("could not save a backup: {e}"))?;
    }
    std::fs::write(&path, new).map_err(|e| format!("could not write {}: {e}", path.display()))?;
    Ok(path.display().to_string())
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

    #[test]
    fn claude_config_keeps_other_servers() {
        let args = vec!["mcp".to_string(), "--live".to_string()];
        let out = with_rupok(
            r#"{"mcpServers":{"other":{"command":"x"}},"theme":"dark"}"#,
            "/a/rupok-desktop",
            &args,
        )
        .unwrap();
        let v: serde_json::Value = serde_json::from_str(&out).unwrap();
        assert_eq!(v["mcpServers"]["other"]["command"], "x");
        assert_eq!(v["theme"], "dark");
        assert_eq!(v["mcpServers"]["rupok"]["command"], "/a/rupok-desktop");
        assert_eq!(v["mcpServers"]["rupok"]["args"][1], "--live");
        assert!(with_rupok("", "/a", &args).unwrap().contains("rupok"));
        assert!(with_rupok("{oops", "/a", &args).is_err());
    }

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
