// The embedded viewer's only chrome (rupok.app/embed/, cloud/embed.ts): the
// page arrows, "Download PDF" and "Make a copy". Everything else of the
// board (tools, library, settings, the editor) is not in the embed.

import { Show, createSignal } from "solid-js";
import { Icon } from "./Icon";
import { controller } from "../controller";
import { lessonOpened, pageIndex, pages, showToast } from "../state";
import { openExport } from "./ExportDialog";
import { canMakeCopy, makeCopy, shared } from "../cloud/viewer";
import { explain } from "../cloud/api";

export default function EmbedBar() {
  const [busy, setBusy] = createSignal(false);
  const copy = async () => {
    setBusy(true);
    try {
      await makeCopy();
    } catch (e) {
      showToast(explain(e), 6000);
    } finally {
      setBusy(false);
    }
  };
  const n = () => pages().length;
  return (
    <Show when={lessonOpened() && shared()?.info}>
      <div class="embed-bar surface" role="toolbar" aria-label="Lesson">
        <button class="btn icon" onClick={() => controller.prev()} disabled={pageIndex() <= 0} aria-label="Previous page" title="Previous page">
          <Icon name="prev" />
        </button>
        <span class="embed-page" aria-live="polite">{pageIndex() + 1} / {n()}</span>
        <button class="btn icon" onClick={() => controller.next()} disabled={pageIndex() >= n() - 1} aria-label="Next page" title="Next page">
          <Icon name="next" />
        </button>
        <span class="embed-sep" aria-hidden="true" />
        <button class="btn" onClick={openExport} title="Download this lesson as a PDF">
          <Icon name="download" /><span class="label">Download PDF</span>
        </button>
        <Show when={canMakeCopy()}>
          <button class="btn solid" disabled={busy()} onClick={() => void copy()} title="Keep your own copy in your Rupok Cloud (opens Rupok in a new tab)">
            <Icon name="duplicate" /><span class="label">Make a copy</span>
          </button>
        </Show>
      </div>
    </Show>
  );
}
