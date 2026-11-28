import { test, expect, type Browser, type Page } from "@playwright/test";
import { createHash } from "node:crypto";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");

const KEY = "wordgenerator-theme";
const SYSTEM = [
  { colorScheme: "dark", theme: "void" },
  { colorScheme: "light", theme: "paper" },
] as const;

const html = (page: Page) => page.locator("html");
const darkSwitch = (page: Page) => page.getByRole("switch", { name: "Dark theme" });
const stored = (page: Page) =>
  page.evaluate(() => ({
    local: Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])),
    session: sessionStorage.length,
    cookie: document.cookie,
  }));

const openIn = async (browser: Browser, colorScheme: "dark" | "light") => {
  const context = await browser.newContext({ colorScheme });
  const page = await context.newPage();
  return { context, page };
};

const expectTheme = async (page: Page, theme: "paper" | "void", where: string) => {
  await expect(html(page), where).toHaveAttribute("data-theme", theme);
  await (theme === "void" ? expect(darkSwitch(page), where).toBeChecked() : expect(darkSwitch(page), where).not.toBeChecked());
  // Native controls and scrollbars follow the theme.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), where).toBe(theme === "void" ? "dark" : "light");
};

test("THM-01 theme follows the system preference", async ({ browser }) => {
  for (const { colorScheme, theme } of SYSTEM) {
    const { context, page } = await openIn(browser, colorScheme);
    await page.goto("/");
    await expectTheme(page, theme, colorScheme);
    expect(await stored(page), colorScheme).toEqual({ local: {}, session: 0, cookie: "" });
    expect(await context.cookies(), colorScheme).toEqual([]);
    await context.close();
  }
});

test("THM-02 switch flips the theme and stores only wordgenerator-theme", async ({ browser }) => {
  for (const { colorScheme, theme } of SYSTEM) {
    const { context, page } = await openIn(browser, colorScheme);
    await page.goto("/");
    await expectTheme(page, theme, colorScheme);
    const other = theme === "void" ? ("paper" as const) : ("void" as const);
    for (const [i, next] of ([other, theme] as const).entries()) {
      const where = `${colorScheme} click ${i + 1}`;
      await darkSwitch(page).click();
      await expectTheme(page, next, where);
      expect(await stored(page), where).toEqual({ local: { [KEY]: next }, session: 0, cookie: "" });
    }
    expect(await context.cookies(), colorScheme).toEqual([]);
    await context.close();
  }
});

test("THM-03 saved theme wins over the system", async ({ browser }) => {
  for (const { colorScheme, theme } of SYSTEM) {
    const { context, page } = await openIn(browser, colorScheme);
    await page.goto("/");
    const saved = theme === "void" ? ("paper" as const) : ("void" as const);
    await darkSwitch(page).click();
    await expectTheme(page, saved, colorScheme);
    await page.reload();
    await expectTheme(page, saved, `${colorScheme} reload`);
    // A new tab of the same browser opens with the saved theme too.
    const tab = await context.newPage();
    await tab.goto("/");
    await expectTheme(tab, saved, `${colorScheme} new tab`);
    await context.close();
  }
});

test("THM-04 theme is set before first paint", async ({ browser }) => {
  const cases = [
    { colorScheme: "dark", saved: null, theme: "void" },
    { colorScheme: "light", saved: null, theme: "paper" },
    { colorScheme: "light", saved: "void", theme: "void" },
    { colorScheme: "dark", saved: "paper", theme: "paper" },
  ] as const;
  for (const { colorScheme, saved, theme } of cases) {
    const where = `${colorScheme} saved ${saved}`;
    const { context, page } = await openIn(browser, colorScheme);
    if (saved) {
      await page.goto("/");
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, saved] as const);
    }
    // Records every value data-theme takes on <html>, and whether <body> existed by then.
    await page.addInitScript(() => {
      const w = window as any;
      w.__themes = [];
      new MutationObserver((records) => {
        for (const r of records) {
          const el = r.target as Element;
          if (el === document.documentElement) w.__themes.push({ value: el.getAttribute("data-theme"), body: document.body !== null });
        }
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-theme"] });
    });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.locator("#keyword").fill("abc");
    await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
    const seen = await page.evaluate(() => (window as any).__themes as { value: string | null; body: boolean }[]);
    expect(seen.length, where).toBeGreaterThan(0);
    expect(seen[0], where).toEqual({ value: theme, body: false });
    // Without a click the value never changes.
    expect(seen.filter((s) => s.value !== theme), where).toEqual([]);
    await expectTheme(page, theme, where);
    await context.close();
  }
});

test("THM-05 blocked storage falls back to the system theme", async ({ browser }) => {
  const blocks = {
    // getItem and setItem throw.
    methods: () => {
      const deny = () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      };
      Storage.prototype.getItem = deny;
      Storage.prototype.setItem = deny;
    },
    // Reading window.localStorage throws, as with site data blocked.
    property: () => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("The operation is insecure.", "SecurityError");
        },
      });
    },
  };
  for (const [block, script] of Object.entries(blocks)) {
    for (const { colorScheme, theme } of SYSTEM) {
      const where = `${block} ${colorScheme}`;
      const { context, page } = await openIn(browser, colorScheme);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.addInitScript(script);
      await page.goto("/");
      await expect(html(page), where).toHaveAttribute("data-theme", theme);
      // The switch still flips the theme for this visit.
      await darkSwitch(page).click();
      await expect(html(page), where).toHaveAttribute("data-theme", theme === "void" ? "paper" : "void");
      await darkSwitch(page).click();
      await expect(html(page), where).toHaveAttribute("data-theme", theme);
      // And the generator works.
      await page.locator("#keyword").fill("abc");
      await expect(page.locator("#output_password_256"), where).toHaveValue(hex("sha256", "abc"));
      expect(errors, where).toEqual([]);
      await context.close();
    }
  }
});

test("REV-05 theme follows system changes until the visitor picks one", async ({ browser }) => {
  for (const { colorScheme, theme } of SYSTEM) {
    const other = colorScheme === "dark" ? ("light" as const) : ("dark" as const);
    const otherTheme = theme === "void" ? ("paper" as const) : ("void" as const);
    const { context, page } = await openIn(browser, colorScheme);
    await page.goto("/");
    await expectTheme(page, theme, colorScheme);
    // Nothing saved: the page follows the system both ways, and still saves nothing.
    await page.emulateMedia({ colorScheme: other });
    await expectTheme(page, otherTheme, `${colorScheme} then ${other}`);
    await page.emulateMedia({ colorScheme });
    await expectTheme(page, theme, `${colorScheme} then ${other} then ${colorScheme}`);
    expect(await stored(page), colorScheme).toEqual({ local: {}, session: 0, cookie: "" });
    // A flip is a choice: the page stops following the system.
    await darkSwitch(page).click();
    await expectTheme(page, otherTheme, `${colorScheme} flipped`);
    await page.emulateMedia({ colorScheme: other });
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(200);
    await expectTheme(page, otherTheme, `${colorScheme} flipped, system moved`);
    await context.close();
  }
});
