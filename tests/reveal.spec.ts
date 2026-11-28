import { test, expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");
const outputs = (page: Page) => [page.locator("#output_password_256"), page.locator("#output_password_512")];
const showAll = (page: Page) => page.getByRole("button", { name: "Show passwords", exact: true });

async function generated(page: Page) {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "abc"));
}

test("SHW-01 outputs start masked", async ({ page }) => {
  // The page as it opens, before any input.
  await page.goto("/");
  await expect(showAll(page)).toHaveAttribute("aria-pressed", "false");
  for (const output of outputs(page)) await expect(output).toHaveAttribute("type", "password");
  // Still masked once there is a password to hide.
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(showAll(page)).toHaveAttribute("aria-pressed", "false");
  for (const output of outputs(page)) await expect(output).toHaveAttribute("type", "password");
});

test("SHW-02 Show passwords reveals both outputs", async ({ page }) => {
  await generated(page);
  await showAll(page).click();
  await expect(showAll(page)).toHaveAttribute("aria-pressed", "true");
  for (const output of outputs(page)) await expect(output).toHaveAttribute("type", "text");
  // Shown as text, the values stay the generated ones.
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "abc"));
});

test("SHW-03 Show passwords masks them again", async ({ page }) => {
  await generated(page);
  await showAll(page).click();
  await showAll(page).click();
  await expect(showAll(page)).toHaveAttribute("aria-pressed", "false");
  for (const output of outputs(page)) await expect(output).toHaveAttribute("type", "password");
});

test("SHW-04 Show passwords leaves keyword and confirmation alone", async ({ page }) => {
  await generated(page);
  await page.locator("#confirm").fill("abc");
  await showAll(page).click();
  await expect(page.locator("#keyword")).toHaveAttribute("type", "password");
  await expect(page.locator("#confirm")).toHaveAttribute("type", "password");
  // Hiding the outputs leaves the masked keyword masked.
  await showAll(page).click();
  await expect(page.locator("#keyword")).toHaveAttribute("type", "password");
  await expect(page.locator("#confirm")).toHaveAttribute("type", "password");
  // With the keyword shown first, showing and then hiding the outputs leaves it shown.
  await page.getByRole("button", { name: "Show keyword", exact: true }).click();
  await expect(page.locator("#keyword")).toHaveAttribute("type", "text");
  await showAll(page).click();
  for (const output of outputs(page)) await expect(output).toHaveAttribute("type", "text");
  await expect(page.locator("#keyword")).toHaveAttribute("type", "text");
  await expect(page.locator("#confirm")).toHaveAttribute("type", "password");
  await showAll(page).click();
  await expect(page.locator("#keyword")).toHaveAttribute("type", "text");
  await expect(page.locator("#confirm")).toHaveAttribute("type", "password");
  for (const output of outputs(page)) await expect(output).toHaveAttribute("type", "password");
});

test("SHW-05 Clear all masks the outputs again", async ({ page }) => {
  await generated(page);
  await showAll(page).click();
  await page.getByRole("button", { name: "Clear all", exact: true }).click();
  await expect(showAll(page)).toHaveAttribute("aria-pressed", "false");
  for (const output of outputs(page)) await expect(output).toHaveAttribute("type", "password");
  // A new keyword after Clear all comes back masked.
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(page.locator("#output_password_256")).toHaveAttribute("type", "password");
});

test("SHW-06 Show passwords state is not stored", async ({ page }) => {
  await generated(page);
  const url = page.url();
  await showAll(page).click();
  await expect(showAll(page)).toHaveAttribute("aria-pressed", "true");
  const stored = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    cookie: document.cookie,
  }));
  expect(stored.local.filter((k) => k !== "wordgenerator-theme")).toEqual([]);
  expect(stored.session).toEqual([]);
  expect(stored.cookie).toBe("");
  expect(page.url()).toBe(url);
  // A reload opens masked again.
  await page.reload();
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(showAll(page)).toHaveAttribute("aria-pressed", "false");
  for (const output of outputs(page)) await expect(output).toHaveAttribute("type", "password");
});

test("SHW-07 Show passwords works while outputs are empty", async ({ page }) => {
  await page.goto("/");
  await showAll(page).click();
  await expect(showAll(page)).toHaveAttribute("aria-pressed", "true");
  for (const output of outputs(page)) {
    await expect(output).toHaveAttribute("type", "text");
    await expect(output).toHaveValue("");
    await expect(output).toHaveAttribute("placeholder", "Type a keyword");
  }
  // The mismatch reason shows in the empty, shown outputs too.
  await page.locator("#keyword").fill("abc");
  await page.locator("#confirm").fill("abd");
  for (const output of outputs(page)) {
    await expect(output).toHaveValue("");
    await expect(output).toHaveAttribute("placeholder", "Confirm must match the keyword");
  }
  // Once they match, the outputs appear as text.
  await page.locator("#confirm").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(page.locator("#output_password_256")).toHaveAttribute("type", "text");
});
