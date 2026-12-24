// Dropping things on the Library and on the board. Some file managers and
// browsers (Linux, Wayland) hand the page only the file's address, not the
// file: the app says so instead of doing nothing.

import { expect, test, type Page } from "@playwright/test";

/** A file as a drag carries it: the file itself, or only its address. */
async function drag(page: Page, target: string, what: "file" | "address", drop = true) {
  await page.evaluate(async ([target, what, drop]) => {
    const dt = new DataTransfer();
    if (what === "file") {
      const bytes = await (await fetch("/skills/sample-lesson.rpk")).arrayBuffer();
      dt.items.add(new File([bytes], "sample-lesson.rpk"));
    } else {
      dt.setData("text/uri-list", "file:///home/teacher/sample-lesson.rpk");
      dt.setData("text/plain", "file:///home/teacher/sample-lesson.rpk");
    }
    const el = document.querySelector(target as string)!;
    const send = (type: string) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
    send("dragenter");
    send("dragover");
    if (drop) send("drop");
  }, [target, what, drop] as const);
}

async function openBoard(page: Page) {
  await page.addInitScript(() => {
    try { localStorage.setItem("rupok.tour", "1"); } catch { /* storage blocked */ }
  });
  await page.goto("/board/");
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator("canvas.ink")).toBeVisible();
}

async function openLibrary(page: Page) {
  await openBoard(page);
  await page.evaluate(() => (window as any).rupokLayout.get() !== "classic" && (window as any).rupokLayout.set("classic"));
  await page.getByRole("button", { name: "Main menu" }).click();
  await page.locator('[data-tile="library"]').click();
  await expect(page.locator(".lib")).toBeVisible();
  await page.locator('[data-role="teacher"]').click(); // the first visit asks who you are
}

const libraryHint = (page: Page) => page.locator(".lib-dropzone");
const boardHint = (page: Page) => page.locator(".drop-hint");
const toast = (page: Page) => page.locator(".toast");

test.describe("dropping on the Library", () => {
  test("a lesson file is imported", async ({ page }) => {
    await openLibrary(page);
    await drag(page, ".lib-side", "file", false);
    await expect(libraryHint(page)).toBeVisible();
    await drag(page, ".lib-side", "file");
    await expect(toast(page)).toContainText("Imported 1 lesson");
    await expect(libraryHint(page)).toHaveCount(0);
  });

  test("a drag without the file says so, and never shows the board's hint", async ({ page }) => {
    await openLibrary(page);
    await drag(page, ".lib-side", "address", false);
    await expect(libraryHint(page)).toBeVisible();
    await expect(boardHint(page)).toHaveCount(0);
    await drag(page, ".lib-side", "address");
    await expect(toast(page)).toContainText("This drag did not include the file. Use Import to choose it.");
    await expect(libraryHint(page)).toHaveCount(0);
  });
});

test.describe("dropping on the board", () => {
  test("a lesson file opens", async ({ page }) => {
    await openBoard(page);
    await drag(page, ".input-layer", "file");
    await expect(toast(page)).toContainText("Opened sample-lesson.rpk");
  });

  test("a drag without the file says so", async ({ page }) => {
    await openBoard(page);
    await drag(page, ".input-layer", "address", false);
    await expect(boardHint(page)).toBeVisible();
    await drag(page, ".input-layer", "address");
    await expect(toast(page)).toContainText("This drag did not include the file.");
    await expect(boardHint(page)).toHaveCount(0);
  });
});
