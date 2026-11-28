"""Täglicher Analyse-Loop: Zahlen holen, 10 Tage nachverfolgen, auswerten, Regelwerk anpassen.

Quellen:
  1) Buffer-API (Post.metrics, täglich aktualisiert): Views, Likes, Kommentare, Shares, Follows, totalTimeWatched
  2) CSV-Fallback (csv_import.py auf dem PC, TikTok-Studio-Export) für Haltezeit/Wiedergabe-Quote
  3) 27.11.: TikTok-Profil (info.tiktok_profil, schreibt cloud/tiktok_zahlen.py am PC): ersetzt Buffers TikTok-Zahlen,
     weil Buffer für TikTok fast immer 0 Aufrufe meldet

Ergebnis in Supabase info:
  metriken     Rohdaten je Post, Tag 1..10
  auswertung   Gruppen (Format, Länge, Titeltyp, Uhrzeit), Vorschläge, regelwerk_auto (begrenzt angepasst)
vault_sync.py schreibt das auf dem PC in den Obsidian-Vault.
"""
import datetime as dt
import statistics

from lib import CONFIG, Buffer, Supabase, YouTube, regeln

A = CONFIG["analyse"]


def tag_seit(iso, jetzt):
    t = dt.datetime.fromisoformat(iso.replace("Z", "+00:00"))
    return max(1, (jetzt - t).days + 1)


def metriken_aktualisieren(metriken, posts, geplant, jetzt, plattform_von_kanal=None):
    nach_id = {g["buffer_id"]: g for g in geplant if g.get("buffer_id")}
    plattform_von_kanal = plattform_von_kanal or {}
    for p in posts:
        g = nach_id.get(p["id"])
        if g and g["status"] != "gesendet":
            g["status"] = "gesendet"
        eintrag = metriken.setdefault(p["id"], {"meta": {}, "verlauf": {}})
        eintrag["meta"] = {**eintrag["meta"], **({k: g.get(k) for k in ("titel", "art", "kanal", "dauer", "titel_typ", "slot", "karte_id", "plattform")} if g else {"titel": (p.get("text") or "")[:80], "manuell": True}),
                           "plattform": (g or {}).get("plattform") or plattform_von_kanal.get(p.get("channelId")) or eintrag["meta"].get("plattform") or "tiktok",
                           "gesendet": p.get("dueAt")}
        if not p.get("dueAt") or not p.get("metrics"):
            continue
        tag = tag_seit(p["dueAt"], jetzt)
        if tag > CONFIG["tracking_tage"]:
            continue
        werte = {m["type"]: m["value"] for m in p["metrics"]}
        eintrag["verlauf"][str(tag)] = {**werte, "abgerufen": jetzt.isoformat()}
    return metriken


PROFIL_FELDER = ("views", "likes", "comments", "shares", "saves")


def profil_einmischen(metriken, profil):
    """27.11.: TikTok-Zahlen vom öffentlichen Profil (cloud/tiktok_zahlen.py am PC, info.tiktok_profil) ersetzen Buffers
    TikTok-Werte. Buffer meldet für TikTok fast immer 0 Aufrufe: das heißt „falsch“, nicht „keine Aufrufe“. Deshalb
    fliegen Buffers Tageswerte bei jedem Post mit Profil-Treffer raus, auch an Tagen ohne Profilwert (sonst bliebe
    views_d3 bei 0). Läuft nach metriken_aktualisieren, damit ein späterer Buffer-Lauf die Profilzahlen nie überschreibt."""
    n = 0
    for vid, v in ((profil or {}).get("videos") or {}).items():
        if not v.get("verlauf"):
            continue
        if v.get("post_key"):   # vorher nur auf dem Profil, jetzt einem Post zugeordnet: kein Doppel im Lernen
            metriken.pop("tt:" + vid, None)
        schluessel = v.get("post_key") or "tt:" + vid
        e = metriken.setdefault(schluessel, {"meta": {}, "verlauf": {}})
        if not v.get("post_key"):   # nur auf dem Profil gefunden, kein Buffer-Post dazu
            e["meta"] = {"titel": (v.get("desc") or "")[:80], "manuell": True, **e["meta"]}
        e["meta"].update(plattform="tiktok", tiktok_id=vid, link=v.get("link"))
        e["meta"].setdefault("gesendet", v.get("create_time"))
        alt = e.get("verlauf") or {}
        verlauf = {}
        for tag, w in v["verlauf"].items():
            if int(tag) > CONFIG["tracking_tage"]:
                continue
            rest = {k: x for k, x in (alt.get(tag) or {}).items() if k not in PROFIL_FELDER and k != "impressions"}
            verlauf[tag] = {**rest, **{k: w.get(k) for k in PROFIL_FELDER}, "abgerufen": w.get("abgerufen"), "quelle": "tiktok_profil"}
        e["verlauf"] = verlauf
        n += 1
    nicht_auf_profil(metriken, profil)
    return n


