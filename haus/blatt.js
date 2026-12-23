// Agenten-Haus am Handy (17.12.2026): das Glas-Blatt unten mit den Listen (Agenten, Änderungen, Besprechung, Zahlen, Auftrag).
// Daten kommen aus haus/spiegel.js (window.__spiegel), das 3D-Haus aus haus/3d (window.__haus).
(() => {
"use strict";
const SP = window.__spiegel, sb = SP.sb;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const sicherLink = u => /^https:\/\/(claude\.ai|github\.com)\//.test(String(u || "")) ? String(u) : "";   // codex:// geht am Handy nicht
const STATUS = { arbeitet: "arbeitet", wartet: "wartet auf dich", bereit: "bereit", fertig: "fertig", pause: "Pause (PC aus)" };
const RAEUME = [[/spiel|roblox|element/i, "#9b7bff"], [/gehirn|archiv|wissen/i, "#ffc23d"], [/clip|krumm|schnitt|video/i, "#ff7a2f"],
  [/klavier|piano|musik/i, "#2fe0b5"], [/besprech/i, "#b9a6ff"], [/codex|prüf/i, "#3fa2ff"], [/werkstatt|bau|code/i, "#8fb8d6"]];
const raumFarbe = (...t) => { const x = t.filter(Boolean).join(" "); for (const [m, f] of RAEUME) if (m.test(x)) return f; return "#a99bff"; };
const FARBEN = ["#b9a6ff", "#3ee08f", "#ffc23d", "#5aa9ff", "#ff5fa2", "#ff8f3d", "#7fd0ff", "#2fe0b5"];
let ansicht = "agenten", stand = {}, filter = "alle", suche = "", pcAn = false;

function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("zeigen"); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove("zeigen"), 2600); }
function vor(iso) {
  if (!iso) return "unbekannt";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "gerade eben"; if (min < 60) return `vor ${min} Min`;
  if (min < 48 * 60) return `vor ${Math.round(min / 60)} Std`; return `vor ${Math.round(min / 1440)} Tagen`;
}
function uhr(iso) { return iso ? new Date(iso).toLocaleString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "?"; }
function farbe(t) { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return FARBEN[h % FARBEN.length]; }
function neueSitzung(text, repo) {
  const p = new URLSearchParams(); if (text) p.set("q", text); if (repo) p.set("repo", repo);
  return "https://claude.ai/code/new?" + p.toString().replace(/\+/g, "%20");
}
async function kopierenUndOeffnen(text, link) {
  try { await navigator.clipboard.writeText(text); toast("Kopiert. In der Claude-App einfügen und senden."); } catch (e) { toast("Kopieren ging nicht, Text bitte selbst markieren."); }
  if (link) setTimeout(() => { location.href = link; }, 700);
}

