import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spyClipboard, writes } from "./clipboard";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");
const srcFiles = () =>
  readdirSync("src", { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => join(d.parentPath, d.name));

test("CPY-01 Copy writes the whole output", async ({ page }) => {
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await page.getByRole("button", { name: "Copy Hash SHA 256 all characters" }).click();
  await page.getByRole("button", { name: "Copy Hash SHA 512 all characters" }).click();
  await expect.poll(() => writes(page)).toEqual([
    { via: "clipboard", text: hex("sha256", "abc") },
    { via: "clipboard", text: hex("sha512", "abc") },
  ]);
});

test("CPY-09 empty output copies nothing", async ({ page }) => {
  await spyClipboard(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Copy Hash SHA 256 all characters" }).click();
  await page.getByRole("button", { name: "Copy Hash SHA 512 all characters" }).click();
  await page.getByRole("button", { name: "Copy SHA-256 First 10x" }).click();
  await page.getByRole("button", { name: "Copy SHA-512 Last 05x" }).click();
  await page.waitForTimeout(300);
  expect(await writes(page)).toEqual([]);
  // No feedback for an empty output either.
  await expect(page.locator("#copy_status")).toHaveText("");
  await expect(page.locator("svg[data-icon=check], svg[data-icon=error]")).toHaveCount(0);
  // Nor a toast.
  await expect(page.getByRole("region", { name: "Notifications" })).toHaveCount(1);
  await expect(page.locator(".ds-toast")).toHaveCount(0);
});

test("CPY-10 clipboard writes go through clip_board with fallback", async ({ browser }) => {
  for (const mode of ["ok", "none", "reject"] as const) {
    const page = await browser.newPage();
    await spyClipboard(page, mode);
    await page.goto("/");
    await page.locator("#keyword").fill("abc");
    await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
    await page.getByRole("button", { name: "Copy Hash SHA 256 all characters" }).click();
    const via = mode === "ok" ? "clipboard" : "execCommand";
    await expect.poll(() => writes(page), mode).toEqual([{ via, text: hex("sha256", "abc") }]);
    await page.close();
  }
  // Only clipBoard touches the clipboard APIs, so reverting it alone rolls back the change.
  const source = readFileSync("src/clipboard.ts", "utf8");
  const body = source.match(/function clipBoard\([\s\S]*?\n}\n/)![0];
  expect(body).toContain("navigator.clipboard.writeText");
  expect(body).toContain("execCommand");
  const outside = source.replace(body, "");
  expect(outside).not.toMatch(/navigator\.clipboard|execCommand/);
  const others = srcFiles().filter((f) => f !== join("src", "clipboard.ts"));
  expect(others.length).toBeGreaterThan(0);
  for (const file of others) expect(readFileSync(file, "utf8"), file).not.toMatch(/navigator\.clipboard|execCommand/);
});

test("CPY-12 Clear All writes an underscore", async ({ page }) => {
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect.poll(() => writes(page)).toEqual([{ via: "clipboard", text: "_" }]);
});

const SIZES = [5, 10, 15, 20, 25];
const cut = (output: string, size: number, pos: string) => (pos === "First" ? output.slice(0, size) : output.slice(-size));

test("CPY-02 First N copies the leading characters", async ({ page }) => {
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await page.getByRole("button", { name: "Copy SHA-256 First 10x" }).click();
  await page.getByRole("button", { name: "Copy SHA-512 First 05x" }).click();
  await expect.poll(() => writes(page)).toEqual([
    { via: "clipboard", text: "ba7816bf8f" },
    { via: "clipboard", text: "ddaf3" },
  ]);
});

test("CPY-03 Last N copies the trailing characters", async ({ page }) => {
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await page.getByRole("button", { name: "Copy SHA-256 Last 10x" }).click();
  await page.getByRole("button", { name: "Copy SHA-512 Last 05x" }).click();
  await expect.poll(() => writes(page)).toEqual([
    { via: "clipboard", text: "61f20015ad" },
    { via: "clipboard", text: "ca49f" },
  ]);
});

test("CPY-04 each output offers sizes 5 to 25", async ({ page }) => {
  await page.goto("/");
  for (const hash of ["256", "512"]) {
    for (const pos of ["First", "Last"]) {
      for (const size of SIZES) {
        await expect(page.getByRole("button", { name: `Copy SHA-${hash} ${pos} ${String(size).padStart(2, "0")}x`, exact: true })).toHaveCount(1);
      }
    }
  }
  await expect(page.getByRole("button", { name: /^Copy SHA-\d+ (First|Last) \d+x$/ })).toHaveCount(20);
});

test("CPY-11 one shared copy handler", async ({ page }) => {
  const script = srcFiles()
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  const html = readFileSync("index.html", "utf8");
  expect(script).not.toMatch(/copy_(256|512|MD5)_/);
  expect(html).not.toMatch(/onclick="copy_/);
  // The shared handler still works for both outputs and every kind of copy.
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await page.getByRole("button", { name: "Copy Hash SHA 512 all characters" }).click();
  await page.getByRole("button", { name: "Copy SHA-256 Last 25x" }).click();
  await expect.poll(() => writes(page)).toEqual([
    { via: "clipboard", text: hex("sha512", "abc") },
    { via: "clipboard", text: hex("sha256", "abc").slice(-25) },
  ]);
});

// Every First/Last button: the copied text has the size its visible label and its aria-label state.
async function eachSliceButton(page: import("@playwright/test").Page) {
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "abc"));
  const buttons = page.getByRole("button", { name: /^Copy SHA-\d+ (First|Last) \d+x$/ });
  const count = await buttons.count();
  expect(count).toBe(20);
  const rows: { visible: string; aria: string; copied: string }[] = [];
  for (let i = 0; i < count; i++) {
    await buttons.nth(i).click();
    await expect.poll(async () => (await writes(page)).length).toBe(i + 1);
    rows.push({
      visible: (await buttons.nth(i).innerText()).trim(),
      aria: (await buttons.nth(i).getAttribute("aria-label")) ?? "",
      copied: (await writes(page))[i].text,
    });
  }
  return rows;
}

test("FIX-01 visible labels match copied size", async ({ page }) => {
  for (const row of await eachSliceButton(page)) {
    expect(row.visible, row.aria).toMatch(new RegExp(`^0?${row.copied.length}x$`));
  }
});

test("FIX-02 aria-labels match copied size", async ({ page }) => {
  for (const row of await eachSliceButton(page)) {
    const [, hash, pos, size] = row.aria.match(/^Copy SHA-(256|512) (First|Last) (\d+)x$/)!;
    const output = hex(hash === "256" ? "sha256" : "sha512", "abc");
    expect(row.copied, row.aria).toBe(cut(output, Number(size), pos));
  }
});

test("CPY-07 successful copy shows check icon and Copied", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  // Time stands still from here on and moves only by runFor, so 1400 ms means 1400 ms.
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  const button = page.getByRole("button", { name: "Copy SHA-256 First 10x" });
  await button.click();
  await expect(button.locator("svg[data-icon=check]")).toHaveCount(1);
  await expect(page.locator("#copy_status")).toHaveText("Copied");
  await expect(page.locator("#copy_status")).toHaveAttribute("aria-live", "polite");
  await page.clock.runFor(1400);
  await expect(button.locator("svg[data-icon=check]")).toHaveCount(1);
  await page.clock.runFor(200);
  await expect(button.locator("svg[data-icon=copy]")).toHaveCount(1);
  await expect(button.locator("svg[data-icon=check]")).toHaveCount(0);
  // The whole-output button flashes too.
  await page.getByRole("button", { name: "Copy Hash SHA 512 all characters" }).click();
  await expect(page.getByRole("button", { name: "Copy Hash SHA 512 all characters" }).locator("svg[data-icon=check]")).toHaveCount(1);
});

