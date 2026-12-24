// Prepare's editing controls, in the selection toolbar (Selection.tsx): crop,
// adjust and replace a picture; the face, weight, alignment and spacing of
// text; line up, order and lock. Teach and Student view never show them.
//
// Every button runs the live operation the AI's tools run (rupok-live op.rs),
// as the teacher: one undo step, the same rules, no second way to do it.

import { For, Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { controller } from "../controller";
import { type DomItem, camera, guides, items, revision, selectionIds, selectionMeta, showToast } from "../state";
import { FACES, LINE, type TextAlign, type TextFace, type TextStyle } from "../handFont";
import { type Box, type Crop, type EditArgs, FULL, type PictureEdit, changed, cropBox, mirrored, turn } from "../pictureEdit";
import { type PictureItem, addPicture, drawPicture, editImage, endPreview, opError, pictureOn, previewPicture, recipeOf, replaced, writePicture } from "../pictures";
import { type AnyIconName, Icon } from "./Icon";
import { type Geom, type Handle, resizeGeom } from "./Selection";
import "./EditControls.css";

/** Run one live operation as the teacher. */
export function run(op: Record<string, unknown>): any {
  try {
    const r = JSON.parse(controller.board.live_apply(JSON.stringify(op), ""));
    controller.sync(true);
    return r;
  } catch (e) {
    showToast(opError(e), 4000);
  }
}

const pageNow = () => controller.board.page_index() + 1;
const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Put a panel where it covers neither the toolbar nor what is being changed,
 * inside the free part of the board. It then stays put while it is open: the
 * toolbar follows the item, a button under the finger must not. */
function placed(el: HTMLElement) {
  let at: [number, number] | null = null;
  const place = () => {
    const bar = el.closest<HTMLElement>(".sel-bar");
    if (!bar?.isConnected) return;
    const b = bar.getBoundingClientRect();
    if (!at) {
      const f = document.querySelector(".sel-frame")?.getBoundingClientRect() ?? b;
      const [w, h, gap] = [el.offsetWidth, el.offsetHeight, 8];
      const [top, right, bottom, left] = controller.insets;
      const [x1, y1] = [innerWidth - right - w, innerHeight - bottom - h];
      const inX = (x: number) => Math.max(left, Math.min(x1, x)), inY = (y: number) => Math.max(top, Math.min(y1, y));
      const mid = inX(b.left + b.width / 2 - w / 2);
      const updown = [[mid, b.top - gap - h], [mid, b.bottom + gap]];
      const beside = [[b.right + gap, inY(b.top)], [b.left - gap - w, inY(b.top)]];
      const spots = [
        ...(bar.classList.contains("vertical") ? [...beside, ...updown] : [...updown, ...beside]),
        [f.right + 2 * gap, inY(f.top)], [f.left - 2 * gap - w, inY(f.top)],
        [inX(f.left), f.bottom + 2 * gap], [inX(f.left), f.top - 2 * gap - h],
      ];
      const clear = ([x, y]: number[], r: DOMRect) => x >= r.right || x + w <= r.left || y >= r.bottom || y + h <= r.top;
      const fits = spots.filter(([x, y]) => x >= left && x <= x1 && y >= top && y <= y1 && clear([x, y], b));
      // A phone has no such spot: the top or the bottom, where less of it is hidden.
      const hides = (y: number) => Math.min(y + h, f.bottom) - Math.max(y, f.top);
      const [x, y] = fits.find((s) => clear(s, f)) ?? fits[0] ?? [mid, hides(top) <= hides(y1) ? top : inY(y1)];
      at = [x, y];
    }
    el.style.left = `${at[0] - b.left}px`;
    el.style.top = `${at[1] - b.top}px`;
  };
  // The toolbar settles a frame after the item or the view changed.
  createEffect(() => {
    revision();
    camera();
    requestAnimationFrame(() => requestAnimationFrame(place));
  });
}

function IconButton(props: { icon: AnyIconName; label: string; on?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      class="btn icon"
      classList={{ on: !!props.on }}
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.on}
      disabled={props.disabled}
      onClick={() => props.onClick()}
    >
      <Icon name={props.icon} />
    </button>
  );
}

