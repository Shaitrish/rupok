// Export PDF with slides that have build steps: one page with everything
// shown, or a page per step in the order Next goes. The pictures are checked
// by colour, inside the PDF itself: `rem` sizes from the object's own root,
// entrances and slow transitions finished, saved steps untouched.

import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

/** An object with a box per step. 10 px root size, a late entrance (the blue
 * bar) and a slow transition: what a picture taken too early gets wrong. */
const slide = (title: string, boxes: string[]) => `<!doctype html><html data-rupok-steps="${boxes.length}"><head><title>${title}</title><style>
html{font-size:10px} body{margin:0;background:#fff}
.bar{position:absolute;left:0;top:0;width:128rem;height:20rem;background:#00f;animation:in .9s .3s both}
@keyframes in{from{opacity:0;transform:translateX(-100%)}to{opacity:1;transform:none}}
.box{position:absolute;top:30rem;width:20rem;height:20rem;opacity:0;transition:opacity .8s ease .2s}
.box.on{opacity:1}
</style></head><body><div class="bar"></div>${boxes.map((c, i) => `<div class="box" style="left:${i * 30}rem;background:${c}"></div>`).join("")}
<script>rupok.steps.onChange(n=>document.querySelectorAll(".box").forEach((b,i)=>b.classList.toggle("on",i<n)))</script></body></html>`;

/** Undo PNG's Paeth filter (export-pdf.ts writes every row with it). */
function pixels(data: Uint8Array, w: number, h: number): (x: number, y: number) => string {
  const row = w * 3;
  const out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    for (let i = 0; i < row; i++) {
      const a = i >= 3 ? out[y * row + i - 3] : 0;
      const b = y ? out[(y - 1) * row + i] : 0;
      const c = y && i >= 3 ? out[(y - 1) * row + i - 3] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      out[y * row + i] = data[y * (row + 1) + 1 + i] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
    }
  }
  const name = (r: number, g: number, b: number) =>
    ({ "111": "white", "100": "red", "010": "green", "001": "blue", "101": "pink" })[[r, g, b].map((v) => (v > 200 ? 1 : v < 60 ? 0 : "?")).join("")] ?? `${r},${g},${b}`;
  return (x, y) => {
    const i = Math.floor(y * h) * row + Math.floor(x * w) * 3;
    return name(out[i], out[i + 1], out[i + 2]);
  };
}

/** Each PDF page's object pictures: the bar, then the first two boxes. */
async function look(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().map((page) => {
    const shown: string[] = [];
    const xobjects = (d: PDFDict) => d.lookup(PDFName.of("Resources"), PDFDict).lookup(PDFName.of("XObject"), PDFDict);
    for (const key of xobjects(page.node).keys()) {
      const forms = xobjects(xobjects(page.node).lookup(key, PDFRawStream).dict);
      for (const k of forms.keys()) {
        const x = forms.lookup(k, PDFRawStream);
        if (String(x.dict.get(PDFName.of("Subtype"))) !== "/Image") continue;
        const n = (s: string) => Number(String(x.dict.get(PDFName.of(s))));
        const at = pixels(inflateSync(x.contents), n("Width"), n("Height"));
        shown.push([at(0.5, 0.1), at(0.08, 0.55), at(0.31, 0.55)].join(" "));
      }
    }
    return shown.join(" | ");
  });
}

async function openBoard(page: Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("rupok.tour", "1"); } catch { /* storage blocked */ }
  });
  await page.goto("/board/");
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator("canvas.ink")).toBeVisible();
  await page.evaluate(() => (window as any).rupokLayout.get() !== "classic" && (window as any).rupokLayout.set("classic"));
}

async function drop(page: Page, name: string, html: string) {
  await page.evaluate(([name, html]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([html], name, { type: "text/html" }));
    document.querySelector(".input-layer")!.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, [name, html] as const);
}

const op = (page: Page, o: object): Promise<any> => page.evaluate((o) => (window as any).rupokBoardOp(o), o);

test("a slide with steps: a PDF page per step, or the finished slide", async ({ page }) => {
  test.setTimeout(120_000);
  await openBoard(page);
  await drop(page, "a.html", slide("A", ["#f00", "#0f0"]));
  await expect(page.locator(".item.object")).toHaveCount(1);
  await drop(page, "b.html", slide("B", ["#f0f"]));
  await expect(page.locator(".item.object")).toHaveCount(2);
  const pager = page.locator('.island[data-island="right"]');
  await pager.getByRole("button", { name: "Next step", exact: true }).click();
  const at = pager.getByRole("button", { name: "Page 1 of 1, step 1 of 3" });
  await expect(at).toBeVisible();

  // The dialog says how many pages there will be, and keeps the choice.
  await page.keyboard.press("ControlOrMeta+Shift+E");
  const dialog = page.getByRole("dialog", { name: "Export PDF" });
  await expect(dialog).toContainText("1 PDF page");
  await dialog.getByRole("radio", { name: "One page per step" }).click();
  await expect(dialog).toContainText("4 PDF pages");
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Export PDF" }).click();
  const each = await look(await readFile((await (await download).path())!));
  expect(each).toEqual([
    "blue white white | blue white white",
    "blue red white | blue white white",
    "blue red green | blue white white",
    "blue red green | blue pink white",
  ]);
  await expect(at).toBeVisible(); // the lesson is where the teacher left it
  await page.keyboard.press("ControlOrMeta+Shift+E");
  await expect(dialog.getByRole("radio", { name: "One page per step" })).toBeChecked();
  await page.keyboard.press("Escape");

  // The agent's tool: finished by default, whatever the dialog remembers.
  const done = await op(page, { op: "export_pdf" });
  expect(done.pdf_pages).toBe(1);
  expect(await look(Buffer.from(done.pdf_base64, "base64"))).toEqual(["blue red green | blue pink white"]);
  const handout = await op(page, { op: "export_pdf", steps: "each", layout: "handout-3" });
  expect(handout.pdf_pages).toBe(2);
  await expect(at).toBeVisible();
});

test("no choice about steps on slides without any", async ({ page }) => {
  await openBoard(page);
  await page.keyboard.press("ControlOrMeta+Shift+E");
  const dialog = page.getByRole("dialog", { name: "Export PDF" });
  await expect(dialog).toContainText("1 PDF page");
  await expect(dialog.getByText("Slides with steps")).toHaveCount(0);
});
