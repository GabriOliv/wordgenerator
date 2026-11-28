import { test, expect, type Browser, type Locator, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { spyClipboard, writes } from "./clipboard";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];

const generateAbc = async (page: Page) => {
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "abc"));
};

const notifications = (page: Page) => page.getByRole("region", { name: "Notifications" });

const expectInViewport = async (page: Page, locator: Locator, where: string) => {
  const viewport = page.viewportSize()!;
  await expect(locator, where).toBeVisible();
  const box = (await locator.boundingBox())!;
  expect(box.x, `${where} left`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${where} top`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${where} right`).toBeLessThanOrEqual(viewport.width);
  expect(box.y + box.height, `${where} bottom`).toBeLessThanOrEqual(viewport.height);
};

test("CPY-13 successful copy shows a Copied N characters toast at every width", async ({ page }) => {
  await spyClipboard(page);
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await generateAbc(page);
    const cases = [
      { button: "Copy SHA-256 First 10x", n: 10 },
      { button: "Copy Hash SHA 512 all characters", n: 128 },
      { button: "Copy SHA-256 custom size", n: 16 },
    ];
    for (const [i, { button, n }] of cases.entries()) {
      const where = `${viewport.width} ${button}`;
      await page.getByRole("button", { name: button, exact: true }).click();
      await expect.poll(async () => (await writes(page)).length, where).toBe(i + 1);
      // N is the length of what reached the clipboard.
      expect((await writes(page))[i].text, where).toHaveLength(n);
      const title = page.getByText(`Copied ${n} characters`, { exact: true });
      await expectInViewport(page, notifications(page).getByRole("status").locator(".ds-toast", { has: title }), where);
      await expect(page.locator(".ds-toast-error"), where).toHaveCount(0);
    }
  }
});

test("CPY-17 one-character copy shows Copied 1 character", async ({ page }) => {
  await spyClipboard(page);
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await generateAbc(page);
    await page.getByLabel("Custom size", { exact: true }).fill("1");
    let count = 0;
    for (const pos of ["First", "Last"]) {
      await page.locator("label", { hasText: new RegExp(`^${pos}$`) }).click();
      await expect(page.getByLabel(pos, { exact: true })).toBeChecked();
      for (const algo of ["sha256", "sha512"]) {
        const button = `Copy SHA-${algo.slice(3)} custom size`;
        const where = `${viewport.width} ${pos} ${button}`;
        await page.getByRole("button", { name: button, exact: true }).click();
        await expect.poll(async () => (await writes(page)).length, where).toBe(++count);
        const digest = hex(algo, "abc");
        // Exactly one character reached the clipboard: the first or the last of the output.
        expect((await writes(page))[count - 1].text, where).toBe(pos === "First" ? digest.slice(0, 1) : digest.slice(-1));
        const title = page.getByText("Copied 1 character", { exact: true });
        await expectInViewport(page, notifications(page).getByRole("status").locator(".ds-toast", { has: title }), where);
        await expect(page.locator(".ds-toast-error"), where).toHaveCount(0);
      }
    }
  }
});

test("CPY-14 failed copy shows a Copy failed toast", async ({ page }) => {
  await spyClipboard(page, "fail");
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await generateAbc(page);
    for (const button of ["Copy SHA-256 First 10x", "Copy Hash SHA 512 all characters"]) {
      const where = `${viewport.width} ${button}`;
      await page.getByRole("button", { name: button, exact: true }).click();
      const title = page.getByText("Copy failed", { exact: true });
      const toast = notifications(page).getByRole("alert").locator(".ds-toast.ds-toast-error", { has: title });
      await expectInViewport(page, toast, where);
      await expect(notifications(page).getByText(/^Copied/), where).toHaveCount(0);
    }
    expect(await writes(page)).toEqual([]);
  }
});

// Lets React render what a fired timer changed before the next assertion.
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const channel = new MessageChannel();
        let rounds = 0;
        channel.port1.onmessage = () => (++rounds < 3 ? channel.port2.postMessage(0) : resolve());
        channel.port2.postMessage(0);
      }),
  );

// Every copy button that shows its icon at a width: copy, then `icon` for 1500 ms, then copy again.
async function iconCycle(browser: Browser, mode: "ok" | "fail", icon: "check" | "error") {
  // Four widths × every icon button, each through a 1500 ms clock cycle: more than the default 30 s under a loaded machine.
  test.setTimeout(90_000);
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await spyClipboard(page, mode);
    await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
    await page.goto("/");
    await generateAbc(page);
    // Time stands still from here on and moves only by runFor.
    await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
    const all = page.getByRole("button", { name: /^Copy / });
    await expect(all).toHaveCount(24);
    const shown: number[] = [];
    for (let i = 0; i < 24; i++) if (await all.nth(i).locator("svg[data-icon=copy]").isVisible()) shown.push(i);
    // Phones hide the ruler icons (the toast covers them); wider screens show all 24.
    expect(shown, String(viewport.width)).toHaveLength(viewport.width <= 390 ? 4 : 24);
    for (const i of shown) {
      const button = all.nth(i);
      const where = `${viewport.width} ${await button.getAttribute("aria-label")}`;
      await button.click();
      await expect(button.locator(`svg[data-icon=${icon}]`), where).toBeVisible();
      await expect(button.locator("svg[data-icon=copy]"), where).toHaveCount(0);
      await page.clock.runFor(1400);
      await settle(page);
      await expect(button.locator(`svg[data-icon=${icon}]`), `${where} 1400`).toBeVisible();
      await page.clock.runFor(200);
      await expect(button.locator("svg[data-icon=copy]"), `${where} 1600`).toBeVisible();
      await expect(button.locator(`svg[data-icon=${icon}]`), `${where} 1600`).toHaveCount(0);
    }
    await context.close();
  }
}

test("CPY-15 copied button shows the check icon for 1500 ms at every width", async ({ browser }) => {
  await iconCycle(browser, "ok", "check");
});

test("CPY-16 failed copy shows the error icon for 1500 ms", async ({ browser }) => {
  await iconCycle(browser, "fail", "error");
});
