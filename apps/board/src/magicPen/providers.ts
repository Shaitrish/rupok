// Which AI the magic pen uses, and the "own key" path's providers.
//
// Three ways, one obvious default:
//   Assistant     the AI they connected (Claude Code, Codex…): their own
//                 subscription, no key (agent.ts).
//   Rupok Cloud   signed in: the pen runs on the teacher's AI credits, no keys.
//   Own key       the teacher picks a provider and pastes a key; calls go
//                 straight from this device to that provider, never via us.
//   (Self-hosted Rupok Cloud is the first one, set up by env on the server.)
// Two adapters cover every provider: Anthropic Messages (index.ts) and
// OpenAI-style chat completions (streamOpenAi below), with presets for the
// usual servers. Keys stay on this device (the chat's key store: a Claude or
// OpenAI key added there works here too).

import { cloudUser } from "../cloud/account";
import { APP_SLUG } from "../brand";
import { claudeKey, keyVersion, setClaudeKey, setKeyVersion } from "../handwriting";
import { liveAgent, liveHasPen } from "../live";
import { jsonStore } from "../settings/bind";

export interface PenProvider {
  id: string;
  label: string;
  /** OpenAI-style server; none for Anthropic. */
  baseUrl?: string;
  /** Suggested models (the teacher can change them): drawing from words, and work from a selection. */
  fast: string;
  sharp: string;
  /** The sharp model can read pictures: true, false, or unknown (local and custom servers: try it). */
  vision?: boolean;
  /** Runs without a key (a server on this computer). */
  noKey?: boolean;
  keyHint?: string;
  keyUrl?: string;
}

