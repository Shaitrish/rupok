// The pictures of Smart Objects in the Pages panel (src/slidePictures.ts):
// taken once while the lesson lies open in Prepare, kept in its file, and shown
// from there the next time, without running a single slide again.

import { expect, test, type Page } from "@playwright/test";

const op = (page: Page, o: object): Promise<any> => page.evaluate((o) => (window as any).rupokBoardOp(o), o);
const slide = (color: string) => `<!doctype html><html data-rupok-steps="2"><head><title>S</title></head>
<body style="margin:0;height:100vh;background:${color}"></body></html>`;
/** Slides run in a hidden frame so far, since the page was loaded. */
const taken = (page: Page) => page.evaluate(() => (window as any).__hidden as number);

async function open(page: Page) {
  await page.goto("/board/");
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30_000 });
  await page.evaluate(() => (window as any).rupokLayout.get() !== "classic" && (window as any).rupokLayout.set("classic"));
}

/** The colour of each thumbnail near its corner. */
const colors = (page: Page) =>
  page.locator("aside.pages .thumb-canvas").evaluateAll((all) =>
    (all as HTMLCanvasElement[]).map((c) => {
      const d = c.getContext("2d")!.getImageData(Math.round(c.width * 0.1), Math.round(c.height * 0.2), 1, 1).data;
      return d[0] > 150 && d[2] < 100 ? "red" : d[2] > 150 && d[0] < 100 ? "blue" : "none";
    }));

test("slide pictures are taken once and kept in the lesson", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    try { localStorage.setItem("rupok.tour", "1"); } catch { /* storage blocked */ }
    (window as any).__hidden = 0;
    const add = Node.prototype.appendChild;
    Node.prototype.appendChild = function <T extends Node>(n: T): T {
      if (this === document.body && n instanceof HTMLIFrameElement) (window as any).__hidden++;
      return add.call(this, n) as T;
    };
  });
  await open(page);
  await op(page, { op: "add_smart_object", html: slide("#e01010"), title: "Red", steps: 2, x: 0, y: 0, width: 1920, height: 1080 });
  await op(page, { op: "add_page" });
  await op(page, { op: "go_to_page", page: 2 });
  await op(page, { op: "add_smart_object", html: slide("#1010e0"), title: "Blue", steps: 2, x: 0, y: 0, width: 1920, height: 1080 });

  // None while presenting, however long.
  await page.keyboard.press("F5");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "teach");
  const before = await taken(page);
  await page.waitForTimeout(9000);
  expect(await taken(page)).toBe(before);

  // Left alone in Prepare: both, with the Pages panel closed.
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "prepare");
  await expect.poll(() => taken(page), { timeout: 40_000 }).toBeGreaterThanOrEqual(before + 2);
  await page.waitForTimeout(14_000); // the last one, and into the file

  // The next times they are there, and no slide runs again. Twice: the first
  // opening leaves a newer recovery copy, which has no pictures in it.
  for (let i = 0; i < 2; i++) {
    await open(page);
    if (!(await page.locator("aside.pages").isVisible())) await page.locator('.island[data-island="right"] .viewer-count').click();
    await expect(page.locator("aside.pages .page-thumb")).toHaveCount(2);
    await expect.poll(() => colors(page), { timeout: 10_000 }).toEqual(["red", "blue"]);
    await page.waitForTimeout(9000);
    expect(await taken(page)).toBe(0);
  }
  expect(errors).toEqual([]);
});