test("CPY-08 failed copy shows x icon and Copy failed", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await spyClipboard(page, "fail");
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  // Time stands still from here on and moves only by runFor, so 1400 ms means 1400 ms.
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  const button = page.getByRole("button", { name: "Copy Hash SHA 256 all characters" });
  await button.click();
  await expect(button.locator("svg[data-icon=error]")).toHaveCount(1);
  await expect(page.locator("#copy_status")).toHaveText("Copy failed");
  await page.clock.runFor(1400);
  await expect(button.locator("svg[data-icon=error]")).toHaveCount(1);
  await page.clock.runFor(200);
  await expect(button.locator("svg[data-icon=error]")).toHaveCount(0);
  await expect(button.locator("svg[data-icon=copy]")).toHaveCount(1);
});

test("CPY-05 custom size copies the chosen slice", async ({ page }) => {
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(page.getByLabel("Custom size", { exact: true })).toHaveValue("16");
  await expect(page.getByLabel("First", { exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Copy SHA-256 custom size" }).click();
  await page.locator("label", { hasText: /^Last$/ }).click();
  await expect(page.getByLabel("Last", { exact: true })).toBeChecked();
  await page.getByLabel("Custom size", { exact: true }).fill("20");
  await page.getByRole("button", { name: "Copy SHA-512 custom size" }).click();
  await expect.poll(() => writes(page)).toEqual([
    { via: "clipboard", text: hex("sha256", "abc").slice(0, 16) },
    { via: "clipboard", text: hex("sha512", "abc").slice(-20) },
  ]);
});

test("CPY-06 out-of-range size disables copy", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  const size = page.getByLabel("Custom size", { exact: true });
  const copy256 = page.getByRole("button", { name: "Copy SHA-256 custom size" });
  const copy512 = page.getByRole("button", { name: "Copy SHA-512 custom size" });
  const expectState = async (value: string, enabled256: boolean, enabled512: boolean) => {
    await size.fill(value);
    await (enabled256 ? expect(copy256).toBeEnabled() : expect(copy256).toBeDisabled());
    await (enabled512 ? expect(copy512).toBeEnabled() : expect(copy512).toBeDisabled());
  };
  await expectState("0", false, false);
  await expectState("", false, false);
  await expectState("-1", false, false);
  await expectState("1.5", false, false);
  await expectState("1", true, true);
  await expectState("64", true, true);
  await expectState("65", false, true);
  await expectState("128", false, true);
  await expectState("129", false, false);
  // Symbols mode: outputs are 32 and 64 characters long.
  await page.getByLabel("Alphanumeric + symbols").check();
  await expectState("33", false, true);
  await expectState("65", false, false);
});

test("REV-02 copy works in a browser without the Popover API", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const proto = HTMLElement.prototype as any;
    delete proto.showPopover;
    delete proto.hidePopover;
    delete proto.togglePopover;
    const matches = Element.prototype.matches;
    Element.prototype.matches = function (selector: string) {
      if (selector.includes(":popover-open")) throw new DOMException(`'${selector}' is not a valid selector.`, "SyntaxError");
      return matches.call(this, selector);
    };
  });
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  const button = page.getByRole("button", { name: "Copy SHA-256 First 10x" });
  await button.click();
  await expect.poll(() => writes(page)).toEqual([{ via: "clipboard", text: "ba7816bf8f" }]);
  // #copy_status and the icon still tell the copy worked.
  await expect(page.locator("#copy_status")).toHaveText("Copied");
  await expect(button.locator("svg[data-icon=check]")).toHaveCount(1);
  await page.getByRole("button", { name: "Copy Hash SHA 512 all characters" }).click();
  await expect.poll(async () => (await writes(page)).length).toBe(2);
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.locator("#keyword")).toHaveValue("");
  expect(errors).toEqual([]);
});

