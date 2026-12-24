// Rupok's board icons (icons/rupok/<name>.svg) from Phosphor Icons (MIT):
// the Bold weight's outline in ink (currentColor) over the Duotone weight's
// fill layer (class "a"), coloured per tool like FigJam's toolbar: pen mint,
// highlighter yellow, eraser red, shapes blue… (class "h-<hue>", colours in
// styles.css → .icon.rp, tuned per theme). The outline carries the contrast
// on light and dark; the fill only adds colour, so it never has to stand out
// against the surface on its own.
//
//   npm pack @phosphor-icons/core && tar xzf phosphor-icons-core-*.tgz
//   node apps/board/scripts/gen-rupok-icons.mjs package/assets
import { readFileSync, writeFileSync } from "node:fs";

const assets = process.argv[2] || process.exit(console.error("usage: gen-rupok-icons.mjs <@phosphor-icons/core>/assets") || 1);
const OUT = new URL("../icons/rupok/", import.meta.url);

// Rupok name → Phosphor name. Names match the Solar names (Icon.tsx) plus the Rupok-only ones.
const MAP = {
  addPage: "file-plus", ai: "chat-circle", arrow: "arrow-up-right", audio: "music-notes", broom: "broom",
  camera3d: "camera-rotate", celebrate: "confetti", close: "x", cube: "cube", download: "download-simple",
  down: "caret-down", duplicate: "copy", duster: "hand-palm", ellipse: "circle", eraser: "eraser",
  exit: "sign-out", export: "export", eye: "eye", file: "file", folder: "folder",
  front: "selection-foreground", fullscreen: "corners-out", globe: "globe", group: "bounding-box", grow: "arrows-out-simple",
  hand: "hand", heart: "heart", help: "question", highlighter: "highlighter", image: "image",
  import: "tray-arrow-down", info: "info", insert: "plus-square", interact: "hand-pointing", keyboard: "keyboard",
  laser: "target", layers: "stack", library: "books", line: "line-segment", menu: "list",
  merge: "arrows-merge", mic: "microphone", monitor: "chalkboard-teacher", moon: "moon", more: "dots-three-outline",
  mute: "speaker-slash", nextNew: "plus-circle", next: "caret-right", object: "atom", openLink: "arrow-square-out",
  open: "folder-open", organise: "squares-four", overlay: "picture-in-picture", pages: "files", palette: "palette",
  pause: "pause", pdf: "file-pdf", pen: "pen-nib", pin: "push-pin", pipette: "eyedropper",
  play: "play", plus: "plus", prev: "caret-left", print: "printer", recognize: "magic-wand",
  rect: "square", redo: "arrow-u-up-right", replace: "swap", replay: "clock-counter-clockwise", restart: "arrow-clockwise",
  save: "floppy-disk", search: "magnifying-glass", select: "lasso", settings: "gear-six", shapes: "shapes",
  share: "share-network", shrink: "arrows-in-simple", sidebar: "sidebar-simple", smartink: "scribble-loop", stamp: "stamp",
  star: "star", sun: "sun", text: "text-t", toolbox: "toolbox", totext: "text-aa",
  trash: "trash", undo: "arrow-u-up-left", ungroup: "selection-slash", up: "caret-up", video: "film-strip",
  // Prepare's editing controls (EditControls.tsx).
  edit: "pencil-simple", check: "check", crop: "crop", adjust: "sliders-horizontal", flipH: "flip-horizontal", flipV: "flip-vertical",
  lock: "lock-simple", unlock: "lock-simple-open", back: "selection-background", arrange: "arrows-out-cardinal",
  alignLeft: "align-left", alignCenter: "align-center-horizontal", alignRight: "align-right",
  alignTop: "align-top", alignMiddle: "align-center-vertical", alignBottom: "align-bottom",
  spreadH: "columns", spreadV: "rows",
  textLeft: "text-align-left", textCenter: "text-align-center", textRight: "text-align-right",
  voiceText: "subtitles", volume: "speaker-high", zoomIn: "magnifying-glass-plus", zoomOut: "magnifying-glass-minus",
};

// Fill colour by meaning; anything not listed is mint (the accent).
const HUE = {
  blue: ["select", "shapes", "rect", "ellipse", "file", "pages", "duplicate", "group", "ungroup", "front", "layers", "sidebar", "organise",
    "fullscreen", "grow", "shrink", "image", "globe", "exit", "openLink", "insert", "zoomIn", "zoomOut", "search", "cube", "camera3d", "keyboard", "info", "share",
    "crop", "back", "arrange", "alignLeft", "alignCenter", "alignRight", "alignTop", "alignMiddle", "alignBottom", "spreadH", "spreadV"],
  sun: ["highlighter", "recognize", "help", "star", "sun", "moon", "celebrate"],
  red: ["eraser", "stamp", "trash", "broom", "duster", "laser", "heart", "mute", "pdf", "video"],
  orange: ["hand", "monitor", "audio", "volume", "pipette", "palette", "interact", "library"],
  gray: ["settings", "restart", "replace", "print", "eye", "merge", "adjust", "lock", "unlock"],
};
const hueOf = Object.fromEntries(Object.entries(HUE).flatMap(([h, ns]) => ns.map((n) => [n, h])));

// Line-only glyphs: a fill behind them reads as a blob, not a part.
const NO_TINT = new Set(["arrow", "check", "close", "down", "line", "menu", "more", "next", "plus", "prev", "restart", "up", "textLeft", "textCenter", "textRight"]);

const inner = (s) => /<svg[^>]*>([\s\S]*)<\/svg>/.exec(s)[1].trim();
for (const [name, ph] of Object.entries(MAP)) {
  const bold = inner(readFileSync(`${assets}/bold/${ph}-bold.svg`, "utf8"));
  const cls = hueOf[name] ? `a h-${hueOf[name]}` : "a";
  const tintOf = (n) => [...readFileSync(`${assets}/duotone/${n}-duotone.svg`, "utf8").matchAll(/<path d="([^"]+)" opacity="0\.2"\/>/g)]
    .map((m) => `<path class="${cls}" d="${m[1]}"/>`).join("");
  const tint = NO_TINT.has(name) ? "" : tintOf(ph);
  // AI: a speech bubble with an ink spark inside ("talk to your AI", what the button opens).
  const extra = name === "ai" ? `<g transform="translate(78 76) scale(.4)">${inner(readFileSync(`${assets}/fill/sparkle-fill.svg`, "utf8"))}</g>` : "";
  // 256 → 24: Phosphor's grid scaled to the board's 24 px icon box.
  writeFileSync(new URL(`${name}.svg`, OUT), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><g transform="scale(.09375)">${tint}${bold}${extra}</g></svg>\n`);
}
console.log(`${Object.keys(MAP).length} icons → icons/rupok/`);
