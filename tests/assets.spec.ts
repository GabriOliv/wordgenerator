import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { spyClipboard, writes } from "./clipboard";

const files = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => join(d.parentPath, d.name));

test("AST-01 every request stays on the page origin", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await spyClipboard(page);
  // Empty state.
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  // Generated state.
  await page.locator("#keyword").fill("abc");
  await expect(page.locator("#output_password_256")).not.toHaveValue("");
  // Mismatch state.
  await page.getByLabel("Confirm").fill("abd");
  await expect(page.getByText("Keywords do not match")).toBeVisible();
  // Copy state.
  await page.getByLabel("Confirm").fill("");
  await page.getByRole("button", { name: "Copy SHA-256 First 10x" }).click();
  await expect.poll(() => writes(page)).toHaveLength(1);
  await expect(page.locator("#copy_status")).toHaveText("Copied");
  // About open state.
  await page.locator("summary", { hasText: /^About$/ }).click();
  await expect(page.locator('a[href="https://github.com/GabriOliv/wordgenerator"]')).toBeVisible();
  await page.waitForLoadState("networkidle");
  const origin = new URL(page.url()).origin;
  expect(requested.length).toBeGreaterThan(0);
  expect(requested.filter((u) => new URL(u).origin !== origin)).toEqual([]);
  // Scripts, styles and fonts are among the requests, so all of them come from the page origin.
  for (const ext of [".js", ".css", ".woff2"]) {
    expect(requested.some((u) => new URL(u).pathname.endsWith(ext)), ext).toBe(true);
  }
});

test("AST-02 no Bootstrap or Bootstrap Icons reference", async () => {
  // Text files only: a binary font cannot reference anything.
  const text = new Set([".html", ".js", ".ts", ".tsx", ".css", ".json", ".webmanifest", ".svg", ".map"]);
  const checked = ["index.html", ...files("src"), ...files("dist")].filter((f) => text.has(extname(f)));
  expect(checked).toContain(join("dist", "index.html"));
  expect(checked.some((f) => f.startsWith(join("dist", "assets")) && f.endsWith(".js"))).toBe(true);
  for (const file of checked) {
    const content = readFileSync(file, "utf8");
    expect(content, file).not.toMatch(/bootstrap/i);
    expect(content, file).not.toContain("bi-");
    expect(content, file).not.toContain("cdn.jsdelivr");
  }
});
