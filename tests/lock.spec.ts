import { test, expect, type Page } from "@playwright/test";
import { activated, cacheState, publish, serveCopy, swOf, waitingWorker } from "./next-build";

const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

test.use({ serviceWorkers: "allow" });

test("LCK-02 first open locks the loaded build", async ({ context }) => {
  const site = await serveCopy();
  try {
    const tab = await context.newPage();
    await tab.goto(site.url);
    expect(await activated(tab)).toBe("activated");
    const { version, cache } = swOf(site.dir);
    expect(cache).toMatch(new RegExp(`^wordgenerator-${version.replace(/\./g, "\\.")}-[0-9a-f]{16}$`));
    expect(await cacheState(tab)).toEqual({ names: [cache, "wordgenerator-pin"].sort(), pin: cache });
  } finally {
    site.close();
  }
});

test("LCK-01 locked build serves after every tab closes", async ({ context }) => {
  const site = await serveCopy();
  try {
    const tab = await context.newPage();
    await tab.goto(site.url);
    expect(await activated(tab)).toBe("activated");
    const { cache: locked, version } = swOf(site.dir);

    const next = publish(site.dir, "1.1.0");
    expect(await (await tab.request.get(site.url)).text()).toContain('id="new-build"');
    await waitingWorker(tab);

    // Last tab closed: the new worker takes over, and still serves the locked build.
    for (const open of context.pages()) await open.close();
    for (let open = 0; open < 2; open++) {
      const page = await context.newPage();
      await page.goto(site.url);
      expect(await activated(page)).toBe("activated");
      expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.waiting)).toBeNull();
      await expect(page).toHaveTitle("Password Generator");
      await expect(page.locator("#keyword")).toBeVisible();
      await expect(page.locator("#new-build")).toHaveCount(0);
      await expect(page.getByRole("banner").getByText(`v${version}`, { exact: true })).toBeVisible();
      // The active worker is the new one: its cache is there, beside the locked one the pin keeps.
      expect(await cacheState(page)).toEqual({ names: [locked, next, "wordgenerator-pin"].sort(), pin: locked });
      await page.close();
    }
  } finally {
    site.close();
  }
});

test("LCK-03 locked build generates offline", async ({ context }) => {
  const site = await serveCopy();
  try {
    const tab = await context.newPage();
    await tab.goto(site.url);
    expect(await activated(tab)).toBe("activated");
    const { version } = swOf(site.dir);
    publish(site.dir, "1.1.0");
    await waitingWorker(tab);
    for (const open of context.pages()) await open.close();

    await context.setOffline(true);
    const page = await context.newPage();
    await page.goto(site.url);
    expect(await page.evaluate(() => [navigator.onLine, navigator.serviceWorker.controller !== null])).toEqual([false, true]);
    await expect(page.locator("#new-build")).toHaveCount(0);
    await expect(page.getByRole("banner").getByText(`v${version}`, { exact: true })).toBeVisible();
    await page.locator("#keyword").fill("abc");
    await expect(page.locator("#output_password_256")).toHaveValue(ABC_SHA256);
  } finally {
    site.close();
  }
});

// Sends {type: "pin", version} to the waiting or active worker, as the update dialog does, and returns its answer.
const askPin = (page: Page, which: "waiting" | "active", version: string) =>
  page.evaluate(
    async ([which, version]) => {
      const worker = (await navigator.serviceWorker.getRegistration())![which as "waiting" | "active"]!;
      const channel = new MessageChannel();
      const answer = new Promise((done) => (channel.port1.onmessage = (event) => done(event.data)));
      worker.postMessage({ type: "pin", version }, [channel.port2]);
      return answer;
    },
    [which, version],
  );

test("MOD-07 a worker of another version refuses the pin", async ({ context }) => {
  const site = await serveCopy();
  try {
    const tab = await context.newPage();
    await tab.goto(site.url);
    expect(await activated(tab)).toBe("activated");
    const { cache: locked, version } = swOf(site.dir);
    const next = publish(site.dir, "1.1.0");
    await waitingWorker(tab);
    // The new worker refuses any version but its own; the locked one refuses the new version.
    expect(await askPin(tab, "waiting", "9.9.9")).toEqual({ ok: false });
    expect(await askPin(tab, "waiting", version)).toEqual({ ok: false });
    expect(await askPin(tab, "active", "1.1.0")).toEqual({ ok: false });
    expect(await cacheState(tab)).toEqual({ names: [locked, next, "wordgenerator-pin"].sort(), pin: locked });
    await tab.reload();
    await expect(tab.getByRole("banner").getByText(`v${version}`, { exact: true })).toBeVisible();
    await expect(tab.locator("#new-build")).toHaveCount(0);
  } finally {
    site.close();
  }
});

test("LCK-02 a lost locked build locks the serving one", async ({ context }) => {
  // Out of Scope: when the browser drops the locked build, the next open is a first visit.
  const site = await serveCopy();
  try {
    const tab = await context.newPage();
    await tab.goto(site.url);
    expect(await activated(tab)).toBe("activated");
    const { cache: locked } = swOf(site.dir);
    const next = publish(site.dir, "1.1.0");
    await waitingWorker(tab);
    expect(await tab.evaluate((name) => caches.delete(name), locked)).toBe(true);
    for (const open of context.pages()) await open.close();

    const page = await context.newPage();
    await page.goto(site.url);
    expect(await activated(page)).toBe("activated");
    expect(await cacheState(page)).toEqual({ names: [next, "wordgenerator-pin"].sort(), pin: next });
    await expect(page.getByRole("banner").getByText("v1.1.0", { exact: true })).toBeVisible();
    await page.locator("#keyword").fill("abc");
    await expect(page.locator("#output_password_256")).toHaveValue(ABC_SHA256);
  } finally {
    site.close();
  }
});
