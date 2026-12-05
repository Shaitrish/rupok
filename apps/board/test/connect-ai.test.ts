// Unit tests for the Connect AI setup (src/connectAi.ts): the manual steps,
// the config snippets and the "Copy setup prompt" text, per AI app and per
// system. Run: node --test apps/board/test/   (Node 23.6+ strips the types)

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  APP_PATHS, BRIDGE_SINCE, CLAUDE_DESKTOP_CONFIG, CLIENTS, CODEX_CONFIG, DOWNLOAD_PAGE, RELEASES_URL, bridgeArgs, bridgeProgram,
  claudeCodeCommand, claudeDesktopJson, codexCommand, codexToml, detectOs, originAllowedByDefault, pairMessage, quote,
  setupPrompt, setupSteps,
} from "../src/connectAi.ts";
import type { AiClient, Os, SetupContext } from "../src/connectAi.ts";

const WIN_EXE = "C:\\Users\\Rahim Uddin\\AppData\\Local\\Rupok\\rupok-desktop.exe";
const MAC_EXE = "/Applications/Rupok.app/Contents/MacOS/rupok-desktop";
const OSES: Os[] = ["windows", "mac", "linux"];
const ALL: AiClient[] = CLIENTS.map((c) => c.id);

test("the system is read from the user agent", () => {
  assert.equal(detectOs("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/142.0"), "windows");
  assert.equal(detectOs("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15"), "mac");
  assert.equal(detectOs("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"), "linux");
  assert.equal(detectOs("", "Win32"), "windows");
});

test("the bridge accepts rupok.app, local and desktop boards; a self-hosted board gets --live-origin", () => {
  for (const o of ["https://rupok.app", "http://127.0.0.1:3737", "http://localhost", "tauri://localhost", "http://tauri.localhost"]) {
    assert.ok(originAllowedByDefault(o), o);
    assert.deepEqual(bridgeArgs(o), ["mcp", "--live"]);
  }
  assert.equal(originAllowedByDefault("https://evil.example"), false);
  assert.equal(originAllowedByDefault("http://localhost.evil.example"), false);
  assert.deepEqual(bridgeArgs("https://board.school.example/"), ["mcp", "--live", "--live-origin", "https://board.school.example"]);
  assert.deepEqual(bridgeArgs(null), ["mcp", "--live"]);
  assert.deepEqual(bridgeArgs("null"), ["mcp", "--live"]); // file:// pages
});

test("the desktop app's own path is used as it is; otherwise the usual install path", () => {
  assert.deepEqual(bridgeProgram({ os: "windows", exePath: WIN_EXE }, "json"), { path: WIN_EXE, exact: true });
  assert.equal(bridgeProgram({ os: "windows" }, "shell").path, "$env:LOCALAPPDATA\\Rupok\\rupok-desktop.exe");
  assert.match(bridgeProgram({ os: "windows" }, "json").path, /YOUR-NAME/);
  assert.equal(bridgeProgram({ os: "mac" }, "json").path, MAC_EXE);
  assert.equal(bridgeProgram({ os: "linux" }, "shell").path, "/usr/bin/rupok-desktop");
});

test("Claude Desktop config is valid JSON with the path escaped", () => {
  const json = claudeDesktopJson(WIN_EXE, ["mcp", "--live"]);
  const parsed = JSON.parse(json);
  assert.deepEqual(parsed, { mcpServers: { rupok: { command: WIN_EXE, args: ["mcp", "--live"] } } });
  assert.ok(json.includes("C:\\\\Users\\\\Rahim Uddin"), "backslashes are doubled in the file");
});

test("terminal commands quote the path for each system", () => {
  assert.equal(
    claudeCodeCommand(WIN_EXE, ["mcp", "--live"], "windows"),
    `claude mcp add --scope user rupok -- "${WIN_EXE}" mcp --live`,
  );
  assert.equal(codexCommand(MAC_EXE, ["mcp", "--live"], "mac"), `codex mcp add rupok -- ${MAC_EXE} mcp --live`);
  assert.equal(quote("/home/t/My Apps/Rupok.AppImage", "linux"), "'/home/t/My Apps/Rupok.AppImage'");
  assert.equal(quote("/home/t/it's/Rupok", "linux"), `'/home/t/it'\\''s/Rupok'`);
});

test("the Codex table keeps Windows backslashes literal", () => {
  assert.equal(codexToml(WIN_EXE, ["mcp", "--live"]), `[mcp_servers.rupok]\ncommand = '${WIN_EXE}'\nargs = ["mcp", "--live"]`);
  assert.match(codexToml("/x/it's", ["mcp"]), /^\[mcp_servers\.rupok\]\ncommand = "\/x\/it's"/);
});

test("manual steps: at most 3, an install step only in the browser, and a restart last", () => {
  for (const client of ALL) for (const os of OSES) for (const where of ["desktop", "browser"] as const) {
    const ctx: SetupContext = { client, os, where, exePath: where === "desktop" ? (os === "windows" ? WIN_EXE : MAC_EXE) : null, origin: "https://rupok.app" };
    const steps = setupSteps(ctx);
    assert.ok(steps.length >= 2 && steps.length <= 3, `${client}/${os}/${where}: ${steps.length} steps`);
    assert.equal(steps[0].link?.href === DOWNLOAD_PAGE, where === "browser", `${client}/${os}/${where}: install step`);
    assert.match(steps[steps.length - 1].text, /again|Restart/);
    const copy = steps.find((s) => s.copy)!.copy!;
    assert.ok(copy.includes("mcp --live") || copy.includes('"--live"'), copy);
  }
});

