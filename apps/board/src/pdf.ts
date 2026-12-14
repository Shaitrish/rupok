// PDF import: every PDF page becomes a board page with the slide as an image
// you can write on. This is the "Claude made slides → PDF → class" workflow.

import type { Controller } from "./controller";
import { showToast } from "./state";

type PdfJs = typeof import("pdfjs-dist");

/**
 * pdf.js's modern build calls recent built-ins without polyfills
 * (`Math.sumPrecise`, `Map.prototype.getOrInsertComputed`: Safari 26.2,
 * Chrome 147, Firefox 144). Older browsers, including Safari and the macOS
 * app's WKWebView before macOS 26, get the legacy build, which polyfills them.
 */
export function needsLegacyPdfjs(): boolean {
  const has = (o: object, k: string) => typeof (o as Record<string, unknown>)[k] === "function";
  return !(has(Math, "sumPrecise") && has(Map.prototype, "getOrInsertComputed") && has(Promise, "try"));
}

let pdfjsLoad: Promise<PdfJs> | null = null;
function loadPdfjs(): Promise<PdfJs> {
  pdfjsLoad ??= (async () => {
    const [lib, worker] = needsLegacyPdfjs()
      ? await Promise.all([import("pdfjs-dist/legacy/build/pdf.mjs"), import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")])
      : await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib as PdfJs;
  })().catch((e) => {
    pdfjsLoad = null; // let the next import try again
    throw e;
  });
  return pdfjsLoad;
}

const FRAME_W = 1920;
const FRAME_H = 1080;
/** Render at 1.5× the frame so slides stay crisp when zoomed in on a 4K panel. */
const QUALITY = 1.5;

type Rendered = { canvas: HTMLCanvasElement; bytes: Uint8Array; w: number; h: number };

/** One PDF page as a JPEG, fitted into the 16:9 frame. */
async function renderPage(doc: any, i: number): Promise<Rendered> {
  const page = await doc.getPage(i);
  const base = page.getViewport({ scale: 1 });
  const fit = Math.min(FRAME_W / base.width, FRAME_H / base.height);
  const vp = page.getViewport({ scale: fit * QUALITY });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(vp.width);
  canvas.height = Math.ceil(vp.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
  page.cleanup();
  const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), "image/jpeg", 0.9));
  return { canvas, bytes: new Uint8Array(await blob.arrayBuffer()), w: Math.round(base.width * fit), h: Math.round(base.height * fit) };
}

/** A dark card over the board while a PDF comes in, so the board does not
 * flash a blank page for every page added. Shows the latest page. */
function progressCard(name: string) {
  const el = document.createElement("div");
  el.className = "pdf-import";
  el.setAttribute("role", "status");
  el.innerHTML = `<div class="pdf-card"><div class="pdf-pv"></div><p class="pdf-name"></p><div class="pdf-bar"><i></i></div><p class="pdf-count">Reading the PDF…</p></div>`;
  el.querySelector(".pdf-name")!.textContent = name;
  const pv = el.querySelector<HTMLElement>(".pdf-pv")!, bar = el.querySelector<HTMLElement>(".pdf-bar i")!, count = el.querySelector<HTMLElement>(".pdf-count")!;
  document.body.append(el);
  return {
    page(i: number, n: number, canvas: HTMLCanvasElement) {
      pv.replaceChildren(canvas);
      bar.style.width = `${(i / n) * 100}%`;
      count.textContent = `Page ${i} of ${n}`;
    },
    async close() {
      // Two frames: the board paints the first page before the card goes.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      el.classList.add("out");
      setTimeout(() => el.remove(), 180);
    },
  };
}

export async function importPdf(c: Controller, file: File) {
  const card = progressCard(file.name.replace(/\.pdf$/i, ""));
  try {
    const pdfjs = await loadPdfjs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const n = doc.numPages;
    const pages = JSON.parse(c.board.pages_json());
    const cur = pages[c.board.page_index()];
    const reuseCurrent = cur?.item_count === 0;
    // PDF pages are paper: on a dark page the auto pen would write white on them.
    if (reuseCurrent && cur.bg_color !== 0xffffffff) c.board.set_background("plain", 0xffffffff);
    // ponytail: one page rendered ahead while the board takes the last one; more ahead if big PDFs still feel slow.
    let next = renderPage(doc, 1);
    for (let i = 1; i <= n; i++) {
      const r = await next;
      if (i < n) next = renderPage(doc, i + 1);
      card.page(i, n, r.canvas);
      if (!(i === 1 && reuseCurrent)) c.board.add_page("plain");
      c.board.fit_page();
      c.board.add_image(r.bytes, "jpg", r.w, r.h);
      c.board.select_json("[]");
    }
    if (reuseCurrent || n > 0) {
      // Go back to the first imported page.
      const first = c.board.page_index() - (n - 1);
      c.board.goto_page(Math.max(0, first));
      c.board.fit_page();
    }
    if (c.board.title() === "Untitled lesson") c.board.set_title(file.name.replace(/\.pdf$/i, ""));
    showToast(`Imported ${n} page${n === 1 ? "" : "s"} from ${file.name}`);
    await (doc as any).destroy?.();
  } finally {
    await card.close();
  }
}
