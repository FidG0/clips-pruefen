// Agenten-Haus v2: Low-Poly-Buero auf einer schwebenden Kristall-Insel.
// Jede Figur ist ein echter Claude- oder Codex-Agent auf Marvins PC (Daten: /api/stand).
import { krummBauen, helm } from './krumm3d.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const P = new URLSearchParams(location.search);
const DEMO = P.has('demo');
const LEICHT = P.has('leicht') || innerWidth < 760;
const ABFRAGE_MS = window.__handy ? 10000 : 2000; // Handy: der Spiegel bringt höchstens jede Minute Neues

// ================================================================ Zufall, Hilfen
let saat = 11;
const rnd = () => (saat = (saat * 16807) % 2147483647) / 2147483647;
const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
const hex = n => '#' + n.toString(16).padStart(6, '0');
const lerp = (a, b, t) => a + (b - a) * t;
function winkelLerp(a, b, t) { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

const VAR = 'b';
const FOLGEN = await fetch('/api/krumm', { signal: AbortSignal.timeout(4000) }).then(x => x.json()).then(d => window.__neu.folgenLaden(d)).catch(() => []);   // ohne Folgen läuft das Haus weiter
// ================================================================ Raeume
const RAEUME = [
  { key: 'spiel', name: 'Spiele-Studio', farbe: 0x9b7bff, gx: 0, gz: 0, boden: 'parkett' },
  { key: 'gehirn', name: 'Gehirn-Archiv', farbe: 0xffc23d, gx: 1, gz: 0, boden: 'parkett' },
  { key: 'clips', name: 'Krumm-Studio', farbe: 0xff7a2f, gx: 2, gz: 1, boden: 'parkett' },
  { key: 'klavier', name: 'Klavier-App', farbe: 0x2fe0b5, gx: 0, gz: 1, boden: 'parkett' },
  { key: 'mitte', name: 'Besprechung', farbe: 0xb9a6ff, gx: 1, gz: 1, spezial: 'meeting', boden: 'fliesen' },
  { key: 'codex', name: 'Codex-Ecke', farbe: 0x3fa2ff, gx: 2, gz: 0, boden: 'parkett' },
  { key: 'werkstatt', name: 'Werkstatt', farbe: 0x8fb8d6, gx: 0, gz: 2, boden: 'parkett' },
  { key: 'empfang', name: 'Wartet auf dich', farbe: 0xff4f64, gx: 1, gz: 2, spezial: 'empfang', boden: 'fliesen' },
  { key: 'lounge', name: 'Pause und Fertig', farbe: 0x7fd0ff, gx: 2, gz: 2, spezial: 'lounge', boden: 'teppich' },
];
const RAUM = Object.fromEntries(RAEUME.map(r => [r.key, r]));
const RW = 12, RT = 10, GANG = 2.0;
const HB = 3 * RW + 2 * GANG + 2.4, HT = 3 * RT + 2 * GANG + 2.4; // Hausmasse
const raumMitte = r => new THREE.Vector3((r.gx - 1) * (RW + GANG), 0, (r.gz - 1) * (RT + GANG));
const SCHATTEN = !LEICHT;

// ================================================================ Texturen (alle im Code gemalt)
function leinwand(w, h, mal, wieder = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  mal(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (wieder) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function rauschen(g, w, h, n, a) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,255,255'},${a * rnd()})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); } }
const TEX = {
  parkett: leinwand(512, 512, (g, w, h) => {
    const pl = 48;
    for (let y = 0; y < h; y += pl) {
      let x = -rnd() * 220;
      while (x < w) {
        const L = 140 + rnd() * 220, l = 46 + rnd() * 12;
        g.fillStyle = `hsl(${26 + rnd() * 6},${42 + rnd() * 12}%,${l}%)`; g.fillRect(x, y, L, pl);
        g.strokeStyle = 'rgba(70,38,14,.22)'; g.lineWidth = 1;
        for (let k = 0; k < 7; k++) { const yy = y + 3 + rnd() * (pl - 6); g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + L * .3, yy + rnd() * 5 - 2.5, x + L * .7, yy + rnd() * 5 - 2.5, x + L, yy); g.stroke(); }
        if (rnd() < .3) { g.fillStyle = 'rgba(70,38,14,.25)'; g.beginPath(); g.ellipse(x + rnd() * L, y + pl / 2, 5, 3, 0, 0, 7); g.fill(); }
        g.fillStyle = 'rgba(40,20,8,.55)'; g.fillRect(x, y, 2, pl); x += L;
      }
      g.fillStyle = 'rgba(40,20,8,.45)'; g.fillRect(0, y, w, 2);
    }
    rauschen(g, w, h, 4000, .06);
  }),
  fliesen: leinwand(512, 512, (g, w, h) => {
    const n = 4, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const l = 86 + rnd() * 5; g.fillStyle = `hsl(35,12%,${l}%)`; g.fillRect(i * s, j * s, s, s);
      for (let k = 0; k < 5; k++) { g.strokeStyle = `rgba(150,140,130,${.08 + rnd() * .08})`; g.beginPath(); g.moveTo(i * s + rnd() * s, j * s); g.quadraticCurveTo(i * s + rnd() * s, j * s + s / 2, i * s + rnd() * s, j * s + s); g.stroke(); }
    }
    g.strokeStyle = 'rgba(90,85,80,.55)'; g.lineWidth = 3;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
    rauschen(g, w, h, 3000, .05);
  }),
  teppich: leinwand(256, 256, (g, w, h) => {
    g.fillStyle = '#5a6788'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) { g.fillStyle = `rgba(${rnd() < .5 ? '255,255,255' : '0,0,0'},${rnd() * .09})`; g.fillRect(x, y, 3, 3); }
  }),
  putz: leinwand(256, 256, (g, w, h) => { g.fillStyle = '#e4e2dc'; g.fillRect(0, 0, w, h); rauschen(g, w, h, 6000, .07); }),
  holz: leinwand(256, 128, (g, w, h) => {
    g.fillStyle = '#b07d4f'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(80,45,18,${.08 + rnd() * .14})`; const y = rnd() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * .3, y + rnd() * 8 - 4, w * .6, y + rnd() * 8 - 4, w, y); g.stroke(); }
  }),
  gras: leinwand(256, 256, (g, w, h) => {
    g.fillStyle = '#3f8a52'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3500; i++) { g.strokeStyle = `hsla(${100 + rnd() * 40},${40 + rnd() * 25}%,${28 + rnd() * 22}%,.7)`; const x = rnd() * w, y = rnd() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rnd() * 2 - 1, y - 2 - rnd() * 4); g.stroke(); }
  }),
  fels: leinwand(256, 256, (g, w, h) => {
    g.fillStyle = '#4a4f68'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '20,22,35' : '140,150,190'},${rnd() * .18})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 3 + rnd() * 14, 2 + rnd() * 6, rnd() * 3, 0, 7); g.fill(); }
  }),
  punkt: leinwand(64, 64, (g, w, h) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, false),
};
function codeTextur() {
  return leinwand(128, 256, (g, w, h) => {
    g.fillStyle = '#0c1220'; g.fillRect(0, 0, w, h);
    const farben = ['#7aa2ff', '#c792ea', '#89ddff', '#c3e88d', '#ffcb6b', '#f78c6c', '#9aa5ce'];
    for (let y = 6; y < h; y += 8) { let x = 6 + Math.floor(rnd() * 4) * 8; const n = 1 + Math.floor(rnd() * 4); for (let k = 0; k < n && x < w - 10; k++) { const l = 8 + rnd() * 34; g.fillStyle = farben[Math.floor(rnd() * farben.length)]; g.fillRect(x, y, l, 3); x += l + 6; } }
  });
}
const CODE = codeTextur();
function teppichMuster(farbe) {
  return leinwand(512, 320, (g, w, h) => {
    const f = new THREE.Color(farbe), d = f.clone().multiplyScalar(.55), hell = f.clone().lerp(new THREE.Color(0xffffff), .35);
    g.fillStyle = '#' + d.getHexString(); g.fillRect(0, 0, w, h);
    g.fillStyle = '#' + f.clone().multiplyScalar(.8).getHexString(); g.fillRect(18, 18, w - 36, h - 36);
    g.strokeStyle = '#' + hell.getHexString(); g.lineWidth = 4; g.strokeRect(30, 30, w - 60, h - 60);
    g.lineWidth = 2; for (let i = 0; i < 9; i++) { const x = 60 + i * (w - 120) / 8; g.beginPath(); g.moveTo(x, 44); g.lineTo(x + 12, 56); g.lineTo(x, 68); g.lineTo(x - 12, 56); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(x, h - 44); g.lineTo(x + 12, h - 56); g.lineTo(x, h - 68); g.lineTo(x - 12, h - 56); g.closePath(); g.stroke(); }
    g.beginPath(); g.moveTo(w / 2, h / 2 - 60); g.lineTo(w / 2 + 90, h / 2); g.lineTo(w / 2, h / 2 + 60); g.lineTo(w / 2 - 90, h / 2); g.closePath(); g.stroke();
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 4) { g.fillStyle = `rgba(0,0,0,${rnd() * .08})`; g.fillRect(x, y, 4, 2); }
  }, false);
}

// ================================================================ Tageszeit (wie bei Marvin)
function nachtAnteil() {
  const z = P.get('zeit');
  if (z === 'tag') return 0; if (z === 'abend') return 0.5; if (z === 'nacht') return 1;
  const d = new Date(), h = d.getHours() + d.getMinutes() / 60;
  if (h >= 8 && h < 16.5) return 0;
  if (h >= 16.5 && h < 19.5) return (h - 16.5) / 3 * 0.5 / 0.5 * 0.5 + (h > 18 ? (h - 18) / 1.5 * 0.5 : 0);
  if (h >= 19.5 || h < 5.5) return 1;
  return 1 - (h - 5.5) / 2.5;
}
function himmelFarben(n) {
  const tag = [0x5f9df0, 0xbfe0ff, 0xfff1d6], abend = [0x17163f, 0x5a3f8f, 0xe8875e], nacht = [0x070817, 0x15163a, 0x3a2a5c];
  const [a, b, t] = n < .5 ? [tag, abend, n * 2] : [abend, nacht, (n - .5) * 2];
  return a.map((c, i) => mix(c, b[i], t));
}

// ================================================================ Grundgeruest
const wurzel = document.getElementById('szene');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
// Render-Skalierung: auf normalen Bildschirmen (Skalierung 100 %) 1,5-fach rendern, sonst wirken Kanten pixelig.
// Wird automatisch kleiner, falls die Bildrate einbricht (siehe qualitaetsWache).
// höchstens etwa 4K-Pixel rendern, sonst frisst das Renderziel mit Kantenglättung zu viel Grafikspeicher
const skalaDeckel = () => Math.max(1, Math.sqrt(3840 * 2160 / Math.max(1, innerWidth * innerHeight)));
let renderSkala = window.__handy ? Math.min(1.5, devicePixelRatio) : Math.min(skalaDeckel(), P.get('skala') ? Math.min(2, Math.max(0.5, +P.get('skala') || 1)) : Math.min(2, Math.max(devicePixelRatio, LEICHT ? 1 : 1.5)));
renderer.setPixelRatio(renderSkala);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = SCHATTEN;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;   // Haus steht still: Schattenkarte nur neu, wenn sich Licht ändert
const schattenNeu = () => { renderer.shadowMap.needsUpdate = true; };
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
wurzel.appendChild(renderer.domElement);
// Android wirft die Grafik manchmal weg (App im Hintergrund, wenig Speicher): dann sauber neu starten statt schwarz bleiben
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); });
renderer.domElement.addEventListener('webglcontextrestored', () => { location.reload(); });
const css = new CSS2DRenderer();
css.setSize(innerWidth, innerHeight);
Object.assign(css.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
wurzel.appendChild(css.domElement);

const szene = new THREE.Scene();
const kamera = new THREE.OrthographicCamera(-1, 1, 1, -1, -300, 500);
const steuer = new OrbitControls(kamera, renderer.domElement);
Object.assign(steuer, { enableDamping: true, dampingFactor: 0.16, rotateSpeed: 0.9, panSpeed: 1.1, zoomSpeed: 1.6, zoomToCursor: true, minZoom: 0.55, maxZoom: 4.5, maxPolarAngle: 1.2, minPolarAngle: 0.32, screenSpacePanning: true });
if (window.__handy) Object.assign(steuer, { rotateSpeed: 0.75, panSpeed: 0.9, zoomSpeed: 1.2 }); // Handy: ruhiger unter dem Finger
// Dämpfung je Sekunde statt je Bild: fühlt sich bei 30 und bei 120 Bildern gleich an
const DAEMPF_60 = window.__handy ? 0.07 : 0.16; // Handy: Insel gleitet nach dem Wischen sanft aus statt hart zu stoppen
let fH = 40; const nah = z => kamera.zoom * 40 / fH > z;
function kameraSetzen() {
  const a = innerWidth / innerHeight, h = Math.max(38, 64 / a); fH = h;
  Object.assign(kamera, { left: -h * a / 2, right: h * a / 2, top: h / 2, bottom: -h / 2 });
  kamera.updateProjectionMatrix();
}
kamera.position.set(52, 40, 52); steuer.target.set(0, -3.5, 1);
kameraSetzen();
// Composer mit 4-fach Kantenglättung (ohne das sind alle Kanten trotz antialias gezackt, weil der Leuchteffekt in ein eigenes Bild rendert)
const composerZiel = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: LEICHT ? 0 : 4 });
const composer = new EffectComposer(renderer, composerZiel);
composer.setPixelRatio(renderSkala); composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(szene, kamera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.5, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());
// Feinschliff wie bei einem Film: leichte Vignette, etwas mehr Kontrast und Farbe, feines Korn gegen Farbstufen
const feinschliff = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, zeit: { value: 0 }, staerke: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float zeit; uniform float staerke; varying vec2 vUv;
    float zufall(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + zeit) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 f = c.rgb;
      float l = dot(f, vec3(0.299, 0.587, 0.114));
      f = mix(vec3(l), f, 1.08);                       // etwas mehr Farbe
      f = (f - 0.5) * 1.05 + 0.5;                       // etwas mehr Kontrast
      vec2 d = vUv - 0.5; d.x *= 1.25;
      f *= 1.0 - staerke * smoothstep(0.32, 0.85, length(d));   // Vignette
      f += (zufall(vUv * 1000.0) - 0.5) / 255.0;        // Korn gegen Streifen im Himmel
      gl_FragColor = vec4(clamp(f, 0.0, 1.0), c.a);
    }`
});
composer.addPass(feinschliff);
function groesse() { renderSkala = Math.min(renderSkala, skalaDeckel()); renderer.setPixelRatio(renderSkala); composer.setPixelRatio(renderSkala); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); bloom.resolution.set(innerWidth / 2, innerHeight / 2); css.setSize(innerWidth, innerHeight); kameraSetzen(); /* sofort neu zeichnen: setSize leert die Leinwand, sonst blitzt ein schwarzes Bild auf */ try { composer.render(); } catch {} }
// Qualitäts-Wache: bricht die Bildrate dauerhaft ein, Render-Skala schrittweise senken (nie unter Bildschirm-Auflösung)
const qualitaet = { bilder: 0, start: performance.now(), langsam: 0 };
function qualitaetsWache() {
  qualitaet.bilder++;
  const dauer = performance.now() - qualitaet.start;
  if (dauer < 2000) return;
  const fps = qualitaet.bilder * 1000 / dauer; qualitaet.bilder = 0; qualitaet.start = performance.now();
  if (!document.hasFocus() || document.hidden || (window.__handy && document.body.classList.contains('blatt-offen'))) return; // gedrosselt gilt nicht als langsam
  qualitaet.langsam = fps < 50 ? qualitaet.langsam + 1 : 0;
  const unten = window.__handy ? 1.25 : 1; // Handy: nur einmal runter, sonst flackert es bei jedem Schritt
  if (window.__handy && qualitaet.schonGesenkt) return;
  if (qualitaet.langsam >= 2 && renderSkala > unten) { renderSkala = Math.max(unten, +(renderSkala - 0.25).toFixed(2)); qualitaet.langsam = 0; qualitaet.schonGesenkt = true; groesse(); console.log('Render-Skala', renderSkala); }
}
addEventListener('resize', groesse);
let letzteGroesse = innerWidth + 'x' + innerHeight;
setInterval(() => { const g = innerWidth + 'x' + innerHeight; if (g !== letzteGroesse) { letzteGroesse = g; groesse(); } }, 500);

const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x3a3326, 1);
szene.add(hemi);
const sonne = new THREE.DirectionalLight(0xfff1dc, 2);
sonne.position.set(-30, 52, 24); sonne.castShadow = SCHATTEN;
sonne.shadow.mapSize.set(4096, 4096);
Object.assign(sonne.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 160 });
sonne.shadow.bias = -0.0004; sonne.shadow.normalBias = 0.02;
szene.add(sonne);
const raumLampen = [], fensterMats = [], laternen = [];

// ================================================================ Bausteine
const matCache = new Map();
function mat(farbe, opt = {}) {
  const k = farbe + JSON.stringify(opt, (k2, v) => (v && v.isTexture ? v.uuid : v));
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: farbe, flatShading: true, roughness: 0.75, metalness: 0.04, ...opt }));
  return matCache.get(k);
}
const leucht = (farbe, s = 1.6) => mat(farbe, { emissive: farbe, emissiveIntensity: s, roughness: 0.3 });
const KANTE = new THREE.LineBasicMaterial({ color: 0x151826, transparent: true, opacity: 0.38 });
function kanten(obj, materialK = KANTE, winkel = 32) {
  obj.traverse(o => {
    if (o.isMesh && !o.userData.ohneKante && o.geometry && !o.userData.hatKante) {
      o.userData.hatKante = true;
      const l = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, winkel), materialK);
      l.raycast = () => {}; o.add(l);
    }
  });
  return obj;
}
function box(w, h, d, m, x = 0, y = 0, z = 0, eltern) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = SCHATTEN;
  if (eltern) eltern.add(o); return o;
}
function zyl(rO, rU, h, seg, m, x = 0, y = 0, z = 0, eltern) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rO, rU, h, seg), m);
  o.position.set(x, y, z); o.castShadow = o.receiveShadow = SCHATTEN;
  if (eltern) eltern.add(o); return o;
}
function holzMat(wx = 1, wy = 1) { const t = TEX.holz.clone(); t.needsUpdate = true; t.repeat.set(wx, wy); return mat(0xffffff, { map: t, roughness: 0.6 }); }
const HOLZ = holzMat(), DUNKEL = 0x2a2f40, METALL = 0x9aa3b8, SCHWARZ = 0x171a24;
const animiert = [];

// Kristall-Gruppe: facettierte Spitzen, leuchtende Adern (helle Kanten glimmen durch Bloom), Lichtfleck am Boden
const glimmer = []; // Emitter fuer Funken
function kristall(farbe, x, z, eltern, gross = 1, mitSockel = true) {
  const g = new THREE.Group();
  const hell = mix(farbe, 0xffffff, 0.55);
  const ader = new THREE.LineBasicMaterial({ color: new THREE.Color(hell).multiplyScalar(1.6) });
  const kmat = new THREE.MeshStandardMaterial({ color: farbe, emissive: farbe, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.15, flatShading: true, transparent: true, opacity: 0.93 });
  const spitzen = [[0, 0, 1.0, 0], [0.32, 0.1, 0.62, 0.45], [-0.3, -0.12, 0.55, -0.5], [0.08, -0.34, 0.48, -0.25], [-0.12, 0.32, 0.42, 0.35]];
  for (const [sx, sz, h, kipp] of spitzen) {
    const s = new THREE.Group();
    const r = 0.17 * gross * (0.6 + h * 0.5);
    const schaft = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.9, h * gross, 6), kmat);
    schaft.position.y = h * gross / 2;
    const spitze = new THREE.Mesh(new THREE.ConeGeometry(r, r * 2.6, 6), kmat);
    spitze.position.y = h * gross + r * 1.3;
    s.add(schaft, spitze);
    for (const m of [schaft, spitze]) { m.userData.ohneKante = true; const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), ader); l.raycast = () => {}; m.add(l); }
    s.position.set(sx * gross, mitSockel ? 0.2 : 0, sz * gross); s.rotation.set(kipp * 0.6, rnd() * 3, -kipp * 0.5);
    g.add(s);
  }
  if (mitSockel) { const sockel = zyl(0.55 * gross, 0.7 * gross, 0.28, 7, mat(0x3a3f55), 0, 0.14, 0, g); kanten(sockel); }
  const fleck = new THREE.Mesh(new THREE.PlaneGeometry(3.2 * gross, 3.2 * gross), new THREE.MeshBasicMaterial({ map: TEX.punkt, color: farbe, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  fleck.rotation.x = -Math.PI / 2; fleck.position.y = 0.03; g.add(fleck);
  g.position.set(x, 0, z); eltern.add(g);
  const phase = rnd() * 6;
  animiert.push(t => { kmat.emissiveIntensity = 0.5 + Math.sin(t * 1.3 + phase) * 0.18; fleck.material.opacity = 0.35 + Math.sin(t * 1.3 + phase) * 0.12; });
  glimmer.push({ obj: g, farbe: new THREE.Color(hell), hoehe: 1.2 * gross, breite: 0.7 * gross });
  return g;
}
function pflanze(x, z, eltern, gross = 1) {
  const g = new THREE.Group();
  zyl(0.3, 0.22, 0.5, 7, mat(0xe8e2d6), 0, 0.25, 0, g);
  zyl(0.31, 0.31, 0.06, 7, mat(0xb9b2a4), 0, 0.5, 0, g);
  const gruen = [0x3fae6a, 0x58c57e, 0x2f8f57, 0x6bd18e];
  for (let i = 0; i < 7; i++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2 + rnd() * 0.12, 0), mat(gruen[i % 4]));
    const w = i * 1.7; b.position.set(Math.sin(w) * 0.2, 0.72 + i * 0.13, Math.cos(w) * 0.2); b.castShadow = SCHATTEN; g.add(b);
  }
  g.scale.setScalar(gross); g.position.set(x, 0, z); eltern.add(kanten(g)); g.userData.dyn = true;
  const ph = rnd() * 6; animiert.push(t => { g.rotation.z = Math.sin(t * 0.8 + ph) * 0.025; });
  return g;
}
function stehlampe(x, z, eltern) {
  const g = new THREE.Group();
  zyl(0.25, 0.28, 0.06, 8, mat(SCHWARZ), 0, 0.03, 0, g);
  zyl(0.03, 0.03, 1.9, 6, mat(METALL, { metalness: 0.6 }), 0, 0.98, 0, g);
  const schirm = zyl(0.22, 0.38, 0.42, 8, mat(0xfff0d8, { emissive: 0xffd9a0, emissiveIntensity: 0.9, side: THREE.DoubleSide }), 0, 1.95, 0, g);
  schirm.userData.ohneKante = true;
  g.position.set(x, 0, z); eltern.add(kanten(g)); laternen.push(schirm.material); return g;
}
function regal(x, z, eltern, dreh = 0) {
  const g = new THREE.Group();
  box(2.2, 2.1, 0.5, HOLZ, 0, 1.05, 0, g);
  box(2.0, 1.9, 0.05, mat(0x5b3d24), 0, 1.05, -0.2, g);
  const farben = [0xe35d5b, 0x4a8fe0, 0xf2b84b, 0x8f7bff, 0x3fae6a, 0xff9a4a, 0xece6d8];
  for (let r = 0; r < 3; r++) {
    box(2.0, 0.05, 0.42, mat(0x7a5232), 0, 0.2 + r * 0.65, 0.02, g);
    let xx = -0.92;
    while (xx < 0.85) { const bw = 0.09 + rnd() * 0.08, bh = 0.36 + rnd() * 0.18; const b = box(bw, bh, 0.32, mat(farben[Math.floor(rnd() * farben.length)]), xx + bw / 2, 0.22 + r * 0.65 + bh / 2, 0.04, g); if (rnd() < .12) b.rotation.z = 0.25; xx += bw + 0.015; }
  }
  g.position.set(x, 0, z); g.rotation.y = dreh; eltern.add(kanten(g)); return g;
}
function becher(farbe = 0xf4f1ea) {
  const g = new THREE.Group();
  zyl(0.07, 0.06, 0.13, 8, mat(farbe), 0, 0.065, 0, g);
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 4, 8), mat(farbe)); h.position.set(0.075, 0.07, 0); g.add(h);
  return g;
}

// Arbeitsplatz: Tisch mit Schublade, Monitor mit laufendem Code, Tastatur, Maus, Becher, Kleinkram, Buerostuhl
function tisch(x, z, farbe, eltern, gross = false) {
  const g = new THREE.Group();
  const w = gross ? 3.0 : 2.2, d = gross ? 1.35 : 1.1;
  box(w, 0.09, d, HOLZ, 0, 0.78, 0, g);
  box(w - 0.06, 0.03, d - 0.06, mat(0x8a5c36), 0, 0.72, 0, g);
  box(0.07, 0.72, d - 0.15, mat(DUNKEL), -(w / 2 - 0.12), 0.36, 0, g);
  const sch = box(0.5, 0.62, d - 0.2, mat(0xd8d3c8), w / 2 - 0.35, 0.38, 0, g);
  for (let i = 0; i < 2; i++) box(0.16, 0.025, 0.02, mat(METALL), w / 2 - 0.35, 0.55 - i * 0.28, d / 2 - 0.09, g);
  box(w - 0.2, 0.36, 0.04, mat(DUNKEL), 0, 0.5, -d / 2 + 0.1, g);
  // Monitor
  const mz = -d / 2 + 0.26, mw = gross ? 1.5 : 1.1;
  box(0.34, 0.03, 0.22, mat(SCHWARZ), 0, 0.84, mz, g);
  box(0.07, 0.36, 0.05, mat(SCHWARZ), 0, 1.0, mz - 0.04, g);
  box(mw, 0.7, 0.06, mat(0x1b1f2c), 0, 1.45, mz, g);
  const tex = CODE.clone(); tex.needsUpdate = true; tex.repeat.set(1, 0.6); tex.offset.y = rnd();
  const bildMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.0, roughness: 0.35 });
  const bild = new THREE.Mesh(new THREE.PlaneGeometry(mw - 0.1, 0.6), bildMat);
  bild.position.set(0, 1.45, mz + 0.032); bild.userData.ohneKante = true; g.add(bild);
  // Tastatur mit Tasten
  const tast = box(0.62, 0.03, 0.2, mat(0x2d3142), 0.02, 0.84, 0.12, g);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 10; c++) box(0.045, 0.015, 0.04, mat(0xd5d9e3), -0.25 + c * 0.055, 0.862, 0.06 + r * 0.055, g).userData.ohneKante = true;
  box(0.07, 0.03, 0.11, mat(0xd5d9e3), 0.48, 0.84, 0.14, g);
  const b = becher([0xf4f1ea, farbe, 0x3b4260][Math.floor(rnd() * 3)]); b.position.set(-(w / 2 - 0.35), 0.825, 0.1); g.add(b);
  const was = rnd();
  if (was < 0.33) { const p = new THREE.Group(); zyl(0.07, 0.06, 0.12, 6, mat(0xe8e2d6), 0, 0.06, 0, p); const k = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 0), mat(0x58c57e)); k.position.y = 0.2; p.add(k); p.position.set(w / 2 - 0.25, 0.825, -d / 2 + 0.22); g.add(p); }
  else if (was < 0.66) { for (let i = 0; i < 3; i++) { const bl = box(0.3, 0.012, 0.4, mat(0xf7f5ef), w / 2 - 0.4, 0.835 + i * 0.013, -0.05, g); bl.rotation.y = rnd() * 0.3 - 0.15; bl.userData.ohneKante = true; } }
  else { const l = new THREE.Group(); zyl(0.08, 0.09, 0.03, 8, mat(SCHWARZ), 0, 0.015, 0, l); box(0.025, 0.32, 0.025, mat(SCHWARZ), 0, 0.17, 0, l).rotation.z = 0.25; const kopf = zyl(0.05, 0.09, 0.1, 8, mat(0xfff0d8, { emissive: 0xffd9a0, emissiveIntensity: 0.6 }), 0.1, 0.33, 0, l); kopf.rotation.z = -0.9; laternen.push(kopf.material); l.position.set(w / 2 - 0.25, 0.825, -d / 2 + 0.25); g.add(l); }
  // Stuhl
  const stuhl = new THREE.Group();
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const s = box(0.34, 0.04, 0.05, mat(SCHWARZ), Math.cos(a) * 0.17, 0.06, Math.sin(a) * 0.17, stuhl); s.rotation.y = -a; }
  zyl(0.035, 0.035, 0.38, 6, mat(METALL, { metalness: 0.6 }), 0, 0.26, 0, stuhl);
  box(0.6, 0.09, 0.56, mat(0x343a50), 0, 0.48, 0, stuhl);
  box(0.58, 0.62, 0.08, mat(0x343a50), 0, 0.86, 0.29, stuhl).rotation.x = 0.12;
  for (const sx of [-1, 1]) { box(0.05, 0.2, 0.05, mat(SCHWARZ), sx * 0.3, 0.6, 0.0, stuhl); box(0.07, 0.03, 0.3, mat(SCHWARZ), sx * 0.3, 0.71, 0.0, stuhl); }
  stuhl.position.set(0, 0, d / 2 + 0.42);
  g.add(stuhl);
  g.position.set(x, 0, z);
  eltern.add(kanten(g));
  return { gruppe: g, bild: bildMat, tex, sitz: new THREE.Vector3(x, 0, z + d / 2 + 0.42), blick: Math.PI, monitor: new THREE.Vector3(x, 1.5, z + mz) };
}

