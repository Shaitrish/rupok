// Smart repeat's faint continuation, drawn over the ink with the World
// layer's camera transform, and its Fill chip at the end of the pattern.
// Taps pass through the faint copy to the board (the controller reads them).

import { For, Show } from "solid-js";
import { controller } from "../controller";
import { camera, pageIndex, prefs } from "../state";
import { fading, ghost, repeatAccept } from "./index";
import "./ghost.css";

const css = (rgba: number) => "#" + (rgba >>> 8).toString(16).padStart(6, "0");

export default function SmartRepeatGhost() {
  const shown = () => {
    const g = ghost();
    return g && prefs().smartRepeat && g.page === pageIndex() ? g : null;
  };
  return (
    <Show when={shown()}>
      {(g) => {
        const end = () => {
          const s = g().strokes[g().strokes.length - 1], p = s[s.length - 1];
          const [x, y, z] = camera();
          return [(p[0] - x) * z, (p[1] - y) * z];
        };
        return (
          <div class="smart-repeat" classList={{ fading: fading() }}>
            <svg aria-hidden="true">
              <g
                transform={`scale(${camera()[2]}) translate(${-camera()[0]} ${-camera()[1]})`}
                fill="none" stroke={css(g().color)} stroke-width={g().width} stroke-linecap="round" stroke-linejoin="round"
              >
                <For each={g().strokes}>{(s) => <polyline points={s.map((p) => `${p[0]},${p[1]}`).join(" ")} />}</For>
              </g>
            </svg>
            <button
              class="smart-repeat-chip"
              style={{ left: `${end()[0]}px`, top: `${end()[1]}px` }}
              title="Fill in the pattern (or tap the faint copy)"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => repeatAccept(controller.board)}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
              Fill
            </button>
          </div>
        );
      }}
    </Show>
  );
}
