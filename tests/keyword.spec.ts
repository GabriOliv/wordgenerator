import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");

test("KEY-01 keyword starts masked", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#keyword")).toHaveAttribute("type", "password");
});

test("KEY-02 eye toggles keyword visibility", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  const eye = page.getByRole("button", { name: "Show keyword" });
  await eye.click();
  await expect(page.locator("#keyword")).toHaveAttribute("type", "text");
  await expect(page.locator("#keyword")).toHaveValue("abc");
  await eye.click();
  await expect(page.locator("#keyword")).toHaveAttribute("type", "password");
});

test("KEY-03 eye reflects state in aria-pressed", async ({ page }) => {
  await page.goto("/");
  const eye = page.getByRole("button", { name: "Show keyword" });
  await expect(eye).toHaveAttribute("aria-pressed", "false");
  await eye.click();
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  await eye.click();
  await expect(eye).toHaveAttribute("aria-pressed", "false");
});

test("KEY-04 eye leaves confirmation and outputs masked", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await page.getByRole("button", { name: "Show keyword" }).click();
  await expect(page.locator("#keyword")).toHaveAttribute("type", "text");
  await expect(page.getByLabel("Confirm")).toHaveAttribute("type", "password");
  await expect(page.locator("#output_password_256")).toHaveAttribute("type", "password");
  await expect(page.locator("#output_password_512")).toHaveAttribute("type", "password");
});

test("KEY-05 empty confirmation still generates", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Confirm")).toHaveValue("");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "abc"));
  await expect(page.getByText("Keywords do not match")).toHaveCount(0);
});

test("KEY-06 mismatched confirmation blocks outputs", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await page.getByLabel("Confirm").fill("abd");
  await expect(page.getByText("Keywords do not match")).toBeVisible();
  await expect(page.locator("#output_password_256")).toHaveValue("");
  await expect(page.locator("#output_password_512")).toHaveValue("");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.locator("#output_password_256")).toHaveValue("");
});

test("KEY-07 matching confirmation generates", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await page.getByLabel("Confirm").fill("abd");
  await expect(page.getByText("Keywords do not match")).toBeVisible();
  await page.getByLabel("Confirm").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "abc"));
  await expect(page.getByText("Keywords do not match")).toHaveCount(0);
});

test("KEY-08 Clear Key empties keyword and confirmation", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await page.getByLabel("Confirm").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await page.getByRole("button", { name: "Clear Keyword Input" }).click();
  await expect(page.locator("#keyword")).toHaveValue("");
  await expect(page.getByLabel("Confirm")).toHaveValue("");
  await expect(page.locator("#output_password_256")).toHaveValue("");
});

test("GEN-08 Clear All resets inputs and keeps the toggle", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await page.getByLabel("Confirm").fill("abc");
  await page.getByLabel("Version").selectOption("5");
  await page.getByLabel("Alphanumeric + symbols").check();
  await expect(page.locator("#output_password_256")).not.toHaveValue("");
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.locator("#keyword")).toHaveValue("");
  await expect(page.getByLabel("Confirm")).toHaveValue("");
  await expect(page.locator("#output_password_256")).toHaveValue("");
  await expect(page.locator("#output_password_512")).toHaveValue("");
  await expect(page.getByLabel("Version")).toHaveValue("0");
  await expect(page.getByLabel("Alphanumeric + symbols")).toBeChecked();
});
