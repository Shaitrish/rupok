// Settings → Touch & gestures → "Calibrate my board": what the board reports
// for a finger, the side of a fist and a flat hand, in plain words, and the
// button that measures it again.

import { Show, createSignal } from "solid-js";
import { gestures } from "../../gesturePrefs";
import type { SettingProps } from "../../settings/registry";
import { Calibration, describeCalibration } from "../GestureSettings";
import { Icon } from "../Icon";

export function GestureCalibration(props: SettingProps) {
  const [open, setOpen] = createSignal(false);
  const cal = () => gestures().calibration;
  return (
    <div class="st-callout">
      <Icon name="hand" size={20} />
      <div class="st-callout-text" role="status" id={props.descId}>
        <b id={props.labelId}>Calibrate my board</b>
        <Show
          when={cal()}
          fallback={<span>Not calibrated yet. Wiping with the side of your fist or a flat hand erases while you write. If it doesn't on your board, calibrate: it takes half a minute.</span>}
        >
          {(c) => {
            const d = () => describeCalibration(c(), gestures().palmSize);
            return <span>{d().sees ? `${d().sees} ` : ""}{d().summary}</span>;
          }}
        </Show>
      </div>
      <button type="button" class="st-btn" onClick={() => setOpen(true)}>
        {cal() ? "Calibrate again" : "Calibrate"}
      </button>
      <Show when={open()}>
        <Calibration onClose={() => setOpen(false)} />
      </Show>
    </div>
  );
}
