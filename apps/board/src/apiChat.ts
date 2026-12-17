// In-app AI chat with the teacher's own API key: Anthropic, OpenAI, or any
// OpenAI-style server, straight from the browser. Nothing to install, so it
// works for a teacher on any computer. It answers the same chat frames as
// `rupok agent` (chat.ts sends them here instead of to the relay), so the
// panel, history, permissions and the AI-in-action layer work unchanged.
// Tools (apiTools.ts) run on this board through live.runOp, with the same
// guardrails as any agent. Provider loops: apiClaude.ts, apiOpenAI.ts.
// Keys stay on this device and go only to the provider the teacher picked.

import { createSignal } from "solid-js";
import { APP_SLUG } from "./brand";
import { claudeKey, keyVersion, setClaudeKey, setKeyVersion } from "./handwriting";
import { live, liveHasChat } from "./live";
import { jsonStore } from "./settings/bind";
import { alwaysAsk, isWrite, quizCardOp, toOp } from "./apiTools";
import type { CtxEntry } from "./chatContext";

export type ApiProvider = "anthropic" | "openai" | "custom";

export const API_PROVIDERS: { id: ApiProvider; label: string; keyHint: string; keyUrl?: string }[] = [
  { id: "anthropic", label: "Claude (Anthropic)", keyHint: "sk-ant-…", keyUrl: "https://console.anthropic.com/settings/keys" },
  { id: "openai", label: "OpenAI", keyHint: "sk-…", keyUrl: "https://platform.openai.com/api-keys" },
  { id: "custom", label: "Other (OpenAI-style)", keyHint: "Key, if the server needs one" },
];