test("manual steps for the Windows desktop app give the exact command", () => {
  const [add, restart] = setupSteps({ client: "claude-code", os: "windows", where: "desktop", exePath: WIN_EXE });
  assert.equal(add.copy, `claude mcp add --scope user rupok -- "${WIN_EXE}" mcp --live`);
  assert.match(restart.text, /\/exit/);
  const [cfg] = setupSteps({ client: "claude-desktop", os: "windows", where: "desktop", exePath: WIN_EXE });
  assert.equal(JSON.parse(cfg.copy!).mcpServers.rupok.command, WIN_EXE);
  assert.equal(cfg.note, undefined);
});

test("browser on Windows: PowerShell expands the user folder; the JSON says what to change", () => {
  const [, add] = setupSteps({ client: "codex", os: "windows", where: "browser" });
  assert.equal(add.copy, `codex mcp add rupok -- "$env:LOCALAPPDATA\\Rupok\\rupok-desktop.exe" mcp --live`);
  const [, cfg] = setupSteps({ client: "claude-desktop", os: "windows", where: "browser" });
  assert.match(cfg.note!, /YOUR-NAME/);
});

test("the setup prompt carries the safety rules for every app and system", () => {
  for (const client of ALL) for (const os of OSES) for (const where of ["desktop", "browser"] as const) {
    const p = setupPrompt({ client, os, where, exePath: where === "desktop" ? WIN_EXE : null, origin: "https://rupok.app" });
    assert.match(p, /show me exactly what you will change and wait for my OK/);
    assert.match(p, /only the "rupok" entry/);
    assert.match(p, /backup/);
    assert.match(p, /Never ask me for passwords, API keys or tokens/);
    assert.match(p, /connect_board/);
    assert.match(p, /get_board_status/);
    assert.match(p, /point_at/);
    assert.match(p, /mcp --no-live/);
    assert.ok(!/undefined|null/.test(p), `${client}/${os}/${where}: no missing values`);
  }
});

test("prompt: the desktop app's exact path, no install step", () => {
  const p = setupPrompt({ client: "claude-desktop", os: "windows", where: "desktop", exePath: WIN_EXE, origin: "tauri://localhost" });
  assert.ok(p.includes(`  ${WIN_EXE}`));
  assert.ok(p.includes(CLAUDE_DESKTOP_CONFIG.windows));
  assert.ok(p.includes("Microsoft Store"));
  assert.ok(!p.includes(CLAUDE_DESKTOP_CONFIG.mac), "only this computer's config path");
  assert.ok(!p.includes(RELEASES_URL), "nothing to download");
  assert.match(p, /Operating system: Windows\./);
  assert.match(p, /capture its output/);
});

test("prompt: in the browser, find or install the app, for every system", () => {
  const p = setupPrompt({ client: "codex", os: "mac", where: "browser", origin: "https://rupok.app" });
  for (const os of OSES) assert.ok(p.includes(APP_PATHS[os][0]), os);
  assert.ok(p.includes(`version ${BRIDGE_SINCE} or newer`));
  assert.ok(p.includes(DOWNLOAD_PAGE) && p.includes(RELEASES_URL));
  assert.ok(p.includes("x64-setup.exe") && p.includes(".dmg"));
  assert.ok(p.includes(CODEX_CONFIG.windows) && p.includes(CODEX_CONFIG.mac));
  assert.ok(p.includes("codex mcp add rupok --"));
  assert.match(p, /probably macOS \(check it first\)/);
  assert.ok(p.indexOf("- macOS:") < p.indexOf("- Windows:"), "this computer's system first");
});

test("prompt: per app config", () => {
  const cc = setupPrompt({ client: "claude-code", os: "linux", where: "browser" });
  assert.ok(cc.includes("claude mcp add --scope user rupok --"));
  assert.ok(cc.includes("Do not edit ~/.claude.json by hand"));
  assert.match(cc, /type \/exit/);
  const cd = setupPrompt({ client: "claude-desktop", os: "mac", where: "browser" });
  assert.ok(cd.includes(`"mcpServers"`) && cd.includes(CLAUDE_DESKTOP_CONFIG.mac));
  assert.match(cd, /Closing the window is not enough/);
  const other = setupPrompt({ client: "other", os: "linux", where: "browser" });
  assert.match(other, /local MCP server \(transport: stdio\) named "rupok"/);
});

test("prompt: the code on the board right now, and a self-hosted board's origin", () => {
  const p = setupPrompt({
    client: "claude-desktop", os: "windows", where: "browser", origin: "https://board.school.example",
    code: "482913", codeAgent: "Claude Desktop", port: 47374,
  });
  assert.ok(p.includes("Right now it shows 482 913 (for Claude Desktop, port 47374)"));
  assert.ok(p.includes(pairMessage("482913")));
  assert.ok(p.includes(`"--live-origin", "https://board.school.example"`));
  assert.ok(p.includes("at https://board.school.example"));
  const none = setupPrompt({ client: "codex", os: "windows", where: "browser" });
  assert.ok(none.includes("Ask me to read it to you."));
  assert.ok(none.includes("code ___ ___"));
});
