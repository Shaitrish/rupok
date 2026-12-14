// "Connect AI": a short guided setup (which AI, where Rupok runs, 1–3 steps,
// or one prompt that makes the AI do the setup itself), the pairing code, and
// what the connected AI is doing. Setup text: ../connectAi.ts (unit-tested);
// protocol: ../live.ts; teacher guide: docs/connect-your-ai.md.

import { For, Match, Show, Switch, createEffect, createSignal, on, onCleanup, onMount } from "solid-js";
import { controller } from "../controller";
import { camera, isView, items, pageIndex, revision } from "../state";
import {
  allowEdit, live, liveActivity, liveAgent, liveEditing, liveLna, livePhase, livePointer,
  liveWaiting, setLivePointer,
} from "../live";
import type { Waiting } from "../live";
import { Icon } from "./Icon";
import { aiPanelOpen, setAiPanelOpen } from "./AiStatus";
import { openAiPanel } from "../chat";
import { CLIENTS, GUIDE_URL, bridgeArgs, clientLabel, detectOs, fmtCode, pairMessage, setupPrompt, setupSteps } from "../connectAi";
import type { AiClient, SetupContext, Where } from "../connectAi";
import "../live.css";

const fmtTime = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const tauri = () => (window as any).__TAURI_INTERNALS__;
const CLIENT_KEY = "rupok.connect.client";
/** While the setup is on screen, look for the AI this often: it shows up
 * once the teacher restarts it. */
const POLL_MS = 4000;

function copy(text: string, done: (v: boolean) => void) {
  navigator.clipboard?.writeText(text).then(() => { done(true); setTimeout(() => done(false), 1600); }, () => {});
}

function CopyButton(props: { text: string; label?: string; class?: string }) {
  const [ok, setOk] = createSignal(false);
  return (
    <button class={props.class ?? "ai-copy"} onClick={() => copy(props.text, setOk)}>
      <span aria-live="polite">{ok() ? "Copied ✓" : props.label ?? "Copy"}</span>
    </button>
  );
}

function Toggle(props: { on: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label class="ai-toggle">
      <span class="ai-toggle-text">
        <span class="ai-toggle-label">{props.label}</span>
        <span class="ai-toggle-hint">{props.hint}</span>
      </span>
      <input type="checkbox" role="switch" checked={props.on} onChange={(e) => props.onChange(e.currentTarget.checked)} />
      <span class="ai-switch" aria-hidden="true" />
    </label>
  );
}

/** Browser note for Chrome's Local Network Access prompt on https pages. */
function LnaNote() {
  const https = location.protocol === "https:";
  return (
    <Switch>
      <Match when={liveLna() === "denied"}>
        <div class="ai-note warn">
          Your browser is blocking Rupok from reaching your AI on this computer. Click the icon at the left of the
          address bar, open <b>Site settings</b>, set <b>Local network access</b> to <b>Allow</b>, then reload.
        </div>
      </Match>
      <Match when={https && liveLna() === "prompt"}>
        <div class="ai-note">
          Your browser will ask to let Rupok connect to apps on this device. Choose <b>Allow</b>: Rupok only talks to
          the AI on this computer.
        </div>
      </Match>
    </Switch>
  );
}

let choiceId = 0;

/** A small set of choices, as pills. */
function Choice<T extends string>(props: {
  label: string; value: T; options: { id: T; label: string; note?: string }[]; onChange: (v: T) => void; cols?: number;
}) {
  const id = `ai-q-${++choiceId}`;
  return (
    <div class="ai-choice">
      <div class="ai-q" id={id}>{props.label}</div>
      <div
        class="ai-pills"
        role="radiogroup"
        aria-labelledby={id}
        style={{ "grid-template-columns": `repeat(${props.cols ?? props.options.length}, minmax(0, 1fr))` }}
      >
        <For each={props.options}>
          {(o) => (
            <button
              class="ai-chip"
              role="radio"
              aria-checked={props.value === o.id}
              classList={{ on: props.value === o.id }}
              onClick={() => props.onChange(o.id)}
            >
              <span>{o.label}</span>
              <Show when={o.note}><span class="ai-chip-note">{o.note}</span></Show>
            </button>
          )}
        </For>
      </div>
    </div>
  );
}

/** One click: the desktop app writes Rupok into Claude Desktop's config
 * itself (bridge.rs `add_to_claude_desktop`, which keeps a backup). */