/** A slider that shows its effect while it moves and writes once, on release. */
function Slide(props: { label: string; min: number; max: number; step: number; value: number; text: (v: number) => string; onMove?: (v: number) => void; onSet: (v: number) => void }) {
  const [draft, setDraft] = createSignal<number | null>(null);
  const v = () => draft() ?? props.value;
  return (
    <label class="edit-slide">
      <span>{props.label}</span>
      <input
        class="slider"
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={v()}
        aria-valuetext={props.text(v())}
        onInput={(e) => {
          setDraft(Number(e.currentTarget.value));
          props.onMove?.(draft()!);
        }}
        onChange={(e) => {
          props.onSet(Number(e.currentTarget.value));
          setDraft(null);
        }}
      />
      <output>{props.text(v())}</output>
    </label>
  );
}

// ---------------------------------------------------------------- pictures

/** The picture being cropped. */
export const [cropping, setCropping] = createSignal<string | null>(null);

/** A change to the selected picture; says why when it cannot be made. */
async function edit(it: DomItem, args: () => EditArgs) {
  const to = { item_id: it.id, page: pageNow() };
  try {
    await editImage(controller, () => {
      const a = args();
      // Seen at once; packing the finished picture takes a moment longer.
      void previewPicture(controller, it.id, changed(recipeOf(controller, { asset: it.asset!, edit: it.edit }), a)).catch(() => {});
      return { ...a, ...to };
    }, "");
  } catch (e) {
    showToast(opError(e), 4000);
  }
  await endPreview(it.id);
}

async function replacePicture(it: DomItem, f: File) {
  try {
    const { page, item } = pictureOn(controller, undefined, it.id);
    const src = await addPicture(controller, new Uint8Array(await f.arrayBuffer()));
    await writePicture(controller, page, item, await replaced(controller, item, src), undefined);
  } catch (e) {
    showToast(opError(e), 4000);
  }
}

export function PictureButtons(props: { item: DomItem; open: boolean; onOpen: (o: boolean) => void }) {
  let file!: HTMLInputElement;
  return (
    <>
      <button class="btn totext" title="Crop" onClick={() => setCropping(props.item.id)}>
        <Icon name="crop" />
        <span>Crop</span>
      </button>
      <button class="btn totext" classList={{ on: props.open }} title="Invert, remove white, brightness, corners…" aria-expanded={props.open} onClick={() => props.onOpen(!props.open)}>
        <Icon name="adjust" />
        <span>Adjust</span>
      </button>
      <IconButton icon="replace" label="Replace the picture" onClick={() => file.click()} />
      <input
        ref={file}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) void replacePicture(props.item, f);
        }}
      />
    </>
  );
}

export function PicturePanel(props: { item: DomItem }) {
  const e = (): PictureEdit => recipeOf(controller, { asset: props.item.asset!, edit: props.item.edit });
  const flip = (k: "h" | "v") => {
    const has = (x: "h" | "v") => !!e().flip?.includes(x) !== (x === k);
    void edit(props.item, () => ({ flip: `${has("h") ? "h" : ""}${has("v") ? "v" : ""}` || "none" }));
  };
  const slide = (label: string, key: "brightness" | "contrast" | "opacity" | "corners" | "white_tolerance", value: number, min: number, max: number, text = pct) => (
    <Slide
      label={label}
      min={min}
      max={max}
      step={0.01}
      value={value}
      text={text}
      onMove={(v) => void previewPicture(controller, props.item.id, changed(e(), { [key]: v })).catch(() => {})}
      onSet={(v) => void edit(props.item, () => ({ [key]: v }))}
    />
  );
  return (
    <div ref={placed} class="sel-palette edit-panel" role="group" aria-label="Adjust the picture">
      <div class="edit-row">
        <button class="btn edit-chip" classList={{ on: !!e().invert }} aria-pressed={!!e().invert} title="Light becomes dark and dark light; colours stay" onClick={() => void edit(props.item, () => ({ invert: !e().invert }))}>
          <span class="edit-invert" aria-hidden="true" />Invert
        </button>
        <button class="btn edit-chip" classList={{ on: e().white !== undefined }} aria-pressed={e().white !== undefined} title="Make a plain white background see-through" onClick={() => void edit(props.item, () => ({ remove_white: e().white === undefined }))}>
          <span class="edit-clear" aria-hidden="true" />Remove white
        </button>
        <span class="edit-gap" />
        <IconButton icon="flipH" label="Flip left to right" on={!!e().flip?.includes("h")} onClick={() => flip("h")} />
        <IconButton icon="flipV" label="Flip upside down" on={!!e().flip?.includes("v")} onClick={() => flip("v")} />
      </div>
      <Show when={e().white !== undefined}>{slide("White", "white_tolerance", e().white!, 0.02, 0.6)}</Show>
      {slide("Brightness", "brightness", e().brightness ?? 1, 0.2, 2)}
      {slide("Contrast", "contrast", e().contrast ?? 1, 0.2, 2)}
      {slide("Opacity", "opacity", e().opacity ?? 1, 0.1, 1)}
      {slide("Corners", "corners", e().radius ?? 0, 0, 0.5, (v) => pct(v * 2))}
      <button class="btn edit-reset" disabled={!props.item.edit} onClick={() => void edit(props.item, () => ({ reset: true }))}>
        <Icon name="restart" size={18} />Original picture
      </button>
    </div>
  );
}

