// Fresh copy when there's signal, saved copy when there isn't. Never touches GitHub's API.
const CACHE = "tea-shell";
const FILES = ["./", "style.css", "manifest.webmanifest", "js/app.js", "js/config.js", "js/util.js", "js/merge.js", "js/planner.js", "js/rota.js", "js/trips.js", "js/days.js", "js/telly.js", "js/trakt-auth.js", "js/viewing.js", "js/shopping.js", "js/store.js", "js/qrcode.js", "fonts/rubik.woff2", "fonts/caprasimo.woff2", "icons/floral.svg", "icons/floral-dark.svg", "icons/teapot-192.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "no-cache" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  const key = e.request.mode === "navigate" ? new URL("./", self.registration.scope).href : url.href;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = await cache.match(key);
    const fresh = fetch(key, { cache: "no-cache" }).then(r => { if (r.ok) cache.put(key, r.clone()); return r; });
    if (!saved) return fresh;
    fresh.catch(() => {});
    const slow = new Promise(r => setTimeout(() => r(saved), 2500));
    return Promise.race([fresh.then(r => r.ok ? r : saved, () => saved), slow]);
  })());
});