def nicht_auf_profil(metriken, profil):
    """27.11.: TikTok-Posts, die Buffer als gesendet meldet, die aber 24 h nach dem Senden nicht auf dem öffentlichen
    Profil stehen (gelöscht, nie erschienen, z. B. Zarbex Rollator und xQc vom 25.11.), zählen nicht mit. Ihre Buffer-Nullen
    zogen sonst den TikTok-Median und die Regelwerk-Gewichte nach unten. Meta bleibt, nur die Tageswerte fliegen raus."""
    videos = (profil or {}).get("videos") or {}
    try:
        stand = dt.datetime.fromisoformat(profil["stand"])
    except (KeyError, TypeError, ValueError):
        return 0
    if not videos:
        return 0
    if len(videos) < int(((profil or {}).get("konto") or {}).get("videoCount") or 0):
        return 0   # nicht alle Profil-Videos gesehen (Embed zeigt nur die neuesten 10, PC war länger aus): nichts aussortieren
    n = 0
    for e in metriken.values():
        m = e.get("meta") or {}
        if (m.get("plattform") or "tiktok") != "tiktok" or m.get("tiktok_id") or not m.get("gesendet"):
            continue
        try:
            gesendet = dt.datetime.fromisoformat(m["gesendet"].replace("Z", "+00:00"))
        except ValueError:
            continue
        if stand - gesendet > dt.timedelta(hours=24):
            m["nicht_auf_profil"] = True
            e["verlauf"] = {}
            n += 1
    return n


def youtube_aktualisieren(metriken, yt, geplant, jetzt):
    """25.11.: direkt hochgeladene Shorts (weg „direkt“) über die YouTube Analytics API: Aufrufe, engagedViews
    (nicht sofort weggewischt), durchschnittlich gesehener Anteil, Wiedergabedauer, Likes, Shares, neue Abos.
    YouTube liefert die Zahlen mit 1 bis 2 Tagen Verzug."""
    direkt = [g for g in geplant if g.get("weg") == "direkt" and g.get("youtube_id") and g.get("status") == "gesendet"]
    frisch = [g for g in direkt if tag_seit(g["slot_utc"], jetzt) <= CONFIG["tracking_tage"] + 2]
    if not frisch:
        return 0
    start = min(dt.datetime.fromisoformat(g["slot_utc"]) for g in frisch).date().isoformat()
    werte = yt.analytics([g["youtube_id"] for g in frisch], start, jetzt.date().isoformat())
    for g in frisch:
        w = werte.get(g["youtube_id"])
        e = metriken.setdefault("yt:" + g["youtube_id"], {"meta": {}, "verlauf": {}})
        e["meta"] = {**{k: g.get(k) for k in ("titel", "art", "kanal", "dauer", "titel_typ", "slot", "karte_id")},
                     "plattform": "youtube", "gesendet": g["slot_utc"], "weg": "direkt"}
        if not w:
            continue
        views = w.get("views") or 0
        tag = tag_seit(g["slot_utc"], jetzt)
        if tag > CONFIG["tracking_tage"]:
            continue
        e["verlauf"][str(tag)] = {"views": views, "likes": w.get("likes"), "shares": w.get("shares"), "follows": w.get("subscribersGained"),
                                  "totalTimeWatched": (w.get("averageViewDuration") or 0) * views,
                                  "engagedViews": w.get("engagedViews"), "avg_prozent": w.get("averageViewPercentage"),
                                  "wegwisch_quote": (1 - (w.get("engagedViews") or 0) / views) if views else None,
                                  "abgerufen": jetzt.isoformat()}
    return len(frisch)


# ---------------------------------------------------------------- P07 Teil C (28.11.2026): echte Zahlen und Alarme
YT_QUELLE = "YouTube-API"
BUFFER_ZEIT_FENSTER_S = 30 * 60   # Buffer sendet zum Slot, YouTube veröffentlicht Minuten später


