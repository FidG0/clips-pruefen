// 17.12.2026: Service Worker nur für das Agenten-Haus (Scope ./haus), damit es als eigene App installierbar ist
// und ohne Netz die Hülle startet. Immer zuerst das Netz, Cache nur als Rückfall.
// Supabase (andere Herkunft) und alles außer GET geht unverändert durch, Daten werden hier NIE gecacht.
const CACHE = "agenten-haus-v2";
const SCHALE = ["haus.html", "haus/manifest.webmanifest", "haus/vendor/supabase-2.45.4.js",
  "haus/icons/haus-192.png", "haus/icons/haus-512.png", "haus/icons/haus-maskable-192.png", "haus/icons/haus-180.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SCHALE.map(u => new Request(u, { cache: "reload" })))).catch(f => console.warn("Haus-Hülle nicht vorgeladen", f)));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(n => n.startsWith("agenten-haus-") && n !== CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// Netz zuerst, aber höchstens 4 s warten (Funkloch), dann die Hülle aus dem Cache.
const mitFrist = (p, ms) => Promise.race([p, new Promise((_, nein) => setTimeout(() => nein(new Error("zu langsam")), ms))]);
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  const ausCache = () => caches.match(r, { ignoreSearch: true }).then(t => t || (r.mode === "navigate" ? caches.match("haus.html") : Response.error()));
  const netz = fetch(r, { cache: "no-cache" }).then(antwort => {
    // Nur echte eigene Antworten ablegen, keine Umleitungen (WLAN-Anmeldeseiten), unter der Adresse ohne ?...
    const u = new URL(r.url); u.search = "";
    if (antwort.ok && antwort.type === "basic" && !antwort.redirected) { const kopie = antwort.clone(); caches.open(CACHE).then(c => c.put(u.href, kopie)).catch(() => {}); }
    return antwort;
  });
  e.respondWith(mitFrist(netz, 4000).catch(() => ausCache().then(t => (t && t.type !== "error") ? t : netz)));
});
