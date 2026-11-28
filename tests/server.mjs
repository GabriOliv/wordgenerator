// Static server for the Playwright tests: serves dist/ under /wordgenerator/ on port 4173.
// Optional arguments: another root directory, port (0 picks a free one) and a Cache-Control value for every file;
// prints the port once listening.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const base = "/wordgenerator/";
const root = resolve(process.argv[2] ?? "dist");
const port = Number(process.argv[3] ?? 4173);
const cacheControl = process.argv[4];
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

const server = createServer(async (req, res) => {
  let path;
  try {
    path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    // A malformed URL (e.g. a broken percent escape) is the client's error, not a crash.
    res.writeHead(400);
    res.end("bad request");
    return;
  }
  if (path === "/") {
    res.writeHead(302, { Location: base });
    res.end();
    return;
  }
  if (!path.startsWith(base)) {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  const rel = path.slice(base.length) || "index.html";
  const file = join(root, normalize("/" + rel));
  try {
    const body = await readFile(file);
    const headers = { "Content-Type": types[extname(file)] ?? "application/octet-stream" };
    if (cacheControl) headers["Cache-Control"] = cacheControl;
    res.writeHead(200, headers);
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});
server.listen(port, "127.0.0.1", () => console.log(String(server.address().port)));
