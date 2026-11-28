import { test, expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { CLASSES, derive, hashInput, slice } from "../src/generator";

const SHA256 = "a665a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27ae3";
const SHA512 = createHash("sha512").update("123", "utf8").digest("hex");
const NAMES = ["version", "bytes", "hash", "symbols", "cut"];

const dialog = (page: Page) => page.getByRole("dialog", { name: "How it works" });
const diagram = (page: Page, name: string) => dialog(page).locator(`svg[data-diagram="${name}"]`);

async function openHowTo(page: Page) {
  await page.goto("/");
  await page.locator("summary", { hasText: "About" }).click();
  await page.getByRole("button", { name: "How it works", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
}

// Still pictures: the drawings as they end, with no animation in between.
async function openStill(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHowTo(page);
}

// The text of each node (a rect followed by its text), in drawing order.
const nodes = (page: Page, name: string) =>
  diagram(page, name)
    .locator("rect.dg-node + text, rect.dg-hit + text")
    .evaluateAll((ts) => ts.map((t) => t.textContent));

type Box = { x: number; y: number; r: number; b: number };

// Each arrow's line and pointer boxes, in drawing order.
const arrows = (page: Page, name: string) =>
  diagram(page, name)
    .locator("[data-arrow]")
    .evaluateAll((gs) =>
      gs.map((g) => {
        const [line, ptr] = Array.from(g.querySelectorAll<SVGPathElement>("path"), (p) => {
          const b = p.getBBox();
          return { x: b.x, y: b.y, r: b.x + b.width, b: b.y + b.height };
        });
        return { line, ptr };
      }),
    );

// The boxes of the elements a selector finds, in drawing order.
const boxes = (page: Page, name: string, selector: string) =>
  diagram(page, name)
    .locator(selector)
    .evaluateAll((els) =>
      els.map((e) => {
        const b = (e as SVGGraphicsElement).getBBox();
        return { x: b.x, y: b.y, r: b.x + b.width, b: b.y + b.height };
      }),
    );

const mid = (box: Box) => (box.y + box.b) / 2;

// An arrow's line runs into its pointer, whose tip ends `gap` px or less before the target, level with it.
function joins(arrow: { line: Box; ptr: Box }, target: Box, gap: number, at: string) {
  expect(arrow.line.r, `${at}: line reaches its pointer`).toBeGreaterThanOrEqual(arrow.ptr.x);
  expect(target.x - arrow.ptr.r, `${at}: tip at the target`).toBeGreaterThanOrEqual(-0.5);
  expect(target.x - arrow.ptr.r, `${at}: tip at the target`).toBeLessThanOrEqual(gap);
  expect(mid(arrow.ptr), `${at}: level with the target`).toBeGreaterThan(target.y);
  expect(mid(arrow.ptr), `${at}: level with the target`).toBeLessThan(target.b);
}

// A theme token as the browser resolves it, in rgb() form.
const token = (page: Page, name: string) =>
  dialog(page).evaluate((d, name) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    d.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, name);

// Every animation inside a diagram, with its timing.
const animations = (page: Page, name: string) =>
  diagram(page, name).evaluate((svg) =>
    svg.getAnimations({ subtree: true }).map((a) => {
      const t = a.effect!.getComputedTiming();
      return { state: a.playState, time: Number(a.currentTime), delay: Number(t.delay), duration: Number(t.activeDuration) };
    }),
  );

test("DGM-01 every step has one inline diagram", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(new URL(r.url()).pathname));
  await openHowTo(page);
  const steps = dialog(page).locator("ol.howto-steps > li");
  await expect(steps).toHaveCount(5);
  for (let i = 0; i < 5; i++) {
    const step = steps.nth(i);
    // Title, diagram, text: in that order, one diagram each.
    expect(await step.evaluate((li) => Array.from(li.children, (c) => c.tagName.toLowerCase()))).toEqual(["h3", "svg", "p"]);
    await expect(step.locator("svg")).toHaveCount(1);
    const svg = step.locator("svg");
    await expect(svg).toHaveAttribute("role", "img");
    await expect(svg).toHaveAttribute("data-diagram", NAMES[i]);
    expect((await svg.getAttribute("aria-label"))!.trim().length).toBeGreaterThan(10);
  }
  await expect(dialog(page).locator("use, image, img, foreignObject")).toHaveCount(0);
  const files = requests.filter((path) => /\.(svg|png|jpe?g|webp|gif)$/i.test(path) && path !== "/wordgenerator/icons/icon.svg");
  expect(files).toEqual([]);
});

test("DGM-02 version diagram adds the prefix", async ({ page }) => {
  await openStill(page);
  expect(await nodes(page, "version")).toEqual(["123", "123", "3", "123", "3123"]);
  const svg = diagram(page, "version");
  // The rows: V0 and V3, each with one arrow into the input.
  const labels = await svg.locator("text.dg-label").allTextContents();
  expect(labels).toEqual(["Keyword", "Input", "V0", "V3"]);
  // Each row's arrow leaves the keyword node and points at the input node of the same row.
  const [a0, a3] = await arrows(page, "version");
  expect(await arrows(page, "version")).toHaveLength(2);
  const [in0, out0, , in3, out3] = await boxes(page, "version", "rect.dg-node, rect.dg-hit");
  for (const [arrow, from, to, at] of [
    [a0, in0, out0, "V0"],
    [a3, in3, out3, "V3"],
  ] as const) {
    expect(arrow.line.x - from.r, `${at}: line leaves the keyword`).toBeGreaterThanOrEqual(0);
    expect(arrow.line.x - from.r, `${at}: line leaves the keyword`).toBeLessThanOrEqual(8);
    expect(mid(arrow.line), `${at}: line level with the keyword`).toBeGreaterThan(from.y);
    expect(mid(arrow.line), `${at}: line level with the keyword`).toBeLessThan(from.b);
    joins(arrow, to, 8, at);
  }
  await expect(svg.locator("text.dg-datum", { hasText: /^\+$/ })).toHaveCount(1);
  // The added 3 is in the signal colour, as a node and in the input.
  const signal = await token(page, "--ds-signal");
  const prefix = svg.locator("rect.dg-hit + text");
  await expect(prefix).toHaveText("3");
  await expect(prefix).toHaveCSS("fill", signal);
  const lead = svg.locator("tspan.dg-signal");
  await expect(lead).toHaveText("3");
  await expect(lead).toHaveCSS("fill", signal);
  // Nothing else in the drawing is in the signal colour.
  const others = await svg.locator("text:not(.dg-signal):not(:has(.dg-signal))").evaluateAll((ts) => ts.map((t) => getComputedStyle(t).fill));
  for (const fill of others) expect(fill).not.toBe(signal);
});

test("DGM-03 bytes diagram links each character to its byte", async ({ page }) => {
  await openStill(page);
  const pairs = diagram(page, "bytes").locator("[data-pair]");
  await expect(pairs).toHaveCount(3);
  const drawn = await pairs.evaluateAll((gs) =>
    gs.map((g) => {
      const [top, bottom] = Array.from(g.querySelectorAll("rect"), (r) => r.getBBox());
      const line = (g.querySelector("[data-arrow]") as SVGGElement).getBBox();
      return {
        texts: Array.from(g.querySelectorAll("rect + text"), (t) => t.textContent),
        arrows: g.querySelectorAll("[data-arrow]").length,
        // The arrow runs from the bottom of the character to the top of its byte, inside both columns.
        joins:
          Math.abs(line.y - (top.y + top.height)) <= 1 &&
          Math.abs(line.y + line.height - bottom.y) <= 1 &&
          line.x >= top.x &&
          line.x + line.width <= top.x + top.width &&
          line.x >= bottom.x &&
          line.x + line.width <= bottom.x + bottom.width,
      };
    }),
  );
  expect(drawn).toEqual([
    { texts: ["1", "31"], arrows: 1, joins: true },
    { texts: ["2", "32"], arrows: 1, joins: true },
    { texts: ["3", "33"], arrows: 1, joins: true },
  ]);
  await expect(diagram(page, "bytes").locator("text.dg-label")).toHaveText(["Text", "UTF-8"]);
});

test("DGM-04 hash diagram shows both digests and their sizes", async ({ page }) => {
  await openStill(page);
  const svg = diagram(page, "hash");
  expect((await nodes(page, "hash"))[0]).toBe("31 32 33");
  const digests = await svg.locator("[data-digest]").evaluateAll((gs) =>
    gs.map((g) => ({
      algo: g.querySelector("rect + text")!.textContent,
      ends: g.querySelector("[data-ends]")!.textContent,
      size: g.querySelector("text.dg-muted")!.textContent,
      arrows: g.querySelectorAll("[data-arrow]").length,
    })),
  );
  expect(digests).toEqual([
    { algo: "SHA-256", ends: "a665a4…27ae3", size: "32 bytes · 64 hex", arrows: 2 },
    { algo: "SHA-512", ends: "3c9909…c44c2", size: "64 bytes · 128 hex", arrows: 2 },
  ]);
  // Each branch leaves the bottom of the input node and points at its algorithm; then on to its digest.
  const [input, algo256, algo512] = await boxes(page, "hash", "rect.dg-node");
  const ends = await boxes(page, "hash", "[data-ends]");
  const [in256, out256, in512, out512] = await arrows(page, "hash");
  for (const [branch, out, algo, digest, at] of [
    [in256, out256, algo256, ends[0], "SHA-256"],
    [in512, out512, algo512, ends[1], "SHA-512"],
  ] as const) {
    expect(Math.abs(branch.line.y - input.b), `${at}: branch leaves the input`).toBeLessThanOrEqual(1);
    expect(branch.line.x, `${at}: branch under the input`).toBeGreaterThan(input.x);
    expect(branch.line.x, `${at}: branch under the input`).toBeLessThan(input.r);
    joins(branch, algo, 1, `${at} branch`);
    expect(out.line.x - algo.r, `${at}: arrow leaves the algorithm`).toBeGreaterThanOrEqual(0);
    expect(out.line.x - algo.r, `${at}: arrow leaves the algorithm`).toBeLessThanOrEqual(2);
    joins(out, digest, 8, `${at} digest`);
  }
});

test("DGM-05 symbols diagram picks each character from its class", async ({ page }) => {
  await openStill(page);
  const rows = await diagram(page, "symbols")
    .locator("[data-byte]")
    .evaluateAll((gs) =>
      gs.map((g) => {
        const hit = (g.querySelector("[data-hit]") as SVGRectElement).getBBox();
        const glyphs = Array.from(g.querySelectorAll<SVGTextElement>("[data-chars] text"));
        // The glyph the highlight sits on.
        const under = glyphs.filter((t) => {
          const x = Number(t.getAttribute("x"));
          return x > hit.x && x < hit.x + hit.width;
        });
        return {
          sum: g.querySelector("[data-sum]")!.textContent,
          alphabet: glyphs.map((t) => t.textContent).join(""),
          under: under.map((t) => t.textContent).join(""),
          marked: glyphs.filter((t) => t.classList.contains("dg-signal")).map((t) => t.textContent).join(""),
        };
      }),
    );
  expect(rows).toEqual([
    { sum: "a6 = 166 · 166 mod 26 = 10", alphabet: "abcdefghijklmnopqrstuvwxyz", under: "k", marked: "k" },
    { sum: "65 = 101 · 101 mod 26 = 23", alphabet: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", under: "X", marked: "X" },
    { sum: "a4 = 164 · 164 mod 10 = 4", alphabet: "0123456789", under: "4", marked: "4" },
    { sum: "59 = 89 · 89 mod 12 = 5", alphabet: "!@#$%&*-_=+?", under: "&", marked: "&" },
  ]);
  const signal = await token(page, "--ds-signal");
  for (const marked of await diagram(page, "symbols").locator("[data-chars] text.dg-signal").all()) await expect(marked).toHaveCSS("fill", signal);
});

test("DGM-06 cut diagram marks the first 10 and last 5", async ({ page }) => {
  await openStill(page);
  const svg = diagram(page, "cut");
  const cells = await svg.locator("[data-cell]").evaluateAll((rs) =>
    rs
      .map((r) => ({ i: Number(r.getAttribute("data-cell")), on: r.classList.contains("dg-on"), x: (r as SVGRectElement).getBBox().x }))
      .sort((a, b) => a.i - b.i),
  );
  expect(cells.map((c) => c.i)).toEqual(Array.from({ length: 64 }, (_, i) => i));
  // Left to right, in order, across the drawing.
  for (let i = 1; i < 64; i++) expect(cells[i].x).toBeGreaterThan(cells[i - 1].x);
  expect(cells.filter((c) => c.on).map((c) => c.i)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 59, 60, 61, 62, 63]);
  await expect(svg.locator("text.dg-label").first()).toHaveText("First 10");
  await expect(svg.locator("text.dg-label").nth(1)).toHaveText("Last 5");
  await expect(svg.locator('[data-cut="first"]')).toHaveText("a665a45920");
  await expect(svg.locator('[data-cut="last"]')).toHaveText("27ae3");
});

test("DGM-07 drawn values match the generator", async ({ page }) => {
  await openStill(page);
  const plain = await derive("123", 0, false);
  const symbols = await derive("123", 0, true);
  const hex = (text: string) => Buffer.from(text, "utf8").toString("hex");
  // Version: the two inputs.
  const version = await nodes(page, "version");
  expect(version[1]).toBe(hashInput("123", 0));
  expect(version[4]).toBe(hashInput("123", 3));
  expect(version[2] + version[3]).toBe(hashInput("123", 3));
  // Bytes: each character's UTF-8 byte.
  expect(await nodes(page, "bytes")).toEqual(["1", hex("1"), "2", hex("2"), "3", hex("3")]);
  // Hash: the input bytes and both digests' ends and sizes.
  const hash = diagram(page, "hash");
  expect((await nodes(page, "hash"))[0]).toBe(hex("123").match(/../g)!.join(" "));
  expect(await hash.locator("[data-ends]").allTextContents()).toEqual([
    `${plain.sha256.slice(0, 6)}…${plain.sha256.slice(-5)}`,
    `${plain.sha512.slice(0, 6)}…${plain.sha512.slice(-5)}`,
  ]);
  expect(await hash.locator("text.dg-muted").allTextContents()).toEqual([
    `${plain.sha256.length / 2} bytes · ${plain.sha256.length} hex`,
    `${plain.sha512.length / 2} bytes · ${plain.sha512.length} hex`,
  ]);
  // Symbols: the first four bytes give the first four characters of the symbols output.
  const bytes = createHash("sha256").update("123", "utf8").digest();
  const sums = await diagram(page, "symbols").locator("[data-sum]").allTextContents();
  const marked = await diagram(page, "symbols").locator("[data-chars] text.dg-signal").allTextContents();
  expect(sums).toEqual(Array.from(bytes.subarray(0, 4), (b, i) => `${b.toString(16).padStart(2, "0")} = ${b} · ${b} mod ${CLASSES[i].length} = ${b % CLASSES[i].length}`));
  expect(marked.join("")).toBe(symbols.sha256.slice(0, 4));
  // Cut: the generator's own slices.
  await expect(diagram(page, "cut").locator('[data-cut="first"]')).toHaveText(slice(plain.sha256, 10, "first"));
  await expect(diagram(page, "cut").locator('[data-cut="last"]')).toHaveText(slice(plain.sha256, 5, "last"));
  expect(plain.sha256).toBe(SHA256);
  expect(plain.sha512).toBe(SHA512);
});

test("DGM-08 each step reads in one sentence", async ({ page }) => {
  await openStill(page);
  await expect(dialog(page).locator("table")).toHaveCount(0);
  const steps = dialog(page).locator("ol.howto-steps > li");
  for (let i = 0; i < 5; i++) {
    await expect(steps.nth(i).locator("p")).toHaveCount(1);
    // The sentence without its values: one full stop, at the end.
    const prose = await steps
      .nth(i)
      .locator("p")
      .evaluate((p) => {
        const copy = p.cloneNode(true) as HTMLElement;
        copy.querySelectorAll("code").forEach((c) => c.replaceWith("VALUE"));
        return copy.textContent!.replace(/\s+/g, " ").trim();
      });
    expect(prose.match(/[.!?]/g), prose).toEqual(["."]);
    expect(prose.endsWith("."), prose).toBe(true);
  }
  const keys = await dialog(page).locator("p code[data-value]").evaluateAll((cs) => cs.map((c) => c.getAttribute("data-value")));
  expect(keys).toEqual(["v0", "v3", "bytes", "bytes-hex", "sha256", "sha512-start", "symbols", "first10", "last5"]);
});

test("DGM-09 diagrams follow the theme tokens", async ({ page }) => {
  const seen: string[] = [];
  for (const { colorScheme, theme } of [
    { colorScheme: "light", theme: "paper" },
    { colorScheme: "dark", theme: "void" },
  ] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await openHowTo(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const [panel, ink, muted, signal, tint, soft] = await Promise.all(
      ["--ds-panel", "--ds-ink", "--ds-ink-muted", "--ds-signal", "--ds-signal-tint", "--ds-rule-soft"].map((name) => token(page, name)),
    );
    const styles = (selector: string, property: "fill" | "stroke") =>
      dialog(page)
        .locator(selector)
        .evaluateAll((els, property) => [...new Set(els.map((e) => getComputedStyle(e)[property]))], property);
    expect(await styles("rect.dg-node:not(.dg-hit)", "fill")).toEqual([panel]);
    expect(await styles("rect.dg-node:not(.dg-hit)", "stroke")).toEqual([ink]);
    expect(await styles(".dg-line:not(.dg-signal-line)", "stroke")).toEqual([ink]);
    expect(await styles(".dg-ptr", "fill")).toEqual([ink]);
    expect(await styles("text:not(.dg-muted):not(.dg-signal)", "fill")).toEqual([ink]);
    expect(await styles("text.dg-muted", "fill")).toEqual([muted]);
    expect(await styles("rect.dg-hit", "fill")).toEqual([tint]);
    expect(await styles("rect.dg-hit", "stroke")).toEqual([signal]);
    expect(await styles(".dg-signal", "fill")).toEqual([signal]);
    expect(await styles(".dg-dot", "fill")).toEqual([soft]);
    // The Cut bar: plain cells quiet, the copied ones and their ticks in the signal colour.
    expect(await styles("rect.dg-cell:not(.dg-on)", "fill")).toEqual([soft]);
    expect(await styles("rect.dg-cell.dg-on", "fill")).toEqual([signal]);
    expect(await styles(".dg-signal-line", "stroke")).toEqual([signal]);
    seen.push(panel, signal);
  }
  // The two themes really differ, so the check above saw each theme's own tokens.
  expect(new Set(seen).size).toBe(4);
});

test("DGM-10 diagrams stay at full size from 320 to 1440", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openStill(page);
  for (let width = 320; width <= 1440; width += 20) {
    await page.setViewportSize({ width, height: 800 });
    const m = await dialog(page).evaluate((d) => {
      const svgs = Array.from(d.querySelectorAll<SVGSVGElement>("svg.dg"));
      const scales = svgs.map((s) => s.getBoundingClientRect().width / s.viewBox.baseVal.width);
      const heights = svgs.map((s) => s.getBoundingClientRect().height / s.viewBox.baseVal.height);
      // The smallest text as drawn on screen, in px.
      const smallest = Math.min(
        ...svgs.flatMap((s, i) => Array.from(s.querySelectorAll("text"), (t) => parseFloat(getComputedStyle(t).fontSize) * scales[i])),
      );
      // Text that leaves its drawing's box, by at most what an anti-aliased edge takes.
      const outside = svgs.flatMap((s) =>
        Array.from(s.querySelectorAll("text"), (t) => {
          const b = t.getBBox();
          const v = s.viewBox.baseVal;
          return b.x < -0.5 || b.y < -0.5 || b.x + b.width > v.width + 0.5 || b.y + b.height > v.height + 0.5 ? `${s.dataset.diagram}: ${t.textContent}` : "";
        }).filter(Boolean),
      );
      return {
        scales,
        heights,
        smallest,
        outside,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        box: d.scrollWidth - d.clientWidth,
      };
    });
    for (const s of [...m.scales, ...m.heights]) expect(s, `scale at ${width}`).toBeCloseTo(1, 3);
    expect(m.smallest, `smallest text at ${width}`).toBeGreaterThanOrEqual(11);
    expect(m.outside, `text outside its drawing at ${width}`).toEqual([]);
    expect(m.page, `page at ${width}`).toBeLessThanOrEqual(0);
    expect(m.box, `popup at ${width}`).toBeLessThanOrEqual(0);
  }
});

test("DGM-11 diagram labels say what they draw", async ({ page }) => {
  await openStill(page);
  const img = (name: string) => dialog(page).getByRole("img", { name, exact: true });
  await expect(img("Version 0 hashes 123. Version 3 puts 3 in front: 3 and 123 give 3123.")).toHaveAttribute("data-diagram", "version");
  await expect(img("1, 2 and 3 become the UTF-8 bytes 31, 32 and 33.")).toHaveAttribute("data-diagram", "bytes");
  await expect(
    img(
      "The bytes 31 32 33 go into SHA-256, which gives 32 bytes, 64 hex characters from a665a4 to 27ae3, and into SHA-512, which gives 64 bytes, 128 hex characters from 3c9909 to c44c2.",
    ),
  ).toHaveAttribute("data-diagram", "hash");
  await expect(
    img(
      "a6 = 166, 166 mod 26 = 10: lowercase k. 65 = 101, 101 mod 26 = 23: uppercase X. a4 = 164, 164 mod 10 = 4: digit 4. 59 = 89, 89 mod 12 = 5: symbol &.",
    ),
  ).toHaveAttribute("data-diagram", "symbols");
  await expect(img("Of the 64 hex characters, First 10 copies a665a45920 and Last 5 copies 27ae3.")).toHaveAttribute("data-diagram", "cut");
});

test("DGM-12 diagrams use the Dossier diagram style", async ({ page }) => {
  await openStill(page);
  const [ink, soft] = await Promise.all([token(page, "--ds-ink"), token(page, "--ds-rule-soft")]);
  for (const name of NAMES) {
    const svg = diagram(page, name);
    const look = await svg.evaluate((s) => {
      const pattern = s.querySelector("pattern")!;
      const ground = s.querySelector("rect.dg-ground")!;
      return {
        grid: [pattern.getAttribute("width"), pattern.getAttribute("height"), pattern.getAttribute("patternUnits")],
        dots: pattern.querySelectorAll("circle.dg-dot").length,
        ground: ground.getAttribute("fill") === `url(#${pattern.id})`,
        rects: Array.from(s.querySelectorAll<SVGRectElement>("rect.dg-node, rect.dg-hit"), (r) => [r.rx.baseVal.value, r.ry.baseVal.value, getComputedStyle(r).strokeWidth]),
        lines: Array.from(s.querySelectorAll(".dg-line"), (l) => getComputedStyle(l).strokeWidth),
        arrows: s.querySelectorAll("[data-arrow]").length,
        pointers: Array.from(s.querySelectorAll("[data-arrow] .dg-ptr"), (p) => [/Z$/.test(p.getAttribute("d")!), getComputedStyle(p).fill]),
        labels: Array.from(s.querySelectorAll("text.dg-label"), (t) => {
          const c = getComputedStyle(t);
          return [c.fontFamily.includes("IBM Plex Mono"), c.textTransform, c.letterSpacing, c.fontSize];
        }),
      };
    });
    expect(look.grid, name).toEqual(["16", "16", "userSpaceOnUse"]);
    expect(look.dots, name).toBe(1);
    expect(look.ground, name).toBe(true);
    for (const r of look.rects) expect(r, name).toEqual([0, 0, "1px"]);
    for (const w of look.lines) expect(w, name).toBe("1px");
    expect(look.pointers.length, name).toBe(look.arrows);
    for (const p of look.pointers) expect(p, name).toEqual([true, ink]);
    expect(look.labels.length, name).toBeGreaterThan(0);
    for (const l of look.labels) expect(l, name).toEqual([true, "uppercase", "1.32px", "11px"]);
  }
  await expect(dialog(page).locator(".dg-dot").first()).toHaveCSS("fill", soft);
});

test("DGM-13 a diagram draws itself within 700 ms", async ({ page }) => {
  // Each motion of a diagram, kept as it starts; Chrome fires animationstart already while a diagram holds,
  // so the start times are read at the end, once every motion has run.
  await page.addInitScript(() => {
    const motion: { name: string | null; a: Animation }[] = [];
    (window as any).__motion = motion;
    document.addEventListener("animationstart", (e) => {
      const el = e.target as Element;
      const svg = el.closest("svg[data-diagram]");
      if (!svg) return;
      const a = el.getAnimations().find((x) => (x as CSSAnimation).animationName === e.animationName)!;
      motion.push({ name: svg.getAttribute("data-diagram"), a });
    });
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHowTo(page);
  for (const name of NAMES) {
    const svg = diagram(page, name);
    await svg.evaluate((s) => s.scrollIntoView({ block: "center" }));
    await expect(svg).toHaveClass(/dg-play/);
    await svg.evaluate((s) => Promise.all(s.getAnimations({ subtree: true }).map((a) => a.finished)));
    // Then it rests in its finished drawing: no animation left.
    expect(await animations(page, name), name).toEqual([]);
  }
  const motion: { name: string; delay: number; duration: number; start: number }[] = await page.evaluate(() =>
    (window as any).__motion.map(({ name, a }: { name: string; a: Animation }) => {
      const t = a.effect!.getComputedTiming();
      return { name, delay: Number(t.delay), duration: Number(t.activeDuration), start: Number(a.startTime) };
    }),
  );
  for (const name of NAMES) {
    const own = motion.filter((m) => m.name === name);
    // Every animated part of the diagram moved once.
    const parts = await diagram(page, name).evaluate((s) => s.querySelectorAll(".dg-in, .dg-draw, .dg-scan, .dg-mark, .dg-grow").length);
    expect(own.length, name).toBe(parts);
    for (const m of own) {
      expect(m.duration, `${name} motion`).toBeLessThanOrEqual(400);
      expect(m.delay + m.duration, `${name} end`).toBeLessThanOrEqual(700);
    }
    // All of them started together, when the diagram came into view.
    const starts = own.map((m) => m.start);
    expect(Math.max(...starts) - Math.min(...starts), `${name} start`).toBeLessThanOrEqual(20);
  }
});

test("DGM-14 a diagram waits until it is on screen", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 320, height: 800 });
  await openHowTo(page);
  // The first diagram is on screen and plays; the last is below the fold and holds.
  await expect(diagram(page, "version")).toHaveClass(/dg-play/);
  await page.waitForTimeout(800);
  const cut = diagram(page, "cut");
  expect(await cut.evaluate((s) => s.getBoundingClientRect().top)).toBeGreaterThan(800);
  await expect(cut).toHaveClass(/dg-wait/);
  const held = await animations(page, "cut");
  expect(held.length).toBeGreaterThan(0);
  for (const a of held) expect([a.state, a.time]).toEqual(["paused", 0]);
  await cut.evaluate((s) => s.scrollIntoView({ block: "center" }));
  await expect(cut).toHaveClass(/dg-play/);
  await cut.evaluate((s) => Promise.all(s.getAnimations({ subtree: true }).map((a) => a.finished)));
  expect(await animations(page, "cut")).toEqual([]);
});