// ================================================================ Insel und Himmel
const himmelCanvas = document.createElement('canvas'); himmelCanvas.width = 4; himmelCanvas.height = 512;
const himmelTex = new THREE.CanvasTexture(himmelCanvas); himmelTex.colorSpace = THREE.SRGBColorSpace;
szene.background = himmelTex;
let nacht = -1;
function tageszeit() {
  const n = nachtAnteil();
  if (Math.abs(n - nacht) < 0.005) return;
  nacht = n;
  const [oben, mitte, unten] = himmelFarben(n);
  const g = himmelCanvas.getContext('2d'); const v = g.createLinearGradient(0, 0, 0, 512);
  v.addColorStop(0, hex(oben)); v.addColorStop(0.62, hex(mitte)); v.addColorStop(1, hex(unten));
  g.fillStyle = v; g.fillRect(0, 0, 4, 512); himmelTex.needsUpdate = true;
  szene.fog = new THREE.Fog(mitte, 170, 340);
  hemi.intensity = lerp(1.25, 0.5, n); hemi.color.setHex(mix(0xdfe8ff, 0x6a78c8, n)); hemi.groundColor.setHex(mix(0x4a3d2a, 0x141020, n));
  sonne.intensity = n < .5 ? lerp(2.4, 1.3, n * 2) : lerp(1.3, 0.8, (n - .5) * 2);
  sonne.color.setHex(n < .5 ? mix(0xfff1dc, 0xffa064, n * 2) : mix(0xffa064, 0x8aa2ff, (n - .5) * 2));
  sonne.position.set(n > .5 ? 34 : -30, n > .5 ? 60 : lerp(52, 26, n * 2), 24);
  schattenNeu();
  raumLampen.forEach((l, i) => { l.intensity = lerp(3, 26, Math.min(1, n * 1.4)) * (codexLeer() && RAEUME[i].key === 'codex' ? 0.22 : 1); });
  for (const m of fensterMats) { m.emissiveIntensity = lerp(0.05, 0.9, n); }
  for (const m of laternen) m.emissiveIntensity = lerp(0.4, 2.4, n);
  bloom.strength = lerp(0.42, 0.75, n);
  renderer.toneMappingExposure = lerp(1.0, 1.15, n);
  sterne.material.opacity = Math.max(0, (n - .35) * 1.5);
}
// Sterne
const sternGeo = new THREE.BufferGeometry(); const sp = new Float32Array(900 * 3);
for (let i = 0; i < 900; i++) { const a = rnd() * Math.PI * 2, r = 80 + rnd() * 110; sp[i * 3] = Math.cos(a) * r; sp[i * 3 + 1] = -60 + rnd() * 140; sp[i * 3 + 2] = Math.sin(a) * r - 40; }
sternGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
const sterne = new THREE.Points(sternGeo, new THREE.PointsMaterial({ map: TEX.punkt, color: 0xcfd8ff, size: 0.55, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
szene.add(sterne);

function zackig(geo, staerke, nurSeiten = false) {
  const p = geo.attributes.position, v = new THREE.Vector3(); const merk = new Map();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const k = v.toArray().map(n => n.toFixed(3)).join();
    if (!merk.has(k)) merk.set(k, [(rnd() - .5) * staerke, (rnd() - .5) * staerke * (nurSeiten ? 0 : 1), (rnd() - .5) * staerke]);
    const [a, b, c] = merk.get(k); p.setXYZ(i, v.x + a, v.y + b, v.z + c);
  }
  geo.computeVertexNormals(); return geo;
}
function baueInsel() {
  const insel = new THREE.Group(); szene.add(insel);
  const gtex = TEX.gras; gtex.repeat.set(14, 14);
  const oben = new THREE.Mesh(zackig(new THREE.CylinderGeometry(35, 33, 1.6, 15, 1), 1.2, true), mat(0xffffff, { map: gtex, roughness: 0.95 }));
  oben.scale.z = 0.94; oben.position.y = -1.6; oben.receiveShadow = true; insel.add(oben);
  const erde = new THREE.Mesh(zackig(new THREE.CylinderGeometry(33, 23, 5, 15, 2), 2.2), mat(0x6b4a33));
  erde.scale.z = 0.94; erde.position.y = -4.6; insel.add(kanten(erde, KANTE, 20));
  const ft = TEX.fels; ft.repeat.set(6, 3);
  const fels = new THREE.Mesh(zackig(new THREE.CylinderGeometry(23, 3, 24, 15, 4), 4), mat(0xc9b8ff, { map: ft, roughness: 0.6 }));
  fels.scale.z = 0.94; fels.position.y = -19; insel.add(kanten(fels, KANTE, 20));
  // Kristalle wachsen aus dem Fels, Adern leuchten
  const farben = [0x9b7bff, 0x3fe0ff, 0xff5fa2, 0x9b7bff, 0x2fe0b5];
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2, y = -8 - rnd() * 17, r = lerp(22, 5, (-y - 7) / 22);
    const k = kristall(farben[i % farben.length], Math.cos(a) * r, Math.sin(a) * r * 0.94, insel, 2.0 + rnd() * 2.6, false);
    k.position.y = y; k.rotation.set(Math.sin(a) * 1.2, rnd() * 3, -Math.cos(a) * 1.2 + Math.PI * (rnd() < .3 ? 1 : 0));
  }
  // Licht von unten: Kristall-Schein auf dem Fels
  for (const [x, y, z, f, st] of [[20, -10, 22, 0x9b7bff, 900], [-8, -16, 20, 0x3fe0ff, 600], [22, -18, -4, 0xff5fa2, 500]]) { const l = new THREE.PointLight(f, st, 45, 1.6); l.position.set(x, y, z); insel.add(l); }
  // Leuchtende Adern als Linien ueber den Fels
  const aderMat = new THREE.LineBasicMaterial({ color: new THREE.Color(0xb39bff).multiplyScalar(1.8), transparent: true, opacity: 0.85 });
  for (let i = 0; i < 14; i++) {
    const a0 = rnd() * Math.PI * 2, pts = [];
    for (let s = 0; s < 9; s++) { const y = -7 - s * 2.6, r = lerp(22.6, 4.2, (-y - 7) / 23) + 0.3, a = a0 + Math.sin(s * 1.3 + i) * 0.12; pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r * 0.94)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.CatmullRomCurve3(pts).getPoints(40)), aderMat); insel.add(l);
  }
  animiert.push(t => { aderMat.opacity = 0.55 + Math.sin(t * 1.1) * 0.3; });
  // Kleine schwebende Brocken
  for (let i = 0; i < 7; i++) {
    const b = new THREE.Group();
    const s = new THREE.Mesh(zackig(new THREE.DodecahedronGeometry(1.2 + rnd() * 1.6, 0), 0.6), mat(0xc9b8ff, { map: ft, roughness: 0.6 })); b.add(kanten(s, KANTE, 20));
    kristall(farben[i % 5], 0, 0, b, 0.7, false).position.y = 0.6;
    const a = rnd() * Math.PI * 2, r = 37 + rnd() * 9; b.position.set(Math.cos(a) * r, -6 - rnd() * 14, Math.sin(a) * r * 0.9); szene.add(b); b.userData.dyn = true;
    const ph = rnd() * 6, y0 = b.position.y; animiert.push(t => { b.position.y = y0 + Math.sin(t * 0.5 + ph) * 0.8; b.rotation.y = t * 0.05 + ph; });
  }
  // Baeume, Bueschel, Steine auf der Wiese (nicht auf dem Haus)
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2, r = 22 + rnd() * 11.5, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.94;
    if (Math.abs(x) < HB / 2 + 2 && Math.abs(z) < HT / 2 + 2) continue;
    if (Math.abs(x) < 3.4 && z > 0) continue; // Weg zum Eingang frei
    const g = new THREE.Group();
    const art = rnd();
    if (art < .45) { zyl(0.22, 0.32, 1.3, 6, mat(0x5a3d29), 0, 0.65, 0, g); const gr = [0x2f8f57, 0x3fae6a, 0x267a4a][i % 3]; for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(1.4 - k * .33, 1.5, 7), mat(gr)); c.position.y = 1.6 + k * .8; c.castShadow = SCHATTEN; g.add(c); } }
    else if (art < .75) { zyl(0.2, 0.28, 1.2, 6, mat(0x6a4630), 0, 0.6, 0, g); for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + rnd() * .5, 0), mat([0x58c57e, 0x6bd18e, 0x3fae6a][k % 3])); c.position.set(rnd() - .5, 1.9 + rnd() * .8, rnd() - .5); c.castShadow = SCHATTEN; g.add(c); } }
    else if (art < .92) { for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45 + rnd() * .3, 0), mat([0x4aa56a, 0x5fbf7c][k % 2])); c.position.set(rnd() - .5, 0.35, rnd() - .5); g.add(c); } }
    else { const s = new THREE.Mesh(zackig(new THREE.DodecahedronGeometry(0.6 + rnd() * .5, 0), .2), mat(0x8a90a8)); s.position.y = 0.3; g.add(s); }
    g.scale.setScalar(0.8 + rnd() * 0.7); g.rotation.y = rnd() * 6; g.position.set(x, -0.8, z); szene.add(kanten(g, KANTE, 30));
    // Bäume stehen still: so werden sie mit dem Haus zu wenigen Zeichenaufrufen verschmolzen (vorher je Baum 10 und mehr)
  }
  // Weg zum Eingang mit Laternen
  for (let i = 0; i < 6; i++) { const st = box(2.4 + rnd() * .4, 0.12, 1.1, mat(mix(0xb8b2a6, 0x8f8a80, rnd())), (rnd() - .5) * .3, -0.78, HT / 2 + 1.2 + i * 1.35); st.rotation.y = (rnd() - .5) * .15; kanten(st); }
  for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) {
    const l = new THREE.Group(); zyl(0.06, 0.08, 2.4, 6, mat(SCHWARZ), 0, 1.2, 0, l); box(0.34, 0.06, 0.34, mat(SCHWARZ), 0, 2.45, 0, l);
    const kopf = box(0.26, 0.34, 0.26, mat(0xfff0c8, { emissive: 0xffc878, emissiveIntensity: 1 }), 0, 2.25, 0, l); kopf.userData.ohneKante = true; laternen.push(kopf.material);
    l.position.set(sx * 2.3, -0.8, HT / 2 + 2 + i * 4); szene.add(kanten(l));
  }
}

// ================================================================ Haus und Raeume
const raumObjekte = {};
const klickbar = [];
const adernSegmente = [];
function schild(r) {
  const el = document.createElement('div'); el.className = 'schild';
  const f = document.createElement('i'); f.className = 'farbe'; f.style.background = hex(r.farbe); f.style.boxShadow = `0 0 10px ${hex(r.farbe)}`;
  const n = document.createElement('b'); n.textContent = r.name;
  const s = document.createElement('span');
  el.append(f, n, s);
  return { obj: new CSS2DObject(el), el, unterEl: s };
}
function wand(g, w, h, x, z, dreh, farbe, mitAder, fenster) {
  const teil = new THREE.Group();
  const pt = TEX.putz.clone(); pt.needsUpdate = true; pt.repeat.set(w / 4, h / 4);
  box(w, h, 0.24, mat(0xffffff, { map: pt }), 0, h / 2, 0, teil);
  box(w, 0.16, 0.06, mat(0xbfbab0), 0, 0.08, 0.14, teil); // Sockelleiste
  box(w + 0.04, 0.08, 0.34, mat(0x5a6178), 0, h + 0.04, 0, teil); // Kappe
  if (fenster) {
    const fw = w - 1.2, fh = Math.min(1.1, h - 1.0);
    const glas = mat(0xa9d8ff, { transparent: true, opacity: 0.55, emissive: 0xffc98a, emissiveIntensity: 0.05, roughness: 0.05, metalness: 0.2 });
    fensterMats.push(glas);
    const gl = box(fw, fh, 0.05, glas, 0, h - fh / 2 - 0.35, 0.1, teil); gl.userData.ohneKante = true; gl.castShadow = false;
    for (let i = 0; i <= 4; i++) box(0.06, fh + 0.06, 0.08, mat(0x4a5068), -fw / 2 + i * fw / 4, h - fh / 2 - 0.35, 0.12, teil);
    box(fw + 0.06, 0.06, 0.1, mat(0x4a5068), 0, h - 0.35 + 0.03, 0.12, teil); box(fw + 0.06, 0.08, 0.16, mat(0x4a5068), 0, h - fh - 0.35, 0.14, teil);
  }
  if (mitAder) {
    // Leuchtende Kristall-Ader auf der Kappe: Lauflicht in Abteilungsfarbe
    const n = 10;
    for (let i = 0; i < n; i++) {
      const m = new THREE.MeshStandardMaterial({ color: farbe, emissive: farbe, emissiveIntensity: 0.6, flatShading: true });
      const s = box(w / n - 0.06, 0.05, 0.08, m, -w / 2 + (i + 0.5) * w / n, h + 0.1, 0.05, teil); s.userData.ohneKante = true; s.castShadow = false;
      adernSegmente.push({ m, i, phase: hash(String(farbe)) % 10 });
    }
  }
  teil.position.set(x, 0, z); teil.rotation.y = dreh; g.add(kanten(teil)); return teil;
}