function zeigeAgenten() {
  const liste = (stand.agenten?.liste || []).slice();
  const reihenfolge = { wartet: 0, arbeitet: 1, bereit: 2, pause: 3, fertig: 4 };
  liste.sort((a, b) => (reihenfolge[a.status] ?? 5) - (reihenfolge[b.status] ?? 5) || String(b.zeit).localeCompare(String(a.zeit)));
  const projekte = [...new Set(liste.map(a => a.projekt || "Sonstiges"))];
  const passt = a => !suche || `${a.name} ${a.titel} ${a.projekt} ${a.raum}`.toLowerCase().includes(suche.toLowerCase());
  const sichtbar = liste.filter(passt).filter(a => filter === "alle" || (filter === "wartet" ? a.status === "wartet" : (a.projekt || "Sonstiges") === filter));
  const anzahl = p => p === "alle" ? liste.length : p === "wartet" ? liste.filter(a => a.status === "wartet").length : liste.filter(a => (a.projekt || "Sonstiges") === p).length;
  const chipFarbe = p => p === "alle" ? "#a99bff" : p === "wartet" ? "#ff4f64" : raumFarbe(p);
  let h = `<input id="ag-suche" type="search" placeholder="Agent oder Thread suchen" value="${esc(suche)}" aria-label="Agent oder Thread suchen">
    <div class="filter">${["alle", "wartet", ...projekte].map(p => `<button data-f="${esc(p)}" class="${p === filter ? "an" : ""}" style="--raum:${chipFarbe(p)}"><i class="raute"></i>${esc(p === "alle" ? "Alle" : p === "wartet" ? "Wartet auf dich" : p)} <span class="zahl2">${anzahl(p)}</span></button>`).join("")}</div>`;
  if (!navigator.onLine) h += `<div class="hinweis">Kein Netz: alter Stand, ob der PC gerade an ist, sieht man erst wieder mit Netz.</div>`;
  else if (!pcAn && liste.some(a => a.art === "pc")) h += `<div class="hinweis">PC aus: Threads, die auf dem PC laufen, machen gerade Pause. Cloud-Threads arbeiten weiter.</div>`;
  if (!sichtbar.length) h += `<div class="leer">${liste.length ? (suche ? "Nichts gefunden." : "Hier ist gerade niemand.") : "Noch kein Stand vom PC. Er kommt beim nächsten PC-Start."}</div>`;
  for (const a of sichtbar) {
    const st = !pcAn && a.art === "pc" && a.status === "arbeitet" ? "pause" : a.status;
    const link = sicherLink(a.link);
    const rf = raumFarbe(a.raum, a.projekt);
    h += `<div class="glas karte erscheinen ${st === "wartet" ? "wartet" : ""}" style="--raum:${rf}">
      <div class="zeile">
        <div class="avatar ${st === "arbeitet" ? "lebt" : ""}" style="background:linear-gradient(145deg,#fff6,transparent 60%),${farbe(a.name || a.id)}">${esc((a.name || "?").slice(0, 1))}</div>
        <div style="flex:1;min-width:0"><div class="name">${esc(a.name || "Agent")} <span class="klein">${esc(a.modell || "")}</span></div>
          <div class="klein raumname"><i class="raute"></i>${esc(a.projekt || "")}${a.raum ? " · " + esc(a.raum) : ""} · ${a.art === "cloud" ? "Cloud" : a.art === "codex" ? "Codex" : "PC"}</div></div>
        <span class="chip s-${esc(st)}">${esc(STATUS[st] || st || "?")}</span>
      </div>
      ${a.titel ? `<div class="titel">${esc(a.titel)}</div>` : ""}
      ${a.letzter_schritt ? `<div class="schritt">${esc(a.letzter_schritt)} <span class="klein">· ${vor(a.zeit)}</span></div>` : ""}
      <div class="knoepfe">
        <button class="knopf" data-zeigen="${esc(a.id)}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>Im Haus</button>
        ${link ? `<a class="knopf haupt" href="${esc(link)}">Zum Thread</a>` : ""}
        ${link ? `<button class="knopf" data-antwort="${esc(a.id)}">Antwort schreiben</button>` : ""}
      </div></div>`;
  }
  $("#inhalt").innerHTML = h;
  $("#ag-suche").oninput = e => { suche = e.target.value; zeigeAgenten(); const s = $("#ag-suche"); s.focus(); s.setSelectionRange(suche.length, suche.length); };
  document.querySelectorAll(".filter [data-f]").forEach(b => b.onclick = () => { filter = b.dataset.f; zeigeAgenten(); });
  document.querySelectorAll("[data-antwort]").forEach(b => b.onclick = () => antwortFenster(liste.find(a => a.id === b.dataset.antwort)));
  document.querySelectorAll("[data-zeigen]").forEach(b => b.onclick = () => imHausZeigen(liste.find(a => a.id === b.dataset.zeigen)));
}

function antwortFenster(a) {
  if (!a) return;
  const karte = document.createElement("div");
  karte.className = "glas karte erscheinen antwort-box"; karte.innerHTML = `<div class="name">Antwort an ${esc(a.name)}</div>
    <div class="klein" style="margin:4px 0 8px">Der Text wird kopiert und der Thread geht in der Claude-App auf. Dort einfügen und senden.</div>
    <textarea placeholder="Was soll ${esc(a.name)} wissen?"></textarea>
    <div class="knoepfe"><button class="knopf haupt">Kopieren und hinspringen</button><button class="knopf">Abbrechen</button></div>`;
  $("#inhalt").prepend(karte); $("#inhalt").scrollTop = 0; karte.querySelector("textarea").focus();
  const [los, ab] = karte.querySelectorAll("button");
  los.onclick = () => { const t = karte.querySelector("textarea").value.trim(); if (t) kopierenUndOeffnen(t, sicherLink(a.link)); };
  ab.onclick = () => karte.remove();
}

