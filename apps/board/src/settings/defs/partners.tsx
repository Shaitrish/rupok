// Settings → General → Partners: the class platforms Rupok can dock beside
// the board (spec/partner-panel.md; the registry is partner/registry.ts).
// Teacher only: turning a partner on (after reading what it can do), "Can
// add to the board", and where the panel sits. An agent can open or close a
// panel the teacher turned on, never change these (docs/agent-capabilities.md;
// deliberately not in agentSettings.ts).

import { For, Show, createSignal } from "solid-js";
import { registerSettings } from "../registry";
import type { SettingProps } from "../registry";
import { PARTNERS, type PartnerEntry } from "../../partner/registry";
import { choiceOf, partnerPrefs, setPartnerBackground, setPartnerEnabled, setPartnerPrefs, setPartnerWrite, setShareNoAsk } from "../../partner/prefs";
import { closePartnerPanel, openPartner, openPartnerPanel } from "../../partner";
import { controller } from "../../controller";
import { isView, showToast } from "../../state";

function Switch(props: { on: boolean; label: string; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      class="st-switch"
      role="switch"
      aria-checked={props.on}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={() => props.onChange(!props.on)}
    >
      <span class="st-switch-track" aria-hidden="true"><span class="st-switch-knob" /></span>
    </button>
  );
}

function PartnerCard(props: { p: PartnerEntry }) {
  const p = props.p;
  const choice = () => choiceOf(p.id);
  // Turning on is a consent: show what it can do, then confirm.
  const [asking, setAsking] = createSignal(false);
  const turnOn = () => {
    setPartnerEnabled(p.id, true);
    setAsking(false);
  };
  const turnOff = () => {
    setPartnerEnabled(p.id, false);
    if (openPartner() === p.id) closePartnerPanel();
  };
  const open = () => {
    try {
      openPartnerPanel(controller, { partner: p.id });
    } catch (e) {
      showToast(String((e as Error).message ?? e));
    }
  };
  return (
    <div class="pt-card" role="group" aria-label={p.name}>
      <div class="pt-row">
        <div class="pt-titles">
          <div class="pt-name">{p.name}</div>
          <div class="pt-blurb">{p.blurb}</div>
          <div class="pt-origin">{p.origin.replace(/^https:\/\//, "")}</div>
        </div>
        <Switch
          on={choice().enabled}
          label={`Turn on ${p.name}`}
          disabled={isView()}
          onChange={(v) => (v ? setAsking(true) : turnOff())}
        />
      </div>
      <Show when={asking() && !choice().enabled}>
        <div class="pt-consent" role="alertdialog" aria-label={`Turn on ${p.name}?`}>
          <p class="pt-lead">Turn on {p.name}? It will be able to:</p>
          <ul><For each={p.canRead}>{(t) => <li>{t}</li>}</For></ul>
          <p class="pt-note">It never sees your lesson file and can't run code on your board. You sign in to {p.name} inside its panel. You can turn it off here at any time.</p>
          <div class="pt-actions">
            <button type="button" class="st-btn" onClick={() => setAsking(false)}>Cancel</button>
            <button type="button" class="st-btn solid" onClick={turnOn}>Turn on {p.name}</button>
          </div>
        </div>
      </Show>
      <Show when={choice().enabled}>
        <div class="pt-row sub">
          <div class="pt-titles">
            <div class="pt-label">Can add to the board</div>
            <div class="pt-blurb">{p.canWrite.join(". ")}. Each addition is one undo step, marked with who made it.</div>
          </div>
          <Switch on={choice().write} label={`${p.name} can add to the board`} onChange={(v) => setPartnerWrite(p.id, v)} />
        </div>
        <div class="pt-row sub">
          <div class="pt-titles">
            <div class="pt-label">Load in the background</div>
            <div class="pt-blurb">{p.name} starts hidden when Rupok opens, so it can show your next class (Up next) and counts. It never runs while you write.</div>
          </div>
          <Switch on={choice().background !== false} label={`Load ${p.name} in the background`} onChange={(v) => setPartnerBackground(p.id, v)} />
        </div>
        <div class="pt-row sub">
          <div class="pt-titles">
            <div class="pt-label">Ask before sharing a lesson</div>
            <div class="pt-blurb">When {p.name} asks to show a lesson to your students (a view-only Rupok Cloud link), Rupok asks you first.</div>
          </div>
          <Switch on={!choice().shareNoAsk} label={`Ask before sharing a lesson with ${p.name}`} onChange={(v) => setShareNoAsk(p.id, !v)} />
        </div>
        <div class="pt-actions">
          <Show when={openPartner() === p.id} fallback={<button type="button" class="st-btn solid" onClick={open} disabled={isView()}>Open {p.name}</button>}>
            <button type="button" class="st-btn" onClick={() => closePartnerPanel()}>Close {p.name}</button>
          </Show>
        </div>
      </Show>
    </div>
  );
}

function Partners(props: SettingProps) {
  return (
    <div class="st-embed pt-list" role="group" aria-labelledby={props.labelId}>
      <For each={PARTNERS}>{(p) => <PartnerCard p={p} />}</For>
      <div class="pt-row sub">
        <div class="pt-titles">
          <div class="pt-label">Panel side</div>
        </div>
        <div class="pt-seg" role="radiogroup" aria-label="Panel side">
          <For each={["left", "right"] as const}>
            {(s) => (
              <button type="button" role="radio" aria-checked={partnerPrefs().side === s} classList={{ on: partnerPrefs().side === s }} onClick={() => setPartnerPrefs({ side: s })}>
                {s === "left" ? "Left" : "Right"}
              </button>
            )}
          </For>
        </div>
      </div>
      <div class="pt-row sub">
        <div class="pt-titles">
          <div class="pt-label">Open over a black backdrop</div>
          <div class="pt-blurb">The panel slides in from its side and the board goes black behind it; tap the black or press Esc to tuck it away (it stays connected). Off: the panel sits beside the slide, so you can keep writing.</div>
        </div>
        <Switch on={partnerPrefs().drawer} label="Open the class panel over a black backdrop" onChange={(v) => setPartnerPrefs({ drawer: v })} />
      </div>
      <Show when={!partnerPrefs().drawer}>
        <div class="pt-row sub">
          <div class="pt-titles">
            <div class="pt-label">Keep beside the slide in Teach</div>
            <div class="pt-blurb">The slide moves over so the panel never covers it. Off: the panel floats over the slide.</div>
          </div>
          <Switch on={partnerPrefs().keepBeside} label="Keep the panel beside the slide in Teach" onChange={(v) => setPartnerPrefs({ keepBeside: v })} />
        </div>
      </Show>
      <p class="pt-note">Only platforms reviewed into Rupok appear here; new ones are added to Rupok's code by pull request. Your AI assistant can open or close a panel you turned on, but it can't turn one on, sign in, let it add to the board or give a student the pen.</p>
    </div>
  );
}

registerSettings([
  {
    id: "general.partners", category: "general", group: "Partners", order: 300, type: "custom", layout: "block",
    label: "Class platforms", description: "Dock your live-class platform's panel beside the board: chat, attendance, quizzes, student questions.",
    keywords: ["partner", "partners", "course37", "lms", "live class", "class panel", "quiz", "attendance", "students", "ক্লাস", "লাইভ ক্লাস", "কুইজ"],
    when: () => !isView(),
    component: Partners,
  },
]);
