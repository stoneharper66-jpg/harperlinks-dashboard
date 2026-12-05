/* HarperLinks service worker — deliberately boring.
 *
 * Its one job is to make the dashboard installable and survive a dead
 * connection with a readable page, NOT to cache the app. A stale-cached SPA
 * is the worst bug class there is: the customer sees last week's code, we
 * can't reproduce it, and "clear your cache" is not an instruction to give
 * someone paying A$249/month. So: network first, always; cache is only the
 * offline fallback for the shell.
 */
/* Bump this whenever a cached asset changes. v1 pinned the pre-rebrand
   icon forever: the activate handler deletes caches whose name does not
   match, so the name IS the cache-busting mechanism. */
const CACHE = "hl-shell-v3";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (e) => {
  // The offline page draws the brand mark, so the mark has to be cached with
  // it — otherwise the one screen guaranteed to be shown without a network
  // shows a broken image.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([
    OFFLINE_URL, "/assets/icon-192.png",
    "/assets/logo-mark.png", "/assets/logo-mark-dark.png",
  ])));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  // Only page navigations get the offline fallback. API calls and assets
  // fail honestly, which the app already handles with its own messages.
  if (e.request.mode !== "navigate") return;
  e.respondWith(
    fetch(e.request).catch(() => caches.match(OFFLINE_URL))
  );
});
