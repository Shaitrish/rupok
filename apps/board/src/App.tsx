import { initShapes } from "./shapes";
import { Show, createEffect, createSignal, onMount } from "solid-js";
import { editingWords } from "./objectText";
import { controller } from "./controller";
import World from "./components/World";
import Dock from "./components/Dock";
import GestureLayer from "./components/GestureLayer";
import { PagesPanel, StatusChips, TopBar } from "./components/Chrome";
import { PagesEdgeTab } from "./components/PagesTab";
import { ObjectDialog } from "./components/Dialogs";
import { SettingsDialog } from "./components/settings/SettingsDialog";
import { closeSettings, openSettings, settingsRequest } from "./settings/open";
import { embedEntry, isView, NO_FILE, prefs, showToast, sizes, title, toast, tool } from "./state";
import { handleLink } from "./components/MediaDialog";
import { Icon, Mark } from "./components/Icon";
import { APP_NAME, FILE_EXT, TAGLINE, WORDMARK } from "./brand";
import { Suspense, lazy } from "solid-js";
import { attachDesktopBridge } from "./platform";
import { onLaunchFiles, takePendingLesson } from "./pending";
import { overlayRole } from "./overlay/role";
import { registerSettingsOpener } from "./components/ToText";
import LivePanel from "./components/LivePanel";
import ChatPanel from "./components/ChatPanel";
import PartnerPanel from "./components/PartnerPanel";
import { FloatSteps } from "./components/FloatSteps";
import EmbedBar from "./components/EmbedBar";
import { SharedLessonBar } from "./components/SharedLessonBar";
import { ExportHost } from "./components/ExportDialog";
import { startPartnerBackground } from "./partner";
import { startFloat } from "./float";
import AiActionLayer from "./aiAction/AiActionLayer";
import { initAiAction } from "./aiAction";
import VoiceLayer from "./voice/VoiceLayer";
import VoiceBoard from "./voice/VoiceBoard";
import MagicPenCursor from "./magicPen/MagicPenCursor";
import MagicPenTool from "./magicPen/MagicPenTool";
import SmartRepeatGhost from "./smartRepeat/Ghost";
import { LibraryRoot } from "./components/Library";
import { UpgradeHost } from "./components/Billing";
import { openUpgrade, refreshBilling, takeBillingParams } from "./cloud/billing";
import { initCloud } from "./cloud/account";
import { current, startLibrary } from "./library/session";
import { courseFromPath } from "./library/paths";
import { libPrefs } from "./library/prefs";
import { setBrandVars } from "./design";
import { isPhone, pagesDrawer, pagesShown } from "./viewport";
import { PageDesignHost } from "./components/PageDesign";
import { drawCursor } from "./wetInk";
import { Celebrate, QuickMenu } from "./components/Stamps";
import { DockEditor } from "./components/DockEditor";
import { StampEditorHost } from "./components/StampEditor";
import { UpdateNotice } from "./updates/UpdateNotice";
import { startUpdateChecks } from "./updates/updates";
import { Tour } from "./tour/Tour";
import DonateCard from "./components/DonateCard";
import SpeedTestLayer from "./components/SpeedTest";
import { resumeSpeedTest } from "./speedTest";
import { startDonateCard } from "./donate";
import { objectDialog, setObjectDialog } from "./components/classic/requests";
import { LayoutChoice } from "./components/classic/LayoutChoice";
import { DeviceSetup } from "./components/settings/DeviceSetup";
import { attachEdgeSwipe } from "./components/classic/edge";

const OverlayApp = lazy(() => import("./overlay/OverlayApp"));

