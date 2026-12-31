"""Kommentare für die Handy-App: neueste holen, Marvins Antworten abschicken. Läuft in GitHub Actions, auch ohne PC.

Lesen und Antworten: Instagram und TikTok über Buffer (Schlüssel mit engagements:read und engagements:write), YouTube über Marvins
Freigabe für Krumm gebaut (Speicher geheim/youtube_krumm.json). Ergebnis in info.studio_kommentare.
Geantwortet wird nur mit Text, den Marvin angemeldet in der App getippt und abgeschickt hat (haus_auftraege, Feld von gleich
info.studio_konto; die Datenbank setzt es, die App kann es nicht fälschen), und nur auf Kommentare, die in der Liste stehen. Jede Antwort geht höchstens einmal raus: vor dem Senden wird sie vermerkt, bricht der Lauf ab,
bleibt sie „unklar" und wird nicht wiederholt. Log nur Zahlen, das Repo ist öffentlich.
"""
import datetime as dt
import json
import re
import sys
import urllib.parse
from zoneinfo import ZoneInfo

import lib
from stopp import gleich

UTC = dt.timezone.utc
KANAL = "UCgC72J2JIM9bQZ9-H9olsWg"
EIGENE_KANAELE = {KANAL, "UCXSx1KoXA389dlY7pwGzbZQ"}                  # Krumm gebaut und Marvins alter Kanal
EIGENE_NAMEN = {"krummgebaut", "krummgebautofc", "clipwreckofc"}      # Buffer meldet direkt in der App getippte Antworten nicht als eigene
MUSTER = re.compile(r"^Kommentar-Antwort aus dem Studio \[((?:yt|bu):[^\]\s]{1,200})\]: (.+)$", re.S)
GRENZE = {"tiktok": 150, "instagram": 1000, "youtube": 1500}


ABGEHAKT = re.compile(r"^Kommentar-Antwort (erledigt|offen) \[((?:yt|bu):[^\]\s]{1,200})\]$")   # Knopf „Erledigt“ in der App, wird nie verschickt