export const CLAUDE_MODELS = [
  { modelId: "claude-opus-5-5", name: "Claude Opus 5.5", description: "Best for simulations and whole classes" },
  { modelId: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", description: "Fast and strong, costs less" },
  { modelId: "claude-haiku-5-5", name: "Claude Haiku 5.5", description: "Quickest and cheapest" },
];

/** `on`: the teacher chose the API-key chat (the provider-first picker). */
export const apiPrefs = jsonStore("rupok.ai.api", { on: false, provider: "anthropic" as ApiProvider, model: "", baseUrl: "" });

const keyStore = (p: ApiProvider) => `${APP_SLUG}.${p}-api-key`;

/** The key for a provider. Claude's is the one Settings → AI already keeps
 * for handwriting to text, so a key added there works here too. */
export function apiKey(p: ApiProvider = apiPrefs.read().provider): string {
  keyVersion();
  if (p === "anthropic") return claudeKey();
  try { return localStorage.getItem(keyStore(p)) ?? ""; } catch { return ""; }
}

export function setApiKey(p: ApiProvider, key: string) {
  if (p === "anthropic") return setClaudeKey(key);
  try {
    if (key.trim()) localStorage.setItem(keyStore(p), key.trim());
    else localStorage.removeItem(keyStore(p));
  } catch { /* storage unavailable */ }
  setKeyVersion((v) => v + 1);
}

export const defaultModel = (p: ApiProvider) => (p === "anthropic" ? CLAUDE_MODELS[0].modelId : "");
export const apiModel = () => apiPrefs.read().model || defaultModel(apiPrefs.read().provider);
export const apiBaseUrl = () => {
  const { provider, baseUrl } = apiPrefs.read();
  return provider === "openai" ? "https://api.openai.com/v1" : baseUrl.trim().replace(/\/+$/, "");
};

/** Everything a provider needs is set. */
export function apiReady(p = apiPrefs.read()): boolean {
  if (p.provider === "anthropic") return apiKey("anthropic").startsWith("sk-ant-");
  if (p.provider === "openai") return !!apiKey("openai") && !!apiModel();
  return /^https?:\/\//.test(apiBaseUrl()) && !!apiModel();
}

/** The chat runs on the API key (chat.ts routes its frames here). */
export const apiOn = () => apiPrefs.read().on && apiReady();

/** The provider alone ("Claude"), for the chat header; the model is in its own chip. */
export function apiProviderName(): string {
  const p = apiPrefs.read().provider;
  if (p === "anthropic") return "Claude";
  if (p === "openai") return "OpenAI";
  try { return new URL(apiBaseUrl()).host; } catch { return "Your AI"; }
}

export function apiLabel(): string {
  const p = apiPrefs.read().provider;
  if (p === "anthropic") return CLAUDE_MODELS.find((m) => m.modelId === apiModel())?.name ?? "Claude";
  if (p === "openai") return `OpenAI ${apiModel()}`.trim();
  try { return `${apiModel()} on ${new URL(apiBaseUrl()).host}`; } catch { return apiModel() || "Your AI"; }
}

// --------------------------------------------------------------- frames

const emit = (f: Record<string, unknown>) => live.chatHandler?.(f);
const update = (u: Record<string, unknown>) => emit({ t: "update", update: u });

let session = crypto.randomUUID();
/** The provider's own message list for this chat. */
let history: unknown[] = [];
let historyOf = "";
let abort: AbortController | null = null;
let permSeq = 0;
const pending = new Map<number, (option: string | null) => void>();
/** "Always for this chat" was chosen. */
let alwaysAllow = false;
export const [apiBusy, setApiBusy] = createSignal(false);
/** The teacher is picking (or changing) which AI the chat uses (ChatPanel.tsx). */
export const [choosingAi, setChoosingAi] = createSignal(false);

function status(state: "ready" | "busy" | "error", extra: Record<string, unknown> = {}) {
  const p = apiPrefs.read().provider;
  const models = p === "anthropic" ? CLAUDE_MODELS : [{ modelId: apiModel(), name: apiModel() }];
  emit({
    t: "status", state, agent: "api", label: apiLabel(), session,
    caps: { images: true, embedded: true, load: false, list: false },
    models: { currentModelId: apiModel(), availableModels: models },
    ...extra,
  });
}

function newSession() {
  session = crypto.randomUUID();
  history = [];
  alwaysAllow = false;
}

/** A frame from chat.ts (the same ones `rupok agent` gets). */
export function apiHandle(f: any) {
  switch (f.t) {
    case "start": case "agents":
      emit({ t: "hello", agents: [{ id: "api", label: apiLabel(), available: true, install: [], login: "" }], current: "api" });
      status("ready");
      break;
    case "prompt": void turn(String(f.text ?? ""), Array.isArray(f.context) ? f.context : []); break;
    case "cancel":
      abort?.abort();
      for (const done of pending.values()) done(null);
      break;
    case "new": abort?.abort(); newSession(); status("ready"); break;
    case "set_model": apiPrefs.write({ model: String(f.model ?? "") }); status(apiBusy() ? "busy" : "ready"); break;
    case "permission_reply": pending.get(f.id)?.(f.option ?? null); break;
    case "list_sessions": emit({ t: "sessions", sessions: [] }); break;
  }
}

/** Turn the API chat on (the provider-first picker) and greet the panel. */
export function startApiChat() {
  apiPrefs.write({ on: true });
  apiHandle({ t: "start" });
}

export function stopApiChat() {
  abort?.abort();
  apiPrefs.write({ on: false });
  newSession();
  emit({ t: "status", state: "idle" });
}

// --------------------------------------------------------------- a turn

export interface ToolOut { text: string; image?: string; error?: boolean }

/** What a provider loop gets for one turn. */
export interface TurnIO {
  text: string;
  /** Board context: text parts, pictures and files (from chatContext.ts). */
  parts: ContextPart[];
  key: string;
  model: string;
  baseUrl: string;
  signal: AbortSignal;
  /** The provider's message list for this chat; append to it. */
  history: unknown[];
  say(delta: string): void;
  think(delta: string): void;
  usage(used: number, size: number): void;
  /** Run a tool: shows its card, asks the teacher for edits, runs it on the board. */
  call(id: string, name: string, input: any): Promise<ToolOut>;
}

export type ContextPart =
  | { type: "text"; text: string }
  | { type: "image"; mime: string; data: string }
  | { type: "pdf"; name: string; data: string };

const TEXTY = /^(text\/|application\/(json|xml|x-yaml|javascript))/;

function decode(b64: string): string {
  try { return new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); } catch { return ""; }
}

/** Board context entries as prompt parts (the relay's prompt_blocks, in TS). */
export function contextParts(ctx: CtxEntry[]): ContextPart[] {
  const out: ContextPart[] = [];
  for (const c of ctx as any[]) {
    if (c.kind === "image" && c.data) out.push({ type: "image", mime: c.mime ?? "image/png", data: c.data });
    else if (c.kind === "file" && c.mime === "application/pdf") out.push({ type: "pdf", name: c.name ?? "file.pdf", data: c.data });
    else if (c.kind === "file" && TEXTY.test(c.mime ?? "")) out.push({ type: "text", text: `Attached file ${c.name}:\n\`\`\`\n${decode(c.data)}\n\`\`\`` });
    else if (c.kind === "file") out.push({ type: "text", text: `(The file ${c.name} was attached but cannot be read here.)` });
    else if (c.kind === "lesson") out.push({ type: "text", text: `(The lesson "${c.name}" was attached; open it on the board to work on it.)` });
    else if (typeof c.text === "string") out.push({ type: "text", text: `Context from ${c.uri ?? c.kind}:\n\`\`\`\n${c.text}\n\`\`\`` });
  }
  return out;
}

