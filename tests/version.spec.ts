import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");

test("CNT-01 version select starts at 0", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Version")).toHaveValue("0");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
});

test("CNT-04 version select offers 0 to 15", async ({ page }) => {
  await page.goto("/");
  const options = await page.getByLabel("Version").locator("option").allTextContents();
  expect(options.map((o) => o.trim())).toEqual(Array.from({ length: 16 }, (_, i) => String(i)));
  await page.locator("#keyword").fill("abc");
  await page.getByLabel("Version").selectOption("3");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "3abc"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "3abc"));
  await page.getByLabel("Version").selectOption("15");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "15abc"));
});
