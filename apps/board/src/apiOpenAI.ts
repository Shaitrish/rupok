// One API-chat turn on OpenAI or any OpenAI-style server (Chat Completions
// with tools: OpenRouter, Groq, Ollama, LM Studio…), browser-direct with the
// teacher's own key. See apiChat.ts.
//
// ponytail: not streamed (each round's text shows when the round ends; tool
// cards still show the work as it happens). Stream it if teachers find the
// wait long.

import { SYSTEM_PROMPT, TOOLS } from "./apiTools";
import type { TurnIO } from "./apiChat";

const TOOL_LIST = TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } }));
const MAX_ROUNDS = 40;

type Part = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

function userContent(io: TurnIO): Part[] {
  const out: Part[] = [];
  for (const p of io.parts) {
    if (p.type === "image") out.push({ type: "image_url", image_url: { url: `data:${p.mime};base64,${p.data}` } });
    else if (p.type === "pdf") out.push({ type: "text", text: `(The PDF ${p.name} was attached, but this AI cannot read PDFs here.)` });
    else out.push({ type: "text", text: p.text });
  }
  out.push({ type: "text", text: io.text });
  return out;
}

const say = (teacher: string) => Object.assign(new Error(teacher), { teacher });

async function complete(io: TurnIO, messages: unknown[]): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${io.baseUrl}/chat/completions`, {
      method: "POST",
      signal: io.signal,
      headers: { "content-type": "application/json", ...(io.key ? { authorization: `Bearer ${io.key}` } : {}) },
      body: JSON.stringify({ model: io.model, messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages], tools: TOOL_LIST }),
    });
  } catch (e) {
    if (io.signal.aborted) throw e;
    throw say(`No connection to ${new URL(io.baseUrl).host}. Check the address and the internet connection. A server on this computer must allow requests from this page (CORS).`);
  }
  if (res.status === 401 || res.status === 403) throw say("The AI service did not accept the API key. Check it in the AI panel.");
  if (res.status === 429) throw say("The AI service is busy or your account is out of credit. Try again in a moment.");
  if (res.status === 404) throw say(`The model "${io.model}" was not found. Check its name in the AI panel.`);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw say(body?.error?.message ?? `The AI service answered with an error (${res.status}).`);
  return body;
}

export async function runOpenAI(io: TurnIO): Promise<string> {
  const messages = io.history as any[];
  messages.push({ role: "user", content: userContent(io) });
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const body = await complete(io, messages);
    const choice = body?.choices?.[0];
    const msg = choice?.message ?? { role: "assistant", content: "" };
    if (msg.content) io.say(String(msg.content));
    const calls: any[] = msg.tool_calls ?? [];
    if (!calls.length) {
      messages.push({ role: "assistant", content: msg.content ?? "" });
      return choice?.finish_reason === "length" ? "max_tokens" : "end_turn";
    }
    const results: any[] = [];
    const pictures: Part[] = [];
    for (const c of calls) {
      let input: unknown;
      try { input = JSON.parse(c.function?.arguments || "{}"); } catch { input = null; }
      const out = input === null
        ? { text: "The arguments were not valid JSON. Call the tool again.", error: true }
        : await io.call(c.id, c.function?.name ?? "", input);
      results.push({ role: "tool", tool_call_id: c.id, content: out.text });
      if (out.image) pictures.push({ type: "image_url", image_url: { url: `data:image/png;base64,${out.image}` } });
    }
    if (io.signal.aborted) return "cancelled";
    // Tool messages take text only: pictures (snapshots) follow as a user message.
    messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: calls }, ...results);
    if (pictures.length) messages.push({ role: "user", content: [{ type: "text", text: "The snapshot you asked for:" }, ...pictures] });
  }
  return "max_turn_requests";
}