def _verlauf_setzen(eintrag, tag, werte, jetzt, zahlen_von, quelle):
    alt = eintrag["verlauf"].get(str(tag)) or {}
    neu = {**alt, **{k: v for k, v in werte.items() if v is not None}, "abgerufen": jetzt.isoformat(),
           "quelle": quelle, "zahlen_von": zahlen_von}
    eintrag["verlauf"][str(tag)] = neu


def youtube_api_einmischen(metriken, daten, geplant, jetzt, cfg=CONFIG, vollstaendig=False):
    """Echte Aufrufe, Likes, Kommentare aus videos.list (viewCount, likeCount, commentCount) für jeden eigenen YouTube-Post:
    direkte Uploads über ihre Video-ID, Buffer-Uploads über die Veröffentlichungszeit (höchstens 30 Min Abstand, jedes Video
    nur einem Post). Überschreibt Bufferwerte für Views, Likes, Kommentare. Rückgabe: Zahl der aktualisierten Posts.
    vollstaendig=True (Upload-Liste kürzer als 50, also komplett): ein Buffer-Post, der über 6 Stunden her ist und zu keinem
    Kanal-Video passt (gelöscht oder nie erschienen, z. B. Zarbex Rollator 25.11.), bekommt meta.nicht_auf_kanal und keine
    Tageswerte mehr, damit seine Buffer-Zahlen nicht in die Auswertung gehen."""
    n, vergeben = 0, set()
    for g in geplant:
        vid = g.get("youtube_id")
        if not vid or g.get("status") != "gesendet" or vid not in daten:
            continue
        e = metriken.setdefault("yt:" + vid, {"meta": {}, "verlauf": {}})
        e["meta"] = {**{k: g.get(k) for k in ("titel", "art", "kanal", "dauer", "titel_typ", "slot", "karte_id")},
                     **e.get("meta", {}), "plattform": "youtube", "gesendet": g["slot_utc"], "weg": "direkt", "youtube_id": vid}
        vergeben.add(vid)
        tag = tag_seit(g["slot_utc"], jetzt)
        if tag <= cfg["tracking_tage"]:
            d = daten[vid]
            _verlauf_setzen(e, tag, {"views": d["views"], "likes": d["likes"], "comments": d["comments"]}, jetzt, YT_QUELLE, "youtube_api")
            n += 1
    frei = {v: d for v, d in daten.items() if v not in vergeben and d.get("veroeffentlicht")}
    for k, e in sorted(metriken.items()):
        m = e.get("meta") or {}
        if k.startswith(("yt:", "tt:")) or m.get("plattform") != "youtube" or m.get("doppel_von") or m.get("nicht_auf_profil"):
            continue
        m.pop("nicht_auf_kanal", None)   # jede Lesung neu urteilen
        t = _zeit(m.get("gesendet"))
        if not t:
            continue
        treffer = sorted((abs((t - _zeit(d["veroeffentlicht"])).total_seconds()), v) for v, d in frei.items() if _zeit(d["veroeffentlicht"]))
        if not treffer or treffer[0][0] > BUFFER_ZEIT_FENSTER_S:
            if vollstaendig and not m.get("manuell") and jetzt - t > dt.timedelta(hours=6):
                m["nicht_auf_kanal"] = True
                e["verlauf"] = {}
            continue
        vid = treffer[0][1]
        frei.pop(vid)
        m["youtube_id"] = vid
        tag = tag_seit(m["gesendet"], jetzt)
        if tag <= cfg["tracking_tage"]:
            d = daten[vid]
            _verlauf_setzen(e, tag, {"views": d["views"], "likes": d["likes"], "comments": d["comments"]}, jetzt, YT_QUELLE, "youtube_api")
            n += 1
    return n


def reels_ehrlich(metriken):
    """Reels (Instagram) haben keine verlässliche Quelle: Buffer meldet oft 0, wo es „unbekannt“ heißen muss. Eine 0 von
    Buffer wird zu `views: None`, `zahlen_von: "unbekannt"`. Werte über 0 bleiben mit `zahlen_von: "Buffer"` (unbestätigt).
    Rückgabe: Zahl der Tageswerte, die auf „unbekannt“ gestellt wurden."""
    n = 0
    for e in metriken.values():
        if (e.get("meta") or {}).get("plattform") != "instagram":
            continue
        for w in (e.get("verlauf") or {}).values():
            if w.get("zahlen_von") == "Reels-Profil":
                continue
            if not w.get("views"):   # 0 oder fehlt
                w["views"] = None
                w.pop("impressions", None)
                w["zahlen_von"] = "unbekannt"
                n += 1
            else:
                w["zahlen_von"] = "Buffer"
    return n


