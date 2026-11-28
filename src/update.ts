import { parseRelease, type Release } from "./release";

// The version this page runs: the one the service worker keeps serving until the user accepts another.
export const VERSION: string = __APP_VERSION__;

// The version the site publishes now, asked of the network past every cache.
// null without a controlling service worker: nothing is locked, so there is nothing to offer (UPD-04).
// null offline, on an error, or on an answer that is not a release (UPD-03).
export async function latestRelease(): Promise<Release | null> {
  try {
    if (!navigator.serviceWorker?.controller) return null;
    const response = await fetch(`${import.meta.env.BASE_URL}version.json`, { cache: "no-store" });
    return response.ok ? parseRelease(await response.json()) : null;
  } catch {
    return null;
  }
}

// The worker of the registration once any install in progress ends (30 s at most): the waiting one, else the active one.
const settled = (registration: ServiceWorkerRegistration) =>
  new Promise<ServiceWorker | null>((done) => {
    const pick = () => done(registration.waiting ?? registration.active);
    const installing = registration.installing;
    if (!installing) return pick();
    const timer = window.setTimeout(() => done(null), 30_000);
    installing.addEventListener("statechange", () => {
      if (installing.state === "installing") return;
      window.clearTimeout(timer);
      pick();
    });
  });

// Asks `worker` to lock its build if it is `version`; true only on its {ok: true} within 10 s.
const ask = (worker: ServiceWorker, version: string) =>
  new Promise<boolean>((done) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => done(false), 10_000);
    channel.port1.onmessage = (event) => {
      window.clearTimeout(timer);
      done(event.data?.ok === true);
    };
    worker.postMessage({ type: "pin", version }, [channel.port2]);
  });

// Locks `version`: fetches the newest worker and asks it to serve its build from now on.
// false when no worker of that version could install (offline, a failed download) or it did not answer.
export async function applyUpdate(version: string): Promise<boolean> {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return false;
    // A worker that already installed the new build still works offline, so a failed check is not the end.
    await registration.update().catch(() => {});
    const worker = await settled(registration);
    return worker ? await ask(worker, version) : false;
  } catch {
    return false;
  }
}