// ponytail: suggested model names go stale; teachers can type any model the server has.
export const PEN_PROVIDERS: PenProvider[] = [
  { id: "anthropic", label: "Claude (Anthropic)", fast: "claude-sonnet-5-5", sharp: "claude-sonnet-5-5", vision: true, keyHint: "sk-ant-…", keyUrl: "https://console.anthropic.com/settings/keys" },
  { id: "openai", label: "ChatGPT (OpenAI)", baseUrl: "https://api.openai.com/v1", fast: "gpt-5-mini", sharp: "gpt-5", vision: true, keyHint: "sk-…", keyUrl: "https://platform.openai.com/api-keys" },
  { id: "gemini", label: "Gemini (Google)", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", fast: "gemini-2.5-flash", sharp: "gemini-2.5-pro", vision: true, keyUrl: "https://aistudio.google.com/apikey" },
  { id: "xai", label: "Grok (xAI)", baseUrl: "https://api.x.ai/v1", fast: "grok-4-fast-non-reasoning", sharp: "grok-4", vision: true, keyUrl: "https://console.x.ai" },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", fast: "google/gemini-2.5-flash", sharp: "anthropic/claude-sonnet-4.5", vision: true, keyUrl: "https://openrouter.ai/keys" },
  { id: "groq", label: "Groq", baseUrl: "https://api.groq.com/openai/v1", fast: "llama-3.3-70b-versatile", sharp: "meta-llama/llama-4-scout-17b-16e-instruct", vision: true, keyUrl: "https://console.groq.com/keys" },
  { id: "deepseek", label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", fast: "deepseek-chat", sharp: "deepseek-chat", vision: false, keyUrl: "https://platform.deepseek.com/api_keys" },
  { id: "mistral", label: "Mistral", baseUrl: "https://api.mistral.ai/v1", fast: "mistral-small-latest", sharp: "mistral-medium-latest", vision: true, keyUrl: "https://console.mistral.ai/api-keys" },
  { id: "ollama", label: "Ollama (this computer)", baseUrl: "http://localhost:11434/v1", fast: "llama3.2", sharp: "llama3.2-vision", noKey: true },
  { id: "lmstudio", label: "LM Studio (this computer)", baseUrl: "http://localhost:1234/v1", fast: "", sharp: "", noKey: true },
  { id: "custom", label: "Other (OpenAI-style)", baseUrl: "", fast: "", sharp: "", noKey: true, keyHint: "Key, if the server needs one" },
];

export type PenRoute = "own" | "cloud" | "agent";
/** `source`: "" picks for the teacher (penRoute). Models and the address override the preset's. */
export const penAi = jsonStore("rupok.ai.pen", { source: "" as "" | PenRoute, provider: "anthropic", fast: "", sharp: "", baseUrl: "" });

export const penProvider = (id = penAi.read().provider) => PEN_PROVIDERS.find((p) => p.id === id) ?? PEN_PROVIDERS[0];

const keyStore = (id: string) => `${APP_SLUG}.${id}-api-key`;

/** The key for a provider, on this device only. Claude's is the one Settings › AI already keeps. */
export function penKey(id = penAi.read().provider): string {
  keyVersion();
  if (id === "anthropic") return claudeKey();
  try { return localStorage.getItem(keyStore(id)) ?? ""; } catch { return ""; }
}

export function setPenKey(id: string, key: string) {
  if (id === "anthropic") return setClaudeKey(key.trim());
  try {
    if (key.trim()) localStorage.setItem(keyStore(id), key.trim());
    else localStorage.removeItem(keyStore(id));
  } catch { /* storage unavailable */ }
  setKeyVersion((v) => v + 1);
}

export const penBaseUrl = () => (penAi.read().baseUrl.trim() || penProvider().baseUrl || "").replace(/\/+$/, "");
export const penModel = (sharp: boolean) => {
  const s = penAi.read(), p = penProvider();
  return sharp ? s.sharp.trim() || p.sharp || s.fast.trim() || p.fast : s.fast.trim() || p.fast;
};

const local = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(url);
/** A key never goes over plain HTTP: https, or a server on this computer. */
export const safeUrl = (url: string) => /^https:\/\//.test(url) || local(url);

/** The own-key path has everything it needs. */
export function ownReady(): boolean {
  const p = penProvider();
  if (p.id === "anthropic") return penKey("anthropic").startsWith("sk-ant-");
  return safeUrl(penBaseUrl()) && !!penModel(false) && (!!p.noKey || !!penKey(p.id));
}

/** Shared with the chat (and, for Claude, handwriting to text): removing it here would break them. */
export const sharedKey = (id: string) => id === "anthropic" || id === "openai" || id === "custom";

/**
 * Where the next call goes, or null when it isn't set up. The teacher's
 * choice wins and is never swapped behind their back (that would bill
 * credits they didn't pick). With no choice: a key they set up (the fastest
 * first line), else the assistant they connected, else Rupok Cloud (until
 * paid Rupok AI is live, a signed-in Free plan has no AI credits).
 */
export function penRoute(): PenRoute | null {
  const s = penAi.read().source;
  if (s === "agent") return liveHasPen() ? "agent" : null;
  if (s === "own") return ownReady() ? "own" : null;
  if (s === "cloud") return cloudUser() ? "cloud" : null;
  return ownReady() ? "own" : liveHasPen() ? "agent" : cloudUser() ? "cloud" : null;
}

/** For the settings row, agents and the console. */
export function penRouteLabel(): string {
  const r = penRoute();
  if (r === "agent") return `${liveAgent() ?? "your AI assistant"} (your subscription)`;
  if (r === "cloud") return "Rupok Cloud (your AI credits)";
  if (r === "own") return `${penProvider().label}, ${penModel(false)} (your key)`;
  return "not set up";
}

/** One streamed call to an OpenAI-style server, straight from this device. */
export async function streamOpenAi(o: { system?: string; text: string; image?: string; sharp: boolean }, onText: (t: string) => void, signal?: AbortSignal): Promise<void> {
  const p = penProvider(), base = penBaseUrl(), model = penModel(o.sharp);
  const name = `${p.id === "custom" ? safeHost(base) : p.label}'s ${model}`;
  const blind = `${name} can't read pictures, so it can't do Fix this, Visualize or Convert to maths. Pick a model that can see in Settings › AI › Magic pen, or use Rupok Cloud.`;
  if (o.image && p.vision === false && !penAi.read().sharp.trim()) throw new Error(blind);
  if (!safeUrl(base)) throw new Error(`${safeHost(base)} uses plain http: your key would travel unencrypted. Use an https:// address (Settings › AI › Magic pen).`);
  const key = penKey(p.id);
  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      // ponytail: no max_tokens (newer OpenAI models refuse it); the prompt keeps drawings short.
      body: JSON.stringify({
        model,
        stream: true,
        messages: [
          ...(o.system ? [{ role: "system", content: o.system }] : []),
          { role: "user", content: o.image ? [{ type: "image_url", image_url: { url: `data:image/png;base64,${o.image}` } }, { type: "text", text: o.text }] : o.text },
        ],
      }),
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error(local(base)
      ? `Could not reach ${safeHost(base)}. Is it running? Ollama also needs OLLAMA_ORIGINS set to allow this app.`
      : `Could not reach ${safeHost(base)}. Check the address and your connection.`);
  }
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    if (res.status === 401 || res.status === 403) throw new Error(`${p.label} did not accept the key (Settings › AI › Magic pen).`);
    if (o.image && res.status < 500 && NO_VISION.test(detail)) throw new Error(blind);
    let msg = detail;
    try { msg = JSON.parse(detail)?.error?.message ?? detail; } catch { /* plain text */ }
    throw new Error(`${p.label}: ${String(msg).slice(0, 200) || res.status}`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  /** One SSE line; false at [DONE]. */
  const line = (raw: string): boolean => {
    const l = raw.trim();
    if (!l.startsWith("data:")) return true;
    const data = l.slice(5).trim();
    if (data === "[DONE]") return false;
    let ev: any;
    try { ev = JSON.parse(data); } catch { return true; }
    if (ev.error) throw new Error(`${p.label}: ${ev.error.message ?? "the AI stopped"}`);
    const t = ev.choices?.[0]?.delta?.content;
    if (typeof t === "string" && t) onText(t);
    return true;
  };
  for (;;) {
    const { done, value } = await reader.read();
    // The end: what the decoder still holds, and a last line with no newline after it.
    buf += done ? dec.decode() : dec.decode(value, { stream: true });
    for (let nl = buf.indexOf("\n"); nl >= 0; nl = buf.indexOf("\n")) {
      const l = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (!line(l)) return;
    }
    if (done) {
      line(buf);
      return;
    }
  }
}

/** How providers say a model can't take pictures (not "image too large" and the like). */
const NO_VISION = /vision|multimodal|image input|image_url is not supported|does not support image|images? (are|is) not supported|not a multimodal/i;

function safeHost(url: string): string {
  try { return new URL(url).host; } catch { return "your AI server"; }
}