def alter_alarme(daten, metriken, geplant):
    """Alarm „YouTube Altersgrenze“ für jedes Video, das YouTube mit ytAgeRestricted meldet. Die Karte kommt aus dem Post,
    wenn er sich zuordnen lässt."""
    karte = {g["youtube_id"]: g.get("karte_id") for g in geplant if g.get("youtube_id")}
    for e in metriken.values():
        m = e.get("meta") or {}
        if m.get("youtube_id") and m.get("karte_id"):
            karte.setdefault(m["youtube_id"], m["karte_id"])
    aus = []
    for vid, d in sorted(daten.items()):
        if d.get("alter_gesperrt"):
            aus.append({"id": f"youtube:alter:{vid}", "quelle": "youtube", "art": "YouTube Altersgrenze",
                        "text": f"YouTube hat die Altersgrenze (ab 18) gesetzt: {d.get('titel') or vid}",
                        "karte": karte.get(vid), "link": f"https://youtube.com/shorts/{vid}"})
    return aus


def alarme_zusammenfuehren(alt, aktuell, quelle, jetzt):
    """Gleiche Regeln wie tools/alarme.py am PC (zwei Kopien, weil der Posten-Job ohne den PC-Ordner läuft): Alarme anderer
    Quellen bleiben, eigene behalten ihre erste Zeit, nicht mehr gemeldete werden erledigt, von Hand Erledigtes bleibt."""
    liste = [dict(a) for a in (alt or []) if isinstance(a, dict) and a.get("id")]
    nach_id = {a["id"]: a for a in liste}
    gemeldet = set()
    for a in aktuell:
        gemeldet.add(a["id"])
        e = nach_id.get(a["id"])
        if e is None:
            e = {"zeit": jetzt.isoformat(), "erledigt": False, "erledigt_zeit": None, "von_hand": False}
            liste.append(e)
            nach_id[a["id"]] = e
        elif e.get("erledigt") and not e.get("von_hand"):
            e.update(zeit=jetzt.isoformat(), erledigt=False, erledigt_zeit=None)
        e.update({k: a.get(k) for k in ("id", "quelle", "art", "text", "karte", "link")})
        e["gesehen"] = jetzt.isoformat()
    for e in liste:
        if e.get("quelle") == quelle and e["id"] not in gemeldet and not e.get("erledigt"):
            e.update(erledigt=True, erledigt_zeit=jetzt.isoformat())
    grenze = jetzt - dt.timedelta(days=14)
    liste = [e for e in liste if not (e.get("erledigt") and (_zeit(e.get("erledigt_zeit")) or jetzt) < grenze)]
    liste.sort(key=lambda e: (bool(e.get("erledigt")), -(_zeit(e.get("zeit")) or jetzt).timestamp()))
    return liste[:300]


def alarme_schreiben(sb, aktuell, quelle, jetzt):
    """info.alarme neu lesen, zusammenführen, nur bei Änderung schreiben (ohne das Feld „gesehen“ zu vergleichen)."""
    alt = (sb.info_lesen("alarme", {}) or {}).get("liste") or []
    neu = alarme_zusammenfuehren(alt, aktuell, quelle, jetzt)

    def kern(l):
        return [{k: v for k, v in e.items() if k != "gesehen"} for e in l]
    if kern(neu) != kern(alt):
        sb.info_schreiben("alarme", {"stand": jetzt.isoformat(), "liste": neu})
    return neu


def yt_lauf(sb, yt, posting, metriken, jetzt):
    """Ein Durchlauf für main(): API lesen, Zahlen einmischen, Reels ehrlich, Alarme. Ohne API-Antwort bleibt alles stehen."""
    try:
        ids = [g["youtube_id"] for g in posting.get("geplant", []) if g.get("youtube_id") and g.get("status") == "gesendet"]
        kanal_ids = yt.eigene_video_ids(50)
        daten = yt.videos_statistik(list(dict.fromkeys(kanal_ids + ids)))
    except Exception as e:  # Zahlen sind Hilfe, kein Muss; ohne Antwort weder Alarm setzen noch erledigen
        print(f"YouTube-API übersprungen: {str(e)[:200]}")
        return None
    n = youtube_api_einmischen(metriken, daten, posting.get("geplant", []), jetzt, vollstaendig=len(kanal_ids) < 50)
    print(f"YouTube-API: {len(daten)} Videos gelesen, {n} Posts mit echten Zahlen.")
    a = alarme_schreiben(sb, alter_alarme(daten, metriken, posting.get("geplant", [])), "youtube", jetzt)
    print(f"Alarme: {sum(1 for x in a if not x.get('erledigt'))} offen.")
    return daten