const PERMISSION_OPTIONS = [
  { optionId: "allow", name: "Allow once", kind: "allow_once" },
  { optionId: "always", name: "Always for this chat", kind: "allow_always" },
  { optionId: "reject", name: "Deny", kind: "reject_once" },
];

function ask(toolCallId: string, name: string, input: unknown, signal: AbortSignal): Promise<string | null> {
  const id = ++permSeq;
  emit({ t: "permission", id, tool_call: { toolCallId, title: `rupok: ${name}`, rawInput: input }, options: PERMISSION_OPTIONS });
  return new Promise((resolve) => {
    const done = (o: string | null) => { pending.delete(id); resolve(o); };
    pending.set(id, done);
    signal.addEventListener("abort", () => done(null), { once: true });
  });
}

function toolOut(r: any): ToolOut {
  if (r && typeof r.png === "string") {
    const { png, ...rest } = r;
    return { text: JSON.stringify(rest), image: png };
  }
  return { text: JSON.stringify(r ?? { ok: true }).slice(0, 60_000) };
}

async function runTool(name: string, input: any): Promise<ToolOut> {
  if (name === "read_object_spec") return { text: (await import("../../../spec/smart-object.md?raw")).default };
  if (name.startsWith("org_")) return toolOut(await (await import("./cloud/orgs")).runOrgTool(name, input ?? {}));
  const op = name === "add_quiz_card" ? await quizCardOp(input) : toOp(name, input ?? {});
  return toolOut(await live.runOp(op, apiLabel()));
}

async function call(id: string, name: string, input: any, signal: AbortSignal): Promise<ToolOut> {
  const write = isWrite(name);
  const title = `rupok: ${name}`;
  update({ sessionUpdate: "tool_call", toolCallId: id, title, status: "pending", kind: write ? "edit" : "read", rawInput: input });
  // always_ask tools (organisation rosters, invites, roles, removals) ask every time, reads included:
  // they send other people's emails to the AI provider or change who is in a school.
  if ((write && !alwaysAllow) || alwaysAsk(name)) {
    const o = await ask(id, name, input, signal);
    if (o === "always") alwaysAllow = true;
    if (o !== "allow" && o !== "always") {
      update({ sessionUpdate: "tool_call_update", toolCallId: id, status: "failed" });
      return { text: "The teacher did not allow this change. Ask what they would like instead.", error: true };
    }
  }
  update({ sessionUpdate: "tool_call_update", toolCallId: id, status: "in_progress" });
  try {
    const out = await runTool(name, input);
    update({ sessionUpdate: "tool_call_update", toolCallId: id, status: "completed", content: [{ type: "content", content: { type: "text", text: out.text.slice(0, 4000) } }] });
    return out;
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    const data = e?.data ? `\n${JSON.stringify(e.data).slice(0, 8000)}` : "";
    update({ sessionUpdate: "tool_call_update", toolCallId: id, status: "failed", content: [{ type: "content", content: { type: "text", text: msg } }] });
    return { text: msg + data, error: true };
  }
}

/** Errors in plain words (each provider throws its own; they set `.teacher`). */
const friendly = (e: any) => String(e?.teacher ?? e?.message ?? e);

async function turn(text: string, ctx: CtxEntry[]) {
  if (abort) return; // chat.ts queues while busy
  const p = apiPrefs.read();
  // A different provider or server starts the conversation over.
  const who = `${p.provider} ${apiBaseUrl()}`;
  if (who !== historyOf) { history = []; historyOf = who; }
  const ac = (abort = new AbortController());
  setApiBusy(true);
  status("busy");
  let stop = "end_turn";
  let error: string | undefined;
  try {
    const io: TurnIO = {
      text, parts: contextParts(ctx), key: apiKey(), model: apiModel(), baseUrl: apiBaseUrl(), signal: ac.signal, history,
      say: (d) => update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: d } }),
      think: (d) => update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: d } }),
      usage: (used, size) => update({ sessionUpdate: "usage_update", used, size }),
      call: (id, name, input) => call(id, name, input, ac.signal),
    };
    const run = p.provider === "anthropic" ? (await import("./apiClaude")).runClaude : (await import("./apiOpenAI")).runOpenAI;
    stop = await run(io);
  } catch (e) {
    if (ac.signal.aborted) stop = "cancelled";
    else { stop = "error"; error = friendly(e); }
  }
  abort = null;
  setApiBusy(false);
  status("ready");
  emit({ t: "done", stop_reason: stop, error });
}

// --------------------------------------------------------------- routing

/** Where chat frames go: this API runtime when the teacher chose it, else
 * the relay (`rupok agent`, or the desktop app's built-in one). */
export const chatSend = (f: Record<string, unknown>) => (apiOn() ? apiHandle(f) : live.sendChat(f));
/** A chat is available: the API key, or a relay that offers chat. */
export const chatOnline = () => apiOn() || liveHasChat();