test("REV-03 every copy announces again in #copy_status", async ({ page }) => {
  await spyClipboard(page);
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  // Counts the DOM changes inside the live region: a screen reader speaks only when its content changes.
  await page.evaluate(() => {
    const w = window as any;
    w.__statusChanges = 0;
    new MutationObserver((records) => (w.__statusChanges += records.length)).observe(document.getElementById("copy_status")!, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  const changes = () => page.evaluate(() => (window as any).__statusChanges as number);
  const button = page.getByRole("button", { name: "Copy SHA-256 First 10x" });
  let before = 0;
  for (const i of [1, 2, 3]) {
    await button.click();
    await expect.poll(async () => (await writes(page)).length).toBe(i);
    await expect.poll(changes, `copy ${i}`).toBeGreaterThan(before);
    await expect(page.locator("#copy_status"), `copy ${i}`).toHaveText("Copied");
    before = await changes();
  }
});

test("REV-04 a throwing fallback copy cleans up and reports Copy failed", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await spyClipboard(page, "throw");
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).not.toHaveValue("");
  const button = page.getByRole("button", { name: "Copy SHA-256 First 10x", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(button.locator("svg[data-icon=error]")).toHaveCount(1);
  await expect(page.locator("#copy_status")).toHaveText("Copy failed");
  await expect(page.locator(".ds-toast.ds-toast-error", { hasText: "Copy failed" })).toHaveCount(1);
  // The temporary textarea with the password is gone and focus is back on the button.
  await expect(page.locator("textarea")).toHaveCount(0);
  await expect(button).toBeFocused();
  expect(await writes(page)).toEqual([]);
  expect(errors).toEqual([]);
});
