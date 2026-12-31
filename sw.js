/* Bei Änderungen an der App die Versionsnummer erhöhen. Neue Tests brauchen das nicht. */
const V = "app-v2", T = "tests";
const SHELL = ["./", "index.html", "app.css", "app.js", "manifest.webmanifest", "fonts/atkinson.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("app-") && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.includes("/tests/")) {            // Tests: Netz zuerst, sonst gespeicherte Fassung
    e.respondWith(fetch(e.request, { signal: AbortSignal.timeout(5000), cache: "no-cache" }).then(async r => { if (r.ok) (await caches.open(T)).put(e.request, r.clone()); return r; })
      .catch(async () => (await caches.match(e.request)) || Response.error()));
  } else e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
