import { createContext, useContext } from "solid-js";
import { DRAWN, type DrawnName, ICONS, type IconName, type IconVariant } from "../icons.generated";
import { prefs } from "../state";
import { APP_NAME } from "../brand";

/** "classic": icons inside the Classic islands use our own bolder set
 * (icons/drawn/ci-*.svg), drawn to read from the back of a classroom. */
export const IconSet = createContext<"solar" | "classic">("solar");

/** Solar names → our Classic drawings. */
const CLASSIC: Partial<Record<IconName, DrawnName>> = {
  menu: "ci-menu", monitor: "ci-screen", toolbox: "ci-toolbox", share: "ci-share", search: "ci-search", select: "ci-select",
  pen: "ci-pen", eraser: "ci-eraser", rect: "ci-shapes", hand: "ci-hand", recognize: "ci-recognize", stamp: "ci-stamp",
  ai: "ci-ai", undo: "ci-undo", redo: "ci-redo", plus: "ci-addpage", prev: "ci-prev", next: "ci-next",
};

/** Rupok's own icons (icons/rupok/<name>.svg, made from Phosphor by
 * scripts/gen-rupok-icons.mjs): a bold ink outline (currentColor) over a
 * mint fill (class "a", retinted by CSS: styles.css → .icon.rp), heavy
 * enough to read from the back of a classroom and on a video stream. Read
 * at build time: add a file and it is used. Names match the Solar names; a
 * few are Rupok only (below). */
const RUPOK_SRC = import.meta.glob<string>("../../icons/rupok/*.svg", { query: "?raw", import: "default", eager: true });
const RUPOK: Record<string, string> = {};
for (const [path, src] of Object.entries(RUPOK_SRC)) {
  const body = /^<svg[^>]*>([\s\S]*)<\/svg>\s*$/.exec(src.trim())?.[1];
  if (body) RUPOK[path.slice(path.lastIndexOf("/") + 1, -4)] = body.trim();
}

/** Icons only in the Rupok set; in the Solar styles they show their nearest Solar icon. */
export type RupokOnlyName = "addPage" | "duster" | "magicPen" | "mic" | "nextNew" | "shapes";
const SOLAR_FOR: Record<RupokOnlyName, IconName> = { addPage: "plus", duster: "eraser", magicPen: "smartink", mic: "voiceText", nextNew: "plus", shapes: "rect" };
/** Prepare's editing icons: Rupok's own drawing in every icon style (Solar has none). */
export type EditIconName = "edit" | "check" | "crop" | "adjust" | "flipH" | "flipV" | "lock" | "unlock" | "back" | "arrange" | "alignLeft" | "alignCenter" | "alignRight"
  | "alignTop" | "alignMiddle" | "alignBottom" | "spreadH" | "spreadV" | "textLeft" | "textCenter" | "textRight";
export type AnyIconName = IconName | RupokOnlyName | EditIconName;
const solarName = (n: AnyIconName): IconName => (n in SOLAR_FOR ? SOLAR_FOR[n as RupokOnlyName] : (n as IconName));

/** A board icon: Rupok's own set by default (Settings → Appearance → Icon
 * style "Rupok"); the Solar weights are still there as a choice, and for
 * any name not drawn yet. Active Solar icons render the bold-duotone weight
 * for a clear "on" state; Rupok icons keep their shape and take the active
 * colour (and the mint part) from CSS. */
export function Icon(props: { name: AnyIconName; size?: number; active?: boolean; variant?: IconVariant }) {
  const set = useContext(IconSet);
  // One reactive <svg>: the style (Settings) and the name may change while it is shown.
  const rupok = (): string | undefined => ((!props.variant && prefs().iconStyle === "rupok") || !(solarName(props.name) in ICONS) ? RUPOK[props.name] : undefined);
  /** The Classic islands' own line drawings (icons/drawn/ci-*.svg), for the Line style;
   * Filled shows the solid Solar icons there too, or the two styles look the same. */
  const drawn = (): DrawnName | undefined =>
    (!rupok() && set === "classic" && prefs().iconStyle !== "bold" ? CLASSIC[solarName(props.name)] : undefined);
  const variant = (): IconVariant => {
    if (props.variant) return props.variant;
    // "rupok" falls back to the filled Solar weight for anything not drawn yet.
    const style = prefs().iconStyle;
    const base: IconVariant = style === "rupok" ? "bold" : style;
    return props.active && (base === "linear" || base === "line-duotone" || base === "broken") ? "bold-duotone" : base;
  };
  const body = (): string => {
    const r = rupok();
    if (r) return r;
    const d = drawn();
    return d ? DRAWN[d].body : ICONS[solarName(props.name)][variant()];
  };
  return (
    <svg
      class="icon"
      classList={{ rp: !!rupok(), ci: !!drawn(), on: !!props.active && (!!rupok() || !!drawn()) }}
      viewBox="0 0 24 24"
      width={props.size ?? 20}
      height={props.size ?? 20}
      fill={rupok() ? "currentColor" : undefined}
      aria-hidden="true"
      innerHTML={body()}
    />
  );
}

/** The Rupok mark, "Split": a rounded square cut on the diagonal with the
 * mint half slid away (form changing). The ink half follows the text
 * colour so it works on light and dark. Source of truth: /brand/rupok-mark.svg. */
export function Mark(props: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={props.size ?? 28} height={props.size ?? 28} aria-label={APP_NAME} role="img" class="rp-mark">
      <g stroke-width="4" stroke-linejoin="round">
        <path d="M12 18A6 6 0 0 1 18 12H44L12 44Z" fill="currentColor" stroke="currentColor" />
        <path d="M52 20V46A6 6 0 0 1 46 52H20Z" fill="var(--brand-mint, #20C997)" stroke="var(--brand-mint, #20C997)" />
      </g>
    </svg>
  );
}
