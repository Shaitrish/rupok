// Settings › AI › Magic pen: which AI draws. One obvious path: the assistant
// they connected, or Rupok Cloud when signed in (nothing to set up for
// either), or "My own key" (provider, key, model).
// Once connected, only what is connected shows; the form is behind Change.

import { For, Show, createSignal } from "solid-js";
import { cloudUser, signIn } from "../cloud/account";
import { liveAgent, liveHasChat, liveHasPen } from "../live";
import { showToast } from "../state";
import type { SettingProps } from "../settings/registry";
import { PEN_PROVIDERS, ownReady, penAi, penBaseUrl, penKey, penModel, penProvider, penRoute, safeUrl, setPenKey, sharedKey } from "./providers";

export function PenAiSection(props: SettingProps) {
  const chosen = () => penAi.read().source || penRoute() || "agent";
  const [editing, setEditing] = createSignal(false);
  const s = penAi.read();
  const [prov, setProv] = createSignal(s.provider);
  const [key, setKey] = createSignal("");
  const [fast, setFast] = createSignal(s.fast);
  const [sharp, setSharp] = createSignal(s.sharp);
  const [base, setBase] = createSignal(s.baseUrl);
  const p = () => penProvider(prov());
  const pick = (id: string) => {
    setProv(id);
    setFast("");
    setSharp("");
    setBase("");
    setKey("");
  };
  const save = () => {
    const k = key().trim();
    if (prov() === "anthropic" && k && !k.startsWith("sk-ant-")) return showToast("That doesn't look like a Claude API key (they start with sk-ant-)");
    if (k) setPenKey(prov(), k);
    penAi.write({ source: "own", provider: prov(), fast: fast().trim(), sharp: sharp().trim(), baseUrl: base().trim() });
    setKey("");
    if (!safeUrl(penBaseUrl()) && penBaseUrl()) return showToast("Use an https:// address: over plain http your key would travel unencrypted (only a server on this computer may use http).");
    if (!ownReady()) return showToast(p().noKey && !p().baseUrl ? "Add the server's address and a model." : p().noKey ? "Add a model." : "Paste your key to finish.");
    setEditing(false);
    showToast("Magic pen connected. The key stays on this device.");
  };
  // Claude, OpenAI and "Other" keys are shared with the chat (Claude's also with
  // handwriting to text): disconnecting the pen leaves them; the rest are the pen's own.
  const remove = () => {
    const id = penAi.read().provider;
    if (!sharedKey(id)) setPenKey(id, "");
    penAi.write({ source: "" });
    setEditing(false);
    showToast(sharedKey(id) ? "The magic pen no longer uses your key. The key stays for the chat (and handwriting); remove it in Settings › AI." : "Key removed");
  };
  const help = () => {
    if (chosen() === "agent") {
      const who = liveAgent() ?? "your AI assistant";
      if (liveHasPen()) return `${who} draws on your own subscription. No key needed.`;
      return liveHasChat() ? "Update the Rupok helper on this computer (or the Rupok app): this version can't draw with your assistant yet." : "Connect Claude, ChatGPT or Gemini above, and the magic pen draws on your own subscription. No key needed.";
    }
    if (chosen() === "cloud") return cloudUser() ? "Rupok Cloud draws on your AI credits. Nothing to set up." : "Sign in to Rupok Cloud to draw on your AI credits.";
    if (ownReady() && !editing()) return `Your ${penProvider().label} key, ${penModel(false)}. Calls go straight there; the key stays on this device.`;
    return "Pick your AI and paste its key. It stays on this device and never goes to Rupok.";
  };
  return (
    <div class="st-connect">
      <div class="st-connect-top">
        <span class="st-dot" classList={{ live: penRoute() !== null }} aria-hidden="true" />
        <div class="st-row-text">
          <div class="st-label" id={props.labelId}>Magic pen AI</div>
          <div class="st-help" id={props.descId} role="status">{help()}</div>
        </div>
        <div class="st-seg" role="radiogroup" aria-labelledby={props.labelId}>
          <For each={[{ v: "agent" as const, l: "My AI assistant" }, { v: "cloud" as const, l: "Rupok Cloud" }, { v: "own" as const, l: "My own key" }]}>
            {(o) => (
              <button type="button" role="radio" aria-checked={chosen() === o.v} classList={{ on: chosen() === o.v }} onClick={() => penAi.write({ source: o.v })}>
                {o.l}
              </button>
            )}
          </For>
        </div>
      </div>
      <Show when={chosen() === "cloud" && !cloudUser()}>
        <div class="st-connect-setup">
          <button type="button" class="st-btn solid" onClick={() => void signIn()}>Sign in to Rupok Cloud</button>
        </div>
      </Show>
      <Show when={chosen() === "own"}>
        <Show
          when={!ownReady() || editing()}
          fallback={
            <div class="st-connect-setup">
              <button type="button" class="st-btn ghost small" onClick={() => setEditing(true)}>Change</button>
              <button type="button" class="st-btn danger small" onClick={remove}>
                {sharedKey(penProvider().id) || penProvider().noKey ? "Disconnect" : "Remove key"}
              </button>
            </div>
          }
        >
          <div class="st-connect-setup">
            <span class="st-select">
              <select aria-label="AI provider" value={prov()} onChange={(e) => pick(e.currentTarget.value)}>
                <For each={PEN_PROVIDERS}>{(o) => <option value={o.id} selected={o.id === prov()}>{o.label}</option>}</For>
              </select>
            </span>
            <Show when={!p().baseUrl || p().noKey}>
              <input class="st-input" aria-label="Server address" placeholder={p().baseUrl || "https://…/v1"} value={base()} onInput={(e) => setBase(e.currentTarget.value)} />
            </Show>
            <input
              class="st-input"
              type="password"
              autocomplete="off"
              spellcheck={false}
              aria-label="API key"
              placeholder={penKey(prov()) ? "Saved on this device" : p().keyHint ?? (p().noKey ? "Key (optional)" : "API key")}
              value={key()}
              onInput={(e) => setKey(e.currentTarget.value)}
              onKeyDown={(e) => e.key === "Enter" && save()}
            />
            <input class="st-input" aria-label="Model" placeholder={p().fast || "Model"} value={fast()} onInput={(e) => setFast(e.currentTarget.value)} />
            <input class="st-input" aria-label="Model for pictures (Fix this, Visualize)" placeholder={p().sharp || "Model for pictures"} value={sharp()} onInput={(e) => setSharp(e.currentTarget.value)} />
            <button type="button" class="st-btn solid" onClick={save}>Save</button>
            <Show when={p().keyUrl}>{(u) => <a class="st-link" href={u()} target="_blank" rel="noopener noreferrer">Get a key</a>}</Show>
            <Show when={p().vision === false}>
              <span class="st-help">This model can't read pictures: Fix this, Visualize and Convert to maths need one that can.</span>
            </Show>
          </div>
        </Show>
      </Show>
    </div>
  );
}