function AddToClaude() {
  const [done, setDone] = createSignal<{ ok: boolean; msg: string } | null>(null);
  const add = async () => {
    try {
      await tauri().invoke("add_to_claude_desktop", { args: bridgeArgs(location.origin) });
      setDone({ ok: true, msg: "Added. Now quit Claude completely (on Windows: right-click its icon by the clock, then Quit; on a Mac: ⌘Q) and open it again." });
    } catch (e) {
      setDone({ ok: false, msg: `${String(e)}. Use the steps below instead.` });
    }
  };
  return (
    <>
      <button class="btn solid ai-wide" onClick={add}><span class="label">Add Rupok to Claude Desktop</span></button>
      <Show when={done()}>{(d) => <p class={d().ok ? "ai-hint" : "ai-note warn"} role="status">{d().msg}</p>}</Show>
      <div class="ai-or" role="separator"><span>or</span></div>
    </>
  );
}

/** Which AI, where Rupok runs, then the setup prompt and the steps. */
function Setup(props: { waiting: Waiting[] }) {
  const detected: Where = tauri() ? "desktop" : "browser";
  const saved = (() => { try { return localStorage.getItem(CLIENT_KEY); } catch { return null; } })();
  const [client, setClient] = createSignal<AiClient>(CLIENTS.find((c) => c.id === saved)?.id ?? "claude-desktop");
  const [where, setWhere] = createSignal<Where>(detected);
  const [exePath, setExePath] = createSignal<string | null>(null);
  const os = detectOs(navigator.userAgent, navigator.platform);
  onMount(async () => {
    // The desktop app knows where its own bridge program is (bridge.rs).
    try { if (tauri()?.invoke) setExePath(await tauri().invoke("bridge_path")); } catch { /* an older app */ }
  });
  const pick = (c: AiClient) => { setClient(c); try { localStorage.setItem(CLIENT_KEY, c); } catch { /* fine */ } };
  const ctx = (): SetupContext => {
    const waiting = props.waiting.filter((x) => x.pair === "agent");
    const one = waiting.length === 1 ? waiting[0] : null;
    return {
      client: client(), where: where(), os,
      exePath: where() === "desktop" ? exePath() : null,
      origin: location.origin, code: one?.code, codeAgent: one?.agent, port: one?.port,
    };
  };
  return (
    <div class="ai-setup">
      <Choice label="Which AI do you use?" value={client()} options={CLIENTS} onChange={pick} cols={2} />
      <Choice
        label="Where is Rupok running?"
        value={where()}
        options={[
          { id: "desktop" as Where, label: "Desktop app", note: detected === "desktop" ? "this one" : undefined },
          { id: "browser" as Where, label: "Web browser", note: detected === "browser" ? "this one" : undefined },
        ]}
        onChange={setWhere}
      />

      <Show when={client() === "claude-desktop" && where() === "desktop" && !!tauri()?.invoke}>
        <AddToClaude />
      </Show>
      <CopyButton text={setupPrompt(ctx())} label="Copy setup prompt for your AI" class="ai-pill wide" />
      <p class="ai-hint ai-prompt-hint">
        <Show
          when={client() !== "claude-desktop"}
          fallback={<>Paste it into Claude if it can run commands on this computer. If not, do the steps below.</>}
        >
          Paste it into {clientLabel(client())}. It does the setup for you and asks before every change.
        </Show>
      </p>

      <div class="ai-or" role="separator"><span>or do it yourself</span></div>
      <ol class="ai-steps">
        <For each={setupSteps(ctx())}>
          {(s) => (
            <li>
              <span class="ai-step-text">
                {s.text}
                <Show when={s.link}>{(l) => <> <a class="ai-link inline" href={l().href} target="_blank" rel="noopener">{l().label}</a></>}</Show>
              </span>
              <Show when={s.copy}>
                <div class="ai-cmd" classList={{ block: !!s.block }}>
                  <code>{s.copy}</code>
                  <CopyButton text={s.copy!} />
                </div>
              </Show>
              <Show when={s.note}><span class="ai-step-note">{s.note}</span></Show>
            </li>
          )}
        </For>
      </ol>
    </div>
  );
}

/** The code the board shows for one waiting AI. */
function PairingCard(props: { agent: string; code: string }) {
  return (
    <div class="ai-card">
      <div class="ai-card-agent">{props.agent} is ready. Give it this code:</div>
      <div class="ai-code" aria-label={`Pairing code ${props.code.split("").join(" ")}`}>{fmtCode(props.code)}</div>
      <div class="ai-say-row">
        <q>{pairMessage(props.code)}</q>
        <CopyButton text={pairMessage(props.code)} />
      </div>
    </div>
  );
}

