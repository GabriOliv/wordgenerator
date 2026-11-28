import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { releaseFor, type Release } from "./src/release";

const base = "/wordgenerator/";

// Reads the version from package.json and its changes from CHANGELOG.md, both at the project root.
// A version with no CHANGELOG.md entry stops the build (REL-01). The page gets the version as
// __APP_VERSION__; the build gets dist/version.json, which the page fetches to find a newer one.
function releasePlugin(): Plugin {
  let release: Release;
  return {
    name: "wordgenerator-release",
    config(config) {
      const root = resolve(config.root ?? process.cwd());
      const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
      release = releaseFor(version, readFileSync(join(root, "CHANGELOG.md"), "utf8"));
      return { define: { __APP_VERSION__: JSON.stringify(release.version) } };
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify(release) });
    },
  };
}

// Writes dist/sw.js from src/sw-template.js with the version, the URL of every build file and a
// cache name (wordgenerator-<version>-<hash>) that changes whenever any of those files changes.
// version.json stays out of the cache: the page always asks the network for it.
function swPlugin(): Plugin {
  let root = "";
  let outDir = "";
  return {
    name: "wordgenerator-sw",
    apply: "build",
    configResolved(config) {
      root = config.root;
      outDir = resolve(root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => relative(outDir, join(d.parentPath, d.name)).split(sep).join("/"))
        .filter((file) => file !== "sw.js" && file !== "version.json")
        .sort();
      const { version } = JSON.parse(readFileSync(join(outDir, "version.json"), "utf8"));
      const hash = createHash("sha256");
      for (const file of files) hash.update(file).update(readFileSync(join(outDir, file)));
      const cache = `wordgenerator-${version}-${hash.digest("hex").slice(0, 16)}`;
      const urls = files.map((file) => base + file);
      const template = readFileSync(join(root, "src/sw-template.js"), "utf8");
      writeFileSync(
        join(outDir, "sw.js"),
        `const VERSION = ${JSON.stringify(version)};\nconst CACHE = ${JSON.stringify(cache)};\nconst FILES = ${JSON.stringify(urls)};\n${template}`,
      );
    },
  };
}

export default defineConfig({
  base,
  plugins: [react(), releasePlugin(), swPlugin()],
  // Keeps "/*!" license comments (the Lucide ISC notice) at the end of the bundle.
  esbuild: { legalComments: "eof" },
});
