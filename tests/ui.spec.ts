import { test, expect } from "@playwright/test";

const SIZES = [5, 10, 15, 20, 25];
const NAMED_BUTTONS = [
  "Show keyword",
  "Clear Keyword Input",
  "Generate Button",
  "Clear all",
  "Copy Hash SHA 256 all characters",
  "Copy Hash SHA 512 all characters",
  ...["256", "512"].flatMap((hash) =>
    ["First", "Last"].flatMap((pos) => SIZES.map((size) => `Copy SHA-${hash} ${pos} ${String(size).padStart(2, "0")}x`)),
  ),
  "Copy SHA-256 custom size",
  "Copy SHA-512 custom size",
];

test("UI-01 controls are Dossier components", async ({ page }) => {
  await page.goto("/");
  // Text fields: keyword, confirmation, both outputs and the custom size.
  for (const id of ["keyword", "confirm", "output_password_256", "output_password_512", "custom_size"]) {
    await expect(page.locator(`.ds-textfield > input#${id}`), id).toHaveCount(1);
  }
  // SPEC_DEVIATION: tasks.md names `ds-select` and `ds-switch`; Dossier 1.2.0 marks them `ds-select-input` and `ds-fc-sw`.
  // Version is a Dossier Select.
  await expect(page.getByLabel("Version")).toHaveClass(/\bds-select-input\b/);
  await expect(page.locator(".ds-select-box > select#version")).toHaveCount(1);
  // Symbols mode is a Dossier Switch.
  const symbols = page.getByLabel("Alphanumeric + symbols");
  await expect(symbols).toHaveClass(/\bds-fc-sw\b/);
  await expect(symbols).toHaveAttribute("role", "switch");
  // The theme toggle is a Dossier Switch too.
  await expect(page.getByRole("switch", { name: "Dark theme", exact: true })).toHaveClass(/\bds-fc-sw\b/);
  // First/Last of the custom cut is a Dossier RadioGroup.
  for (const name of ["First", "Last"]) {
    await expect(page.locator("fieldset.ds-radios").getByLabel(name, { exact: true }), name).toHaveCount(1);
  }
  // Every action and copy is a Dossier Button.
  expect(NAMED_BUTTONS).toHaveLength(28);
  for (const name of NAMED_BUTTONS) {
    await expect(page.getByRole("button", { name, exact: true }), name).toHaveClass(/\bds-btn\b/);
  }
  const plain = await page.locator("button").evaluateAll((all) => all.filter((b) => !b.classList.contains("ds-btn")).length);
  expect(plain).toBe(0);
  // The header is a DataHeader.
  await expect(page.locator("header.ds-header h1")).toHaveText("Password Generator");
});

test("UI-02 keyword has focus on load", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#keyword")).toBeFocused();
});

test("UI-03 mismatch message is linked to Confirm", async ({ page }) => {
  await page.goto("/");
  const confirm = page.getByLabel("Confirm");
  await page.locator("#keyword").fill("abc");
  await confirm.fill("abd");
  await expect(confirm).toHaveAttribute("aria-invalid", "true");
  const id = await confirm.getAttribute("aria-describedby");
  expect(id).toBeTruthy();
  const message = page.locator(`[id="${id}"]`);
  await expect(message).toHaveText("Keywords do not match");
  await expect(message).toBeVisible();
  // It is a Dossier FieldMessage in its error tone.
  await expect(message).toHaveClass(/\bds-tf-msg\b/);
  await expect(message).toHaveClass(/\bds-tf-error\b/);
  // Matching or empty confirmation: the message is gone.
  for (const value of ["abc", ""]) {
    await confirm.fill(value);
    await expect(page.getByText("Keywords do not match"), value).toHaveCount(0);
    await expect(confirm, value).not.toHaveAttribute("aria-invalid", "true");
    await expect(confirm, value).not.toHaveAttribute("aria-describedby", /.+/);
  }
});

test("UI-04 missing crypto.subtle shows an ErrorNotice", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window.crypto, "subtle", { value: undefined }));
  await page.goto("/");
  // SPEC_DEVIATION: tasks.md names `section.ds-error-notice`; Dossier 1.2.0 renders ErrorNotice as `section.ds-errnote`.
  const notice = page.locator("section.ds-errnote");
  await expect(notice).toBeVisible();
  await expect(notice.getByRole("heading")).toHaveText("Hashing unavailable: open this page over HTTPS.");
});

test("UI-05 Show toggles the keyword and aria-pressed", async ({ page }) => {
  await page.goto("/");
  const keyword = page.locator("#keyword");
  const show = page.getByRole("button", { name: "Show keyword", exact: true });
  const expectState = async (pressed: string, type: string) => {
    // The accessible name stays "Show keyword" in both states.
    await expect(show).toHaveCount(1);
    await expect(show).toHaveAttribute("aria-pressed", pressed);
    await expect(keyword).toHaveAttribute("type", type);
    await expect(keyword).toHaveValue("abc");
  };
  await keyword.fill("abc");
  await expectState("false", "password");
  await show.click();
  await expectState("true", "text");
  await show.click();
  await expectState("false", "password");
});

test("UI-07 page has no link back to gabrioliv.github.io", async ({ page }) => {
  await page.goto("/");
  // With About open, every link of the page is on screen.
  await page.locator("summary", { hasText: /^About$/ }).click();
  const hrefs = await page.locator("a[href]").evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).href));
  expect(hrefs.length).toBeGreaterThan(0);
  // The Dossier docs are the only gabrioliv.github.io page a link may open (C9).
  const back = hrefs.filter((h) => /(^|\.)gabrioliv\.github\.io$/i.test(new URL(h).hostname) && h !== "https://gabrioliv.github.io/dossier/");
  expect(back).toEqual([]);
});