function baueRaum(r) {
  const g = new THREE.Group(); const m = raumMitte(r); g.position.copy(m); szene.add(g);
  const o = { gruppe: g, slots: [], steh: [], kopf: null, mitte: m, partikelQuellen: [] };
  // Boden
  const bt = TEX[r.boden].clone(); bt.needsUpdate = true; bt.repeat.set(r.boden === 'fliesen' ? 3 : r.boden === 'teppich' ? 5 : 2.5, r.boden === 'fliesen' ? 2.5 : r.boden === 'teppich' ? 4 : 2);
  const boden = box(RW, 0.12, RT, mat(r.boden === 'teppich' ? 0x9fb3e0 : 0xffffff, { map: bt, roughness: 0.82 }), 0, -0.06, 0, g);
  boden.receiveShadow = true; boden.userData.raum = r.key; boden.userData.ohneKante = true; klickbar.push(boden);
  // Waende: hinten und links hoch (aussen mit Fenstern), vorne niedrig mit Tuer, rechts niedrig
  const aussenHinten = r.gz === 0, aussenLinks = r.gx === 0;
  wand(g, RW, aussenHinten ? 2.6 : r.key === 'clips' ? 3.05 : 1.5, 0, -RT / 2, 0, r.farbe, true, aussenHinten);
  wand(g, RT, aussenLinks ? 2.6 : 1.5, -RW / 2, 0, Math.PI / 2, r.farbe, true, aussenLinks);
  wand(g, RW / 2 - 1.1, 0.6, -(RW / 4 + 0.55), RT / 2, 0, r.farbe, false, false);
  wand(g, RW / 2 - 1.1, 0.6, (RW / 4 + 0.55), RT / 2, 0, r.farbe, false, false);
  wand(g, RT, 0.6, RW / 2, 0, Math.PI / 2, r.farbe, false, false);
  // Licht im Raum (warm, nachts staerker)
  const lampe = new THREE.PointLight(mix(0xffd2a0, r.farbe, 0.18), 8, 15, 1.6); lampe.position.set(0, 3.6, 0.5); g.add(lampe); raumLampen.push(lampe);

  if (r.spezial === 'meeting') {
    const t = new THREE.Group();
    zyl(2.5, 2.5, 0.12, 16, HOLZ, 0, 0.82, 0, t); zyl(2.55, 2.55, 0.05, 16, mat(0x6b4529), 0, 0.75, 0, t);
    zyl(0.35, 0.7, 0.74, 8, mat(DUNKEL), 0, 0.37, 0, t);
    g.add(kanten(t));
    // Holo-Kristall in der Mitte mit kreisenden Splittern und Lichtsaeule
    const holo = kristall(r.farbe, 0, 0, g, 0.8, false); holo.position.y = 0.88; holo.userData.dyn = true;
    const saeule = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 3.2, 12, 1, true), new THREE.MeshBasicMaterial({ color: r.farbe, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    saeule.position.y = 2.5; g.add(saeule);
    const splitter = [];
    for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), leucht(mix(r.farbe, 0xffffff, .4), 2.2)); s.scale.y = 1.8; g.add(s); splitter.push(s); s.userData.dyn = true; }
    animiert.push(tt => { holo.rotation.y = tt * 0.4; splitter.forEach((s, i) => { const a = tt * 0.8 + i * Math.PI / 3; s.position.set(Math.cos(a) * 1.1, 2.2 + Math.sin(tt * 2 + i) * 0.18, Math.sin(a) * 1.1); s.rotation.y = tt * 2; }); saeule.material.opacity = (meeting ? 0.22 : 0.1) + Math.sin(tt * 2) * 0.03; });
    o.holo = holo;
    for (let i = 0; i < 10; i++) {
      const w = i / 10 * Math.PI * 2, x = Math.cos(w) * 3.35, z = Math.sin(w) * 3.35;
      const st = new THREE.Group();
      for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; box(0.3, 0.04, 0.05, mat(SCHWARZ), Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15, st).rotation.y = -a; }
      zyl(0.035, 0.035, 0.38, 6, mat(METALL), 0, 0.26, 0, st); box(0.58, 0.09, 0.54, mat(0x343a50), 0, 0.48, 0, st);
      box(0.56, 0.6, 0.08, mat(0x343a50), 0, 0.84, 0.28, st);
      st.position.set(x, 0, z); st.rotation.y = Math.atan2(-x, -z) + Math.PI; g.add(kanten(st));
      o.slots.push({ pos: new THREE.Vector3(x, 0, z), blick: Math.atan2(-x, -z), sitzt: true });
    }
    // Wandbildschirm
    box(4.2, 2.0, 0.1, mat(0x1b1f2b), 0, 1.65, -RT / 2 + 0.25, g);
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 1.8), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: wandTafel(), emissiveIntensity: 0.9 }));
    sc.position.set(0, 1.65, -RT / 2 + 0.31); g.add(sc);
    pflanze(-5.1, -4.1, g, 1.3); pflanze(5.1, -4.1, g, 1.3); stehlampe(-5.2, 4.2, g); stehlampe(5.2, 4.2, g);
  } else if (r.spezial === 'empfang') {
    const th = new THREE.Group();
    box(5.2, 1.05, 0.9, mat(0xece6da), 0, 0.53, 0, th);
    box(5.4, 0.1, 1.15, mat(0x2a2f40), 0, 1.1, 0.05, th);
    const streifen = box(5.2, 0.08, 0.04, leucht(r.farbe, 1.4), 0, 0.9, 0.47, th); streifen.userData.ohneKante = true;
    zyl(0.14, 0.2, 0.1, 8, mat(0xffc845, { metalness: 0.8, roughness: 0.25 }), 1.7, 1.2, 0.05, th);
    const bl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffd76a, { metalness: 0.8, roughness: 0.2 })); bl.position.set(1.7, 1.25, 0.05); th.add(bl);
    th.position.set(0, 0, -1.8); g.add(kanten(th));
    const tp = box(3.0, 0.02, 6.2, mat(0xffffff, { map: teppichMuster(0xc93d4e) }), 0, 0.012, 1.7, g); tp.userData.ohneKante = true; tp.receiveShadow = true;
    // Grosser Warn-Kristall schwebt ueber der Theke, leuchtet wenn jemand wartet
    const warn = kristall(r.farbe, 0, -1.8, g, 0.6, false); warn.position.y = 2.4; o.warn = warn; warn.userData.dyn = true;
    animiert.push(tt => { warn.rotation.y = tt * 0.7; warn.position.y = 2.4 + Math.sin(tt * 1.6) * 0.12; });
    for (let i = 0; i < 6; i++) o.slots.push({ pos: new THREE.Vector3(-2.5 + i * 1.0, 0, -0.2 + (i % 2) * 0.7), blick: Math.PI, sitzt: false });
    o.alarm = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.85, 40), new THREE.MeshBasicMaterial({ color: r.farbe, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    o.alarm.rotation.x = -Math.PI / 2; o.alarm.position.set(0, 0.04, 0.3); g.add(o.alarm); o.alarm.userData.dyn = true;
    const bank = new THREE.Group(); box(2.6, 0.1, 0.6, HOLZ, 0, 0.45, 0, bank); for (const sx of [-1, 1]) box(0.08, 0.45, 0.5, mat(SCHWARZ), sx * 1.2, 0.22, 0, bank); bank.position.set(-4.4, 0, 2.2); bank.rotation.y = Math.PI / 2; g.add(kanten(bank));
    pflanze(-5.1, -4.1, g, 1.4); pflanze(5.1, -4.1, g, 1.2); pflanze(5.1, 4.1, g, 1.1); stehlampe(4.4, 2.4, g);
  } else if (r.spezial === 'lounge') {
    const sofa = (x, z, dreh, farbe) => {
      const s = new THREE.Group();
      box(3.4, 0.4, 1.1, mat(farbe), 0, 0.3, 0, s);
      for (let i = 0; i < 3; i++) box(1.08, 0.14, 0.95, mat(mix(farbe, 0xffffff, .12)), -1.12 + i * 1.12, 0.56, 0.04, s);
      box(3.4, 0.75, 0.3, mat(mix(farbe, 0x000000, .15)), 0, 0.72, -0.45, s);
      for (let i = 0; i < 3; i++) box(1.0, 0.5, 0.16, mat(mix(farbe, 0xffffff, .08)), -1.12 + i * 1.12, 0.85, -0.25, s).rotation.x = -0.15;
      for (const sx of [-1, 1]) box(0.3, 0.62, 1.1, mat(mix(farbe, 0x000000, .15)), sx * 1.75, 0.45, 0, s);
      s.position.set(x, 0, z); s.rotation.y = dreh; g.add(kanten(s));
      for (let i = 0; i < 3; i++) { const p = new THREE.Vector3(-1.12 + i * 1.12, 0, 0.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), dreh).add(new THREE.Vector3(x, 0, z)); o.slots.push({ pos: p, blick: dreh, sitzt: true, sofa: true }); }
    };
    sofa(-1.2, -2.9, 0, 0x6d5bd0); sofa(-1.2, 2.9, Math.PI, 0x5b8bd0);
    const tp = box(5.2, 0.02, 3.4, mat(0xffffff, { map: teppichMuster(0x6d5bd0) }), -1.2, 0.012, 0, g); tp.userData.ohneKante = true;
    const ct = new THREE.Group(); zyl(0.95, 0.95, 0.08, 12, HOLZ, 0, 0.48, 0, ct); zyl(0.1, 0.18, 0.46, 6, mat(DUNKEL), 0, 0.23, 0, ct); g.add(kanten(ct)); ct.position.set(-1.2, 0, 0);
    for (let i = 0; i < 3; i++) { const b = becher(); b.position.set(-1.5 + i * 0.35, 0.52, -0.2 + (i % 2) * 0.3); ct.add(b); }
    // Kaffeemaschine mit Dampf
    const km = new THREE.Group(); box(1.0, 1.5, 0.75, mat(0x2b2f3c), 0, 0.75, 0, km); box(0.6, 0.35, 0.1, mat(0x14161f), 0, 0.75, 0.38, km);
    const lamp = box(0.22, 0.08, 0.02, leucht(0xff9a4a, 2.6), 0.25, 1.25, 0.38, km); lamp.userData.ohneKante = true;
    km.position.set(4.6, 0, -3.9); g.add(kanten(km)); o.kaffee = { pos: new THREE.Vector3(4.6, 0, -2.85), blick: Math.PI, sitzt: false }; o.partikelQuellen.push({ pos: new THREE.Vector3(4.6, 1.6, -3.7), art: 'dampf' });
    // Snackautomat
    const sa = new THREE.Group(); box(1.1, 2.1, 0.8, mat(0xd94b5f), 0, 1.05, 0, sa);
    const fen = box(0.8, 1.3, 0.04, mat(0x9fd4ff, { emissive: 0x9fd4ff, emissiveIntensity: 0.6, transparent: true, opacity: 0.8 }), -0.08, 1.25, 0.41, sa); fen.userData.ohneKante = true;
    for (let r2 = 0; r2 < 4; r2++) for (let c = 0; c < 3; c++) box(0.16, 0.18, 0.1, mat([0xffc845, 0x3fae6a, 0x8f7bff, 0xff8f3d][(r2 + c) % 4]), -0.32 + c * 0.24, 0.75 + r2 * 0.3, 0.3, sa);
    sa.position.set(3.2, 0, -4.1); g.add(kanten(sa));
    for (let i = 0; i < 3; i++) o.slots.push({ pos: new THREE.Vector3(3.6 + (i % 2) * 0.9, 0, -1.2 + i * 1.5), blick: -Math.PI / 2, sitzt: false });
    pflanze(5.1, 4.1, g, 1.5); stehlampe(-5.2, 4.2, g); regal(-5.5, -0.5, g, Math.PI / 2);
  } else {
    // Arbeitsraum: Teamleitung hinten (schaut in den Raum), 4 Plaetze, Teppich, Deko je Abteilung
    const kopf = tisch(0, -3.15, r.farbe, g, true); kopf.gruppe.rotation.y = Math.PI;
    o.kopf = { pos: new THREE.Vector3(0, 0, -3.15 - 1.1), blick: 0, sitzt: true, bild: kopf.bild, tex: kopf.tex, monitor: new THREE.Vector3(0, 1.5, -3.15 + 0.4) };
    for (const z of [-0.2, 2.6]) for (const x of [-3.0, 3.0]) { const t = tisch(x, z, r.farbe, g); o.slots.push({ pos: t.sitz, blick: t.blick, sitzt: true, bild: t.bild, tex: t.tex, monitor: t.monitor }); }
    for (let i = 0; i < 6; i++) o.steh.push({ pos: new THREE.Vector3([-4.6, -3.2, 3.2, 4.6, -1.8, 1.8][i], 0, 4.35), blick: Math.PI, sitzt: false });
    const tp = box(9.4, 0.02, 5.6, mat(0xffffff, { map: teppichMuster(r.farbe) }), 0, 0.012, 1.25, g); tp.userData.ohneKante = true; tp.receiveShadow = true;
    deko(r, g, o);
    kristall(r.farbe, 5.0, 1.2, g, 1.15);
    pflanze(-5.2, 4.25, g, 1.2); stehlampe(5.25, 4.25, g);
    if (r.key === 'clips') { o.tuer = new THREE.Vector3(0, 0, RT / 2 - 0.4); }
    // Wandbild in Abteilungsfarbe
    if (r.key !== 'clips') { box(1.7, 1.05, 0.06, mat(0x2b3142), -3.3, 1.9, -RT / 2 + 0.16, g);
    const bild = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.85), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: posterTex(r), emissiveIntensity: 0.75 })); bild.position.set(-3.3, 1.9, -RT / 2 + 0.2); g.add(bild); }
  }
  o.tuer = new THREE.Vector3(0, 0, RT / 2 - 0.4);
  const s = schild(r); s.obj.position.set(0, 3.6, -RT / 2 + 0.2);
  s.el.addEventListener('click', e => { e.stopPropagation(); Ton.klick(); zeigeRaum(r.key); });
  g.add(s.obj); o.schild = s;
  raumObjekte[r.key] = o;
}
function posterTex(r) {
  return leinwand(256, 144, (g, w, h) => {
    const f = new THREE.Color(r.farbe);
    const v = g.createLinearGradient(0, 0, w, h); v.addColorStop(0, '#' + f.clone().multiplyScalar(.35).getHexString()); v.addColorStop(1, '#' + f.clone().multiplyScalar(.9).getHexString());
    g.fillStyle = v; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(w / 2, 20); g.lineTo(w / 2 + 36, h / 2); g.lineTo(w / 2, h - 20); g.lineTo(w / 2 - 36, h / 2); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(w / 2 - 36, h / 2); g.lineTo(w / 2 + 36, h / 2); g.moveTo(w / 2, 20); g.lineTo(w / 2, h - 20); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.font = 'bold 15px Segoe UI'; g.fillText(r.name.toUpperCase(), 12, h - 12);
  }, false);
}
function wandTafel() {
  return leinwand(512, 230, (g, w, h) => {
    g.fillStyle = '#0d1222'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b9a6ff'; g.font = 'bold 22px Segoe UI'; g.fillText('TAGES-BESPRECHUNG', 22, 38);
    const sp = [['ERLEDIGT', '#3ee08f'], ['JETZT', '#5aa9ff'], ['BLOCKER', '#ff5d6c']];
    sp.forEach(([t, f], i) => { const x = 22 + i * 164; g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x, 56, 150, 156); g.fillStyle = f; g.font = 'bold 14px Segoe UI'; g.fillText(t, x + 10, 78); for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 10, 92 + k * 28, 90 + rnd() * 40, 18); g.fillStyle = f; g.fillRect(x + 10, 92 + k * 28, 4, 18); } });
  }, false);
}
let krummBau = null; const HOCH = innerWidth < innerHeight, FI = HOCH ? [41, 36] : [50, -13];
function deko(r, g, o) {
  if (r.key === 'clips') { krummBau.studio(g, RT); return; }
  if (r.key === 'clips') {
    const s = new THREE.Group();
    for (let i = 0; i < 3; i++) { const b = box(0.05, 1.7, 0.05, mat(SCHWARZ), Math.cos(i * 2.1) * 0.28, 0.8, Math.sin(i * 2.1) * 0.28, s); b.rotation.z = Math.cos(i * 2.1) * 0.2; b.rotation.x = -Math.sin(i * 2.1) * 0.2; }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.07, 6, 24), leucht(0xfff3e0, 2.4)); ring.position.y = 2.0; ring.userData.ohneKante = true; s.add(ring);
    box(0.32, 0.24, 0.36, mat(0x1b1e29), 0, 2.0, 0.08, s); zyl(0.08, 0.1, 0.16, 8, mat(0x0d0f16), 0, 2.0, 0.32, s).rotation.x = Math.PI / 2;
    s.position.set(4.4, 0, -3.5); s.rotation.y = -0.6; g.add(kanten(s));
    // Hochkant-Bildschirm mit Clip-Vorschau
    box(0.95, 1.65, 0.08, mat(0x1b1f2b), -4.7, 1.45, -RT / 2 + 0.25, g);
    const v = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.5), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: leinwand(90, 160, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ff5fa2'); gr.addColorStop(1, '#5b2fd0'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.fillRect(10, h - 34, w - 20, 8); c.fillRect(10, h - 22, w - 40, 6); c.beginPath(); c.moveTo(38, 66); c.lineTo(58, 80); c.lineTo(38, 94); c.fill(); }, false), emissiveIntensity: 0.9 }));
    v.position.set(-4.7, 1.45, -RT / 2 + 0.3); g.add(v);
  } else if (r.key === 'spiel') {
    for (let i = 0; i < 2; i++) {
      const a = new THREE.Group();
      box(1.0, 1.95, 0.9, mat(i ? 0x4a2f8a : 0x2d2360), 0, 0.98, 0, a);
      box(1.06, 0.3, 0.96, mat(0x9b7bff, { emissive: 0x9b7bff, emissiveIntensity: 0.7 }), 0, 1.9, 0, a);
      const sch = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.6), new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: leinwand(80, 64, (c, w, h) => { c.fillStyle = '#120a2a'; c.fillRect(0, 0, w, h); for (let k = 0; k < 12; k++) { c.fillStyle = ['#ff5fa2', '#3fe0ff', '#ffc23d'][k % 3]; c.fillRect(rnd() * w, rnd() * h, 6, 6); } c.fillStyle = '#9b7bff'; c.fillRect(30, 50, 20, 6); }, false), emissiveIntensity: 1.2 }));
      sch.position.set(0, 1.42, 0.46); sch.rotation.x = -0.15; a.add(sch);
      box(0.92, 0.1, 0.42, mat(0x3c2f6b), 0, 1.03, 0.6, a);
      for (let k = 0; k < 3; k++) zyl(0.04, 0.04, 0.05, 8, mat([0xff5fa2, 0x3fe0ff, 0xffc23d][k]), -0.2 + k * 0.15, 1.1, 0.65, a);
      a.position.set(-4.6 + i * 1.2, 0, -3.95); g.add(kanten(a));
    }
    const sitzsack = new THREE.Mesh(zackig(new THREE.IcosahedronGeometry(0.6, 1), 0.08), mat(0xff8f3d)); sitzsack.scale.set(1, 0.6, 1); sitzsack.position.set(4.6, 0.35, -3.4); sitzsack.castShadow = SCHATTEN; g.add(kanten(sitzsack));
  } else if (r.key === 'gehirn') {
    regal(-4.5, -4.5, g); regal(-2.1, -4.5, g); regal(5.5, -2.6, g, -Math.PI / 2);
    // Schwebendes Gehirn aus Kristall mit Lichtbahnen
    const hirn = new THREE.Group();
    const kern = new THREE.Mesh(zackig(new THREE.IcosahedronGeometry(0.5, 1), 0.08), new THREE.MeshStandardMaterial({ color: 0xffc23d, emissive: 0xffc23d, emissiveIntensity: 0.8, flatShading: true, roughness: 0.15, transparent: true, opacity: 0.9 }));
    kern.add(new THREE.LineSegments(new THREE.EdgesGeometry(kern.geometry), new THREE.LineBasicMaterial({ color: new THREE.Color(0xfff0b0).multiplyScalar(1.8) })));
    hirn.add(kern); hirn.position.set(3.8, 2.4, -4.0); g.add(hirn); hirn.userData.dyn = true;
    animiert.push(t => { kern.rotation.y = t * 0.5; kern.rotation.x = Math.sin(t * 0.3) * 0.3; hirn.position.y = 2.4 + Math.sin(t) * 0.1; });
  } else if (r.key === 'klavier') {
    const k = new THREE.Group();
    box(2.4, 0.95, 1.0, mat(0x14161f, { roughness: 0.25, metalness: 0.2 }), 0, 0.9, 0, k);
    box(2.4, 1.2, 0.3, mat(0x14161f, { roughness: 0.25, metalness: 0.2 }), 0, 1.95, -0.35, k);
    for (let i = 0; i < 21; i++) box(0.1, 0.05, 0.38, mat(0xf6f3ec), -1.05 + i * 0.105, 1.4, 0.32, k).userData.ohneKante = true;
    for (let i = 0; i < 21; i++) if ([0, 1, 3, 4, 5].includes(i % 7) && i < 20) box(0.06, 0.07, 0.22, mat(0x0c0d12), -1.0 + i * 0.105, 1.44, 0.24, k).userData.ohneKante = true;
    box(0.6, 0.42, 0.03, mat(0xf7f5ef), 0, 2.2, -0.18, k).rotation.x = -0.2;
    for (const sx of [-1, 1]) box(0.12, 0.85, 0.12, mat(0x14161f), sx * 1.1, 0.42, 0.4, k);
    const hocker = box(0.8, 0.1, 0.4, mat(0x14161f), 0, 0.5, 1.0, k);
    k.position.set(3.4, 0, -3.8); g.add(kanten(k));
    o.partikelQuellen.push({ pos: new THREE.Vector3(3.4, 2.3, -3.7), art: 'noten', farbe: r.farbe });
  } else if (r.key === 'codex') {
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Group(); box(0.95, 2.3, 0.9, mat(0x161a26), 0, 1.15, 0, s);
      for (let j = 0; j < 7; j++) { box(0.85, 0.22, 0.03, mat(0x232838), 0, 0.35 + j * 0.28, 0.46, s); }
      for (let j = 0; j < 14; j++) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.02), leucht(j % 3 ? 0x3fa2ff : 0x3ee08f, 3)); led.userData.ohneKante = true;
        led.position.set(-0.3 + (j % 4) * 0.08, 0.35 + Math.floor(j / 2) * 0.28, 0.48); s.add(led); led.userData.dyn = true;
        const ph = rnd() * 9; animiert.push(t => { led.visible = Math.sin(t * (2 + (j % 5)) + ph) > -0.2; });
      }
      s.position.set(4.7 - i * 1.05, 0, -4.2); g.add(kanten(s));
    }
    // Kabelkanal
    box(3.4, 0.06, 0.25, mat(0x232838), 3.65, 0.03, -3.5, g);
  } else if (r.key === 'werkstatt') {
    const w = new THREE.Group();
    box(3.0, 0.14, 1.1, HOLZ, 0, 0.95, 0, w);
    for (const sx of [-1, 1]) box(0.12, 0.9, 1.0, mat(DUNKEL), sx * 1.35, 0.45, 0, w);
    box(2.8, 1.2, 0.05, mat(0x5a6178), 0, 1.6, -0.5, w);
    for (let i = 0; i < 6; i++) box(0.05, 0.4 + rnd() * .2, 0.05, mat([0xd9483b, 0xffc845, METALL][i % 3]), -1.1 + i * 0.4, 1.6, -0.46, w);
    box(0.55, 0.32, 0.35, mat(0xd9483b), -0.8, 1.18, 0.1, w);
    // Roboterarm
    const arm = new THREE.Group(); zyl(0.2, 0.25, 0.15, 8, mat(0xffc845), 0, 0.08, 0, arm);
    const o1 = new THREE.Group(); o1.position.y = 0.15; arm.add(o1); box(0.12, 0.6, 0.12, mat(0xffc845), 0, 0.3, 0, o1);
    const o2 = new THREE.Group(); o2.position.y = 0.6; o1.add(o2); box(0.1, 0.5, 0.1, mat(0xffc845), 0, 0.25, 0, o2); box(0.16, 0.08, 0.16, mat(SCHWARZ), 0, 0.52, 0, o2);
    arm.position.set(0.8, 1.02, 0); w.add(arm); arm.userData.dyn = true;
    animiert.push(t => { o1.rotation.z = Math.sin(t * 0.7) * 0.5; o2.rotation.z = Math.sin(t * 0.9 + 1) * 0.8; arm.rotation.y = t * 0.3; });
    w.position.set(-3.3, 0, -4.0); g.add(kanten(w));
    const kiste = box(0.9, 0.5, 0.6, mat(0xd9483b), 4.4, 0.25, -4.0, g); kanten(kiste);
  }
}

// Haus-Grundplatte, Gaenge
function baueHaus() {
  const p = box(HB, 0.8, HT, mat(0x6a7088), 0, -0.52, 0, szene); p.receiveShadow = true; kanten(p);
  box(HB + 0.3, 0.1, HT + 0.3, mat(0x4b5168), 0, -0.9, 0, szene);
  const ft = TEX.fliesen.clone(); ft.needsUpdate = true; ft.repeat.set(HB / 3, HT / 3);
  const g = box(HB - 0.4, 0.04, HT - 0.4, mat(0xcfc9be, { map: ft }), 0, -0.1, 0, szene); g.userData.ohneKante = true; g.receiveShadow = true;
  for (const x of [-(RW + GANG) / 2, (RW + GANG) / 2]) for (const z of [-(RT + GANG), 0, RT + GANG]) {
    // Laternenpunkte in den Gaengen
    const l = new THREE.Group(); zyl(0.04, 0.05, 1.0, 6, mat(SCHWARZ), 0, 0.5, 0, l);
    const k = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mat(0xfff0c8, { emissive: 0xffc878, emissiveIntensity: 1 })); k.position.y = 1.1; k.scale.y = 1.5; l.add(k); laternen.push(k.material);
    l.position.set(x, 0, z + (RT + GANG) / 2 - 0.2); if (Math.abs(l.position.z) < HT / 2 - 1) szene.add(kanten(l));
  }
}

// ================================================================ Partikel
const PART_MAX = 520;
const partGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(PART_MAX * 3), pFarbe = new Float32Array(PART_MAX * 3);
partGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
partGeo.setAttribute('color', new THREE.BufferAttribute(pFarbe, 3));
const partikel = new THREE.Points(partGeo, new THREE.PointsMaterial({ map: TEX.punkt, size: 0.32, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
partikel.frustumCulled = false; szene.add(partikel);
const pZust = Array.from({ length: PART_MAX }, () => ({ leben: 0, max: 1, v: new THREE.Vector3(), farbe: new THREE.Color(), p: new THREE.Vector3(), wackel: 0 }));
let pNext = 0;
function emit(pos, farbe, v, dauer, wackel = 0) {
  const s = pZust[pNext]; pNext = (pNext + 1) % PART_MAX;
  s.p.copy(pos); s.v.copy(v); s.leben = dauer; s.max = dauer; s.farbe.copy(farbe); s.wackel = wackel;
}
const STAUB = 160;
const staubGeo = new THREE.BufferGeometry(); const sPos = new Float32Array(STAUB * 3);
for (let i = 0; i < STAUB; i++) { sPos[i * 3] = (rnd() - .5) * HB; sPos[i * 3 + 1] = 0.4 + rnd() * 3.5; sPos[i * 3 + 2] = (rnd() - .5) * HT; }
staubGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
const staub = new THREE.Points(staubGeo, new THREE.PointsMaterial({ map: TEX.punkt, size: 0.12, color: 0xffe7c0, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
szene.add(staub);
const _w = new THREE.Vector3(), _c = new THREE.Color();
function partikelSchritt(dt, t) {
  for (let i = 0; i < PART_MAX; i++) {
    const s = pZust[i];
    if (s.leben > 0) {
      s.leben -= dt; s.p.addScaledVector(s.v, dt);
      if (s.wackel) s.p.x += Math.sin(t * 3 + i) * s.wackel * dt;
      const k = Math.max(0, s.leben / s.max), a = Math.sin(k * Math.PI);
      pPos[i * 3] = s.p.x; pPos[i * 3 + 1] = s.p.y; pPos[i * 3 + 2] = s.p.z;
      pFarbe[i * 3] = s.farbe.r * a; pFarbe[i * 3 + 1] = s.farbe.g * a; pFarbe[i * 3 + 2] = s.farbe.b * a;
    } else { pFarbe[i * 3] = pFarbe[i * 3 + 1] = pFarbe[i * 3 + 2] = 0; pPos[i * 3 + 1] = -999; }
  }
  partGeo.attributes.position.needsUpdate = true; partGeo.attributes.color.needsUpdate = true;
  for (let i = 0; i < STAUB; i++) { sPos[i * 3 + 1] += Math.sin(t * 0.3 + i) * 0.0015; sPos[i * 3] += Math.cos(t * 0.2 + i * 1.7) * 0.002; }
  staubGeo.attributes.position.needsUpdate = true;
  // Kristall-Funken
  if (rnd() < dt * 26) { const e = glimmer[Math.floor(rnd() * glimmer.length)]; if (e) { e.obj.getWorldPosition(_w); _w.x += (rnd() - .5) * e.breite * 2; _w.z += (rnd() - .5) * e.breite * 2; _w.y += rnd() * e.hoehe; emit(_w, e.farbe, new THREE.Vector3((rnd() - .5) * .2, 0.4 + rnd() * .5, (rnd() - .5) * .2), 1.6 + rnd()); } }
  // Raum-Quellen: Dampf, Noten
  for (const o of Object.values(raumObjekte)) for (const q of o.partikelQuellen) {
    if (q.art === 'dampf' && rnd() < dt * 6) { _w.copy(q.pos).add(o.gruppe.position); emit(_w, _c.setHex(0x8f9bb5), new THREE.Vector3(0, 0.55, 0), 2.0, 0.25); }
    if (q.art === 'noten' && q.aktiv && rnd() < dt * 4) { _w.copy(q.pos).add(o.gruppe.position); _w.x += (rnd() - .5) * 1.6; emit(_w, _c.setHex(q.farbe), new THREE.Vector3(0, 0.5, 0.1), 2.2, 0.5); }
  }
}

// ================================================================ Figuren
const FIG = 1.25;
const HAUT = [0xf1c9a5, 0xd9a47c, 0xa8714d, 0xf3d6bf, 0x7b4d32];
const HAAR = [0x2b1d14, 0x5a3a22, 0x1a1a1a, 0xc58b4a, 0x7a4a2a, 0xe0c27a, 0x9a3b2a];
const HOSE = [0x2b3142, 0x3a4a6a, 0x4a3b30, 0x23262f];
const ZUST_FARBE = { arbeitet: 0x3ee08f, braucht_dich: 0xff4f64, bereit: 0x5aa9ff, fertig: 0x6b7388, schlaeft: 0xa796ff };
const BODENSCHATTEN_GEO = new THREE.PlaneGeometry(1.25, 1.25);
const BODENSCHATTEN_MAT = new THREE.MeshBasicMaterial({ map: leinwand(128, 128, (c, w, h) => {
  const v = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); v.addColorStop(0, 'rgba(0,0,0,.55)'); v.addColorStop(.55, 'rgba(0,0,0,.25)'); v.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = v; c.fillRect(0, 0, w, h); }, false), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
// Teile einer Figur, die sich gemeinsam bewegen (Kopf, Rumpf, Arm ...), zu je einem Körper pro Material verschmelzen.
// Eine Figur braucht so etwa 25 statt 80 Zeichenaufrufe.
function verdichteFigur(wurzel, ausnahmen) {
  const ausgenommen = o => { for (let x = o; x && x !== wurzel; x = x.parent) if (ausnahmen.has(x)) return true; return false; };
  const knoten = []; wurzel.traverse(o => { if (!o.isMesh && !o.isLine && !ausgenommen(o)) knoten.push(o); });
  const nur = (g, namen) => { for (const k of Object.keys(g.attributes)) if (!namen.includes(k)) g.deleteAttribute(k); return g; };
  for (const k of knoten) {
    const gruppen = new Map(), weg = [];
    for (const m of k.children) {
      if (!m.isMesh || ausnahmen.has(m) || Array.isArray(m.material) || m.material.visible === false || klickbar.includes(m) || m.children.some(c => !c.isLineSegments)) continue;
      m.updateMatrix();
      const g = nur((m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix), ['position', 'normal', 'uv']);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      const km = 'm' + m.material.uuid; if (!gruppen.has(km)) gruppen.set(km, { mat: m.material, linie: false, geos: [] }); gruppen.get(km).geos.push(g);
      for (const l of m.children) {
        l.updateMatrix();
        const lg = nur((l.geometry.index ? l.geometry.toNonIndexed() : l.geometry.clone()).applyMatrix4(new THREE.Matrix4().multiplyMatrices(m.matrix, l.matrix)), ['position']);
        const kl = 'l' + l.material.uuid; if (!gruppen.has(kl)) gruppen.set(kl, { mat: l.material, linie: true, geos: [] }); gruppen.get(kl).geos.push(lg);
      }
      weg.push(m);
    }
    if (weg.length < 2) continue;
    const neu = [];
    for (const gr of gruppen.values()) {
      const geo = mergeGeometries(gr.geos, false); if (!geo) { neu.length = 0; break; }
      const n = gr.linie ? new THREE.LineSegments(geo, gr.mat) : new THREE.Mesh(geo, gr.mat);
      n.raycast = () => {}; neu.push(n);
    }
    if (!neu.length) continue;   // Verschmelzen ging schief: Originale bleiben
    for (const m of weg) { k.remove(m); m.traverse(o => o.geometry && o.geometry.dispose()); }
    for (const n of neu) k.add(n);
  }
}
function baueFigur(a) {
  const r = RAUM[a.abteilung] || RAUM.werkstatt;
  const h = hash(a.id), haut = HAUT[h % 5], codex = a.art === 'codex';
  const hemd = codex ? 0x2f6dff : r.farbe;
  const jacke = codex ? 0xdfe5f2 : mix(r.farbe, 0x1b1f2c, 0.55);
  const g = new THREE.Group(); g.scale.setScalar(FIG);
  const huefte = new THREE.Group(); huefte.position.y = 0.56; g.add(huefte);
  box(0.42, 0.14, 0.26, mat(HOSE[h % 4]), 0, 0.02, 0, huefte);
  box(0.44, 0.04, 0.28, mat(0x14161f), 0, 0.09, 0, huefte); // Guertel
  const beine = [], knie = [];
  for (const sx of [-1, 1]) {
    const b = new THREE.Group(); b.position.set(sx * 0.11, -0.02, 0); huefte.add(b);
    box(0.17, 0.3, 0.2, mat(HOSE[h % 4]), 0, -0.15, 0, b);
    const k = new THREE.Group(); k.position.y = -0.29; b.add(k);
    box(0.15, 0.25, 0.18, mat(HOSE[h % 4]), 0, -0.12, 0, k);
    box(0.17, 0.08, 0.3, mat(codex ? 0x6a7590 : 0x161820), 0, -0.26, 0.05, k);
    beine.push(b); knie.push(k);
  }
  const rumpf = new THREE.Group(); rumpf.position.y = 0.62; g.add(rumpf);
  zyl(0.22, 0.25, 0.58, 7, mat(hemd), 0, 0.27, 0, rumpf);
  if (!codex) for (const sx of [-1, 1]) { const j = box(0.17, 0.56, 0.05, mat(jacke), sx * 0.12, 0.27, 0.2, rumpf); j.rotation.y = sx * 0.25; }
  else box(0.3, 0.22, 0.05, leucht(0x3fa2ff, 1.4), 0, 0.33, 0.23, rumpf);
  box(0.3, 0.07, 0.06, mat(codex ? 0xb8c2d8 : mix(hemd, 0xffffff, .3)), 0, 0.55, 0.15, rumpf); // Kragen
  // Abzeichen-Kristall auf der Brust (Zustandsfarbe)
  const abz = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), new THREE.MeshStandardMaterial({ color: 0x3ee08f, emissive: 0x3ee08f, emissiveIntensity: 2, flatShading: true }));
  abz.scale.y = 1.5; abz.position.set(-0.1, 0.4, 0.235); abz.userData.ohneKante = true; rumpf.add(abz);
  let augen = null, lider = null; const schultern = [], ellbogen = [];
  for (const sx of [-1, 1]) {
    const s = new THREE.Group(); s.position.set(sx * 0.3, 0.5, 0); rumpf.add(s);
    box(0.13, 0.28, 0.14, mat(codex ? jacke : jacke), 0, -0.13, 0, s);
    const e = new THREE.Group(); e.position.y = -0.27; s.add(e);
    box(0.12, 0.24, 0.13, mat(codex ? 0xb8c2d8 : hemd), 0, -0.11, 0, e);
    const hand = new THREE.Mesh(new THREE.IcosahedronGeometry(0.065, 0), mat(codex ? 0xb8c2d8 : haut)); hand.position.y = -0.26; e.add(hand);
    schultern.push(s); ellbogen.push(e);
  }
  const becherHand = becher(mix(r.farbe, 0xffffff, .5)); becherHand.position.set(0, -0.33, 0.05); becherHand.visible = false; ellbogen[1].add(becherHand);
  const kopf = new THREE.Group(); kopf.position.y = 0.62; rumpf.add(kopf);
  zyl(0.08, 0.09, 0.1, 6, mat(codex ? 0x8b95ad : haut), 0, 0.02, 0, kopf);
  if (codex) {
    box(0.46, 0.4, 0.42, mat(0xe6ebf5), 0, 0.27, 0, kopf);
    augen = new THREE.Group(); lider = new THREE.Group(); lider.visible = false; kopf.add(augen, lider); box(0.38, 0.03, 0.04, mat(0x2a4a7a), 0, 0.27, 0.21, lider).userData.ohneKante = true; // schläft: Visier aus
    const visier = box(0.38, 0.13, 0.04, leucht(0x3fa2ff, 2.6), 0, 0.29, 0.21, augen); visier.userData.ohneKante = true;
    zyl(0.015, 0.015, 0.22, 4, mat(METALL), 0.13, 0.56, 0, kopf);
    const spitze = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), leucht(0x3ee08f, 3)); spitze.position.set(0.13, 0.68, 0); kopf.add(spitze);
    for (const sx of [-1, 1]) zyl(0.07, 0.07, 0.05, 8, mat(0x8b95ad), sx * 0.25, 0.27, 0, kopf).rotation.z = Math.PI / 2;
  } else {
    const k = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 1), mat(haut)); k.scale.set(1, 1.08, 0.98); k.position.y = 0.28; k.castShadow = SCHATTEN; kopf.add(k);
    box(0.06, 0.08, 0.06, mat(mix(haut, 0x000000, .12)), 0, 0.25, 0.25, kopf); // Nase
    augen = new THREE.Group(); lider = new THREE.Group(); lider.visible = false; kopf.add(augen, lider);
    for (const sx of [-1, 1]) {
      box(0.06, 0.07, 0.02, mat(0x14161f), sx * 0.095, 0.31, 0.245, augen);
      box(0.02, 0.02, 0.01, mat(0xffffff), sx * 0.095 + 0.015, 0.33, 0.256, augen).userData.ohneKante = true;
      box(0.08, 0.018, 0.02, mat(0x14161f), sx * 0.095, 0.295, 0.25, lider).userData.ohneKante = true;
      box(0.09, 0.02, 0.02, mat(HAAR[(h >> 3) % 7]), sx * 0.1, 0.39, 0.24, kopf).rotation.z = -sx * 0.15;
      box(0.05, 0.09, 0.06, mat(haut), sx * 0.26, 0.28, 0, kopf); // Ohren
    }
    box(0.1, 0.02, 0.02, mat(0x8a4a3a), 0, 0.18, 0.25, kopf).userData.ohneKante = true; // Mund
    const hf = HAAR[(h >> 3) % 7], stil = (h >> 6) % 4;
    const kappe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), mat(hf)); kappe.scale.set(1.02, 0.6, 1.04); kappe.position.set(0, 0.42, -0.03); kopf.add(kappe);
    if (stil === 1) for (let i = 0; i < 7; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 5), mat(hf)); c.position.set((i - 3) * 0.06, 0.55, -0.02 + Math.abs(i - 3) * -0.02); c.rotation.z = (i - 3) * -0.12; c.rotation.x = -0.3; kopf.add(c); }
    if (stil === 2) box(0.5, 0.42, 0.12, mat(hf), 0, 0.28, -0.2, kopf);
    if (stil === 3) { const d = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), mat(hf)); d.position.set(0, 0.5, -0.24); kopf.add(d); }
    if (a.abteilung === 'clips') helm({ THREE, mat, box }, kopf);
    else if (h % 5 === 0) { // Kopfhoerer
      const bg = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.03, 4, 12, Math.PI), mat(SCHWARZ)); bg.position.y = 0.32; kopf.add(bg);
      for (const sx of [-1, 1]) box(0.07, 0.14, 0.12, mat(r.farbe), sx * 0.28, 0.3, 0, kopf);
    } else if (h % 3 === 0) { // Brille
      for (const sx of [-1, 1]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 4, 8), mat(SCHWARZ)); ring.position.set(sx * 0.095, 0.31, 0.26); kopf.add(ring); }
      box(0.06, 0.012, 0.01, mat(SCHWARZ), 0, 0.31, 0.262, kopf);
    }
  }
  // Teamleitung: schwebende Kristall-Krone
  let krone = null;
  if (a.rolle === 'teamleitung') { krone = kristall(0xffd24a, 0, 0, kopf, 0.22, false); krone.position.y = 0.78; }
  // Wartet-Kristall ueber dem Kopf
  const ausruf = new THREE.Group();
  const ak = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: 0xff4f64, emissive: 0xff4f64, emissiveIntensity: 2.4, flatShading: true })); ak.scale.y = 1.9; ak.userData.ohneKante = true; ausruf.add(ak);
  ausruf.position.y = 2.35; ausruf.visible = false; g.add(ausruf);
  kanten(g);
  // Statusring am Boden
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 32), new THREE.MeshBasicMaterial({ color: 0x3ee08f, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);
  const treffer = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.0, 0.9), new THREE.MeshBasicMaterial({ visible: false }));
  treffer.position.y = 1.0; treffer.userData.agent = a.id; treffer.userData.ohneKante = true; g.add(treffer); klickbar.push(treffer);
  const el = document.createElement('div'); el.className = 'name'; el.style.setProperty('--f', hex(r.farbe));
  const punkt = document.createElement('i'), nm = document.createElement('em'), md = document.createElement('small'); el.append(punkt, nm, md);
  el.addEventListener('click', e => { e.stopPropagation(); waehle(a.id); });
  const schildObj = new CSS2DObject(el); schildObj.position.y = 2.05; g.add(schildObj); el._obj = schildObj;
  const blase = document.createElement('div'); blase.className = 'blase';
  const blaseObj = new CSS2DObject(blase); blaseObj.position.y = 2.6; blaseObj.visible = false; g.add(blaseObj);
  g.position.set(0, 0, HT / 2 + 8); szene.add(g);
  const pose = { lB: 0, rB: 0, lK: 0, rK: 0, lS: 0, rS: 0, lE: 0, rE: 0, lSz: 0, rSz: 0, rX: 0, rY: 0, kX: 0, kY: 0, y: 0 };
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  verdichteFigur(g, new Set([ring, ausruf, krone, becherHand, treffer, augen, lider].filter(Boolean)));
  const fuss = new THREE.Mesh(BODENSCHATTEN_GEO, BODENSCHATTEN_MAT); fuss.rotation.x = -Math.PI / 2; fuss.position.y = 0.03; fuss.renderOrder = 1; g.add(fuss);
  return { fuss, gruppe: g, beine, knie, augen, lider, schultern, ellbogen, rumpf, huefte, kopf, ring, abz, ausruf, ak, krone, becherHand, el, nm, md, blase, blaseObj, weg: [], sitzt: false, ausflugT: 8 + rnd() * 30, ausflug: null, phase: (h % 100) / 10, pose, blick: 0, emitT: 0, streck: 0 };
}

