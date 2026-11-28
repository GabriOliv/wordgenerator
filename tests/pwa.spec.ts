import { test, expect, type Page } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { publish, serveCopy, waitingWorker } from "./next-build";

// Width and height from a PNG's IHDR chunk: 8-byte signature, then length, "IHDR", width, height (big-endian).
const pngSize = (png: Buffer) => {
  expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  expect(png.subarray(12, 16).toString("latin1")).toBe("IHDR");
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`;
};

test("PWA-01 manifest declares name, standalone, scope and icons", async ({ page }) => {
  await page.goto("/");
  const links = page.locator('link[rel="manifest"]');
  await expect(links).toHaveCount(1);
  const href = await links.evaluate((l) => (l as HTMLLinkElement).href);
  const res = await page.request.get(href);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/manifest+json");
  const manifest = await res.json();
  expect(manifest.name).toBe("Password Generator");
  expect(manifest.display).toBe("standalone");
  for (const key of ["start_url", "scope"]) {
    expect(new URL(manifest[key], href).pathname, key).toMatch(/^\/wordgenerator\//);
  }
  type Icon = { src: string; sizes: string; type?: string; purpose?: string };
  const icons: Icon[] = manifest.icons;
  const sizes = icons.map((i) => i.sizes);
  expect(sizes).toContain("192x192");
  expect(sizes).toContain("512x512");
  expect(icons.some((i) => (i.purpose ?? "").split(/\s+/).includes("maskable"))).toBe(true);
  for (const icon of icons) {
    const file = await page.request.get(new URL(icon.src, href).href);
    expect(file.status(), icon.src).toBe(200);
    expect(file.headers()["content-type"], icon.src).toBe("image/png");
    expect(pngSize(await file.body()), icon.src).toBe(icon.sizes);
  }
});

const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

// Every file of the build on disk, as a path under dist/ with "/" separators.
const buildFiles = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => relative(dir, join(d.parentPath, d.name)).split(sep).join("/"));

// Resolves once this page's registration has an active worker in the "activated" state.
const activated = (page: Page) =>
  page.evaluate(async () => {
    const worker = (await navigator.serviceWorker.ready).active!;
    if (worker.state !== "activated") {
      await new Promise<void>((done) =>
        worker.addEventListener("statechange", () => worker.state === "activated" && done()),
      );
    }
    return { state: worker.state, script: worker.scriptURL, scope: (await navigator.serviceWorker.ready).scope };
  });

test.describe("with service workers", () => {
  test.use({ serviceWorkers: "allow" });

  test("PWA-02 service worker caches every build file", async ({ page }) => {
    await page.goto("/");
    const origin = new URL(page.url()).origin;
    expect(await activated(page)).toEqual({
      state: "activated",
      script: `${origin}/wordgenerator/sw.js`,
      scope: `${origin}/wordgenerator/`,
    });
    // version.json stays out: the page asks the network for it (REL-02).
    const files = buildFiles("dist").filter((f) => f !== "sw.js" && f !== "version.json");
    expect(files).toContain("index.html");
    const caches = await page.evaluate(async () => {
      const out: Record<string, [string, number][]> = {};
      for (const name of await self.caches.keys()) {
        const cache = await self.caches.open(name);
        out[name] = await Promise.all(
          (await cache.keys()).map(async (r): Promise<[string, number]> => [
            r.url,
            (await (await cache.match(r))!.arrayBuffer()).byteLength,
          ]),
        );
      }
      return out;
    });
    // The build cache, and the pin that locks it (LCK-02).
    const pin = caches["wordgenerator-pin"];
    delete caches["wordgenerator-pin"];
    const names = Object.keys(caches);
    expect(names).toHaveLength(1);
    expect(pin.map(([url]) => url)).toEqual([`${origin}/wordgenerator/pin`]);
    const { version } = JSON.parse(readFileSync("package.json", "utf8"));
    expect(names[0]).toBe(`wordgenerator-${version}-${names[0].slice(-16)}`);
    expect(names[0]).toMatch(/-[0-9a-f]{16}$/);
    // Each build file, at its URL, with the bytes on disk.
    const expected = files.map((f): [string, number] => [`${origin}/wordgenerator/${f}`, statSync(join("dist", f)).size]);
    const byUrl = (a: [string, number], b: [string, number]) => a[0].localeCompare(b[0]);
    expect(caches[names[0]].sort(byUrl)).toEqual(expected.sort(byUrl));
  });

  test("PWA-03 page opens and generates offline", async ({ page, context }) => {
    await page.goto("/");
    expect((await activated(page)).state).toBe("activated");
    await context.setOffline(true);
    await page.reload();
    expect(await page.evaluate(() => [navigator.onLine, navigator.serviceWorker.controller !== null])).toEqual([false, true]);
    await page.locator("#keyword").fill("abc");
    await expect(page.locator("#output_password_256")).toHaveValue(ABC_SHA256);
  });

  // PWA-04 ("the next open serves the new build, without a notice") is replaced by LCK-01 in tests/lock.spec.ts (AD-010).

  test("REV-01 new worker caches the new index past the HTTP cache", async ({ context }) => {
    // Like GitHub Pages, the copy lets the browser keep every file for 10 minutes.
    const site = await serveCopy("max-age=600");
    try {
      const tab = await context.newPage();
      await tab.goto(site.url);
      expect((await activated(tab)).state).toBe("activated");
      expect((await tab.request.get(`${site.url}index.html`)).headers()["cache-control"]).toBe("max-age=600");

      // Publish a new build inside the 10 minutes.
      const next = publish(site.dir, "1.1.0");
      await waitingWorker(tab);
      // The new worker's cache holds the new index.html, not the copy the HTTP cache still keeps.
      const cached = await tab.evaluate(
        async ([name, page]) => {
          const hit = await (await caches.open(name)).match(page);
          return hit ? hit.text() : null;
        },
        [next, `${site.url}index.html`],
      );
      expect(cached).toContain('id="new-build"');
    } finally {
      site.close();
    }
  });
});

test("PWA-05 generator works when the service worker fails", async ({ browser }) => {
  for (const mode of ["sw.js 404", "blocked"] as const) {
    const context = await browser.newContext({ serviceWorkers: mode === "blocked" ? "block" : "allow" });
    let swRequests = 0;
    if (mode === "sw.js 404") {
      await context.route("**/sw.js", (route) => {
        swRequests++;
        return route.fulfill({ status: 404, body: "not found" });
      });
    }
    // Records how the page's own register() call ends, without handling the promise the page gets back.
    await context.addInitScript(() => {
      const register = ServiceWorkerContainer.prototype.register;
      let settle: (outcome: string) => void;
      (window as unknown as { swOutcome: Promise<string> }).swOutcome = new Promise((done) => (settle = done));
      ServiceWorkerContainer.prototype.register = function (...args) {
        const result = register.apply(this, args);
        result.then((r) => settle(r ? "registered" : "no registration"), () => settle("rejected"));
        return new Promise((resolve, reject) => result.then(resolve, reject));
      };
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      // SPEC_DEVIATION: "no error reaches the page console" allows one message in the 404 case.
      // Reason: Chromium itself logs this diagnostic, with no script location, whenever sw.js answers 404;
      // no page code can prevent it. Errors from the page (console.error, uncaught or unhandled) still fail.
      const browserDiagnostic =
        mode === "sw.js 404" &&
        m.text() === "A bad HTTP response code (404) was received when fetching the script." &&
        m.location().url === "";
      if (m.type() === "error" && !browserDiagnostic) errors.push(`console: ${m.text()}`);
    });
    await page.goto("/");
    const outcome = await page.evaluate(() => (window as unknown as { swOutcome: Promise<string> }).swOutcome);
    expect(outcome, mode).toBe(mode === "blocked" ? "no registration" : "rejected");
    if (mode === "sw.js 404") expect(swRequests, mode).toBeGreaterThan(0);
    expect(await page.evaluate(() => navigator.serviceWorker.getRegistration()), mode).toBeUndefined();
    await page.locator("#keyword").fill("abc");
    await expect(page.locator("#output_password_256"), mode).toHaveValue(ABC_SHA256);
    expect(errors, mode).toEqual([]);
    await context.close();
  }
});
