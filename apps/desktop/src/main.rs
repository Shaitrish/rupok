// No console window behind the app in Windows release builds.
#![cfg_attr(all(not(debug_assertions), windows), windows_subsystem = "windows")]

fn main() -> std::process::ExitCode {
    #[cfg(feature = "app")]
    {
        // `rupok-desktop mcp --live`: the AI bridge for Claude Desktop, Codex…
        // (bridge.rs). Before Tauri, so no window opens.
        let args: Vec<std::ffi::OsString> = std::env::args_os().collect();
        if rupok_desktop_lib::bridge::is_bridge_call(&args) {
            return rupok_desktop_lib::bridge::run(args);
        }
        rupok_desktop_lib::run();
        std::process::ExitCode::SUCCESS
    }

    #[cfg(not(feature = "app"))]
    {
        eprintln!(
            "rupok-desktop was built without the `app` feature.\n\
             Run it with `bun run dev` in apps/desktop (see apps/desktop/README.md)."
        );
        std::process::exit(2);
    }
}
