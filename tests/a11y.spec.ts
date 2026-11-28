import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createHash } from "node:crypto";
import { spyClipboard } from "./clipboard";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
];
const THEMES = [
  { colorScheme: "light", theme: "paper" },
  { colorScheme: "dark", theme: "void" },
] as const;

type Finding = { where: string; rule: string; targets: string[] };

// Every WCAG 2 A and AA violation axe finds on the page as it is now.
const audit = async (page: Page, where: string): Promise<Finding[]> => {
  // AxeBuilder types `page` with its peer playwright-core (1.65.1 in the lock), @playwright/test with its own 1.64.1 copy.
  // Same Page at run time; only the two type declarations differ.
  const options = { page } as unknown as ConstructorParameters<typeof AxeBuilder>[0];
  const { violations } = await new AxeBuilder(options).withTags(["wcag2a", "wcag2aa"]).analyze();
  return violations.map((v) => ({ where, rule: v.id, targets: v.nodes.map((n) => n.target.join(" ")) }));
};

test("A11Y-01 no axe violations in any state and width", async ({ browser }) => {
  test.setTimeout(240_000);
  const found: Finding[] = [];
  const audited: string[] = [];
  const check = async (page: Page, where: string) => {
    found.push(...(await audit(page, where)));
    audited.push(where);
  };
  for (const { colorScheme, theme } of THEMES) {
    for (const viewport of VIEWPORTS) {
      const at = `${theme} ${viewport.width}`;
      const context = await browser.newContext({ viewport, colorScheme });
      const page = await context.newPage();
      await spyClipboard(page);
      await page.goto("/");
      await expect(page.locator("html"), at).toHaveAttribute("data-theme", theme);
      await expect(page.locator("#keyword"), at).toBeFocused();
      await check(page, `${at} empty`);

      await page.locator("#keyword").fill("abc");
      await expect(page.locator("#output_password_256"), at).toHaveValue(hex("sha256", "abc"));
      await expect(page.locator("#output_password_512"), at).toHaveValue(hex("sha512", "abc"));
      await check(page, `${at} generated`);

      await page.getByRole("button", { name: "Copy SHA-256 First 10x", exact: true }).click();
      const toast = page.getByRole("region", { name: "Notifications" }).locator(".ds-toast", { hasText: "Copied 10 characters" });
      await expect(toast, at).toBeVisible();
      await check(page, `${at} copied`);
      // The toast was still open when axe read the page.
      await expect(toast, at).toBeVisible();
      await toast.getByRole("button").click();
      await expect(toast, at).toHaveCount(0);

      await page.getByLabel("Confirm").fill("abd");
      await expect(page.getByText("Keywords do not match", { exact: true }), at).toBeVisible();
      await expect(page.locator("#output_password_256"), at).toHaveValue("");
      await check(page, `${at} mismatch`);

      const insecure = await context.newPage();
      await insecure.addInitScript(() => Object.defineProperty(window.crypto, "subtle", { value: undefined }));
      await insecure.goto("/");
      await expect(insecure.locator("section.ds-errnote"), at).toBeVisible();
      await check(insecure, `${at} https-error`);
      await context.close();
    }
  }
  expect(audited).toHaveLength(THEMES.length * VIEWPORTS.length * 5);
  expect(found, found.map((f) => `${f.where}: ${f.rule} ${f.targets.join(", ")}`).join("\n")).toEqual([]);
});

// What names the focused element: its aria-label, else its label text, else its id.
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { name: "body", visible: false, ring: "" };
    const input = el as HTMLInputElement;
    // A summary has no label and no id: its own text names it.
    const name = el.getAttribute("aria-label") ?? input.labels?.[0]?.textContent?.trim() ?? (el.id || (el.textContent ?? "").trim());
    const style = getComputedStyle(el);
    const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
    // A box-shadow ring counts when one of its lengths is not zero.
    const shadow = style.boxShadow !== "none" && /(^|\s)[1-9][\d.]*px/.test(style.boxShadow.replace(/rgba?\([^)]*\)/g, ""));
    return {
      name,
      visible: el.matches(":focus-visible") && (outline || shadow),
      ring: `outline ${style.outlineStyle} ${style.outlineWidth}; box-shadow ${style.boxShadow}`,
    };
  });

