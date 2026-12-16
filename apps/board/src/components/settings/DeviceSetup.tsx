// First-run setup on a new touch board: calibrate the palm eraser, then
// (optional) teach Rupok your handwriting. The board's size is detected, not
// asked (boardSize.ts). Once per device (`rupok.device`) and skippable; never
// on a laptop or monitor without touch. Settings → Touch → "Set up this
// board" opens it again. It waits for the Library home and the layout
// question, and the quick tour waits for it (it is a .scrim).

import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { device, touchScreen } from "../../boardSize";
import { gestures } from "../../gesturePrefs";
import { libraryOpen } from "../../library/session";
import { setCalibrateOpen } from "../../solve/state";
import { isView, studentEntry } from "../../state";
import { Calibration } from "../GestureSettings";

export const [setupOpen, setSetupOpen] = createSignal(false);

const STEPS = ["touch", "hand"] as const;

export function DeviceSetup() {
  const [at, setAt] = createSignal(0);
  const [calibrating, setCalibrating] = createSignal(false);
  const step = () => STEPS[at()];

  onMount(() => {
    if (device.read().setupDone || studentEntry || !touchScreen()) return;
    // Automated browsers (e2e suites) don't get it unless they ask: /board/?setup.
    if (navigator.webdriver && !new URLSearchParams(location.search).has("setup")) return;
    // On the board, once nothing else has been up for 1.5 s (the layout question comes first).
    let clear = 0, tries = 0;
    const t = setInterval(() => {
      if (++tries > 600 || device.read().setupDone || setupOpen()) return clearInterval(t);
      clear = !libraryOpen() && !isView() && !document.querySelector('.scrim, [aria-modal="true"]') ? clear + 1 : 0;
      if (clear >= 3) {
        clearInterval(t);
        setSetupOpen(true);
      }
    }, 500);
    onCleanup(() => clearInterval(t));
  });

  const close = () => {
    device.write({ setupDone: true });
    setSetupOpen(false);
    setAt(0);
  };
  const next = () => (at() < STEPS.length - 1 ? setAt(at() + 1) : close());
  const teach = () => {
    close();
    void import("../../solve").then((m) => m.initSolve());
    setCalibrateOpen(true);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape" && setupOpen() && !calibrating()) {
      e.stopPropagation();
      close();
    }
  };
  onMount(() => window.addEventListener("keydown", key));
  onCleanup(() => window.removeEventListener("keydown", key));

  const cal = () => gestures().calibration;

  return (
    <Show when={setupOpen()}>
      <div class="scrim ds-scrim">
        <div class="dialog ds-dialog" role="dialog" aria-modal="true" aria-labelledby="ds-title" aria-describedby="ds-text">
          <div class="ds-progress" role="img" aria-label={`Step ${at() + 1} of ${STEPS.length}`}>
            <For each={STEPS}>{(_, i) => <span classList={{ on: i() <= at() }} />}</For>
          </div>
          <Show
            when={step() === "touch"}
            fallback={
              <>
                <h2 id="ds-title">Teach Rupok your handwriting</h2>
                <p id="ds-text" class="ds-text">Write each digit and sign once, so Rupok reads your maths correctly. It takes about two minutes and stays on this device.</p>
              </>
            }
          >
            <h2 id="ds-title">Calibrate the palm eraser</h2>
            <p id="ds-text" class="ds-text">Touch the board with one finger, your thumb, then your palm, so Rupok can tell writing from wiping. It takes ten seconds.</p>
            <Show when={cal()}>
              {(c) => (
                <p class="ds-status" role="status">
                  {c().reportsSize ? `Calibrated: finger ${c().finger} px, palm ${c().palm} px.` : "Calibrated. This board does not report touch size, so wipe with your whole palm."}
                </p>
              )}
            </Show>
          </Show>
          <div class="ds-actions">
            <Show when={at() < STEPS.length - 1}><button type="button" class="btn ds-skip" onClick={close}>Skip setup</button></Show>
            <Show
              when={step() === "touch"}
              fallback={
                <>
                  <button type="button" class="btn" onClick={close}>Not now</button>
                  <button type="button" class="btn solid" onClick={teach}>Start</button>
                </>
              }
            >
              <Show
                when={cal()}
                fallback={
                  <>
                    <button type="button" class="btn" onClick={next}>Not now</button>
                    <button type="button" class="btn solid" onClick={() => setCalibrating(true)}>Calibrate</button>
                  </>
                }
              >
                <button type="button" class="btn" onClick={() => setCalibrating(true)}>Calibrate again</button>
                <button type="button" class="btn solid" onClick={next}>Next</button>
              </Show>
            </Show>
          </div>
        </div>
      </div>
      <Show when={calibrating()}>
        <Calibration onClose={() => setCalibrating(false)} />
      </Show>
    </Show>
  );
}
