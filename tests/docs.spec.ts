import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const scripts = Object.keys(JSON.parse(readFileSync("package.json", "utf8")).scripts as Record<string, string>);

test("DOC-01 README describes Vite, React, Dossier and Docker commands", () => {
  const readme = readFileSync("README.md", "utf8");
  for (const name of ["Vite", "React", "Dossier"]) expect(readme, name).toMatch(new RegExp(`\\b${name}\\b`));
  // SPEC_DEVIATION: tasks.md cites `docker compose run --rm node npm run dev`.
  // Reason: `docker compose run` publishes the service ports only with `--service-ports`; without it the dev server is unreachable.
  for (const command of [
    "docker compose run --rm --service-ports node npm run dev",
    "docker compose run --rm node npm run build",
    "docker compose run --rm node npm test",
  ]) {
    expect(readme, command).toContain(command);
  }
  for (const gone of [/hashes\.js/i, /bootstrap/i, /\bMD5\b/i]) expect(readme, String(gone)).not.toMatch(gone);
  // Every npm script the README cites exists in package.json.
  const cited = [...readme.matchAll(/\bnpm (?:run ([\w:.-]+)|(test)\b)/g)].map((m) => m[1] ?? m[2]);
  expect(cited).toEqual(expect.arrayContaining(["dev", "build", "test"]));
  for (const name of cited) expect(scripts, name).toContain(name);
});