/** A laser ring or highlight box the agent asked for, in slide coordinates. */
function PointerOverlay() {
  let timer: number | undefined;
  createEffect(on(livePointer, (p) => {
    clearTimeout(timer);
    if (p) timer = window.setTimeout(() => setLivePointer(null), Math.max(0, p.until - Date.now()));
  }));
  onCleanup(() => clearTimeout(timer));
  return (
    <Show when={livePointer() && livePointer()!.page === pageIndex() + 1 ? livePointer() : null}>
      {(p) => {
        const box = () => {
          const [cx, cy, z] = camera();
          const q = p();
          const w = q.w ?? 0, h = q.h ?? 0;
          return { x: (q.x - cx) * z, y: (q.y - cy) * z, w: w * z, h: h * z, ring: !(q.w && q.h) };
        };
        return (
          <div class="ai-pointer-layer" aria-live="polite">
            <Show
              when={!box().ring}
              fallback={<div class="ai-ring" style={{ left: `${box().x}px`, top: `${box().y}px` }} />}
            >
              <div class="ai-box" style={{ left: `${box().x}px`, top: `${box().y}px`, width: `${box().w}px`, height: `${box().h}px` }} />
            </Show>
            <Show when={p().label}>
              <div
                class="ai-pointer-label"
                style={{ left: `${box().ring ? box().x + 36 : box().x}px`, top: `${box().ring ? box().y - 14 : box().y + box().h + 8}px` }}
              >
                {p().label}
              </div>
            </Show>
          </div>
        );
      }}
    </Show>
  );
}

/** Small tags on the items an AI made on this page. */
function AiMarks() {
  const [who, setWho] = createSignal<Record<string, string>>({});
  let t: number | undefined;
  createEffect(on([revision, pageIndex], () => {
    clearTimeout(t);
    t = window.setTimeout(() => setWho(live.attribution()), 250);
  }));
  onCleanup(() => clearTimeout(t));
  return (
    <div class="ai-marks" aria-hidden="true">
      <For each={items.filter((i) => who()[i.id])}>
        {(it) => {
          const pos = () => {
            const [cx, cy, z] = camera();
            return { left: `${(it.x - cx) * z}px`, top: `${(it.y - cy) * z}px` };
          };
          return <div class="ai-mark" style={pos()} title={`Made by ${who()[it.id]}`}>AI · {who()[it.id]}</div>;
        }}
      </For>
    </div>
  );
}

/** Show the setup while an AI is connected or waiting ("Set up another AI"). */
const [another, setAnother] = createSignal(false);

/** Open the panel on the setup, whatever is connected (the in-app chat's
 * "Use Claude Desktop or another AI app"; the desktop app's AI button always
 * opens the chat, so this is how its teachers reach the setup). */
export function openConnectSetup(opts?: { another?: boolean }) {
  // Already connected: show that, not the setup steps again. "Set up another
  // AI" (and the chat's "Use Claude Desktop instead") still opens the steps.
  setAnother(opts?.another === true);
  setAiPanelOpen(true);
  const p = livePhase();
  if (p === "idle" || p === "unreachable") live.connect();
}

