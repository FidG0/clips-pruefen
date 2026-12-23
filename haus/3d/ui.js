// Agenten-Haus Oberfläche: Räume, Live, Verbrauch, aufziehbare Glas-Teile, Lichtbrechung.
// Die 3D-Szene (haus.js) ruft nur window.__ui.* auf, diese Datei ruft die Szene nur über window.__haus.*.
const H = () => window.__haus || {};
const P = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
const SVG = 'http://www.w3.org/2000/svg';
function sv(tag, attr = {}) { const e = document.createElementNS(SVG, tag); for (const k in attr) e.setAttribute(k, attr[k]); return e; }
const klick = () => { try { H().Ton.klick(); } catch {} };
const farbe = key => { const r = (H().RAEUME || []).find(x => x.key === key); return r ? '#' + r.farbe.toString(16).padStart(6, '0') : '#94a3b8'; };

// ---------------------------------------------------------------- Zahlen
const zahlKurz = n => {
  n = +n || 0;
  if (n >= 999.5e6) return (n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace('.', ',') + ' Mrd';
  if (n >= 999500) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',') + ' Mio';
  if (n >= 1e3) return Math.round(n / 1e3) + ' Tsd';
  return String(n);
};
const MODELL_FARBE = { Opus: '#a78bfa', Sonnet: '#60a5fa', Haiku: '#34d399', Fable: '#f472b6', Codex: '#38bdf8', Andere: '#94a3b8' };
const glatt = t => String(t || '').replace(/\*\*|__|`+|^#+\s*|^>\s*/gm, '').replace(/\s+/g, ' ').trim();
function vorWann(iso) {
  const d = new Date(iso); if (!iso || isNaN(d)) return '';
  const s = Math.max(0, (Date.now() - d) / 1000);
  if (s < 50) return 'jetzt'; if (s < 3600) return Math.round(s / 60) + ' min';
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}

// ---------------------------------------------------------------- Liquid Glass: Lichtbrechung am Rand
// Je Glas-Teil eine Verschiebungskarte (Rand stark, Mitte ruhig, wie dickes gebogenes Glas) als SVG-Filter
// in backdrop-filter. ?glas=aus schaltet ab (Messung), ?glas=matt nur Milchglas ohne Brechung.
const BRICHT = /Chrome\//.test(navigator.userAgent);   // nur Chromium kann Verschiebung im Hintergrund, sonst bleibt das Milchglas
const GLAS = P.get('glas') || (matchMedia('(prefers-reduced-transparency: reduce)').matches ? 'matt' : 'an');
document.documentElement.dataset.glas = GLAS;
const filterBox = (() => { const s = sv('svg', { width: 0, height: 0, 'aria-hidden': 'true' }); s.style.position = 'absolute'; document.body.append(s); return s; })();
let glasNr = 0;
function karte(w, h, r, rand) {
  // R = Verschiebung x, G = Verschiebung y, 128 = keine. Am Rand zeigt der Vektor nach innen (Lupen-Effekt).
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const qx = Math.max(r - x, 0, x - (w - 1 - r)), qy = Math.max(r - y, 0, y - (h - 1 - r));
    let dist, nx = 0, ny = 0;
    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); dist = r - l; nx = (x < r ? -qx : qx) / (l || 1); ny = (y < r ? -qy : qy) / (l || 1); }
    else { const dl = x, dr = w - 1 - x, dt = y, db = h - 1 - y, m = Math.min(dl, dr, dt, db); dist = m; if (m === dl) nx = -1; else if (m === dr) nx = 1; else if (m === dt) ny = -1; else ny = 1; }
    const k = Math.max(0, 1 - dist / rand), s = k * k * (3 - 2 * k);
    const i = (y * w + x) * 4;
    d[i] = 128 - nx * s * 127; d[i + 1] = 128 - ny * s * 127; d[i + 2] = 128; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c.toDataURL();
}
function glasFilter(e) {
  // Lichtbrechung kostet je Fläche viel (gemessen 15.12.: alle Flächen 50 statt 73 Bilder/s),
  // darum nur auf kleinen Flächen (Kopfleiste, Kameraknöpfe), ?glas=voll schaltet sie überall an.
  if (!BRICHT || (GLAS !== 'an' && GLAS !== 'voll') || e.dataset.brechung === '0') return;
  if (GLAS === 'an' && !e.matches('#kopf, #kamera-knoepfe')) return;
  const id = 'glas' + (++glasNr), f = sv('filter', { id, x: 0, y: 0, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
  const bild = sv('feImage', { result: 'karte', preserveAspectRatio: 'none', x: 0, y: 0 });
  const blur = sv('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: e.dataset.unschaerfe || 8, result: 'weich' });
  const disp = sv('feDisplacementMap', { in: 'weich', in2: 'karte', scale: e.dataset.brechung || 42, xChannelSelector: 'R', yChannelSelector: 'G' });
  f.append(bild, blur, disp); filterBox.append(f);
  let letzt = '';
  const neu = () => {
    const w = Math.round(e.offsetWidth), h = Math.round(e.offsetHeight); if (w < 8 || h < 8) return;
    const sch = w + 'x' + h; if (sch === letzt) return; letzt = sch;
    const r = parseFloat(getComputedStyle(e).borderTopLeftRadius) || 16, s = 0.5;   // halbe Größe reicht, wird hochskaliert
    const url = karte(Math.max(8, Math.round(w * s)), Math.max(8, Math.round(h * s)), r * s, Math.min(24, r * 1.3) * s);
    bild.setAttribute('href', url); bild.setAttribute('width', w); bild.setAttribute('height', h);
    f.setAttribute('width', w); f.setAttribute('height', h);
    e.style.setProperty('--brechung', `url(#${id})`); e.classList.add('bricht');
  };
  let warte = 0; new ResizeObserver(() => { clearTimeout(warte); warte = setTimeout(neu, 120); }).observe(e); neu();   // erst rechnen, wenn das Ziehen steht
}