const cuts = (hash: string) =>
  ["First", "Last"].flatMap((pos) => [5, 10, 15, 20, 25].map((size) => `Copy SHA-${hash} ${pos} ${String(size).padStart(2, "0")}x`));

const ORDER = [
  // The header comes first: About, then the theme switch.
  "About",
  "Dark theme",
  "Keyword",
  "Show keyword",
  "Clear Keyword Input",
  "Confirm",
  "Version",
  "Alphanumeric + symbols",
  "Generate Button",
  "Clear all",
  "Hash SHA-256 Output Field",
  "Copy Hash SHA 256 all characters",
  ...cuts("256"),
  "Hash SHA-512 Output Field",
  "Copy Hash SHA 512 all characters",
  ...cuts("512"),
  "Custom size",
  "First",
  "Copy SHA-256 custom size",
  "Copy SHA-512 custom size",
];

test("A11Y-02 Tab reaches the controls in order", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#keyword")).toBeFocused();
  // With outputs, the custom copies are enabled and so reachable.
  await page.keyboard.type("abc");
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "abc"));
  // Tab from the document start: a click on the page title moves the starting point there, before every control.
  await page.locator("header.ds-header h1").click();
  await expect(page.locator("#keyword")).not.toBeFocused();
  const seen: Awaited<ReturnType<typeof focused>>[] = [];
  for (let i = 0; i < ORDER.length + 20 && seen.at(-1)?.name !== ORDER.at(-1); i++) {
    await page.keyboard.press("Tab");
    seen.push(await focused(page));
  }
  const names = seen.map((s) => s.name);
  // Each control is reached, after the one listed before it.
  let last = -1;
  for (const name of ORDER) {
    const at = names.indexOf(name, last + 1);
    expect(at, `${name} after ${ORDER[ORDER.indexOf(name) - 1] ?? "start"} in ${names.join(" | ")}`).toBeGreaterThan(last);
    last = at;
  }
  // Every stop shows a focus ring.
  for (const s of seen) expect(s.visible, `${s.name}: ${s.ring}`).toBe(true);
});

test("A11Y-03 every button name holds its visible text", async ({ page }) => {
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(createHash("sha256").update("abc").digest("hex"));
  // A copy opens a toast: its buttons are checked too.
  await page.getByRole("button", { name: "Copy SHA-256 First 10x", exact: true }).click();
  await expect(page.getByText("Copied 10 characters")).toBeVisible();
  const rows = await page.locator("button:visible, summary:visible").evaluateAll((buttons) =>
    buttons.map((b) => {
      const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
      const visible = norm((b as HTMLElement).innerText);
      return { visible, name: norm(b.getAttribute("aria-label") ?? visible) };
    }),
  );
  // 4 input actions, the About summary, 2 × (Copy + 10 cuts), 2 custom copies.
  expect(rows.filter((r) => r.visible !== "").length).toBeGreaterThanOrEqual(29);
  for (const { visible, name } of rows) expect(name, `visible "${visible}"`).toContain(visible);
  expect(rows).toContainEqual({ visible: "05x", name: "copy sha-256 first 05x" });
  expect(rows).toContainEqual({ visible: "clear all", name: "clear all" });
});

test("A11Y-04 no axe violations with outputs shown and popup open", async ({ browser }) => {
  const findings: Finding[] = [];
  for (const { colorScheme, theme } of THEMES) {
    for (const viewport of [VIEWPORTS[0], VIEWPORTS[3]]) {
      const context = await browser.newContext({ colorScheme, viewport });
      const page = await context.newPage();
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.locator("#keyword").fill("abc");
      await page.getByRole("button", { name: "Show passwords", exact: true }).click();
      await expect(page.locator("#output_password_256")).toHaveAttribute("type", "text");
      await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
      findings.push(...(await audit(page, `${theme} ${viewport.width} shown`)));
      await page.locator("summary", { hasText: "About" }).click();
      await page.getByRole("button", { name: "How it works", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "How it works" })).toBeVisible();
      findings.push(...(await audit(page, `${theme} ${viewport.width} popup`)));
      await context.close();
    }
  }
  expect(findings).toEqual([]);
});
