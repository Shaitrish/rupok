# Connect your AI to Rupok

A guide for teachers. No programming needed.

Rupok can work with **your own AI**: Claude Desktop, Claude Code, Codex or
another AI app on your computer. Once connected, you can say *"make a
5-question quiz from this page"* or *"draw a clean diagram of my sketch"*, and
it appears on the board while you teach. Every change is one undo step
(Ctrl+Z).

Your AI runs on your computer with your own account. Rupok never sees your
account, your password or your chats. Only the lesson that is open goes
between the board and your AI.

## First, pick your AI

Click **AI** at the top right. The chat asks **Which AI do you want to use?**
and then shows only that one's setup:

| Choice | What you need | Where you chat |
|---|---|---|
| **API key** | A key from Anthropic (Claude), OpenAI or another service. Nothing to install; works in any browser. You pay per use on that account. | Inside Rupok |
| **Claude Desktop or another AI app** | The app, and the Rupok desktop app (it carries the AI bridge). Uses your subscription. | In that app |
| **Claude Code, Codex or Gemini CLI** | The Rupok desktop app. Uses your subscription. | Inside Rupok |

**API key:** pick the service, paste the key, pick a model, click **Start
chatting**. The key stays on this device and goes only to that service. A
Claude key you added for handwriting to text (Settings → AI) is used here too.
"Other (OpenAI-style)" takes any server that speaks the OpenAI chat API
(OpenRouter, Groq, Ollama or LM Studio on your computer): give its address
and the model name.

The line under the chat's title always says **which AI does what**: the chat,
live edits from an AI app, and handwriting to text. **Change AI…** in the
assistant menu brings the choice back.

The rest of this guide is the AI app way.

## What you need

| Word | What it means |
|---|---|
| **Your AI app** | The AI you already use: Claude Desktop, Claude Code, Codex… |
| **The AI bridge** | A small helper that lets your AI talk to the board. It is built into the **Rupok desktop app**: there is nothing extra to install. |
| **The code** | A 6-digit number the board shows. You give it to your AI once, so it connects to *your* board and no one else's. |

## The quickest way: let your AI do it

