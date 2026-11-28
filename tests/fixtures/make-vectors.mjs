// Writes reg-vectors.json from generator-719e08b.js (an exact copy of 719e08b:generator.js).
// Run: docker compose run --rm node node tests/fixtures/make-vectors.mjs
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("./generator-719e08b.js", import.meta.url), "utf8");
// generator.js declares `const Generator = {...}`; the trailing expression hands it back.
const context = vm.createContext({ crypto: globalThis.crypto, TextEncoder, Uint8Array });
const Generator = vm.runInContext(`${source}\nGenerator;`, context);

const keywords = ["abc", "ção", "correct horse battery staple", "x", "P@ss w0rd!", "😀", "a1b2".repeat(50)];

const vectors = [];
for (const keyword of keywords) {
  for (let version = 0; version <= 15; version++) {
    for (const symbols of [false, true]) {
      const { sha256, sha512 } = await Generator.derive(keyword, version, symbols);
      vectors.push({ keyword, version, symbols, sha256, sha512 });
    }
  }
}

writeFileSync(new URL("./reg-vectors.json", import.meta.url), JSON.stringify(vectors, null, 2) + "\n");
console.log(`wrote ${vectors.length} vectors`);
