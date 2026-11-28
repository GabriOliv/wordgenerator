import { test, expect } from "@playwright/test";
import { spyClipboard, writes } from "./clipboard";
import AxeBuilder from "@axe-core/playwright";
import { spawn } from "node:child_process";
import { get } from "node:http";

const PROMISE = "Same keyword, version and mode, same password. Nothing stored or sent.";

test("POL-08 promise line reads as a sentence under the title", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const line = page.locator("header.ds-header .ds-header-metatext");
    await expect(line, String(width)).toHaveText(PROMISE);
    const look = await line.evaluate((el) => {
      const cs = getComputedStyle(el);
      // The ink token of the current theme, resolved to the same rgb() form as a computed colour.
      const probe = document.createElement("span");
      probe.style.color = "var(--ds-ink)";
      document.body.appendChild(probe);
      const ink = getComputedStyle(probe).color;
      probe.remove();
      const index = el.parentElement!.querySelector(".ds-index")!.getBoundingClientRect();
      return {
        transform: cs.textTransform,
        family: cs.fontFamily,
        size: parseFloat(cs.fontSize),
        color: cs.color,
        ink,
        // Left-aligned: the sentence starts right after the signal square, not pushed to the right edge.
        gap: el.getBoundingClientRect().left - index.right,
      };
    });
    const where = String(width);
    expect(look.transform, where).toBe("none");
    expect(look.family, where).toMatch(/^"?IBM Plex Sans"?,/);
    expect(look.size, where).toBeGreaterThanOrEqual(15);
    expect(look.size, where).toBeLessThanOrEqual(16);
    expect(look.color, where).toBe(look.ink);
    expect(look.gap, where).toBeLessThanOrEqual(16);
  }
});

test("POL-01 output heads show length, mode and version", async ({ page }) => {
  await page.goto("/");
  const head = (hash: string) => page.locator(`section[aria-labelledby="sec-sha${hash}"] .reading-meta`);
  // Empty outputs: no readout.
  for (const hash of ["256", "512"]) await expect(head(hash), `${hash} empty`).toHaveCount(0);
  await page.locator("#keyword").fill("abc");
  await expect(head("256")).toHaveText("64 CHARS · HEX · V0");
  await expect(head("512")).toHaveText("128 CHARS · HEX · V0");
  await page.getByLabel("Version").selectOption("7");
  await page.getByLabel("Alphanumeric + symbols").check();
  await expect(head("256")).toHaveText("32 CHARS · SYMBOLS · V7");
  await expect(head("512")).toHaveText("64 CHARS · SYMBOLS · V7");
  // The readout sits on the head's own line: it adds no height to the section.
  for (const hash of ["256", "512"]) {
    const [meta, title] = await Promise.all([head(hash).boundingBox(), page.locator(`#sec-sha${hash}`).boundingBox()]);
    expect(meta!.y, hash).toBeGreaterThanOrEqual(title!.y);
    expect(meta!.y + meta!.height, hash).toBeLessThanOrEqual(title!.y + title!.height);
    expect(meta!.x, hash).toBeGreaterThan(title!.x + 100);
  }
  // Mismatch empties the outputs, and the readout goes with them.
  await page.getByLabel("Confirm").fill("abd");
  for (const hash of ["256", "512"]) await expect(head(hash), `${hash} mismatch`).toHaveCount(0);
});