// ---------------------------------------------------------------- Aufziehbare Teile (drücken oder ziehen)
let gemerkt = {};
try { gemerkt = JSON.parse(localStorage.getItem('haus_teile') || '{}') || {}; } catch { gemerkt = {}; }
const merken = () => { try { localStorage.setItem('haus_teile', JSON.stringify(gemerkt)); } catch { /* Speicher gesperrt: nur diese Sitzung */ } };
function teilEinrichten(teil) {
  const k = teil.dataset.teil, kopf = teil.querySelector('.teil-kopf'), inhalt = teil.querySelector('.teil-inhalt');
  const voll = () => inhalt.firstElementChild.scrollHeight;
  let nachAuto = 0;
  const setze = (offen, still, auto) => {
    const h = inhalt.getBoundingClientRect().height;
    teil.classList.toggle('zu', !offen); kopf.setAttribute('aria-expanded', String(offen)); inhalt.inert = !offen;
    inhalt.style.height = h + 'px'; inhalt.getBoundingClientRect();
    inhalt.style.height = offen ? voll() + 'px' : '0px';
    // Endet die Animation nicht (Höhe war schon richtig), trotzdem wieder frei wachsen lassen
    clearTimeout(nachAuto); if (offen) nachAuto = setTimeout(() => { if (!teil.classList.contains('zu')) inhalt.style.height = 'auto'; }, 700);
    if (!auto) { gemerkt[k] = offen; merken(); }   // automatisches Zuklappen (Platzmangel) wird nicht gemerkt
    if (!still) klick();
    if (offen) platzSchaffen(teil);
  };
  teil._setze = setze;
  inhalt.addEventListener('transitionend', e => { if (e.target === inhalt && e.propertyName === 'height' && !teil.classList.contains('zu')) inhalt.style.height = 'auto'; });
  const offen = gemerkt[k] !== false;
  teil.classList.toggle('zu', !offen); kopf.setAttribute('aria-expanded', String(offen)); inhalt.inert = !offen; inhalt.style.height = offen ? 'auto' : '0px';
  if (!inhalt.id) inhalt.id = 'inhalt-' + k; kopf.setAttribute('aria-controls', inhalt.id);
  // Ziehen: Inhalt folgt dem Finger, beim Loslassen schnappt er auf oder zu
  let start = null, h0 = 0, gezogen = false;
  kopf.addEventListener('pointerdown', e => { if (e.button || !e.isPrimary) return; start = e.clientY; h0 = inhalt.getBoundingClientRect().height; gezogen = false; try { kopf.setPointerCapture(e.pointerId); } catch {} });
  kopf.addEventListener('keydown', () => { gezogen = false; });
  kopf.addEventListener('pointermove', e => {
    if (start == null) return; const d = e.clientY - start;
    if (!gezogen && Math.abs(d) < 6) return;
    gezogen = true; teil.classList.add('zieht');
    const max = voll(); let h = h0 + d;
    if (h > max) h = max + Math.sqrt(h - max) * 3;   // Gummiband
    inhalt.style.height = Math.max(0, h) + 'px';
    teil.classList.toggle('halb', h < max * 0.5);
  });
  const los = e => {
    if (start == null) return; const d = e.clientY - start; start = null; teil.classList.remove('zieht', 'halb');
    if (!gezogen) return;
    const max = voll(), h = inhalt.getBoundingClientRect().height;
    setze(Math.abs(d) > 30 ? d > 0 : h > max * 0.5);
  };
  kopf.addEventListener('pointerup', los); kopf.addEventListener('pointercancel', los);
  kopf.addEventListener('click', e => { if (gezogen) { gezogen = false; e.preventDefault(); return; } setze(teil.classList.contains('zu')); });
}
// Passt die Spalte nicht mehr ins Fenster, klappt ein anderes Teil derselben Spalte zu (Akkordeon)
function platzSchaffen(teil) {
  const spalte = teil.parentElement; if (!spalte) return;
  setTimeout(() => {
    const frei = innerHeight - spalte.getBoundingClientRect().top - 76;
    let summe = 0;
    for (const t of spalte.children) summe += t.querySelector('.teil-kopf').offsetHeight + (t.classList.contains('zu') ? 0 : t.querySelector('.teil-inhalt').firstElementChild.scrollHeight) + 10;
    if (summe <= frei) return;
    for (const t of spalte.children) if (t !== teil && !t.classList.contains('zu') && t._setze) { t._setze(false, true, true); break; }
  }, 40);
}