def kennzahlen(eintrag):
    """Views an Tag 3 (fairer Vergleich), sonst letzter Stand. Dazu Haltezeit und Engagement."""
    v = eintrag.get("verlauf", {})
    if not v:
        return None
    tage = sorted(int(t) for t in v)
    basis = v[str(max([t for t in tage if t <= 3] or [tage[0]]))]
    letzt = v[str(tage[-1])]
    if basis.get("zahlen_von") == "unbekannt":   # P07 Teil C: keine Zahl heißt keine Zeile, nie eine 0 im Median
        return None
    views = basis.get("views") or basis.get("impressions") or 0
    csv = eintrag.get("csv", {})
    haltezeit = csv.get("avg_watch_s")
    if haltezeit is None and letzt.get("totalTimeWatched") and letzt.get("views"):
        haltezeit = letzt["totalTimeWatched"] / letzt["views"]
    inter = sum(letzt.get(k) or 0 for k in ("likes", "comments", "shares", "saves"))
    if csv.get("full_watch_pct") is None and letzt.get("avg_prozent") is not None:   # YouTube direkt
        csv = {**csv, "full_watch_pct": letzt["avg_prozent"]}
    return {"views_d3": views, "views_letzt": letzt.get("views") or 0, "haltezeit": haltezeit, "wegwisch_quote": letzt.get("wegwisch_quote"),
            "voll_angesehen": csv.get("full_watch_pct"), "follows": letzt.get("follows") or csv.get("new_followers"),
            "engagement": inter / letzt["views"] if letzt.get("views") else None, "alter_tage": tage[-1]}


def laengen_bucket(dauer):
    try:
        d = float(dauer)
    except (TypeError, ValueError):
        return None
    for lo, hi in A["laengen_buckets"]:
        if lo <= d < hi:
            return f"{lo}-{hi}s"
    return "ausserhalb"


def youtube_doppel_markieren(metriken, fenster_s=300):
    """27.11.: Buffer übernimmt direkt hochgeladene Shorts des verbundenen YouTube-Kanals 0 bis 3 Min später als
    „manuell“ gesendeten Post (z. B. Asteroiden: yt:3JTXuTXVS5U und Buffer 6b0954e0…). Das ist dasselbe Video, kein
    zweites. Solche Buffer-Einträge bekommen meta.doppel_von und zählen in der Auswertung nicht. Nichts wird gelöscht."""
    direkt = []
    for k, e in metriken.items():
        if k.startswith("yt:"):
            t = _zeit((e.get("meta") or {}).get("gesendet"))
            if t:
                direkt.append((k, t))
    n = 0
    for k, e in metriken.items():
        m = e.get("meta") or {}
        if k.startswith(("yt:", "tt:")) or m.get("plattform") != "youtube" or not m.get("manuell"):
            continue
        t = _zeit(m.get("gesendet"))
        treffer = sorted((abs((t - z).total_seconds()), yk) for yk, z in direkt if t and abs((t - z).total_seconds()) <= fenster_s)
        if treffer:
            m["doppel_von"] = treffer[0][1]
            n += 1
        else:
            m.pop("doppel_von", None)
    return n


def _zeit(iso):
    try:
        return dt.datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
    except ValueError:
        return None