test("POL-02 outputs explain why they are empty", async ({ page }) => {
  const outputs = ["256", "512"].map((hash) => ({
    hash,
    field: page.locator(`#output_password_${hash}`),
    section: page.locator(`section[aria-labelledby="sec-sha${hash}"]`),
  }));
  const expectEmpty = async (placeholder: string, where: string) => {
    for (const { hash, field, section } of outputs) {
      await expect(field, `${where} ${hash}`).toHaveValue("");
      await expect(field, `${where} ${hash}`).toHaveAttribute("placeholder", placeholder);
      await expect(section, `${where} ${hash}`).toHaveAttribute("data-empty", "");
    }
  };
  // Muted ink on the copies of an empty reading, full ink once it has a value.
  const copyColor = () => page.getByRole("button", { name: "Copy SHA-256 First 10x", exact: true }).evaluate((b) => getComputedStyle(b).color);
  const ink = (token: string) =>
    page.evaluate((t) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${t})`;
      document.body.appendChild(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }, token);

  await page.goto("/");
  await expectEmpty("Type a keyword", "empty");
  expect(await copyColor()).toBe(await ink("--ds-ink-muted"));

  await page.locator("#keyword").fill("abc");
  for (const { hash, field, section } of outputs) {
    await expect(field, hash).not.toHaveValue("");
    await expect(section, hash).not.toHaveAttribute("data-empty", /.*/);
  }
  expect(await copyColor()).toBe(await ink("--ds-ink"));

  await page.getByLabel("Confirm").fill("abd");
  await expectEmpty("Confirm must match the keyword", "mismatch");

  await page.addInitScript(() => Object.defineProperty(window.crypto, "subtle", { value: undefined }));
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expectEmpty("Needs HTTPS", "no crypto.subtle");
});

test("POL-09 mismatch message appears inside a standing polite live region", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  // The live region around Confirm is in the page before any error, so its later content is announced.
  const live = page.locator('[aria-live="polite"]', { has: page.locator("#confirm") });
  await expect(live).toHaveCount(1);
  await live.evaluate((el) => ((window as any).__live = el));
  await expect(page.getByText("Keywords do not match")).toHaveCount(0);
  await page.getByLabel("Confirm").fill("abd");
  const message = page.getByText("Keywords do not match", { exact: true });
  await expect(message).toBeVisible();
  expect(await message.evaluate((el) => el.closest('[aria-live="polite"]') === (window as any).__live)).toBe(true);
});

test("POL-10 Generate is an outline button, not the primary action", async ({ page }) => {
  await page.goto("/");
  // Typing already generates: Generate repeats it, so it does not take the signal fill.
  const generate = page.getByRole("button", { name: "Generate Button", exact: true });
  await expect(generate).toHaveClass(/\bds-btn-outline\b/);
  await expect(generate).not.toHaveClass(/\bds-btn-solid\b/);
  await expect(page.locator(".sheet .ds-btn-solid")).toHaveCount(0);
});

test("POL-03 Clear all confirms with a toast", async ({ browser }) => {
  for (const [mode, title] of [
    ["ok", "Cleared. Clipboard emptied."],
    ["fail", "Cleared. Clipboard not emptied."],
  ] as const) {
    const page = await browser.newPage();
    await spyClipboard(page, mode);
    await page.goto("/");
    await page.locator("#keyword").fill("abc");
    await expect(page.locator("#output_password_256")).not.toHaveValue("");
    // A copy toast first: Clear all replaces it.
    await page.getByRole("button", { name: "Copy SHA-256 First 10x", exact: true }).click();
    await expect(page.locator(".ds-toast")).toHaveCount(1);
    await page.getByRole("button", { name: "Clear all", exact: true }).click();
    const toast = page.getByRole("region", { name: "Notifications" }).locator(".ds-toast", { hasText: title });
    await expect(toast, mode).toBeVisible();
    await expect(page.locator(".ds-toast"), mode).toHaveCount(1);
    await expect(page.locator(".ds-toast-error"), mode).toHaveCount(mode === "fail" ? 1 : 0);
    await expect(page.locator("#keyword"), mode).toHaveValue("");
    if (mode === "ok") expect(await writes(page)).toContainEqual({ via: "clipboard", text: "_" });
    await page.close();
  }
});

test("POL-04 fallback copy returns focus to the button", async ({ page }) => {
  await spyClipboard(page, "reject");
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).not.toHaveValue("");
  for (const name of ["Copy SHA-256 First 10x", "Copy Hash SHA 512 all characters"]) {
    const button = page.getByRole("button", { name, exact: true });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await writes(page)).at(-1)?.via, name).toBe("execCommand");
    await expect(button, name).toBeFocused();
    // The temporary textarea is gone.
    await expect(page.locator("textarea"), name).toHaveCount(0);
  }
  expect((await writes(page)).map((w) => w.text.length)).toEqual([10, 128]);
});

test("POL-05 head declares icon, description and theme colors", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "light" });
  const page = await context.newPage();
  await page.goto("/");
  // Favicon: the SVG icon, served.
  const icon = page.locator('link[rel="icon"][type="image/svg+xml"]');
  await expect(icon).toHaveCount(1);
  const iconRes = await page.request.get(await icon.evaluate((l) => (l as HTMLLinkElement).href));
  expect(iconRes.status()).toBe(200);
  expect(iconRes.headers()["content-type"]).toBe("image/svg+xml");
  expect(await iconRes.text()).toContain("<svg");
  // Description for search results and shares.
  const description = await page.locator('meta[name="description"]').getAttribute("content");
  expect(description).toContain("Nothing stored or sent.");
  // Browser chrome: one colour per system scheme, the page ground of paper and void.
  const chrome = () =>
    page.locator('meta[name="theme-color"]').evaluateAll((all) => all.map((m) => [m.getAttribute("media"), m.getAttribute("content")]));
  expect(await chrome()).toEqual([
    ["(prefers-color-scheme: light)", "#f4f4f1"],
    ["(prefers-color-scheme: dark)", "#0a0b0d"],
  ]);
  // Flipping the theme paints the chrome in the chosen ground, whatever the system prefers.
  const theme = page.getByRole("switch", { name: "Dark theme" });
  await theme.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "void");
  expect((await chrome()).map(([, c]) => c)).toEqual(["#0a0b0d", "#0a0b0d"]);
  // The saved choice paints it again on the next open.
  await page.reload();
  expect((await chrome()).map(([, c]) => c)).toEqual(["#0a0b0d", "#0a0b0d"]);
  await theme.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "paper");
  expect((await chrome()).map(([, c]) => c)).toEqual(["#f4f4f1", "#f4f4f1"]);
  // Manifest: id, description, language, categories and a short name that fits under a home-screen icon.
  const href = await page.locator('link[rel="manifest"]').evaluate((l) => (l as HTMLLinkElement).href);
  const manifest = await (await page.request.get(href)).json();
  expect(new URL(manifest.id, href).pathname).toBe("/wordgenerator/");
  expect(manifest.description).toContain("Nothing stored or sent.");
  expect(manifest.lang).toBe("en");
  expect(manifest.categories).toEqual(expect.arrayContaining(["utilities"]));
  expect(manifest.short_name).toBe("Password Gen");
  expect(manifest.short_name.length).toBeLessThanOrEqual(12);
  await context.close();
});

test.describe("with service workers", () => {
  test.use({ serviceWorkers: "allow" });

  test("POL-06 offline navigation to an unknown path falls back to the app", async ({ page, context }) => {
    await page.goto("/");
    await page.evaluate(async () => {
      const worker = (await navigator.serviceWorker.ready).active!;
      if (worker.state !== "activated") {
        await new Promise<void>((done) => worker.addEventListener("statechange", () => worker.state === "activated" && done()));
      }
    });
    const unknown = "/wordgenerator/no/such/page";
    // Online, a path the worker does not cache gets the network's own answer.
    const online = await page.goto(unknown);
    expect(online!.status()).toBe(404);
    await expect(page.locator("#keyword")).toHaveCount(0);
    // Offline, the same path and the scope root with a query open the cached app.
    await context.setOffline(true);
    for (const path of [unknown, "/wordgenerator/?from=home-screen"]) {
      const offline = await page.goto(path);
      expect(offline!.status(), path).toBe(200);
      await page.locator("#keyword").fill("abc");
      await expect(page.locator("#output_password_256"), path).toHaveValue(
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      );
    }
  });
});

test("POL-11 a coarse pointer gets 44 px targets at any width", async ({ browser }) => {
  // A touch laptop or tablet: wide viewport, coarse pointer.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true });
  const page = await context.newPage();
  await page.goto("/");
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
  await page.locator("#keyword").fill("abc");
  const small = await page.evaluate(() =>
    [...document.querySelectorAll(".sheet button, .sheet input:not([type=radio]):not([type=checkbox]), .sheet select")]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => ({ name: el.getAttribute("aria-label") || el.id, height: el.getBoundingClientRect().height }))
      .filter((b) => b.height < 44),
  );
  expect(small).toEqual([]);
  await context.close();
});

test("POL-12 About and the theme switch sit in the one banner", async ({ page }) => {
  await page.goto("/");
  const banner = page.getByRole("banner");
  await expect(banner).toHaveCount(1);
  await expect(banner.getByRole("heading", { level: 1, name: "Password Generator" })).toHaveCount(1);
  await expect(banner.locator("summary", { hasText: /^About$/ })).toHaveCount(1);
  await expect(banner.getByRole("switch", { name: "Dark theme", exact: true })).toHaveCount(1);
  // Nothing on the page sits outside a landmark (axe best-practice "region").
  const options = { page } as unknown as ConstructorParameters<typeof AxeBuilder>[0];
  const { violations } = await new AxeBuilder(options).withRules(["region", "landmark-no-duplicate-banner", "landmark-banner-is-top-level"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
});

test("POL-07 test server answers 400 to a malformed URL", async () => {
  // A server of its own, so a crash cannot take down the one the other tests share.
  const server = spawn(process.execPath, ["tests/server.mjs", "dist", "0"]);
  try {
    const port = await new Promise<string>((done, fail) => {
      server.stdout.once("data", (data) => done(String(data).trim()));
      server.once("exit", (code) => fail(new Error(`server exited with ${code}`)));
    });
    const status = (path: string) =>
      new Promise<number>((done, fail) => get({ host: "127.0.0.1", port, path }, (res) => (res.resume(), done(res.statusCode!))).on("error", fail));
    expect(await status("/wordgenerator/%E0%A4%A")).toBe(400);
    // Still serving afterwards.
    expect(await status("/wordgenerator/")).toBe(200);
    expect(server.exitCode).toBeNull();
  } finally {
    server.kill();
  }
});
