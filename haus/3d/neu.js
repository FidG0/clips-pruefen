// Neue Oberfläche des Hauses (Variante B, 23.12.2026): Für dich, Läuft gerade, Folgenband, Folge ansehen.
(() => {
  const handy = !!window.__handy, eng = handy || innerWidth < 760;   // die Handy-Seite hat ihre eigene Leiste unten (blatt.js)
  document.documentElement.classList.add('neu');
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const hex = n => '#' + n.toString(16).padStart(6, '0'), $ = id => document.getElementById(id);
  let K = null, SCHRITTE = ['Skript', 'Stimme', 'Bilder', 'Schnitt', 'Prüfung', 'Gefällt dir'], fehler = '', offen = null;
  const wurzel = el('div'); wurzel.id = 'neu'; document.body.append(wurzel);
  const blatt = el('aside', 'n-blatt'), band = el('section', 'n-band'), nav = el('nav', 'n-nav');
  wurzel.append(...(handy ? [band] : eng ? [band, nav] : [blatt, band]));
  const wartet = f => f.fertig === 5, da = f => f.fertig === 6 && !f.gepostet;
  const spielt = f => +!!f.videos?.some(v => v.aktuell);   // aktuelle Fassung liegt auf diesem PC
  const offenePrs = () => (K.daten().geister || []).flatMap(g => (g.prs || []).filter(p => p.zustand === 'open' && !p.entwurf).map(() => g));
  const rang = f => wartet(f) ? 0 : da(f) ? 1 : f.gepostet ? 3 : 2;
  const sortiert = F => [...F].sort((a, b) => rang(a) - rang(b) || spielt(b) - spielt(a) || (rang(a) === 2 ? b.fertig - a.fertig : 0));
  const stufen = f => { const s = el('div', 'n-stufen'); s.title = SCHRITTE[f.fertig] ? 'Als Nächstes: ' + SCHRITTE[f.fertig] : 'Alle Schritte fertig'; SCHRITTE.forEach((n, i) => s.append(el('i', i < f.fertig ? 'ok' : i === f.fertig ? 'nun' : ''))); return s; };
  const bild = f => { const b = el('div', 'n-bild' + (f.bild ? '' : ' plan')); if (f.bild) b.style.backgroundImage = `url(${f.bild})`; else b.append(el('span', null, 'Plan')); return b; };
  const kopfZeile = (t, r) => { const h = el('h2', null, t); if (r) h.append(el('small', null, r)); return h; };
  const zahl = (n, eins, viele) => n + ' ' + (n === 1 ? eins : viele);
  const agenten = () => K.daten().agenten || [];

  function fuerDich(F) {
    const s = el('section', 'n-karte dich'), w = sortiert(F.filter(wartet)), r = sortiert(F.filter(da)), brauchen = agenten().filter(a => a.zustand === 'braucht_dich');
    s.append(kopfZeile('Für dich'));
    const zeig = w.length ? w : r;   // wartet nichts, sind die fertigen, noch nicht geposteten Folgen das Wichtigste
    if (zeig.length) {
      const n = el('button', 'n-haupt'), st = el('div', 'n-stapel'); zeig.slice(0, 2).forEach(f => st.append(bild(f)));
      const t = el('div'); t.append(el('b', null, w.length === 1 ? 'Gefällt dir die Folge?' : w.length ? w.length + ' Folgen warten auf dein Urteil' : zahl(r.length, 'Folge ist fertig', 'Folgen sind fertig')), el('span', null, w.length ? w.map(f => f.ort).join(' und ') : 'Noch nicht gepostet')); n.append(st, t, el('em', null, spielt(zeig[0]) ? 'Ansehen' : 'Öffnen')); n.onclick = () => window.__neu.folge(zeig[0]); s.append(n);
    }
    for (const a of brauchen.slice(0, 3)) s.append(zeile(a, 'braucht eine Antwort von dir'));
    if (brauchen.length > 3) s.append(el('p', 'n-ruhig', zahl(brauchen.length - 3, 'weiterer Agent braucht', 'weitere Agenten brauchen') + ' eine Antwort.'));
    if (w.length && r.length) s.append(el('p', 'n-ruhig', zahl(r.length, 'Folge gefällt dir und ist', 'Folgen gefallen dir und sind') + ' noch nicht gepostet.'));
    if (!agenten().length) return s;
    const pr = offenePrs();
    if (pr.length) { const b = el('button', 'n-ruhig n-link', zahl(pr.length, 'Änderung aus der Cloud wartet', 'Änderungen aus der Cloud warten') + ' auf dein Ja'); b.onclick = () => window.__haus.zeigeGeister(pr[0].abteilung); s.append(b); return s; }
    if (!w.length && !brauchen.length && !tisch) s.append(el('p', 'n-ruhig', 'Gerade wartet nichts auf deine Antwort.')); else if (!brauchen.length && !tisch) s.append(el('p', 'n-ruhig', 'Kein Agent braucht gerade eine Antwort.'));
    return s;
  }
  const gesuchte = () => agenten().filter(a => a.zustand === 'arbeitet').sort((a, b) => (b.abteilung === 'clips') - (a.abteilung === 'clips') || b.letzte - a.letzte);
  function zeile(a, satz) {
    const r = K.RAUM[a.abteilung] || K.RAUM.werkstatt, z = el('button', 'n-zeile'); z.style.setProperty('--c', hex(r.farbe));
    const t = el('div'); t.append(el('b', null, a.titel), el('span', null, (a.name || 'Agent') + ', ' + r.name + (satz || a.jetzt ? ' · ' + (satz || a.jetzt) : ''))); z.append(el('i', 'n-kopf', (a.name || '?')[0]), t); z.onclick = () => K.waehle(a.id); return z;
  }
  function laeuft(max) {
    const s = el('section', 'n-karte'), l = gesuchte(), b = K.daten().zaehler?.bereit || 0; if (!agenten().length) { s.append(kopfZeile('Läuft gerade'), el('p', 'n-ruhig', 'Wird geladen …')); return s; } s.append(kopfZeile('Läuft gerade', l.length + ' von ' + (l.length + b)));
    l.slice(0, max).forEach(a => s.append(zeile(a))); if (!l.length) s.append(el('p', 'n-ruhig', 'Gerade arbeitet niemand.'));
    if (l.length > max) s.append(el('p', 'n-ruhig', zahl(l.length - max, 'weiterer', 'weitere') + ' im Haus')); return s;
  }
  function weitergabe() { const u = new Date().toTimeString().slice(0, 5); return 'Nächste Weitergabe ' + (u < '07:20' ? 'heute 7:20' : u < '18:20' ? 'heute 18:20' : 'morgen 7:20'); }
  function fuss() {
    const s = el('div', 'n-paar');
    for (const [n, t, tun] of [['Besprechung', tisch ? zahl(tisch, 'Thread braucht dich', 'Threads brauchen dich') : weitergabe(), () => K.zeigeRaum('mitte', true)], ['Verbrauch', 'Limits und Tokens', verbrauch]]) { const b = el('button', 'n-karte n-bsp'); b.append(el('b', null, n), el('span', null, t)); b.onclick = tun; if (n === 'Besprechung' && tisch) b.classList.add('ruft'); s.append(b); }
    return s;
  }
  // Wie viele Threads laut Besprechung eine Antwort brauchen (die öffnet sich nicht mehr von selbst, darum steht die Zahl hier)
  let tisch = 0;
  async function tischHolen() { try { const d = await fetch('/api/besprechung').then(x => x.json()); tisch = d.tisch?.zahl?.braucht_dich || 0; } catch { /* alter Stand bleibt */ } }
  function verbrauch() { const an = document.documentElement.classList.toggle('zeig-verbrauch'); if (an) K.panelZu(); }

  // ---------------------------------------------------------------- Folgenband
  let bandText = '';
  function folgenBand(F) {
    const text = JSON.stringify(F.map(f => [f.titel, f.fertig, f.text, f.gepostet, !!f.bild, f.fehlt?.length, spielt(f)])) + fehler; if (text === bandText) return; bandText = text;
    const weit = band.querySelector('.n-reihe')?.scrollLeft || 0, bau = F.filter(f => f.fertig < 5).length;
    const k = el('div', 'n-bandkopf'), r = el('div', 'n-reihe'); k.append(el('b', null, 'Krumm gebaut'), el('span', null, fehler || [F.filter(wartet).length && zahl(F.filter(wartet).length, 'wartet auf dich', 'warten auf dich'), F.filter(da).length && F.filter(da).length + ' fertig, nicht gepostet', bau && bau + ' im Bau'].filter(Boolean).join(', ')));
    sortiert(F).forEach(f => { const c = el('button', 'n-folge' + (wartet(f) ? ' wartet' : '')), t = el('div'); t.append(el('small', null, f.ort), el('b', null, f.titel), stufen(f), el('span', null, da(f) && f.fehlt?.length ? 'Fertig, ' + zahl(f.fehlt.length, 'Punkt', 'Punkte') + ' offen' : f.text)); c.append(bild(f), t); c.onclick = () => window.__neu.folge(f); r.append(c); });
    r.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { r.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    const rand = () => { r.classList.toggle('links', r.scrollLeft > 4); r.classList.toggle('rechts', r.scrollLeft < r.scrollWidth - r.clientWidth - 4); }; r.addEventListener('scroll', rand);
    band.replaceChildren(k, r); r.scrollLeft = weit; requestAnimationFrame(rand);
  }

  // ---------------------------------------------------------------- Eine Folge: Video, Schritte, Texte
  async function kopiere(t, knopf) {
    let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { const a = el('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); ok = document.execCommand('copy'); a.remove(); }
    const alt = knopf.textContent; knopf.textContent = ok ? 'Kopiert' : 'Ging nicht'; setTimeout(() => { knopf.textContent = alt; }, 1600);
  }
  function fenster(f) {
    const box = $('panel-inhalt'), kopf = el('div', 'p-kopf n-fkopf'), t = el('div'); offen = f.titel;
    t.append(el('div', 'p-titel', f.titel), el('div', 'p-unter', f.ort + ' · ' + f.text)); kopf.append(bild(f), t); box.replaceChildren(kopf);
    if (!f.videos?.some(v => v.aktuell) && f.fertig >= 4) {
      const link = agenten().find(a => a.projekt === 'Zentrale' && a.link_projekt)?.link_projekt;
      box.append(el('p', 'n-hinweis', (handy ? (f.gepostet ? 'Die Folge ist gepostet. ' : 'Videos spielen im Haus nur am PC. ') : 'Die aktuelle Fassung liegt nicht auf diesem PC. ') + (handy && f.gepostet ? '' : f.wo ? f.wo.replace(/\.?$/, '.') : 'Wo sie liegt, ist im Plan nicht eingetragen.') + (f.videos?.length ? ' Unten siehst du nur die alte Fassung.' : '')));
      if (link && /Zentrale/.test(f.wo || '')) { const a = el('a', 'knopf haupt n-zentrale', 'Projekt Zentrale öffnen'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; box.append(a); }
    }
    if (f.videos?.length) {
      const v = el('video', 'n-video'); v.controls = true; v.preload = 'metadata'; v.playsInline = true; let i = 0;
      const wahl = el('div', 'n-wahl'), setze = n => { i = n; v.src = f.videos[n].src; [...wahl.children].forEach((b, m) => b.setAttribute('aria-pressed', m === n)); };
      f.videos.forEach((x, n) => { const b = el('button', null, x.name); b.onclick = () => { setze(n); v.play().catch(() => {}); }; wahl.append(b); });
      const weg = el('p', 'n-ruhig', 'Das Video lässt sich gerade nicht laden.'); weg.hidden = true; v.onerror = () => { weg.hidden = false; }; v.onloadedmetadata = () => { weg.hidden = true; };
      setze(0); box.append(v, wahl, weg);
    }
    if (wartet(f)) { const a = agenten().find(x => x.abteilung === 'clips' && x.zustand !== 'fertig'); if (a) { const b = el('button', 'knopf haupt n-zentrale', 'Antworten: an ' + (a.name || 'den Agenten') + ' schreiben'); b.onclick = () => K.waehle(a.id); box.append(b); } }
    const l = el('ol', 'n-schritte'); SCHRITTE.forEach((n, i) => { const z = el('li', i < f.fertig ? 'ok' : i === f.fertig ? 'nun' : ''); z.append(el('i'), el('span', null, n), el('small', null, i < f.fertig ? 'fertig' : i === f.fertig ? (i === 5 ? 'wartet auf dich' : 'dran') : '')); l.append(z); });
    box.append(el('h4', null, 'Stand'), l);
    if (f.fehlt?.length && f.fertig >= 4) { const u = el('ul', 'n-fehlt'); f.fehlt.forEach(x => u.append(el('li', null, x.replace(/^Notiz: /, '')))); box.append(el('h4', null, 'Vor dem Posten'), u); }
    const NAME = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram' }, je = new Map(); for (const [k, x] of Object.entries(f.titel_je || {})) je.set(x, [...(je.get(x) || []), NAME[k] || k]);
    const titel = [...je].map(([x, orte]) => [orte.length === 3 ? 'Titel, überall gleich' : 'Titel für ' + orte.join(' und '), x]);
    if (titel.length || f.beschreibung) box.append(el('h4', null, 'Titel und Beschreibung'));
    for (const [was, x] of [...titel, ['Beschreibung', f.beschreibung]].filter(y => y[1])) { const d = el('div', 'n-text'), b = el('button', null, 'Kopieren'); b.onclick = () => kopiere(x, b); const p = el('p'); p.append(el('small', null, was), document.createTextNode(x)); d.append(p, b); box.append(d); }
    box.scrollTop = 0; $('panel').scrollTop = 0; $('panel').classList.remove('zu');
  }
  new MutationObserver(() => { const p = $('panel'); if (p.classList.contains('zu')) { p.querySelectorAll('video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); }); offen = null; } else document.documentElement.classList.remove('zeig-verbrauch'); }).observe($('panel'), { attributes: true, attributeFilter: ['class'] });

  // ---------------------------------------------------------------- Handy: Leiste unten
  function alleAgenten() {
    const box = $('panel-inhalt'); K.panelZu(); box.replaceChildren(el('h3', null, 'Agenten'));
    for (const [n, z] of [['Braucht dich', 'braucht_dich'], ['Arbeitet', 'arbeitet'], ['Bereit', 'bereit']]) { const l = agenten().filter(a => a.zustand === z); if (l.length) box.append(el('h4', null, n), ...l.map(a => zeile(a))); }
    $('panel').classList.remove('zu');
  }
  let tab = 'Folgen';
  function navi() {
    const T = { Haus: ['M3 11l9-7 9 7M6 9.5V20h12V9.5', () => { K.panelZu(); $('heim').click(); }], Folgen: ['M4 5h16v14H4zM10 9l5 3-5 3z', () => K.panelZu()], Agenten: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-5 15-5 16 0', alleAgenten], Besprechung: ['M4 5h16v11H9l-5 4z', () => K.zeigeRaum('mitte')], Verbrauch: ['M5 20V11M12 20V4M19 20v-6', () => { K.panelZu(); document.documentElement.classList.add('zeig-verbrauch'); }] };
    nav.replaceChildren(...Object.entries(T).map(([n, [d, tun]]) => { const b = el('button', n === tab ? 'an' : ''); b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`; b.append(el('span', null, n)); b.onclick = () => { tab = n; document.documentElement.classList.remove('zeig-verbrauch'); band.classList.toggle('weg', n !== 'Folgen'); tun(); navi(); }; return b; }));
  }

  function satz(F) {
    const z = K.daten().zaehler || {}, u = $('zaehler'); let s = document.querySelector('.n-satz'); if (!s) { s = el('p', 'n-satz'); u.after(s); }
    const w = F.filter(wartet).length, g = z.braucht_dich || 0, p = offenePrs().length, teile = [g && zahl(g, 'Agent', 'Agenten'), w && zahl(w, 'Folge', 'Folgen'), p && zahl(p, 'Änderung', 'Änderungen'), tisch && zahl(tisch, 'Thread', 'Threads')].filter(Boolean);
    if (!agenten().length) { s.replaceChildren(el('i'), 'Wird geladen …'); return; }
    s.replaceChildren(el('i', z.arbeitet ? 'an' : ''), el('b', null, (z.arbeitet || 0) + (eng ? ' arbeiten' : z.arbeitet === 1 ? ' Agent arbeitet' : ' Agenten arbeiten')), document.createTextNode(', ' + (teile.length ? teile.join(' und ') + (g + w + p + tisch === 1 ? ' wartet' : ' warten') + ' auf dich' : 'nichts wartet auf dich')));
  }
  // Handy: eine Zeile zum Antippen statt der Karte „Für dich“. Jeder Knopf führt genau dorthin, wo etwas wartet.
  let chipText = '';
  function chips(F) {
    const z = K.daten().zaehler || {}, S = window.__spiegel?.S.stand || {}, p = (S.prs?.liste || []).filter(x => !x.entwurf).length, g = z.braucht_dich || 0, w = F.filter(wartet);
    tisch = (S.besprechung?.tisch?.threads || []).filter(t => t.beschluss === 'braucht_dich').length;   // immer der frische Stand, nicht der alle 10 Minuten
    const reiter = n => () => document.querySelector(`#reiter [data-ansicht=${n}]`)?.click();
    const l = [[zahl(z.arbeitet || 0, 'arbeitet', 'arbeiten'), reiter('agenten'), z.arbeitet ? 'an' : ''], g && [zahl(g, 'Agent wartet', 'Agenten warten'), () => K.waehle(agenten().find(a => a.zustand === 'braucht_dich').id), 'ruft'],
      w.length && [zahl(w.length, 'Folge wartet', 'Folgen warten'), () => window.__neu.folge(w[0]), 'ruft'], tisch && [zahl(tisch, 'Thread braucht dich', 'Threads brauchen dich'), () => K.zeigeRaum('mitte', true), 'ruft'],
      p && [zahl(p, 'Änderung', 'Änderungen'), reiter('prs'), 'ruft']].filter(Boolean);
    if (l.length === 1 && agenten().length) l.push(['nichts wartet auf dich', reiter('agenten'), '']);
    if (!agenten().length) l.splice(0, l.length, ['Wird geladen …', () => {}, '']);
    const text = JSON.stringify(l.map(x => [x[0], x[2]])); if (text === chipText) return; chipText = text;
    let s = document.querySelector('.n-chips'); if (!s) { s = el('div', 'n-chips'); $('kopf').append(s); }
    s.replaceChildren(...l.map(([t, tun, k]) => { const b = el('button', k, t); b.type = 'button'; b.onclick = tun; return b; }));
  }
  let blattText = '';
  function malen() {
    const F = K.FOLGEN; band.classList.toggle('leer', handy && !F.length); folgenBand(F); if (handy) { chips(F); return; } satz(F); if (eng) return;
    const neu = [fuerDich(F), laeuft(innerHeight < 760 ? 1 : innerHeight < 900 ? 2 : 4), fuss()], text = neu.map(n => n.textContent).join('|');
    if (text === blattText) return; blattText = text;   // nur bei echter Änderung neu zeichnen, sonst verliert ein Knopf mitten im Klick den Griff
    const war = [...blatt.querySelectorAll('button')].indexOf(document.activeElement); blatt.replaceChildren(...neu); if (war >= 0) blatt.querySelectorAll('button')[war]?.focus();
  }
  const bauStand = F => JSON.stringify(F.map(f => [f.titel, f.fertig, f.bau]).sort());
  let gebaut = '', beruehrt = 0;
  addEventListener('pointerdown', () => { beruehrt = Date.now(); }, true);   // nie neu laden, während jemand gerade tippt oder dreht
  // Je Stand höchstens einmal neu laden, sonst dreht sich die Seite im Kreis, falls der Speicher gesperrt ist
  const einmal = s => { try { if (sessionStorage.getItem('haus-gebaut') === s) return false; sessionStorage.setItem('haus-gebaut', s); return true; } catch { return false; } };
  async function auffrischen() {
    // Insel und Kartenbilder entstehen beim Laden. Hat sich ein Schritt geändert und Marvin gerade nichts offen, einmal neu laden.
    if (gebaut && bauStand(K.FOLGEN) !== gebaut && (gebaut === '[]' || Date.now() - beruehrt > 20000) && !document.querySelector('#hilfe-box.offen') && !/beenden/.test($('meeting').textContent) && $('panel').classList.contains('zu') && !document.documentElement.classList.contains('zeig-verbrauch') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '') && !document.body.classList.contains('blatt-offen') && einmal(bauStand(K.FOLGEN))) { location.reload(); return; }
    try { const d = await fetch('/api/krumm').then(x => x.json()); fehler = d.fehler ? 'Der Folgenstand lässt sich gerade nicht lesen' : '';
      for (const n of d.folgen) { const a = K.FOLGEN.find(f => f.titel === n.titel); if (a) Object.assign(a, n); else K.FOLGEN.push(n); }
    } catch { fehler = 'Der Haus-Dienst antwortet gerade nicht'; }
  }
  window.__neu = {
    folgenLaden(d) { if (d.schritte?.length) SCHRITTE = d.schritte; fehler = d.fehler ? 'Der Folgenstand lässt sich gerade nicht lesen' : ''; return d.folgen || []; },
    rand() { if (handy) { const b = band.getBoundingClientRect(), k = $('kopf').getBoundingClientRect(); return [0, 0, k.bottom || 60, b.height ? innerHeight - b.top : 88]; } return eng ? [0, 0, 60, 236] : [blatt.offsetWidth + 30, 16, 60, band.offsetHeight + 16]; },
    mitte() { return eng ? [1.5, -9] : [20, 1.5]; },
    start(k) { K = k; gebaut = bauStand(K.FOLGEN); if (!handy) $('untertitel').textContent = 'Krumm gebaut, Spiel und Klavier'; if (eng && !handy) navi(); malen(); setInterval(malen, 2500); setInterval(auffrischen, 30000); if (!K.FOLGEN.length) setTimeout(() => auffrischen().then(() => setTimeout(auffrischen, 500)), 3000); if (handy) {
      // Der erste Folgenstand kommt erst nach dem Anmelden: dann sofort bauen, nicht erst eine halbe Minute später mitten in der Benutzung
      let erst = !K.FOLGEN.length; window.__spiegel?.an(S => { if (erst && S.stand.projekte?.krumm) { erst = false; auffrischen().then(auffrischen); } });
      return;
    } setTimeout(tischHolen, 3000); setInterval(tischHolen, 600000); },
    folge(f) { if (!K) return; K.panelZu(); const p = K.orte.get(f.titel); if (p) K.fliegeZu(p.clone(), eng ? 2.4 : 1.7); fenster(f); },
    offen: () => offen,
  };
})();