export default function App() {
  // "Draw over any app": the desktop overlay windows, or /board/?overlay in a browser.
  if (overlayRole) return <Suspense><OverlayApp role={overlayRole} /></Suspense>;
  let root!: HTMLDivElement;
  let canvas!: HTMLCanvasElement;
  let wet!: HTMLCanvasElement;
  let world!: HTMLDivElement;
  let input!: HTMLDivElement;
  let eraser!: HTMLDivElement;
  const [ready, setReady] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  // The Smart Object dialog opens from Insert ▾, the ☰ menu and the tools box.
  // Settings deep links (settings/open.ts): popovers open the exact setting.
  registerSettingsOpener(openSettings);
  const [dragging, setDragging] = createSignal(false);

  // Theme, accent and density are attributes on <html>; CSS tokens do the rest.
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
  const [sysDark, setSysDark] = createSignal(systemDark.matches);
  systemDark.addEventListener("change", (e) => setSysDark(e.matches));
  createEffect(() => {
    const p = prefs();
    const root = document.documentElement;
    root.dataset.theme = p.theme === "system" ? (sysDark() ? "dark" : "light") : p.theme;
    root.dataset.accent = p.accent;
    root.dataset.density = p.density;
    if (ready()) queueMicrotask(() => controller.objects.broadcastTheme());
  });
  // What branding placeholders stand for ({lesson}, {teacher}, {subject}…; design.ts).
  createEffect(() => {
    const c = courseFromPath(current()?.path ?? "");
    setBrandVars({ lesson: title(), teacher: libPrefs().author, subject: c?.subject, course: c?.course, chapter: c?.chapter });
  });
  // The eraser circle goes with the eraser tool.
  createEffect(() => {
    if (tool() !== "eraser" && eraser) eraser.style.display = "none";
  });
  // Re-fit when the chrome layout changes (toolbar side, size, pages panel).
  createEffect(() => {
    const p = prefs();
    void p.toolbar; void p.density; void p.showPages; void p.pagesSide; void isPhone();
    if (ready()) controller.updateInsets(true);
  });

  onMount(async () => {
    try {
      await controller.init(root, canvas, world, wet);
      controller.attachInput(input);
      attachEdgeSwipe(root); // Classic: swipe in from a screen edge for the slide panel
      if (navigator.webdriver) void import("./agentControl"); // e2e: window.rupokBoardOp
      controller.attachKeys();
      initShapes();
      controller.eraserCursor = (x, y, show) => {
        eraser.style.display = show ? "block" : "none";
        eraser.style.left = `${x}px`;
        eraser.style.top = `${y}px`;
      };
      // The eraser circle also shows while a finger or pen rubs (no hover on
      // touch) and goes when it lifts or leaves the board.
      const eraserAt = (e: PointerEvent) => {
        if (tool() !== "eraser") return;
        const r = root.getBoundingClientRect();
        controller.eraserCursor?.(e.clientX - r.left, e.clientY - r.top, true);
        eraser.classList.add("rubbing");
      };
      const eraserOff = (e: PointerEvent) => {
        eraser.classList.remove("rubbing");
        if (e.type !== "pointerup" || e.pointerType === "touch") eraser.style.display = "none";
      };
      input.addEventListener("pointerdown", eraserAt);
      for (const t of ["pointerup", "pointercancel", "pointerleave"]) input.addEventListener(t, eraserOff as EventListener);
      setReady(true);
      if (embedEntry) {
        // rupok.app/embed/: the read-only viewer inside another site's page.
        // No library, no autosave, no service worker, no AI, no drops.
        const { openSharedFromUrl } = await import("./cloud/viewer");
        openSharedFromUrl(controller);
        void import("./cloud/embed").then((m) => m.startEmbed(controller));
        return;
      }
      startUpdateChecks(); // desktop: new release; web: offline service worker, new build
      void import("./solve").then((m) => m.initSolve()); // Solve this: AI handwriting, preview, reveal
      initAiAction(controller); // AI in action: working cards, class mode, live solve, students ask
      startLibrary(controller); // the Library home and saving lessons to their files (before files below arrive)
      // A board speed test that reloaded to switch renderer carries on.
      setTimeout(resumeSpeedTest, 2500);
      // Back from a payment page (?billing=…) or sent by the pricing page (?upgrade=pro).
      const billingParams = takeBillingParams();
      if (billingParams.message || billingParams.upgrade)
        void initCloud().then(async () => {
          if (billingParams.message) {
            await refreshBilling();
            showToast(billingParams.message, 6000);
          }
          if (billingParams.upgrade) openUpgrade(billingParams.upgrade);
        });
      attachDesktopBridge(controller); // desktop: files opened by the OS, overlay snapshots
      onLaunchFiles((files) => void controller.importFiles(files)); // installed PWA: "Open with Rupok"
      void takePendingLesson().then((f) => f && controller.importFiles([f])); // a file picked on /open/
      startDonateCard(); // desktop: "Support Rupok" on first launch, once more ~2 weeks later (donate.ts)
      startPartnerBackground(); // a class platform the teacher turned on loads hidden, later, in idle time (partner/)
      startFloat(controller); // desktop: float over other apps with a mini toolbar (float/)
    } catch (e: any) {
      console.error(e);
      setError(String(e?.message ?? e));
    }
    window.addEventListener("dragover", (e) => { e.preventDefault(); setDragging(true); });
    window.addEventListener("dragleave", (e) => { if (!e.relatedTarget) setDragging(false); });
    window.addEventListener("drop", (e) => {
      e.preventDefault();
      setDragging(false);
      if (e.dataTransfer?.files.length) controller.importFiles(Array.from(e.dataTransfer.files));
      else if (isView() || !handleLink(e.dataTransfer?.getData("text/uri-list").split("\n")[0] || e.dataTransfer?.getData("text/plain") || "")) {
        showToast(`${NO_FILE} Choose it from the menu: ${isView() ? "Open" : "Import or Open"}.`, 6000);
      }
    });
    window.addEventListener("paste", (e) => {
      const t = e.target as HTMLElement;
      if (t?.isContentEditable || t?.tagName === "INPUT" || t?.tagName === "TEXTAREA") return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        controller.importFiles(files);
        return;
      }
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (!isView() && handleLink(text)) return; // YouTube and trusted embeds (media/)
      if (/^\s*(<!doctype html|<html|<svg|<div|<canvas|<style|<script)/i.test(text)) {
        const title = text.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() || "Pasted Smart Object";
        controller.addObject(text, title, 1280, 720, 0);
      }
    });
  });

  return (
    <div class="app">
      <div class="board" ref={root}>
        <World ref={(el) => (world = el)} />
        <canvas class="ink" ref={canvas} />
        {/* The wet tile: the ink being written, a small canvas the renderer moves under the pen. */}
        <canvas class="ink-wet" ref={wet} width="16" height="16" />
        <div class="input-layer" classList={{ interact: tool() === "interact" || !!editingWords() }} ref={input} style={{ cursor: cursorFor(tool()) }} />
        <div class="eraser-cursor" ref={eraser} style={{ display: "none", width: `${sizes().eraser ?? 64}px`, height: `${sizes().eraser ?? 64}px` }} />
        <GestureLayer onSettings={openSettings} />
        {/* Voice text: speak, and the words go on the board (voice/board.ts). */}
        <Show when={ready()}><VoiceBoard /></Show>
        {/* The magic pen drawing what the teacher asked for (magicPen/). */}
        <MagicPenTool />
        <MagicPenCursor />
        {/* Smart repeat: the faint continuation of a pattern, and its Fill chip (smartRepeat/). */}
        <Show when={ready()}><SmartRepeatGhost /></Show>
      </div>
      <Show when={ready() && embedEntry}>
        {/* The embedded viewer: page arrows, Download PDF, Make a copy (EmbedBar.tsx). */}
        <EmbedBar />
        <SharedLessonBar />
        <ExportHost />
      </Show>
      <Show when={ready() && !embedEntry}>
        <TopBar onObject={() => setObjectDialog(true)} onSettings={() => openSettings()} />
        <Show when={pagesShown() || pagesDrawer()}>
          <PagesPanel />
        </Show>
        {/* The pages panel's arrow tab on its screen edge while the panel is hidden. */}
        <PagesEdgeTab />
        <PageDesignHost />
        {/* The Smart Dock; it also holds the replay controls while a replay runs. */}
        <Dock onSettings={openSettings} />
        {/* Extra Back and Next in Teach, wherever the teacher drags them. */}
        <FloatSteps />
        <QuickMenu />
        <Celebrate />
        <DockEditor />
        <StampEditorHost />
        <StatusChips />
        {/* Connect AI: the teacher's own agent edits the board live (live.ts). */}
        <LivePanel />
        {/* AI chat with the teacher's own agent (chat.ts, `rupok agent`). */}
        <ChatPanel />
        <PartnerPanel />
        {/* AI in action: working cards, Undo toasts, students' own layer (aiAction/). */}
        <AiActionLayer />
        <VoiceLayer />
        <LibraryRoot />
        <UpdateNotice />
        <Tour />
        <LayoutChoice />
        {/* First run on a new device: board size, palm calibration, handwriting. */}
        <DeviceSetup />
        <DonateCard />
        {/* The board speed test: its progress card and its report (speedTest.ts). */}
        <SpeedTestLayer />
      </Show>
      <Show when={objectDialog()}>
        <ObjectDialog onClose={() => setObjectDialog(false)} />
      </Show>
      <Show when={settingsRequest()}>
        {(r) => <SettingsDialog request={r()} onClose={closeSettings} />}
      </Show>
      <UpgradeHost />
      <Show when={toast()}>
        <div class="toast surface" role="status"><Icon name="info" size={18} />{toast()}</div>
      </Show>
      <Show when={dragging()}>
        <div class="drop-hint">Drop PDF, images, HTML Smart Objects or a .{FILE_EXT} lesson</div>
      </Show>
      <Show when={!ready()}>
        <div class="loading">
          <div class="inner">
            <Mark size={64} />
            <div class="loading-word">{WORDMARK.rest}</div>
            <div class="loading-tag">{TAGLINE}</div>
            <Show when={error()}>
              <div class="err">
                {APP_NAME} could not start the GPU renderer:{"\n"}{error()}{"\n\n"}Try a recent Chrome or Edge.
              </div>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}

function cursorFor(t: string): string {
  switch (t) {
    case "hand": return "grab";
    case "text": return "text";
    case "stamp": return "copy";
    case "lasso": return "default";
    case "eraser": return "none";
    case "interact": return "default";
    // Pen, highlighter, shapes, laser: no crosshair over the ink (wetInk.ts).
    default: return drawCursor();
  }
}
