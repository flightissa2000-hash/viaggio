/* Offline: the app and its data are cached on install; recordings are cached as they're first played. */
const VERSION = "9fc9dd0b2d";
const SHELL = ["./", "index.html", "style.css", "manifest.webmanifest", "js/core.js", "js/ui.js", "js/social.js", "js/learn.js", "js/games.js", "js/duel.js", "js/app.js",
  "data/items.json", "data/units.json", "data/sents.json", "data/verbs.json", "icons/icon-180.png", "icons/icon-192.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open("vg-" + VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("vg-") && k !== "vg-" + VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== "GET") return; // the relay is never cached
  if (url.pathname.includes("/audio/")) {
    e.respondWith(caches.open("vg-audio").then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
