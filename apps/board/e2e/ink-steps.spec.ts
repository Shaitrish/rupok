// Ink goes with the build step it was drawn on: Next takes the marks about
// what the slide replaces, Back brings them back, marks on what is still
// there stay, "Keep on every step" keeps one, and a PDF with a page per step
// has the ink of each step.

import { expect, test, type Page } from "@playwright/test";
import { inflateSync } from "node:zlib";
import { PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";

/** Two words in boxes; the step fades them out and a picture in. */
const SLIDE = `<!doctype html><html data-rupok-steps="2"><head><title>Tools</title><style>
body{margin:0;background:#111;color:#fff;font:60px sans-serif}
h1{position:absolute;left:100px;top:40px;margin:0;font-size:80px}
.a{position:absolute;top:420px;width:400px;height:200px;border:4px solid #3e6;transition:opacity .5s}
.b{position:absolute;left:500px;top:260px;width:1100px;height:700px;background:#ddd;opacity:0;transition:opacity .5s .2s}
.on .a{opacity:0}.on .b{opacity:1}
li{position:absolute;left:100px;top:180px;list-style:none;transition:opacity .4s}.dim li{opacity:.4}
</style></head><body><h1>Making a video</h1><li>First you plan</li>
<div class="a" style="left:560px">Camera</div><div class="a" style="left:1160px">Editor</div><div class="b">The page of a book</div>
<script>rupok.steps.onChange(n=>{document.body.classList.toggle("on",n===1);document.body.classList.toggle("dim",n>=1)})</script></body></html>`;

const op = (page: Page, o: object): Promise<any> => page.evaluate((o) => (window as any).rupokBoardOp(o), o);

const ring = (cx: number, cy: number, rx: number, ry: number) =>
  Array.from({ length: 33 }, (_, i) => [cx + rx * Math.cos((i / 32) * 6.2), cy + ry * Math.sin((i / 32) * 6.2)]);

/** Everything a PDF page paints, as text. */
function painted(node: PDFDict): string {
  const streams: string[] = [];
  const walk = (d: PDFDict) => {
    const res = d.lookupMaybe(PDFName.of("Resources"), PDFDict)?.lookupMaybe(PDFName.of("XObject"), PDFDict);
    for (const key of res?.keys() ?? []) {
      const x = res!.lookup(key, PDFRawStream);
      if (String(x.dict.get(PDFName.of("Subtype"))) === "/Image") continue;
      const raw = Buffer.from(x.contents);
      streams.push((x.dict.has(PDFName.of("Filter")) ? inflateSync(raw) : raw).toString("latin1"));
      walk(x.dict);
    }
  };
  walk(node);
  return streams.join("\n");
}

test("ink goes with what a step replaces, and is back with it", async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    try { localStorage.setItem("rupok.tour", "1"); } catch { /* storage blocked */ }
  });
  await page.goto("/board/");
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30_000 });
  await page.evaluate(() => (window as any).rupokLayout.get() !== "classic" && (window as any).rupokLayout.set("classic"));
  await op(page, { op: "add_smart_object", html: SLIDE, title: "Tools", steps: 2, x: 0, y: 0, width: 1920, height: 1080 });
  const frame = page.frameLocator(".item.object iframe");
  await expect(frame.getByText("Camera")).toBeVisible();

  // Marks: a circle round Camera with an arrow and a number on empty slide
  // beside it, a line under the title, one under the line that only dims,
  // and a note far from all.
  const strokes = {
    circle: { points: ring(760, 520, 240, 130), color: "#ff0000" },
    arrow: { points: [[400, 520], [500, 520]], color: "#ff0000" },
    number: { points: [[370, 480], [370, 560]], color: "#ff0000" },
    title: { points: [[100, 145], [400, 147], [640, 145]], color: "#00ff00" },
    dimmed: { points: [[100, 262], [300, 264], [450, 262]], color: "#00ff00" },
    alone: { points: [[100, 1000], [200, 1010]], color: "#0000ff" },
  };
  const names = Object.keys(strokes);
  const { item_ids } = await op(page, { op: "draw_stroke", strokes: Object.values(strokes) });
  const shown = async () => {
    const items: { id: string; hidden?: boolean }[] = (await op(page, { op: "get_page" })).items;
    return names.filter((_, i) => !items.find((it) => it.id === item_ids[i])!.hidden).join(" ");
  };
  const all = names.join(" ");
  const kept = "title dimmed alone";
  expect(await shown()).toBe(all);

  const pager = page.locator('.island[data-island="right"]');
  const next = pager.getByRole("button", { name: "Next step", exact: true });
  const back = pager.getByRole("button", { name: "Previous step", exact: true });
  await next.click();
  await expect.poll(shown).toBe(kept);
  await page.waitForTimeout(1200); // the second look, after the fades, agrees
  expect(await shown()).toBe(kept);
  await back.click();
  await expect.poll(shown).toBe(all);
  await page.waitForTimeout(1200);
  expect(await shown()).toBe(all);
  await next.click();
  await expect.poll(shown).toBe(kept);

  // New ink on the picture is of this step only; on empty slide it stays.
  await op(page, { op: "draw_stroke", strokes: [{ points: ring(1000, 600, 200, 120), color: "#ff00ff" }, { points: [[1700, 100], [1800, 110]], color: "#0000ff" }] });
  const now = async () => (await op(page, { op: "get_page" })).items.filter((i: any) => i.kind === "stroke" && !i.hidden).length;
  expect(await now()).toBe(5);
  await back.click();
  await expect.poll(now).toBe(7);
  await next.click();
  await expect.poll(now).toBe(5);
  await pager.getByRole("button", { name: "Start slide again", exact: true }).click();
  await expect.poll(now).toBe(7);
  await page.waitForTimeout(1200);
  expect(await now()).toBe(7);
  await expect(frame.getByText("Camera")).toBeVisible();
  await next.click();
  await expect.poll(now).toBe(5);

  // A page per step: each with its own ink.
  const pdf = await op(page, { op: "export_pdf", steps: "each" });
  const pages = (await PDFDocument.load(Buffer.from(pdf.pdf_base64, "base64"))).getPages().map((p) => painted(p.node));
  expect(pages).toHaveLength(3);
  const has = (s: string) => ["1.000 0.000 0.000 rg", "0.000 1.000 0.000 rg", "1.000 0.000 1.000 rg"].map((c) => s.includes(c));
  expect(pages.map(has).slice(0, 2)).toEqual([[true, true, false], [false, true, true]]);
  const done = await op(page, { op: "export_pdf" });
  const finished = (await PDFDocument.load(Buffer.from(done.pdf_base64, "base64"))).getPages().map((p) => painted(p.node));
  expect(finished.map((s) => has(s).slice(0, 2))).toEqual([[false, true]]); // without what a step took away

  // Keep on every step: named, in the bar of the selected ink.
  await back.click();
  await expect.poll(now).toBe(7);
  await page.getByRole("button", { name: "Select & move" }).click();
  const f = (await page.locator(".page-frame").first().boundingBox())!;
  const [first, ...rest] = ring(760, 520, 270, 155).map(([x, y]) => [f.x + (x / 1920) * f.width, f.y + (y / 1920) * f.width] as const);
  await page.mouse.move(...first);
  await page.mouse.down();
  for (const p of rest) await page.mouse.move(...p);
  await page.mouse.up();
  const keep = page.getByRole("button", { name: "Keep on every step" });
  await keep.click();
  await expect(keep).toHaveAttribute("aria-pressed", "true");
  await next.click();
  await expect.poll(shown).toContain("circle");
  await page.waitForTimeout(1200);
  expect(await shown()).toContain("circle");
  expect(errors).toEqual([]);
});
