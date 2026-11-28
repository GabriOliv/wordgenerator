import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
import { derive, hashInput } from "../src/generator";

const hex = (algo: string, text: string) => createHash(algo).update(text, "utf8").digest("hex");

test("CNT-02 version 0 hashes the bare keyword", async () => {
  const out = await derive("abc", 0, false);
  expect(out.sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  expect(out.sha512).toBe(
    "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f",
  );
  expect(hashInput("abc", 0)).toBe("abc");
});

test("CNT-03 versions 1 to 15 prefix the number", async () => {
  for (const version of [1, 3, 15]) {
    const out = await derive("abc", version, false);
    expect(out.sha256).toBe(hex("sha256", `${version}abc`));
    expect(out.sha512).toBe(hex("sha512", `${version}abc`));
  }
  expect(hashInput("abc", 15)).toBe("15abc");
});

test("GEN-10 hashes UTF-8 bytes of the keyword", async () => {
  const out = await derive("ção", 0, false);
  expect(Buffer.from("ção", "utf8").toString("hex")).toBe("c3a7c3a36f");
  expect(out.sha256).toBe(createHash("sha256").update(Buffer.from("c3a7c3a36f", "hex")).digest("hex"));
  expect(out.sha512).toBe(createHash("sha512").update(Buffer.from("c3a7c3a36f", "hex")).digest("hex"));
});

const CLASSES = ["abcdefghijklmnopqrstuvwxyz", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", "0123456789", "!@#$%&*-_=+?"];
const KEYWORDS = ["abc", "ção", "correct horse battery staple", "x"];

test("OUT-02 symbols mode uses only the allowed characters", async () => {
  for (const keyword of KEYWORDS) {
    const out = await derive(keyword, 0, true);
    expect(out.sha256).toMatch(/^[a-zA-Z0-9!@#$%&*\-_=+?]+$/);
    expect(out.sha512).toMatch(/^[a-zA-Z0-9!@#$%&*\-_=+?]+$/);
  }
});

test("OUT-03 every 4 consecutive characters hold all classes", async () => {
  for (const keyword of KEYWORDS) {
    for (const version of [0, 7, 15]) {
      const out = await derive(keyword, version, true);
      for (const output of [out.sha256, out.sha512]) {
        for (let i = 0; i + 4 <= output.length; i++) {
          const window = output.slice(i, i + 4);
          for (const chars of CLASSES) {
            expect([...window].some((c) => chars.includes(c)), `${output} @${i}`).toBe(true);
          }
        }
      }
    }
  }
});

test("OUT-04 symbols mode lengths are 32 and 64", async () => {
  const out = await derive("abc", 0, true);
  expect(out.sha256).toHaveLength(32);
  expect(out.sha512).toHaveLength(64);
});

test("OUT-05 symbols output is the same across page loads", async ({ page }) => {
  const shown = async () => {
    await page.locator("#keyword").fill("abc");
    await page.getByLabel("Version").selectOption("2");
    await page.getByLabel("Alphanumeric + symbols").check();
    // Fixed vector: design.md rule applied to SHA-256("2abc") computed outside the page.
    const bytes = createHash("sha256").update("2abc").digest();
    const expected = [...bytes].map((b, i) => CLASSES[i % 4][b % CLASSES[i % 4].length]).join("");
    await expect(page.locator("#output_password_256")).toHaveValue(expected);
    return {
      sha256: await page.locator("#output_password_256").inputValue(),
      sha512: await page.locator("#output_password_512").inputValue(),
      expected,
    };
  };
  await page.goto("/");
  const first = await shown();
  await page.reload();
  const second = await shown();
  expect(second).toEqual(first);
  expect(first.sha256).toBe(first.expected);
});
