// 17.12.2026: Service Worker nur für das Agenten-Haus (Scope ./haus), damit es als eigene App installierbar ist
// und ohne Netz die Hülle startet. Immer zuerst das Netz, Cache nur als Rückfall.
// Supabase (andere Herkunft) und alles außer GET geht unverändert durch, Daten werden hier NIE gecacht.
const CACHE = "agenten-haus-v16";
const SCHALE = ["haus.html", "haus/manifest.webmanifest", "haus/vendor/supabase-2.45.4.js", "haus/spiegel.js", "haus/blatt.js", "haus/handy.css",
  "haus/3d/haus.js", "haus/3d/ui.js", "haus/3d/haus.css", "haus/3d/krumm3d.js", "haus/3d/neu.js", "haus/3d/neu.css", "haus/3d/vendor/three/build/three.module.js",
  "haus/3d/vendor/three/examples/jsm/controls/OrbitControls.js", "haus/3d/vendor/three/examples/jsm/renderers/CSS2DRenderer.js",
  "haus/3d/vendor/three/examples/jsm/postprocessing/EffectComposer.js", "haus/3d/vendor/three/examples/jsm/postprocessing/RenderPass.js",
  "haus/3d/vendor/three/examples/jsm/postprocessing/UnrealBloomPass.js", "haus/3d/vendor/three/examples/jsm/postprocessing/OutputPass.js",
  "haus/3d/vendor/three/examples/jsm/postprocessing/ShaderPass.js", "haus/3d/vendor/three/examples/jsm/postprocessing/MaskPass.js",
  "haus/3d/vendor/three/examples/jsm/postprocessing/Pass.js", "haus/3d/vendor/three/examples/jsm/shaders/CopyShader.js",
  "haus/3d/vendor/three/examples/jsm/shaders/LuminosityHighPassShader.js", "haus/3d/vendor/three/examples/jsm/shaders/OutputShader.js",
  "haus/3d/vendor/three/examples/jsm/utils/BufferGeometryUtils.js",
  "haus/icons/haus-192.png", "haus/icons/haus-512.png", "haus/icons/haus-maskable-192.png", "haus/icons/haus-180.png"];

self.addEventListener("install", e => {
  // Jede Datei einzeln: ein fehlendes Teil darf nicht den ganzen Offline-Vorrat kippen
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SCHALE.map(u => c.add(new Request(u, { cache: "reload" })))))
    .then(r => r.forEach((x, i) => x.status === "rejected" && console.warn("Haus-Hülle: nicht vorgeladen", SCHALE[i]))));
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

// Meldung angetippt: App nach vorn holen (oder öffnen) und zur Figur
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const ziel = new URL("haus.html?ansicht=agenten&filter=wartet", self.registration.scope.replace(/haus$/, "")).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(l => {
    const da = l.find(c => new URL(c.url).pathname.endsWith("/haus.html"));
    if (!da) return self.clients.openWindow(ziel);
    da.postMessage({ art: "wartet", id: e.notification.data && e.notification.data.id });
    return da.focus();
  }));
});

// Web Push vom PC (leer, ohne Inhalt): nur sagen, dass jemand wartet. Antippen öffnet die Liste (oben).
self.addEventListener("push", e => {
  e.waitUntil(self.registration.showNotification("Agenten-Haus", {
    body: "Jemand wartet auf dich.", tag: "haus-wartet", renotify: true,
    icon: "haus/icons/haus-192.png", badge: "haus/icons/haus-192.png", data: {}
  }));
});
