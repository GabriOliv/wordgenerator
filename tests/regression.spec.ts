import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { derive } from "../src/generator";

type Vector = { keyword: string; version: number; symbols: boolean; sha256: string; sha512: string };

// Vectors made by tests/fixtures/make-vectors.mjs from 719e08b:generator.js.
const vectors: Vector[] = JSON.parse(readFileSync("tests/fixtures/reg-vectors.json", "utf8"));
const find = (keyword: string, version: number, symbols: boolean) => {
  const vector = vectors.find((v) => v.keyword === keyword && v.version === version && v.symbols === symbols);
  if (!vector) throw new Error(`no vector for ${keyword} v${version}`);
  return vector;
};

test("REG-01 outputs match generator-improvements vectors", async ({ page }) => {
  expect(vectors).toHaveLength(7 * 16 * 2);
  for (const v of vectors) {
    const out = await derive(v.keyword, v.version, v.symbols);
    expect(out, `${v.keyword} v${v.version} symbols=${v.symbols}`).toEqual({ sha256: v.sha256, sha512: v.sha512 });
  }

  await page.goto("/");
  for (const [keyword, version, symbols] of [
    ["abc", 0, false],
    ["ção", 7, true],
    ["x", 15, false],
  ] as const) {
    const vector = find(keyword, version, symbols);
    await page.locator("#keyword").fill(keyword);
    await page.getByLabel("Version").selectOption(String(version));
    await page.getByLabel("Alphanumeric + symbols").setChecked(symbols);
    await expect(page.locator("#output_password_256")).toHaveValue(vector.sha256);
    await expect(page.locator("#output_password_512")).toHaveValue(vector.sha512);
  }
});

test("REG-03 keyword is read as NFC", async ({ page }) => {
  // "ção" as one code point per letter (NFC) and as c + U+0327, a + U+0303 (NFD).
  const composed = "ção";
  const decomposed = "ção";
  expect(composed.normalize("NFC")).toBe(composed);
  expect(decomposed).not.toBe(composed);
  for (const symbols of [false, true]) {
    for (const version of [0, 7]) {
      const out = await derive(decomposed, version, symbols);
      const v = find(composed, version, symbols);
      expect(out, `NFD v${version} symbols=${symbols}`).toEqual({ sha256: v.sha256, sha512: v.sha512 });
    }
  }

  await page.goto("/");
  const vector = find(composed, 0, false);
  // NFD keyword, NFC confirmation, then the reverse: both match and give the NFC vector.
  for (const [keyword, confirm] of [
    [decomposed, composed],
    [composed, decomposed],
  ]) {
    await page.locator("#keyword").fill(keyword);
    await page.locator("#confirm").fill(confirm);
    await expect(page.getByText("Keywords do not match")).toHaveCount(0);
    await expect(page.locator("#output_password_256")).toHaveValue(vector.sha256);
    await expect(page.locator("#output_password_512")).toHaveValue(vector.sha512);
  }
});