// ---------------------------------------------------------------- Daten
let tok = null;
async function tokensHolen() {
  try {
    const r = await fetch('/api/tokens', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(r.status);
    tok = await r.json();
  } catch { if (!tok || tok.laedt) tok = { fehler: true }; }
  if (tok && tok.laedt) setTimeout(tokensHolen, 2500);
  if (tok && !tok.laedt && !tok.fehler) H().limitsSetzen?.(tok.codex_limit || null);
  raeume(); verbrauch();
}
const daten = () => (H().daten ? H().daten() : null) || { agenten: [], zaehler: {}, geister: [] };

// ---------------------------------------------------------------- Räume
function zahlImRaum(key, d) {
  const z = d.zaehler || {};
  if (key === 'empfang') return z.braucht_dich || 0;
  if (key === 'lounge') return z.fertig || 0;
  if (key === 'mitte') return H().offeneBeschluesse?.() ?? null;
  return d.agenten.filter(a => a.abteilung === key && (a.zustand === 'arbeitet' || a.zustand === 'bereit')).length;
}
function funke(werte, farb) {
  const w = 46, h = 18, max = Math.max(1, ...werte), n = werte.length;
  const s = sv('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, class: 'funke', 'aria-hidden': 'true' });
  const pkt = werte.map((v, i) => [i * (w - 4) / Math.max(1, n - 1) + 2, h - 3 - v / max * (h - 6)]);
  const linie = 'M' + pkt.map(p => p.map(x => x.toFixed(1)).join(' ')).join('L');
  s.append(sv('path', { d: linie + `L${w - 2} ${h}L2 ${h}Z`, fill: farb, 'fill-opacity': '.18' }), sv('path', { d: linie, fill: 'none', stroke: farb, 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
  const [lx, ly] = pkt[pkt.length - 1]; s.append(sv('circle', { cx: lx, cy: ly, r: 2, fill: farb }));
  return s;
}
function raeume() {
  const leiste = $('raumleiste'); if (!leiste || !H().RAEUME) return;
  const d = daten(), jr = (tok && tok.je_raum) || {}, rv = (tok && tok.raum_verlauf) || {};
  if (!leiste.childElementCount) for (const r of H().RAEUME) {
    const b = el('button', 'raum'); b.type = 'button'; b.dataset.k = r.key;
    const i = el('i', 'raute'); i.style.setProperty('--c', farbe(r.key));
    const txt = el('span', 'raum-text'); txt.append(el('span', 'raum-name', r.name), el('small', 'raum-tok'));
    b.append(i, txt, el('span', 'raum-funke'), el('b', 'raum-zahl'));
    b.onclick = () => { klick(); H().zeigeRaum?.(r.key, true); };
    leiste.append(b);
  }
  let aktiv = 0;
  for (const b of leiste.children) {
    const k = b.dataset.k, n = zahlImRaum(k, d), t = jr[k] || {};
    const zahl = b.querySelector('.raum-zahl'); zahl.textContent = n == null ? '' : n; zahl.classList.toggle('null', !n);
    b.querySelector('.raum-tok').textContent = t.neu ? zahlKurz(t.neu) + ' Tokens heute'
      : k === 'mitte' ? (n ? 'offene Beschlüsse' : 'Besprechungen') : k === 'empfang' ? 'Rückfragen an dich' : k === 'lounge' ? 'heute erledigt' : 'heute noch nichts';
    const fs = b.querySelector('.raum-funke'); fs.replaceChildren();
    if (rv[k] && rv[k].some(Boolean)) { fs.append(funke(rv[k], farbe(k))); fs.title = 'neue Tokens der letzten 7 Tage'; }
    b.classList.toggle('alarm', k === 'empfang' && !!n);
    b.classList.toggle('leer', !n && !t.neu);
    if (n && k !== 'lounge' && k !== 'empfang' && k !== 'mitte') aktiv += n;
  }
  const z = d.zaehler || {}, kurz = $('raeume-summe');
  if (kurz) kurz.textContent = (z.schlaeft ? (z.arbeitet || 0) + ' aktiv, ' + z.schlaeft + ' schlafen' : aktiv + ' aktiv') + (z.braucht_dich ? ', ' + z.braucht_dich + ' wartet' : '');
}

// ---------------------------------------------------------------- Live
const gesehen = new Set();
// Gerade dabei: je Agent ein verständlicher Satz statt Roh-Schritten (Regelwerk, kostet keine Tokens).
// Auftrag = Titel des Threads, gerade = deutsche Tätigkeit aus sammler.py (Feld jetzt/taetigkeit), Roh-Verlauf steht im Panel.
const TAETIGKEIT = {
  tippt: 'schreibt Code oder Text', liest: 'liest sich in Dateien ein', sucht: 'sucht im Projekt', netz: 'recherchiert im Netz',
  befehl: 'führt Befehle aus und testet', helfer: 'lässt Helfer parallel arbeiten', codex: 'lässt Codex gegenprüfen',
  gehirn: 'trägt Wissen ins Gehirn ein', browser: 'prüft im Browser', redet: 'schreibt gerade eine Antwort'
};
function auftragText(a) {
  let t = glatt(a.titel || '');
  if (/^[a-z]+-[a-z]+-[0-9a-f]{4,}/i.test(t) || /^[0-9a-f-]{20,}$/i.test(t)) t = '';   // Ordnername statt Titel
  if (!t) { const au = (a.ereignisse || []).filter(e => e.art === 'auftrag').pop(); t = au ? glatt(au.text) : ''; }
  return t ? t.slice(0, 80) : 'Auftrag ohne Titel';
}
function geradeText(a) {
  if (a.schlaeft) return 'schläft, bis das Limit wieder voll ist';
  if (a.zustand === 'braucht_dich') return 'wartet auf deine Antwort';
  if (a.zustand === 'bereit' || a.zustand === 'fertig') return 'ist fertig und wartet auf den nächsten Auftrag';
  const was = glatt(a.jetzt || ''), wie = TAETIGKEIT[a.taetigkeit];
  return 'gerade: ' + (was ? was.slice(0, 90) : wie || 'arbeitet');
}
function live() {
  const box = $('ticker'); if (!box) return;
  const d = daten(), rang = { braucht_dich: 0, arbeitet: 1 };
  const alle = d.agenten.filter(a => a.lebt && a.zustand !== 'fertig')
    .sort((x, y) => (rang[x.zustand] ?? 2) - (rang[y.zustand] ?? 2) || (y.letzte || 0) - (x.letzte || 0));
  box.replaceChildren();
  const namen = Object.fromEntries((H().RAEUME || []).map(r => [r.key, r.name]));
  for (const a of alle.slice(0, 6)) {
    const z = el('button', 'tick wer' + (a.zustand === 'braucht_dich' ? ' warn' : '')); z.type = 'button';
    const p = el('i', 'raute'); p.style.setProperty('--c', farbe(a.abteilung));
    const wo = namen[a.abteilung] || a.abteilung_name || '';
    z.append(p, el('b', null, (a.name || 'Agent') + (wo ? ' · ' + wo : '')), el('time', null, a.letzte ? vorWann(new Date(a.letzte * 1000).toISOString()) : ''),
      el('span', 'w-ziel', auftragText(a)), el('span', 'w-gerade', geradeText(a)));
    z.title = 'Antippen zeigt den ganzen Verlauf';
    z.onclick = () => { klick(); H().waehle?.(a.id); }; box.append(z);
  }
  if (!alle.length) box.append(el('p', 'leer-text', 'Gerade arbeitet niemand. Sobald ein Agent loslegt, siehst du es hier.'));
  const kurz = document.querySelector('[data-teil="live"] .teil-kopf small');
  if (kurz) kurz.textContent = alle.some(a => a.schlaeft) ? alle.filter(a => !a.schlaeft).length + ' wach' : alle.length ? alle.length + (alle.length === 1 ? ' Agent' : ' Agenten') : 'ruhig';
}

// ---------------------------------------------------------------- Verbrauch
function balken(anteil, farb) { const b = el('div', 'balken'); const f = el('i'); f.style.setProperty('--w', Math.max(1.5, Math.min(100, anteil * 100)) + '%'); if (farb) f.style.setProperty('--c', farb); b.append(f); return b; }
function stundenKurve(t) {
  const st = t.je_stunde || [], jetzt = new Date().getHours(), max = Math.max(1, ...st.map(x => x.neu));
  const box = el('div', 'stunden'); box.setAttribute('role', 'img');
  box.setAttribute('aria-label', 'Neue Tokens je Stunde heute, höchstens ' + zahlKurz(max) + ' in einer Stunde');
  st.forEach((x, h) => {
    const s = el('i', h === jetzt ? 'jetzt-std' : h > jetzt ? 'kommt' : ''); s.style.setProperty('--h', (h > jetzt ? 3 : Math.max(3, x.neu / max * 100)) + '%');
    s.title = String(h).padStart(2, '0') + ' Uhr: ' + zahlKurz(x.neu) + ' neu'; box.append(s);
  });
  const achse = el('div', 'achse'); for (const h of ['00', '06', '12', '18', '24']) achse.append(el('span', null, h));
  const w = el('div', 'stunden-box'); w.append(box, achse); return w;
}
function tageKurve(t) {
  const v = t.verlauf || [], max = Math.max(1, ...v.map(x => x.neu || 0));
  const box = el('div', 'tage');
  for (const x of v) {
    const s = el('div', 'tag' + (x.tag === t.heute ? ' heute' : ''));
    const saeule = el('div', 'saeule'); saeule.style.setProperty('--h', Math.max(2, (x.neu || 0) / max * 100) + '%');
    for (const [m, n] of Object.entries(x.je_modell || {}).sort((a, b) => b[1] - a[1])) { const seg = el('i'); seg.style.flexGrow = n; seg.style.background = MODELL_FARBE[m] || MODELL_FARBE.Andere; saeule.append(seg); }
    const dt = new Date(x.tag + 'T12:00');
    s.title = dt.toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit' }) + ': ' + zahlKurz(x.neu) + ' neu, ' + zahlKurz(x.summe) + ' mit Zwischenspeicher'
      + Object.entries(x.je_modell || {}).map(([m, n]) => '\n' + m + ' ' + zahlKurz(n)).join('');
    s.append(saeule, el('small', null, dt.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')));
    box.append(s);
  }
  return box;
}
function abschnitt(titel, rechts) { const h = el('h6'); h.append(el('span', null, titel)); if (rechts) h.append(el('small', null, rechts)); return h; }
function verbrauch() {
  const box = $('statistik'); if (!box) return;
  const t = tok, roll = box.parentElement, oben = roll ? roll.scrollTop : 0; box.replaceChildren();
  queueMicrotask(() => { if (roll) roll.scrollTop = oben; });
  if (!t || t.laedt) { box.append(el('div', 'stat-lade', 'Zähle Tokens aus den Protokollen …')); return; }
  if (t.fehler) { box.append(el('div', 'stat-lade', 'Die Protokolle sind gerade nicht lesbar. Neuer Versuch in 20 Sekunden.')); return; }
  const kurz = $('stat-kurz'); if (kurz) kurz.textContent = zahlKurz(t.neu_heute) + ' heute';
  const v = t.verlauf || [], gleich = t.gestern_bis_jetzt !== undefined, gestern = gleich ? t.gestern_bis_jetzt : v.length > 1 ? v[v.length - 2].neu || 0 : 0;
  const nun = new Date(), proStunde = (t.neu_heute || 0) / Math.max(1, nun.getHours() + nun.getMinutes() / 60);
  // Kopfzahl: neu verarbeitet ist die ehrliche Zahl, der Zwischenspeicher steht daneben
  const kopf = el('div', 'stat-kopf');
  const gross = el('div', 'stat-gross'); gross.append(el('b', null, zahlKurz(t.neu_heute)), el('span', null, 'Tokens heute'));
  const neben = el('div', 'stat-neben');
  neben.append(el('span', null, 'plus ' + zahlKurz((t.summe_heute || 0) - (t.neu_heute || 0)) + ' aus dem Zwischenspeicher'));
  if (gestern >= 500000) { const d = (t.neu_heute - gestern) / gestern; neben.append(el('span', d > 0 ? 'mehr' : 'weniger', (d > 0 ? '+' : '') + Math.round(d * 100) + (gleich ? ' % zu gestern um diese Zeit' : ' % zu gestern (ganzer Tag)'))); }
  kopf.append(gross, neben); box.append(kopf);
  box.append(abschnitt('Heute je Stunde', 'Schnitt ' + zahlKurz(proStunde) + ' pro Stunde'), stundenKurve(t));
  box.append(abschnitt('Letzte 7 Tage', 'nach Modell'), tageKurve(t));
  const leg = el('div', 'legende');
  for (const m of new Set(v.flatMap(x => Object.entries(x.je_modell || {}).filter(([, n]) => n > 0).map(([m]) => m)))) { const s = el('span'); const p = el('i'); p.style.background = MODELL_FARBE[m] || MODELL_FARBE.Andere; s.append(p, document.createTextNode(m)); leg.append(s); }
  box.append(leg);
  // Je Raum
  const jr = Object.entries(t.je_raum || {}).sort((a, b) => b[1].neu - a[1].neu), ges = Math.max(1, t.neu_heute);
  if (jr.length) {
    box.append(abschnitt('Je Raum heute'));
    const namen = Object.fromEntries((H().RAEUME || []).map(r => [r.key, r.name]));
    for (const [k, w] of jr) {
      const z = el('button', 'stat-zeile'); z.type = 'button'; const p = el('i', 'raute'); p.style.setProperty('--c', farbe(k));
      z.append(p, el('span', null, namen[k] || k), el('b', null, zahlKurz(w.neu)), el('em', null, Math.round(w.neu / ges * 100) + ' %'));
      z.title = zahlKurz(w.gesamt) + ' mit Zwischenspeicher, davon ' + zahlKurz(w.aus) + ' geschrieben';
      z.onclick = () => { klick(); H().zeigeRaum?.(k, true); };
      box.append(z, balken(w.neu / ges, farbe(k)));
    }
  }
  // Je Modell
  const mod = Object.entries(t.je_modell || {}).filter(([, w]) => w.neu > 0).sort((a, b) => b[1].neu - a[1].neu);
  if (mod.length) {
    box.append(abschnitt('Je Modell heute'));
    for (const [m, w] of mod) { const z = el('div', 'stat-zeile'); const p = el('i', 'punkt'); p.style.background = MODELL_FARBE[m] || MODELL_FARBE.Andere; z.append(p, el('span', null, m), el('b', null, zahlKurz(w.neu)), el('em', null, Math.round(w.neu / ges * 100) + ' %')); box.append(z, balken(w.neu / ges, MODELL_FARBE[m])); }
  }
  // Wer heute am meisten braucht
  const d = daten(), nachId = Object.fromEntries(d.agenten.map(a => [a.id, a]));
  const top = Object.entries(t.je_sitzung || {}).filter(([id]) => nachId[id]).sort((a, b) => b[1].neu - a[1].neu).slice(0, 4);
  if (top.length) {
    box.append(abschnitt('Wer heute am meisten braucht'));
    for (const [id, w] of top) {
      const a = nachId[id], z = el('button', 'stat-zeile agent'); z.type = 'button';
      const name = el('span'); name.append(el('b', null, a.name || 'Agent'), el('small', null, a.titel || ''));
      z.append(el('i', 'punkt z-' + a.zustand), name, el('b', null, zahlKurz(w.neu)));
      z.onclick = () => { klick(); H().waehle?.(id); }; box.append(z);
    }
  }
  // Grenzen (wird unten mit den Kacheln nach oben unter die Kopfzahl gestellt, damit nichts Wichtiges erst beim Scrollen kommt)
  const abHier = box.children.length;
  box.append(abschnitt('Grenzen'));
  const farbeFrei = p => p <= 15 ? 'var(--rot)' : p <= 35 ? 'var(--gelb)' : 'var(--gruen)';
  // Überall steht, was noch frei ist, genau wie an den Tanks
  const grenze = (txt, frei, ab) => { const z = el('div', 'stat-zeile'), leer = frei <= 0; z.append(el('span', null, txt), el('b', null, leer ? 'leer' : Math.round(frei) + ' % frei')); if (ab) z.append(el('em', null, (leer ? 'weiter ' : 'voll ') + ab)); box.append(z, leer ? el('div', 'balken') : balken(frei / 100, farbeFrei(frei))); };
  const lim = t.codex_limit || {};
  for (const [k, txt] of [['kurz', 'Codex 5 h'], ['lang', 'Codex Woche']]) {
    const l = lim[k]; if (!l || l.prozent == null || (l.reset && l.reset * 1000 < Date.now())) continue;   // abgelaufenes Fenster ist zurückgesetzt
    grenze(txt, 100 - l.prozent, l.reset ? new Date(l.reset * 1000).toLocaleString('de-DE', l.reset * 1000 - Date.now() < 86400000 ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' }).replace('.,', '') : '');
  }
  box.append(el('p', 'stat-hinweis', 'Claude schreibt seine Grenzen nicht in die lokalen Protokolle. Die Auslastung steht in der Claude-App unter Einstellungen, Nutzung.'));
  // Kacheln
  const wart = d.agenten.filter(a => a.zustand === 'braucht_dich').sort((a, b) => a.letzte - b.letzte)[0];
  const offen = (d.geister || []).filter(g => (g.prs || []).some(p => p.zustand === 'open')).length;
  const arbeiten = d.agenten.filter(a => a.zustand === 'arbeitet').length;
  const kacheln = el('div', 'kacheln');
  const kachel = (zahl, txt, art, tun) => { const k = el(tun ? 'button' : 'div', 'kachel' + (art ? ' ' + art : '')); if (tun) { k.type = 'button'; k.onclick = () => { klick(); tun(); }; } k.append(el('b', null, zahl), el('span', null, txt)); return k; };
  kacheln.append(
    kachel(wart ? Math.max(1, Math.round((Date.now() / 1000 - wart.letzte) / 60)) + ' min' : 'niemand', wart ? (wart.name || 'Jemand') + ' wartet auf dich' : 'wartet auf dich', wart ? 'warn' : '', wart ? () => H().waehle?.(wart.id) : null),
    kachel(String(arbeiten), arbeiten === 1 ? 'Agent arbeitet' : 'Agenten arbeiten'),
    kachel(String(offen), offen === 1 ? 'Änderung aus der Cloud wartet' : 'Änderungen aus der Cloud warten', offen ? 'warn' : '', offen ? () => { const g = (d.geister || []).find(g => (g.prs || []).some(p => p.zustand === 'open')); if (g) H().zeigeGeister?.(g.abteilung); } : null),
    kachel(zahlKurz(t.aus_heute || 0), 'Tokens selbst geschrieben'));
  box.insertBefore(kacheln, box.children[abHier]);
  kopf.after(...[...box.children].slice(abHier));
}

// ---------------------------------------------------------------- Für die Szene
function raumTokenText(key) { const w = ((tok && tok.je_raum) || {})[key]; return w && w.neu ? zahlKurz(w.neu) + ' Tokens heute' : ''; }

function start() {
  if (start.fertig) return; start.fertig = true;
  for (const t of document.querySelectorAll('.dock-teil')) teilEinrichten(t);
  for (const g of document.querySelectorAll('.glas')) glasFilter(g);
  tokensHolen(); setInterval(tokensHolen, 20000);
  setInterval(live, 30000);
}

// ---------- Pull Request übernehmen: erst Vorschau mit allem Wichtigen, dann ein bewusster Klick
async function haus_post(pfad, daten) {
  try {
    const r = await fetch(pfad, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Haus': '1' }, body: JSON.stringify(daten), signal: AbortSignal.timeout(100000) });
    if (!r.ok) return { ok: false, grund: 'Der PC hat abgelehnt (' + r.status + ').', text: 'Der PC hat abgelehnt (' + r.status + ').' };
    return await r.json();
  } catch { return { ok: false, grund: 'Keine Antwort vom PC.', text: 'Keine Antwort vom PC. Bitte in der Liste nachsehen, ob es geklappt hat.' }; }
}
function prKnopf(box, zeile, url) {
  if (window.__handy) {   // Handy ohne PC: übernehmen geht in der GitHub-App, kein Schlüssel auf dem Handy
    const l = document.createElement('a'); l.className = 'knopf uebernehmen'; l.textContent = 'In GitHub übernehmen'; l.href = url; l.target = '_blank'; l.rel = 'noopener'; box.append(l); return;
  }
  const k = document.createElement('button'); k.type = 'button'; k.className = 'knopf uebernehmen'; k.textContent = 'Übernehmen …';
  box.append(k);
  k.onclick = async () => {
    zeile.querySelector('.pr-frage')?.remove();
    const f = document.createElement('div'); f.className = 'pr-frage'; f.textContent = 'Frage GitHub, was sich ändert …'; zeile.append(f);
    k.disabled = true;
    const v = await haus_post('/api/pr_vorschau', { url });
    k.disabled = false; f.textContent = '';
    if (!v.ok) { f.textContent = v.grund || 'Ging nicht.'; f.classList.add('nein'); return; }
    const zeilen = [
      ['Was', v.titel], ['Projekt', v.projekt + ', in ' + v.nach],
      ['Änderung', v.anzahl_dateien + (v.anzahl_dateien === 1 ? ' Datei' : ' Dateien') + ', +' + v.plus + ' / -' + v.minus + (v.dateien.length ? ' (' + v.dateien.slice(0, 3).join(', ') + (v.dateien.length > 3 ? ' …' : '') + ')' : '')],
      ['Prüfungen', v.pruefungen],
    ];
    const t = document.createElement('dl');
    for (const [a, b] of zeilen) { const dt = document.createElement('dt'); dt.textContent = a; const dd = document.createElement('dd'); dd.textContent = b; t.append(dt, dd); }
    f.append(t);
    const unten = document.createElement('div'); unten.className = 'pr-frage-knoepfe'; f.append(unten);
    if (!v.darf) { const n = document.createElement('p'); n.className = 'nein'; n.textContent = v.grund; f.append(n); }
    const ja = document.createElement('button'); ja.type = 'button'; ja.className = 'knopf haupt'; ja.textContent = 'Ja, übernehmen'; ja.disabled = !v.darf;
    const nein = document.createElement('button'); nein.type = 'button'; nein.className = 'knopf'; nein.textContent = 'Abbrechen';
    nein.onclick = () => f.remove();
    ja.onclick = async () => {
      ja.disabled = nein.disabled = true; ja.textContent = 'Übernehme …';
      const e = await haus_post('/api/pr_uebernehmen', { url, sha: v.sha });
      f.replaceChildren(); const m = document.createElement('p'); m.className = e.ok ? 'jaa' : 'nein'; m.textContent = e.text || 'Unbekannte Antwort.'; f.append(m);
      if (e.ok) { k.remove(); zeile.querySelector('.pr-marke')?.replaceChildren('übernommen'); }
    };
    unten.append(ja, nein);
  };
}

window.__ui = { start, raeume, live, verbrauch, raumTokenText, zahlKurz, prKnopf };