function zeigePRs() {
  // Je Änderung genau eine Handlung. Fertig: übernehmen (GitHub-App, dort „Merge“). Entwurf: nur ansehen, der Thread arbeitet noch.
  const liste = (stand.prs?.liste || []).slice().sort((a, b) => (a.entwurf - b.entwurf) || String(b.zeit).localeCompare(String(a.zeit)));
  const fertig = liste.filter(p => !p.entwurf), entwurf = liste.filter(p => p.entwurf);
  let h = `<div class="hinweis">„Übernehmen“ öffnet die GitHub-App, dort tippst du „Merge“. Stand ${esc(vor(stand.prs?._stand))}.</div>`;
  if (!liste.length) h += `<div class="leer">Gerade wartet keine Änderung auf dich.</div>`;
  const karte = p => {
    const url = sicherLink(p.url), thread = sicherLink(p.thread_link);
    const lage = p.entwurf ? ["s-fertig", "Thread arbeitet noch"]
      : p.konflikt ? ["s-rot", "Konflikt, erst Thread fragen"]
      : ({ gruen: ["s-arbeitet", "Bereit"], rot: ["s-rot", "Prüfung rot, erst Thread fragen"], laeuft: ["s-wartet", "Prüfung läuft"] }[p.pruefungen] || ["s-arbeitet", "Bereit"]);
    const darf = !p.entwurf && !p.konflikt && p.pruefungen !== "rot";
    const handlung = !url ? "" : darf ? `<a class="knopf haupt" href="${esc(url)}">Übernehmen</a>`
      : thread ? `<a class="knopf haupt" href="${esc(thread)}">Thread öffnen</a>` : `<a class="knopf" href="${esc(url)}">Ansehen</a>`;
    return `<div class="glas karte">
      <div class="zeile"><div style="flex:1;min-width:0"><div class="name">${esc(p.titel)}</div>
        <div class="klein" style="margin-top:2px">${esc(p.projekt || p.repo || "")} · ${vor(p.zeit)}</div></div>
        <span class="chip ${lage[0]}">${esc(lage[1])}</span></div>
      <div class="knoepfe">${handlung}${darf && thread ? `<a class="knopf leise" href="${esc(thread)}">Thread</a>` : ""}</div></div>`;
  };
  if (fertig.length) h += `<h2>Wartet auf dich</h2>` + fertig.map(karte).join("");
  if (entwurf.length) h += `<h2>Noch in Arbeit</h2>` + entwurf.map(karte).join("");
  $("#inhalt").innerHTML = h;
}

function punktListe(titel, eintraege, mitSitzung) {
  if (!eintraege?.length) return "";
  return `<h2>${esc(titel)}</h2>` + eintraege.map((e, i) => {
    const link = sicherLink(e.link);
    return `<div class="glas karte"><div>${esc(e.text)}</div>${e.fuer ? `<div class="klein" style="margin-top:4px">${esc(e.fuer)}</div>` : ""}
      <div class="knoepfe">${link ? `<a class="knopf" href="${esc(link)}">Hinspringen</a>` : ""}
      ${mitSitzung ? `<a class="knopf haupt" href="${esc(neueSitzung(e.text, e.repo))}">Als neue Sitzung starten</a>` : ""}</div></div>`;
  }).join("");
}

