"""Krumm-Studio: sammelt alle Zahlen für studio.html (31.12.2026), läuft ohne PC.

Quellen, nur lesend:
  YouTube     Data API mit dem vorhandenen Zugang (geheim/youtube.json): öffentliche Zahlen des Kanals Krumm gebaut
  TikTok      öffentliche Einbettungsseite (Follower, neueste 10 Videos), höchstens alle 3 Stunden, bei Sperre kein zweiter Versuch
  Instagram   info.metriken (Buffer, einmal am Tag von zahlen.py), ebenso ältere TikToks samt Sehdauer
  Plan        Vorratsnotiz und Tageslogs im Gehirn (GEHIRN_LESEN oder --gehirn <Ordner> am PC)
Schreibt nur info.studio (eine Zeile). Eine fehlende Zahl bleibt None, nie 0. Fällt eine Quelle ganz oder teilweise aus,
bleibt der letzte Stand stehen und der Ausfall steht in "fehler". Das Repo ist öffentlich:
ins Log kommen nur Anzahlen, nie Inhalte.
Aufruf: python studio.py [--probe] [--gehirn ORDNER]
"""
import datetime as dt
import difflib
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

import haus_cloud
import lib

BERLIN = ZoneInfo("Europe/Berlin")
KANAL = "UCgC72J2JIM9bQZ9-H9olsWg"
TIKTOK = "krummgebautofc"
START = "2026-12-22"                      # davor liefen auf den Konten fremde Clips, die zählen hier nicht
PLAN_ORDNER, PLAN_NAME = "Business/Krumm", r"Krumm Vorrat.* ab (\d{4})-(\d\d)-(\d\d)\.md"
TT_ABSTAND_H = 3
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"


def norm(t):
    t = unicodedata.normalize("NFKD", str(t or "").lower())
    return " ".join(re.findall(r"[a-z0-9]+", "".join(c for c in t if not unicodedata.combining(c))))


ART_FEST = {"BKNhON30uic": "3d", "c3C8mkgORSg": "roblox"}      # liefen vor bzw. außerhalb der Plantabelle
PAPIER_BIS = "2026-12-27"                                      # davor war alles Übrige Papier


def zeit(iso):
    return dt.datetime.fromisoformat(str(iso).replace("Z", "+00:00"))


def dauer_s(iso):
    m = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or "")
    return sum(int(x or 0) * f for x, f in zip(m.groups(), (3600, 60, 1))) if m else None


# ------------------------------------------------------------------ Plattformen
def youtube(yt):
    def hole(pfad):
        return json.loads(lib._roh(f"{lib.YT_API}/{pfad}", kopf=yt._kopf(), timeout=60)[2])
    k = hole(f"channels?part=statistics,contentDetails&id={KANAL}")["items"][0]
    liste, ids, seite = k["contentDetails"]["relatedPlaylists"]["uploads"], [], ""
    for _ in range(20):
        d = hole(f"playlistItems?part=contentDetails&maxResults=50&playlistId={liste}" + (f"&pageToken={seite}" if seite else ""))
        ids += [i["contentDetails"]["videoId"] for i in d.get("items", [])]
        seite = d.get("nextPageToken")
        if not seite:
            break
    videos = []
    for i in range(0, len(ids), 50):
        for v in hole("videos?part=snippet,statistics,contentDetails,status&id=" + ",".join(ids[i:i + 50])).get("items", []):
            if (v.get("status") or {}).get("privacyStatus") != "public":      # geplant ist noch nicht online
                continue
            s = v.get("statistics") or {}
            videos.append({"id": v["id"], "titel": v["snippet"]["title"], "zeit": v["snippet"]["publishedAt"],
                           "dauer": dauer_s(v["contentDetails"].get("duration")), "aufrufe": lib._zahl(s.get("viewCount")),
                           "likes": lib._zahl(s.get("likeCount")), "kommentare": lib._zahl(s.get("commentCount"))})
    if not videos:
        raise ValueError("keine Videos in der Antwort")
    s = k["statistics"]
    return {"follower": None if s.get("hiddenSubscriberCount") else lib._zahl(s.get("subscriberCount")),
            "aufrufe": lib._zahl(s.get("viewCount")), "videos": videos}