// ================================================================ Geister: Cloud-Threads, gebuendelt je Abteilung
const geistGruppen = {};
const GEIST_PLATZ = [[-5.0, -1.8], [-5.05, -0.3], [-4.95, 1.2]];
function baueGeist() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xd8efff, emissive: 0x8fd0ff, emissiveIntensity: 0.9, transparent: true, opacity: 0.5, depthWrite: false, flatShading: true, roughness: 0.2 });
  const g = new THREE.Group();
  const koerper = new THREE.Mesh(zackig(new THREE.ConeGeometry(0.44, 1.3, 10, 3, true), 0.07), mat); koerper.position.y = 0.95; g.add(koerper);
  const kopf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.33, 1), mat); kopf.position.y = 1.62; g.add(kopf);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 5), mat); arm.position.set(sx * 0.36, 1.12, 0.05); arm.rotation.z = sx * 2.3; g.add(arm);
    const auge = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), new THREE.MeshBasicMaterial({ color: 0x1a2340 })); auge.position.set(sx * 0.11, 1.66, 0.29); auge.scale.y = 1.4; g.add(auge);
  }
  const schein = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ map: TEX.punkt, color: 0x8fd0ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  schein.rotation.x = -Math.PI / 2; schein.position.y = 0.05; g.add(schein);
  return { gruppe: g, mat, schein };
}
function geisterZeigen() {
  const je = {};
  for (const gst of daten.geister || []) (je[gst.abteilung] = je[gst.abteilung] || []).push(gst);
  for (const r of RAEUME) {
    if (r.spezial) continue;
    const liste = je[r.key] || [];
    let gg = geistGruppen[r.key];
    if (!gg && liste.length) {
      const gruppe = new THREE.Group(); raumObjekte[r.key].gruppe.add(gruppe);
      const figs = GEIST_PLATZ.map(([x, z], i) => { const gf = baueGeist(); gf.gruppe.position.set(x, 0, z); gf.gruppe.rotation.y = Math.PI / 2 + (i - 1) * 0.25; gruppe.add(gf.gruppe); return gf; });
      const treffer = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.2, 4.6), new THREE.MeshBasicMaterial({ visible: false }));
      treffer.position.set(-5.0, 1.1, -0.3); treffer.userData.geist = r.key; gruppe.add(treffer); klickbar.push(treffer);
      const el = document.createElement('div'); el.className = 'geistschild';
      const nm = document.createElement('em'), un = document.createElement('small'); el.append(document.createTextNode('☁ '), nm, un);
      el.addEventListener('click', e => { e.stopPropagation(); zeigeGeister(r.key); });
      const schildObj = new CSS2DObject(el); schildObj.position.set(-5.0, 2.25, 1.2); gruppe.add(schildObj);
      gg = geistGruppen[r.key] = { gruppe, figs, el, nm, un };
    }
    if (!gg) continue;
    const offen = liste.filter(x => x.offen).length;
    gg.gruppe.visible = liste.length > 0;
    gg.figs.forEach((gf, i) => { gf.gruppe.visible = i < Math.min(3, liste.length); const aktiv = i < offen; gf.aktiv = aktiv; gf.mat.opacity = aktiv ? 0.55 : 0.22; gf.mat.emissiveIntensity = aktiv ? 1.0 : 0.35; gf.schein.material.opacity = aktiv ? 0.4 : 0.1; });
    gg.nm.textContent = liste.length + (liste.length === 1 ? ' Cloud-Thread' : ' Cloud-Threads');
    gg.un.textContent = offen ? ' · ' + offen + ' offen' : ' · heute';
  }
}
function geisterSchritt(t, dt) {
  for (const gg of Object.values(geistGruppen)) {
    if (!gg.gruppe.visible) continue;
    gg.figs.forEach((gf, i) => {
      if (!gf.gruppe.visible) return;
      gf.gruppe.position.y = 0.25 + Math.sin(t * 1.3 + i * 2.1) * 0.12;
      gf.gruppe.rotation.z = Math.sin(t * 0.9 + i) * 0.06;
      if (gf.aktiv && rnd() < dt * 3) { gf.gruppe.getWorldPosition(_w); _w.y += 0.6 + rnd() * 0.8; _w.x += (rnd() - .5) * .6; _w.z += (rnd() - .5) * .6; emit(_w, _c.setHex(0xaee0ff), new THREE.Vector3(0, 0.35, 0), 1.6, 0.3); }
    });
  }
}

// ================================================================ Ton (alles im Browser erzeugt)
const Ton = {
  ctx: null, an: localStorage.getItem('haus_ton') === '1', master: null,
  start() {
    if (this.ctx) return;
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx;
    this.voll = window.__handy ? 2.2 : 1.0; /* Handy-Lautsprecher sind leise: lauter, ein Begrenzer verhindert Kratzen */ this.master = c.createGain(); this.master.gain.value = this.an ? this.voll : 0; if (window.__handy) { const k = c.createDynamicsCompressor(); k.threshold.value = -10; k.knee.value = 6; k.ratio.value = 8; k.attack.value = 0.003; k.release.value = 0.2; this.master.connect(k); k.connect(c.destination); } else this.master.connect(c.destination);
    const buf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = buf.getChannelData(0); let z = 0;
    for (let i = 0; i < d.length; i++) { z = (z + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = z * 3.5; }
    const n = c.createBufferSource(); n.buffer = buf; n.loop = true; const ng = c.createGain(); ng.gain.value = 0.025; n.connect(ng); ng.connect(this.master); n.start();
    Lofi.start(c, this.master);
    this.rauschBuf = c.createBuffer(1, c.sampleRate * 0.05, c.sampleRate); const r = this.rauschBuf.getChannelData(0); for (let i = 0; i < r.length; i++) r[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / r.length, 3);
  },
  schalten(an) { this.an = an; localStorage.setItem('haus_ton', an ? '1' : '0'); this.start(); if (this.ctx) { this.ctx.resume(); this.master.gain.setTargetAtTime(an ? (this.voll || 1.0) : 0, this.ctx.currentTime, 0.2); } },
  bereit() { return this.ctx && this.an && this.ctx.state === 'running'; },
  tipp(vol = 0.05) {
    if (!this.bereit()) return; const c = this.ctx, s = c.createBufferSource(); s.buffer = this.rauschBuf; s.playbackRate.value = 0.8 + Math.random() * 0.6;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200 + Math.random() * 2200; f.Q.value = 2; const g = c.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(this.master); s.start();
  },
  kling(f = 1318, vol = 0.1, lang = 1.2, wann = 0) {
    if (!this.bereit()) return; const c = this.ctx, t = c.currentTime + wann;
    for (const [m, v] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m; const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + lang / m); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + lang); }
  },
  klick() { this.kling(1760, 0.05, 0.35); },
  ruf() { this.kling(988, 0.09, 1.4); this.kling(1318, 0.09, 1.6, 0.14); },
  neu() { this.kling(784, 0.05, 0.8); this.kling(1175, 0.05, 1.0, 0.09); },
  gong() { this.kling(196, 0.16, 3.5); this.kling(294, 0.08, 3.0, 0.02); },
  schritt() { this.tipp(0.012); },
  wusch() { if (!this.bereit()) return; const c = this.ctx, s = c.createBufferSource(); s.buffer = this.rauschBuf; s.playbackRate.value = 0.25; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(400, c.currentTime); f.frequency.exponentialRampToValueAtTime(2400, c.currentTime + 0.2); const g = c.createGain(); g.gain.value = 0.25; s.connect(f); f.connect(g); g.connect(this.master); s.start(); },
};

// ================================================================ Lofi: selbst erzeugte Musik (kein fremdes Stueck, keine Rechte noetig)
const Lofi = {
  bpm: 74, schritt: 0, naechste: 0, takt: 0,
  // Akkorde: Fmaj9, Em7, Dm9, Cmaj9 (iv iii ii I), Grundton fuer den Bass
  akkorde: [[53, 57, 60, 64, 67, 41], [52, 55, 59, 62, 64, 40], [50, 53, 57, 60, 64, 38], [48, 52, 55, 59, 62, 36]],
  skala: [72, 74, 76, 79, 81, 84],
  hz: m => 440 * Math.pow(2, (m - 69) / 12),
  start(c, ziel) {
    this.c = c;
    this.bus = c.createGain(); this.bus.gain.value = 0.85;
    this.duck = c.createGain(); this.duck.gain.value = 1;
    const ton = c.createBiquadFilter(); ton.type = 'lowpass'; ton.frequency.value = 3200; ton.Q.value = 0.4;
    const waerme = c.createBiquadFilter(); waerme.type = 'lowshelf'; waerme.frequency.value = 220; waerme.gain.value = 3;
    this.duck.connect(ton); ton.connect(waerme); waerme.connect(this.bus); this.bus.connect(ziel);
    // Bandleiern: langsames Schwanken der Tonhoehe fuer alle Noten
    this.leier = c.createGain(); this.leier.gain.value = 7; const lo = c.createOscillator(); lo.frequency.value = 0.38; lo.connect(this.leier); lo.start();
    const lo2 = c.createOscillator(), lg2 = c.createGain(); lo2.frequency.value = 5.7; lg2.gain.value = 1.6; lo2.connect(lg2); lg2.connect(this.leier); lo2.start();
    // Plattenknistern
    const kb = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), kd = kb.getChannelData(0);
    for (let i = 0; i < kd.length; i++) kd[i] = Math.random() < 0.0009 ? (Math.random() * 2 - 1) * (0.4 + Math.random() * 0.6) : (Math.random() * 2 - 1) * 0.012;
    const kn = c.createBufferSource(); kn.buffer = kb; kn.loop = true; const kf = c.createBiquadFilter(); kf.type = 'highpass'; kf.frequency.value = 1200;
    const kg = c.createGain(); kg.gain.value = 0.11; kn.connect(kf); kf.connect(kg); kg.connect(this.bus); kn.start();
    this.rausch = c.createBuffer(1, c.sampleRate * 0.4, c.sampleRate); const r = this.rausch.getChannelData(0); for (let i = 0; i < r.length; i++) r[i] = Math.random() * 2 - 1;
    this.naechste = c.currentTime + 0.15;
    setInterval(() => this.planen(), 30);
  },
  planen() {
    const c = this.c; if (!c || c.state !== 'running') { if (c) this.naechste = c.currentTime + 0.1; return; }
    const dauer = 60 / this.bpm / 4;
    while (this.naechste < c.currentTime + 0.16) {
      const s = this.schritt % 16, swing = (s % 2) ? dauer * 0.16 : 0, t = this.naechste + swing;
      this.spielen(s, t, dauer);
      this.naechste += dauer; this.schritt++;
      if (s === 15) this.takt++;
    }
  },
  spielen(s, t, dauer) {
    const ak = this.akkorde[Math.floor(this.takt / 2) % 4], zweiter = this.takt % 2 === 1;
    if (s === 0 && !zweiter) ak.slice(0, 5).forEach((m, i) => this.rhodes(m, t + i * 0.018, dauer * 30, 0.055));
    if (s === 10 && zweiter) ak.slice(1, 5).forEach((m, i) => this.rhodes(m, t + i * 0.012, dauer * 6, 0.04));
    if (s === 0 || s === 7 || (s === 10 && !zweiter)) this.bass(ak[5], t, dauer * (s === 0 ? 6 : 3));
    if (s === 0 || (s === 10 && rnd() < 0.7) || (s === 7 && zweiter)) this.kick(t);
    if (s === 4 || s === 12) this.snare(t);
    if (s % 2 === 0) this.hat(t, s % 4 === 2 ? 0.05 : 0.03);
    else if (rnd() < 0.18) this.hat(t, 0.018);
    if (s % 2 === 0 && rnd() < (zweiter ? 0.3 : 0.16) && this.takt % 8 > 1) this.glocke(this.skala[Math.floor(rnd() * this.skala.length)], t);
  },
  stimme(freq, t, lang, vol, typ = 'sine', ziel = this.duck) {
    const c = this.c, o = c.createOscillator(), g = c.createGain();
    o.type = typ; o.frequency.value = freq; this.leier.connect(o.detune);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + lang);
    o.connect(g); g.connect(ziel); o.start(t); o.stop(t + lang + 0.05);
    o.onended = () => { try { this.leier.disconnect(o.detune); } catch {} };
  },
  rhodes(m, t, lang, vol) { const f = this.hz(m); this.stimme(f, t, lang, vol); this.stimme(f * 2.0, t, lang * 0.35, vol * 0.22); this.stimme(f * 0.5, t, lang * 0.8, vol * 0.08, 'triangle'); },
  glocke(m, t) { const f = this.hz(m); this.stimme(f, t, 1.6, 0.03, 'triangle'); this.stimme(f * 3, t, 0.4, 0.006); },
  bass(m, t, lang) { const c = this.c, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = 'triangle'; o.frequency.value = this.hz(m); f.type = 'lowpass'; f.frequency.value = 380;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + lang); o.connect(f); f.connect(g); g.connect(this.duck); o.start(t); o.stop(t + lang + 0.05); },
  kick(t) {
    const c = this.c, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.13);
    g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.45);
    this.duck.gain.setValueAtTime(0.55, t); this.duck.gain.linearRampToValueAtTime(1, t + 0.28);
  },
  geraeusch(t, typ, frq, q, vol, lang) {
    const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.rausch; s.playbackRate.value = 0.9 + rnd() * 0.2; f.type = typ; f.frequency.value = frq; f.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + lang); s.connect(f); f.connect(g); g.connect(this.bus); s.start(t); s.stop(t + lang + 0.02);
  },
  snare(t) { this.geraeusch(t, 'bandpass', 1700, 0.8, 0.16, 0.2); const c = this.c, o = c.createOscillator(), g = c.createGain(); o.frequency.value = 185; g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.12); },
  hat(t, vol) { this.geraeusch(t, 'highpass', 7200, 0.6, vol, 0.045); },
};