1. In Rupok, click the **AI** button at the top right, pick **Claude
   Desktop or another AI app**, then **Show the setup**. In the desktop app
   with Claude Desktop, **Add Rupok to Claude Desktop** does it in one click
   (it keeps a backup of Claude's settings file); then quit Claude completely
   and open it again, and skip to the code.
2. Pick **which AI you use** and **where Rupok is running** (Rupok guesses
   this for you).
3. Click **Copy setup prompt for your AI** and paste it into your AI (Claude
   Code, Codex, or a Claude that can run commands on your computer).

Your AI then finds the bridge, adds Rupok to its settings, and tells you to
restart it. It **shows you every change and waits for your OK** before making
it, it changes only the Rupok entry in its settings (and keeps a backup), and
it never asks for passwords or keys. After the restart, the board shows a
code; paste the sentence the AI gave you (*"Connect to my Rupok board, code
482 913…"*) and it says hello on the board.

The panel says **Waiting for your AI…** until it finds your AI, then shows the
code, then **Connected to Claude ✓**.

## Doing it yourself

The panel shows the same steps with copy buttons, for your AI and your
computer. Here they are for Windows.

### Situation A: the Rupok desktop app on Windows

The bridge is the Rupok program itself, started with the words `mcp --live`.
After a normal install it is at

```text
C:\Users\<your name>\AppData\Local\Rupok\rupok-desktop.exe
```

(the panel shows your exact path, with your name filled in).

**Claude Desktop**

1. In Claude: **Settings → Developer → Edit Config**. Paste this into the
   file and save (use your own path; in this file every `\` is written twice).
   If the file already has `"mcpServers"`, add only the `"rupok"` part inside
   it.

   ```json
   {
     "mcpServers": {
       "rupok": {
         "command": "C:\\Users\\Rahim\\AppData\\Local\\Rupok\\rupok-desktop.exe",
         "args": ["mcp", "--live"]
       }
     }
   }
   ```

2. **Quit Claude completely**: right-click the Claude icon by the clock, then
   **Quit**. Closing the window is not enough. Open Claude again.

**Claude Code** (open PowerShell: Start menu, type *PowerShell*)

1. Run:

   ```powershell
   claude mcp add --scope user rupok -- "$env:LOCALAPPDATA\Rupok\rupok-desktop.exe" mcp --live
   ```

2. Start Claude Code again: type `/exit`, then `claude`.

**Codex**

1. Run:

   ```powershell
   codex mcp add rupok -- "$env:LOCALAPPDATA\Rupok\rupok-desktop.exe" mcp --live
   ```

   (Or add to `%USERPROFILE%\.codex\config.toml`:)

   ```toml
   [mcp_servers.rupok]
   command = 'C:\Users\Rahim\AppData\Local\Rupok\rupok-desktop.exe'
   args = ["mcp", "--live"]
   ```

2. Quit Codex and start it again.

**Another AI app**: add a local MCP server (type *stdio*) named `rupok`, with
the command above and the arguments `mcp --live`.

If Rupok was installed for all users (the `.msi`), the path is
`C:\Program Files\Rupok\rupok-desktop.exe`.

### Situation B: Rupok in a web browser (rupok.app)

A web page cannot start programs on your computer, so the bridge still comes
from the desktop app:

1. **Install the Rupok desktop app once** from
   [rupok.app/download](https://rupok.app/download/). You can keep teaching
   in the browser; the app only provides the bridge.
2. Add Rupok to your AI exactly as in situation A.
3. Restart your AI, open [rupok.app/board](https://rupok.app/board/), click
   the AI button and give your AI the code.

The first time, Chrome or Edge asks **"rupok.app wants to connect to apps on
this device"**. Choose **Allow**: Rupok only talks to the AI on your own
computer.

### On a Mac or Linux

The steps are the same; only the paths change.

| | Bridge program | Claude Desktop settings file |
|---|---|---|
| macOS | `/Applications/Rupok.app/Contents/MacOS/rupok-desktop` | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Linux (.deb) | `/usr/bin/rupok-desktop` | `~/.config/Claude/claude_desktop_config.json` |
| Linux (AppImage) | the `.AppImage` file itself | as above |
| Windows | `%LOCALAPPDATA%\Rupok\rupok-desktop.exe` | `%APPDATA%\Claude\claude_desktop_config.json` |

Codex reads `~/.codex/config.toml` (Windows: `%USERPROFILE%\.codex\config.toml`).
Developers who build from source can use `cargo install --path crates/rupok-cli`
and the command `rupok mcp --live` instead (see [ai-agents.md](ai-agents.md#setup)).

## In class

- **Allow AI to edit live** (in the panel, once connected): off means the AI
  can look at the board but not change it.
- Ctrl+Z takes back anything the AI did, one step at a time.
- Closing the tab or clicking **Disconnect** ends the connection; next time the
  board shows a new code.

## Troubleshooting

**The panel keeps saying "Waiting for your AI…"**
- Restart your AI app **completely** after changing its settings. Claude
  Desktop on Windows keeps running by the clock when you close its window:
  right-click its icon there and choose **Quit**.
- Check the path in the settings is right and the file exists. In Claude
  Desktop: **Settings → Developer** shows whether "rupok" is running, and its
  error if not.
- The Rupok desktop app must be version 0.2.7 or newer (older versions have no
  bridge: Settings → About → Check for updates). If you start the program with
  `mcp` and a Rupok window opens, it is too old.
- Claude Desktop from the **Microsoft Store** keeps its settings in
  `%LOCALAPPDATA%\Packages\Claude_…\LocalCache\Roaming\Claude\`. Always open
  the file with **Settings → Developer → Edit Config** to be sure you edit the
  right one.

**The browser blocks it (rupok.app)**
- Chrome / Edge: if you clicked *Block* on "connect to apps on this device",
  click the icon at the left of the address bar → **Site settings** → **Local
  network access** → **Allow**, then reload. The panel says when this is the
  problem.
- Brave: allow **Localhost access** for rupok.app in the site settings (the
  lion icon).
- Safari does not let an https page reach the bridge. Use the Rupok desktop
  app, or Chrome, Edge or Firefox.
- School computers may have this turned off by an administrator; use the
  desktop app there.

**Firewall or antivirus asks about rupok-desktop**
The bridge listens only on your own computer (`127.0.0.1`, ports
47373–47376), never on the network. It is safe to allow; it does not need
internet access for this.

**"Port in use" or a second AI**
Each running bridge takes the next free port (47373, 47374, 47375, 47376), so
up to four AI apps can be ready at once. The board shows one code per AI;
give each AI its own code. If all four ports are taken, quit an AI app you are
not using. Another program using port 47373 is fine: the bridge takes the next.

**"Wrong code" or "code expired"**
The code changes whenever your AI app restarts and is valid for 10 minutes.
Read the current one from the board and try again.

**Copying the setup prompt did nothing**
Some browsers only allow copying after you click inside the page. Click the
button again. If your AI cannot run commands (for example Claude Desktop
without a terminal tool), use the steps under "Doing it yourself".

## For developers

How the bridge works, the protocol and every tool: [ai-agents.md](ai-agents.md).
The panel's steps and the setup prompt are generated by
`apps/board/src/connectAi.ts` (tests: `apps/board/test/connect-ai.test.ts`);
the desktop app starts the bridge in `apps/desktop/src/bridge.rs`.