def gruppieren(metriken):
    """Views werden je Plattform normiert (score = Views / Median der Plattform), damit YouTube, TikTok und
    Instagram fair vergleichbar sind. Gewichte im Regelwerk beruhen auf dem Score."""
    zeilen = []
    for pid, e in metriken.items():
        if (e.get("meta") or {}).get("doppel_von"):   # 27.11.: Buffer-Spiegel eines direkten YouTube-Uploads
            continue
        k = kennzahlen(e)
        if k:
            m = e.get("meta", {})
            zeilen.append({"id": pid, **m, **k, "plattform": m.get("plattform") or "tiktok", "laenge": laengen_bucket(m.get("dauer"))})
    medianen = {}
    for z in zeilen:
        medianen.setdefault(z["plattform"], []).append(z["views_d3"])
    medianen = {p: statistics.median(v) or 1 for p, v in medianen.items()}
    for z in zeilen:
        z["score"] = z["views_d3"] / medianen[z["plattform"]]
    gruppen = {}
    for dim in ("plattform", "art", "slot", "titel_typ", "laenge", "kanal"):
        werte = {}
        for z in zeilen:
            if z.get(dim):
                werte.setdefault(z[dim], []).append(z)
        gruppen[dim] = {w: {"n": len(l), "median_views": statistics.median(x["views_d3"] for x in l),
                            "median_score": statistics.median(x["score"] for x in l),
                            "median_haltezeit": _median([x["haltezeit"] for x in l]),
                            "median_engagement": _median([x["engagement"] for x in l])}
                        for w, l in werte.items()}
    return zeilen, gruppen


def _median(xs):
    xs = [x for x in xs if x is not None]
    return statistics.median(xs) if xs else None


def regelwerk_anpassen(gruppen, alt, gesamt_median, heute):
    """Gewichte je Slot/Format/Titeltyp. Nur bei genug Daten, höchstens +-20 % pro Lauf, Basis 1.0."""
    neu = {k: dict(alt.get(k, {})) for k in ("slot_gewichte", "format_gewichte", "titel_gewichte")}
    neu["laenge_ziel"] = alt.get("laenge_ziel")
    aenderungen = []
    for dim, schluessel in (("slot", "slot_gewichte"), ("art", "format_gewichte"), ("titel_typ", "titel_gewichte")):
        for wert, g in gruppen.get(dim, {}).items():
            if g["n"] < A["mindest_anzahl_pro_gruppe"] or not gesamt_median:
                continue
            ziel = g["median_score"]  # 1.0 = Plattform-Durchschnitt
            vorher = neu[schluessel].get(wert, 1.0)
            schritt = max(-A["max_aenderung_pro_lauf"], min(A["max_aenderung_pro_lauf"], ziel - vorher))
            jetzt = round(min(3.0, max(0.3, vorher + schritt)), 2)
            if abs(jetzt - vorher) >= 0.05:
                neu[schluessel][wert] = jetzt
                aenderungen.append({"datum": heute, "was": f"{schluessel}.{wert}", "von": vorher, "auf": jetzt,
                                    "grund": f"Score {g['median_score']:.2f} (1,0 = Plattform-Median), {g['median_views']:.0f} Views, n={g['n']}"})
    laengen = {w: g for w, g in gruppen.get("laenge", {}).items() if g["n"] >= A["mindest_anzahl_pro_gruppe"] and w != "ausserhalb"}
    if len(laengen) >= 2:
        # Haltezeit zählt mit, wenn vorhanden: Views * (1 + Haltezeit-Anteil) wäre spekulativ, daher nur Views.
        beste = max(laengen, key=lambda w: laengen[w]["median_score"])
        if beste != neu["laenge_ziel"]:
            aenderungen.append({"datum": heute, "was": "laenge_ziel", "von": neu["laenge_ziel"], "auf": beste,
                                "grund": f"Bester Längenbereich nach Score ({laengen[beste]['median_score']:.2f}, n={laengen[beste]['n']})"})
            neu["laenge_ziel"] = beste
    neu["grenzen"] = A["regelwerk_grenzen"]
    return neu, aenderungen


def vorschlaege(gruppen, gesamt_median):
    tipps = []
    for dim, name in (("plattform", "Plattform"), ("art", "Format"), ("slot", "Uhrzeit"), ("titel_typ", "Titeltyp"), ("laenge", "Länge"), ("kanal", "Creator")):
        g = {w: x for w, x in gruppen.get(dim, {}).items() if x["n"] >= 2}
        if len(g) < 2 or not gesamt_median:
            continue
        sk = "median_views" if dim == "plattform" else "median_score"
        top = max(g, key=lambda w: g[w][sk])
        flop = min(g, key=lambda w: g[w][sk])
        sicher = "sicher" if min(g[top]["n"], g[flop]["n"]) >= A["mindest_anzahl_pro_gruppe"] else "noch wenig Daten"
        tipps.append(f"{name}: '{top}' läuft am besten ({g[top]['median_views']:.0f} Views, n={g[top]['n']}), "
                     f"'{flop}' am schwächsten ({g[flop]['median_views']:.0f}, n={g[flop]['n']}). {sicher}.")
    return tipps