function zeigeBesprechung() {
  const b = stand.besprechung || {};
  let h = `<button class="knopf haupt breit" id="bsp-start">Besprechung im Haus starten</button>
    <div class="hinweis">Alle Agenten kommen an den Tisch und berichten. Letzte gespiegelte Besprechung ${esc(vor(b._stand))}.</div>`;
  h += punktListe("Wartet auf dich", b.wartet) + punktListe("Vielleicht vergessen", b.vergessen) + punktListe("Liegt herum", b.herum)
     + punktListe("Veraltet oder doppelt", b.veraltet) + punktListe("Masterprompt-Entwürfe", b.entwuerfe, true);
  const projekte = (stand.projekte?.liste || []).filter(p => sicherLink(p.link));
  if (projekte.length) h += `<h2>Projektchat öffnen</h2><div class="knoepfe">${projekte.map(p => `<a class="knopf" href="${esc(sicherLink(p.link))}">${esc(p.name)}</a>`).join("")}</div>`;
  if (!b.wartet && !b.entwuerfe && !projekte.length) h += `<div class="leer">Noch keine Besprechung gespiegelt.</div>`;
  $("#inhalt").innerHTML = h;
  $("#bsp-start").onclick = () => { blattAuf(false); const k = document.getElementById("meeting"); if (k && /starten/.test(k.textContent)) k.click(); };
}

function tsd(n) { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " Mio" : n >= 1e3 ? Math.round(n / 1e3).toLocaleString("de-DE") + " Tsd" : String(n); }
function zeigeZahlen() {
  const z = stand.zahlen || {};
  let h = `<div class="hinweis">Zahlen kommen aus den Protokollen auf dem PC. Stand ${esc(vor(z._stand))}${pcAn ? "" : ", ohne PC nicht frischer"}.</div>`;
  if (z.heute) h += `<h2>Heute neu verbraucht</h2><div class="zahlen">
    <div class="kachel"><div class="gross">${tsd(z.heute.claude)}</div><div class="klein">Claude</div></div>
    <div class="kachel"><div class="gross">${tsd(z.heute.codex)}</div><div class="klein">Codex</div></div></div>`;
  if (z.tage?.length) {
    const max = Math.max(1, ...z.tage.map(t => (t.claude || 0) + (t.codex || 0)));
    h += `<h2>Letzte Tage</h2><div class="glas karte"><div class="saeulen">${z.tage.slice(-7).map(t => `<div><span style="height:${Math.round(((t.claude || 0) + (t.codex || 0)) / max * 100)}%"></span><small>${esc(t.tag)}</small></div>`).join("")}</div></div>`;
  }
  if (z.grenzen?.length) h += `<h2>Grenzen</h2>` + z.grenzen.map(g => {
    // Überall steht, was noch frei ist, genau wie an den Tanks im Haus
    const vorbei = g.reset && g.reset * 1000 < Date.now(), frei = vorbei ? 100 : Math.max(0, 100 - (Number(g.prozent) || 0));
    return `<div class="glas karte"><div class="zeile"><div style="flex:1">${esc(g.name)}</div><b>${frei ? frei + " % frei" : "leer"}</b></div>
    <div class="balken"><i style="width:${frei}%;background:${frei <= 15 ? "var(--rot)" : frei <= 35 ? "var(--gelb)" : "var(--gruen)"}"></i></div>
    ${g.neu_ab && !vorbei ? `<div class="klein" style="margin-top:6px">wieder voll ab ${esc(g.neu_ab)}</div>` : ""}</div>`; }).join("");
  if (!z.heute && !z.grenzen) h += `<div class="leer">Noch keine Zahlen gespiegelt.</div>`;
  h += `<h2>Konto</h2><div class="knoepfe"><button class="knopf" id="z-neu">Stand neu holen</button><button class="knopf" id="z-ab">Abmelden</button></div>`;
  $("#inhalt").innerHTML = h;
  $("#z-neu").onclick = () => $("#neu").click(); $("#z-ab").onclick = () => $("#abmelden").click();
}

