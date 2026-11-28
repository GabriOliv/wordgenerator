import { test, expect } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isNewer, parseChangelog, parseRelease, pending, releaseFor } from "../src/release";

const CHANGELOG = `# Changelog

## v1.2.0

- Third change.
- Fourth change.

## v1.1.0

- Second change.

## v1.0.0

- First change.

## v0.9.0

- Old change.
`;

test("REL-01 releaseFor refuses a version the changelog lacks", () => {
  expect(() => releaseFor("9.9.9", CHANGELOG)).toThrow("CHANGELOG.md has no entry for v9.9.9");
  // A section with no item is no entry either.
  expect(() => releaseFor("2.0.0", `## v2.0.0\n\n## v1.0.0\n\n- First change.\n`)).toThrow(
    "CHANGELOG.md has no entry for v2.0.0",
  );
  // Nor is a section whose only item is empty, or whose items sit under another heading.
  expect(() => releaseFor("2.0.0", "## v2.0.0\n\n- \n")).toThrow("CHANGELOG.md has no entry for v2.0.0");
  expect(() => releaseFor("2.0.0", "## v2.0.0\n## Unreleased\n- b\n")).toThrow("CHANGELOG.md has no entry for v2.0.0");
  expect(releaseFor("1.1.0", CHANGELOG)).toEqual({ version: "1.1.0", changes: parseChangelog(CHANGELOG) });
});

test("REL-02 parseChangelog keeps items only under their own version heading", () => {
  // Any other "## " heading closes the section: its items belong to no version.
  for (const other of ["## Unreleased", "## v1.1.0-beta", "## v1.0.1 - 2026-01-01", "## Notes"]) {
    expect(parseChangelog(`## v1.0.0\n- a\n${other}\n- b\n## v0.9.0\n- c\n`), other).toEqual([
      { version: "1.0.0", notes: ["a"] },
      { version: "0.9.0", notes: ["c"] },
    ]);
  }
  // Empty items are no items.
  expect(parseChangelog("## v1.0.0\n- \n-   \n- a\n")).toEqual([{ version: "1.0.0", notes: ["a"] }]);
});

test("REL-02 parseChangelog reads each version and its items in file order", () => {
  expect(parseChangelog(CHANGELOG)).toEqual([
    { version: "1.2.0", notes: ["Third change.", "Fourth change."] },
    { version: "1.1.0", notes: ["Second change."] },
    { version: "1.0.0", notes: ["First change."] },
    { version: "0.9.0", notes: ["Old change."] },
  ]);
});

test("UPD-02 isNewer compares versions numerically", () => {
  expect(isNewer("1.10.0", "1.9.0")).toBe(true);
  expect(isNewer("1.1.0", "1.0.0")).toBe(true);
  expect(isNewer("2.0.0", "1.99.99")).toBe(true);
  expect(isNewer("1.0.1", "1.0.0")).toBe(true);
  expect(isNewer("1.0.0", "1.0.0")).toBe(false);
  expect(isNewer("0.9.0", "1.0.0")).toBe(false);
  expect(isNewer("1.9.0", "1.10.0")).toBe(false);
});

test("UPD-03 parseRelease rejects anything but a version and its changes", () => {
  const good = { version: "1.1.0", changes: [{ version: "1.1.0", notes: ["Second change."] }] };
  expect(parseRelease(good)).toEqual(good);
  for (const bad of [
    null,
    "1.1.0",
    42,
    {},
    { version: "1.1", changes: [] },
    { version: "v1.1.0", changes: [] },
    { version: "1.1.0" },
    { version: "1.1.0", changes: "Second change." },
    { version: "1.1.0", changes: [{ version: "1.1.0", notes: "Second change." }] },
    { version: "1.1.0", changes: [{ version: "x", notes: [] }] },
    { version: "1.1.0", changes: [{ version: "1.1.0", notes: [7] }] },
  ]) {
    expect(parseRelease(bad), JSON.stringify(bad)).toBeNull();
  }
});

test("MOD-02 pending lists the versions after the current one, newest first", () => {
  const release = { version: "1.2.0", changes: parseChangelog(CHANGELOG) };
  expect(pending("1.0.0", release)).toEqual([
    { version: "1.2.0", notes: ["Third change.", "Fourth change."] },
    { version: "1.1.0", notes: ["Second change."] },
  ]);
  // Order comes from the versions, not from the file.
  const shuffled = { version: "1.2.0", changes: [...release.changes].reverse() };
  expect(pending("1.0.0", shuffled).map((c) => c.version)).toEqual(["1.2.0", "1.1.0"]);
  // Nothing past the published version.
  const ahead = { version: "1.1.0", changes: release.changes };
  expect(pending("1.0.0", ahead).map((c) => c.version)).toEqual(["1.1.0"]);
  expect(pending("1.2.0", release)).toEqual([]);
  // Numeric order: 1.10.0 is newer than 1.9.0.
  const numeric = {
    version: "1.10.0",
    changes: [
      { version: "1.9.0", notes: ["Nine."] },
      { version: "1.10.0", notes: ["Ten."] },
      { version: "1.2.0", notes: ["Two."] },
    ],
  };
  expect(pending("1.2.0", numeric).map((c) => c.version)).toEqual(["1.10.0", "1.9.0"]);
});

test("REL-01 build fails when the changelog lacks the version", () => {
  // A project root whose package.json names a version CHANGELOG.md does not describe.
  const root = mkdtempSync(join(tmpdir(), "wordgenerator-rel-"));
  try {
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "x", version: "9.9.9" }));
    writeFileSync(join(root, "CHANGELOG.md"), "# Changelog\n\n## v1.0.0\n\n- First change.\n");
    writeFileSync(join(root, "index.html"), "<!doctype html><title>x</title>");
    const run = spawnSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", root, "--config", "vite.config.ts"], {
      encoding: "utf8",
    });
    expect(run.status).not.toBe(0);
    expect(run.stdout + run.stderr).toContain("CHANGELOG.md has no entry for v9.9.9");
    expect(existsSync(join(root, "dist", "index.html"))).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("REL-02 build publishes version.json from the changelog", () => {
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  const published = JSON.parse(readFileSync("dist/version.json", "utf8"));
  expect(published).toEqual({ version, changes: parseChangelog(readFileSync("CHANGELOG.md", "utf8")) });
  expect(published.changes.find((c: { version: string }) => c.version === version).notes.length).toBeGreaterThan(0);
  // sw.js carries the same version, and its cache is named after it.
  const sw = readFileSync("dist/sw.js", "utf8");
  expect(sw).toContain(`const VERSION = "${version}";`);
  expect(sw).toMatch(new RegExp(`^const CACHE = "wordgenerator-${version.replace(/\./g, "\\.")}-[0-9a-f]{16}";$`, "m"));
});
