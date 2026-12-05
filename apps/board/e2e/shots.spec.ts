// Site screenshots of the Classic layout (public/classic-light.webp and
// classic-dark.webp on the home page), taken from the production build so
// they always show the current icons and toolbars. Skipped unless SHOTS=1;
// CI runs it in .github/workflows/web.yml and uploads the PNGs.
//
//   SHOTS=1 E2E_BROWSERS=chromium bunx playwright test shots.spec.ts

import { expect, test } from "@playwright/test";

const OUT = process.env.SHOTS_DIR || "shots";

test.describe("site screenshots", () => {
  test.skip(!process.env.SHOTS, "set SHOTS=1 to take the site screenshots");

  for (const theme of ["light", "dark"] as const) {
    test(`Classic, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: 1600, height: 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.addInitScript(() => {
        try { localStorage.setItem("rupok.tour", "1"); } catch { /* storage blocked */ }
      });
      await page.goto("/board/");
      await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator("canvas.ink")).toBeVisible();
      await page.evaluate(() => (window as any).rupokLayout.get() !== "classic" && (window as any).rupokLayout.set("classic"));
      await expect(page.locator(".island")).toHaveCount(3);
      // The Rupok icons are the default; make sure they are what is drawn.
      await expect(page.locator(".island svg.icon.rp").first()).toBeVisible();
      await page.mouse.move(800, 450);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${OUT}/classic-${theme}.png` });
    });
  }
});

// Phone and tablet views, to review the mobile layout from CI (not shown on
// the site). Touch, a small screen and a phone's pixel ratio, like a real phone.
test.describe("mobile screenshots", () => {
  test.skip(!process.env.SHOTS, "set SHOTS=1 to take the site screenshots");
  test.use({ isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  const sizes = [
    { name: "phone", width: 393, height: 851 },
    { name: "phone-landscape", width: 851, height: 393 },
    { name: "tablet", width: 820, height: 1180 },
  ];

  for (const s of sizes) {
    test(`board, ${s.name}`, async ({ page }) => {
      await page.setViewportSize({ width: s.width, height: s.height });
      await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
      await page.goto("/board/");
      await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator("canvas.ink")).toBeVisible();
      await page.waitForTimeout(800);
      // First visit, as a new teacher sees it (the tour, if any).
      await page.screenshot({ path: `${OUT}/m-${s.name}-first.png` });
      await page.evaluate(() => { try { localStorage.setItem("rupok.tour", "1"); } catch { /* blocked */ } });
      await page.reload();
      await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30_000 });
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${OUT}/m-${s.name}-board.png` });
      const layout = await page.evaluate(() => (window as any).rupokLayout?.get?.());
      for (const l of ["classic", "modern"]) {
        if (l === layout) continue;
        await page.evaluate((x) => (window as any).rupokLayout?.set?.(x), l);
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${OUT}/m-${s.name}-${l}.png` });
      }
    });
  }

  test("home page, phone", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 851 });
    await page.goto("/");
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/m-home.png`, fullPage: true });
  });
});