def tiktok_lesen(html):
    """Einbettungsseite -> Follower, Likes und die neuesten Videos. ValueError, wenn TikTok keine Daten liefert."""
    m = re.search(r'<script id="__FRONTITY_CONNECT_STATE__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        raise ValueError("Seite ohne Daten")
    teile = [t for t in json.loads(m.group(1))["source"]["data"].values() if isinstance(t, dict) and t.get("videoList")]
    if not teile:
        raise ValueError("keine Videoliste")
    u = teile[0].get("userInfo") or {}
    return {"follower": lib._zahl(u.get("followerCount")), "likes": lib._zahl(u.get("heartCount")),
            "videos": [{"id": str(v["id"]), "titel": v.get("desc") or "", "aufrufe": lib._zahl(v.get("playCount"))}
                       for v in teile[0]["videoList"]]}


def tiktok():
    kopf = {"User-Agent": UA, "Accept-Language": "de-DE,de;q=0.9"}
    with urllib.request.urlopen(urllib.request.Request(f"https://www.tiktok.com/embed/@{TIKTOK}", headers=kopf), timeout=30) as r:
        return tiktok_lesen(r.read().decode("utf-8", "replace"))


# ------------------------------------------------------------------ Plan aus dem Gehirn
def sauber(t):
    t = re.sub(r"\(\[\[[^\]]*\]\]\)|\[\[[^\]|]*\|([^\]]*)\]\]", lambda m: m.group(1) or "", t.replace("\\|", "|"))
    return re.sub(r"\s+", " ", t.replace("[[", "").replace("]]", "").replace("**", "")).strip(" ,")


def titel_sauber(t):
    """Interne Zusätze gehören nicht in die Anzeige: „(Roblox-Folge 4)“, „(Eiffelturm, Text)“"""
    return re.sub(r"\s*\((?:Roblox-Folge \d+|[^()]*, Text)\)", "", t).strip()


def art_von(aufbau):
    a = aufbau.lower()
    if "roblox" in a:
        return "roblox"
    return "3d" if a.startswith("3d") else "papier"


def stand_von(text):
    """Grober Stand je Planzeile, streng nach dem Wortlaut der Notiz."""
    t = text.lower()
    if re.search(r"wird (neu geschnitten|überarbeitet)", t):      # Ja mit Änderungswunsch: die alte Fassung nicht mehr anbieten
        return "neu"
    if re.search(r"wartet auf (sein|marvins) ja|bei marvin", t):
        return "wartet"
    if re.search(r"(nicht|noch nicht|nirgends) (online|eingeplant|geplant)", t):
        return "fertig" if t.startswith("fertig") else "offen"
    if "online" in t:
        return "online"
    if re.search(r"überall (ein)?geplant|auf allen drei", t):
        return "geplant"
    if "geplant" in t:
        return "geplant" if all(p in t for p in ("youtube", "tiktok", "instagram")) and "folg" not in t else "teilweise"
    return "fertig" if t.startswith("fertig") else "offen"


def plan_lesen(text, ab=dt.date(2026, 12, 27)):
    """ab = Datum aus dem Dateinamen, daraus folgt das Jahr jeder Zeile."""
    zeilen = []
    for z in re.split(r"(?<!\\)\|\s*\n", (text or "").split("## Tabelle", 1)[-1]):
        f = [sauber(x) for x in re.split(r"(?<!\\)\|", z.strip().strip("|"))]
        m = re.fullmatch(r"(\d\d)\.(\d\d)\.", f[0]) if len(f) >= 5 else None
        u = re.fullmatch(r"(\d\d?)(?::(\d\d))?", f[1]) if m else None
        if not u:
            continue
        j = ab.year + (int(m[2]) < ab.month)
        wann = dt.datetime(j, int(m[2]), int(m[1]), int(u[1]), int(u[2] or 0), tzinfo=BERLIN)
        stand = " ".join(f[4:])
        yt = re.search(r"\(([\w-]{11})\)", stand)
        platz = f[2].startswith("„In this town“")
        zeilen.append({"zeit": wann.isoformat(), "titel": "Roblox-Folge, Thema noch offen" if platz else titel_sauber(f[2]), "art": art_von(f[3]),
                       "aufbau": f[3], "stand": "offen" if platz else stand_von(stand), "yt": yt[1] if yt else None})
    return zeilen


KENNUNG = {"youtube": r"youtube\.com/shorts/([\w-]{11})", "tiktok": r"tiktok\.com/@[\w.]+/video/(\d{15,})", "instagram": r"instagram\.com/(?:[\w.]+/)?reel/([\w-]{8,})"}


def kennungen(texte):
    """Je veröffentlichter Folge stehen im Tageslog alle drei Links in einer Zeile: YouTube-Kennung -> {tiktok, instagram}"""
    aus = {}
    for t in texte:
        for z in (t or "").splitlines():
            m = re.search(r"öffentlich seit \S+ \S+ (\S{11}) (\d{15,}) ([\w-]{8,})\s*$", z)
            f = dict(zip(KENNUNG, ([m[1]], [m[2]], [m[3]]))) if m else {p: list(dict.fromkeys(re.findall(r, z))) for p, r in KENNUNG.items()}
            if len(f["youtube"]) == 1 and len(f["tiktok"]) <= 1 and len(f["instagram"]) <= 1:
                aus.setdefault(f["youtube"][0], {}).update({p: f[p][0] for p in ("tiktok", "instagram") if f[p]})
    return aus


# ------------------------------------------------------------------ Zusammenführen
def buffer_posts(metriken):
    """Krumm-Posts aus info.metriken mit dem letzten Stand je Post."""
    aus = []
    for v in (metriken or {}).values():
        m = v.get("meta") or {}
        if m.get("plattform") not in ("tiktok", "instagram") or str(m.get("gesendet") or "") < START or not v.get("verlauf"):
            continue
        mit = [x for x in v["verlauf"].values() if x.get("views") is not None]      # Buffer liefert manchmal leer, dann gilt die letzte echte Zahl
        w = max(mit or v["verlauf"].values(), key=lambda x: str(x.get("abgerufen") or ""))
        z = {"plattform": m["plattform"], "titel": m.get("titel") or "", "zeit": m["gesendet"], "stand": w.get("abgerufen"),
             "aufrufe": w.get("views"), "likes": w.get("reactions"), "kommentare": w.get("comments"), "geteilt": w.get("shares"),
             "gespeichert": w.get("saves"), "erreicht": w.get("reach") or None, "sehdauer": w.get("averageTimeWatched") or None,
             "tage": {t: x.get("views") for t, x in v["verlauf"].items() if x.get("views") is not None}}
        aus.append({k: x for k, x in z.items() if x is not None})
    return aus


def passt(titel, text):
    a, b = norm(titel), norm(text)
    if not a or not b:
        return 0
    if b.startswith(a[:28]) or a.startswith(b[:28]):
        return 1
    return difflib.SequenceMatcher(None, a, b[:len(a) + 6]).ratio()


def zuordnen(folgen, posts, pf, links, grenze=0.8):
    """Erst über die Kennung aus dem Tageslog, dann über Titel plus Zeitnähe. Jede Folge höchstens einmal, der Rest kommt zurück."""
    f_weg, p_weg, aus = set(), set(), {}

    def nimm(i, j):
        if i not in f_weg and j not in p_weg:
            aus[i] = posts[j]
            f_weg.add(i)
            p_weg.add(j)
    kennung = {k[pf]: i for i, f in enumerate(folgen) if (k := links.get(f["id"]) or {}).get(pf)}
    for j, p in enumerate(posts):
        if p.get("id") in kennung:
            nimm(kennung[p["id"]], j)
    paare = []
    for i, f in enumerate(folgen):
        for j, p in enumerate(posts):
            if p.get("zeit") and abs((zeit(p["zeit"]) - zeit(f["zeit"])).total_seconds()) > 72 * 3600:
                continue
            if p.get("id") and i in kennung.values():      # Kennung bekannt und passt nicht: nicht raten
                continue
            w, ganz = passt(f["titel"], p["titel"]), norm(p["titel"]).startswith(norm(f["titel"]))
            paare.append((w + ganz, w, i, j))
    for _, w, i, j in sorted(paare, key=lambda x: -x[0]):
        if w >= grenze:
            nimm(i, j)
    return aus, [p for j, p in enumerate(posts) if j not in p_weg]


def bauen(yt, tt, metriken, plan, links, alt, jetzt):
    jetzt_iso, plan_neu = jetzt.isoformat(timespec="seconds"), bool(plan)
    alt = alt or {}
    fehler = {}
    alt_f = {f["id"]: f for f in alt.get("folgen", [])}
    if yt:
        folgen = [{"id": v["id"], "titel": v["titel"], "zeit": v["zeit"], "dauer": v["dauer"],
                   "pf": {"youtube": {"id": v["id"], "stand": jetzt_iso, **{k: v[k] for k in ("aufrufe", "likes", "kommentare") if v[k] is not None}}}} for v in yt["videos"]]
        neu = {f["id"] for f in folgen}
        weg = [f for k, f in alt_f.items() if k not in neu and jetzt - zeit(f["pf"].get("youtube", {}).get("stand") or alt["stand"]) < dt.timedelta(days=7)]
        if weg:                                # Teilantwort oder gelöscht: eine Woche behalten, dann erst vergessen
            fehler["youtube"] = f"{len(weg)} Folgen fehlten in der Antwort, letzter Stand bleibt"
            folgen += [{**f, "pf": {k: v for k, v in f["pf"].items() if k == "youtube"}} for f in weg]
    else:
        fehler["youtube"] = "nicht lesbar, letzter Stand bleibt"
        folgen = [{**f, "pf": {k: v for k, v in f["pf"].items() if k == "youtube"}} for f in alt_f.values()]
    # Buffer: Instagram und TikTok
    posts, rest = buffer_posts(metriken), []
    for pf in ("tiktok", "instagram"):
        treffer, ueber = zuordnen(folgen, [p for p in posts if p["plattform"] == pf], pf, links)
        rest += ueber
        for i, p in treffer.items():
            folgen[i]["pf"][pf] = {**{k: v for k, v in p.items() if k not in ("titel", "plattform")}, "quelle": "Buffer"}
    # TikTok-Seite: frischer als Buffer, gewinnt bei den Aufrufen
    frisch = tt["videos"] if tt else []
    treffer, ueber = zuordnen(folgen, frisch, "tiktok", links)
    rest += [{**p, "plattform": "tiktok"} for p in ueber]
    for i, v in treffer.items():
        if v["aufrufe"] is not None:
            folgen[i]["pf"].setdefault("tiktok", {}).update(id=v["id"], aufrufe=v["aufrufe"], stand=jetzt_iso, quelle="TikTok-Seite")
    for f in folgen:                       # Aufrufe sinken nicht: die höhere alte Zahl schlägt eine ältere oder fehlende neue
        for pf in ("tiktok", "instagram"):
            a, n = (alt_f.get(f["id"], {}).get("pf") or {}).get(pf), f["pf"].get(pf)
            if a and a.get("aufrufe") is not None and (not n or (n.get("aufrufe") or 0) < a["aufrufe"]):
                f["pf"][pf] = {**(n or {}), **a}
        for pf, k in (links.get(f["id"]) or {}).items():
            f["pf"].setdefault(pf, {})["id"] = k
    # Art (Papier, 3D, Roblox) aus dem Plan
    je_yt = {p["yt"]: p for p in plan if p["yt"]}
    for f in folgen:
        z = zeit(f["zeit"])
        p = je_yt.get(f["id"]) or next((p for p in plan if abs((zeit(p["zeit"]) - z).total_seconds()) < 1200), None)
        f["art"] = ART_FEST.get(f["id"]) or (p or {}).get("art") or alt_f.get(f["id"], {}).get("art") or ("papier" if f["zeit"] < PAPIER_BIS else None)
    folgen.sort(key=lambda f: f["zeit"], reverse=True)
    # Konten mit Tagesverlauf
    konten = {k: dict(v) for k, v in (alt.get("konten") or {}).items()}
    if yt:
        konten["youtube"] = {**konten.get("youtube", {}), "follower": yt["follower"], "aufrufe": yt["aufrufe"], "stand": jetzt_iso}
    if tt:
        konten["tiktok"] = {**konten.get("tiktok", {}), "follower": tt["follower"], "likes": tt["likes"], "stand": jetzt_iso}
    if not posts:
        fehler["instagram"] = "keine Zahlen von Buffer, letzter Stand bleibt"
    summe = {}
    for pf in ("youtube", "tiktok", "instagram"):
        werte = [f["pf"][pf]["aufrufe"] for f in folgen if f["pf"].get(pf, {}).get("aufrufe") is not None]
        if werte and pf not in fehler:         # Lücke im Verlauf statt falscher Null
            summe[pf] = sum(werte)
    tag = jetzt.astimezone(BERLIN).date().isoformat()
    verlauf = [v for v in alt.get("verlauf", []) if v["tag"] != tag]
    verlauf.append({"tag": tag, "aufrufe": summe, "follower": {k: v.get("follower") for k, v in konten.items() if v.get("follower") is not None}})
    plan = plan or alt.get("plan", [])
    da, zeiten = {f["id"] for f in folgen}, [zeit(f["zeit"]) for f in folgen]

    def erschienen(p):
        return p["yt"] in da or any(abs((z - zeit(p["zeit"])).total_seconds()) < 1200 for z in zeiten)
    kommend = []
    for p in plan:                             # Überfälliges bleibt 3 Tage sichtbar, statt still zu verschwinden
        rest_s = (zeit(p["zeit"]) - jetzt).total_seconds()
        if erschienen(p) or rest_s < -3 * 86400:
            continue
        faellig = rest_s < -45 * 60 and "youtube" not in fehler
        kommend.append({**p, "stand": "ausgeblieben" if faellig and p["stand"] in ("geplant", "teilweise", "online") else p["stand"]})
    return {"stand": jetzt_iso, "konten": konten, "folgen": folgen, "verlauf": verlauf[-400:], "plan": sorted(kommend, key=lambda p: zeit(p["zeit"])),
            "plan_stand": jetzt_iso if plan_neu else alt.get("plan_stand"), "tt_versuch": alt.get("tt_versuch"), "fehler": fehler,
            "ohne_folge": [{k: p.get(k) for k in ("plattform", "titel", "zeit", "aufrufe")} for p in rest]}


def main():
    probe, ordner = "--probe" in sys.argv, None
    if "--gehirn" in sys.argv:
        ordner = sys.argv[sys.argv.index("--gehirn") + 1]
    sb, jetzt = lib.Supabase(), dt.datetime.now(dt.timezone.utc)
    alt, hinweise = sb.info_lesen("studio", {}) or {}, []

    def datei(pfad):
        if ordner:
            try:
                return open(f"{ordner}/{pfad}", encoding="utf-8").read()
            except OSError:
                return None
        token = lib.env("GEHIRN_LESEN", pflicht=False)
        return haus_cloud.datei(pfad, token) if token else None

    def plaene():
        """Die beiden neuesten Vorratsnotizen, die neuere gewinnt je Termin."""
        if ordner:
            namen = os.listdir(f"{ordner}/{PLAN_ORDNER}")
        else:
            namen = [x["name"] for x in haus_cloud._get(f"https://api.github.com/repos/{haus_cloud.GEHIRN}/contents/{urllib.parse.quote(PLAN_ORDNER)}?ref=main", lib.env("GEHIRN_LESEN", pflicht=False))]
        aus = {}
        for n in sorted((n for n in namen if re.fullmatch(PLAN_NAME, n)), key=lambda n: re.fullmatch(PLAN_NAME, n).groups())[-2:]:
            aus.update({p["zeit"]: p for p in plan_lesen(datei(f"{PLAN_ORDNER}/{n}"), dt.date(*map(int, re.fullmatch(PLAN_NAME, n).groups())))})
        return list(aus.values())

    def sicher(name, f):
        try:
            return f()
        except Exception as e:  # noqa: BLE001  eine kaputte Quelle darf die anderen nicht mitreißen
            hinweise.append(f"{name}: {type(e).__name__}")
            return None

    yt = sicher("youtube", lambda: youtube(lib.YouTube.aus_supabase(sb)))
    tt, faellig = None, bool(ordner) or not alt.get("tt_versuch") or jetzt - zeit(alt["tt_versuch"]) > dt.timedelta(hours=TT_ABSTAND_H)
    if faellig:
        tt = sicher("tiktok", tiktok)
        alt["tt_versuch"] = jetzt.isoformat(timespec="seconds")
    plan = sicher("plan", plaene) or []
    heute = jetzt.astimezone(BERLIN).date()
    tage = [(heute - dt.timedelta(days=i)).isoformat() for i in range(10 if ordner or not alt.get("links") else 2)]
    links = {k: dict(v) for k, v in (alt.get("links") or {}).items()}
    for k, v in kennungen([sicher("log", lambda t=t: datei(f"Business/90 Logs/Business {t}.md")) for t in tage]).items():
        links.setdefault(k, {}).update(v)
    d = bauen(yt, tt, sb.info_lesen("metriken", {}), plan, links, alt, jetzt)
    d["links"] = links
    if faellig and not tt:
        d["fehler"]["tiktok"] = "Seite nicht lesbar, letzter Stand bleibt"
    if not plan:
        d["fehler"]["plan"] = "Plan nicht lesbar, letzter Stand bleibt"
    if probe:
        print(json.dumps(d, ensure_ascii=False, indent=1))
    else:
        sb.info_schreiben("studio", d)
    print(f"studio: {len(d['folgen'])} Folgen, {len(d['plan'])} geplant, {len(d['ohne_folge'])} ohne Zuordnung, Hinweise: {', '.join(hinweise) or 'keine'}", file=sys.stderr)


if __name__ == "__main__":
    main()