// ================================================================ Zustand und Verteilung
let daten = { agenten: [], zaehler: {} };
const figuren = new Map();
let gewaehlt = null, gewaehlterRaum = null, meeting = null, erstesLaden = true, letzteWarteZahl = 0;
const weltPunkt = (key, lokal) => lokal.clone().add(raumObjekte[key].gruppe.position.clone().setY(0));
function wegNach(f, key, slot) {
  const ziel = weltPunkt(key, slot.pos), weg = [], von = f.gruppe.position.clone().setY(0);
  const gang = k => raumObjekte[k].gruppe.position.z + 4.3, tuer = k => weltPunkt(k, raumObjekte[k].tuer);
  const V = (x, z) => new THREE.Vector3(x, 0, z);
  if (f.raum && f.raum === key && f.schonGesetzt) weg.push(V(von.x, gang(key)), V(ziel.x, gang(key)), ziel);
  else {
    let ausgang;
    if (f.raum) { ausgang = tuer(f.raum).add(V(0, 1.4)); weg.push(V(von.x, gang(f.raum)), tuer(f.raum), ausgang); }
    else { ausgang = V(0, HT / 2 + 1.6); weg.push(V(0, HT / 2 + 6), ausgang); }
    const eingang = tuer(key).add(V(0, 1.4));
    if (Math.abs(ausgang.z - eingang.z) > 0.5) { const gx = (eingang.x + (f.raum ? ausgang.x : 0) >= 0 ? 1 : -1) * (RW + GANG) / 2; weg.push(V(gx, ausgang.z), V(gx, eingang.z)); }
    weg.push(eingang, tuer(key), V(ziel.x, gang(key)), ziel);
  }
  f.weg = weg; f.zielSlot = slot; f.raum = key; f.sitzt = false;
}
function zielRaum(a) {
  if (meeting && meeting.reihe.includes(a.id)) return 'mitte';
  if (a.zustand === 'braucht_dich') return 'empfang';
  if (a.zustand === 'fertig') return 'lounge';
  return raumObjekte[a.abteilung] && !RAUM[a.abteilung].spezial ? a.abteilung : 'werkstatt';
}
function plaetze(key) { const o = raumObjekte[key]; return key === 'mitte' ? o.slots : [...(o.kopf ? [o.kopf] : []), ...o.slots, ...o.steh]; }
function verteile() {
  // Jeder behaelt seinen Platz, solange er im selben Raum bleibt. Nur Neue bekommen freie Plaetze.
  const vergeben = new Set(), plan = new Map();
  const agenten = daten.agenten.filter(a => figuren.get(a.id));
  for (const a of agenten) {
    const f = figuren.get(a.id), key = zielRaum(a);
    let slot = null;
    if (key === 'mitte') slot = raumObjekte.mitte.slots[meeting.reihe.indexOf(a.id) % 10];
    else if (a.rolle === 'teamleitung' && raumObjekte[key].kopf && !vergeben.has(raumObjekte[key].kopf)) slot = raumObjekte[key].kopf;
    else { const alt = f.ausflug ? f.stamm : { key: f.raum, slot: f.zielSlot }; if (alt.key === key && alt.slot && !vergeben.has(alt.slot) && alt.slot !== raumObjekte[key].kopf) slot = alt.slot; }
    if (slot) { vergeben.add(slot); plan.set(a.id, [key, slot]); }
  }
  for (const a of agenten) {
    if (plan.has(a.id)) continue;
    const key = zielRaum(a), frei = plaetze(key).find(sl => !vergeben.has(sl) && !(sl === raumObjekte[key].kopf));
    if (frei) { vergeben.add(frei); plan.set(a.id, [key, frei]); }
  }
  for (const a of agenten) {
    const f = figuren.get(a.id), ziel = plan.get(a.id);
    if (!ziel) { f.gruppe.visible = false; continue; }
    f.gruppe.visible = true;
    const [key, slot] = ziel, jetzt = f.ausflug ? f.stamm : { key: f.raum, slot: f.zielSlot };
    if (jetzt.slot !== slot || jetzt.key !== key) {
      const neuImHaus = !f.schonGesetzt;
      f.ausflug = null; f.ausflugT = uhr.elapsedTime + 20 + rnd() * 40;
      wegNach(f, key, slot); f.stamm = { key, slot };
      if (neuImHaus && erstesLaden) { const z = f.weg[f.weg.length - 1]; f.gruppe.position.set(z.x, 0, z.z); f.weg = []; f.gruppe.rotation.y = slot.blick; f.sitzt = slot.sitzt; }
      else if (neuImHaus) Ton.neu();
    }
    f.schonGesetzt = true;
  }
  let stufe = 0; for (const a of agenten) { const f = figuren.get(a.id); if (f && f.raum === 'lounge') f.loungeStufe = stufe++ % 3; }
  erstesLaden = false;
}
// Ausfluege: Kaffee holen, Kollegen besuchen, sich die Beine vertreten
function ausflugStarten(f, a, t) {
  const heim = f.stamm || { key: f.raum, slot: f.zielSlot };
  if (!heim.slot) return;
  let key, slot;
  const w = rnd();
  if (a.zustand === 'fertig') { key = 'lounge'; const l = raumObjekte.lounge; slot = w < .4 ? l.kaffee : { pos: new THREE.Vector3(-1.2 + (rnd() - .5) * 4, 0, (rnd() - .5) * 1.4), blick: rnd() * 6, sitzt: false }; }
  else if (w < 0.38) { key = 'lounge'; slot = raumObjekte.lounge.kaffee; f.holtKaffee = true; }
  else if (w < 0.55) {
    const andere = daten.agenten.filter(x => x.id !== a.id && x.lebt && x.zustand !== 'braucht_dich' && figuren.get(x.id) && figuren.get(x.id).zielSlot && figuren.get(x.id).raum && !RAUM[figuren.get(x.id).raum].spezial);
    const b = andere[Math.floor(rnd() * andere.length)];
    if (!b) return;
    const fb = figuren.get(b.id); key = fb.raum;
    const p = fb.zielSlot.pos.clone().add(new THREE.Vector3(0.9, 0, 0.6));
    slot = { pos: p, blick: Math.atan2(fb.zielSlot.pos.x - p.x, fb.zielSlot.pos.z - p.z), sitzt: false, besuch: b.id };
  } else {
    key = heim.key; const o = raumObjekte[key];
    const p = o.steh.length ? o.steh[Math.floor(rnd() * o.steh.length)].pos.clone() : new THREE.Vector3((rnd() - .5) * 8, 0, 3.8);
    p.x += (rnd() - .5) * 0.8;
    slot = { pos: p, blick: Math.PI + (rnd() - .5) * 1.2, sitzt: false };
  }
  if (!key || !slot) return;
  f.stamm = heim; f.ausflug = { phase: 'hin', bis: 0 };
  wegNach(f, key, slot);
}
// Echte Tätigkeit -> echter Ort: Recherche und Gehirn im Archiv, Codex fragen in der Codex-Ecke
const TAETIG_ORT = { netz: 'gehirn', gehirn: 'gehirn', codex: 'codex' };
function standPlatz(key) {
  const o = raumObjekte[key];
  const p = o.steh.length ? o.steh[Math.floor(rnd() * o.steh.length)].pos.clone() : new THREE.Vector3((rnd() - .5) * 6, 0, 3.6);
  p.x += (rnd() - .5) * 0.9;
  return { pos: p, blick: Math.PI + (rnd() - .5) * 1.0, sitzt: false, taetig: true };
}
function ausflugSchritt(f, a, t) {
  if (meeting || a.zustand === 'braucht_dich' || !f.gruppe.visible) return;
  const heimKey = (f.stamm && f.ausflug) ? f.stamm.key : f.raum;
  const ort = a.zustand === 'arbeitet' ? TAETIG_ORT[a.taetigkeit] : null;
  if (ort && ort !== heimKey && raumObjekte[ort]) {
    if (!f.ausflug || f.ausflug.ziel !== ort) {
      if (f.ausflug && f.ausflug.phase !== 'zurueck' && f.weg.length) return;   // erst ankommen
      const heim = f.ausflug ? f.stamm : { key: f.raum, slot: f.zielSlot };
      if (!heim || !heim.slot) return;
      f.stamm = heim; f.ausflug = { phase: 'hin', bis: 0, ziel: ort }; f.holtKaffee = false;
      wegNach(f, ort, standPlatz(ort));
      return;
    }
    if (f.ausflug.phase === 'da') f.ausflug.bis = Math.max(f.ausflug.bis, t + 4);   // bleibt, solange er das tut
  }
  if (!f.ausflug) {
    if (f.weg.length || t < f.ausflugT) return;
    ausflugStarten(f, a, t);
    f.ausflugT = t + (a.zustand === 'bereit' ? 14 + rnd() * 25 : a.zustand === 'fertig' ? 25 + rnd() * 40 : 45 + rnd() * 70);
    return;
  }
  if (f.weg.length) return;
  if (f.ausflug.phase === 'hin') { f.ausflug.phase = 'da'; f.ausflug.bis = t + 4 + rnd() * 6; }
  else if (f.ausflug.phase === 'da' && t > f.ausflug.bis) { f.ausflug.phase = 'zurueck'; f.traegtKaffee = !!f.holtKaffee; f.holtKaffee = false; wegNach(f, f.stamm.key, f.stamm.slot); }
  else if (f.ausflug.phase === 'zurueck') { f.ausflug = null; setTimeout(() => { f.traegtKaffee = false; }, 9000); }
}
function modellKurz(a) {
  const m = String(a.modell || '').toLowerCase();
  if (a.art === 'codex' || m === 'codex') return 'Codex';
  const t = m.match(/claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?/);
  if (!t && /^(opus|sonnet|haiku|fable)$/.test(m)) return m[0].toUpperCase() + m.slice(1);   // Handy-Spiegel liefert nur den Kurznamen
  if (!t) return 'Claude';
  return t[1][0].toUpperCase() + t[1].slice(1) + ' ' + t[2] + (t[3] && t[3].length < 3 ? '.' + t[3] : '');
}
const zustandText = z => ({ arbeitet: 'arbeitet', braucht_dich: 'braucht dich', bereit: 'wartet auf Auftrag', fertig: 'fertig' }[z] || z);
function aktualisiereFigur(a) {
  let f = figuren.get(a.id);
  if (!f) { f = baueFigur(a); figuren.set(a.id, f); }
  f.daten = a;
  f.nm.textContent = a.name || a.titel;
  f.md.textContent = modellKurz(a);
  f.el.className = 'name ' + a.zustand + (gewaehlt === a.id ? ' gewaehlt' : '') + (a.rolle === 'teamleitung' ? ' chef' : '');
  f.el.classList.toggle('schlaeft', !!a.schlaeft); f.el.title = a.titel;
  if (!meeting) {
    f.blase.className = 'blase' + (a.zustand === 'braucht_dich' ? ' warn' : '');
    f.blase.replaceChildren();
    if (a.zustand === 'braucht_dich') f.blase.textContent = (a.name ? a.name + ' braucht dich: ' : 'Braucht dich: ') + a.titel;
    else { const k = document.createElement('small'); k.textContent = a.titel; f.blase.append(k, document.createTextNode(a.jetzt || '')); }
    f.blaseWill = !!(((a.zustand === 'arbeitet' && a.jetzt) || a.zustand === 'braucht_dich'));
  }
  const farbe = ZUST_FARBE[a.zustand];
  f.ring.material.color.setHex(farbe); f.abz.material.color.setHex(farbe); f.abz.material.emissive.setHex(farbe);
  f.ausruf.visible = a.zustand === 'braucht_dich';
}
function zaehlerZeigen() {
  const z = daten.zaehler || {}, box2 = document.getElementById('zaehler'); box2.replaceChildren();
  for (const [k, txt] of [['arbeitet', 'arbeiten'], ['braucht_dich', 'brauchen dich'], ...(z.schlaeft ? [['schlaeft', 'schlafen']] : [['bereit', 'warten auf Auftrag']]), ['fertig', 'heute fertig']]) {
    const c = document.createElement('div'); c.className = 'chip' + (k === 'braucht_dich' && z[k] ? ' alarm' : '');
    const i = document.createElement('i'); i.style.background = hex(ZUST_FARBE[k]); i.style.boxShadow = `0 0 8px ${hex(ZUST_FARBE[k])}`;
    const b = document.createElement('b'); b.textContent = z[k] || 0; const t = document.createElement('span'); t.textContent = txt; c.append(i, b, t); c.title = (z[k] || 0) + ' ' + txt;
    if (k === 'braucht_dich' && z[k]) { c.style.cursor = 'pointer'; c.onclick = () => zeigeRaum('empfang'); }
    box2.append(c);
  }
  for (const r of RAEUME) {
    const o = raumObjekte[r.key];
    const n = r.key === 'empfang' ? (z.braucht_dich || 0) : r.key === 'lounge' ? (z.fertig || 0) : r.key === 'mitte' ? null : daten.agenten.filter(a => a.abteilung === r.key && (a.zustand === 'arbeitet' || a.zustand === 'bereit')).length;
    const gz = (daten.geister || []).filter(g => g.abteilung === r.key).length;
    o.schild.unterEl.textContent = n == null ? '' : String(n) + (gz ? ' · ☁ ' + gz : '');
    o.schild.el.classList.toggle('leer', n === 0 && !gz);
    o.schild.el.classList.toggle('aktiv', daten.agenten.some(a => a.abteilung === r.key && a.zustand === 'arbeitet') && !r.spezial);
  }
  raumLeiste(); ticker();
  const kl = raumObjekte.klavier.partikelQuellen[0]; if (kl) kl.aktiv = daten.agenten.some(a => a.abteilung === 'klavier' && a.zustand === 'arbeitet');
  const w = z.braucht_dich || 0;
  if (w > letzteWarteZahl) {
    Ton.ruf();
    const a = daten.agenten.find(x => x.zustand === 'braucht_dich');
    if (a && 'Notification' in window && Notification.permission === 'granted' && document.hidden) { const titel = 'Agenten-Haus', opt = { body: (a.name || 'Ein Agent') + ' braucht dich: ' + a.titel, tag: 'haus-' + a.id, icon: 'haus/icons/haus-192.png', data: { id: a.id } }; /* Handy: Android kennt nur Meldungen über den Service Worker */ navigator.serviceWorker && navigator.serviceWorker.controller ? navigator.serviceWorker.ready.then(r => r.showNotification(titel, opt)).catch(() => {}) : (() => { try { new Notification(titel, opt); } catch {} })(); }
  }
  letzteWarteZahl = w;
  document.title = w ? '(' + w + ') Agenten-Haus' : 'Agenten-Haus';
}
// ---------------- Oberfläche (Räume, Verbrauch, Live) lebt in ui.js, hier nur die Brücke ----------------
const ui = () => window.__ui || {};
function raumLeiste() { ui().raeume?.(); }
function ticker() { ui().live?.(); }
function demoDaten(d) {
  const echt = d.agenten.slice();
  const zust = ['arbeitet', 'arbeitet', 'bereit', 'arbeitet', 'braucht_dich', 'arbeitet', 'fertig', 'arbeitet', 'fertig'];
  const taten = ['liest Business Start.md', 'rendert Folge krumm02', 'prüft Clip 13:00 auf Doppelpost', 'schreibt Tageslog', 'testet Lobby am Handy', 'sucht TikTok-Trends', 'baut Siegkarte v3', 'misst Tonlautstärke'];
  echt.forEach((a, i) => { if (a.zustand === 'fertig' && i < 9) { a.zustand = zust[i]; a.lebt = a.zustand !== 'fertig'; if (!a.jetzt) a.jetzt = taten[i % taten.length]; } });
  [['klavier', 'Klavier: Hände an Referenz', 'vergleicht Hand-Animation'], ['klavier', 'Teamleitung Klavier App', 'plant nächste Runde', 'teamleitung'], ['gehirn', 'Gehirn aufräumen', 'verlinkt Wegweiser Marketing'], ['werkstatt', 'Werkzeuge testen', 'probiert Hyperframes'], ['clips', 'Clips: Prüffach füllen', 'schneidet Stück 4 von 6'], ['clips', 'Teamleitung Clips', 'verteilt Aufgaben', 'teamleitung'], ['spiel', 'Ultimates Runde 7', 'rendert Schatten-Ultimate'], ['codex', 'Codex Gegenprüfung', 'rg -n "Siegkarte"'], ['gehirn', 'Tageslog Business', 'schreibt Entscheidungen']]
    .forEach(([abt, t, j, rolle], i) => echt.push({ id: 'demo' + i, name: ['Ida', 'Theo', 'Nora', 'Jonas', 'Lina', 'Oskar', 'Greta', 'Milan', 'Frieda'][i], modell: abt === 'codex' ? 'codex' : ['claude-opus-5-5', 'claude-sonnet-5-5'][i % 2], art: abt === 'codex' ? 'codex' : 'claude', titel: t, abteilung: abt, abteilung_name: RAUM[abt].name, zustand: i === 2 ? 'bereit' : 'arbeitet', lebt: true, jetzt: j, rolle: rolle || 'mitarbeiter', ereignisse: [{ zeit: new Date().toISOString(), art: 'werkzeug', werkzeug: 'Bash', text: j }], unter_agenten: i === 4 ? [{ typ: 'Explore', aufgabe: 'Fundstellen suchen', fertig: false }] : [] }));
  d.agenten = echt; d.zaehler = {}; for (const a of echt) d.zaehler[a.zustand] = (d.zaehler[a.zustand] || 0) + 1;
  document.getElementById('untertitel').textContent = 'Vorschau mit Beispiel-Belegung';
  return d;
}
let holtGerade = false;
async function holen() {
  if (holtGerade) return; holtGerade = true;
  try {
    const r = await fetch('/api/stand', { cache: 'no-store' }); let d = await r.json(); if (DEMO) d = demoDaten(d);
    d.agenten = d.agenten.filter(a => !a.versteckt); if (codexLeer()) for (const a of d.agenten) if (a.art === 'codex' && a.zustand !== 'fertig' && a.zustand !== 'braucht_dich' && !(a.zustand === 'arbeitet' && Date.now() / 1000 - a.letzte < 180)) { a.schlaeft = true; a.zustand = 'bereit'; } if (codexLeer()) { d.zaehler = {}; for (const a of d.agenten) { const z = a.schlaeft ? 'schlaeft' : a.zustand; d.zaehler[z] = (d.zaehler[z] || 0) + 1; } } daten = d; // abgeschlossene Threads, doppelte Sitzungen, alte Codex-Läufe
    const ids = new Set(d.agenten.map(a => a.id));
    for (const [id, f] of figuren) if (!ids.has(id)) { szene.remove(f.gruppe); f.el.remove(); f.blase.remove(); f.gruppe.traverse(o => { if (o.geometry && o.geometry !== BODENSCHATTEN_GEO) o.geometry.dispose(); }); const i = klickbar.findIndex(o => o.userData.agent === id); if (i >= 0) klickbar.splice(i, 1); figuren.delete(id); }
    d.agenten.forEach(aktualisiereFigur); verteile(); geisterZeigen(); zaehlerZeigen();
    if (gewaehlt) { if (!document.activeElement || document.activeElement.tagName !== 'TEXTAREA') zeigeAgent(gewaehlt); }
    else if (gewaehlterRaum && gewaehlterRaum !== 'protokoll' && !gewaehlterRaum.startsWith('geist')) zeigeRaum(gewaehlterRaum);
    document.getElementById('hinweis').textContent = '';
  } catch (e) { document.getElementById('hinweis').textContent = (window.__handy ? 'Noch keine Daten vom Haus-Spiegel. Zieh das Blatt hoch, dort steht der Stand.' : 'Keine Verbindung zum Agenten-Haus auf dem PC.'); }
  finally { holtGerade = false; }
}