async function zeigeAuftrag() {
  let h = `<h2>Neu</h2><div class="glas karte">
    <textarea id="auftext" maxlength="2000" placeholder="Was soll erledigt werden?"></textarea>
    <label class="wahl"><input type="radio" name="art" value="cloud" checked><div><b>Jetzt in der Cloud starten</b><div class="klein">Öffnet eine neue Sitzung in der Claude-App. Läuft sofort, auch ohne PC. Gut für Code auf GitHub und Recherche.</div></div></label>
    <label class="wahl"><input type="radio" name="art" value="aufgabe"><div><b>Aufgabe für den PC</b><div class="klein">Landet beim nächsten PC-Start als „Claude: …“ in den offenen Punkten. Für Rendern, lokale KI, Dateien.</div></div></label>
    <label class="wahl"><input type="radio" name="art" value="inbox"><div><b>An alle Threads</b><div class="klein">Landet beim nächsten PC-Start in deinen Antworten im Gehirn, jeder Thread liest das beim Start.</div></div></label>
    <div class="knoepfe"><button class="knopf haupt" id="auflos">Abschicken</button></div></div>
    <h2>Wartet auf den PC</h2><div id="aufliste"><div class="leer">Lade …</div></div>`;
  $("#inhalt").innerHTML = h;
  $("#auflos").onclick = async () => {
    const text = $("#auftext").value.trim(), art = document.querySelector("input[name=art]:checked").value;
    if (text.length < 3) return toast("Bitte erst etwas schreiben.");
    if (art === "cloud") return void (location.href = neueSitzung(text));
    const { data: s } = await sb.auth.getSession(); if (!s.session) return toast("Bitte erst mit Netz anmelden.");
    $("#auflos").disabled = true;
    const { error } = await sb.from("haus_auftraege").insert({ art, text, von: s.session.user.id });
    $("#auflos").disabled = false;
    if (error) return toast("Nicht gespeichert: " + error.message);
    $("#auftext").value = ""; toast(pcAn ? "Gespeichert, der PC holt es gleich ab." : "Gespeichert, kommt beim nächsten PC-Start dran.");
    auftraegeListe();
  };
  auftraegeListe();
}
async function auftraegeListe() {
  const { data, error } = await sb.from("haus_auftraege").select("id,art,text,erstellt,erledigt,ergebnis").order("id", { ascending: false }).limit(30);
  const ziel = $("#aufliste"); if (!ziel) return;
  if (error) return void (ziel.innerHTML = `<div class="leer">${esc(error.message)}</div>`);
  if (!data.length) return void (ziel.innerHTML = `<div class="leer">Nichts in der Warteschlange.</div>`);
  ziel.innerHTML = data.map(a => `<div class="glas karte"><div class="zeile"><div style="flex:1" class="klein">${a.art === "inbox" ? "An alle" : "Aufgabe für den PC"} · ${esc(uhr(a.erstellt))}</div>
      <span class="chip ${a.erledigt ? (a.ergebnis && a.ergebnis.startsWith("Fehler") ? "s-rot" : "s-arbeitet") : "s-wartet"}">${a.erledigt ? (a.ergebnis && a.ergebnis.startsWith("Fehler") ? "Fehler" : "erledigt") : "wartet auf PC"}</span></div>
      <div class="titel">${esc(a.text)}</div>${a.ergebnis ? `<div class="klein">${esc(a.ergebnis)}</div>` : ""}
      ${a.erledigt ? "" : `<div class="knoepfe"><button class="knopf" data-weg="${esc(a.id)}">Zurückziehen</button></div>`}</div>`).join("");
  ziel.querySelectorAll("[data-weg]").forEach(b => b.onclick = async () => {
    const { data: weg, error: e } = await sb.from("haus_auftraege").delete().eq("id", b.dataset.weg).is("erledigt", null).select("id");
    toast(e ? "Ging nicht: " + e.message : weg?.length ? "Zurückgezogen." : "Zu spät, der PC hat es schon erledigt."); auftraegeListe();
  });
}


