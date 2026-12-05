// Settings → Teaching modes: the small-controller Teach, and the per-mode
// editor (chrome, tools, Smart Dock) with UI config import and export
// (components/ModesSettings.tsx).

import { controller } from "../../controller";
import { MINIMAL_TEACH } from "../../modes";
import { type Tool, mode, prefs, setPrefs, tool } from "../../state";
import { ModesSettings } from "../../components/ModesSettings";
import { registerSettings } from "../registry";

registerSettings([
  {
    id: "modes.teachMinimal", category: "modes", order: 5, type: "toggle",
    label: "Teach with only a small controller",
    description:
      "Teach hides everything except a small controller in the bottom-left corner: pen, highlighter, eraser, laser, undo, page back and next, and Exit. Your own Teach layout comes back when you turn this off.",
    keywords: [
      "minimal", "clean", "simple", "distraction", "hide", "toolbar", "controller", "corner", "present", "Teach",
      "ছোট", "শুধু", "পড়ানো", "লুকাও",
    ],
    get: () => prefs().teachMinimal,
    set: (v) => {
      setPrefs({ teachMinimal: v });
      if (mode() !== "teach") return;
      // A tool the controller does not have would be stuck on: back to the pen.
      if (v && !MINIMAL_TEACH.tools.includes(tool())) controller.setTool("pen" as Tool);
      controller.updateInsets(true);
    },
    default: false,
  },
  {
    id: "modes.editor", category: "modes", order: 10, type: "section", label: "Mode editor",
    description: "Pick a mode, then choose what it shows, its tools in order, and where the Smart Dock starts.",
    keywords: [
      "Prepare", "Teach", "Student view", "toolbar", "tools", "dock", "Smart Dock", "pin", "minimised", "orientation",
      "import UI config", "export UI config", "json", "chrome", "hide", "show", "ডক", "টুলবার", "মোড",
    ],
    component: ModesSettings,
    reset: () => {
      setPrefs({ modes: {} });
      controller.updateInsets(mode() === "teach");
    },
  },
]);
