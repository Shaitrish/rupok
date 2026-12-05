// Connect AI setup: what a teacher (or their AI) must do so Claude Desktop,
// Claude Code, Codex or another MCP app can reach this board. Pure functions,
// no DOM and no Solid, so the unit tests run in Node (test/connect-ai.test.ts).
//
// The bridge is `rupok mcp --live`: an MCP server on stdio that also opens a
// loopback WebSocket the board connects to (live.ts). The desktop app carries
// it: `rupok-desktop mcp --live` (apps/desktop/src/bridge.rs), so nobody has
// to install a separate `rupok` command. Teacher guide: docs/connect-your-ai.md.

import { ASSET_SUFFIX, RELEASES_URL } from "../site/icons.mjs";

export type AiClient = "claude-desktop" | "claude-code" | "codex" | "other";
/** Where Rupok runs: the desktop app, or a web browser. */
export type Where = "desktop" | "browser";
export type Os = "windows" | "mac" | "linux";

export const CLIENTS: { id: AiClient; label: string }[] = [
  { id: "claude-desktop", label: "Claude Desktop" },
  { id: "claude-code", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  { id: "other", label: "Other" },
];

export const clientLabel = (c: AiClient) => (c === "other" ? "your AI app" : CLIENTS.find((x) => x.id === c)!.label);

export const DOWNLOAD_PAGE = "https://rupok.app/download/";
export const GUIDE_URL = "https://github.com/Shaitrish/rupok/blob/main/docs/connect-your-ai.md";
export { RELEASES_URL };
/** The first desktop app version with the built-in bridge (`rupok-desktop mcp`). */
export const BRIDGE_SINCE = "0.2.7";
/** The board origin `rupok mcp` accepts without `--live-origin` (rupok-live/src/protocol.rs). */
export const HOSTED_ORIGIN = "https://rupok.app";

export const OS_LABEL: Record<Os, string> = { windows: "Windows", mac: "macOS", linux: "Linux" };

/** The computer's system, from the user agent (the desktop app's web view reports it too). */
export function detectOs(ua: string, platform = ""): Os {
  const s = `${platform} ${ua}`.toLowerCase();
  if (/\bwin(dows|32|64)?\b/.test(s)) return "windows"; // not "darwin"
  if (s.includes("mac") || s.includes("iphone") || s.includes("ipad")) return "mac";
  return "linux";
}

/** Where the desktop app's bridge program is after a normal install. */
export const APP_PATHS: Record<Os, string[]> = {
  windows: ["%LOCALAPPDATA%\\Rupok\\rupok-desktop.exe", "C:\\Program Files\\Rupok\\rupok-desktop.exe"],
  mac: ["/Applications/Rupok.app/Contents/MacOS/rupok-desktop", "~/Applications/Rupok.app/Contents/MacOS/rupok-desktop"],
  linux: ["/usr/bin/rupok-desktop", "the Rupok AppImage file, wherever it was saved"],
};

/** The installer file, by the end of its name in a GitHub release. */
export const INSTALLER: Record<Os, string> = {
  windows: ASSET_SUFFIX.exe,
  mac: ASSET_SUFFIX.dmg,
  linux: `${ASSET_SUFFIX.deb} or ${ASSET_SUFFIX.appimage}`,
};

export const CLAUDE_DESKTOP_CONFIG: Record<Os, string> = {
  windows: "%APPDATA%\\Claude\\claude_desktop_config.json",
  mac: "~/Library/Application Support/Claude/claude_desktop_config.json",
  linux: "~/.config/Claude/claude_desktop_config.json",
};
/** Claude Desktop from the Microsoft Store keeps its config in the app's own folder. */
export const CLAUDE_DESKTOP_STORE_CONFIG = "%LOCALAPPDATA%\\Packages\\Claude_*\\LocalCache\\Roaming\\Claude\\claude_desktop_config.json";

export const CODEX_CONFIG: Record<Os, string> = {
  windows: "%USERPROFILE%\\.codex\\config.toml",
  mac: "~/.codex/config.toml",
  linux: "~/.codex/config.toml",
};

/** Mirrors `origin_allowed` in crates/rupok-live/src/protocol.rs (without `--live-origin`). */
export function originAllowedByDefault(origin: string): boolean {
  const o = origin.trim().toLowerCase();
  if ([HOSTED_ORIGIN, "tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"].includes(o)) return true;
  return /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/.test(o);
}

/** Arguments for the bridge. A self-hosted board (another https origin) is
 * added with `--live-origin`, or the bridge refuses it. */
export function bridgeArgs(origin?: string | null): string[] {
  const args = ["mcp", "--live"];
  if (origin && /^https?:\/\//i.test(origin) && !originAllowedByDefault(origin)) args.push("--live-origin", origin.replace(/\/+$/, ""));
  return args;
}

export interface SetupContext {
  client: AiClient;
  where: Where;
  os: Os;
  /** The desktop app's own program (command `bridge_path`): exact, no guessing. */
  exePath?: string | null;
  /** This page's origin (`location.origin`). */
  origin?: string | null;
  /** A pairing code the board shows right now, from a bridge that is already running. */
  code?: string | null;
  /** That bridge's name ("Claude Desktop") and port. */
  codeAgent?: string | null;
  port?: number | null;
}

/** How the bridge program is written in a config or a command. */
type Syntax = "json" | "shell";

/** The bridge program to put in a config file or a terminal command, and
 * whether it is the exact path (the desktop app told us) or the usual one. */
export function bridgeProgram(ctx: Pick<SetupContext, "exePath" | "os">, syntax: Syntax): { path: string; exact: boolean } {
  if (ctx.exePath) return { path: ctx.exePath, exact: true };
  if (ctx.os === "windows") {
    // PowerShell (the Windows terminal) expands this inside double quotes;
    // a JSON file does not, so it needs the real user folder.
    return { path: syntax === "shell" ? "$env:LOCALAPPDATA\\Rupok\\rupok-desktop.exe" : "C:\\Users\\YOUR-NAME\\AppData\\Local\\Rupok\\rupok-desktop.exe", exact: false };
  }
  return { path: APP_PATHS[ctx.os][0], exact: false };
}

/** Quote a program path for the terminal of this system. */
export function quote(path: string, os: Os): string {
  if (os === "windows") return `"${path}"`;
  return /^[\w./~-]+$/.test(path) ? path : `'${path.replace(/'/g, `'\\''`)}'`;
}

export const pairMessage = (code?: string | null) =>
  `Connect to my Rupok board, code ${code ? fmtCode(code) : "___ ___"}, then say hello on the board.`;
export const fmtCode = (c: string) => (c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c);

export function claudeDesktopJson(path: string, args: string[]): string {
  return JSON.stringify({ mcpServers: { rupok: { command: path, args } } }, null, 2);
}

export function claudeCodeCommand(path: string, args: string[], os: Os): string {
  return `claude mcp add --scope user rupok -- ${quote(path, os)} ${args.join(" ")}`;
}

export function codexCommand(path: string, args: string[], os: Os): string {
  return `codex mcp add rupok -- ${quote(path, os)} ${args.join(" ")}`;
}

/** The Codex config table (TOML). A literal string keeps Windows backslashes as they are. */
export function codexToml(path: string, args: string[]): string {
  const cmd = path.includes("'") ? JSON.stringify(path) : `'${path}'`;
  return `[mcp_servers.rupok]\ncommand = ${cmd}\nargs = [${args.map((a) => JSON.stringify(a)).join(", ")}]`;
}

/** One numbered step in the panel. */
export interface Step {
  text: string;
  /** Something to copy (a command or a config), shown under the text. */
  copy?: string;
  /** Show `copy` as a multi-line block (a config) rather than one line. */
  block?: boolean;
  /** A note under the step (a file path, a placeholder to change). */
  note?: string;
  link?: { href: string; label: string };
}

const RESTART: Record<AiClient, Record<Os, string>> = {
  "claude-desktop": {
    windows: "Quit Claude completely (right-click its icon by the clock, then Quit) and open it again.",
    mac: "Quit Claude completely (Claude menu, then Quit, or ⌘Q) and open it again.",
    linux: "Quit Claude completely and open it again.",
  },
  "claude-code": { windows: "Start Claude Code again: type /exit, then claude.", mac: "Start Claude Code again: type /exit, then claude.", linux: "Start Claude Code again: type /exit, then claude." },
  codex: { windows: "Quit Codex and start it again.", mac: "Quit Codex and start it again.", linux: "Quit Codex and start it again." },
  other: { windows: "Restart your AI app.", mac: "Restart your AI app.", linux: "Restart your AI app." },
};

/** The 1–3 steps to do by hand, for this AI and this computer. */
export function setupSteps(ctx: SetupContext): Step[] {
  const args = bridgeArgs(ctx.origin);
  const steps: Step[] = [];
  if (ctx.where === "browser") {
    steps.push({
      text: "Install the Rupok desktop app once. It carries the AI bridge, even if you teach in the browser.",
      link: { href: DOWNLOAD_PAGE, label: "Download Rupok" },
    });
  }
  const shell = bridgeProgram(ctx, "shell");
  const json = bridgeProgram(ctx, "json");
  const terminal = ctx.os === "windows" ? "Open PowerShell (Start menu, type PowerShell) and run:" : "Open Terminal and run:";
  switch (ctx.client) {
    case "claude-desktop":
      steps.push({
        text: "In Claude: Settings → Developer → Edit Config. Paste this into the file and save. If it already has \"mcpServers\", add only the \"rupok\" part.",
        copy: claudeDesktopJson(json.path, args),
        block: true,
        note: json.exact ? undefined : ctx.os === "windows" ? "Change YOUR-NAME to your Windows user name, or use Copy setup prompt." : undefined,
      });
      break;
    case "claude-code":
      steps.push({ text: terminal, copy: claudeCodeCommand(shell.path, args, ctx.os) });
      break;
    case "codex":
      steps.push({ text: terminal, copy: codexCommand(shell.path, args, ctx.os) });
      break;
    case "other":
      steps.push({
        text: "In your AI app, add a local MCP server (type: stdio) named rupok with this command:",
        copy: `${quote(json.path, ctx.os)} ${args.join(" ")}`,
        note: json.exact ? undefined : ctx.os === "windows" ? "Change YOUR-NAME to your Windows user name." : undefined,
      });
      break;
  }
  steps.push({ text: RESTART[ctx.client][ctx.os] });
  return steps;
}

// ------------------------------------------------------------ the prompt

const INIT_LINE = '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"rupok-setup-check","version":"1"}}}';

function findBridge(ctx: SetupContext): string[] {
  if (ctx.exePath) {
    return [
      "Step 1. Check Rupok's AI bridge",
      "The bridge is built into the Rupok app I have open. Its program is:",
      `  ${ctx.exePath}`,
      "Confirm that file exists.",
    ];
  }
  const where = (os: Os) => APP_PATHS[os].join(", or ");
  const version: Record<Os, string> = {
    windows: `(Get-Item "<path>").VersionInfo.ProductVersion`,
    mac: "defaults read /Applications/Rupok.app/Contents/Info CFBundleShortVersionString",
    linux: "dpkg -s rupok (Version line), or the AppImage file name",
  };
  const order: Os[] = [ctx.os, ...(["windows", "mac", "linux"] as Os[]).filter((o) => o !== ctx.os)];
  return [
    "Step 1. Find Rupok's AI bridge",
    `The bridge is built into the Rupok desktop app (version ${BRIDGE_SINCE} or newer), even though I use Rupok in the browser. Look for its program:`,
    ...order.map((o) => `- ${OS_LABEL[o]}: ${where(o)}`),
    "A `rupok` command on the PATH (from `cargo install`) works the same way: use its full path.",
    `Check the app's version (${order.map((o) => `${OS_LABEL[o]}: ${version[o]}`).join("; ")}).`,
    `If the app is missing or older than ${BRIDGE_SINCE}, ask me to install or update it from ${DOWNLOAD_PAGE} and wait until I say it is done. If I ask you to, download the installer for this computer yourself, only from ${RELEASES_URL} (${order.map((o) => `${OS_LABEL[o]}: the file ending in ${INSTALLER[o]}`).join("; ")}), and open it for me.`,
  ];
}

function addToClient(ctx: SetupContext, args: string[]): string[] {
  const a = args.map((x) => JSON.stringify(x)).join(", ");
  const argLine = args.join(" ");
  const store = ctx.os === "windows" || !ctx.exePath;
  switch (ctx.client) {
    case "claude-desktop":
      return [
        "Step 2. Add Rupok to Claude Desktop",
        "The config file is:",
        ...(ctx.exePath ? [ctx.os] : (["windows", "mac", "linux"] as Os[])).map((o) => `- ${OS_LABEL[o]}: ${CLAUDE_DESKTOP_CONFIG[o]}`),
        ...(store ? [`If Claude came from the Microsoft Store, it may be ${CLAUDE_DESKTOP_STORE_CONFIG} instead. Use the file that exists: it is the one Claude → Settings → Developer → Edit Config opens.`] : []),
        `Inside its "mcpServers" object (create the object, or the file, if it is missing), set only this entry:`,
        `  "rupok": { "command": "<the full path from step 1>", "args": [${a}] }`,
        "Use the full path (Claude Desktop does not read PATH). In JSON, write every backslash twice. Check that the file is still valid JSON afterwards.",
      ];
    case "claude-code":
      return [
        "Step 2. Add Rupok to Claude Code",
        "Run (quote the path):",
        `  claude mcp add --scope user rupok -- "<the full path from step 1>" ${argLine}`,
        "If `claude mcp get rupok` already shows a rupok entry, show it to me and ask before replacing it (claude mcp remove rupok --scope user, then add). Do not edit ~/.claude.json by hand.",
      ];
    case "codex":
      return [
        "Step 2. Add Rupok to Codex",
        "Run (quote the path):",
        `  codex mcp add rupok -- "<the full path from step 1>" ${argLine}`,
        `If that command does not exist, edit the Codex config instead ($CODEX_HOME/config.toml if CODEX_HOME is set; else ${(ctx.exePath ? [ctx.os] : (["windows", "mac", "linux"] as Os[])).map((o) => `${OS_LABEL[o]}: ${CODEX_CONFIG[o]}`).join("; ")}) and add or replace only this table:`,
        ...codexToml("<the full path from step 1>", args).split("\n").map((l) => `  ${l}`),
      ];
    case "other":
      return [
        "Step 2. Add Rupok to your MCP settings",
        `Add a local MCP server (transport: stdio) named "rupok" to the MCP settings of the app you are running in: command = the full path from step 1, arguments = ${argLine}. Tell me which file you changed.`,
      ];
  }
}

const RESTART_PROMPT: Record<AiClient, string> = {
  "claude-desktop": "New MCP servers load when Claude Desktop starts. Tell me to quit Claude Desktop completely and open it again (Windows: right-click the Claude icon by the clock, then Quit; macOS: ⌘Q). Closing the window is not enough.",
  "claude-code": "New MCP servers load when Claude Code starts. Tell me to type /exit and start `claude` again.",
  codex: "New MCP servers load when Codex starts. Tell me to quit Codex and start it again.",
  other: "Tell me how to restart this app so it loads the new MCP server.",
};

/** One self-contained prompt that makes the teacher's AI do the whole setup
 * itself, safely: find or install the bridge, add it to its own config,
 * restart, pair with the code on the board and say hello. */
export function setupPrompt(ctx: SetupContext): string {
  const args = bridgeArgs(ctx.origin);
  const name = ctx.client === "other" ? "your AI app" : clientLabel(ctx.client);
  const where = ctx.where === "desktop" ? "in the Rupok desktop app" : `in my web browser, at ${ctx.origin || HOSTED_ORIGIN}`;
  const os = ctx.exePath ? OS_LABEL[ctx.os] : `probably ${OS_LABEL[ctx.os]} (check it first)`;
  const code = ctx.code
    ? `Right now it shows ${fmtCode(ctx.code)}${ctx.codeAgent ? ` (for ${ctx.codeAgent}${ctx.port ? `, port ${ctx.port}` : ""})` : ""}. Try that first. It changes whenever the bridge restarts, so if it is refused, ask me to read the code on my board again.`
    : "Ask me to read it to you.";
  const lines = [
    `Please set up Rupok's AI bridge on this computer, so you (${name}) can see and edit my Rupok whiteboard live. I am a teacher, not a programmer: tell me what you are doing in short, plain sentences.`,
    "",
    "Ground rules",
    "- Before you change any file or install anything, show me exactly what you will change and wait for my OK.",
    "- In the AI config file, add or update only the \"rupok\" entry. Keep everything else exactly as it is: read the file, merge your change in, write it back. Save a backup copy first (same name + \".backup\").",
    "- Never ask me for passwords, API keys or tokens, and never write a secret into any file.",
    "- Download only from rupok.app or github.com/Shaitrish/rupok.",
    "- If a step fails, stop and tell me in plain words what went wrong. No risky workarounds.",
    "",
    "About this computer",
    `- Rupok is open ${where}.`,
    `- Operating system: ${os}.`,
    `- My AI app: ${ctx.client === "other" ? "the one you are running in" : name}.`,
    "",
    ...findBridge(ctx),
    "Test it (this changes nothing): start the program with the arguments `mcp --no-live`, write this one line to its standard input, then close the input:",
    `  ${INIT_LINE}`,
    "It must print one JSON line containing \"serverInfo\" and exit. If a Rupok window opens instead, the app is too old: ask me to update it.",
    ...(ctx.os === "windows" ? ["On Windows the app has no console window, so capture its output, e.g. in PowerShell: $out = '<that line>' | & \"<path>\" mcp --no-live; $out"] : []),
    "",
    ...addToClient(ctx, args),
    "",
    `Step 3. Restart ${name}`,
    RESTART_PROMPT[ctx.client],
    `Before I restart, give me this sentence to paste into the new chat: "${pairMessage(ctx.code)}"`,
    "",
    "Step 4. Connect to my board (after the restart)",
    `My board's Connect AI panel shows a 6-digit code once the bridge is running. ${code}`,
    "Call the Rupok tool connect_board with the code.",
    "",
    "Step 5. Check that it works",
    `Call get_board_status (it only reads). Then call point_at with x 960, y 540, label "Hello from ${ctx.client === "other" ? "your AI" : name}!" (a pointer for a few seconds: nothing is changed or saved). Then tell me: "Rupok is connected. Try: make a 5-question quiz from this page."`,
    "",
    `If you get stuck, the teacher's guide is ${GUIDE_URL}`,
  ];
  return lines.join("\n");
}