// ---------------- Reiter Projekte (Variante A, Marvin 22.12.2026) ----------------
// Daten: Teil "cloud" (GitHub-Aktion haus-cloud.yml, alle 30 Min, läuft auch bei PC aus). Projektchat-Links aus Teil "projekte" vom PC.
const PROJ = { Clips: ["#ff7a2f", "▶", "Krumm gebaut"], Roblox: ["#5aa9ff", "◆", "Element Legends · Kanone"], Klavier: ["#2fe0b5", "♪", "Abo-App"] };
const REPO_PROJ = [[/clips-pruefen|clipwreck/i, "Clips"], [/klavier/i, "Klavier"], [/element|roblox|gehirn/i, "Roblox"]];
const repoProjekt = r => { for (const [m, n] of REPO_PROJ) if (m.test(r || "")) return n; return "Sonstiges"; };
const brauchtDich = c => (c?.projekte || []).reduce((n, p) => n + (p.fragen?.length || 0), 0);
function zeigeProjekte() {
  const c = stand.cloud;
  const chats = stand.projekte?.liste || [];
  const chatLink = name => sicherLink((chats.find(p => new RegExp(name, "i").test(p.name || "")) || {}).link);
  let h = `<div class="klein" style="margin:0 2px 10px">Projekt-Stand ${esc(vor(c?._stand))}, kommt alle 30 Minuten aus dem Gehirn, auch bei PC aus.</div>`;
  if (!c) { $("#inhalt").innerHTML = h + `<div class="leer">Noch kein Stand aus der Cloud da.</div>`; return; }
  if (c.hinweis) h += `<div class="hinweis">${esc(c.hinweis)}</div>`;
  const chef = (c.projekte || []).find(p => p.name === "Chef") || {};
  const fragen = (c.projekte || []).flatMap(p => p.fragen || []);
  const ents = c.chef_entscheidungen || [];
  const zent = chatLink("zentrale|chef");
  h += `<div class="glas karte chef-karte" style="--raum:#9b7bff"><div class="proj-kopf"><div class="proj-symbol">C</div>
      <div style="flex:1;min-width:0"><div class="name">Chef</div><div class="klein">${chef.post_offen ?? 0} im Postfach</div><div class="klein">${esc((c.check_kopf || "Projekt-Check fehlt").replace(/^Projekt-Check /, "Check "))}</div></div>
      ${fragen.length ? `<span class="chip s-rot">${fragen.length} Bitte${fragen.length > 1 ? "n" : ""}</span>` : `<span class="chip s-arbeitet">ruhig</span>`}</div>
    ${ents[0] ? `<div style="margin-top:10px;font-size:14px"><span class="klein">Zuletzt entschieden ${esc(ents[0].slice(8, 10) + "." + ents[0].slice(5, 7) + ". " + ents[0].slice(11, 16))}</span><br>${esc(ents[0].split(" | ")[1] || ents[0])}</div>` : ""}
    <div class="knoepfe">${zent ? `<a class="knopf haupt" href="${esc(zent)}">Zur Zentrale</a>` : ""}<button class="knopf" id="p-ents">Entscheidungen</button></div>
    <div id="p-ents-liste" hidden>${ents.map(e => `<div class="entscheid"><span class="klein">${esc(e.slice(8, 10) + "." + e.slice(5, 7) + ". " + e.slice(11, 16))}</span><br>${esc(e.split(" | ")[1] || e)}</div>`).join("")}${fragen.map(f => `<div class="entscheid"><b style="color:var(--rot)">Bitte von ${esc(f.von)}:</b> ${esc(f.text)}</div>`).join("")}</div></div>`;
  h += `<h2>Projekte</h2>`;
  const prs = c.prs || [];
  for (const p of (c.projekte || []).filter(p => p.name !== "Chef")) {
    const [farbeP, sym, unter] = PROJ[p.name] || ["#a99bff", "•", ""];
    const gesamt = p.gesamt || 0, gruen = p.gruen || 0;
    const eigene = prs.filter(x => repoProjekt(x.repo) === p.name), alt = eigene.filter(x => x.alter_h > 24);
    const link = chatLink(p.name);
    h += `<div class="glas karte" style="--raum:${farbeP}"><div class="proj-kopf"><div class="proj-symbol">${sym}</div>
        <div style="flex:1;min-width:0"><div class="name">${esc(p.name)}</div><div class="klein">${esc(unter)}</div></div>
        <div class="punkte">${gesamt ? gruen : "?"}<small>/${gesamt || "?"}</small></div></div>
      ${gesamt ? `<div class="segmente">${Array.from({ length: gesamt }, (_, i) => `<i class="${i < gruen ? "" : "rot"}"></i>`).join("")}</div>` : ""}
      <div class="chips">
        ${p.auftraege?.length ? `<span class="chip s-gelb">${p.auftraege.length} Auftr${p.auftraege.length > 1 ? "äge" : "ag"} offen</span>` : ""}
        ${p.post_offen ? `<span class="chip s-fertig">${p.post_offen} Post</span>` : ""}
        ${eigene.length ? `<span class="chip ${alt.length ? "s-rot" : "s-fertig"}">${eigene.length} Änderung${eigene.length > 1 ? "en" : ""}${alt.length ? ` · ${alt.length} > 24 h` : ""}</span>` : ""}
        ${!p.auftraege?.length && !p.post_offen && !eigene.length ? `<span class="chip s-arbeitet">nichts offen</span>` : ""}
      </div>
      ${p.rot?.length ? `<details class="rot-liste"><summary>Was rot ist (${p.rot.length})</summary><ul style="padding:0;margin:0">${p.rot.map(r => `<li>${esc(r)}</li>`).join("")}</ul></details>` : ""}
      ${link ? `<div class="knoepfe"><a class="knopf" href="${esc(link)}">Projektchat öffnen</a></div>` : ""}</div>`;
  }
  $("#inhalt").innerHTML = h;
  $("#p-ents").onclick = () => { const l = $("#p-ents-liste"); l.hidden = !l.hidden; };
}

