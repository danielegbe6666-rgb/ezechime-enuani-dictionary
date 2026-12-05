// Offline support. App files are cached on install; pages and data use network first,
// falling back to the cache, so the dictionary keeps working without signal.
const VERSION = "ezd-v2.8.0";
const CORE = [
  "/", "/index.html", "/admin.html", "/manifest.webmanifest", "/icon.svg", "/icon-maskable.svg",
  "/assets/styles.css", "/assets/admin.css", "/assets/config.js", "/assets/core.js", "/assets/features.js",
  "/assets/app.js", "/assets/admin.js", "/assets/recorder.js", "/assets/textsize.js", "/assets/charpad.js", "/data/seed-entries.json"
];
const LIBS = [
  "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js",
  "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js",
  "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js"
];

self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.addAll(CORE);
  await Promise.all(LIBS.map(u => c.add(new Request(u, { mode: "cors" })).catch(() => {})));
  await self.skipWaiting();
})()));

self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Firebase libraries and fonts: cache first (versioned URLs never change).
  if (url.hostname === "www.gstatic.com" || url.hostname.endsWith("fonts.gstatic.com") || url.hostname === "fonts.googleapis.com") {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === "opaque") { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  if (url.origin !== location.origin) return;
  // Page navigations (including /w/EZ-0001): network first, then the cached app shell.
  if (req.mode === "navigate") {
    const shell = url.pathname.startsWith("/admin") ? "/admin.html" : "/index.html";
    e.respondWith(fetch(req).catch(() => caches.match(shell)));
    return;
  }
  // App files: network first so updates arrive, cache as fallback.
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req)));
});