// ================================================================ Seitenleiste
const panel = document.getElementById('panel'), inhalt = document.getElementById('panel-inhalt');
let fokusVorher = null;
new MutationObserver(() => {
  const zu = panel.classList.contains('zu');
  if (zu && !panel.inert && fokusVorher && fokusVorher.isConnected) fokusVorher.focus();
  if (!zu && panel.inert) fokusVorher = document.activeElement;
  panel.inert = zu;
}).observe(panel, { attributes: true, attributeFilter: ['class'] });
panel.inert = true;
function panelZu() { panel.classList.add('zu'); gewaehlt = gewaehlterRaum = null; folgeId = null; daten.agenten.forEach(aktualisiereFigur); }
document.getElementById('panel-zu').onclick = () => { panelZu(); Ton.klick(); };
const glatt = t => String(t).replace(/\*\*|__|`+|^#+\s*|^>\s*/gm, '').replace(/\s+/g, ' ').trim();
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const uhrzeit = iso => { const d = new Date(iso); return iso && !isNaN(d) ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''; };
function waehle(id, ohneFlug) {
  gewaehlt = id; gewaehlterRaum = null; Ton.klick(); zeigeAgent(id); daten.agenten.forEach(aktualisiereFigur);
  const f = figuren.get(id);
  if (f && !ohneFlug) { fliegeZu(f.gruppe.position.clone().setY(0.8), Math.max(kamera.zoom, zoomFuer(2.1))); folgeId = id; }
}
function zeigeAgent(id) {
  const a = daten.agenten.find(x => x.id === id); if (!a) return;
  const r = RAUM[a.abteilung] || RAUM.werkstatt;
  inhalt.replaceChildren();
  const kopf = el('div', 'p-kopf'), av = el('div', 'p-avatar'); av.style.background = `linear-gradient(145deg, ${hex(r.farbe)}, #1b2030)`;
  av.textContent = (a.name || '?')[0];
  const tx = el('div'); tx.append(el('div', 'p-name', (a.name || 'Agent') + ' · ' + modellKurz(a)), el('div', 'p-titel', a.titel), el('div', 'p-unter', [r.name, a.projekt ? 'Projekt ' + a.projekt : '', a.rolle === 'teamleitung' ? 'Teamleitung' : ''].filter(Boolean).join(' · ')));
  kopf.append(av, tx);
  const jetzt = jetztBox(a);
  const zl = el('div', 'zustandszeile'); zl.append(el('span', 'zustand z-' + a.zustand, zustandText(a.zustand)));
  if (a.seit && a.lebt) zl.append(el('span', 'p-unter', 'läuft seit ' + dauerText(Date.now() / 1000 - a.seit)));
  inhalt.append(kopf, zl, aktionen(a), jetzt, auftragsBox(a));
  if (a.unter_agenten && a.unter_agenten.length) { inhalt.append(el('h4', null, 'Helfer (Unter-Agenten)')); for (const u of a.unter_agenten) { const z2 = el('div', 'unter' + (u.fertig ? ' fertig' : '')); z2.append(el('i'), document.createTextNode((u.typ || 'Agent') + ': ' + u.aufgabe)); inhalt.append(z2); } }
  inhalt.append(verlaufListe(a)); panel.classList.remove('zu');
}
// Live-Verlauf (15.12.): nur Tätigkeiten als kurze Sätze, neueste oben, Zeit relativ zu jetzt; Älteres blass
const LIVE_S = 120;
const alterS = iso => { const t = Date.parse(iso || ''); return isNaN(t) ? Infinity : Math.max(0, (Date.now() - t) / 1000); };
function vorText(s) { if (!isFinite(s)) return ''; if (s < 15) return 'gerade eben'; if (s < 60) return 'vor ' + Math.round(s) + ' s'; if (s < 3600) return 'vor ' + Math.round(s / 60) + ' min'; const h = Math.floor(s / 3600); return h < 24 ? 'vor ' + h + ' h' : 'vor ' + Math.floor(h / 24) + ' Tagen'; }
function jetztBox(a) {
  const box = el('div', 'jetzt'), s = alterS(a.jetzt_zeit), frisch = s < LIVE_S, text = glatt(a.jetzt || '');
  const letzte = (a.taten || [])[(a.taten || []).length - 1], laeuft = a.zustand === 'arbeitet' && letzte && letzte.laeuft;
  let kopf, satz = text;
  if (a.zustand === 'braucht_dich') { kopf = 'Wartet auf dich'; satz = 'Braucht deine Antwort'; }
  else if (laeuft) { kopf = 'Macht gerade · live'; satz = glatt(letzte.text) + (alterS(letzte.zeit) >= 20 ? ' (seit ' + vorText(alterS(letzte.zeit)).replace(/^vor /, '') + ')' : ''); }
  else if (a.zustand === 'arbeitet' && text && frisch) kopf = 'Macht gerade · live';
  else if (a.zustand === 'arbeitet') { kopf = 'Denkt nach'; satz = text ? 'Zuletzt ' + vorText(s) + ': ' + text : 'Überlegt den nächsten Schritt'; }
  else if (a.zustand === 'bereit') { kopf = 'Wartet auf einen neuen Auftrag'; satz = text ? 'Zuletzt ' + vorText(s) + ': ' + text : 'Hat gerade nichts zu tun'; }
  else { kopf = 'Fertig'; satz = text ? 'Zuletzt ' + vorText(s) + ': ' + text : 'Nichts mehr offen'; }
  const k = el('small', null, kopf); if (kopf.endsWith('live')) k.style.color = '#7ee0a8';
  box.append(k, document.createTextNode(satz)); return box;
}
function verlaufListe(a) {
  const frag = document.createDocumentFragment(), h = el('h4', null, 'Live-Verlauf');
  const taten = a.taten || (a.ereignisse || []).filter(e => e.art === 'werkzeug').map(e => ({ zeit: e.zeit, text: e.text, inhalt: e.inhalt, n: 1 }));
  const neuste = taten.length ? alterS(taten[taten.length - 1].zeit) : Infinity, live = neuste < LIVE_S || taten.some(t => t.laeuft);
  const marke = el('span', 'p-unter', live ? ' · live' : taten.length ? ' · zuletzt ' + vorText(neuste) : '');
  marke.style.cssText = 'font-weight:400;margin-left:4px;' + (live ? 'color:#7ee0a8' : ''); h.append(marke);
  const ul = el('ul', 'zeitleiste');
  if (!taten.length) ul.append(el('li', null, a.lebt ? 'Noch keine Tätigkeit in den letzten Minuten.' : 'Kein Verlauf mehr offen.'));
  for (const t of taten.slice().reverse()) {
    const s = alterS(t.zeit), li = el('li', 'werkzeug', glatt(t.text) + (t.n > 1 ? ' (' + t.n + '×)' : ''));
    const zeit = el('time', null, (t.laeuft ? 'läuft gerade' + (s >= 20 ? ', seit ' + vorText(s).replace(/^vor /, '') : '') : vorText(s)) + ' · ' + uhrzeit(t.zeit));
    zeit.title = t.von && t.von !== t.zeit ? 'von ' + uhrzeit(t.von) + ' bis ' + uhrzeit(t.zeit) : uhrzeit(t.zeit);
    if (t.laeuft) zeit.style.color = '#7ee0a8'; else if (s >= LIVE_S) li.style.opacity = '.85';
    if (t.inhalt) li.append(el('span', 'zitat', '„' + glatt(t.inhalt) + '“'));   // 22.12.: worum es in der Nachricht geht
    li.append(zeit); ul.append(li);
  }
  frag.append(h, ul); return frag;
}
const MOBIL = matchMedia('(pointer: coarse)').matches;
const sicherLink = u => typeof u === 'string' && (/^https:\/\/claude\.ai\/code\/[\w\/?=&-]+$/.test(u) || /^codex:\/\/threads\/[0-9a-f-]{36}$/.test(u));
function dauerText(s) { s = Math.max(0, s); if (s < 3600) return Math.round(s / 60) + ' min'; const h = Math.floor(s / 3600); return h + ' h ' + Math.round((s % 3600) / 60) + ' min'; }
function linkKnopf(box, txt, href, haupt) { const k = el('a', 'knopf' + (haupt ? ' haupt' : ''), txt); k.href = href; if (href.startsWith('https:')) { k.target = '_blank'; k.rel = 'noopener'; } k.onclick = () => Ton.klick(); box.append(k); return k; }
function aktionen(a) {
  const box = el('div', 'aktionen');
  if (sicherLink(a.link)) linkKnopf(box, a.art === 'codex' ? 'In Codex öffnen' : a.link.includes('thread=') ? 'Zum Thread' : a.link.includes('/project/') ? 'Zum Projekt-Chat' : 'Zur Sitzung', a.link, true);
  if (sicherLink(a.link_projekt) && a.link_projekt !== a.link) linkKnopf(box, 'Projekt-Chat', a.link_projekt);
  const fk = el('button', 'knopf', folgeId === a.id ? 'Kamera folgt' : 'Kamera folgen');
  fk.classList.toggle('an', folgeId === a.id);
  fk.onclick = () => { folgeId = folgeId === a.id ? null : a.id; if (folgeId) waehle(a.id); else zeigeAgent(a.id); Ton.klick(); };
  box.append(fk);
  if (!sicherLink(a.link) && a.art !== 'codex' && a.lebt) box.append(el('div', 'p-unter hinweis-klein', 'Diese Sitzung läuft nur in der Claude-App auf dem PC. Du findest sie dort ' + (a.titel_ersatz ? 'in der Liste links.' : 'links unter „' + a.titel + '“.')));
  return box;
}
const entwurfText = {};
function auftragsBox(a) {
  const box = el('div', 'auftrag'), ta = el('textarea');
  ta.placeholder = a.art === 'codex' ? 'Nachricht an Codex …' : 'Nachricht oder neuer Auftrag an ' + (a.name || 'diesen Agenten') + ' …';
  ta.value = entwurfText[a.id] || ''; ta.oninput = () => { entwurfText[a.id] = ta.value; };
  const knoepfe = el('div', 'aktionen'), info = el('div', 'p-unter hinweis-klein');
  const kopieren = () => kopiere(ta.value);
  if (sicherLink(a.link)) {
    const k = el('button', 'knopf haupt', 'Kopieren und hinspringen');
    k.onclick = async () => { if (!ta.value.trim()) { ta.focus(); return; } if (!(await kopieren())) { info.textContent = 'Kopieren ging nicht. Markiere den Text und kopiere ihn selbst.'; ta.select(); return; } info.textContent = 'Text ist kopiert. Im Fenster, das jetzt aufgeht, Strg+V drücken und senden.'; Ton.neu(); open(a.link, a.link.startsWith('https:') ? '_blank' : '_self'); };
    knoepfe.append(k);
  }
  if (a.ordner && !MOBIL && a.art !== 'codex') {
    const k = el('button', 'knopf', 'Als neue Sitzung starten');
    k.onclick = () => { if (!ta.value.trim()) { ta.focus(); return; } Ton.neu(); location.href = 'claude://code/new?folder=' + encodeURIComponent(a.ordner) + '&q=' + encodeURIComponent(ta.value); info.textContent = 'Claude öffnet eine neue Sitzung im selben Ordner mit deinem Text.'; };
    knoepfe.append(k);
  }
  box.append(ta, knoepfe, info);
  return box;
}
function zeigeGeister(key) {
  gewaehlt = null; gewaehlterRaum = 'geist:' + key; Ton.klick();
  const r = RAUM[key], liste = (daten.geister || []).filter(g => g.abteilung === key);
  fliegeZu(raumMitte(r).setY(0.5).add(new THREE.Vector3(-3, 0, 0)), Math.max(kamera.zoom, zoomFuer(1.7)));
  inhalt.replaceChildren();
  const kopf = el('div', 'p-kopf'), av = el('div', 'p-avatar geist', '☁');
  av.title = 'Cloud-Threads'; const tx = el('div'); tx.append(el('div', 'p-titel', 'Cloud-Threads · ' + r.name), el('div', 'p-unter', liste.length + ' seit gestern, ' + liste.filter(g => (g.prs || []).some(p => p.zustand === 'open')).length + ' noch offen')); kopf.append(av, tx);
  inhalt.append(kopf, el('div', 'p-unter hinweis-klein', 'Ein Pull Request ist eine fertige Änderung, die ein Cloud-Thread vorschlägt. Erst wenn sie übernommen ist, steckt sie wirklich im Projekt. Offene stehen oben, weil sie noch jemanden brauchen.'));
  // Offene zuerst, dann nach Zeit; je Eintrag eine Marke, wer dran ist, und ein Satz, was die Änderung bringt
  const offenPr = g => (g.prs || []).find(p => p.zustand === 'open');
  const sortiert = liste.slice().sort((a, b) => (offenPr(b) ? 1 : 0) - (offenPr(a) ? 1 : 0) || String(b.letzte).localeCompare(String(a.letzte)));
  let trenner = false;
  for (const g of sortiert) {
    const op = offenPr(g), pr = op || g.prs[0] || {};
    if (!op && !trenner && sortiert.some(offenPr)) { inhalt.append(el('h4', null, 'Schon übernommen oder verworfen')); trenner = true; }
    const z = el('div', 'geistzeile' + (op ? ' pr-offen' : ' pr-alt'));
    const [marke, art] = op ? (op.entwurf ? ['Entwurf, der Thread arbeitet noch', 'entwurf'] : ['offen, wartet auf dich', 'wartet'])
      : pr.zustand === 'merged' ? ['übernommen', 'drin'] : ['verworfen', 'weg'];
    const kopfZ = el('div', 'pr-kopf'); kopfZ.append(el('span', 'pr-marke ' + art, marke), el('span', 'p-unter', uhrzeit(g.letzte)));
    const bringt = (pr.titel || g.titel || '').replace(/\s*\(#\d+\)\s*$/, '');
    const anzahl = g.prs.length > 1 ? ' (' + g.prs.length + ' Änderungen, ' + g.prs.filter(p => p.zustand === 'merged').length + ' übernommen)' : '';
    z.append(kopfZ, el('div', 'p-titel klein', g.titel), el('div', 'p-unter', (bringt && bringt !== g.titel ? 'Was es bringt: ' + bringt + ', ' : '') + (pr.repo ? 'im Projekt ' + pr.repo : '') + anzahl));
    const box = el('div', 'aktionen'); if (sicherLink(g.link)) linkKnopf(box, 'Zum Thread', g.link, true);
    if (/^https:\/\/github\.com\/FidG0\//.test(pr.url || '') && !(window.__handy && op && !op.entwurf)) linkKnopf(box, op && op.entwurf ? 'Entwurf ansehen' : 'Änderung ansehen', pr.url); // Handy: offene Änderung hat schon „In GitHub übernehmen“, kein zweiter Knopf aufs selbe Ziel
    if (op && !op.entwurf && /^https:\/\/github\.com\/FidG0\/[^/]+\/pull\/\d+$/.test(op.url || '')) ui().prKnopf?.(box, z, op.url);
    z.append(box); inhalt.append(z);
  }
  if (!liste.length) inhalt.append(el('div', 'p-unter', 'Gerade keine Cloud-Threads hier.'));
  panel.classList.remove('zu');
}
function zeigeRaum(key, hinfliegen) {
  if (hinfliegen) fliegeZu(raumMitte(RAUM[key]).setY(0.5), Math.max(kamera.zoom, zoomFuer(1.45)));
  if (key === 'mitte') { besprechungZeigen(); return; } // 22.12.: der Raum zeigt immer den Stand der Besprechung, auch nach einem Neustart
  gewaehlterRaum = key; gewaehlt = null;
  const r = RAUM[key];
  const liste = daten.agenten.filter(a => key === 'empfang' ? a.zustand === 'braucht_dich' : key === 'lounge' ? a.zustand === 'fertig' : key === 'mitte' ? (meeting && meeting.reihe.includes(a.id)) : a.abteilung === key);
  inhalt.replaceChildren();
  const kopf = el('div', 'p-kopf'), av = el('div', 'p-avatar'); av.style.background = `linear-gradient(145deg, ${hex(r.farbe)}, #1b2030)`;
  const tokTxt = ui().raumTokenText?.(key) || '';
  const tx = el('div'); tx.append(el('div', 'p-titel', r.name), el('div', 'p-unter', liste.length + (liste.length === 1 ? ' Agent' : ' Agenten') + (tokTxt ? ' · ' + tokTxt : ''))); kopf.append(av, tx); inhalt.append(kopf);
  if (key === 'lounge') {
    const z = daten.zaehler || {}, gst = daten.geister || [], prs = gst.flatMap(g => g.prs || []);
    const bil = el('div', 'bilanz');
    for (const [zahl, txt] of [[z.fertig || 0, 'heute fertig'], [(z.arbeitet || 0) + (z.bereit || 0), 'gerade im Haus'], [gst.length, 'Cloud-Threads'], [prs.filter(p => p.zustand === 'merged').length, 'Änderungen übernommen']]) { const k = el('div', 'bilanz-k'); k.append(el('b', null, String(zahl)), el('span', null, txt)); bil.append(k); }
    inhalt.append(el('h4', null, 'Heute'), bil, el('h4', null, 'Fertig und in der Pause'));
  }
  const b = el('div', 'raumliste');
  if (!liste.length) b.append(el('div', 'p-unter', key === 'empfang' ? 'Niemand wartet auf dich.' : key === 'mitte' ? 'Starte oben die Besprechung.' : 'Gerade niemand hier.'));
  for (const a of liste) { const z = el('div', 'zeile'), p = el('i', 'punkt'); p.style.background = hex(ZUST_FARBE[a.zustand]); const t = el('div'); t.append(el('div', null, (a.name ? a.name + ' · ' : '') + a.titel), el('div', 'p-unter', modellKurz(a) + ' · ' + (a.jetzt || zustandText(a.zustand)))); z.append(p, t); z.onclick = () => waehle(a.id); b.append(z); }
  const gz = (daten.geister || []).filter(g => g.abteilung === key).length;
  if (gz) { const z = el('div', 'zeile'), p = el('i', 'punkt'); p.style.background = '#8fd0ff'; const t = el('div'); t.append(el('div', null, '☁ ' + gz + ' Cloud-Threads'), el('div', 'p-unter', 'antippen für die Liste')); z.append(p, t); z.onclick = () => zeigeGeister(key); b.append(z); }
  inhalt.append(b); panel.classList.remove('zu');
}

// ================================================================ Besprechung
const knopf = document.getElementById('meeting');
knopf.onclick = () => {
  Ton.start();
  if (meeting) return meetingEnde();
  // v3: fertige Threads sitzen mit am Tisch und sind zuerst dran. Je Thread eine Figur, keine Codex-Einzelprüfungen.
  const gesehen = new Set(), proThread = daten.agenten.filter(a => a.art === 'claude').sort((x, y) => (y.lebt ? 1 : 0) - (x.lebt ? 1 : 0) || y.letzte - x.letzte)
    .filter(a => { const k = a.thread || a.id; if (gesehen.has(k)) return false; gesehen.add(k); return true; });
  const reihe = [...proThread.filter(a => a.zustand === 'fertig').slice(0, 6), ...proThread.filter(a => a.zustand !== 'fertig')].slice(0, 10).map(a => a.id);
  if (!reihe.length) { protokoll = null; zeigeProtokoll(); protokollHolen(); return; }
  for (const k of Object.keys(abgeholtAlle)) delete abgeholtAlle[k];
  meeting = { reihe, index: -1, naechste: uhr.elapsedTime + 5 };
  knopf.textContent = 'Besprechung beenden'; Ton.gong();
  for (const f of figuren.values()) f.blaseObj.visible = false;
  verteile(); fliegeZu(raumMitte(RAUM.mitte).setY(0.5), Math.max(kamera.zoom, zoomFuer(1.5)));
  protokoll = null; zeigeProtokoll();
  protokollHolen();
};
let protokollZeit = 0;
function besprechungZeigen() { zeigeProtokoll(); if (!meeting && Date.now() - protokollZeit > 60000) protokollHolen(); }
function standZeile(box, tisch) { // was die Besprechung wirklich getan hat, liegt auf der Platte und übersteht Neustarts
  if (!('verlauf' in tisch)) return;
  const uhrzeit = s => { const d = new Date(s * 1000), h = new Date(); return (d.toDateString() === h.toDateString() ? 'heute ' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ') + d.toLocaleTimeString('de-DE', { hour: 'numeric', minute: '2-digit' }); };
  const jetzt = new Date().toTimeString().slice(0, 5), kurz = z => z.replace(/^0/, ''), heute = tisch.zeiten.find(z => z > jetzt), an = protokoll.schalter && protokoll.schalter.beschluesse_eintragen, l = tisch.zuletzt;
  const d = el('div', 'bsl-stand');
  d.append(el('b', null, l ? 'Zuletzt weitergegeben: ' + uhrzeit(l.zeit) + (l.neu ? ', ' + l.neu + (l.neu === 1 ? ' Beschluss' : ' Beschlüsse') : ', nichts Neues') : 'Noch nichts weitergegeben'),
    el('span', null, an === false ? 'Die automatische Weitergabe ist aus.' : 'Nächstes Mal ' + (heute ? 'heute ' + kurz(heute) : 'morgen ' + kurz(tisch.zeiten[0])) + ', ohne dass du etwas drückst.'));
  box.append(d);
  if (tisch.verlauf.length) {
    const f = tisch.verlauf.filter(e => e.folge !== 'wartet auf den Projektlauf').length, v = el('details', 'bsp-spaeter'); v.append(el('summary', null, 'Was daraus wurde: ' + f + ' von ' + tisch.verlauf.length + ' umgesetzt'));
    for (const e of tisch.verlauf) { const z = el('div', 'bsl-lehre'); z.append(el('b', null, e.projekt), document.createTextNode((e.beschluss === 'abschliessen' ? 'Abschließen: ' : e.beschluss === 'fortfuehren' ? 'Weitermachen: ' : 'Nachsehen: ') + e.titel + ' → ' + e.folge)); v.append(z); }
    box.append(v);
  }
}
function protokollHolen() {
  protokollZeit = Date.now();
  fetch('/api/besprechung', { cache: 'no-store' }).then(r => r.json()).then(b => {
    protokoll = b;
    for (const e of b.entwuerfe || []) if (e.geschaerft && typeof e.geschaerft === 'string' && !fertigePrompts[e.agent]) { fertigePrompts[e.agent] = e.geschaerft; promptFassung[e.agent] = JSON.stringify(e.abschnitte); }
  })
    .catch(() => { protokoll = { fehler: 'Keine Verbindung zum PC.', funde: [], entwuerfe: [] }; })
    .finally(() => { if (gewaehlterRaum === 'protokoll') zeigeProtokoll(); });
}
// ---------- Protokoll: Berichte, Pruefung, neue Masterprompts, Verteilen
const fertigePrompts = {}, promptLaeuft = new Set(), entwurfOffen = new Set(), abgeholtAlle = {}, vorschauOffen = new Set();
async function kopiere(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  try { const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.append(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch { return false; }
}
async function post(url, daten) {
  try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Haus': '1' }, body: JSON.stringify(daten) }); return await r.json(); }
  catch (e) { return { fehler: 'keine Verbindung zum PC' }; }
}
async function schaerfen(e, knopfEl, erg) {
  if (promptLaeuft.has(e.agent)) return;
  promptLaeuft.add(e.agent); entwurfOffen.add(e.agent);
  knopfEl.disabled = true; knopfEl.textContent = 'ChatGPT schreibt …'; erg.replaceChildren(el('div', 'p-unter hinweis-klein lade', 'ChatGPT bekommt nur diesen Entwurf, ohne Namen, Pfade, Links und Konten. Dauert etwa 20 Sekunden.'));
  const r = await post('/api/masterprompt', e);
  promptLaeuft.delete(e.agent);
  if (r.text) { fertigePrompts[e.agent] = r.text; promptFassung[e.agent] = JSON.stringify(e.abschnitte); gesendetText[e.agent] = r.gesendet || ''; } else promptFehler[e.agent] = r.fehler || 'unbekannt';
  if (r.text) Ton.neu();
  // Das Panel kann inzwischen neu gebaut worden sein: dann frisch zeichnen
  if (!erg.isConnected) { if (gewaehlterRaum === 'protokoll') zeigeProtokoll(); return; }
  knopfEl.disabled = false;
  if (r.text) { knopfEl.textContent = 'Neu schärfen'; zeigePrompt(e, erg); }
  else { knopfEl.textContent = 'Nochmal versuchen'; erg.replaceChildren(el('div', 'p-unter hinweis-klein', 'Ging nicht: ' + r.fehler)); }
}
const promptFehler = {}, gesendetText = {}, promptFassung = {};
function zeigePrompt(e, erg) {
  const t = fertigePrompts[e.agent]; erg.replaceChildren();
  const pre = el('pre', 'prompt-text', t); erg.append(pre);
  if (gesendetText[e.agent]) { const g = el('details', 'gesendet'); g.append(el('summary', null, 'Das hat ChatGPT bekommen'), el('pre', null, gesendetText[e.agent])); erg.append(g); }
  const ak = el('div', 'aktionen');
  if (sicherLink(e.link)) { const k = el('button', 'knopf haupt', 'Kopieren und hinspringen'); k.onclick = async () => { if (!(await kopiere(t))) { k.textContent = 'Kopieren ging nicht, Text oben markieren'; return; } Ton.neu(); open(e.link, '_blank'); k.textContent = 'Kopiert, dort Strg+V'; }; ak.append(k); }
  const kp = el('button', 'knopf', 'Nur kopieren'); kp.onclick = async () => { kp.textContent = (await kopiere(t)) ? 'Kopiert' : 'Ging nicht, Text oben markieren'; }; ak.append(kp);
  erg.append(ak);
}
let protokoll = null;
const BESCHLUSS = { braucht_dich: ['Braucht dich', '!'], fortfuehren: ['Geht weiter', '▶'], abschliessen: ['Kann zu', '✓'], nachsehen: ['Nachsehen', '?'], laeuft: ['Läuft', '•'] };
const threadVon = id => ((protokoll && protokoll.tisch && protokoll.tisch.threads) || []).find(g => g.agenten.includes(id));
const beschlussVon = g => g.beschluss;
function tischBlock(box, tisch) {
  if (tisch.fehler) { box.append(el('div', 'aus-hinweis', 'Beschlüsse gingen nicht: ' + tisch.fehler)); return; }
  const fertigGegeben = tisch.threads.filter(g => g.gegeben && g.beschluss !== 'laeuft'), offen = tisch.threads.filter(g => g.beschluss !== 'laeuft' && !g.gegeben), laufend = tisch.threads.filter(g => g.beschluss === 'laeuft');
  standZeile(box, tisch);
  const zahl = k => offen.filter(g => beschlussVon(g) === k).length;
  const kopf = el('div', 'bsl-zahlen');
  for (const k of ['braucht_dich', 'fortfuehren', 'abschliessen', 'nachsehen']) { if (k === 'nachsehen' && !zahl(k)) continue; const c = el('div', 'bsl-zahl b-' + k); c.append(el('b', null, String(zahl(k))), el('span', null, BESCHLUSS[k][0])); kopf.append(c); }
  box.append(kopf, el('h4', null, 'Beschlüsse'));
  if (!offen.length) box.append(el('div', 'p-unter', 'Alles beschlossen und weitergegeben.'));
  for (const g of offen) {
    const b = beschlussVon(g), d = el('div', 'bsl b-' + b), t = el('div', 'bsl-kopf');
    t.append(el('span', 'bsl-marke', BESCHLUSS[b][0]), el('span', 'bsl-wer', (g.namen[0] || 'Agent') + ' · ' + g.projekt));
    d.append(t, el('div', 'bsl-titel', g.titel)); if (g.kurz) d.append(el('div', 'bsl-bericht', g.kurz));
    d.append(el('div', 'bsl-grund', (b === 'braucht_dich' && !g.von_marvin ? 'Zu tun: ' : 'Warum: ') + (g.von_marvin ? 'von dir so entschieden' : g.grund) + (g.weitergebbar || b === 'braucht_dich' ? '' : '. Einzelne Sitzung ohne Projekt, bitte selbst ansehen.')));
    const ak = el('div', 'aktionen');
    if (g.weitergebbar && !window.__handy) for (const [k, txt] of [['abschliessen', 'Abschließen'], ['fortfuehren', 'Weitermachen']]) {
      const kn = el('button', 'knopf' + (b === k ? ' gewaehlt' : ''), txt); kn.setAttribute('aria-pressed', String(b === k));
      kn.onclick = async () => {
        Ton.klick(); kn.disabled = true; const r = await post('/api/beschluss', { thread: g.id, beschluss: k });
        if (r.ok) { g.beschluss = k; g.von_marvin = true; zeigeProtokoll(); } else { kn.disabled = false; kn.textContent = r.fehler || 'Ging nicht'; }
      }; ak.append(kn);
    }
    if (sicherLink(g.link)) linkKnopf(ak, b === 'braucht_dich' ? 'Antworten' : 'Ansehen', g.link, b === 'braucht_dich');
    d.append(ak); box.append(d);
  }
  const an = protokoll.schalter && protokoll.schalter.beschluesse_eintragen, n = offen.filter(g => g.weitergebbar && ['abschliessen', 'fortfuehren', 'nachsehen'].includes(beschlussVon(g))).length;
  if (n && window.__handy) box.append(el('div', 'bsl-grund bsl-auto', 'Geht von allein raus, täglich um ' + tisch.zeiten.map(z => z.replace(/^0/, '')).join(' und ') + '. Umstellen kannst du am PC.'));
  else if (n) { const k = el('button', 'knopf haupt bsl-los', n + (n === 1 ? ' Beschluss' : ' Beschlüsse') + ' jetzt weitergeben'); k.disabled = !an;
    k.onclick = async () => {
      Ton.klick(); k.disabled = true; const r = await post('/api/beschluesse_geben', {});
      if (r.ok) { for (const g of offen) if (g.weitergebbar && g.beschluss !== 'braucht_dich') g.gegeben = Date.now() / 1000; zeigeProtokoll(); } else { k.disabled = false; k.textContent = r.fehler || 'Ging nicht'; }
    }; box.append(k);
    if (an) box.append(el('div', 'bsl-grund bsl-auto', 'Geht sonst von allein raus, täglich um ' + tisch.zeiten.map(z => z.replace(/^0/, '')).join(' und ') + '.')); }
  if (fertigGegeben.length) { const d = el('details', 'bsp-spaeter'); d.append(el('summary', null, 'Schon weitergegeben (' + fertigGegeben.length + ')')); for (const g of fertigGegeben) d.append(el('div', 'bsl-lehre', BESCHLUSS[g.beschluss][0] + ': ' + g.titel)); box.append(d); }
  if (tisch.gemeinsam.length) {
    box.append(el('h4', null, 'Müssen sich absprechen'));
    for (const x of tisch.gemeinsam) box.append(el('div', 'bsl-lehre', x.threads.map(id => (tisch.threads.find(g => g.id === id) || {}).titel || 'Thread').join(' und ') + ' ändern beide „' + x.datei + '“.'));
  }
  if (tisch.lehren.length) {
    box.append(el('h4', null, 'Neu gelernt, gilt für alle'));
    const zeile = x => { const z = el('div', 'bsl-lehre'); z.append(el('b', null, x.von === 'alle' ? 'Alle' : x.von), document.createTextNode(x.text)); return z; };
    const neu = tisch.lehren.slice().reverse(); for (const x of neu.slice(0, 3)) box.append(zeile(x));
    if (neu.length > 3) { const d = el('details', 'bsp-spaeter'); d.append(el('summary', null, 'Weitere ' + (neu.length - 3) + ' Lehren seit gestern')); for (const x of neu.slice(3)) d.append(zeile(x)); box.append(d); }
  }
  if (laufend.length) { const d = el('details', 'bsp-spaeter'); d.append(el('summary', null, laufend.length + ' arbeiten gerade, kein Beschluss nötig')); for (const g of laufend) d.append(el('div', 'bsl-lehre', g.titel)); box.append(d); }
}
const FUND_ZEICHEN = { wartet: '!', pr: '⇅', vergessen: '?', liegt: '…', lang: '⏱', veraltet: '⌛', doppelt: '≡', post: '✉', check: '☑' };
function zeigeProtokoll() {
  gewaehlterRaum = 'protokoll'; gewaehlt = null;
  inhalt.replaceChildren();
  const kopf = el('div', 'p-kopf'), av = el('div', 'p-avatar', '✦'); av.style.background = 'linear-gradient(145deg,#ffc845,#7d6bff)';
  const tx = el('div'); tx.append(el('div', 'p-titel', 'Besprechung'), el('div', 'p-unter', meeting ? (meeting.reihe.length + ' Agenten am Tisch') : 'Ergebnis')); kopf.append(av, tx);
  const stufe = meeting ? (!meeting.fertig ? 0 : !protokoll ? 1 : Object.keys(abgeholtAlle).length ? 3 : 2) : Object.keys(abgeholtAlle).length ? 4 : Object.keys(fertigePrompts).length ? 3 : 2;
  const sch = el('div', 'schritte');
  ['Berichte', 'Prüfen', 'Masterprompts', 'Verteilen'].forEach((n, i) => sch.append(el('span', i < stufe ? 'ok' : i === stufe ? 'an' : '', n)));
  inhalt.append(kopf); if (meeting && !meeting.fertig) inhalt.append(sch); inhalt.append(el('div', 'p-protokoll'));
  const box = el('div', 'protokoll'); inhalt.append(box);
  if (!protokoll) { box.append(el('div', 'p-unter', 'Ich gehe alle Threads, offenen Pull Requests und Offene-Punkte-Listen durch …')); panel.classList.remove('zu'); return; }
  if (protokoll.fehler) { const f = el('div', 'aus-hinweis', 'Prüfung ging schief: ' + protokoll.fehler + ' '); const w = el('button', 'knopf', 'Nochmal prüfen'); w.onclick = () => { protokoll = null; zeigeProtokoll(); protokollHolen(); }; f.append(w); box.append(f); }
  for (const q of protokoll.quellen_fehler || []) box.append(el('div', 'aus-hinweis', 'Nicht geprüft: ' + q));
  // Besprechung v2 (17.12., Marvin: zu verwirrend): oben EINE Aussage, dann nur was dich braucht, Rest eingeklappt
  const z = protokoll.zahl || {}, pz = protokoll.punkte_zahl || {};
  const dran = (protokoll.funde || []).filter(f => f.art === 'wartet' || f.art === 'pr');
  const rest = (protokoll.funde || []).filter(f => f.art !== 'wartet' && f.art !== 'pr'), wichtig = rest.filter(f => f.wichtig >= 3), spaeter = rest.filter(f => !(f.wichtig >= 3));
  // Threads, die oben unter „Braucht dich“ stehen, zählen mit. Sonst steht hier „Nichts wartet auf dich“, obwohl oben einer wartet.
  const obenOffen = ((protokoll.tisch && protokoll.tisch.threads) || []).filter(g => g.beschluss === 'braucht_dich' && !g.gegeben && !dran.some(f => f.agent && g.agenten.includes(f.agent))).length, wartet = dran.length + obenOffen;
  if (protokoll.tisch) tischBlock(box, protokoll.tisch);
  const held = el('div', 'bsp-held' + (wartet ? ' rot' : ' gruen'));
  held.append(el('b', null, wartet ? String(wartet) : '✓'), el('span', null, wartet ? (wartet === 1 ? 'Sache braucht dich' : 'Sachen brauchen dich') + (obenOffen ? ', ' + (dran.length ? obenOffen + ' davon ' : '') + 'oben bei den Beschlüssen' : '') : 'Nichts wartet auf dich'));
  box.append(held);
  const fundKarte = f => {
    const d = el('div', 'fund f-' + f.art), i = el('i', null, FUND_ZEICHEN[f.art] || '•'), t = el('div'), tt = el('div', 't', f.titel);
    tt.append(el('span', 'wer wer-' + f.wer, f.wer)); t.append(tt, el('div', 'x', f.text));
    if (sicherLink(f.link) || /^https:\/\/github\.com\/FidG0\//.test(f.link || '')) { const a2 = el('div', 'aktionen'); a2.style.margin = '6px 0 0'; linkKnopf(a2, f.art === 'pr' ? 'Ansehen und übernehmen' : 'Antworten', f.link); t.append(a2); }
    d.append(i, t); return d;
  };
  for (const f of dran) box.append(fundKarte(f));
  if (wichtig.length) { box.append(el('h4', null, 'Wichtig, Claude kümmert sich')); for (const f of wichtig) box.append(fundKarte(f)); }
  if (spaeter.length) {
    const d = el('details', 'bsp-spaeter'); d.append(el('summary', null, 'Später ansehen (' + spaeter.length + '): liegen geblieben, veraltet, Post'));
    for (const f of spaeter.slice(0, 12)) d.append(fundKarte(f));
    box.append(d);
  }
  if (!protokoll.fehler) box.append(el('div', 'p-unter hinweis-klein', `Geprüft: ${daten.agenten.filter(a => a.lebt).length} Agenten, ${(daten.geister || []).length} Cloud-Threads, ${protokoll.prs_offen} Änderungen, ${(pz.Marvin || 0) + (pz.Claude || 0) + (pz.Codex || 0) + (pz.Chef || 0)} offene Punkte.`));
  const ki = protokoll.schalter && protokoll.schalter.masterprompts_ki;
  if ((protokoll.entwuerfe || []).length) box.append(el('h4', null, 'Nächster Auftrag je Agent (' + protokoll.entwuerfe.length + ')'), el('div', 'p-unter hinweis-klein', 'Aufklappen, prüfen, dann „Kopieren und hinspringen“ und im Thread einfügen.'));
  for (const e of protokoll.entwuerfe || []) {
    if (fertigePrompts[e.agent] && promptFassung[e.agent] !== JSON.stringify(e.abschnitte)) { delete fertigePrompts[e.agent]; delete abgeholtAlle[e.agent]; }
    const d = el('details', 'entwurf'), sm = el('summary', null, (e.name || 'Agent') + ' · ' + e.titel); d.append(sm);
    sm.append(el('small', null, abgeholtAlle[e.agent] ? 'abgeholt' : fertigePrompts[e.agent] ? 'mit ChatGPT geschärft' : promptLaeuft.has(e.agent) ? 'wird geschärft' : 'Entwurf'));
    d.open = entwurfOffen.has(e.agent); d.ontoggle = () => { if (d.open) entwurfOffen.add(e.agent); else entwurfOffen.delete(e.agent); };
    const dl = el('dl'); for (const [k, v] of e.abschnitte) dl.append(el('dt', null, k), el('dd', null, glatt(v))); d.append(dl);
    const ak = el('div', 'aktionen');
    const kp = el('button', 'knopf haupt', sicherLink(e.link) ? 'Kopieren und hinspringen' : 'Kopieren'); kp.onclick = async () => { try { await navigator.clipboard.writeText(e.abschnitte.map(([k, v]) => k + ': ' + glatt(v)).join('\n')); kp.textContent = 'Kopiert'; Ton.klick(); } catch {} if (sicherLink(e.link)) window.open(e.link, '_blank', 'noopener'); }; ak.append(kp);
    const sch2 = el('button', 'knopf', fertigePrompts[e.agent] ? 'Neu schärfen' : 'Mit ChatGPT schärfen'); sch2.disabled = !ki; if (ki) ak.append(sch2); // aus = kein toter Knopf
    const erg = el('div', 'prompt-erg');
    sch2.classList.add('knopf-schaerfen');
    // Erst zeigen, was rausgeht, dann senden (nur wenn der Server die Vorschau liefert). Übersteht das Neuzeichnen des Panels.
    const zeigeVorschau = () => {
      const v = el('div', 'vorschau'); v.append(el('div', 'p-unter hinweis-klein', 'Genau das geht an ChatGPT, ohne Namen, Pfade, Links und Konten:'), el('pre', 'prompt-text', e.vorschau));
      const ja = el('button', 'knopf haupt', 'So senden'), nein = el('button', 'knopf', 'Abbrechen'), ak3 = el('div', 'aktionen');
      ja.onclick = () => { vorschauOffen.delete(e.agent); schaerfen(e, sch2, erg); }; nein.onclick = () => { vorschauOffen.delete(e.agent); erg.replaceChildren(); sch2.disabled = false; };
      ak3.append(ja, nein); v.append(ak3); erg.replaceChildren(v); sch2.disabled = true;
    };
    sch2.onclick = () => {
      if (!e.vorschau || fertigePrompts[e.agent]) return schaerfen(e, sch2, erg);
      entwurfOffen.add(e.agent); vorschauOffen.add(e.agent); zeigeVorschau();
    };
    d.append(ak, erg); box.append(d);
    if (fertigePrompts[e.agent]) zeigePrompt(e, erg);
    else if (vorschauOffen.has(e.agent) && e.vorschau) zeigeVorschau();
    else if (promptLaeuft.has(e.agent)) { sch2.disabled = true; sch2.textContent = 'ChatGPT schreibt …'; erg.append(el('div', 'p-unter hinweis-klein lade', 'ChatGPT schreibt noch …')); }
  }
  if ((protokoll.entwuerfe || []).length && ki) {
    const alle = el('button', 'knopf haupt', 'Alle mit ChatGPT schärfen'); alle.style.marginTop = '4px';
    const alleVorschau = el('details', 'gesendet'); alleVorschau.append(el('summary', null, 'Vorher ansehen: das geht an ChatGPT'), el('pre', null, (protokoll.entwuerfe || []).filter(e => !fertigePrompts[e.agent]).map(e => e.vorschau || '(ohne Vorschau)').join('\n\n----\n\n')));
    if ((protokoll.entwuerfe || []).some(e => e.vorschau)) box.append(alleVorschau);
    alle.onclick = async () => {
      if ((protokoll.entwuerfe || []).some(e => e.vorschau) && !alle.dataset.ok) { alle.dataset.ok = '1'; alleVorschau.open = true; alle.textContent = 'Gesehen, jetzt alle senden'; return; }
      alle.disabled = true; alle.textContent = 'ChatGPT schreibt alle …'; for (const e of protokoll.entwuerfe) { if (fertigePrompts[e.agent]) continue; entwurfOffen.add(e.agent); if (gewaehlterRaum === 'protokoll') zeigeProtokoll(); const knopfEl = [...inhalt.querySelectorAll('.knopf-schaerfen')][protokoll.entwuerfe.indexOf(e)]; const erg = knopfEl ? knopfEl.parentElement.nextElementSibling : el('div'); await schaerfen(e, knopfEl || el('button'), erg); } if (gewaehlterRaum === 'protokoll') zeigeProtokoll(); };
    box.append(alle);
  }
  const anBox = el('details', 'bsp-spaeter'); anBox.append(el('summary', null, 'Nachricht an alle Threads')); box.append(anBox);
  const an = el('div', 'auftrag'), ta = el('textarea'); ta.placeholder = 'Nachricht an alle, zum Beispiel: Ab heute zuerst Bild zeigen, dann einbauen …'; ta.value = entwurfText.__alle || ''; ta.oninput = () => { entwurfText.__alle = ta.value; };
  const ak2 = el('div', 'aktionen'), info = el('div', 'p-unter hinweis-klein', 'Landet in deiner Gehirn-Inbox. Jeder Thread liest sie beim Start und setzt es um.');
  const send = el('button', 'knopf haupt', 'An alle schicken');
  send.onclick = async () => {
    if (!ta.value.trim()) { ta.focus(); return; }
    send.disabled = true; info.textContent = 'Schicke …';
    const r = await post('/api/an_alle', { text: ta.value });
    if (r.ok) { info.textContent = 'Steht jetzt in deiner Inbox: ' + r.zeile; ta.value = entwurfText.__alle = ''; Ton.neu(); } else { info.textContent = 'Ging nicht: ' + (r.fehler || 'unbekannt'); }
    send.disabled = false;
  };
  ak2.append(send); an.append(ta, ak2, info); anBox.append(an);
  panel.classList.remove('zu');
}
// Nach den Berichten bleiben alle sitzen. Ist ein Prompt geschärft, holt sich der Agent seine Karte in der Tischmitte ab.
function karteVon(f) {
  if (!f.karteHand) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.28), new THREE.MeshStandardMaterial({ color: 0xffe7a0, emissive: 0xffc845, emissiveIntensity: 0.9 })); m.position.set(0, -0.36, 0.08); m.visible = false; f.ellbogen[1].add(m); f.karteHand = m; }
  return f.karteHand;
}
function direktNach(f, slot) { f.weg = [weltPunkt('mitte', slot.pos)]; f.zielSlot = slot; f.sitzt = false; }
function abholSchritt(t) {
  const m = meeting;
  if (m.holt) {
    const f = figuren.get(m.holt.id);
    if (!f) { m.holt = null; return; }
    if (f.weg.length) return;
    if (m.holt.phase === 'hin') { m.holt.phase = 'nimmt'; m.holt.bis = t + 1.4; return; }
    if (m.holt.phase === 'nimmt') { if (t < m.holt.bis) return; karteVon(f).visible = true; Ton.klick(); m.holt.phase = 'zurueck'; direktNach(f, m.holt.slot); return; }
    abgeholtAlle[m.holt.id] = true; f.ausflug = null; f.stamm = { key: 'mitte', slot: m.holt.slot }; m.holt = null; Ton.neu();
    setTimeout(() => { if (f.karteHand) f.karteHand.visible = false; }, 6000);
    if (gewaehlterRaum === 'protokoll') zeigeProtokoll();
    return;
  }
  const id = m.reihe.find(x => fertigePrompts[x] && !abgeholtAlle[x]);
  if (id) {
    const f = figuren.get(id);
    if (!f || !f.zielSlot || f.weg.length) { if (!f) abgeholtAlle[id] = true; return; }
    const slot = f.zielSlot, p = slot.pos.clone().multiplyScalar(0.6);
    m.holt = { id, phase: 'hin', slot }; f.ausflug = { phase: 'abholen' }; f.stamm = { key: 'mitte', slot };
    direktNach(f, { pos: p, blick: Math.atan2(-p.x, -p.z), sitzt: false });
    return;
  }
  // Kein Automatik-Ende: alle bleiben sitzen, bis Marvin "Besprechung beenden" drückt
}
function meetingEnde() { meeting = null; for (const f of figuren.values()) if (f.ausflug && f.ausflug.phase === 'abholen') f.ausflug = null; if (gewaehlterRaum === 'protokoll') zeigeProtokoll(); knopf.textContent = 'Besprechung starten'; for (const f of figuren.values()) f.blase.className = 'blase'; daten.agenten.forEach(aktualisiereFigur); verteile(); }
function meetingSchritt(t) {
  if (!meeting || t < meeting.naechste) return;
  // erst sprechen, wenn alle sitzen
  if (meeting.index < 0 && meeting.reihe.some(id => { const f = figuren.get(id); return f && f.weg.length; }) && t < meeting.naechste + 12) { meeting.naechste = t + 0.5; return; }
  if (meeting.fertig) { meeting.naechste = t + 0.3; abholSchritt(t); return; }
  for (const f of figuren.values()) f.blaseObj.visible = false;
  meeting.index++;
  if (meeting.index === 0 && gewaehlterRaum === 'protokoll') zeigeProtokoll();
  if (meeting.index >= meeting.reihe.length) { meeting.fertig = true; if (gewaehlterRaum === 'protokoll') zeigeProtokoll(); return; }
  const a = daten.agenten.find(x => x.id === meeting.reihe[meeting.index]), f = figuren.get(meeting.reihe[meeting.index]);
  if (!a || !f) { meeting.naechste = t; return; }
  const zuletzt = (a.ereignisse || []).filter(e => e.art === 'sagt').slice(-1)[0];
  f.blase.className = 'blase meeting'; f.blase.replaceChildren();
  const zeile = (k, v) => { const b = document.createElement('b'); b.textContent = k; f.blase.append(b, document.createTextNode(v)); };
  const tg = threadVon(a.id), tb = tg && beschlussVon(tg);
  if (tg && tb !== 'laeuft') { zeile('Ergebnis', tg.kurz ? tg.kurz.slice(0, 120) : 'kein Bericht'); zeile('Vorschlag', BESCHLUSS[tb][0] + ', ' + tg.grund.slice(0, 90)); }
  else zeile('Zuletzt', zuletzt ? glatt(zuletzt.text).slice(0, 110) : 'noch nichts berichtet'); if (!tg || tb === 'laeuft') zeile('Jetzt', a.jetzt || 'denkt nach'); if (!tg || tb === 'laeuft') zeile('Blocker', a.zustand === 'braucht_dich' ? 'wartet auf dich' : 'keiner');
  f.blaseObj.visible = true; meeting.sprecher = a.id; meeting.naechste = t + 5.5; Ton.kling(1046, 0.05, 0.6);
}

// ================================================================ Klicks und Knoepfe
const strahl = new THREE.Raycaster(), maus = new THREE.Vector2(); let runter = null, schwebt = null, schwebTakt = 0;
renderer.domElement.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || performance.now() - schwebTakt < 60) return; schwebTakt = performance.now();
  maus.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); strahl.setFromCamera(maus, kamera);
  const hit = strahl.intersectObjects(klickbar, false)[0];
  schwebt = hit && hit.object.userData.agent || null; renderer.domElement.style.cursor = hit && (hit.object.userData.agent || hit.object.userData.geist) ? 'pointer' : '';
});
renderer.domElement.addEventListener('pointerdown', e => { runter = [e.clientX, e.clientY]; Ton.start(); });
renderer.domElement.addEventListener('pointerup', e => {
  if (!runter || Math.hypot(e.clientX - runter[0], e.clientY - runter[1]) > 6) return;
  maus.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); strahl.setFromCamera(maus, kamera);
  const hit = strahl.intersectObjects(klickbar, false)[0]; if (!hit) return;
  if (hit.object.userData.agent) waehle(hit.object.userData.agent);
  else if (hit.object.userData.geist) zeigeGeister(hit.object.userData.geist);
  else if (hit.object.userData.raum) { Ton.klick(); zeigeRaum(hit.object.userData.raum, true); }
});
const tonKnopf = document.getElementById('ton');
function tonZeigen() { tonKnopf.classList.toggle('an', Ton.an); tonKnopf.title = Ton.an ? 'Ton aus' : 'Ton an'; }
tonKnopf.onclick = () => { Ton.schalten(!Ton.an); tonZeigen(); Ton.klick(); }; tonZeigen();

// ================================================================ Bewegung (Posen werden weich ueberblendet)
function zielPose(f, a, t, laeuft) {
  const p = { lB: 0, rB: 0, lK: 0, rK: 0, lS: 0, rS: 0, lE: -0.12, rE: -0.12, lSz: -0.06, rSz: 0.06, rX: 0, rY: 0, kX: 0, kY: 0, y: 0 };
  const ph = f.phase, sofa = f.zielSlot && f.zielSlot.sofa;
  if (laeuft) {
    const s = Math.sin(t * 9 + ph), c = Math.cos(t * 9 + ph);
    p.lB = s * 0.62; p.rB = -s * 0.62; p.lK = Math.max(0, -c) * 0.9 + 0.08; p.rK = Math.max(0, c) * 0.9 + 0.08;
    p.lS = -s * 0.55; p.rS = s * 0.55; p.lE = -0.35; p.rE = -0.35; p.rY = s * 0.1; p.kY = -s * 0.06; p.rX = 0.06; p.y = Math.abs(s) * 0.05;
    return p;
  }
  if (a.schlaeft && f.sitzt && !sofa) { // Kopf auf den verschränkten Armen, tiefer langsamer Atem
    const atem = Math.sin(t * 0.9 + ph);
    p.lB = p.rB = -1.5; p.lK = p.rK = 1.45; p.y = -0.19; p.rX = 0.85 + atem * 0.02; p.kX = 0.05; p.kY = Math.cos(f.zielSlot.blick) < 0 ? -1.0 : 1.0;
    p.lS = p.rS = -2.22; p.lE = p.rE = 0; p.lSz = -0.3; p.rSz = 0.3; p.lEz = 1.45; p.rEz = -1.3; return p;
  }
  if (f.sitzt) {
    p.lB = p.rB = -1.5; p.lK = p.rK = 1.45; p.y = sofa ? -0.27 : -0.19;
    if (meeting && meeting.reihe.includes(a.id)) {
      if (meeting.sprecher === a.id) { p.lS = -0.7 + Math.sin(t * 4.2) * 0.35; p.lE = -0.9; p.rS = -0.5 + Math.cos(t * 3.1) * 0.3; p.rE = -0.7; p.lSz = -0.25; p.kY = Math.sin(t * 1.7) * 0.35; p.kX = Math.sin(t * 5) * 0.05; p.rX = 0.08; }
      else { p.lS = p.rS = -0.45; p.lE = p.rE = -0.9; const sp = figuren.get(meeting.sprecher); if (sp) { const d = sp.gruppe.position.clone().sub(f.gruppe.position); p.kY = THREE.MathUtils.clamp(winkelLerp(0, Math.atan2(d.x, d.z) - f.gruppe.rotation.y, 1), -0.9, 0.9); } }
    } else if (sofa) {
      p.rX = -0.28; p.lS = -0.3; p.lE = -0.5; p.lSz = -0.25;
      const schluck = (Math.sin(t * 0.45 + ph) > 0.85);
      p.rS = schluck ? -1.25 : -0.85; p.rE = schluck ? -1.75 : -1.1; p.kX = schluck ? -0.25 : Math.sin(t * 0.5 + ph) * 0.05; p.kY = Math.sin(t * 0.23 + ph) * 0.5;
    } else if (a.zustand === 'arbeitet' && (a.taetigkeit === 'liest' || a.taetigkeit === 'sucht' || a.taetigkeit === 'denkt' || a.taetigkeit === 'redet')) {
      // Lesen und Nachdenken: zurückgelehnt, eine Hand an der Maus, Kopf wandert über den Bildschirm
      p.rX = a.taetigkeit === 'denkt' ? -0.1 : 0.04; p.lS = -0.45; p.lE = -1.0; p.rS = -0.55 + Math.sin(t * 2.1 + ph) * 0.03; p.rE = -1.05;
      p.kX = a.taetigkeit === 'denkt' ? -0.12 : 0.1 + Math.sin(t * 1.6 + ph) * 0.05; p.kY = Math.sin(t * (a.taetigkeit === 'sucht' ? 1.3 : 0.5) + ph) * 0.22;
      if (a.taetigkeit === 'denkt') { p.lS = -1.9; p.lE = -2.1; p.lSz = -0.35; }
    } else if (a.zustand === 'arbeitet') {
      // Tippen: Schultern vor, Unterarme zur Tastatur, Haende wippen, Kopf schaut auf den Bildschirm, ab und zu strecken
      p.rX = 0.14; p.lS = -0.55 + Math.sin(t * 13 + ph) * 0.05; p.rS = -0.55 + Math.cos(t * 12 + ph) * 0.05; p.lE = -1.05 + Math.sin(t * 17 + ph) * 0.08; p.rE = -1.05 + Math.cos(t * 15 + ph) * 0.08;
      p.lSz = -0.12; p.rSz = 0.12; p.kX = 0.08 + Math.sin(t * 0.9 + ph) * 0.04; p.kY = Math.sin(t * 0.37 + ph) * 0.15; p.rY = Math.sin(t * 0.5 + ph) * 0.04;
      const zyklus = (t + ph * 3) % 24;
      if (zyklus < 2.2) { const k = Math.sin(zyklus / 2.2 * Math.PI); p.lS = lerp(p.lS, -2.9, k); p.rS = lerp(p.rS, -2.9, k); p.lE = lerp(p.lE, -0.2, k); p.rE = lerp(p.rE, -0.2, k); p.rX = lerp(p.rX, -0.25, k); p.kX = lerp(p.kX, -0.3, k); }
    } else {
      p.rX = -0.12; p.lS = p.rS = -0.25; p.lE = p.rE = -0.7; p.kY = Math.sin(t * 0.3 + ph) * 0.6; p.kX = Math.sin(t * 0.2 + ph) * 0.06;
    }
    return p;
  }
  if (a.zustand === 'braucht_dich') {
    p.rSz = 2.55 + Math.sin(t * 7) * 0.35; p.rE = -0.3 + Math.sin(t * 7 + 1) * 0.3; p.lS = -0.1; p.y = Math.max(0, Math.sin(t * 4 + ph)) * 0.12; p.kX = -0.1; p.kY = Math.sin(t * 1.3) * 0.25; p.rY = Math.sin(t * 2) * 0.08;
    return p;
  }
  if (f.ausflug && f.ausflug.phase === 'da' && f.zielSlot && f.zielSlot.taetig) {
    if (f.ausflug.ziel === 'codex') { p.lS = -0.6 + Math.sin(t * 3.4 + ph) * 0.3; p.lE = -0.9; p.rS = -0.5 + Math.cos(t * 2.7 + ph) * 0.25; p.rE = -0.8; p.kY = Math.sin(t * 1.1 + ph) * 0.3; return p; }
    p.lS = p.rS = -0.75; p.lE = p.rE = -1.25; p.lSz = -0.18; p.rSz = 0.18; p.kX = 0.32 + Math.sin(t * 0.8 + ph) * 0.05; p.kY = Math.sin(t * 0.6 + ph) * 0.12; p.rX = 0.05;
    return p;
  }
  if (f.ausflug && f.ausflug.phase === 'da' && f.zielSlot && f.zielSlot.besuch) { p.lS = -0.4 + Math.sin(t * 3 + ph) * 0.25; p.lE = -0.8; p.kY = Math.sin(t * 0.9) * 0.2; p.kX = Math.sin(t * 6) * 0.03; return p; }
  // Stehen: atmen, Gewicht verlagern, umschauen
  p.rY = Math.sin(t * 0.4 + ph) * 0.07; p.kY = Math.sin(t * 0.33 + ph) * 0.5; p.lSz = -0.08 - Math.sin(t * 0.4 + ph) * 0.03; p.rSz = 0.08 - Math.sin(t * 0.4 + ph) * 0.03;
  p.lB = Math.sin(t * 0.4 + ph) * 0.04; p.rB = -p.lB; p.y = Math.sin(t * 1.6 + ph) * 0.01;
  return p;
}

// ================================================================ Kamera: hinfliegen, folgen, drehen
let flug = null, dreh = null, folgeId = null, leerSeit = performance.now(), kreisenErlaubt = window.__handy ? false : localStorage.getItem('haus_kreisen') !== '0';   // am Handy gibt es den Knopf nicht mehr
const sanft = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const zoomFuer = n => n * fH / 40;
// Links liegt das Dock, rechts (wenn offen) das Panel: Verschiebung, damit ein Punkt mitten im freien Bereich landet
function freiVersatz(z, panelOffen) {
  if (window.__neu && !panelOffen) { kamera.updateMatrixWorld(); const b = fH * innerWidth / innerHeight / z, h = fH / z, [l, r2, o, u] = window.__neu.rand(); const m = window.__neu.mitte(); return new THREE.Vector3().setFromMatrixColumn(kamera.matrixWorld, 0).multiplyScalar(m[0] - b * (l - r2) / 2 / innerWidth).add(new THREE.Vector3().setFromMatrixColumn(kamera.matrixWorld, 1).multiplyScalar(m[1] - h * (u - o) / 2 / innerHeight)); }
  kamera.updateMatrixWorld();
  const breite = fH * innerWidth / innerHeight / z, hoehe = fH / z;
  const rechts = new THREE.Vector3().setFromMatrixColumn(kamera.matrixWorld, 0), oben = new THREE.Vector3().setFromMatrixColumn(kamera.matrixWorld, 1);
  if (innerWidth > 1000) {
    const dock = document.getElementById('dock'), links = dock ? dock.getBoundingClientRect().right + 12 : 0;
    const vd = document.getElementById('verbrauch'), vdDa = vd && vd.offsetParent && !panelOffen;
    const re = panelOffen ? innerWidth - panel.getBoundingClientRect().left + 12 : vdDa ? innerWidth - vd.getBoundingClientRect().left + 12 : 0;
    return rechts.multiplyScalar(-breite * (links - re) / 2 / innerWidth);
  }
  return panelOffen ? oben.multiplyScalar(-hoehe * 0.28) : new THREE.Vector3();
}
function fliegeZu(punkt, zoom, dauer = 1.1, mitPanel = true) {
  // Das Panel deckt einen Teil des Bildes ab: Ziel so verschieben, dass es mitten im freien Bereich landet
  punkt = punkt.clone(); const z = zoom == null ? kamera.zoom : zoom; kamera.updateMatrixWorld();
  punkt.add(freiVersatz(z, mitPanel));
  flug = { k: 0, dauer, z0: steuer.target.clone(), z1: punkt.clone(), p0: kamera.position.clone(), zo0: kamera.zoom, zo1: zoom == null ? kamera.zoom : zoom }; }
function drehe(winkel) { const rest = dreh ? dreh.winkel - dreh.gemacht : 0; dreh = { k: 0, dauer: rest ? 0.7 : 0.8, winkel: winkel + rest, gemacht: 0 }; aktiv(); Ton.wusch(); }
function aktiv() { leerSeit = performance.now(); steuer.autoRotate = false; steuer.autoRotateSpeed = 0; }
const STANDARD_BLICK = new THREE.Spherical().setFromVector3(new THREE.Vector3(52, 43.5, 51));
function startAnsicht() {
  fliegeZu(new THREE.Vector3(0, -3.5, 1), zielZoom, 1.2, false); folgeId = null; dreh = null;
  const jetzt = new THREE.Spherical().setFromVector3(kamera.position.clone().sub(steuer.target));
  let dTheta = STANDARD_BLICK.theta - jetzt.theta; dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));   // kürzester Weg
  flug.blick = { r: jetzt.radius, phi0: jetzt.phi, phi1: STANDARD_BLICK.phi, th0: jetzt.theta, dth: dTheta };
}
steuer.addEventListener('start', () => { flug = null; folgeId = null; aktiv(); });
for (const ev of ['pointerdown', 'wheel', 'keydown', 'touchstart']) addEventListener(ev, aktiv, { passive: true });
function kameraSchritt(dt) {
  if (flug) {
    flug.k = Math.min(1, flug.k + dt / flug.dauer); const e = sanft(flug.k);
    const d = flug.z1.clone().sub(flug.z0).multiplyScalar(e);
    steuer.target.copy(flug.z0).add(d);
    if (flug.blick) { const b = flug.blick; kamera.position.setFromSphericalCoords(b.r, lerp(b.phi0, b.phi1, e), b.th0 + b.dth * e).add(steuer.target); }
    else kamera.position.copy(flug.p0).add(d);
    kamera.zoom = lerp(flug.zo0, flug.zo1, e); kamera.updateProjectionMatrix();
    if (flug.k >= 1) flug = null;
  } else if (folgeId) {
    const f = figuren.get(folgeId);
    if (f && f.gruppe.visible) { kamera.updateMatrixWorld(); const ziel = f.gruppe.position.clone().setY(0.8); ziel.add(freiVersatz(kamera.zoom, !panel.classList.contains('zu'))); const d = ziel.sub(steuer.target).multiplyScalar(Math.min(1, dt * 2.5)); steuer.target.add(d); kamera.position.add(d); }
  }
  if (dreh) {
    dreh.k = Math.min(1, dreh.k + dt / dreh.dauer); const soll = dreh.winkel * sanft(dreh.k), delta = soll - dreh.gemacht; dreh.gemacht = soll;
    const off = kamera.position.clone().sub(steuer.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), delta); kamera.position.copy(steuer.target).add(off);
    if (flug) flug.p0 = kamera.position.clone().sub(steuer.target.clone().sub(flug.z0));
    if (dreh.k >= 1) dreh = null;
  }
  if (kreisenErlaubt && !steuer.autoRotate && !gewaehlt && !meeting && !flug && !dreh && performance.now() - leerSeit > 40000) { steuer.autoRotate = true; steuer.autoRotateSpeed = 0; }
  if (steuer.autoRotate) steuer.autoRotateSpeed = Math.min(0.3, steuer.autoRotateSpeed + dt * 0.1);   // in 3 s sanft auf Tempo
  steuer.dampingFactor = 1 - Math.pow(1 - DAEMPF_60, Math.min(dt, 0.06) * 60);
}

