// The pages panel's edge tab (pagesPanel.ts): a small arrow on the screen
// edge the panel lives on. Hidden panel: the tab sits on the screen edge and
// slides the thumbnails out. Open panel: the same tab rides on the panel's
// inner edge and slides them back. 44px or more to hit with a finger on a
// classroom panel; works in every mode and layout (not on phones, where the
// pages are a drawer from the dock).

import { Show } from "solid-js";
import { Icon } from "./Icon";
import { isPhone } from "../viewport";
import { modeConfig } from "../state";
import { hasTopBar } from "../modes";
import { isClassic } from "../layout";
import { gridDrawerOpen, pagesFormNow, pagesPanelOpen, panelSide, setPagesPanel } from "../pagesPanel";
import { tabArrow } from "../pagesSide";
import "./PagesTab.css";

/** `attached`: the tab drawn on the open panel's edge (inside the panel). */
export function PagesTab(props: { attached?: boolean }) {
  const open = () => !!props.attached;
  const side = () => panelSide();
  const label = () => (open() ? "Hide pages" : "Show pages");
  return (
    <button
      class="pages-tab"
      classList={{
        attached: !!props.attached, right: side() === "right", left: side() === "left",
        docked: pagesFormNow() === "docked", top: !hasTopBar(modeConfig()) || isClassic(),
      }}
      data-tour="pages-tab"
      title={label()}
      aria-label={label()}
      aria-expanded={open()}
      onClick={(e) => {
        e.stopPropagation();
        setPagesPanel(!open());
      }}
    >
      <span class="pages-tab-pill">
        <Icon name={tabArrow(side(), open())} size={20} />
      </span>
    </button>
  );
}

/** The tab on the screen edge while the panel is hidden (App.tsx mounts it once the board is ready). */
export function PagesEdgeTab() {
  const shown = () => !isPhone() && !pagesPanelOpen() && !gridDrawerOpen();
  return (
    <Show when={shown()}>
      <PagesTab />
    </Show>
  );
}