const HANDLES: Handle[] = ["n", "e", "s", "w", "nw", "ne", "se", "sw"];

/** The whole picture, faded, with a window over the part that stays. */
export function CropLayer() {
  const item = createMemo(() => items.find((i) => i.id === cropping()));
  return <Show when={item()?.id && item()!.asset} keyed>{(_asset) => <Cropper pic={pictureOn(controller, undefined, item()!.id)} />}</Show>;
}

function Cropper(props: { pic: { page: number; item: PictureItem } }) {
  const { page, item } = props.pic;
  const recipe = recipeOf(controller, item);
  const from: Crop = recipe.crop ?? FULL;
  const full: Box = cropBox(item.box, from, FULL, recipe.flip);
  /** The window, as fractions of the picture as it is seen (flipped). */
  const [win, setWin] = createSignal<Crop>(mirrored(from, recipe.flip));
  const [busy, setBusy] = createSignal(false);
  let holder!: HTMLDivElement;

  onMount(() => {
    // The item itself stays out of the way while the whole picture shows.
    const el = document.querySelector<HTMLElement>(`.world [data-item="${CSS.escape(item.id)}"]`);
    if (el) el.style.visibility = "hidden";
    onCleanup(() => el && (el.style.visibility = ""));
    drawPicture(controller, { ...recipe, crop: undefined, radius: undefined, opacity: undefined }, 1600)
      .then((c) => holder?.prepend(c))
      .catch((e) => (showToast(opError(e), 4000), setCropping(null)));
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && e.key !== "Enter") return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Enter") void done();
      else setCropping(null);
    };
    window.addEventListener("keydown", key, true);
    onCleanup(() => window.removeEventListener("keydown", key, true));
  });

  const done = async () => {
    if (busy()) return;
    setBusy(true);
    const to = mirrored(win(), recipe.flip);
    if (to.some((v, i) => Math.abs(v - from[i]) > 1e-4)) {
      try {
        await writePicture(controller, page, item, { ...recipe, crop: to }, cropBox(item.box, from, to, recipe.flip));
      } catch (e) {
        showToast(opError(e), 4000);
      }
    }
    setCropping(null);
  };

  /** Drag a handle, or the window itself (`h` null). */
  const start = (h: Handle | null, e: PointerEvent) => {
    if (e.button > 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const z = camera()[2];
    const [x, y, w, hh] = win();
    // In the picture's own units, unturned.
    const s: Geom = { x: x * full.w, y: y * full.h, w: w * full.w, h: hh * full.h };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const [dx, dy] = turn((ev.clientX - e.clientX) / z, (ev.clientY - e.clientY) / z, -(full.rot ?? 0));
      let x0: number, y0: number, x1: number, y1: number;
      if (h) {
        const g = resizeGeom(s, h, dx, dy, false, Math.min(24, s.w, s.h));
        [x0, y0, x1, y1] = [Math.max(0, g.x), Math.max(0, g.y), Math.min(full.w, g.x + g.w), Math.min(full.h, g.y + g.h)];
      } else {
        x0 = Math.min(full.w - s.w, Math.max(0, s.x + dx));
        y0 = Math.min(full.h - s.h, Math.max(0, s.y + dy));
        [x1, y1] = [x0 + s.w, y0 + s.h];
      }
      setWin([x0 / full.w, y0 / full.h, (x1 - x0) / full.w, (y1 - y0) / full.h]);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", end);
      el.removeEventListener("pointercancel", end);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  };

  const at = (v: number) => `${v * 100}%`;
  const place = () => {
    const [cx, cy, z] = camera();
    return { left: (full.x - cx) * z, top: (full.y - cy) * z, w: full.w * z, h: full.h * z };
  };
  /** The bar: under the picture, or inside the bottom edge of the board. */
  const bar = () => {
    const p = place();
    const [, , bottom] = controller.insets;
    return { left: `${Math.min(Math.max(p.left + p.w / 2, 190), window.innerWidth - 190)}px`, top: `${Math.min(p.top + p.h + 16, window.innerHeight - bottom - 60)}px` };
  };
  return (
    <div class="crop-layer">
      <div class="crop-stage" ref={holder} style={{ left: `${place().left}px`, top: `${place().top}px`, width: `${place().w}px`, height: `${place().h}px`, transform: `rotate(${full.rot ?? 0}rad)` }}>
        <div class="crop-shade">
          <div class="crop-hole" style={{ left: at(win()[0]), top: at(win()[1]), width: at(win()[2]), height: at(win()[3]) }} />
        </div>
        <div class="crop-window" style={{ left: at(win()[0]), top: at(win()[1]), width: at(win()[2]), height: at(win()[3]) }} onPointerDown={(e) => start(null, e)}>
          <For each={HANDLES}>{(h) => <div class={`sel-handle ${h}`} role="presentation" onPointerDown={(e) => start(h, e)} />}</For>
        </div>
      </div>
      <div class="cluster surface sel-bar crop-bar" role="toolbar" aria-label="Crop" style={bar()}>
        <button class="btn" onClick={() => setCropping(null)}>Cancel</button>
        <button class="btn" onClick={() => setWin([...FULL])}>Whole picture</button>
        <button class="btn solid" disabled={busy()} onClick={() => void done()}>Done</button>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------- text

const FONTS: { id: "default" | TextFace | "hand"; label: string; family?: string }[] = [
  { id: "default", label: "Plain" },
  { id: "geometric", label: "Round", family: FACES.geometric },
  { id: "serif", label: "Book", family: FACES.serif },
  { id: "mono", label: "Code", family: FACES.mono },
  { id: "hand", label: "Hand", family: "Atma, var(--font)" },
];
const WEIGHTS = [{ w: 300, label: "Light" }, { w: 500, label: "Normal" }, { w: 700, label: "Bold" }, { w: 900, label: "Heavy" }];
const ALIGNS: { a: TextAlign; icon: AnyIconName; label: string }[] = [
  { a: "left", icon: "textLeft", label: "Align left" },
  { a: "center", icon: "textCenter", label: "Centre" },
  { a: "right", icon: "textRight", label: "Align right" },
];

/** The selected text items (stamps and maths have a look of their own). */
export const selectedTexts = () => {
  const ids = new Set(selectionIds());
  return items.filter((i) => ids.has(i.id) && i.kind === "text" && !i.stamp && !i.latex);
};

export function TextPanel() {
  const first = () => selectedTexts()[0];
  const style = (): TextStyle => first()?.style ?? {};
  const font = () => (first()?.hand ? "hand" : style().font ?? "default");
  const weight = () => style().weight ?? (first()?.hand ? 300 : 500);
  const set = (v: Record<string, unknown>) => run({ op: "restyle_items", item_ids: selectedTexts().map((i) => i.id), ...v });
  /** Show a slider's value on the page while it moves. */
  const show = (prop: string, v: string) => {
    for (const i of selectedTexts()) document.querySelector<HTMLElement>(`.world [data-item="${CSS.escape(i.id)}"]`)?.style.setProperty(prop, v);
  };
  const size = (k: 1 | -1) => {
    const s = first()?.size ?? 40;
    const step = s < 40 ? 2 : s < 100 ? 4 : 10;
    set({ text_size: Math.min(600, Math.max(8, Math.round(s / step) * step + k * step)) });
  };
  return (
    <div ref={placed} class="sel-palette edit-panel" role="group" aria-label="Text style">
      <div class="seg edit-seg" role="radiogroup" aria-label="Font">
        <For each={FONTS}>
          {(f) => (
            <button role="radio" aria-checked={font() === f.id} classList={{ on: font() === f.id }} style={{ "font-family": f.family }} onClick={() => set({ font: f.id })}>
              {f.label}
            </button>
          )}
        </For>
      </div>
      <div class="seg edit-seg" role="radiogroup" aria-label="Weight">
        <For each={WEIGHTS}>
          {(w) => (
            <button role="radio" aria-checked={weight() === w.w} classList={{ on: weight() === w.w }} style={{ "font-weight": w.w }} onClick={() => set({ weight: w.w })}>
              {w.label}
            </button>
          )}
        </For>
      </div>
      <div class="edit-row">
        <For each={ALIGNS}>{(a) => <IconButton icon={a.icon} label={a.label} on={(style().align ?? "left") === a.a} onClick={() => set({ align: a.a })} />}</For>
        <span class="edit-gap" />
        <button class="btn icon" title="Smaller text" aria-label="Smaller text" onClick={() => size(-1)}><span class="edit-a small">A</span></button>
        <output class="edit-size" aria-live="polite">{Math.round(first()?.size ?? 0)}</output>
        <button class="btn icon" title="Larger text" aria-label="Larger text" onClick={() => size(1)}><span class="edit-a">A</span></button>
      </div>
      <Slide label="Lines" min={0.8} max={2.5} step={0.05} value={style().line ?? LINE} text={(v) => v.toFixed(2)} onMove={(v) => show("line-height", String(v))} onSet={(v) => set({ line_height: v })} />
      <Slide label="Letters" min={-0.05} max={0.5} step={0.01} value={style().spacing ?? 0} text={pct} onMove={(v) => show("letter-spacing", `${v}em`)} onSet={(v) => set({ letter_spacing: v })} />
    </div>
  );
}

// ----------------------------------------------------------------- arrange

const ALIGN_ITEMS: { icon: AnyIconName; label: string; align: string }[] = [
  { icon: "alignLeft", label: "Left edges", align: "left" },
  { icon: "alignCenter", label: "Centre across", align: "center" },
  { icon: "alignRight", label: "Right edges", align: "right" },
  { icon: "alignTop", label: "Top edges", align: "top" },
  { icon: "alignMiddle", label: "Middle down", align: "middle" },
  { icon: "alignBottom", label: "Bottom edges", align: "bottom" },
];

export function ArrangePanel(props: { onClose: () => void }) {
  const ids = () => selectionIds();
  // One item, or one group, lines up with the slide; several with each other.
  const many = () => selectionMeta().count > 1 && !selectionMeta().grouped;
  const [slide, setSlide] = createSignal(false);
  const line = (v: object) => run({ op: "align_items", item_ids: ids(), relative_to: many() && !slide() ? "items" : "page", ...v });
  return (
    <div ref={placed} class="sel-palette edit-panel" role="group" aria-label="Arrange">
      <Show when={many()} fallback={<p class="edit-note">Line up with the slide</p>}>
        <div class="seg edit-seg" role="radiogroup" aria-label="Line up with">
          <button role="radio" aria-checked={!slide()} classList={{ on: !slide() }} onClick={() => setSlide(false)}>With each other</button>
          <button role="radio" aria-checked={slide()} classList={{ on: slide() }} onClick={() => setSlide(true)}>With the slide</button>
        </div>
      </Show>
      <div class="edit-row">
        <For each={ALIGN_ITEMS}>{(a) => <IconButton icon={a.icon} label={a.label} onClick={() => line({ align: a.align })} />}</For>
      </div>
      <Show when={many() && selectionMeta().count > 2}>
        <div class="edit-row">
          <button class="btn edit-chip" onClick={() => line({ distribute: "horizontal" })}><Icon name="spreadH" />Space across</button>
          <button class="btn edit-chip" onClick={() => line({ distribute: "vertical" })}><Icon name="spreadV" />Space down</button>
        </div>
      </Show>
      <div class="edit-row">
        <button class="btn edit-chip" onClick={() => run({ op: "reorder_items", item_ids: ids(), to: "front" })}><Icon name="front" />To front</button>
        <button class="btn edit-chip" onClick={() => run({ op: "reorder_items", item_ids: ids(), to: "back" })}><Icon name="back" />To back</button>
        <button class="btn edit-chip" title="Nothing moves or erases it until you unlock it" onClick={() => (props.onClose(), run({ op: "lock_items", item_ids: ids() }))}><Icon name="lock" />Lock</button>
      </div>
    </div>
  );
}

/** All a locked selection offers. */
export function LockedBar() {
  return (
    <button class="btn totext edit-unlock" title="Unlock to move or change it" onClick={() => run({ op: "lock_items", item_ids: selectionIds(), locked: false })}>
      <Icon name="unlock" />
      <span>Unlock</span>
    </button>
  );
}

// ------------------------------------------------------------------ guides

/** Lines a dragged item snapped to (engine/snap.rs), in screen space. */
export function Guides() {
  const lines = createMemo(() => {
    const [cx, cy, z] = camera();
    const g = guides();
    const out: Geom[] = [];
    for (let i = 0; i + 3 < g.length; i += 4) out.push({ x: (g[i] - cx) * z, y: (g[i + 1] - cy) * z, w: (g[i + 2] - g[i]) * z, h: (g[i + 3] - g[i + 1]) * z });
    return out;
  });
  return <For each={lines()}>{(l) => <div class="snap-guide" style={{ left: `${l.x}px`, top: `${l.y}px`, width: `${Math.max(1.5, l.w)}px`, height: `${Math.max(1.5, l.h)}px` }} />}</For>;
}