export default function LivePanel() {
  // Opened from the AI button in the top bar (AiStatus.tsx), the ⋯ menu, or
  // the in-app chat ("Use Claude Desktop or another AI app").
  const open = aiPanelOpen, setOpen = setAiPanelOpen;
  const [marks, setMarks] = createSignal(false);
  let root!: HTMLDivElement;

  onMount(() => {
    live.init(controller);
    const away = (e: PointerEvent) => {
      const t = e.target as Element;
      // The header's AI button toggles the panel itself.
      if (open() && !root.contains(t) && !t.closest?.("[data-ai-toggle]")) setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    onCleanup(() => window.removeEventListener("pointerdown", away, true));
  });
  // Pairing codes and setup help open the panel by themselves.
  createEffect(on(livePhase, (p) => { if (p === "pairing" || p === "unreachable") setOpen(true); }, { defer: true }));
  createEffect(on(open, (o) => { if (!o) setAnother(false); }));
  // While the setup is open, keep looking: the AI appears once it restarts.
  createEffect(() => {
    if (!open() || isView()) return;
    const t = window.setInterval(() => {
      const p = livePhase();
      if (p === "idle" || p === "unreachable") live.connect();
    }, POLL_MS);
    onCleanup(() => clearInterval(t));
  });
  const agent = () => liveAgent() ?? "your AI";
  const agentCodes = () => liveWaiting().filter((w) => w.pair === "agent");
  const connected = () => livePhase() === "connected";
  const settingUp = () => another() || ["idle", "searching", "unreachable"].includes(livePhase());

  return (
    <Show when={!isView()}>
      <div class="ai-dock" ref={root}>
        <Show when={open()}>
          <div class="ai-panel surface" role="dialog" aria-label="Connect your AI">
            <div class="ai-head">
              <div class="ai-head-text">
                <div class="ai-title">
                  <Show when={connected() && !another()} fallback={connected() ? "Set up another AI" : "Connect your AI"}>
                    Connected to {agent()} <span class="ai-tick" aria-hidden="true">✓</span>
                  </Show>
                </div>
                <div class="ai-sub">
                  <Show
                    when={connected() && !another()}
                    fallback="Your own AI makes quizzes, diagrams and simulations on this board while you teach."
                  >
                    {liveEditing() ? `${liveEditing()!.label}…` : "Ask it anything about this board."}
                  </Show>
                </div>
              </div>
              <button class="btn icon" onClick={() => setOpen(false)} aria-label="Close"><Icon name="close" size={18} /></button>
            </div>

            <Switch>
              <Match when={settingUp()}>
                <LnaNote />
                <Setup waiting={liveWaiting()} />
                <div class="ai-status-line" aria-live="polite">
                  <Switch fallback={<span class="ai-wait">Waiting for your AI…</span>}>
                    <Match when={connected()}>
                      <span>Connected to {agent()} <span class="ai-tick">✓</span></span>
                    </Match>
                    <Match when={agentCodes()[0]}>
                      {(w) => <span>{w().agent} is ready: code {fmtCode(w().code)}</span>}
                    </Match>
                  </Switch>
                  <Show
                    when={another() && (connected() || livePhase() === "pairing")}
                    fallback={<button class="ai-link" onClick={() => live.connect()}>Check now</button>}
                  >
                    <button class="ai-link" onClick={() => setAnother(false)}>Back</button>
                  </Show>
                </div>
                <div class="ai-foot">
                  <a class="ai-link quiet" href={GUIDE_URL} target="_blank" rel="noopener">Help and troubleshooting</a>
                  <Show when={!another()}>
                    <button class="ai-link quiet" onClick={() => { setOpen(false); openAiPanel(); }}>Chat inside Rupok instead</button>
                  </Show>
                </div>
              </Match>
              <Match when={livePhase() === "pairing"}>
                <For each={agentCodes()}>{(w) => <PairingCard agent={w.agent} code={w.code} />}</For>
                <Show when={!agentCodes().length}>
                  <p class="ai-p">Rupok's chat is waiting for its code. Open the chat to finish connecting.</p>
                </Show>
                <p class="ai-hint">The code works once. You stay connected until you disconnect or close this tab.</p>
                <div class="ai-actions">
                  <button class="btn" onClick={() => live.cancel()}>Cancel</button>
                  <button class="ai-link" onClick={() => setAnother(true)}>Show the setup steps</button>
                </div>
              </Match>
              <Match when={livePhase() === "reconnecting"}>
                <p class="ai-p">Lost the connection to {agent()}. Reconnecting…</p>
                <div class="ai-actions"><button class="btn" onClick={() => live.disconnect()}>Stop</button></div>
              </Match>
              <Match when={connected()}>
                <p class="ai-p">Talk to {agent()} in its own app, as usual. Everything it does to this board shows up here and on the page.</p>
                <Toggle
                  on={allowEdit()}
                  onChange={(v) => live.setAllowEdit(v)}
                  label="Allow AI to edit live"
                  hint={allowEdit() ? "Every change is one undo step (Ctrl Z)." : "Off: it can look at the board but not change it."}
                />
                <Toggle on={marks()} onChange={setMarks} label="Mark AI edits" hint="Tag what the AI made on this page." />
                <Show when={liveActivity().length}>
                  <div class="ai-section">Activity</div>
                  <ul class="ai-activity">
                    <For each={liveActivity().slice(0, 8)}>
                      {(a) => (
                        <li classList={{ failed: !a.ok }} title={a.error ?? ""}>
                          <span class="ai-time">{fmtTime(a.at)}</span>
                          <span class="ai-what">{a.ok ? `${a.agent} ${a.label}` : `Refused: ${a.label}`}</span>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
                <div class="ai-actions">
                  <button class="ai-link" onClick={() => setAnother(true)}>Set up another AI</button>
                  <button class="btn ai-danger" onClick={() => live.disconnect()}>Disconnect</button>
                </div>
              </Match>
            </Switch>
          </div>
        </Show>
      </div>
      <PointerOverlay />
      <Show when={marks() && connected()}><AiMarks /></Show>
    </Show>
  );
}
