// 17.12.2026: Service Worker nur für das Agenten-Haus (Scope ./haus), damit es als eigene App installierbar ist
// und ohne Netz die Hülle startet. Immer zuerst das Netz, Cache nur als Rückfall.
// Supabase (andere Herkunft) und alles außer GET geht unverändert durch, Daten werden hier NIE gecacht.
const CACHE = "agenten-haus-v1";
const SCHALE = ["haus.html", "haus/manifest.webmanifest", "haus/vendor/supabase-2.45.4.js",
  "haus/icons/haus-192.png", "haus/icons/haus-512.png", "haus/icons/haus-maskable-192.png", "haus/icons/haus-180.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SCHALE)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(n => n.startsWith("agenten-haus-") && n !== CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(
    fetch(r).then(antwort => {
      // Unter der Adresse ohne ?... ablegen, sonst sammelt jeder Start-Sprung eine eigene Kopie.
      const u = new URL(r.url); u.search = "";
      if (antwort.ok) { const kopie = antwort.clone(); caches.open(CACHE).then(c => c.put(u.href, kopie)).catch(() => {}); }
      return antwort;
    }).catch(() => caches.match(r, { ignoreSearch: true }).then(t => t || (r.mode === "navigate" ? caches.match("haus.html") : Response.error())))
  );
});