// ---------------- Blatt: auf, zu, Reiter ----------------
const blatt = $("#blatt");
function blattAuf(an) {
  blatt.classList.toggle("offen", an);
  document.body.classList.toggle("blatt-offen", an);
  document.querySelectorAll("#reiter [data-ansicht]").forEach(x => { const ja = an && x.dataset.ansicht === ansicht; x.classList.toggle("an", ja); x.toggleAttribute("aria-current", ja); });
  if (an) { window.__haus?.panelZu?.(); $("#panel")?.classList.add("zu"); }
}
document.querySelectorAll("#reiter [data-ansicht]").forEach(b => b.onclick = () => {
  if (blatt.classList.contains("offen") && ansicht === b.dataset.ansicht) return blattAuf(false);
  ansicht = b.dataset.ansicht; blattAuf(true); $("#inhalt").scrollTop = 0; zeige();
});
$("#blatt-griff").onclick = () => blattAuf(!blatt.classList.contains("offen"));
// Nach unten wischen schließt das Blatt (am Griff oder ganz oben in der Liste)
let wischY = null;
blatt.addEventListener("touchstart", e => { const oben = $("#inhalt").scrollTop <= 0; wischY = (e.target.closest("#blatt-griff") || oben) ? e.touches[0].clientY : null; }, { passive: true });
blatt.addEventListener("touchmove", e => { if (wischY == null || !blatt.classList.contains("offen")) return; const d = e.touches[0].clientY - wischY; if (d > 0) blatt.style.transform = `translateY(${Math.min(d, 400)}px)`; }, { passive: true });
blatt.addEventListener("touchend", e => { if (wischY == null) return; const d = (e.changedTouches[0]?.clientY || 0) - wischY; blatt.style.transform = ""; wischY = null; if (d > 90) blattAuf(false); });

function imHausZeigen(a) {
  if (!a) return;
  blattAuf(false);
  const H = window.__haus; if (!H) return;
  if (a.art === "cloud" && a.name === "Cloud") return H.zeigeGeister?.(SP.raumVon(a));
  H.waehle?.(a.id);
}
function zeige() {
  const f = { agenten: zeigeAgenten, projekte: zeigeProjekte, prs: zeigePRs, besprechung: zeigeBesprechung, zahlen: zeigeZahlen, auftrag: zeigeAuftrag }[ansicht];
  f();
}
// ---------------- Stand anzeigen ----------------
function aufStand(S) {
  stand = S.stand; pcAn = S.pcAn;
  document.body.classList.toggle("angemeldet", S.angemeldet || S.nurLesen);
  $("#login").hidden = S.angemeldet || S.nurLesen;
  const wann = S.letzter ? new Date(S.letzter).toISOString() : null;
  const lage = $("#lage-text"), punkt = $("#lage");
  punkt.className = "glas " + (S.offline ? "offline" : pcAn ? "an" : "aus");
  lage.textContent = S.fehler ? "Stand nicht lesbar: " + S.fehler
    : S.offline ? `Kein Netz, gespeicherter Stand von ${uhr(wann)}`
    : !S.letzter ? (S.angemeldet ? "Noch kein Stand vom PC da" : "")
    : pcAn ? "PC an, live" : stand.cloud?._stand ? `PC aus, Stand aus der Cloud ${vor(stand.cloud._stand)}` : `PC aus, Stand ${vor(wann)}`;
  const u = document.getElementById("untertitel"); if (u) u.textContent = lage.textContent;
  const liste = stand.agenten?.liste || [];
  const wartende = liste.filter(a => a.status === "wartet").length;
  const zA = $("#z-agenten"); zA.hidden = !wartende; zA.textContent = wartende;
  const offenePRs = (stand.prs?.liste || []).filter(p => !p.entwurf).length;
  const zP = $("#z-prs"); zP.hidden = !offenePRs; zP.textContent = offenePRs;
  const zB = $("#z-projekte"), bd = brauchtDich(stand.cloud); zB.hidden = !bd; zB.textContent = bd;
  // Nur neu zeichnen, wenn sich der Stand wirklich geändert hat. Im Auftrag-Reiter nie (sonst ist getippter Text weg).
  const fp = JSON.stringify(stand) + pcAn;
  if (fp === letzterFp) return; letzterFp = fp;
  if (blatt.classList.contains("offen") && ansicht !== "auftrag" && !$("#inhalt .antwort-box") && !(document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName))) {
    const y = $("#inhalt").scrollTop; zeige(); $("#inhalt").scrollTop = y;
  }
}
let letzterFp = "";
SP.an(aufStand);

