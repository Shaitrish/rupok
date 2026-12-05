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