def zeit(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def yt_liste(antwort):
    """Ein Eintrag je Gespräch. Offen ist es, solange zuletzt ein Zuschauer geschrieben hat. nur_eigen: kein Zuschauer beteiligt, wird nur gezählt."""
    eigen = lambda s: (s.get("authorChannelId") or {}).get("value") in EIGENE_KANAELE
    aus = []
    for t in antwort.get("items") or []:
        k, vid = t["snippet"]["topLevelComment"], t["snippet"].get("videoId")
        s = k["snippet"]
        ant = sorted(({"autor": x["authorDisplayName"], "text": x.get("textOriginal") or x["textDisplay"], "zeit": x["publishedAt"], "eigen": eigen(x)}
                      for x in (r["snippet"] for r in (t.get("replies") or {}).get("comments") or [])), key=lambda a: a["zeit"])
        fremd = [a["zeit"] for a in ant if not a["eigen"]] + ([] if eigen(s) else [s["publishedAt"]])
        aus.append({"nur_eigen": not fremd, "k": "yt:" + k["id"], "pf": "youtube", "autor": s["authorDisplayName"], "text": s.get("textOriginal") or s["textDisplay"], "zeit": s["publishedAt"], "letzte": max(fremd, default=s["publishedAt"]),
                    "url": f"https://www.youtube.com/watch?v={vid}&lc={k['id']}" if vid else "", "folge": vid, "titel": "", "beantwortet": bool(ant and ant[-1]["eigen"]), "antworten": ant})
    return aus


def folge_zu(n, posts, folgen):
    """Folge zu einem Buffer-Kommentar: über die Beitragsnummer im Link, den Titel, sonst den Sendetermin. Rückgabe (Kennung, Titel)."""
    pf, titel = n["serviceType"], ((posts.get(n.get("postId")) or {}).get("meta") or {}).get("titel", "").split("\n")[0]
    for f in folgen:
        nr = ((f.get("pf") or {}).get(pf) or {}).get("id")
        if nr and f"/{nr}/" in (n.get("publicUrl") or "") + "/":
            return f["id"], ""
    beste = max(folgen, key=lambda f: gleich(f["titel"], titel), default=None) if titel else None
    if beste and gleich(beste["titel"], titel) >= .8:
        return beste["id"], ""
    wann = n.get("postPublishedAt")
    nah = [f for f in folgen if wann and abs((zeit(f["zeit"]) - zeit(wann)).total_seconds()) < 900] if not titel else []
    return (nah[0]["id"], "") if len(nah) == 1 else (None, titel[:120])


def buffer_liste(knoten, posts, folgen, namen=frozenset()):
    """posts = info.metriken (Buffer-Nummer -> Titel), folgen = info.studio.folgen. Eigene Antworten stehen bei dem Kommentar, dem sie gelten."""
    aus, nach = [], {n["id"]: n for n in knoten}
    eigen = lambda n: bool(n.get("isOwnEngagement")) or n["author"]["username"].lower().lstrip("@") in EIGENE_NAMEN | set(namen)
    wann, wurzel = lambda n: n.get("publishedAt") or n["createdAt"], lambda n: n.get("parentId") or n["id"]
    knoten = [n for n in knoten if not (n.get("isDeleted") or n.get("isHidden")) and n["serviceType"] in ("instagram", "tiktok")]
    meine, vergeben = [n for n in knoten if eigen(n)], set()

    def gilt(m, n):                                                    # „@name …" gilt nur diesem Zuschauer, ohne Namen allen davor im Gespräch
        an = re.match(r"\s*@([\w.]+)", m.get("text") or "")
        return m.get("parentId") and wurzel(m) in (wurzel(n), n["id"]) and zeit(wann(m)) >= zeit(wann(n)) and (not an or an[1].lower().rstrip(".") == n["author"]["username"].lower().rstrip("."))
    for n in knoten:
        if eigen(n):
            continue
        ant = sorted((m for m in meine if gilt(m, n)), key=wann)
        vergeben |= {m["id"] for m in ant}
        folge, titel = folge_zu(n, posts, folgen)
        eltern = nach.get(n.get("parentId"))
        aus.append({"nur_eigen": False, "k": "bu:" + n["id"], "pf": n["serviceType"], "autor": n["author"].get("name") or n["author"]["username"], "text": n.get("text") or "",
                    "zeit": wann(n), "letzte": wann(n), "url": n.get("publicUrl") or "", "folge": folge, "titel": titel, "zu": (eltern.get("text") or "")[:120] if eltern else "",
                    "beantwortet": n["status"] in ("replied", "replying") or bool(ant),
                    "antworten": [{"autor": "Krumm gebaut", "text": m.get("text") or "", "zeit": wann(m), "eigen": True} for m in ant]})
    return aus + [{"nur_eigen": True, "k": "bu:" + m["id"], "pf": m["serviceType"], "folge": folge_zu(m, posts, folgen)[0]} for m in meine if m["id"] not in vergeben]


class BufferK:
    def __init__(self, sb):
        self.b = lib.Buffer()
        self.wo = sb.info_lesen("studio_buffer")              # Kanalnummern merken, spart Abrufe (gratis 100 am Tag)
        if not self.wo or zeit(self.wo["zeit"]) < dt.datetime.now(UTC) - dt.timedelta(days=1):
            self.wo = {"zeit": dt.datetime.now(UTC).isoformat(), "orgs": {}}
            for o in self.b.gql("query { account { organizations { id } } }")["account"]["organizations"]:
                k = self.b.gql("query { channels(input: {organizationId: %s}) { id service } }" % json.dumps(o["id"]))["channels"]
                self.wo["orgs"][o["id"]] = [x["id"] for x in k if x["service"] in ("instagram", "tiktok")]
            sb.info_schreiben("studio_buffer", self.wo)

    def lesen(self):
        aus = []
        for org, kanaele in self.wo["orgs"].items():
            if kanaele:
                d = self.b.gql("""query { engagementInboxByChannelIds(first: 50, input: {organizationId: %s, channelIds: %s, engagementType: comment,
                      sort: [{field: publishedAt, direction: desc}]}) { edges { node { id status text publishedAt createdAt publicUrl isOwnEngagement parentId serviceType
                      author { name username } ... on Comment { postId postPublishedAt isHidden isDeleted } } } } }""" % (json.dumps(org), json.dumps(kanaele)))
                aus += [e["node"] for e in d["engagementInboxByChannelIds"]["edges"]]
        return aus

    def antworten(self, nr, text):
        """Rückgabe (Status, Buffer-Nummer der Antwort). Erfolg heißt bei Buffer nur angenommen, der echte Stand steht in publishingStatus."""
        try:
            r = self.b.gql("""mutation($i: ReplyToEngagementInput!) { replyToEngagement(input: $i) { __typename
                              ... on ReplyToEngagementSuccess { engagement { id isOwnEngagement publishingStatus { status } } }
                              ... on LimitReachedError { message } ... on VoidMutationError { message } } }""",
                           {"i": {"engagementId": nr, "engagementType": "comment", "text": text}})["replyToEngagement"]
        except RuntimeError as e:
            if re.search(r"RATE_LIMIT_EXCEEDED|INSUFFICIENT_SCOPE|GRAPHQL_VALIDATION_FAILED|HTTP 4\d\d", str(e)):
                raise Abgelehnt("Buffer lässt gerade keine Antwort zu") from None
            raise
        if r["__typename"] != "ReplyToEngagementSuccess":
            raise Abgelehnt(r.get("message") or r["__typename"])
        e = r["engagement"]
        return self._status(e), e["id"] if e["isOwnEngagement"] else None

    @staticmethod
    def _status(e):
        s = (e.get("publishingStatus") or {}).get("status")
        return {"published": "ok", "error": "fehler"}.get(s, "unterwegs")

    def nachsehen(self, nr):
        return self._status(self.b.gql("query { engagementById(input: {engagementId: %s, engagementType: comment}) { id publishingStatus { status } } }" % json.dumps(nr))["engagementById"])


class Abgelehnt(RuntimeError):
    """Die Plattform hat eindeutig Nein gesagt, es ist nichts rausgegangen."""


class YouTubeK:
    def __init__(self, sb):
        self.yt = lib.YouTube.aus_supabase(sb, pfad="youtube_krumm.json")

    def lesen(self):
        q = urllib.parse.urlencode({"part": "snippet,replies", "allThreadsRelatedToChannelId": KANAL, "order": "time", "maxResults": 50, "textFormat": "plainText"})
        return json.loads(lib._roh(f"{lib.YT_API}/commentThreads?{q}", kopf=self.yt._kopf(), timeout=60)[2])

    def antworten(self, nr, text):
        try:
            lib._roh(f"{lib.YT_API}/comments?part=snippet", "POST", json.dumps({"snippet": {"parentId": nr, "textOriginal": text}}).encode(),
                     self.yt._kopf({"Content-Type": "application/json"}), 60)
            return "ok", None
        except RuntimeError as e:
            if re.match(r"HTTP 4\d\d", str(e)):
                raise Abgelehnt("YouTube hat die Antwort nicht angenommen") from None
            raise


TEXT = {"ok": "Verschickt", "unterwegs": "Bei Buffer angenommen, wird gerade veröffentlicht", "fehler": "Nicht verschickt, die Plattform hat abgelehnt. Antworte bitte direkt dort."}


def offene_antworten(zeilen, stand, liste, konto):
    """[(Zeile, Kommentar oder None, Text)] noch nicht bearbeitet, älteste zuerst. Nur Zeilen aus Marvins Konto."""
    aus, bekannt = [], {k["k"]: k for k in liste}
    for z in sorted(zeilen, key=lambda z: z["id"]):
        m = MUSTER.match(z.get("text") or "")
        if m and konto and z.get("von") == konto and str(z["id"]) not in stand:
            aus.append((z, m[1], bekannt.get(m[1]), m[2].strip()))
    return aus


def abgehakt(zeilen, konto):
    """{Kommentar: Zeitpunkt} für alles, was Marvin in der App weggeklickt und nicht wieder geöffnet hat."""
    aus = {}
    for z in sorted(zeilen, key=lambda z: z["id"]):
        m = ABGEHAKT.match(z.get("text") or "")
        if m and konto and z.get("von") == konto:
            aus.pop(m[2], None)
            if m[1] == "erledigt":
                aus[m[2]] = z["erstellt"]
    return aus


def senden(offen, stand, merken, sender, jetzt):
    for z, ziel, k, text in offen:
        nr, neu = str(z["id"]), lambda s, t, **x: {"k": ziel, "status": s, "text": t, "antwort": text, "zeit": z["erstellt"], "am": jetzt.isoformat(), **x}
        art, kennung = ziel.split(":", 1)
        halt = ("Schon einmal verschickt, deshalb nicht doppelt." if any(v["k"] == ziel and v["antwort"] == text and v["status"] in ("ok", "unklar", "unterwegs") for v in stand.values()) else
                "Nicht verschickt, sie lag länger als zwei Tage. Schick sie bitte neu." if zeit(z["erstellt"]) < jetzt - dt.timedelta(days=2) else
                "Nicht verschickt, der Kommentar steht nicht mehr in der Liste." if not k else
                f"Nicht verschickt, höchstens {GRENZE[k['pf']]} Zeichen." if len(text) > GRENZE[k["pf"]] else "")
        if halt:
            stand[nr] = neu("fehler", halt); merken(); continue
        if not sender.get(art):
            continue                                                   # Zugang fehlt noch, beim nächsten Lauf wieder versuchen
        stand[nr] = neu("unklar", "Unklar, ob sie rausging. Bitte direkt beim Kommentar nachsehen."); merken()
        try:
            s, eid = sender[art].antworten(kennung, text)
            stand[nr] = neu(s, TEXT[s], eid=eid)
        except Abgelehnt as e:
            stand[nr] = neu("fehler", f"Nicht verschickt: {str(e)[:160]}")
        except Exception as e:  # noqa: BLE001 – z. B. Zeitüberschreitung: bleibt „unklar“, nie doppelt senden
            print("Senden unklar:", type(e).__name__)
        merken()


def nachsehen(stand, buffer, jetzt):
    """Angenommene Antworten: ist sie wirklich draußen? Nach einem Tag ohne Klarheit ehrlich „unklar“."""
    for v in stand.values():
        if v["status"] != "unterwegs":
            continue
        try:
            s = buffer.nachsehen(v["eid"]) if buffer and v.get("eid") else "unterwegs"
        except Exception as e:  # noqa: BLE001
            print("Nachsehen:", type(e).__name__); s = "unterwegs"
        if s == "unterwegs" and zeit(v["am"]) < jetzt - dt.timedelta(days=1):
            v.update(status="unklar", text="Buffer meldet nicht, ob sie draußen ist. Bitte direkt beim Kommentar nachsehen.")
        else:
            v.update(status=s, text=TEXT[s])


def main():
    sb, jetzt = lib.Supabase(), dt.datetime.now(UTC)
    alt = sb.info_lesen("studio_kommentare", {}) or {}
    stand = sb.info_lesen("studio_kommentar_antworten", {}) or {}
    stand = {k: v for k, v in stand.items() if zeit(v["zeit"]) > jetzt - dt.timedelta(days=14)}
    zugang, fehler = {}, {}
    for art, k, text in (("bu", BufferK, "Buffer"), ("yt", YouTubeK, "YouTube")):
        try:
            zugang[art] = k(sb)
        except (Exception, SystemExit) as e:  # noqa: BLE001
            fehler[art] = "Freigabe fehlt noch" if art == "yt" else "nicht erreichbar"; print(text, "Zugang:", type(e).__name__)
    zeilen = sb.holen("haus_auftraege", "select=id,text,erstellt,von&text=like.Kommentar-Antwort%20aus*&order=id.desc&limit=100")
    haken = [z for wort in ("erledigt", "offen") for z in sb.holen("haus_auftraege", f"select=id,text,erstellt,erledigt,von&text=like.Kommentar-Antwort%20{wort}*&order=id.desc&limit=500")]
    konto = sb.info_lesen("studio_konto", {}) or {}
    merken = lambda: sb.info_schreiben("studio_kommentar_antworten", stand)
    offen = offene_antworten(zeilen, stand, alt.get("liste") or [], konto.get("von"))
    senden(offen, stand, merken, zugang, jetzt)
    nachsehen(stand, zugang.get("bu"), jetzt); merken()
    for z, *_ in offen:                                               # abhaken, damit der PC sie nicht als Auftrag liest und die Flutbremse (50 offene) frei bleibt
        if str(z["id"]) in stand:
            lib._anfrage(f"{sb.url}/rest/v1/haus_auftraege?id=eq.{int(z['id'])}", "PATCH", {"erledigt": jetzt.isoformat(), "ergebnis": stand[str(z["id"])]["text"][:200]}, {**sb.kopf, "Prefer": "return=minimal"})
    for z in haken:
        if not z.get("erledigt"):
            lib._anfrage(f"{sb.url}/rest/v1/haus_auftraege?id=eq.{int(z['id'])}", "PATCH", {"erledigt": jetzt.isoformat(), "ergebnis": "vermerkt"}, {**sb.kopf, "Prefer": "return=minimal"})
    weg = abgehakt(haken, konto.get("von"))
    liste, eigene = [], {}
    nachts = 1 <= jetzt.astimezone(ZoneInfo("Europe/Berlin")).hour < 7 and not offen
    for art in ("bu", "yt"):
        bisher = [k for k in alt.get("liste") or [] if k["k"].startswith(art)]
        try:
            if art not in zugang or (art == "bu" and nachts):
                liste += bisher; eigene.update({k: v for k, v in (alt.get("eigene") or {}).items() if k.startswith("youtube") == (art == "yt")}); continue
            roh = zugang[art].lesen()
            neu = yt_liste(roh) if art == "yt" else buffer_liste(roh, sb.info_lesen("metriken", {}) or {}, (sb.info_lesen("studio", {}) or {}).get("folgen") or [], konto.get("eigene") or [])
            for k in neu:
                if not k.pop("nur_eigen"):
                    liste.append(k)
                else:                                                  # nur zählen, damit die App weiß, dass dort nichts Ungelesenes liegt
                    eigene[f"{k['pf']}:{k['folge']}"] = eigene.get(f"{k['pf']}:{k['folge']}", 0) + 1 + len(k.get("antworten") or [])
        except Exception as e:  # noqa: BLE001
            liste += bisher
            fehler[art] = "Buffer-Schlüssel darf noch keine Kommentare lesen" if "INSUFFICIENT_SCOPE" in str(e) else "gerade nicht erreichbar"; print(art, "Lesen:", type(e).__name__)
    ok = {v["k"] for v in stand.values() if v["status"] in ("ok", "unterwegs") and zeit(v["am"]) > jetzt - dt.timedelta(hours=1)}   # die Plattform zeigt sie oft erst später, danach zählt nur sie
    for k in liste:
        k["beantwortet"] = k["beantwortet"] or k["k"] in ok
        k["weg"] = k["k"] in weg and zeit(weg[k["k"]]) >= zeit(k["letzte"])
    liste = sorted(liste, key=lambda k: zeit(k["letzte"]), reverse=True)[:100]
    sb.info_schreiben("studio_kommentare", {"stand": jetzt.isoformat(), "fehler": fehler, "liste": liste, "eigene": eigene})
    print("Kommentare:", len(liste), "Antworten bearbeitet:", len(offen), "Fehler:", sorted(fehler))


if __name__ == "__main__":
    sys.exit(main())
