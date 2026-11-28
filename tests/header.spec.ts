import { test, expect } from "@playwright/test";

const LINKS = [
  "https://github.com/GabriOliv",
  "https://github.com/GabriOliv/wordgenerator",
  "https://gabrioliv.github.io/dossier/",
  "https://pages.github.com/",
];

test("UI-06 About lists the four links", async ({ page }) => {
  await page.goto("/");
  const about = page.locator("details", { has: page.locator("summary", { hasText: /^About$/ }) });
  await expect(about).toHaveCount(1);
  // Closed by default: none of the links shows.
  await expect(about).not.toHaveAttribute("open", /.*/);
  for (const href of LINKS) await expect(page.locator(`a[href="${href}"]`), href).toBeHidden();
  await about.locator("summary").click();
  await expect(about).toHaveAttribute("open", "");
  for (const href of LINKS) {
    const link = about.locator(`a[href="${href}"]`);
    await expect(link, href).toHaveCount(1);
    await expect(link, href).toBeVisible();
    await expect(link, href).toHaveText(/\S/);
    // A link that opens a new tab cannot reach back into this page.
    if ((await link.getAttribute("target")) === "_blank") {
      expect((await link.getAttribute("rel")) ?? "", href).toMatch(/(^|\s)noopener(\s|$)/);
    }
  }
  await expect(about.locator("a[href]")).toHaveCount(LINKS.length);
});