// ---------------- Anmelden, Abmelden, Neu laden ----------------
$("#login").onsubmit = async e => {
  e.preventDefault();
  const f = await SP.anmelden($("#mail").value.trim(), $("#pw").value);
  $("#loginfehler").textContent = f ? "Anmeldung fehlgeschlagen: " + f.message : "";
};
$("#abmelden").onclick = () => { blattAuf(false); SP.abmelden(); };
$("#neu").onclick = () => { SP.laden(); toast("Stand wird neu geholt."); };
// Läuft eine Besprechung, zeigt der Kopf „Besprechung beenden“, sonst ist der Knopf am Handy im Reiter Besprechung
{ const k = document.getElementById("meeting"); if (k) new MutationObserver(() => document.body.classList.toggle("meeting-laeuft", !/starten/.test(k.textContent))).observe(k, { childList: true, characterData: true, subtree: true }); }

// ---------------- Sprünge vom App-Symbol (lange drücken): ?ansicht=auftrag oder ?filter=wartet ----------------
const q = new URLSearchParams(location.search);
const startAnsicht = q.get("ansicht");
if (q.get("filter") === "wartet") filter = "wartet";

// ---------------- Als App installierbar ----------------
if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("haus-sw.js", { scope: "./haus" }).catch(() => {}));
let installHinweis = null;
const alsApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
const installKnoepfe = () => ["#installieren", "#installieren2"].map(x => $(x));
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installHinweis = e; if (!alsApp) installKnoepfe().forEach(k => k.hidden = false); });
installKnoepfe().forEach(k => k.onclick = async () => { if (!installHinweis) return; installHinweis.prompt(); await installHinweis.userChoice; installHinweis = null; installKnoepfe().forEach(x => x.hidden = true); });
addEventListener("appinstalled", () => { installKnoepfe().forEach(x => x.hidden = true); toast("Installiert. Das Haus liegt jetzt auf deinem Startbildschirm."); });

SP.start().then(() => { if (startAnsicht && ["agenten", "projekte", "prs", "besprechung", "zahlen", "auftrag"].includes(startAnsicht)) { ansicht = startAnsicht; blattAuf(true); zeige(); } });
})();

// Handy im Hintergrund: Musik anhalten (spart Akku), beim Zurückkommen weiter
document.addEventListener("visibilitychange", () => {
  const c = window.__haus && window.__haus.Ton && window.__haus.Ton.ctx; if (!c) return;
  if (document.hidden) { if (c.state === "running") { c.suspend(); c.__vonUns = true; } }
  else if (c.__vonUns) { c.__vonUns = false; c.resume(); }
});

// Meldung angetippt, App war schon offen: direkt zur wartenden Figur
navigator.serviceWorker && navigator.serviceWorker.addEventListener("message", e => {
  if (e.data && e.data.art === "wartet" && e.data.id && window.__haus) window.__haus.waehle(e.data.id);
});