test("REV-07 README says to switch the Pages source before merging to main", () => {
  const readme = readFileSync("README.md", "utf8");
  const deploy = readme.split(/^## /m).find((section) => section.startsWith("Deploy\n"));
  expect(deploy, "Deploy section").toBeDefined();
  expect(deploy).toMatch(/\*\*Before[^*]*merg[^*]*`main`[^*]*\*\*/);
  expect(deploy).toContain("**Settings → Pages → Source** to **GitHub Actions**");
  // And why: without it Pages serves the raw source index.html.
  expect(deploy).toContain("raw source `index.html`");
});

// ## A small YAML reader for the workflow: block maps, block lists, scalars and [a, b] flow lists
type Yaml = string | Yaml[] | { [key: string]: Yaml } | null;
type Line = { indent: number; text: string };

const scalar = (text: string): Yaml => {
  const flow = text.match(/^\[(.*)\]$/);
  if (flow) return flow[1].split(",").map((s) => scalar(s.trim()) as string);
  return text.replace(/^(["'])(.*)\1$/, "$2");
};

function block(lines: Line[], at: { i: number }, indent: number): Yaml {
  if (lines[at.i].text.startsWith("- ")) {
    const list: Yaml[] = [];
    while (at.i < lines.length && lines[at.i].indent === indent && lines[at.i].text.startsWith("- ")) {
      const rest = lines[at.i].text.slice(2);
      if (!/^[\w.-]+:( |$)/.test(rest)) {
        list.push(scalar(rest));
        at.i++;
        continue;
      }
      // The item's first key sits two columns in, with the keys under it.
      lines[at.i] = { indent: indent + 2, text: rest };
      list.push(block(lines, at, indent + 2));
    }
    return list;
  }
  const map: { [key: string]: Yaml } = {};
  while (at.i < lines.length && lines[at.i].indent === indent && !lines[at.i].text.startsWith("- ")) {
    const m = lines[at.i].text.match(/^([\w.-]+):(?: (.*))?$/);
    if (!m) throw new Error(`not a key: ${lines[at.i].text}`);
    at.i++;
    if (m[2] !== undefined) map[m[1]] = scalar(m[2]);
    else if (at.i < lines.length && (lines[at.i].indent > indent || (lines[at.i].indent === indent && lines[at.i].text.startsWith("- "))))
      map[m[1]] = block(lines, at, lines[at.i].indent);
    else map[m[1]] = null;
  }
  return map;
}

const readYaml = (source: string) => {
  const lines = source
    .split("\n")
    .filter((l) => l.trim() !== "" && !l.trim().startsWith("#"))
    .map((l) => ({ indent: l.length - l.trimStart().length, text: l.trim() }));
  const at = { i: 0 };
  const doc = block(lines, at, 0);
  expect(at.i, "every line read").toBe(lines.length);
  return doc as any;
};

test("DOC-02 workflow builds, tests and deploys dist on main", () => {
  const flow = readYaml(readFileSync(".github/workflows/pages.yml", "utf8"));
  expect(flow.on.push.branches).toContain("main");
  // Least privilege: the workflow reads the repository; only the deploy job may write to Pages.
  expect(flow.permissions).toEqual({ contents: "read" });
  expect(flow.concurrency.group).toBeTruthy();

  const jobs = Object.entries(flow.jobs as Record<string, any>);
  const uses = (step: any, action: string) => typeof step.uses === "string" && step.uses.startsWith(`${action}@`);
  const builds = jobs.filter(([, job]) => job.steps.some((s: any) => uses(s, "actions/upload-pages-artifact")));
  const deploys = jobs.filter(([, job]) => job.steps.some((s: any) => uses(s, "actions/deploy-pages")));
  expect(builds).toHaveLength(1);
  expect(deploys).toHaveLength(1);
  const [buildName, build] = builds[0];
  const [, deploy] = deploys[0];
  // The build job runs npm ci, so it never holds the deploy rights.
  expect(build.permissions?.pages, "build pages").toBeUndefined();
  expect(build.permissions?.["id-token"], "build id-token").toBeUndefined();
  expect(deploy.permissions).toEqual({ pages: "write", "id-token": "write" });

  // Build job: the Playwright image, then npm ci, build, test, and only then the upload of dist.
  expect(build.container.image).toBe("mcr.microsoft.com/playwright:v1.64.1-noble");
  expect(build.container.options).toContain("--ipc=host");
  const steps: any[] = build.steps;
  const runAt = (command: string) => steps.findIndex((s) => s.run === command);
  const order = [
    steps.findIndex((s) => uses(s, "actions/checkout")),
    runAt("npm ci"),
    runAt("npm run build"),
    runAt("npm test"),
    steps.findIndex((s) => uses(s, "actions/upload-pages-artifact")),
  ];
  for (const at of order) expect(at, JSON.stringify(order)).toBeGreaterThanOrEqual(0);
  expect([...order].sort((a, b) => a - b), "step order").toEqual(order);
  expect(new Set(order).size).toBe(order.length);
  expect(steps[order[4]].with.path).toBe("dist");
  // A failed step stops the job: nothing lets the build or tests fail and still upload.
  for (const step of steps) {
    expect(step["continue-on-error"], JSON.stringify(step)).toBeUndefined();
    expect(step.if, JSON.stringify(step)).toBeUndefined();
  }
  expect(build["continue-on-error"]).toBeUndefined();

  // Deploy job waits for the build job.
  expect([deploy.needs].flat()).toContain(buildName);
  expect(deploy.if).toBeUndefined();
});

test("REL-03 README and About name the two saved values", async ({ page }) => {
  const SAVED = "The only things saved on your device are your theme and the version you accepted.";
  const readme = readFileSync("README.md", "utf8");
  expect(readme.replace(/\*\*/g, "")).toContain(SAVED);
  expect(readme).not.toContain("reaches installed apps the next time they are opened");
  expect(readme).not.toMatch(/only thing saved/i);
  // A Release section says how to ship a version: package.json, then CHANGELOG.md.
  const release = readme.split(/^#+ /m).find((section) => section.startsWith("Release\n"));
  expect(release, "Release section").toBeDefined();
  expect(release).toContain("`package.json`");
  expect(release).toContain("`CHANGELOG.md`");
  expect(release).toContain("## v<version>");

  await page.goto("/");
  await page.locator("summary", { hasText: /^About$/ }).click();
  await expect(page.locator(".about p").filter({ hasText: SAVED })).toBeVisible();
});
