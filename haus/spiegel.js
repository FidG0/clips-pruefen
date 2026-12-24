// Agenten-Haus am Handy (17.12.2026): Brücke zwischen dem Supabase-Spiegel und dem 3D-Haus vom PC.
// Das 3D-Haus (haus/3d) ist dieselbe Datei wie am PC und fragt /api/stand, /api/besprechung, /api/tokens usw.
// Am Handy gibt es keinen Haus-Dienst. Diese Datei beantwortet genau diese Anfragen aus dem Spiegel,
// den der PC alle 10 Sekunden nach Supabase schreibt (nur Geändertes) (Tabelle haus_stand). Ohne Login kommt nichts.
(() => {
  "use strict";
  const URL_ = "https://ycmecdixsdfhcspqeinw.supabase.co";
  const KEY = "sb_publishable_cyLyZvgu7N2RbPv58E7aBA_AigcopE6";   // öffentlich gedacht, Schutz über Login + Zeilenschutz
  const sb = supabase.createClient(URL_, KEY);
  window.__handy = true;

  // ---------- Zustand ----------
  const S = { stand: {}, zeilen: [], info: null, pcAn: false, offline: false, letzter: 0, angemeldet: false, nurLesen: false, konto: null, hoerer: [] };
  const melde = () => S.hoerer.forEach(f => { try { f(S); } catch (e) { console.error(e); } });

  // ---------- Letzter Stand bleibt nur auf diesem Handy, pro Konto, höchstens 14 Tage ----------
  const SPEICHER = "agentenhaus-stand-", KONTO = "agentenhaus-konto", ALT_MAX = 14 * 24 * 3600 * 1000;
  const merken = () => { if (S.konto) try { localStorage.setItem(SPEICHER + S.konto, JSON.stringify({ zeilen: S.zeilen, info: S.info, geholt: Date.now() })); } catch (e) {} };
  const gemerkt = id => { try { const a = JSON.parse(localStorage.getItem(SPEICHER + id) || "null"); return a && Date.now() - a.geholt < ALT_MAX ? a : null; } catch (e) { return null; } };
  const vergessen = () => { S.konto = null; try { sessionStorage.removeItem("haus-gebaut"); } catch (e) {} try { localStorage.removeItem(KONTO); Object.keys(localStorage).filter(k => k.startsWith(SPEICHER)).forEach(k => localStorage.removeItem(k)); } catch (e) {} };

  function auswerten() {
    S.stand = {};
    for (const z of S.zeilen) if (z.teil !== "puls") S.stand[z.teil] = { ...z.daten, _stand: z.stand };
    const zeiten = S.zeilen.map(z => new Date(z.stand).getTime()).filter(x => x > 0);
    const clips = S.info?.letzter_abgleich ? S.info.letzter_abgleich * 1000 : 0;
    S.letzter = Math.max(0, clips, ...zeiten);
    // PC gilt als an, wenn der Haus-Abgleich oder der Clips-Abgleich vor höchstens 3 Minuten lief.
    S.pcAn = !S.offline && S.letzter > 0 && Date.now() - S.letzter < 3 * 60000;
  }

  let laedt = null;
  async function laden(zweiterVersuch) {
    if (laedt && !zweiterVersuch) return laedt;
    laedt = (async () => {
      try {
        // Live (17.12.): erst nur Zeitstempel holen (winzig), dann nur die Teile, die sich geändert haben
        const kopf = await sb.from("haus_stand").select("teil,stand");
        let s = kopf;
        if (!kopf.error) {
          const alt = new Map(S.zeilen.map(z => [z.teil, z])), neu = (kopf.data || []).filter(z => z.teil !== "puls" && alt.get(z.teil)?.stand !== z.stand).map(z => z.teil);
          const voll = neu.length ? await sb.from("haus_stand").select("teil,daten,stand").in("teil", neu) : { data: [] };
          if (voll.error) s = voll;
          else { const frisch = new Map((voll.data || []).map(z => [z.teil, z])); s = { data: (kopf.data || []).map(z => frisch.get(z.teil) || (z.teil === "puls" ? z : { ...alt.get(z.teil), stand: alt.get(z.teil)?.stand ?? z.stand })) }; }
        }
        const [i] = await Promise.all([
          sb.from("info").select("wert").eq("schluessel", "pc").maybeSingle()]);
        if (s.error && (s.status === 401 || s.error.code === "PGRST301" || /JWT expired|invalid JWT/i.test(s.error.message))) {
          // Erst einmal auffrischen. Klappt das nicht: abmelden, aber den gemerkten Stand fürs Offline-Lesen behalten
          const r = zweiterVersuch ? { error: 1 } : await sb.auth.refreshSession();
          if (r.error) { S.angemeldet = false; await sb.auth.signOut(); auswerten(); melde(); return; }
          return laden(true);
        }
        if (s.error) throw s.error;
        if (!(await sb.auth.getSession()).data.session) return;          // inzwischen abgemeldet
        S.zeilen = s.data || []; S.info = i.data?.wert || null; S.offline = false; S.fehler = "";
        merken();
      } catch (f) {
        const netz = !navigator.onLine || /fetch|network|Failed|Load failed/i.test(f.message || "");
        if (!netz) { S.fehler = f.message || String(f); }
        else { const alt = S.konto && gemerkt(S.konto); if (alt) { S.zeilen = alt.zeilen; S.info = alt.info; } S.offline = true; }
      }
      auswerten(); melde();
    })().finally(() => { laedt = null; });
    return laedt;
  }

  // ---------- Anmelden ----------
  async function start() {
    const { data } = await sb.auth.getSession();
    S.konto = data.session?.user?.id || localStorage.getItem(KONTO) || null;
    if (data.session) localStorage.setItem(KONTO, S.konto);
    // Offline läuft die Anmeldung nach etwa einer Stunde ab. Dann trotzdem den gespeicherten Stand zeigen, nur lesen.
    const alt = !data.session && !navigator.onLine && S.konto && gemerkt(S.konto);
    S.angemeldet = !!data.session; S.nurLesen = !!alt;
    if (alt) { S.zeilen = alt.zeilen; S.info = alt.info; S.offline = true; auswerten(); }
    melde();
    if (data.session) laden();
  }
  async function anmelden(mail, pw) {
    const { error } = await sb.auth.signInWithPassword({ email: mail, password: pw });
    if (!error) await start();
    return error;
  }
  async function abmelden() { vergessen(); S.zeilen = []; S.stand = {}; S.angemeldet = false; S.nurLesen = false; await sb.auth.signOut(); auswerten(); melde(); }
  sb.auth.onAuthStateChange(e => { if (e === "SIGNED_OUT" && S.angemeldet) { vergessen(); S.zeilen = []; S.angemeldet = false; auswerten(); melde(); } });

  // ---------- Spiegel -> Format des PC-Hauses ----------
  const RAUM_NAMEN = { spiel: "Spiele-Studio", gehirn: "Gehirn-Archiv", clips: "Krumm-Studio", klavier: "Klavier-App", codex: "Codex-Ecke", werkstatt: "Werkstatt" };
  function raumVon(a) {
    if (a.art === "codex") return "codex";
    const t = `${a.raum || ""} ${a.projekt || ""}`.toLowerCase();
    for (const [k, n] of Object.entries(RAUM_NAMEN)) if (t.includes(n.toLowerCase())) return k;
    if (/spiel|roblox|element|kanone/.test(t)) return "spiel";
    if (/gehirn|archiv|wissen/.test(t)) return "gehirn";
    if (/clip|krumm|schnitt|video/.test(t)) return "clips";
    if (/klavier|piano/.test(t)) return "klavier";
    if (/codex/.test(t)) return "codex";
    return "werkstatt";
  }
  const ZUSTAND = { wartet: "braucht_dich", arbeitet: "arbeitet", bereit: "bereit", fertig: "fertig", pause: "fertig" };
  function hausStand() {
    const liste = S.stand.agenten?.liste || [], prs = S.stand.prs?.liste || [];
    const agenten = [], geister = [];
    for (const a of liste) {
      const abt = raumVon(a);
      if (a.art === "cloud" && a.name === "Cloud") {        // Cloud-Thread, den das Haus nur über seine Pull Requests kennt
        const eigene = prs.filter(p => p.thread_link && p.thread_link === a.link)
          .map(p => ({ zustand: "open", entwurf: !!p.entwurf, url: p.url, titel: p.titel, repo: p.repo }));
        geister.push({ id: a.id, titel: a.titel, abteilung: abt, abteilung_name: RAUM_NAMEN[abt], offen: a.status === "bereit", link: a.link, letzte: a.zeit, prs: eigene, projekt: a.projekt });
        continue;
      }
      let zustand = ZUSTAND[a.status] || "bereit", jetzt = a.jetzt || a.letzter_schritt || "";
      // PC aus: Threads auf dem PC arbeiten nicht, sie sitzen in "Pause und Fertig". Wer auf Marvin wartet, wartet weiter.
      if (!S.pcAn && a.art === "pc" && zustand === "arbeitet") { zustand = "fertig"; jetzt = "Pause, der PC ist aus" + (jetzt ? ". Zuletzt: " + jetzt : ""); }
      agenten.push({
        id: a.id, name: a.name, modell: String(a.modell || "").toLowerCase(), art: a.art === "codex" ? "codex" : "claude",
        titel: a.titel || "Ohne Titel", abteilung: abt, abteilung_name: RAUM_NAMEN[abt], projekt: a.projekt,
        zustand, lebt: zustand !== "fertig", jetzt, jetzt_zeit: a.zeit, letzte: a.zeit ? Date.parse(a.zeit) / 1000 : 0, // PC-Haus: Sekunden seit 1970
        link: a.link || "", link_projekt: a.link_projekt || (S.stand.projekte?.liste || []).find(p => p.name === a.projekt)?.link || "",
        rolle: a.leitung ? "teamleitung" : "mitarbeiter", unter_agenten: [],
        ereignisse: a.letzter_schritt ? [{ zeit: a.zeit, art: "werkzeug", werkzeug: "", text: a.letzter_schritt }] : [],
        // 22.12.: echter Live-Verlauf vom PC (letzte Schritte, Nachrichten mit Inhalt)
        taten: Array.isArray(a.taten) && a.taten.length ? a.taten.map(t => ({ ...t, laeuft: zustand === "arbeitet" && !!t.laeuft })) : undefined,
      });
    }
    const zaehler = {}; for (const a of agenten) zaehler[a.zustand] = (zaehler[a.zustand] || 0) + 1;
    return { agenten, geister, zaehler, handy: { pcAn: S.pcAn, offline: S.offline, letzter: S.letzter } };
  }
  const GRUPPE_ART = { wartet: "wartet", vergessen: "vergessen", herum: "liegt", veraltet: "veraltet" };
  function hausBesprechung() {
    const b = S.stand.besprechung || {}, funde = [];
    for (const [gruppe, art] of Object.entries(GRUPPE_ART))
      for (const f of b[gruppe] || []) { const [titel, ...rest] = String(f.text || "").split(": "); funde.push({ art, titel: rest.length ? titel : f.text, text: rest.join(": "), wer: /^(Marvin|Claude|Codex)$/.test(f.fuer) ? f.fuer : "Claude", link: f.link }); }
    const zahl = {}; for (const f of funde) zahl[f.art] = (zahl[f.art] || 0) + 1;
    const entwuerfe = (b.entwuerfe || []).map((e, i) => {
      const abschnitte = String(e.text || "").split("\n").map(z => { const k = z.indexOf(": "); return k > 0 ? [z.slice(0, k), z.slice(k + 2)] : ["Text", z]; });
      const [name, titel] = String(e.fuer || "").split(" · ");
      return { agent: "spiegel" + i, name: name || "Agent", titel: titel || abschnitte[0]?.[1] || "", abschnitte, link: e.link };
    });
    if (b.tisch) b.tisch.zahl = { braucht_dich: (b.tisch.threads || []).filter(t => t.beschluss === "braucht_dich").length };
    return { tisch: b.tisch, funde, zahl, entwuerfe, prs_offen: (S.stand.prs?.liste || []).filter(p => !p.entwurf).length, punkte_zahl: {},
      schalter: { masterprompts_ki: false, beschluesse: !!b.tisch }, quellen_fehler: S.pcAn ? [] : ["Stand vom PC von " + new Date(S.letzter || Date.now()).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) + ", ohne PC nicht frischer. Schärfen mit ChatGPT geht nur am PC."] };
  }
  // 23.12.: Folgenstand von Krumm gebaut, reist im Teil „projekte“ mit. Das 3D-Haus fragt ihn beim Laden genau einmal ab,
  // da ist der Spiegel oft noch nicht da: dann den gemerkten Stand nehmen, sonst kurz warten.
  const ersterStand = async () => { for (let i = 0; i < 15 && !S.zeilen.length; i++) await new Promise(r => setTimeout(r, 200)); };
  async function hausKrumm() {
    const da = () => S.stand.projekte?.krumm;
    let konto = null; try { konto = localStorage.getItem(KONTO); } catch (e) {}
    if (!da() && konto) {
      const k = gemerkt(konto)?.zeilen?.find(z => z.teil === "projekte")?.daten?.krumm; if (k) return k;
      await ersterStand();
    }
    return da() || { folgen: [] };
  }
  // Codex-Limits für die Tanks. Ohne Zeitpunkt (alter Abgleich) bleibt nur der Füllstand.
  async function hausTokens() {
    if (S.angemeldet || S.nurLesen || localStorage.getItem(KONTO)) await ersterStand();
    const limit = {};
    for (const g of S.stand.zahlen?.grenzen || []) limit[g.art || (/woche/i.test(g.name) ? "lang" : "kurz")] = { prozent: Number(g.prozent) || 0, reset: g.reset || 0 };
    return { handy: true, codex_limit: Object.keys(limit).length ? limit : null };
  }
  async function anAlle(text) {
    if (!S.angemeldet) return { ok: false, fehler: "Bitte erst anmelden." };
    const { data: s } = await sb.auth.getSession();
    const { error } = await sb.from("haus_auftraege").insert({ art: "inbox", text: String(text || "").slice(0, 2000), von: s.session.user.id });
    return error ? { ok: false, fehler: error.message } : { ok: true, zeile: S.pcAn ? "kommt in einer Minute in deiner Inbox an." : "liegt in der Warteschlange, kommt beim nächsten PC-Start in deine Inbox." };
  }

  // ---------- /api/* für das 3D-Haus beantworten ----------
  const echtFetch = window.fetch.bind(window);
  const antwort = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json" } });
  window.fetch = async (eingabe, opt) => {
    const url = typeof eingabe === "string" ? eingabe : eingabe?.url || "";
    const pfad = url.startsWith("/api/") ? url : (url.startsWith(location.origin + "/api/") ? url.slice(location.origin.length) : "");
    if (!pfad) return echtFetch(eingabe, opt);
    const name = pfad.slice(5).split("?")[0];
    if (name === "stand") return antwort(hausStand());
    if (name === "besprechung") return antwort(hausBesprechung());
    if (name === "tokens") return antwort(await hausTokens());
    if (name === "krumm") return antwort(await hausKrumm());
    if (name === "an_alle") { let t = ""; try { t = JSON.parse(opt?.body || "{}").text; } catch (e) {} return antwort(await anAlle(t)); }
    return antwort({ ok: false, grund: "Das geht nur am PC.", fehler: "Das geht nur am PC.", text: "Das geht nur am PC." });
  };

  // Spiegel alle 30 s neu holen, sofort beim Zurückkommen und wenn das Netz wiederkommt
  setInterval(() => { if (S.angemeldet && !document.hidden) laden(); }, 10000);   // alle 10 s, kostet fast nichts: meist nur Zeitstempel
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.angemeldet) laden(); });
  addEventListener("online", () => start());

  // ---------- Web Push (17.12.): Abo landet in den eigenen Konto-Daten, der PC schickt eine leere Meldung ----------
  const PUSH_KEY = "BNKYdTTiQgz6d3b60PzgRzPTRX8szEXLtVsPUTgzGi9D4MNnSmyPTDLPK14XJMKqDyHw_lDN-YVyI-Ql5mB0O-E";   // öffentlicher VAPID-Schlüssel vom PC (haus_push.py), ungefährlich
  async function pushAn() {
    try {
      if (!PUSH_KEY) return "Der Schlüssel vom PC fehlt noch.";
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "Dieser Browser kann kein Push.";
      const reg = await navigator.serviceWorker.ready;
      const roh = Uint8Array.from(atob(PUSH_KEY.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - PUSH_KEY.length % 4) % 4)), c => c.charCodeAt(0));
      const abo = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: roh });
      const { data } = await sb.auth.getUser();
      const alt = (data.user?.user_metadata?.haus_push || []).filter(x => x && x.endpoint !== abo.endpoint);
      const { error } = await sb.auth.updateUser({ data: { haus_push: [{ endpoint: abo.endpoint, seit: new Date().toISOString() }, ...alt].slice(0, 3) } });
      return error ? "Konnte das Abo nicht speichern." : "ok";
    } catch (e) { return "Push ging nicht (" + (e.message || e) + ")."; }
  }
  window.__spiegel = { pushAn, S, sb, laden, start, anmelden, abmelden, an: f => S.hoerer.push(f), raumVon, RAUM_NAMEN };
})();