document.getElementById('dreh-l').onclick = () => drehe(-Math.PI / 2);
document.getElementById('dreh-r').onclick = () => drehe(Math.PI / 2);
document.getElementById('heim').onclick = () => { panelZu(); startAnsicht(); Ton.wusch(); };
const kreisKnopf = document.getElementById('kreisen');
const kreisZeigen = () => kreisKnopf.classList.toggle('an', kreisenErlaubt);
kreisKnopf.onclick = () => { kreisenErlaubt = !kreisenErlaubt; localStorage.setItem('haus_kreisen', kreisenErlaubt ? '1' : '0'); kreisZeigen(); if (kreisenErlaubt) leerSeit = performance.now() - 39000; else aktiv(); Ton.klick(); }; kreisZeigen();
addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input,textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'q') drehe(-Math.PI / 2); else if (k === 'e') drehe(Math.PI / 2);
  else if (k === 'h') { panelZu(); startAnsicht(); }
  else if (k === 'escape') panelZu();
  else if (k === '/' || (k === 'f' && e.ctrlKey)) { e.preventDefault(); sucheEl.focus(); }
});
const hilfe = document.getElementById('hilfe-box');
document.getElementById('hilfe').onclick = () => { hilfe.classList.toggle('offen'); Ton.klick(); };
hilfe.onclick = e => { if (e.target === hilfe) hilfe.classList.remove('offen'); };
addEventListener('keydown', e => { if (e.key === '?' && !(e.target.closest && e.target.closest('input,textarea'))) hilfe.classList.toggle('offen'); });
const glocke = document.getElementById('glocke');
const glockeZeigen = () => glocke.classList.toggle('an', 'Notification' in window && Notification.permission === 'granted');
glocke.onclick = async () => {
  Ton.klick();
  let erlaubt = 'nicht da';
  try { if ('Notification' in window) erlaubt = await Notification.requestPermission(); } catch {}
  glockeZeigen();
  // In der App-Hülle lehnt Windows Meldungen oft ab: dann ehrlich sagen, wie die Glocke trotzdem meldet
  const h = document.getElementById('hinweis');
  if (window.__handy) { const r = erlaubt === 'granted' && window.__spiegel ? await window.__spiegel.pushAn() : null;
    h.textContent = erlaubt !== 'granted' ? 'Meldungen sind für die App gesperrt. In den Handy-Einstellungen unter Apps, Agenten-Haus, Benachrichtigungen erlauben.'
      : r === 'ok' ? 'Glocke an: Wartet jemand auf dich, meldet sich dein Handy, auch wenn die App zu ist (solange der PC läuft).'
      : 'Glocke an, aber nur solange die App offen ist: ' + (r || 'Push geht hier nicht.');
  } else
  h.textContent = erlaubt === 'granted' ? 'Glocke an: Wartet jemand auf dich, kommt eine Windows-Meldung.'
    : 'Windows-Meldungen sind hier gesperrt. Wartet jemand auf dich, hörst du einen Ruf und oben im Fenstertitel steht die Zahl.';
  clearTimeout(glocke._weg); glocke._weg = setTimeout(() => { if (h.textContent.startsWith('Glocke') || h.textContent.startsWith('Windows')) h.textContent = ''; }, 6000);
}; glockeZeigen();
const sucheEl = document.getElementById('suche'), trefferEl = document.getElementById('treffer'); let trefferIndex = 0;
function suchen() {
  const q = sucheEl.value.trim().toLowerCase(); trefferEl.replaceChildren(); trefferIndex = 0;
  if (!q) { trefferEl.classList.remove('offen'); return; }
  const liste = daten.agenten.filter(a => [a.name, a.titel, a.projekt, a.abteilung_name, modellKurz(a)].join(' ').toLowerCase().includes(q)).slice(0, 9);
  for (const [i, a] of liste.entries()) {
    const z = el('div', 'zeile' + (i ? '' : ' an')), p = el('i', 'punkt'); p.style.background = hex(ZUST_FARBE[a.zustand]);
    const t = el('div'); t.append(el('div', null, (a.name || '') + ' · ' + a.titel), el('div', 'p-unter', modellKurz(a) + ' · ' + zustandText(a.zustand)));
    z.append(p, t); z.onmousedown = e => { e.preventDefault(); waehle(a.id); sucheEl.value = ''; suchen(); sucheEl.blur(); }; trefferEl.append(z);
  }
  if (!liste.length) trefferEl.append(el('div', 'p-unter', 'Nichts gefunden.'));
  trefferEl.classList.add('offen');
}
sucheEl.addEventListener('input', suchen);
sucheEl.addEventListener('blur', () => setTimeout(() => trefferEl.classList.remove('offen'), 150));
sucheEl.addEventListener('keydown', e => {
  const z = [...trefferEl.querySelectorAll('.zeile')]; if (!z.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); z[trefferIndex].classList.remove('an'); trefferIndex = (trefferIndex + (e.key === 'ArrowDown' ? 1 : z.length - 1)) % z.length; z[trefferIndex].classList.add('an'); }
  if (e.key === 'Enter') z[trefferIndex].onmousedown(new Event('x'));
});

