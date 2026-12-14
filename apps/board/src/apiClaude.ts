// One API-chat turn on Claude (apiChat.ts): a streaming tool-use loop,
// browser-direct with the teacher's own key (it goes only to
// api.anthropic.com). The long system prompt and tool list are cached.

import Anthropic from "@anthropic-ai/sdk";
import type {
  BetaContentBlockParam, BetaImageBlockParam, BetaMessage, BetaMessageParam, BetaTextBlockParam, BetaTool,
  BetaToolResultBlockParam, BetaToolUseBlock,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { SYSTEM_PROMPT, TOOLS } from "./apiTools";
import type { ToolOut, TurnIO } from "./apiChat";

const TOOL_LIST: BetaTool[] = TOOLS.map((t) => ({
  name: t.name, description: t.description, input_schema: t.input_schema,
  // Smart Object HTML is long: stream it as it is written.
  eager_input_streaming: true,
}));

/** Context window of the current Claude models. */
const CONTEXT = 1_000_000;
/** Tool rounds in one turn before stopping (a runaway loop costs the teacher money). */
const MAX_ROUNDS = 40;

function userContent(io: TurnIO): BetaContentBlockParam[] {
  const out: BetaContentBlockParam[] = [];
  for (const p of io.parts) {
    if (p.type === "image") out.push({ type: "image", source: { type: "base64", media_type: p.mime as "image/png", data: p.data } });
    else if (p.type === "pdf") out.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: p.data }, title: p.name });
    else out.push({ type: "text", text: p.text });
  }
  out.push({ type: "text", text: io.text });
  return out;
}

function result(id: string, o: ToolOut): BetaToolResultBlockParam {
  const content: (BetaTextBlockParam | BetaImageBlockParam)[] = [{ type: "text", text: o.text }];
  if (o.image) content.push({ type: "image", source: { type: "base64", media_type: "image/png", data: o.image } });
  return { type: "tool_result", tool_use_id: id, content, ...(o.error ? { is_error: true } : {}) };
}

/** Say what went wrong in a teacher's words. */
function plain(e: unknown): unknown {
  const say = (teacher: string) => Object.assign(new Error(teacher), { teacher });
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return say("Claude did not accept the API key. Check it in the AI panel (it starts with sk-ant-).");
  if (e instanceof Anthropic.PaymentRequiredError) return say("Your Anthropic account is out of credit. Add credit at console.anthropic.com, then try again.");
  if (e instanceof Anthropic.RateLimitError) return say("Claude is busy (rate limit). Wait a moment and try again.");
  if (e instanceof Anthropic.NotFoundError) return say("This Claude model is not available on your account. Pick another model.");
  if (e instanceof Anthropic.APIConnectionError) return say("No connection to api.anthropic.com. Check the internet connection.");
  return e;
}

export async function runClaude(io: TurnIO): Promise<string> {
  const client = new Anthropic({ apiKey: io.key, dangerouslyAllowBrowser: true, maxRetries: 2 });
  const messages = io.history as BetaMessageParam[];
  messages.push({ role: "user", content: userContent(io) });
  // Server-side fallback when a safety classifier declines (not offered for Haiku).
  const fallback = io.model.startsWith("claude-haiku") ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  let jsonRetries = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const stream = client.beta.messages.stream(
      {
        model: io.model,
        max_tokens: 64000,
        system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        tools: TOOL_LIST,
        thinking: { type: "adaptive", display: "summarized" },
        // Caches the conversation so far, so each tool round re-reads it cheaply.
        cache_control: { type: "ephemeral" },
        messages,
        ...fallback,
      },
      { signal: io.signal },
    );
    stream.on("text", (d) => io.say(d));
    stream.on("thinking", (d) => io.think(d));
    let message: BetaMessage;
    try {
      message = await stream.finalMessage();
      jsonRetries = 0;
    } catch (e) {
      // A tool input that streamed as broken JSON: ask again (API errors are real).
      if (!(e instanceof Anthropic.APIError) && !io.signal.aborted && jsonRetries++ < 2) continue;
      throw plain(e);
    }
    const u = message.usage;
    io.usage((u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0), CONTEXT);

    if (message.stop_reason === "refusal") { messages.push({ role: "assistant", content: message.content }); return "refusal"; }
    if (message.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: message.content }); continue; }
    const uses = message.content.filter((b): b is BetaToolUseBlock => b.type === "tool_use");
    if (!uses.length) {
      messages.push({ role: "assistant", content: message.content });
      return message.stop_reason === "max_tokens" ? "max_tokens" : "end_turn";
    }
    // A tool input cut off at max_tokens may parse as a partial object: never run it.
    if (message.stop_reason === "max_tokens") return "max_tokens";

    const results: BetaToolResultBlockParam[] = [];
    for (const b of uses) results.push(result(b.id, await io.call(b.id, b.name, b.input)));
    if (io.signal.aborted) return "cancelled";
    // The assistant turn and its results go in together, so a stopped turn never leaves a dangling tool call.
    messages.push({ role: "assistant", content: message.content }, { role: "user", content: results });
  }
  return "max_turn_requests";
}
