import { test, expect } from "@playwright/test";

test("FIX-04 html declares lang en", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("FIX-03 page has no spam elements", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("spam")).toHaveCount(0);
  await expect(page.locator("h1", { hasText: "Password Generator" })).toHaveCount(1);
});
