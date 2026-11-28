import { expect, type Page } from "@playwright/test";
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A second server over a temporary copy of dist/, so a test can publish a new build to it.
export async function serveCopy(cacheControl?: string) {
  const dir = mkdtempSync(join(tmpdir(), "wordgenerator-pwa-"));
  cpSync("dist", dir, { recursive: true });
  const server = spawn(process.execPath, ["tests/server.mjs", dir, "0", ...(cacheControl ? [cacheControl] : [])]);
  const port = await new Promise<string>((done, fail) => {
    server.stdout.once("data", (data) => done(String(data).trim()));
    server.once("exit", (code) => fail(new Error(`server exited with ${code}`)));
  });
  return {
    dir,
    url: `http://127.0.0.1:${port}/wordgenerator/`,
    close: () => {
      server.kill();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

// The build cache name and version a dist/sw.js declares.
export const swOf = (dir: string) => {
  const sw = readFileSync(join(dir, "sw.js"), "utf8");
  return { version: /^const VERSION = "([^"]+)";$/m.exec(sw)![1], cache: /^const CACHE = "([^"]+)";$/m.exec(sw)![1] };
};

// Publishes version `version` to the copy in `dir`: a worker with that VERSION and a new cache name,
// an index.html with a visible marker, a bundle that shows that version, and a version.json that adds
// `notes` as that version's changes.
// Returns the new build cache name.
export function publish(dir: string, version: string, notes = [`Change in v${version}.`]) {
  const old = swOf(dir);
  const cache = old.cache.replace(`wordgenerator-${old.version}-`, `wordgenerator-${version}-`);
  const sw = join(dir, "sw.js");
  writeFileSync(
    sw,
    readFileSync(sw, "utf8")
      .replace(`const VERSION = "${old.version}";`, `const VERSION = "${version}";`)
      .replace(`const CACHE = "${old.cache}";`, `const CACHE = "${cache}";`),
  );
  expect(swOf(dir)).toEqual({ version, cache });
  const html = join(dir, "index.html");
  writeFileSync(
    html,
    readFileSync(html, "utf8")
      .replace(/<p id="new-build">[^<]*<\/p>/, "")
      .replace('<div id="root"></div>', `<p id="new-build">New build v${version}</p><div id="root"></div>`),
  );
  // The page shows its version from the bundle: the one place the build put it.
  const assets = join(dir, "assets");
  const bundles = readdirSync(assets).filter((f) => f.endsWith(".js"));
  expect(bundles).toHaveLength(1);
  const bundle = join(assets, bundles[0]);
  const code = readFileSync(bundle, "utf8");
  expect(code.split(`"${old.version}"`).length - 1, `"${old.version}" in ${bundles[0]}`).toBe(1);
  writeFileSync(bundle, code.replace(`"${old.version}"`, `"${version}"`));
  const file = join(dir, "version.json");
  const release = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ version, changes: [{ version, notes }, ...release.changes] }));
  return cache;
}

// Resolves once this page's registration has an active worker in the "activated" state.
export const activated = (page: Page) =>
  page.evaluate(async () => {
    const worker = (await navigator.serviceWorker.ready).active!;
    if (worker.state !== "activated") {
      await new Promise<void>((done) =>
        worker.addEventListener("statechange", () => worker.state === "activated" && done()),
      );
    }
    return worker.state;
  });

// Reloads until the new worker has installed and waits behind the active one.
export async function waitingWorker(page: Page) {
  await page.reload();
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state ?? null), {
      timeout: 15_000,
    })
    .toBe("installed");
}

// Every cache's name, and the build cache name the pin holds.
export const cacheState = (page: Page) =>
  page.evaluate(async () => {
    const names = (await caches.keys()).sort();
    const hit = await (await caches.open("wordgenerator-pin")).match(new URL("pin", location.href).href);
    return { names, pin: hit ? await hit.text() : null };
  });