test("DGM-15 reduced motion shows the diagrams still", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await openStill(page);
  for (const name of NAMES) {
    const svg = diagram(page, name);
    await svg.evaluate((s) => s.scrollIntoView({ block: "center" }));
    expect(await animations(page, name), name).toEqual([]);
    // Complete: every part fully drawn.
    const parts = await svg.evaluate((s) =>
      Array.from(s.querySelectorAll("*"), (e) => {
        const c = getComputedStyle(e);
        return { opacity: c.opacity, transform: c.transform, dash: c.strokeDasharray };
      }),
    );
    for (const p of parts) expect(p, name).toEqual({ opacity: "1", transform: "none", dash: "none" });
  }
});

test("DGM-16 reopening plays the diagrams again", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await openHowTo(page);
  // The first opening: play every diagram to its end.
  for (const name of NAMES) {
    const svg = diagram(page, name);
    await svg.evaluate((s) => s.scrollIntoView({ block: "center" }));
    await expect(svg).toHaveClass(/dg-play/);
    await svg.evaluate((s) => Promise.all(s.getAnimations({ subtree: true }).map((a) => a.finished)));
  }
  await dialog(page).getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  // Count, per diagram, the motions that start after the popup opens again.
  await page.evaluate(() => {
    const starts: Record<string, number> = {};
    (window as any).__starts = starts;
    document.addEventListener("animationstart", (e) => {
      const name = (e.target as Element).closest("svg[data-diagram]")?.getAttribute("data-diagram");
      if (name) starts[name] = (starts[name] ?? 0) + 1;
    });
  });
  await page.getByRole("button", { name: "How it works", exact: true }).click();
  await expect(dialog(page)).toBeVisible();
  for (const name of NAMES) {
    const svg = diagram(page, name);
    // A fresh drawing that holds until it is on screen, then plays every part again.
    await svg.evaluate((s) => s.scrollIntoView({ block: "center" }));
    await expect(svg).toHaveClass(/dg-play/);
    await svg.evaluate((s) => Promise.all(s.getAnimations({ subtree: true }).map((a) => a.finished)));
  }
  const starts: Record<string, number> = await page.evaluate(() => (window as any).__starts);
  for (const name of NAMES) {
    const parts = await diagram(page, name).evaluate((s) => s.querySelectorAll(".dg-in, .dg-draw, .dg-scan, .dg-mark, .dg-grow").length);
    expect(starts[name] ?? 0, name).toBe(parts);
  }
});
