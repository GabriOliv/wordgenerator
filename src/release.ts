// Release rules: read CHANGELOG.md, compare versions, pick the changes the update dialog lists.
// Used by vite.config.ts (build), the page and the tests.

export type Change = { version: string; notes: string[] };
export type Release = { version: string; changes: Change[] };

const SEMVER = /^\d+\.\d+\.\d+$/;

// "## v1.0.0" opens a version; each non-empty "- " line under it is one change.
// Any other "## " heading closes the section, so its items belong to no version.
export function parseChangelog(text: string): Change[] {
  const changes: Change[] = [];
  let current: Change | null = null;
  for (const line of text.split(/\r?\n/)) {
    const head = /^## v(\d+\.\d+\.\d+)\s*$/.exec(line);
    if (head) changes.push((current = { version: head[1], notes: [] }));
    else if (line.startsWith("## ")) current = null;
    else if (line.startsWith("- ") && current && line.slice(2).trim()) current.notes.push(line.slice(2).trim());
  }
  return changes;
}

// The release the build publishes; a version with no section, or a section with no item, stops the build.
export function releaseFor(version: string, changelog: string): Release {
  const changes = parseChangelog(changelog);
  if (!changes.some((c) => c.version === version && c.notes.length)) {
    throw new Error(`CHANGELOG.md has no entry for v${version}`);
  }
  return { version, changes };
}

const parts = (version: string) => version.split(".").map(Number);

export function isNewer(a: string, b: string): boolean {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

const isChange = (c: unknown): c is Change =>
  typeof c === "object" &&
  c !== null &&
  typeof (c as Change).version === "string" &&
  SEMVER.test((c as Change).version) &&
  Array.isArray((c as Change).notes) &&
  (c as Change).notes.every((n) => typeof n === "string");

// version.json as fetched; anything else reads as no release.
export function parseRelease(json: unknown): Release | null {
  if (typeof json !== "object" || json === null) return null;
  const { version, changes } = json as Release;
  if (typeof version !== "string" || !SEMVER.test(version)) return null;
  if (!Array.isArray(changes) || !changes.every(isChange)) return null;
  return { version, changes };
}

// Every version after `current` up to the published one, newest first.
export function pending(current: string, release: Release): Change[] {
  return release.changes
    .filter((c) => isNewer(c.version, current) && !isNewer(c.version, release.version))
    .sort((a, b) => (isNewer(a.version, b.version) ? -1 : 1));
}
