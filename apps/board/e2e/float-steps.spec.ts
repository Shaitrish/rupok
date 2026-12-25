// The floating Back and Next in Teach (src/components/FloatSteps.tsx): on
// from the Classic Tools panel, a tap is one step or page and never a new
// page, a drag moves the pair and keeps its place on another screen size and
// after a reload, and neither a stroke that crosses it nor a resting hand
// presses it.

import { expect, test, type Page } from "@playwright/test";

const op = (page: Page, o: object): Promise<any> => page.evaluate((o) => (window as any).rupokBoardOp(o), o);
const STEPS = `<!doctype html><html data-rupok-steps="2"><head><title>S</title></head><body><p id="n">0</p>
<script>rupok.steps.onChange(n=>{document.getElementById("n").textContent=n})</script></body></html>`;

async function open(page: Page) {
  await page.goto("/board/");
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30_000 });
  await page.evaluate(() => (window as any).rupokLayout.get() !== "classic" && (window as any).rupokLayout.set("classic"));
}

test("floating Back and Next: tap, drag, resize, and out of the way of writing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    try { localStorage.setItem("rupok.tour", "1"); } catch { /* storage blocked */ }
  });
  await open(page);
  await op(page, { op: "add_smart_object", html: STEPS, title: "S", steps: 2, x: 0, y: 0, width: 600, height: 300 });
  await op(page, { op: "add_page" });
  await op(page, { op: "go_to_page", page: 1 });

  const pair = page.locator(".fs-pair");
  await page.keyboard.press("F5");
  await expect(page.locator("html")).toHaveAttribute("data-mode", "teach");
  await expect(pair).toHaveCount(0); // calm until the teacher asks
  await page.locator('.island[data-island="left"]').getByRole("button", { name: "Tools" }).click();
  await page.locator('.cl-tile[data-tile="float-steps"]').click();
  await expect(pair).toBeVisible();

  // Taps: two steps, then the page, then nothing (no new page at the end).
  const next = pair.getByRole("button", { name: "Next", exact: true });
  const back = pair.getByRole("button", { name: "Back", exact: true });
  const n = page.frameLocator(".item.object iframe").locator("#n");
  const counter = page.locator(".viewer-count > span").first();
  await expect(back).toHaveAttribute("aria-disabled", "true");
  await next.click();
  await expect(n).toHaveText("1");
  await expect(back).toHaveAttribute("aria-disabled", "false");
  await next.click();
  await expect(n).toHaveText("2");
  await next.click();
  await expect(counter).toHaveText("2 / 2");
  await expect(next).toHaveAttribute("aria-disabled", "true");
  await next.click({ force: true }); // Playwright waits for ever on aria-disabled
  await expect(counter).toHaveText("2 / 2");
  await back.click();
  await expect(counter).toHaveText("1 / 2");

  // A drag moves the pair and steps nothing.
  const steps = () => op(page, { op: "get_page" }).then((p) => p.items.find((i: any) => i.kind === "object")?.step ?? 0);
  const box = async () => (await pair.boundingBox())!;
  const before = await steps(), from = await box();
  await page.mouse.move(from.x + 40, from.y + 40);
  await page.mouse.down();
  await page.mouse.move(from.x - 460, from.y - 210, { steps: 8 });
  await page.mouse.up();
  const to = await box();
  expect(Math.abs(to.x - (from.x - 500))).toBeLessThan(2);
  expect(Math.abs(to.y - (from.y - 250))).toBeLessThan(2);
  expect(await steps()).toBe(before);

  // The same share of a smaller screen, wholly on it, and still there later.
  const share = (b: { x: number; width: number }, w: number) => (b.x - 12) / (w - 24 - b.width);
  await page.setViewportSize({ width: 900, height: 600 });
  const small = await box();
  expect(share(small, 900)).toBeCloseTo(share(to, 1280), 2);
  await page.mouse.move(small.x + 40, small.y + 40);
  await page.mouse.down();
  await page.mouse.move(2000, 2000, { steps: 4 });
  await page.mouse.up();
  const corner = await box();
  expect(corner.x + corner.width).toBeLessThanOrEqual(900);
  expect(corner.y + corner.height).toBeLessThanOrEqual(600);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => {
    const k = "rupok.floatSteps";
    localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)!), x: 0.5, y: 0.5 }));
  });
  await open(page);
  await page.keyboard.press("F5");
  await expect(pair).toBeVisible();
  const middle = await box();
  expect(Math.abs(middle.x + middle.width / 2 - 640)).toBeLessThan(2);

  // A stroke from the board across both buttons is ink, not a press.
  await page.keyboard.press("p");
  const strokes = () => op(page, { op: "get_page" }).then((p) => p.items.filter((i: any) => i.kind === "stroke").length);
  const [ink, at] = [await strokes(), await steps()];
  const y = middle.y + middle.height / 2;
  await page.mouse.move(middle.x - 80, y);
  await page.mouse.down();
  await page.mouse.move(middle.x + middle.width + 80, y + 6, { steps: 20 });
  await page.mouse.up();
  await expect.poll(strokes).toBe(ink + 1);
  // It may also end on a button.
  await page.mouse.move(middle.x - 80, y + 60);
  await page.mouse.down();
  await page.mouse.move(middle.x + 30, y, { steps: 12 });
  await page.mouse.up();
  await expect.poll(strokes).toBe(ink + 2);
  expect(await steps()).toBe(at);
  expect(await box()).toEqual(middle);

  // Touch: a finger steps; a palm, also one that slides, does nothing.
  const touch = (width: number, dx = 0) =>
    next.evaluate((el, { width, dx }) => {
      el.setPointerCapture = () => {}; // made-up pointers cannot be captured
      const r = el.getBoundingClientRect();
      const o = { bubbles: true, pointerId: 71, pointerType: "touch", button: 0, width, height: width, clientY: r.y + 20 };
      el.dispatchEvent(new PointerEvent("pointerdown", { ...o, clientX: r.x + 20 }));
      el.dispatchEvent(new PointerEvent("pointermove", { ...o, clientX: r.x + 20 + dx }));
      el.dispatchEvent(new PointerEvent("pointerup", { ...o, clientX: r.x + 20 + dx }));
    }, { width, dx });
  await touch(90);
  await touch(90, 200);
  await page.waitForTimeout(200);
  expect(await steps()).toBe(at);
  expect(await box()).toEqual(middle);
  await touch(18);
  await expect.poll(async () => (await steps()) !== at || (await counter.textContent()) !== "1 / 2").toBe(true);
  expect(errors).toEqual([]);
});