const uhr = new THREE.Clock(), uhrEl = document.getElementById('uhr');
let tippTakt = 0, introT = 0;
// Namensschilder entwirren: überlappen sich zwei, bleibt das wichtigere sichtbar (gewählt > braucht dich > arbeitet > wartet > fertig)
const RANG = { braucht_dich: 4, arbeitet: 3, bereit: 2, fertig: 1 };
let entwirrTakt = 0;
function entwirren() {
  const liste = [];
  for (const [id, f] of figuren) {
    if (!f.el.isConnected) continue;
    const a = f.daten || {};
    liste.push({ f, rang: (gewaehlt === id ? 9 : 0) + (RANG[a.zustand] || 0) + (a.rolle === 'teamleitung' ? 0.5 : 0) });
  }
  for (const g of document.querySelectorAll('.geistschild')) liste.push({ f: { el: g }, rang: 2.5 });
  liste.sort((x, y) => y.rang - x.rang);
  const frei = [];
  for (const f of figuren.values()) if (f.blase && f.blase.isConnected && f.blase.offsetWidth) frei.push(f.blase.getBoundingClientRect());
  for (const { f } of liste) {
    if (f.el.classList.contains('stumm') || f.el.classList.contains('fern')) { f.el.style.visibility = ''; continue; }
    const r = f.el.getBoundingClientRect();
    if (!r.width) continue;
    const stoesst = frei.some(o => r.left < o.right - 2 && r.right > o.left + 2 && r.top < o.bottom - 1 && r.bottom > o.top + 1);
    f.el.style.visibility = stoesst ? 'hidden' : '';
    if (!stoesst) frei.push(r);
  }
}

// Im Hintergrund (Fenster nicht im Fokus) nur jedes dritte Bild zeichnen: schont die Grafikkarte, Roblox hat Vorrang
let sparTakt = 0;
function schleife() {
  if ((!document.hasFocus() || (window.__handy && document.body.classList.contains('blatt-offen'))) && !window.__voll && (++sparTakt % 3)) /* Handy: Blatt offen = Szene halb verdeckt, nur jedes 3. Bild */ { requestAnimationFrame(schleife); return; }
  const dt = Math.min(uhr.getDelta(), 0.06), t = uhr.elapsedTime;
  for (const fn of animiert) fn(t);
  // Lauflicht in den Wand-Adern
  for (const s of adernSegmente) s.m.emissiveIntensity = 0.45 + Math.pow(Math.max(0, Math.sin(t * 1.6 - s.i * 0.55 + s.phase)), 6) * 2.6;
  let arbeitend = 0;
  for (const f of figuren.values()) {
    const g = f.gruppe, a = f.daten || {};
    let laeuft = false;
    ausflugSchritt(f, a, t);
    if (f.weg.length) {
      const ziel = f.weg[0], d = ziel.clone().sub(g.position.clone().setY(0)), dist = d.length(), schritt = (meeting ? 4.6 : 3.6) * dt;
      if (dist <= schritt) { g.position.x = ziel.x; g.position.z = ziel.z; f.weg.shift(); if (!f.weg.length && f.zielSlot) f.sitzt = f.zielSlot.sitzt; }
      else { d.normalize(); g.position.x += d.x * schritt; g.position.z += d.z * schritt; f.blick = Math.atan2(d.x, d.z); laeuft = true; }
      if (laeuft && Math.sin(t * 9 + f.phase) * Math.sin((t - dt) * 9 + f.phase) < 0) Ton.schritt();
    } else if (f.zielSlot) f.blick = f.zielSlot.blick;
    g.rotation.y = winkelLerp(g.rotation.y, f.blick, Math.min(1, dt * (laeuft ? 10 : 6)));
    const z = zielPose(f, a, t, laeuft), p = f.pose, k = Math.min(1, dt * 9);
    if (!a.schlaeft) p.lEz = p.rEz = 0; for (const key in z) p[key] = lerp(p[key] || 0, z[key], a.schlaeft ? 1 : k);
    f.beine[0].rotation.x = p.lB; f.beine[1].rotation.x = p.rB; f.knie[0].rotation.x = p.lK; f.knie[1].rotation.x = p.rK;
    f.schultern[0].rotation.x = p.lS; f.schultern[1].rotation.x = p.rS; f.schultern[0].rotation.z = p.lSz; f.schultern[1].rotation.z = p.rSz;
    f.ellbogen[0].rotation.z = p.lEz || 0; f.ellbogen[1].rotation.z = p.rEz || 0; if (f.augen) { f.augen.visible = !a.schlaeft; f.lider.visible = !!a.schlaeft; }
    f.ellbogen[0].rotation.x = p.lE; f.ellbogen[1].rotation.x = p.rE;
    f.rumpf.rotation.x = p.rX; f.rumpf.rotation.y = p.rY; f.kopf.rotation.x = p.kX; f.kopf.rotation.y = p.kY;
    f.rumpf.scale.y = 1 + Math.sin(t * 1.7 + f.phase) * 0.015;
    g.position.y = p.y;
    if (f.fuss) f.fuss.position.y = (0.03 - p.y) / (g.scale.y || 1);
    if (!meeting) f.blaseObj.visible = !!f.blaseWill && (a.zustand === 'braucht_dich' || gewaehlt === a.id || (gewaehlterRaum && f.raum === gewaehlterRaum) || nah(1.25));
    f.el.classList.toggle('fern', !meeting && (a.zustand === 'fertig' || innerWidth < 760 || (a.zustand === 'bereit' && !a.schlaeft && a.rolle !== 'teamleitung')) && !nah(innerWidth < 760 ? 1.9 : a.zustand === 'fertig' ? 1.3 : 1.05) && gewaehlt !== a.id && schwebt !== a.id && gewaehlterRaum !== 'lounge' || a.zustand === 'braucht_dich' && f.blaseObj.visible);
    f.el.classList.toggle('klein', !nah(0.95) && gewaehlt !== a.id && schwebt !== a.id);
    f.el.classList.toggle('stumm', !!meeting && meeting.reihe.includes(a.id) && meeting.sprecher !== a.id && gewaehlt !== a.id);
    f.el._obj.position.y = lerp(f.el._obj.position.y, f.raum === 'lounge' && !laeuft ? 2.0 + (f.loungeStufe || 0) * 0.42 : 2.05, dt * 4);
    f.becherHand.visible = (!laeuft && f.sitzt && !!(f.zielSlot && f.zielSlot.sofa)) || !!f.traegtKaffee || !!(f.ausflug && f.ausflug.phase === 'da' && f.holtKaffee);
    // Zustand: Ring, Ausruf, Bildschirm, Arbeitsfunken
    if (a.zustand === 'arbeitet') { f.ring.material.opacity = 0.45 + Math.sin(t * 3 + f.phase) * 0.2; f.ring.scale.setScalar(1); }
    else if (a.zustand === 'braucht_dich') { f.ring.material.opacity = 0.6 + Math.sin(t * 8) * 0.35; f.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.15); f.ak.rotation.y = t * 2.5; f.ausruf.position.y = 2.35 + Math.sin(t * 3) * 0.08; f.ak.material.emissiveIntensity = 2 + Math.sin(t * 8) * 0.8; }
    else f.ring.material.opacity = a.zustand === 'bereit' ? 0.3 : 0;
    f.abz.material.emissiveIntensity = 1.6 + Math.sin(t * 3 + f.phase) * 0.6;
    if (f.krone) f.krone.rotation.y = t * 1.2;
    const slot = f.ausflug ? f.stamm && f.stamm.slot : f.zielSlot;
    if (slot && slot.bild && (!f.weg.length || f.ausflug)) {
      const an = a.zustand === 'arbeitet' && !meeting;
      slot.bild.emissiveIntensity = lerp(slot.bild.emissiveIntensity, an ? 1.05 : a.schlaeft ? 0.02 : a.zustand === 'bereit' ? 0.3 : 0.0, a.schlaeft ? 1 : dt * 3);
      if (an) { slot.tex.offset.y -= dt * 0.12; if (!f.ausflug) arbeitend++; f.emitT -= dt; if (f.emitT <= 0 && !f.ausflug) { f.emitT = 0.35 + rnd() * 0.4; _w.copy(slot.monitor).add(raumObjekte[(f.stamm && f.stamm.key) || f.raum].gruppe.position); _w.x += (rnd() - .5) * 0.8; emit(_w, _c.setHex(RAUM[a.abteilung] ? RAUM[a.abteilung].farbe : 0x3ee08f).multiplyScalar(1.3), new THREE.Vector3((rnd() - .5) * .15, 0.7 + rnd() * .4, (rnd() - .5) * .15), 1.5 + rnd() * .6); } }
    }
  }
  // Tipp-Geraeusche je nach Anzahl der Arbeitenden
  tippTakt -= dt; if (tippTakt <= 0 && arbeitend) { tippTakt = 0.05 + rnd() * 0.22 / Math.min(arbeitend, 6); if (rnd() < 0.8) Ton.tipp(0.015 + rnd() * 0.02); }
  const emp = raumObjekte.empfang, n = (daten.zaehler || {}).braucht_dich || 0;
  emp.alarm.material.opacity = n ? 0.4 + Math.sin(t * 5) * 0.3 : 0;
  emp.warn.children.forEach(c => { if (c.material && c.material.emissiveIntensity !== undefined && c.isGroup !== true) {} });
  emp.warn.scale.setScalar(n ? 1 + Math.sin(t * 5) * 0.08 : 0.8);
  partikelSchritt(dt, t);
  geisterSchritt(t, dt);
  kameraSchritt(dt);
  meetingSchritt(t);
  if (introT < 1) { introT = Math.min(1, introT + dt / 2.2); const e = 1 - Math.pow(1 - introT, 3); kamera.zoom = lerp(zielZoom * 0.7, zielZoom, e); kamera.updateProjectionMatrix(); }
  feinschliff.uniforms.zeit.value = t % 10;
  steuer.update(dt); composer.render(); css.render(szene, kamera);
  if (window.__handy) for (const f of figuren.values()) { /* Handy: Sprechblasen nie über den Rand schneiden */ const b = f.blase; if (!f.blaseObj.visible || !b.isConnected) continue; b.style.translate = ''; const r = b.getBoundingClientRect(); const dx = Math.max(8 - r.left, 0) + Math.min(innerWidth - 8 - r.right, 0); if (dx) b.style.translate = dx + 'px 0'; }
  if (++entwirrTakt % 8 === 0) entwirren();
  qualitaetsWache();
  requestAnimationFrame(schleife);
}

// ================================================================ Verdichten: alles Unbewegte zu wenigen Bloecken zusammenfassen
function verdichten() {
  szene.updateMatrixWorld(true);
  const gruppen = new Map(), weg = [];
  const bewegt = o => { for (let x = o; x; x = x.parent) if (x.userData.dyn) return true; return false; };
  szene.traverse(o => {
    if (!(o.isMesh || o.isLineSegments || (o.isLine && !o.isLineSegments)) || o.isPoints) return;
    if (klickbar.includes(o) || bewegt(o) || Array.isArray(o.material)) return;
    if (o.isLine && !o.isLineSegments) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!(o.isMesh ? ['position', 'normal', 'uv'] : ['position']).includes(k)) g.deleteAttribute(k);
    if (o.isMesh) {
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    const key = (o.isMesh ? 'm' : 'l') + o.material.uuid + (o.castShadow ? 's' : '') + (o.receiveShadow ? 'r' : '');
    if (!gruppen.has(key)) gruppen.set(key, { mat: o.material, linie: !o.isMesh, cast: o.castShadow, recv: o.receiveShadow, geos: [] });
    gruppen.get(key).geos.push(g); weg.push(o);
  });
  for (const o of weg) { const kinder = o.children.filter(c => !weg.includes(c)); for (const c of kinder) { o.parent.attach(c); } o.parent && o.parent.remove(o); }
  for (const gr of gruppen.values()) {
    const geo = mergeGeometries(gr.geos, false); if (!geo) continue;
    const m = gr.linie ? new THREE.LineSegments(geo, gr.mat) : new THREE.Mesh(geo, gr.mat);
    m.castShadow = gr.cast; m.receiveShadow = gr.recv; m.raycast = () => {}; szene.add(m);
  }
  return { teile: weg.length, bloecke: gruppen.size };
}


// ================================================================ Limit-Tanks (Marvin 22.12.: Variante A, zeigen Codex, weil die Claude-App ihre Limits nicht herausgibt)
// Füllstand = was noch frei ist. null heißt: noch keine Daten, dann bleibt der Tank leer und grau und niemand schläft.
const LIMIT = { kurz: null, lang: null, kurzAb: '', langAb: '' };
if (DEMO && P.has('f')) Object.assign(LIMIT, { fest: true, kurz: +P.get('f'), lang: +(P.get('w') ?? 38), kurzAb: '04:40', langAb: 'Do 09:00' });
const limitFarbe = frei => frei <= 15 ? 0xff5d6c : frei <= 35 ? 0xffc845 : 0x3ee08f;
const codexLeer = () => (LIMIT.kurz !== null && LIMIT.kurz <= 0) || (LIMIT.lang !== null && LIMIT.lang <= 0);
const tanks = [];
let warLeer = false;
function limitZeit(ms) { return new Date(ms).toLocaleString('de-DE', ms - Date.now() < 86400000 ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' }).replace('.,', ''); }
function limitsSetzen(l) { // l: { kurz: { prozent, reset }, lang: { … } } mit belegten Prozent, oder null
  if (!LIMIT.fest) for (const k of ['kurz', 'lang']) {
    const w = l && l[k], da = w && typeof w.prozent === 'number';
    const vorbei = da && w.reset && w.reset * 1000 < Date.now(); // Fenster ist schon zurückgesetzt
    LIMIT[k] = !da ? null : vorbei ? 100 : Math.max(0, Math.min(100, 100 - w.prozent));
    LIMIT[k + 'Ab'] = da && w.reset && !vorbei ? limitZeit(w.reset * 1000) : '';
  }
  tanks.forEach(t => t.setzen());
  const leer = codexLeer(); if (leer !== warLeer) { warLeer = leer; tageszeit(); holen(); }
}
function tank(o) { // o: x, z, titel, werte() liefert { frei, ab }
  const g = new THREE.Group(), r = 1.75, h = 5.2, y0 = r * 0.63, eng = innerWidth < 760;
  const metall = mat(METALL, { metalness: 0.4, roughness: 0.4 }), dunkel = mat(0x343a50);
  zyl(r * 1.42, r * 1.55, r * 0.22, 8, mat(0xb8b2a6), 0, r * 0.11, 0, g);
  zyl(r * 1.16, r * 1.26, r * 0.34, 8, dunkel, 0, r * 0.39, 0, g);
  zyl(r * 1.2, r * 1.2, r * 0.09, 8, metall, 0, r * 0.58, 0, g);
  zyl(r * 1.2, r * 1.2, r * 0.09, 8, metall, 0, y0 + h + r * 0.045, 0, g);
  zyl(r * 1.02, r * 1.2, r * 0.34, 8, dunkel, 0, y0 + h + r * 0.26, 0, g);
  zyl(r * 0.5, r * 0.62, r * 0.16, 8, mat(DUNKEL), 0, y0 + h + r * 0.51, 0, g);
  // Vier Streben und die Skala: ein Strich je Viertel
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.PI / 8; box(r * 0.09, h, r * 0.09, metall, Math.cos(a) * r * 1.06, y0 + h / 2, Math.sin(a) * r * 1.06, g).rotation.y = -a; }
  for (let i = 1; i < 4; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, r * 0.018, 4, 8), mat(0xe9edf8, { transparent: true, opacity: 0.55 })); ring.rotation.set(Math.PI / 2, 0, Math.PI / 8); ring.position.y = y0 + h * i / 4; ring.userData.ohneKante = true; g.add(ring); }
  kanten(g);
  const dyn = new THREE.Group(); dyn.userData.dyn = true; g.add(dyn);
  const glasM = new THREE.MeshStandardMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.07, roughness: 0.35, metalness: 0, flatShading: true, side: THREE.DoubleSide, depthWrite: false });
  const glas = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8, 1, true), glasM); glas.position.y = y0 + h / 2; glas.renderOrder = 5; dyn.add(glas);
  const gk = new THREE.LineSegments(new THREE.EdgesGeometry(glas.geometry, 20), new THREE.LineBasicMaterial({ color: 0xe6f2ff, transparent: true, opacity: 0.4 })); gk.position.copy(glas.position); dyn.add(gk);
  for (const [w, b, op] of [[0.5, 0.14, 0.3], [0.78, 0.05, 0.22]]) { // Glanzstreifen auf der Kameraseite
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(r * b, h * 0.8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: op, depthWrite: false })), a = Math.PI / 4 + w;
    gl.position.set(Math.cos(a) * r * 1.03, y0 + h * 0.52, Math.sin(a) * r * 1.03); gl.rotation.y = Math.PI / 2 - a; gl.renderOrder = 6; dyn.add(gl);
  }
  // Füllung: Höhe 1, wird auf den Stand gestreckt
  const voll = new THREE.Group(), rr = r * 0.93; dyn.add(voll);
  const flM = new THREE.MeshStandardMaterial({ emissiveIntensity: 0.6, transparent: true, opacity: 0.94, roughness: 0.6, flatShading: true }), aufM = new THREE.MeshStandardMaterial({ emissiveIntensity: 0.85, roughness: 0.6 }), blM = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 });
  const fl = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 1, 8, 1), flM); fl.renderOrder = 2; voll.add(fl);
  const auf = new THREE.Mesh(new THREE.CylinderGeometry(rr * 1.005, rr * 1.005, r * 0.05, 8), aufM); auf.renderOrder = 3; voll.add(auf);
  const blasen = []; for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r * (0.04 + (i % 3) * 0.022), 0), blM); b.position.set(Math.cos(i * 2.4) * rr, 0, Math.sin(i * 2.4) * rr); b.renderOrder = 4; voll.add(b); blasen.push(b); }
  const scheinM = new THREE.MeshBasicMaterial({ map: TEX.punkt, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }), schein = new THREE.Mesh(new THREE.CircleGeometry(r * 3.4, 24), scheinM); schein.rotation.x = -Math.PI / 2; schein.position.y = 0.05; voll.add(schein);
  const rest = new THREE.Mesh(new THREE.TorusGeometry(r * 0.95, r * 0.03, 4, 8), leucht(0xff5d6c, 1.1)); rest.rotation.set(Math.PI / 2, 0, Math.PI / 8); rest.position.y = y0 + r * 0.05; dyn.add(rest);
  // Blitz über dem Deckel
  const form = new THREE.Shape([[0.1, 1], [-0.42, -0.12], [-0.04, -0.12], [-0.16, -1], [0.42, 0.2], [0.04, 0.2], [0.3, 1]].map(([x, y]) => new THREE.Vector2(x * r * 0.62, y * r * 0.62)));
  const blitzM = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.3 }), blitz = new THREE.Mesh(new THREE.ExtrudeGeometry(form, { depth: r * 0.16, bevelEnabled: false }), blitzM); blitz.geometry.translate(0, 0, -r * 0.08); dyn.add(kanten(blitz));
  const el = document.createElement('div'); el.className = 'schild tank' + (eng ? ' klein' : '');
  const nm = document.createElement('b'), wert = document.createElement('strong'), ab = document.createElement('em'); nm.textContent = eng ? o.kurzTitel : 'Codex ' + o.titel; el.append(nm, wert, ab);
  const ob = new CSS2DObject(el); ob.position.set(r * 1.1, 0, r * 1.1); ob.center.set(eng && o.links ? 0.8 : 0.5, 0); g.add(ob);
  let ziel = 0, ist = 0;
  animiert.push(t => {
    ist += (ziel - ist) * 0.06; const fh = Math.max(0.05, h * ist / 100);
    fl.scale.y = fh; fl.position.y = y0 + fh / 2; auf.position.y = y0 + fh;
    auf.rotation.x = Math.sin(t * 1.3 + o.x) * 0.025; auf.rotation.z = Math.cos(t * 1.1 + o.x) * 0.025;
    blasen.forEach((b, i) => { const k = (t * (0.1 + i % 3 * 0.04) + i * 0.37) % 1; b.position.y = y0 + k * fh; });
    blitz.position.y = y0 + h + r * 1.4 + Math.sin(t * 1.4 + o.x) * r * 0.06; blitz.rotation.y = Math.PI / 4 + Math.sin(t * 0.7 + o.x) * 0.45;
  });
  function setzen() {
    const { frei, ab: zeit } = o.werte(), da = frei !== null, leer = da && frei <= 0, farbe = da ? limitFarbe(frei) : 0x9aa3b8, satt = da && frei > 15 && frei <= 35 ? 0xffa200 : farbe;
    voll.visible = da && !leer; rest.visible = leer; if (!ist) ist = frei || 0; ziel = frei || 0;
    flM.color.setHex(mix(satt, 0x000000, 0.62)); flM.emissive.setHex(satt); aufM.color.setHex(mix(satt, 0x000000, 0.35)); aufM.emissive.setHex(satt); blM.color.setHex(mix(farbe, 0xffffff, 0.7)); scheinM.color.setHex(farbe);
    const bf = da && !leer ? farbe : 0xc3c9da; blitzM.color.setHex(bf); blitzM.emissive.setHex(bf); blitzM.emissiveIntensity = da && !leer ? 1.15 : 0.25;
    el.style.setProperty('--c', hex(farbe)); wert.textContent = !da ? 'noch keine Daten' : leer ? 'leer' : Math.round(frei) + ' % frei';
    ab.textContent = da && zeit ? (leer ? (eng ? 'weiter ' : 'geht weiter ') : (eng ? 'voll ' : 'wieder voll ')) + zeit : ''; ab.hidden = !ab.textContent;
  }
  setzen(); g.position.set(o.x, -0.8, o.z); szene.add(g); tanks.push({ setzen });
}
function baueTanks() {
  // Platz schaffen: Bäume im Vorgarten weichen zwei Tanks und drei kleinen Büschen
  const eng = innerWidth < 760, vorn = o => o.position.z > HT / 2 - 1 && o.position.x > -13.5 && o.position.x < 18 && Math.abs(o.position.x) > 2.5;
  szene.children.filter(o => o.isGroup && Math.abs(o.position.y + 0.8) < 0.01 && vorn(o)).forEach(o => szene.remove(o));
  for (const [x, z, k] of eng ? [] : [[-11.6, 4.2, 1.1], [11.4, 4.6, 1.2], [10.2, 7.6, 0.8]]) {
    const b = new THREE.Group();
    [[0, 0.4, 0, 0.75], [0.6, 0.3, 0.2, 0.5], [-0.5, 0.28, 0.3, 0.45]].forEach(([a, y, c, q], i) => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(q, 0), mat([0x4aa56a, 0x5fbf7c, 0x3fae6a][i])); m.position.set(a, y, c); m.castShadow = SCHATTEN; b.add(m); });
    b.scale.setScalar(k); b.position.set(x, -0.8, HT / 2 + z); szene.add(kanten(b, KANTE, 30));
  }
  // Ist auch die Woche leer, zählt für beide die spätere Uhrzeit
  const wocheLeer = () => LIMIT.lang !== null && LIMIT.lang <= 0;
  tank({ x: eng ? 4.9 : -6.9, z: HT / 2 + (eng ? 5 : 5.4), titel: '5 Stunden', kurzTitel: '5 h', links: true, werte: () => ({ frei: LIMIT.kurz, ab: LIMIT.kurz !== null && LIMIT.kurz <= 0 && wocheLeer() ? LIMIT.langAb : LIMIT.kurzAb }) });
  tank({ x: eng ? 13.2 : 6.6, z: HT / 2 + 5, titel: 'Woche', kurzTitel: 'Woche', werte: () => ({ frei: LIMIT.lang, ab: LIMIT.langAb }) });
}

// ================================================================ Start
const KB = { THREE, szene, box, zyl, mat, leucht, mix, kanten, CSS2DObject, leinwand, animiert, laternen, raumLampen, SCHATTEN, rnd, zackig, TEX, kristall, HOLZ, raumObjekte, FOLGEN, waehleFolge: f => window.__neu?.folge(f) };
krummBau = krummBauen(KB);
baueInsel(); baueHaus(); RAEUME.forEach(baueRaum); baueTanks(); if (VAR === 'b') { krummBau.insel(...FI); if (HOCH) krummBau.zollstock(new THREE.Vector3(FI[0] - 13, -.55, 25), new THREE.Vector3(FI[0] - 10, -.55, FI[1] - 14)); else krummBau.zollstock(new THREE.Vector3(HB / 2 + 5, -.55, FI[1] + 2), new THREE.Vector3(FI[0] - 16.6, -.55, FI[1] + 1)); szene.children.filter(o => o.isGroup && Math.abs(o.position.y + 0.8) < 0.01 && o.position.x > HB / 2 && Math.abs(o.position.z - FI[1] - 2) < 8).forEach(o => szene.remove(o)); } console.log('verdichtet', verdichten());
// Was sich bewegt, wirft keinen Schatten in die (selten neu gezeichnete) Schattenkarte, sonst bleibt ein eingefrorener Schatten zurück
szene.traverse(o => { if (o.isMesh && o.castShadow) for (let x = o; x; x = x.parent) if (x.userData.dyn) { o.castShadow = false; break; } });
tageszeit(); schattenNeu();
setInterval(tageszeit, 60000);
setInterval(() => { uhrEl.textContent = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); }, 1000);
let zielZoom = innerWidth < innerHeight ? (VAR === 'b' ? .92 : 1.3) : VAR === 'b' ? Math.max(.34, Math.min(.6, .6 * (innerWidth - 386) / 1534 * 1010 / innerHeight)) : VAR === 'c' ? 0.8 : 0.92;
if (P.get('zoom')) zielZoom = +P.get('zoom');
if (P.get('raum') && RAUM[P.get('raum')]) { const m = raumMitte(RAUM[P.get('raum')]); const d = m.clone().sub(steuer.target); steuer.target.add(d); kamera.position.add(d); }
{ const v = freiVersatz(zielZoom, false); steuer.target.add(v); kamera.position.add(v); }
if (P.has('standbild')) introT = 1, kamera.zoom = zielZoom, kamera.updateProjectionMatrix();
holen().then(() => {
  if (P.has('offen')) { const a = daten.agenten.find(x => x.zustand === 'arbeitet' && (x.ereignisse || []).length > 3) || daten.agenten[0]; if (a) waehle(a.id); }
  if (P.has('meeting')) knopf.click();
});
setInterval(() => { if (!document.hidden) holen(); }, ABFRAGE_MS);
schleife();
window.__haus = { panelZu, limitsSetzen, limits: LIMIT, daten: () => daten, figuren, kamera, steuer, renderer, szene, Ton, waehle, zeigeGeister, zeigeRaum, besprechungZeigen, offeneBeschluesse: () => protokoll && protokoll.tisch && protokoll.tisch.threads ? protokoll.tisch.threads.filter(g => g.beschluss !== 'laeuft' && !g.gegeben).length : null, drehe, startAnsicht, meetingKnopf: knopf, RAEUME, hex, meeting: () => meeting, fertigePrompts, abgeholtAlle };
ui().start?.();
window.__neu?.start({ RAUM, daten: () => daten, FOLGEN, panelZu, orte: krummBau.orte, el, zeigeRaum, waehle, fliegeZu, FI, THREE, raumMitte });
