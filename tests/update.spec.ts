import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { activated, cacheState, publish, serveCopy, swOf } from "./next-build";

const { version: VERSION } = JSON.parse(readFileSync("package.json", "utf8"));
const WIDTHS = [360, 390, 768, 1280];

const versionLabel = (page: Page) => page.getByRole("banner").getByText(`v${VERSION}`, { exact: true });
const available = (page: Page, version: string) => page.getByRole("button", { name: `v${version} available`, exact: true });

// Reloads and waits for the page's own version.json request to end, whatever its outcome.
async function reloadAndCheck(page: Page) {
  const ended = page.waitForEvent("requestfinished", (r) => r.url().endsWith("/version.json")).catch(() => null);
  const failed = page.waitForEvent("requestfailed", (r) => r.url().endsWith("/version.json")).catch(() => null);
  await page.reload();
  await Promise.race([ended, failed]);
  // A render after the answer, if any, has happened by now.
  await page.waitForTimeout(300);
}

// Opens the copy, waits for its worker, and reloads so the page is controlled.
async function openControlled(page: Page, url: string) {
  await page.goto(url);
  expect(await activated(page)).toBe("activated");
  await page.reload();
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

test("VER-01 top bar shows the version next to Dark theme", async ({ page }) => {
  await page.goto("/");
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    const label = versionLabel(page);
    await expect(label).toBeVisible();
    const row = page.locator(".site-theme .ds-fc-row");
    const [v, s] = [(await label.boundingBox())!, (await row.boundingBox())!];
    // Beside the switch: on its left, in the same row.
    expect(v.x + v.width, `${width}`).toBeLessThanOrEqual(s.x);
    expect(s.x - (v.x + v.width), `${width}`).toBeLessThan(48);
    expect(v.y < s.y + s.height && s.y < v.y + v.height, `${width}`).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width}`).toBe(true);
  }
});

test.describe("with service workers", () => {
  test.use({ serviceWorkers: "allow" });

  test("UPD-01 newer published version shows the available button", async ({ page }) => {
    const site = await serveCopy();
    try {
      await openControlled(page, site.url);
      await expect(available(page, "1.1.0")).toHaveCount(0);
      publish(site.dir, "1.1.0");
      await reloadAndCheck(page);
      await expect(available(page, "1.1.0")).toBeVisible();
      await expect(versionLabel(page)).toBeVisible();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        const box = (await available(page, "1.1.0").boundingBox())!;
        if (width < 768) expect(box.width >= 44 && box.height >= 44, `${width}`).toBe(true);
        expect(box.x + box.width, `${width}`).toBeLessThanOrEqual(width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${width}`).toBe(true);
      }
    } finally {
      site.close();
    }
  });

  test("UPD-02 no button when the published version is not newer", async ({ page }) => {
    const site = await serveCopy();
    try {
      await openControlled(page, site.url);
      const file = join(site.dir, "version.json");
      const release = JSON.parse(readFileSync(file, "utf8"));
      // Control: a newer one shows the button, so the absence below is the rule, not a slow page.
      publish(site.dir, "1.1.0");
      await reloadAndCheck(page);
      await expect(available(page, "1.1.0")).toBeVisible();
      for (const version of [VERSION, "0.9.0"]) {
        writeFileSync(file, JSON.stringify({ ...release, version }));
        await reloadAndCheck(page);
        await expect(versionLabel(page)).toBeVisible();
        await expect(page.getByRole("button", { name: / available$/ }), version).toHaveCount(0);
      }
      // Numeric, not text: on 1.10.0, a published 1.9.0 is older.
      publish(site.dir, "1.10.0");
      await reloadAndCheck(page);
      await available(page, "1.10.0").click();
      await Promise.all([page.waitForEvent("load"), dialog(page, "1.10.0").getByRole("button", { name: "Update to v1.10.0", exact: true }).click()]);
      await expect(page.getByRole("banner").getByText("v1.10.0", { exact: true })).toBeVisible();
      publish(site.dir, "1.9.0");
      await reloadAndCheck(page);
      await expect(page.getByRole("banner").getByText("v1.10.0", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: / available$/ }), "1.9.0 on 1.10.0").toHaveCount(0);
    } finally {
      site.close();
    }
  });

  test("UPD-06 published version shows past the HTTP cache", async ({ page }) => {
    // Like GitHub Pages, the copy lets the browser keep every file for 10 minutes.
    const site = await serveCopy("max-age=600");
    try {
      await openControlled(page, site.url);
      // The page already asked for version.json at this open; a plain fetch would now answer from the HTTP cache.
      await reloadAndCheck(page);
      await expect(page.getByRole("button", { name: / available$/ })).toHaveCount(0);
      publish(site.dir, "1.1.0");
      await reloadAndCheck(page);
      await expect(available(page, "1.1.0")).toBeVisible();
    } finally {
      site.close();
    }
  });

  test("UPD-03 offline or bad version.json shows no button", async ({ page, context }) => {
    const site = await serveCopy();
    try {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
      page.on("console", (m) => {
        // SPEC_DEVIATION: "no console error" allows Chromium's own line for the failed version.json request.
        // Reason: the browser logs every failed or 404 resource; no page code can prevent it.
        const network = m.text().startsWith("Failed to load resource") && m.location().url.endsWith("/version.json");
        if (m.type() === "error" && !network) errors.push(`console: ${m.text()}`);
      });
      await openControlled(page, site.url);
      const file = join(site.dir, "version.json");
      publish(site.dir, "1.1.0");
      await reloadAndCheck(page);
      await expect(available(page, "1.1.0")).toBeVisible();

      const cases: [string, () => Promise<void> | void][] = [
        ["offline", () => context.setOffline(true)],
        ["404", () => (context.setOffline(false), rmSync(file))],
        ["not json", () => writeFileSync(file, "not json")],
        ["bad version", () => writeFileSync(file, JSON.stringify({ version: "1.1", changes: [] }))],
        ["no changes", () => writeFileSync(file, JSON.stringify({ version: "1.1.0" }))],
      ];
      for (const [name, arrange] of cases) {
        await arrange();
        await reloadAndCheck(page);
        await expect(versionLabel(page), name).toBeVisible();
        await expect(page.getByRole("button", { name: / available$/ }), name).toHaveCount(0);
        await expect(page.locator(".ds-error-notice, .ds-toast"), name).toHaveCount(0);
      }
      expect(errors).toEqual([]);
    } finally {
      site.close();
    }
  });
});

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];
const REPO = "https://github.com/GabriOliv/wordgenerator";
const AUDIT = "The code of every version can be audited in the original repository:";
const dialog = (page: Page, version: string) => page.getByRole("dialog", { name: `Update to v${version}`, exact: true });

