import { test, expect, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

// Paths of lucide icons/eye.svg and icons/eye-off.svg, as published.
const LUCIDE = {
  eye: ["M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"],
  "eye-off": [
    "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
    "M14.084 14.158a3 3 0 0 1-4.242-4.242",
    "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
    "m2 2 20 20",
  ],
};

const showKey = (page: Page) => page.getByRole("button", { name: "Show keyword", exact: true });
const showAll = (page: Page) => page.getByRole("button", { name: "Show passwords", exact: true });

// The one icon a button holds, by name, with its paths and circles.
async function icon(button: ReturnType<typeof showKey>) {
  await expect(button.locator("svg")).toHaveCount(1);
  const svg = button.locator("svg");
  return {
    name: await svg.getAttribute("data-icon"),
    paths: await svg.locator("path").evaluateAll((ps) => ps.map((p) => p.getAttribute("d"))),
    circles: await svg.locator("circle").evaluateAll((cs) => cs.map((c) => [c.getAttribute("cx"), c.getAttribute("cy"), c.getAttribute("r")])),
  };
}

const EYE = { name: "eye", paths: LUCIDE.eye, circles: [["12", "12", "3"]] };
const EYE_OFF = { name: "eye-off", paths: LUCIDE["eye-off"], circles: [] };

test("EYE-01 eye while masked, eye-off while visible", async ({ page }) => {
  await page.goto("/");
  expect(await icon(showKey(page))).toEqual(EYE);
  expect(await icon(showAll(page))).toEqual(EYE);
  // Each button follows only its own state.
  await showKey(page).click();
  expect(await icon(showKey(page))).toEqual(EYE_OFF);
  expect(await icon(showAll(page))).toEqual(EYE);
  await showAll(page).click();
  expect(await icon(showKey(page))).toEqual(EYE_OFF);
  expect(await icon(showAll(page))).toEqual(EYE_OFF);
  await showKey(page).click();
  expect(await icon(showKey(page))).toEqual(EYE);
  expect(await icon(showAll(page))).toEqual(EYE_OFF);
  await showAll(page).click();
  expect(await icon(showAll(page))).toEqual(EYE);
});

test("EYE-02 eye icons are inline SVG with no request", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.goto("/");
  await showKey(page).click();
  await showAll(page).click();
  for (const button of [showKey(page), showAll(page)]) {
    const svg = button.locator("svg");
    await expect(svg).toHaveAttribute("aria-hidden", "true");
    // Drawn in place: no <use>, <image> or <img> pointing at a file.
    await expect(button.locator("use, image, img")).toHaveCount(0);
    const strokes = await svg.locator("path, circle").evaluateAll((els) => els.map((e) => e.getAttribute("stroke")));
    expect(strokes.length).toBeGreaterThan(0);
    for (const stroke of strokes) expect(stroke).toBe("currentColor");
  }
  // No icon file at all; only the page's own favicon may be an SVG.
  const svgs = requests.map((url) => new URL(url).pathname).filter((path) => /\.svg$/i.test(path));
  expect(svgs.filter((path) => path !== "/wordgenerator/icons/icon.svg")).toEqual([]);
  expect(requests.filter((url) => /eye|lucide/i.test(url))).toEqual([]);
});

test("EYE-03 Show buttons keep their text and names", async ({ page }) => {
  await page.goto("/");
  for (const pressed of [false, true]) {
    await expect(showKey(page)).toHaveText("Show");
    await expect(showAll(page)).toHaveText("Show passwords");
    await expect(showKey(page)).toHaveAttribute("aria-pressed", String(pressed));
    await expect(showAll(page)).toHaveAttribute("aria-pressed", String(pressed));
    await showKey(page).click();
    await showAll(page).click();
  }
});

// The text of every "/*! ... */" license comment in a file, without the leading " * ".
const legal = (text: string) =>
  [...text.matchAll(/\/\*![\s\S]*?\*\//g)]
    .map((m) => m[0].split("\n").map((line) => line.replace(/^\s*(\/\*!|\*\/|\* ?)/, "")).join("\n"))
    .join("\n");

test("EYE-04 Lucide ISC notice ships with the icons", async () => {
  const source = readFileSync("src/components/EyeIcon.tsx", "utf8");
  for (const d of [...LUCIDE.eye, ...LUCIDE["eye-off"]]) expect(source).toContain(d);
  // The source file, and the built bundle that carries the same drawings.
  const bundles = readdirSync("dist/assets").filter((f) => f.endsWith(".js"));
  const bundle = bundles.map((f) => readFileSync(`dist/assets/${f}`, "utf8")).find((js) => js.includes(LUCIDE["eye-off"][0]));
  expect(bundle, "a bundle with the eye-off path").toBeDefined();
  for (const notice of [legal(source), legal(bundle!)]) for (const line of [
    "ISC License",
    "Copyright (c) 2026 Lucide Icons and Contributors",
    "Permission to use, copy, modify, and/or distribute this software for any",
    "purpose with or without fee is hereby granted, provided that the above",
    "copyright notice and this permission notice appear in all copies.",
    'THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES',
    "WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF",
    "MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR",
    "ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES",
    "WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN",
    "ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF",
    "OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.",
  ]) {
    expect(notice).toContain(line);
  }
});
