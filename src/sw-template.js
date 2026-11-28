// Service worker template. The swPlugin in vite.config.ts writes dist/sw.js from this file,
// prepending `const VERSION` (package.json), `const CACHE` (wordgenerator-<version>-<content hash>)
// and `const FILES` (every build file URL but version.json).
// The version lock (AD-010): wordgenerator-pin holds the name of the build cache the user accepted, and every
// worker serves that cache, whatever its own version. A new worker caches its build beside it; only the
// update dialog moves the pin. The first worker, with no pin, locks its own build (LCK-02).

const INDEX = new URL("index.html", self.registration.scope).href;
const RELEASE = new URL("version.json", self.registration.scope).href;
const PIN = "wordgenerator-pin";
const PIN_KEY = new URL("pin", self.registration.scope).href;

// The locked build cache, or null with no pin or when the browser dropped that cache.
const pinned = async () => {
  try {
    const hit = await (await caches.open(PIN)).match(PIN_KEY);
    const name = hit ? await hit.text() : null;
    return name && (await caches.has(name)) ? name : null;
  } catch {
    return null;
  }
};

const pin = async (name) => (await caches.open(PIN)).put(PIN_KEY, new Response(name));

// Build caches other than the locked one and `keep` go.
const prune = async (locked, keep) => {
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith("wordgenerator-") && key !== PIN && key !== locked && key !== keep)
      .map((key) => caches.delete(key)),
  );
};

// "reload" skips the HTTP cache: GitHub Pages lets the browser keep files for 10 minutes,
// and an old index.html would point at hashed assets the new build no longer has.
self.addEventListener("install", (event) => {
  const fresh = FILES.map((url) => new Request(url, { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(fresh)));
});

// Keeps the locked build and this worker's own, ready for the update dialog; any other build cache goes.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      let locked = await pinned();
      if (!locked) await pin((locked = CACHE));
      await prune(locked, CACHE);
    })(),
  );
});

// The update dialog's "Update to v<new>": the worker of that version locks its own build, drops the others and
// takes over at once, so the reload that follows serves the new build (MOD-06, LCK-04). Any other version says no.
self.addEventListener("message", (event) => {
  const [port] = event.ports;
  if (event.data?.type !== "pin" || !port) return;
  if (event.data.version !== VERSION) return port.postMessage({ ok: false });
  event.waitUntil(
    (async () => {
      await pin(CACHE);
      await prune(CACHE, CACHE);
      await self.skipWaiting();
      port.postMessage({ ok: true });
    })().catch(() => port.postMessage({ ok: false })),
  );
});

// Only the locked build: a newer build never reaches the page before the user accepts it.
// A broken cache (storage error) reads as a miss, so the request goes to the network.
const fromCache = async (key) => {
  try {
    return await (await caches.open((await pinned()) ?? CACHE)).match(key);
  } catch {
    return undefined;
  }
};

// A page this worker caches: the scope root is index.html; query and hash do not matter.
const cachedPage = (request) => {
  const url = new URL(request.url);
  url.search = "";
  url.hash = "";
  return url.href === self.registration.scope ? INDEX : url.href;
};

// Navigation: the cached page, else the network; the cached app only when the network fails.
const navigate = async (request) => {
  const hit = await fromCache(cachedPage(request));
  if (hit) return hit;
  try {
    return await fetch(request);
  } catch (error) {
    const app = await fromCache(INDEX);
    if (app) return app;
    throw error;
  }
};

const answer = async (request) => (request.mode === "navigate" ? navigate(request) : ((await fromCache(request)) ?? fetch(request)));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  // The published version always comes from the network: a cached copy would hide a newer one.
  if (cachedPage(request) === RELEASE) return;
  event.respondWith(answer(request));
});
