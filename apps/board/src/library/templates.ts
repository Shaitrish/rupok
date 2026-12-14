// Templates for new lessons. Every page is a 16:9 slide; a template picks
// the page pattern and how many pages to start with. The page colour is
// chosen separately (New lesson dialog), dark unless the teacher saved a
// default page design.

import { type DesignTarget, applyDesignDefault, designDefault } from "../design";

export type TemplateId = "blank" | "slides" | "lined" | "grid";

export interface Template {
  id: TemplateId;
  label: string;
  hint: string;
  pattern: "plain" | "grid" | "dots" | "lines";
  pages: number;
}

export const TEMPLATES: Template[] = [
  { id: "blank", label: "Blank", hint: "One plain page", pattern: "plain", pages: 1 },
  { id: "slides", label: "16:9 slides", hint: "Five blank slides", pattern: "plain", pages: 5 },
  { id: "lined", label: "Lined", hint: "Ruled lines for writing", pattern: "lines", pages: 1 },
  { id: "grid", label: "Grid", hint: "Squares for maths and graphs", pattern: "grid", pages: 1 },
];

/** The page colour of a new lesson without a saved default: Blackboard
 * (near black, BOARD_COLORS in state.ts). Rupok is dark first. */
export const DEFAULT_PAGE = 0x17191cff;

/** Where the New lesson dialog starts: the teacher's default page design, else a dark blank page. */
export function startLook(): { bg: number; template: TemplateId } {
  const s = designDefault()?.style;
  const template = s?.pattern === "lines" ? "lined" : s?.pattern === "grid" ? "grid" : "blank";
  return { bg: s?.bg_color ?? DEFAULT_PAGE, template };
}

/** The parts of the board a template needs. */
export interface TemplateTarget extends DesignTarget {
  new_lesson(title: string): void;
  add_page(pattern: string): number;
  goto_page(i: number): boolean;
}

/** Start a new lesson on the board from a template on `bg` pages, with the
 * teacher's default page design (design.ts): its branding and background
 * image always, with the template's pattern and the chosen colour on top. */
export function applyTemplate(board: TemplateTarget, title: string, id: TemplateId, bg = startLook().bg) {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[0];
  board.new_lesson(title);
  for (let i = 1; i < t.pages; i++) board.add_page(t.pattern);
  const look = { pattern: t.pattern, bg_color: bg };
  if (!applyDesignDefault(board, { style: true, look })) {
    board.set_page_style_json(JSON.stringify({ ...look, background: null }), true);
    board.forget_history();
  }
  board.goto_page(0);
}
