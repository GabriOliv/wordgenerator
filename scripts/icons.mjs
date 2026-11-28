// Renders public/icons/icon.svg to the PNG icons the web manifest lists.
// Run in Docker: docker compose run --rm node node scripts/icons.mjs
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const dir = "public/icons";
const svg = `data:image/svg+xml;base64,${readFileSync(`${dir}/icon.svg`).toString("base64")}`;
const PAPER = "#f4f4f1";

// scale: share of the side the SVG takes, centred on a full-bleed paper ground.
// The maskable icon draws the SVG at 80%, so the key stays inside the central safe circle (radius 40%).
const icons = [
  { file: "icon-192.png", size: 192, scale: 1 },
  { file: "icon-512.png", size: 512, scale: 1 },
  { file: "icon-maskable-512.png", size: 512, scale: 0.8 },
];

const browser = await chromium.launch();
for (const { file, size, scale } of icons) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  const side = size * scale;
  const offset = (size - side) / 2;
  await page.setContent(
    `<body style="margin:0;background:${PAPER}">` +
      `<img src="${svg}" style="position:absolute;left:${offset}px;top:${offset}px;width:${side}px;height:${side}px">` +
      `</body>`,
  );
  await page.locator("img").evaluate((img) => img.decode());
  await page.screenshot({ path: `${dir}/${file}` });
  await page.close();
  console.log(`${dir}/${file} ${size}x${size}`);
}
await browser.close();
