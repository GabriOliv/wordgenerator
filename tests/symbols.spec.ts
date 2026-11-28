import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";

const CLASSES = ["abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789", "!@#$%&*-_=+?"];
const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");
const symbols = (algo: string, text: string) =>
  [...createHash(algo).update(text, "utf8").digest()].map((b, i) => CLASSES[i % 4][b % CLASSES[i % 4].length]).join("");

test("OUT-01 symbols toggle starts off", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Alphanumeric + symbols")).not.toBeChecked();
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
});

test("OUT-06 toggling recalculates both outputs", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await page.getByLabel("Version").selectOption("2");
  await page.getByLabel("Alphanumeric + symbols").check();
  await expect(page.locator("#output_password_256")).toHaveValue(symbols("sha256", "2abc"));
  await expect(page.locator("#output_password_512")).toHaveValue(symbols("sha512", "2abc"));
  await page.getByLabel("Alphanumeric + symbols").uncheck();
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "2abc"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "2abc"));
});