// Opens the copy controlled by its worker, publishes each version in turn, and opens the update dialog.
async function openDialog(page: Page, site: { url: string; dir: string }, versions: [string, string[]][]) {
  await openControlled(page, site.url);
  for (const [version, notes] of versions) publish(site.dir, version, notes);
  await reloadAndCheck(page);
  const latest = versions[versions.length - 1][0];
  await available(page, latest).click();
  await expect(dialog(page, latest)).toBeVisible();
  return dialog(page, latest);
}

test.describe("update dialog", () => {
  test.use({ serviceWorkers: "allow" });

  test("MOD-01 button opens the update dialog with title and description", async ({ page }) => {
    const site = await serveCopy();
    try {
      const box = await openDialog(page, site, [["1.1.0", ["Second change."]]]);
      await expect(box.getByRole("heading", { level: 2 })).toHaveText("Update to v1.1.0");
      await expect(box).toHaveAccessibleDescription(`You are on v${VERSION}. The page stays on this version until you update.`);
      await expect(box.locator(".ds-dialog-desc")).toHaveText(`You are on v${VERSION}. The page stays on this version until you update.`);
    } finally {
      site.close();
    }
  });

  test("MOD-02 dialog lists every newer version newest first", async ({ page }) => {
    const site = await serveCopy();
    try {
      await openControlled(page, site.url);
      publish(site.dir, "1.9.0", ["Second change.", "<b>Bold</b> stays text."]);
      publish(site.dir, "1.10.0", ["Third change."]);
      // Oldest first in the file: the order on screen comes from the versions, compared as numbers.
      const file = join(site.dir, "version.json");
      const release = JSON.parse(readFileSync(file, "utf8"));
      writeFileSync(file, JSON.stringify({ ...release, changes: [...release.changes].reverse() }));
      await reloadAndCheck(page);
      await available(page, "1.10.0").click();
      const box = dialog(page, "1.10.0");
      await expect(box).toBeVisible();
      const changes = box.locator(".update-changes");
      await expect(changes.getByRole("heading")).toHaveText(["v1.10.0", "v1.9.0"]);
      await expect(changes.getByRole("list")).toHaveCount(2);
      await expect(changes.getByRole("list").nth(0).getByRole("listitem")).toHaveText(["Third change."]);
      await expect(changes.getByRole("list").nth(1).getByRole("listitem")).toHaveText(["Second change.", "<b>Bold</b> stays text."]);
      await expect(changes.locator("b")).toHaveCount(0);
      // The locked version's own changes are not "what changed".
      await expect(changes).not.toContainText(`v${VERSION}`);
    } finally {
      site.close();
    }
  });

  test("MOD-03 footer links the original repository above the buttons", async ({ page }) => {
    const site = await serveCopy();
    try {
      const box = await openDialog(page, site, [["1.1.0", ["Second change."]]]);
      const audit = box.locator(".update-audit");
      await expect(audit).toHaveText(`${AUDIT} github.com/GabriOliv/wordgenerator`);
      const link = audit.getByRole("link", { name: "github.com/GabriOliv/wordgenerator", exact: true });
      await expect(link).toHaveAttribute("href", REPO);
      await expect(link).toHaveAttribute("target", "_blank");
      const accept = box.getByRole("button", { name: "Update to v1.1.0", exact: true });
      const notNow = box.getByRole("button", { name: "Not now", exact: true });
      const a = (await audit.boundingBox())!;
      const changes = (await box.locator(".update-changes").boundingBox())!;
      // Under the list, over both buttons.
      expect(a.y).toBeGreaterThanOrEqual(changes.y + changes.height);
      for (const button of [accept, notNow]) expect(a.y + a.height).toBeLessThanOrEqual((await button.boundingBox())!.y);
    } finally {
      site.close();
    }
  });

  test("MOD-04 only the change list scrolls", async ({ page }) => {
    const site = await serveCopy();
    try {
      const notes = Array.from({ length: 40 }, (_, i) => `Change number ${i + 1} of this long release.`);
      const box = await openDialog(page, site, [["1.1.0", notes]]);
      const changes = box.locator(".update-changes");
      const fixed = [
        box.locator(".update-audit"),
        box.getByRole("button", { name: "Not now", exact: true }),
        box.getByRole("button", { name: "Update to v1.1.0", exact: true }),
      ];
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        const where = `${viewport.width}`;
        for (const end of ["top", "bottom"]) {
          await changes.evaluate((el, to) => (el.scrollTop = to === "top" ? 0 : el.scrollHeight), end);
          expect(await changes.evaluate((el) => el.scrollHeight > el.clientHeight), where).toBe(true);
          // The dialog itself does not scroll: its foot stays put.
          expect(await box.evaluate((el) => el.scrollHeight <= el.clientHeight), where).toBe(true);
          for (const part of fixed) {
            const r = (await part.boundingBox())!;
            expect(r.y >= 0 && r.y + r.height <= viewport.height, `${where} ${end}`).toBe(true);
            expect(r.x >= 0 && r.x + r.width <= viewport.width, `${where} ${end}`).toBe(true);
          }
        }
        await expect(changes.getByText("Change number 40 of this long release.")).toBeInViewport();
      }
    } finally {
      site.close();
    }
  });

  test("MOD-05 closing the dialog keeps the locked version", async ({ page }) => {
    const site = await serveCopy();
    try {
      const box = await openDialog(page, site, [["1.1.0", ["Second change."]]]);
      const closers: [string, () => Promise<void>][] = [
        ["Not now", () => box.getByRole("button", { name: "Not now", exact: true }).click()],
        ["Escape", () => page.keyboard.press("Escape")],
        ["Close", () => box.getByRole("button", { name: "Close", exact: true }).click()],
        ["backdrop", () => page.mouse.click(4, 4)],
      ];
      for (const [name, close] of closers) {
        if (!(await box.isVisible())) await available(page, "1.1.0").click();
        await expect(box, name).toBeVisible();
        await close();
        await expect(box, name).toBeHidden();
        await expect(versionLabel(page), name).toBeVisible();
        await expect(available(page, "1.1.0"), name).toBeVisible();
        await expect(page.locator("#new-build"), name).toHaveCount(0);
      }
      // Still locked after a reload.
      await reloadAndCheck(page);
      await expect(versionLabel(page)).toBeVisible();
      await expect(page.locator("#new-build")).toHaveCount(0);
    } finally {
      site.close();
    }
  });

  test("UPD-05 update dialog never opens on its own", async ({ page }) => {
    const site = await serveCopy();
    try {
      await openControlled(page, site.url);
      publish(site.dir, "1.1.0");
      await reloadAndCheck(page);
      await expect(available(page, "1.1.0")).toBeVisible();
      await page.waitForTimeout(5000);
      await expect(page.locator("dialog[open]")).toHaveCount(0);
    } finally {
      site.close();
    }
  });

  test("MOD-06 update switches to the new version", async ({ page, context }) => {
    const site = await serveCopy();
    try {
      const box = await openDialog(page, site, [["1.1.0", ["Second change."]]]);
      await Promise.all([page.waitForEvent("load"), box.getByRole("button", { name: "Update to v1.1.0", exact: true }).click()]);
      for (let open = 0; open < 2; open++) {
        await expect(page.getByRole("banner").getByText("v1.1.0", { exact: true })).toBeVisible();
        await expect(versionLabel(page)).toHaveCount(0);
        await expect(page.locator("#new-build")).toHaveText("New build v1.1.0");
        await reloadAndCheck(page);
        await expect(page.getByRole("button", { name: / available$/ })).toHaveCount(0);
        // Closed and opened again: still the new version.
        await page.close();
        page = await context.newPage();
        await page.goto(site.url);
      }
    } finally {
      site.close();
    }
  });

  test("LCK-04 update deletes the old build cache", async ({ page }) => {
    const site = await serveCopy();
    try {
      const { cache: old } = swOf(site.dir);
      const box = await openDialog(page, site, [["1.1.0", ["Second change."]]]);
      const next = swOf(site.dir).cache;
      await expect.poll(async () => (await cacheState(page)).names, { timeout: 15_000 }).toEqual([old, next, "wordgenerator-pin"].sort());
      await Promise.all([page.waitForEvent("load"), box.getByRole("button", { name: "Update to v1.1.0", exact: true }).click()]);
      await expect(page.getByRole("banner").getByText("v1.1.0", { exact: true })).toBeVisible();
      await expect.poll(() => cacheState(page)).toEqual({ names: [next, "wordgenerator-pin"].sort(), pin: next });
    } finally {
      site.close();
    }
  });

  test("MOD-07 failed update keeps the version and shows a toast", async ({ page }) => {
    const site = await serveCopy();
    try {
      await openControlled(page, site.url);
      // One file of the new build cannot be downloaded, so the worker of 1.1.0 never installs.
      publish(site.dir, "1.1.0");
      rmSync(join(site.dir, "icons", "icon-192.png"));
      await reloadAndCheck(page);
      await available(page, "1.1.0").click();
      const box = dialog(page, "1.1.0");
      await box.getByRole("button", { name: "Update to v1.1.0", exact: true }).click();
      await expect(page.locator(".ds-toast").filter({ hasText: `Update failed. Still on v${VERSION}.` })).toBeVisible();
      await expect(box).toBeHidden();
      await expect(versionLabel(page)).toBeVisible();
      await expect(available(page, "1.1.0")).toBeVisible();
      await expect(page.locator("#new-build")).toHaveCount(0);
      expect((await cacheState(page)).pin).toBe(swOf(site.dir).cache.replace("wordgenerator-1.1.0-", `wordgenerator-${VERSION}-`));
    } finally {
      site.close();
    }
  });

  test("MOD-A11Y open update dialog has no axe violations", async ({ page }) => {
    const site = await serveCopy();
    try {
      await openDialog(page, site, [["1.1.0", Array.from({ length: 40 }, (_, i) => `Change ${i + 1}.`)]]);
      // AxeBuilder types `page` with its peer playwright-core; same Page at run time (see tests/a11y.spec.ts).
      const options = { page } as unknown as ConstructorParameters<typeof AxeBuilder>[0];
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        const { violations } = await new AxeBuilder(options).withTags(["wcag2a", "wcag2aa"]).analyze();
        expect(violations.map((v) => `${viewport.width} ${v.id}`)).toEqual([]);
      }
    } finally {
      site.close();
    }
  });
});

test("UPD-04 no service worker shows the version without a button", async ({ page, context }) => {
  // serviceWorkers is "block" by default (AD-004).
  let asked = 0;
  await context.route("**/version.json", (route) => {
    asked++;
    return route.fulfill({ json: { version: "1.1.0", changes: [{ version: "1.1.0", notes: ["Second change."] }] } });
  });
  await page.goto("/");
  await expect(versionLabel(page)).toBeVisible();
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
  await expect(page.getByRole("button", { name: / available$/ })).toHaveCount(0);
  expect(asked).toBe(0);
});
