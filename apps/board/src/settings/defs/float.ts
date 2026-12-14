// Settings → Teaching modes → Float over other apps (desktop app): start it,
// and choose what the mini toolbar shows (float/). An agent may choose the
// items (set_setting) and start or end the mode (set_float_mode).

import { isDesktop } from "../../platform";
import { FLOAT_ITEMS, type FloatItem } from "../../float/items";
import { floatItems, setFloatItem, toggleFloat } from "../../float";
import { closeSettings } from "../open";
import { registerSettings } from "../registry";

const group = "Float over other apps";
const keywords = ["float", "mini toolbar", "minimise", "minimize", "floating", "over other apps", "always on top", "full screen", "Note3", "ভাসমান", "ছোট টুলবার", "মিনিমাইজ"];
const item = (id: FloatItem, order: number) => {
  const it = FLOAT_ITEMS.find((x) => x.id === id)!;
  return {
    category: "modes" as const, group, order, type: "toggle" as const,
    label: `${it.label} on the mini toolbar`,
    description: it.hint,
    keywords: [...keywords, it.label, it.bn],
    when: () => isDesktop,
    get: () => floatItems()[id],
    set: (v: boolean) => setFloatItem(id, v),
    default: true,
  };
};

registerSettings([
  {
    id: "modes.float", category: "modes", group, order: 10, type: "action", label: "Float over other apps",
    description: "Rupok hides and a small toolbar stays on top of every app, even full screen: draw over the screen, open the class panel or Smart Objects. Tap the Rupok mark to come back. Shortcut: Ctrl+Shift+M.",
    keywords,
    when: () => isDesktop,
    button: "Float now", icon: "overlay",
    run: () => {
      closeSettings();
      void toggleFloat();
    },
  },
  // Literal ids: crates/rupok-cli/tests/agent_capabilities.rs reads them.
  { id: "modes.floatMarker", ...item("marker", 20) },
  { id: "modes.floatPartner", ...item("partner", 21) },
  { id: "modes.floatObjects", ...item("objects", 22) },
]);
