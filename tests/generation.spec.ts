import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");

test("GEN-02 Generate shows the same outputs as typing", async ({ page }) => {
  const CLASSES = ["abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789", "!@#$%&*-_=+?"];
  const symbols = (algo: string, text: string) =>
    [...createHash(algo).update(text, "utf8").digest()].map((b, i) => CLASSES[i % 4][b % CLASSES[i % 4].length]).join("");
  for (const [version, toggle] of [["0", false], ["7", true]] as const) {
    await page.goto("/");
    await page.locator("#keyword").fill("abc");
    await page.getByLabel("Version").selectOption(version);
    await page.getByLabel("Alphanumeric + symbols").setChecked(toggle);
    const input = version === "0" ? "abc" : `${version}abc`;
    const encode = toggle ? symbols : hex;
    // What typing shows:
    await expect(page.locator("#output_password_256")).toHaveValue(encode("sha256", input));
    // Blank the outputs so only Generate can fill them again.
    await page.evaluate(() => {
      (document.getElementById("output_password_256") as HTMLInputElement).value = "";
      (document.getElementById("output_password_512") as HTMLInputElement).value = "";
    });
    await page.getByRole("button", { name: "Generate" }).click();
    await expect(page.locator("#output_password_256")).toHaveValue(encode("sha256", input));
    await expect(page.locator("#output_password_512")).toHaveValue(encode("sha512", input));
  }
});

test("GEN-03 hex outputs equal SHA of the keyword", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").fill("correct horse");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "correct horse"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "correct horse"));
});

test("RMV-01 hashes come from crypto.subtle without hashes.js", async ({ page }) => {
  await page.addInitScript(() => {
    const original = crypto.subtle.digest.bind(crypto.subtle);
    (window as any).__digestCalls = 0;
    crypto.subtle.digest = (...args: Parameters<SubtleCrypto["digest"]>) => {
      (window as any).__digestCalls++;
      return original(...args);
    };
  });
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  expect(await page.evaluate(() => (window as any).__digestCalls)).toBeGreaterThanOrEqual(2);
  expect(await page.evaluate(() => typeof (window as any).Hashes)).toBe("undefined");
  expect(requested.some((u) => u.endsWith("/hashes.js"))).toBe(false);
  expect(existsSync("hashes.js")).toBe(false);
});

test("RMV-02 page has no MD5 output", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#output_password_MD5")).toHaveCount(0);
  await expect(page.locator("[aria-label*='MD5']")).toHaveCount(0);
  await expect(page.getByText(/MD5/)).toHaveCount(0);
});

test("RMV-03 page has no Random Key", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /random/i })).toHaveCount(0);
  await expect(page.locator("#keyword")).toHaveValue("");
  const files = readdirSync("src", { recursive: true, withFileTypes: true }).filter((d) => d.isFile());
  expect(files.length).toBeGreaterThan(0);
  for (const d of files) expect(readFileSync(join(d.parentPath, d.name), "utf8"), d.name).not.toContain("Math.random");
});

test("RMV-04 page has no Recycle buttons", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /recycle|re-generate/i })).toHaveCount(0);
});

test("RMV-05 page has no salt field", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#salt")).toHaveCount(0);
  await expect(page.locator("[aria-label*='Salt']")).toHaveCount(0);
  await expect(page.getByText(/salt/i)).toHaveCount(0);
});

test("GEN-01 typing updates both outputs", async ({ page }) => {
  await page.goto("/");
  await page.locator("#keyword").pressSequentially("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "abc"));
});

test("GEN-04 empty keyword leaves outputs empty", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#output_password_256")).toHaveValue("");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await page.locator("#keyword").fill("");
  await expect(page.locator("#output_password_256")).toHaveValue("");
  await expect(page.locator("#output_password_512")).toHaveValue("");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.locator("#output_password_256")).toHaveValue("");
  await expect(page.locator("#output_password_512")).toHaveValue("");
});

test("GEN-05 outputs follow the latest input", async ({ page }) => {
  // The digest of "a" resolves 500 ms late, after the digest of "ab".
  await page.addInitScript(() => {
    const original = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (algo: AlgorithmIdentifier, data: BufferSource) => {
      const result = await original(algo, data);
      if (new TextDecoder().decode(data as Uint8Array) === "a") await new Promise((r) => setTimeout(r, 500));
      return result;
    };
  });
  await page.goto("/");
  await page.locator("#keyword").fill("a");
  await page.locator("#keyword").fill("ab");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "ab"));
  await page.waitForTimeout(800);
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "ab"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "ab"));
});

test("GEN-05 outputs follow the latest version change", async ({ page }) => {
  // The digest of "1abc" (version 1) resolves 500 ms late, after the digest of version 0.
  await page.addInitScript(() => {
    const original = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (algo: AlgorithmIdentifier, data: BufferSource) => {
      const result = await original(algo, data);
      if (new TextDecoder().decode(data as Uint8Array) === "1abc") await new Promise((r) => setTimeout(r, 500));
      return result;
    };
  });
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await page.getByLabel("Version").selectOption("1");
  await page.getByLabel("Version").selectOption("0");
  await page.waitForTimeout(800);
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await expect(page.locator("#output_password_512")).toHaveValue(hex("sha512", "abc"));
});

test("GEN-06 missing crypto.subtle shows the HTTPS message", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window.crypto, "subtle", { value: undefined }));
  await page.goto("/");
  await page.locator("#keyword").fill("abc");
  await expect(page.getByText("Hashing unavailable: open this page over HTTPS.")).toBeVisible();
  await expect(page.locator("#output_password_256")).toHaveValue("");
  await expect(page.locator("#output_password_512")).toHaveValue("");
});

test("GEN-07 nothing is stored or sent", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await page.locator("#keyword").pressSequentially("abc");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.locator("#output_password_256")).toHaveValue(hex("sha256", "abc"));
  await page.waitForTimeout(300);
  expect(requested).toEqual([]);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie])).toEqual([0, 0, ""]);
});