def auswerten(metriken, alt_auswertung, jetzt):
    zeilen, gruppen = gruppieren(metriken)
    gesamt = statistics.median([z["views_d3"] for z in zeilen]) if zeilen else 0
    heute = jetzt.date().isoformat()
    alt_regel = (alt_auswertung or {}).get("regelwerk_auto", {})
    if any(x.get("datum") == heute for x in (alt_auswertung or {}).get("aenderungen", [])):
        regel, aend = alt_regel, []  # höchstens ein Regelwerk-Schritt pro Tag, auch wenn der Job zweimal läuft
    else:
        regel, aend = regelwerk_anpassen(gruppen, alt_regel, gesamt, heute)
    historie = ((alt_auswertung or {}).get("aenderungen", []) + aend)[-200:]
    top = sorted(zeilen, key=lambda z: z["score"], reverse=True)
    return {"stand": jetzt.isoformat(), "anzahl_posts": len(zeilen), "median_views_d3": gesamt,
            "gruppen": gruppen, "vorschlaege": vorschlaege(gruppen, gesamt), "regelwerk_auto": regel,
            "aenderungen": historie, "neu_heute": aend,
            "top": [{k: z.get(k) for k in ("titel", "plattform", "art", "slot", "views_d3", "haltezeit", "alter_tage")} for z in top[:5]],
            "flop": [{k: z.get(k) for k in ("titel", "plattform", "art", "slot", "views_d3", "haltezeit", "alter_tage")} for z in top[-3:]]}


def main():
    sb = Supabase()
    jetzt = dt.datetime.now(dt.timezone.utc)
    posting = sb.info_lesen("posting", {}) or {}
    metriken = sb.info_lesen("metriken", {}) or {}
    try:
        buf = Buffer()
        org, kanaele = buf.kanaele(CONFIG["buffer_kanal_name"])
        von_kanal = {k["id"]: p for p, k in kanaele.items()}
        posts = buf.gesendete_posts(org, list(von_kanal))
        metriken = metriken_aktualisieren(metriken, posts, posting.get("geplant", []), jetzt, von_kanal)
        typen = sorted({m["type"] for p in posts for m in (p.get("metrics") or [])})
        print(f"Kanäle: {', '.join(kanaele)}. Metrik-Typen: {', '.join(typen) or 'keine'}")
        print(f"{len(posts)} gesendete Posts von Buffer gelesen.")
    except SystemExit as e:
        print(f"Buffer übersprungen: {e}")
    if regeln(sb)["youtube_weg"] == "direkt" or any(g.get("weg") == "direkt" for g in posting.get("geplant", [])):
        try:
            n = youtube_aktualisieren(metriken, YouTube.aus_supabase(sb), posting.get("geplant", []), jetzt)
            print(f"YouTube Analytics: {n} direkte Shorts abgefragt.")
        except Exception as e:  # Zahlen sind Hilfe, kein Muss
            print(f"YouTube Analytics übersprungen: {str(e)[:200]}")
    try:
        yt_lauf(sb, YouTube.aus_supabase(sb), posting, metriken, jetzt)   # P07 Teil C
    except Exception as e:
        print(f"YouTube-API übersprungen: {str(e)[:200]}")
    print(f"Reels: {reels_ehrlich(metriken)} Tageswerte ohne belastbare Zahl auf unbekannt gestellt.")
    d = youtube_doppel_markieren(metriken)
    print(f"YouTube: {d} Buffer-Einträge sind Spiegel direkter Uploads und zählen nicht doppelt.")
    n = profil_einmischen(metriken, sb.info_lesen("tiktok_profil", {}))   # 27.11.: nach Buffer, damit Buffer-Nullen nie gewinnen
    print(f"TikTok-Profil: {n} Posts mit echten Zahlen vom öffentlichen Profil.")
    sb.info_schreiben("metriken", metriken)
    if posting:
        sb.info_schreiben("posting", posting)
    a = auswerten(metriken, sb.info_lesen("auswertung", {}), jetzt)
    sb.info_schreiben("auswertung", a)
    print(f"Auswertung: {a['anzahl_posts']} Posts, {len(a['neu_heute'])} Regelwerk-Änderungen.")
    for t in a["vorschlaege"]:
        print(" -", t)


if __name__ == "__main__":
    main()
