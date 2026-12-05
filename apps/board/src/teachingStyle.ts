// The teacher's teaching style: how they like their slides (Markdown, e.g.
// "Bangla headings, English terms in brackets; one idea per slide; 40px+
// text; a check question every 3 slides"). The teacher's AI reads it before
// making slides and updates it when the teacher gives feedback
// (`get_teaching_style` / `set_teaching_style`, docs/ai-agents.md). It is a
// content preference, not a permission: agents may change it; the teacher
// edits it in Settings → AI → Teaching style.
//
// Kept on this device (the CLI keeps its own copy as teaching-style.md in the
// workspace, crates/rupok-cli/src/mcp_agent.rs).

import { createSignal } from "solid-js";

export const MAX_TEACHING_STYLE = 32 * 1024;
const KEY = "rupok.teachingStyle.v1";

function load(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

const [style, setStyleSignal] = createSignal(typeof localStorage === "undefined" ? "" : load());
export const teachingStyle = style;

/** Replace it. Returns an error message (too long), or null. */
export function setTeachingStyle(markdown: string): string | null {
  if (typeof markdown !== "string") return "markdown must be text";
  if (new TextEncoder().encode(markdown).length > MAX_TEACHING_STYLE) return `the teaching style is over ${MAX_TEACHING_STYLE / 1024} KiB; keep it to the preferences that matter`;
  setStyleSignal(markdown);
  try {
    if (markdown.trim()) localStorage.setItem(KEY, markdown);
    else localStorage.removeItem(KEY);
  } catch { /* storage unavailable: lasts for this page */ }
  return null;
}
