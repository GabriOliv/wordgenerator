import { test, expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { spyClipboard } from "./clipboard";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];
const PHONES = VIEWPORTS.filter((v) => v.width <= 390);

const open = async (page: Page, viewport: { width: number; height: number }) => {
  await page.setViewportSize(viewport);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
};

const generateAbc = async (page: Page) => {
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
};

// Every box listed must sit whole inside the first viewport, with the page not scrolled.
const expectInFirstViewport = async (page: Page, items: { name: string; locator: import("@playwright/test").Locator }[]) => {
  const viewport = page.viewportSize()!;
  expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
  for (const { name, locator } of items) {
    await expect(locator, name).toBeVisible();
    const box = (await locator.boundingBox())!;
    expect(box, name).not.toBeNull();
    expect(box.x, `${name} left`).toBeGreaterThanOrEqual(0);
    expect(box.y, `${name} top`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${name} right`).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height, `${name} bottom`).toBeLessThanOrEqual(viewport.height);
  }
};

test("LAY-01 no horizontal scroll at any width", async ({ page }) => {
  for (const viewport of VIEWPORTS) {
    await open(page, viewport);
    for (const state of ["empty", "generated"]) {
      if (state === "generated") await generateAbc(page);
      const where = `${viewport.width} ${state}`;
      const result = await page.evaluate(() => {
        const doc = document.documentElement;
        const outside = [...document.querySelectorAll("button, input, select, textarea, summary, a, label")]
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => {
            const r = el.getBoundingClientRect();
            const name = el.getAttribute("aria-label") || el.id || (el.textContent ?? "").trim() || el.tagName;
            return { name, left: r.left, right: r.right };
          })
          .filter((c) => c.left < 0 || c.right > doc.clientWidth);
        return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, outside };
      });
      expect(result.clientWidth, where).toBe(viewport.width);
      expect(result.scrollWidth, where).toBeLessThanOrEqual(result.clientWidth);
      expect(result.outside, where).toEqual([]);
    }
  }
});

test("LAY-02 custom size field shows 128 whole at every width", async ({ page }) => {
  for (const viewport of VIEWPORTS) {
    await open(page, viewport);
    const size = page.getByLabel("Custom size", { exact: true });
    await size.fill("128");
    await expect(size).toHaveValue("128");
    // With the caret at the end, a value wider than the field would scroll it.
    await size.press("End");
    const m = await size.evaluate((input: HTMLInputElement) => {
      const cs = getComputedStyle(input);
      // The text "128" drawn in the field's own font, measured in a hidden span.
      const probe = document.createElement("span");
      for (const p of ["font-family", "font-size", "font-weight", "font-style", "font-stretch", "letter-spacing", "font-variant-numeric", "font-feature-settings", "font-kerning"]) {
        probe.style.setProperty(p, cs.getPropertyValue(p));
      }
      Object.assign(probe.style, { position: "absolute", visibility: "hidden", whiteSpace: "pre", padding: "0", border: "0" });
      probe.textContent = input.value;
      document.body.appendChild(probe);
      const text = probe.getBoundingClientRect().width;
      probe.remove();
      return {
        text,
        content: input.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
        scrollWidth: input.scrollWidth,
        clientWidth: input.clientWidth,
        scrollLeft: input.scrollLeft,
      };
    });
    const where = String(viewport.width);
    expect(m.text, where).toBeGreaterThan(0);
    expect(m.scrollWidth, where).toBeLessThanOrEqual(m.clientWidth);
    expect(m.scrollLeft, where).toBe(0);
    expect(m.content, where).toBeGreaterThanOrEqual(m.text);
  }
});

test("LAY-03 controls are at least 44x44 on phones", async ({ page }) => {
  await spyClipboard(page);
  for (const viewport of PHONES) {
    await open(page, viewport);
    for (const state of ["empty", "generated", "copied", "about"]) {
      if (state === "generated") await generateAbc(page);
      // A copy opens a toast with its own close button.
      if (state === "copied") {
        await page.getByRole("button", { name: "Copy SHA-256 First 10x", exact: true }).click();
        await expect(page.locator(".ds-toast")).toBeVisible();
      }
      // The open About shows its four links.
      if (state === "about") {
        const about = page.locator("details", { has: page.locator("summary", { hasText: /^About$/ }) });
        await about.locator("summary").click();
        await expect(about.locator("a[href]")).toHaveCount(4);
        for (const link of await about.locator("a[href]").all()) await expect(link).toBeVisible();
      }
      const boxes = await page.evaluate(() =>
        [...document.querySelectorAll("button, input, select, summary, a")]
          .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden")
          .map((el) => {
            // A radio or a switch is clicked through the visible label row that holds it.
            const toggle = el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox");
            const target = toggle ? (el as HTMLInputElement).labels?.[0] : el;
            const name = el.getAttribute("aria-label") || el.id || (el.textContent ?? "").trim() || (el as HTMLInputElement).value || el.tagName;
            if (!target) return { name, tag: el.tagName, width: 0, height: 0 };
            const r = target.getBoundingClientRect();
            return { name, tag: el.tagName, width: r.width, height: r.height };
          }),
      );
      const where = `${viewport.width} ${state}`;
      // The 27 buttons, 5 text fields, the Version select, the symbols switch and the two radios.
      expect(boxes.length, where).toBeGreaterThanOrEqual(state === "copied" ? 37 : 36);
      // Open About adds its four links to the measured controls.
      if (state === "about") expect(boxes.filter((b) => b.tag === "A").length, where).toBeGreaterThanOrEqual(4);
      expect(boxes.filter((b) => b.width < 44 || b.height < 44), where).toEqual([]);
    }
  }
});

test("LAY-04 whole generator fits 1280x800", async ({ page }) => {
  await open(page, { width: 1280, height: 800 });
  const cuts = page.getByRole("button", { name: /^Copy SHA-(256|512) (First|Last) \d+x$/ });
  await expect(cuts).toHaveCount(20);
  const items = [
    { name: "keyword", locator: page.locator("#keyword") },
    { name: "confirm", locator: page.locator("#confirm") },
    { name: "version", locator: page.locator("#version") },
    { name: "symbols switch", locator: page.locator(".ds-fc", { has: page.getByLabel("Alphanumeric + symbols") }) },
    { name: "output 256", locator: page.locator("#output_password_256") },
    { name: "output 512", locator: page.locator("#output_password_512") },
    ...Array.from({ length: 20 }, (_, i) => ({ name: `cut ${i}`, locator: cuts.nth(i) })),
    ...["256", "512"].map((h) => ({ name: `copy ${h}`, locator: page.getByRole("button", { name: `Copy Hash SHA ${h} all characters` }) })),
    ...["256", "512"].map((h) => ({ name: `custom ${h}`, locator: page.getByRole("button", { name: `Copy SHA-${h} custom size` }) })),
  ];
  expect(items).toHaveLength(30);
  await expectInFirstViewport(page, items);
  await generateAbc(page);
  await expectInFirstViewport(page, items);
});

test("LAY-05 keyword, SHA-256 and its First row fit 390x844", async ({ page }) => {
  await open(page, { width: 390, height: 844 });
  const items = [
    { name: "keyword", locator: page.locator("#keyword") },
    { name: "output 256", locator: page.locator("#output_password_256") },
    ...[5, 10, 15, 20, 25].map((n) => ({ name: `First ${n}`, locator: page.getByRole("button", { name: `Copy SHA-256 First ${String(n).padStart(2, "0")}x`, exact: true }) })),
  ];
  await expectInFirstViewport(page, items);
  await generateAbc(page);
  await expectInFirstViewport(page, items);
});

test("LAY-06 no horizontal scroll from 320 to 1440", async ({ page }) => {
  test.setTimeout(120_000);
  await spyClipboard(page);
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await open(page, { width: 1280, height: 800 });
  // Time stands still from here on, so the toast stays open through its sweep.
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  const widths = Array.from({ length: (1440 - 320) / 5 + 1 }, (_, i) => 320 + i * 5);
  const about = page.locator("details", { has: page.locator("summary", { hasText: /^About$/ }) });
  // Each state is set once, then every width is laid out on it; later states keep what the earlier ones opened.
  const states: [string, () => Promise<void>][] = [
    ["empty", async () => {}],
    ["generated", () => generateAbc(page)],
    [
      "mismatch",
      async () => {
        await page.locator("#confirm").fill("abd");
        await expect(page.getByText("Keywords do not match", { exact: true })).toBeVisible();
      },
    ],
    [
      "about",
      async () => {
        await page.locator("#confirm").fill("");
        await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
        await about.locator("summary").click();
        await expect(about).toHaveAttribute("open", "");
      },
    ],
    [
      "toast",
      async () => {
        await page.getByRole("button", { name: "Copy SHA-256 First 10x", exact: true }).click();
        await expect(page.locator(".ds-toast")).toBeVisible();
      },
    ],
  ];
  const failures: string[] = [];
  for (const [state, enter] of states) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await enter();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      const r = await page.evaluate(() => {
        const doc = document.documentElement;
        const outside = [...document.querySelectorAll("button, input, select, textarea, summary, a, label")]
          .filter((el) => el.getClientRects().length > 0)
          .map((el) => {
            const box = el.getBoundingClientRect();
            const name = el.getAttribute("aria-label") || el.id || (el.textContent ?? "").trim() || el.tagName;
            return { name, left: box.left, right: box.right };
          })
          .filter((c) => c.left < 0 || c.right > doc.clientWidth)
          .map((c) => c.name);
        return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, outside };
      });
      if (r.clientWidth !== width || r.scrollWidth > r.clientWidth || r.outside.length > 0) {
        failures.push(`${state} ${width}: client ${r.clientWidth}, scroll ${r.scrollWidth}, outside [${r.outside.join(", ")}]`);
      }
    }
    // The state is still on screen after its sweep.
    if (state === "toast") await expect(page.locator(".ds-toast")).toBeVisible();
    if (state === "about") await expect(about).toHaveAttribute("open", "");
  }
  expect(widths).toHaveLength(225);
  expect(failures, failures.join("\n")).toEqual([]);
});

test("LAY-07 open About uses the full width on narrow screens", async ({ page }) => {
  await open(page, { width: 320, height: 800 });
  const summary = page.locator("summary", { hasText: /^About$/ });
  await summary.click();
  // Up to 600 px: past that the text stops at its 68ch measure.
  for (let width = 320; width <= 600; width += 5) {
    await page.setViewportSize({ width, height: 800 });
    const [bar, text, label, tools] = await Promise.all(
      [page.locator(".site-bar"), page.locator(".about"), summary, page.locator(".site-tools")].map(async (l) => (await l.boundingBox())!),
    );
    // Only the 32 px indent of the accordion is taken from the text.
    expect(text.width, `${width}`).toBeGreaterThanOrEqual(bar.width - 32);
    // The tools share the summary's line: right of the label, above the text.
    expect(label.x + label.width, `${width}`).toBeLessThanOrEqual(tools.x);
    expect(tools.y + tools.height, `${width}`).toBeLessThanOrEqual(text.y);
  }
});

test("LAY-08 Show passwords and Clear all sit side by side, with no Generate", async ({ page }) => {
  await open(page, { width: 320, height: 800 });
  await expect(page.getByRole("button", { name: /generate/i })).toHaveCount(0);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const [show, clear] = await Promise.all(
      ["Show passwords", "Clear all"].map(async (name) => (await page.getByRole("button", { name, exact: true }).boundingBox())!),
    );
    expect(clear.y, `${width}`).toBe(show.y);
    expect(clear.x, `${width}`).toBeGreaterThan(show.x + show.width);
    expect(clear.x + clear.width, `${width}`).toBeLessThanOrEqual(width);
  }
});
