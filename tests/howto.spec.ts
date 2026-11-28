import { test, expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { CLASSES, derive, hashInput, slice } from "../src/generator";

const SHA256 = "a665a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27ae3";
const SYMBOLS = "kX4&gO7@nW2-fM9%eW1$vF0*xM4-nG2?";

const howTo = (page: Page) => page.getByRole("button", { name: "How it works", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "How it works" });
const value = (page: Page, key: string) => dialog(page).locator(`[data-value="${key}"]`);

async function openAbout(page: Page) {
  await page.goto("/");
  await page.locator("summary", { hasText: "About" }).click();
}

async function openHowTo(page: Page) {
  await openAbout(page);
  await howTo(page).click();
  await expect(dialog(page)).toBeVisible();
}

// The Symbols mode diagram, byte by byte: the sum, the class alphabet and the highlighted character.
const rows = (page: Page) =>
  dialog(page)
    .locator('svg[data-diagram="symbols"] [data-byte]')
    .evaluateAll((gs) =>
      gs.map((g) => [
        g.querySelector("[data-sum]")!.textContent!,
        Array.from(g.querySelectorAll("[data-chars] text"), (t) => t.textContent).join(""),
        Array.from(g.querySelectorAll("[data-chars] text.dg-signal"), (t) => t.textContent).join(""),
      ]),
    );

test("HOW-01 About shows How it works", async ({ page }) => {
  await page.goto("/");
  await expect(howTo(page)).toBeHidden();
  await page.locator("summary", { hasText: "About" }).click();
  await expect(howTo(page)).toBeVisible();
});

test("HOW-02 How it works opens a Dialog", async ({ page }) => {
  await openAbout(page);
  await expect(dialog(page)).toHaveCount(0);
  await howTo(page).click();
  const box = page.locator("dialog.ds-dialog");
  await expect(box).toBeVisible();
  expect(await box.evaluate((d: HTMLDialogElement) => d.open && d.matches(":modal"))).toBe(true);
  await expect(box.locator(".ds-dialog-title")).toHaveText("How it works");
  await expect(dialog(page)).toBeVisible();
});

test("HOW-03 popup shows the five steps for 123 in order", async ({ page }) => {
  await openHowTo(page);
  const steps = dialog(page).locator("ol.howto-steps > li");
  await expect(steps).toHaveCount(5);
  await expect(steps.locator(".howto-head")).toHaveText(["Version", "Bytes", "Hash", "Symbols mode", "Cut"]);
  // Each value, exactly as the spec writes it.
  for (const [key, text] of [
    ["v0", "123"],
    ["v3", "3123"],
    ["bytes", "123"],
    ["bytes-hex", "31 32 33"],
    ["sha256", SHA256],
    ["sha512-start", "3c9909afec25354d"],
    ["symbols", SYMBOLS],
    ["first10", "a665a45920"],
    ["last5", "27ae3"],
  ]) {
    await expect(value(page, key), key).toHaveText(text);
  }
  expect(await rows(page)).toEqual([
    ["a6 = 166 · 166 mod 26 = 10", "abcdefghijklmnopqrstuvwxyz", "k"],
    ["65 = 101 · 101 mod 26 = 23", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "X"],
    ["a4 = 164 · 164 mod 10 = 4", "0123456789", "4"],
    ["59 = 89 · 89 mod 12 = 5", "!@#$%&*-_=+?", "&"],
  ]);
  // Steps in order: version, bytes, both hashes, the symbols sums and result, the cut.
  const order = ["3123", "31 32 33", SHA256, "3c9909afec25354d", "166 mod 26 = 10", "89 mod 12 = 5", SYMBOLS, "a665a45920", "27ae3"];
  const text = (await dialog(page).textContent())!.replace(/\s+/g, " ");
  let last = -1;
  for (const part of order) {
    const at = text.indexOf(part, last + 1);
    expect(at, part).toBeGreaterThan(last);
    last = at;
  }
  await expect(steps.nth(2)).toContainText("64 hex characters");
  await expect(steps.nth(2)).toContainText("128 hex characters");
});

test("HOW-04 popup values match the generator", async ({ page }) => {
  await openHowTo(page);
  const hex256 = (await derive("123", 0, false)).sha256;
  const hex512 = (await derive("123", 0, false)).sha512;
  const bytes = createHash("sha256").update("123", "utf8").digest();
  expect(hex256).toBe(createHash("sha256").update("123", "utf8").digest("hex"));
  await expect(value(page, "v0")).toHaveText(hashInput("123", 0));
  await expect(value(page, "v3")).toHaveText(hashInput("123", 3));
  await expect(value(page, "bytes-hex")).toHaveText(Buffer.from("123", "utf8").toString("hex").match(/../g)!.join(" "));
  await expect(value(page, "sha256")).toHaveText(hex256);
  expect(hex256).toHaveLength(64);
  expect(hex512).toHaveLength(128);
  await expect(value(page, "sha512-start")).toHaveText(hex512.slice(0, 16));
  await expect(value(page, "symbols")).toHaveText((await derive("123", 0, true)).sha256);
  await expect(value(page, "first10")).toHaveText(slice(hex256, 10, "first"));
  await expect(value(page, "last5")).toHaveText(slice(hex256, 5, "last"));
  // The prose numbers: the version range of the Version select, the digest sizes and the class order.
  const versions = await page.locator("#version option").evaluateAll((os) => os.map((o) => Number((o as HTMLOptionElement).value)));
  const steps = dialog(page).locator("ol.howto-steps > li");
  await expect(steps.nth(0)).toContainText(`versions 1 to ${Math.max(...versions)} put the number in front`);
  expect(Math.min(...versions)).toBe(0);
  const bytes512 = createHash("sha512").update("123", "utf8").digest();
  await expect(steps.nth(2)).toContainText(`into ${bytes.length} bytes, shown as ${hex256.length} hex characters`);
  await expect(steps.nth(2)).toContainText(`gives ${bytes512.length} bytes, ${hex512.length} hex characters`);
  const kinds = ["lowercase", "uppercase", "digit", "symbol"];
  // The class order the text names is the generator's.
  expect(CLASSES.map((c) => (c === c.toLowerCase() && /[a-z]/.test(c) ? "lowercase" : /[A-Z]/.test(c) ? "uppercase" : /\d/.test(c) ? "digit" : "symbol"))).toEqual(kinds);
  await expect(steps.nth(3)).toContainText(`the classes taking turns: ${kinds.join(", ")};`);
  expect(await rows(page)).toEqual(
    Array.from(bytes.subarray(0, 4), (b, i) => {
      const size = CLASSES[i % 4].length;
      return [`${b.toString(16).padStart(2, "0")} = ${b} · ${b} mod ${size} = ${b % size}`, CLASSES[i % 4], CLASSES[i % 4][b % size]];
    }),
  );
});

test("HOW-05 closing returns focus to How it works", async ({ page }) => {
  await openHowTo(page);
  await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(howTo(page)).toBeFocused();
  await howTo(page).click();
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(howTo(page)).toBeFocused();
});

test("HOW-06 popup fits 320 to 1440 without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openHowTo(page);
  for (let width = 320; width <= 1440; width += 5) {
    await page.setViewportSize({ width, height: 800 });
    const m = await page.evaluate(() => {
      const d = document.querySelector("dialog.ds-dialog")!;
      const r = d.getBoundingClientRect();
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        box: d.scrollWidth - d.clientWidth,
        left: r.left,
        right: r.right,
        view: document.documentElement.clientWidth,
      };
    });
    expect(m.page, `page at ${width}`).toBeLessThanOrEqual(0);
    expect(m.box, `popup at ${width}`).toBeLessThanOrEqual(0);
    expect(m.left, `left at ${width}`).toBeGreaterThanOrEqual(0);
    expect(m.right, `right at ${width}`).toBeLessThanOrEqual(m.view);
  }
});
