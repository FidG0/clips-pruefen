"""Notbremse: Marvins Nein aus der Handy-App nimmt eine geplante Folge auch ohne PC raus (GitHub-Aktion alle 30 Minuten).

Nur umkehrbar: YouTube bleibt privat und verliert den Termin, Buffer-Beiträge werden zum Entwurf. Gelöscht oder veröffentlicht wird nie.
Es gilt die neueste Entscheidung je Folge, und nur für die Fassung, die in info.studio_medien steht.
Direkt bei TikTok geplante Folgen sind von hier nicht erreichbar, das sagt der Ergebnistext.
Ergebnis je Nein: info.studio_stopp {Auftrags-Nummer: {fertig, text}}. Log nur Zahlen, Repo ist öffentlich.
  python stopp.py           stoppen
  python stopp.py --probe   nur lesen: findet jede geplante Folge ihre Beiträge? Ergebnis privat in info.studio_stopp_probe
"""
import datetime as dt
import difflib
import json
import re
import sys
import urllib.parse

import lib
from freigaben import entscheidungen

UTC = dt.timezone.utc


def zeit(s):
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def gleich(a, b):
    n = lambda t: re.sub(r"[^a-z0-9äöüß]+", " ", t.lower()).strip()
    return difflib.SequenceMatcher(None, n(a), n(b)).ratio()


def passende(posts, titel, wann):
    """Beiträge zu einer Folge: fast gleiche erste Zeile, oder genau gleicher Termin und ähnliche erste Zeile."""
    aus = []
    for p in posts:
        wie = max(gleich(p["text"].split("\n")[0], t) for t in titel if t)
        if wie >= .9 or (wie >= .5 and p.get("dueAt") and abs((zeit(p["dueAt"]) - wann).total_seconds()) < 90):
            aus.append(p)
    return aus


def offen(entsch, erledigt, plan, medien, jetzt):
    """[(Auftrags-Nummer, Planzeile oder None, Text)] für jedes neueste Nein, das noch nicht fertig ist."""
    aus = []
    for (titel, f), e in entsch.items():
        if e["ja"] or (erledigt.get(str(e["id"])) or {}).get("fertig"):
            continue
        p = next((p for p in plan if p["titel"] == titel), None)
        m = p and (medien.get(p.get("yt")) or medien.get(titel))
        if not p:
            aus.append((e["id"], None, "Steht nicht mehr im Plan, nichts zu stoppen."))
        elif not m or m["f"] != f:
            aus.append((e["id"], None, "Dein Nein galt einer älteren Fassung, die neue ist nicht angefasst."))
        elif zeit(p["zeit"]) <= jetzt:
            aus.append((e["id"], None, "Der Termin war schon vorbei, das macht Claude am PC."))
        else:
            aus.append((e["id"], p, ""))
    return aus


def yt_lesen(yt, vid):
    _, _, roh = lib._roh(f"{lib.YT_API}/videos?part=status,snippet&id={urllib.parse.quote(vid)}", kopf=yt._kopf(), timeout=60)
    v = json.loads(roh).get("items") or []
    return v[0] if v else None


def yt_suchen(yt, p):
    """Kennung zu einer Planzeile ohne Kennung: genau ein eigenes Video mit demselben Termin."""
    st = yt.status(yt.eigene_video_ids(50))
    t = [i for i, s in st.items() if s.get("publishAt") and abs((zeit(s["publishAt"]) - zeit(p["zeit"])).total_seconds()) < 90]
    return t[0] if len(t) == 1 else None


def yt_stoppen(yt, vid):
    v = yt_lesen(yt, vid)
    if not v:
        return "nicht gefunden"
    s = v["status"]
    if s["privacyStatus"] != "private":
        return "schon online"
    if not s.get("publishAt"):
        return "war nicht eingeplant"
    neu = {k: s[k] for k in ("privacyStatus", "embeddable", "license", "publicStatsViewable", "containsSyntheticMedia") if k in s}
    neu["selfDeclaredMadeForKids"] = False                   # „Für Kinder" nie anschalten
    lib._roh(f"{lib.YT_API}/videos?part=status", "PUT", json.dumps({"id": vid, "status": neu}).encode(), yt._kopf({"Content-Type": "application/json"}), 60)
    s = yt_lesen(yt, vid)["status"]
    if s["privacyStatus"] != "private" or s.get("publishAt"):
        raise RuntimeError("YouTube hat den Termin behalten")
    return "gestoppt"


def buffer_posts(b):
    """{plattform: [geplante Beiträge]} über alle verbundenen Kanäle, ohne Entwürfe."""
    aus = {"tiktok": [], "instagram": []}
    for org in b.gql("query { account { organizations { id } } }")["account"]["organizations"]:
        for k in b.gql("query { channels(input: {organizationId: %s}) { id service } }" % json.dumps(org["id"]))["channels"]:
            if k["service"] in aus:
                d = b.gql("query { posts(first: 50, input: {organizationId: %s, filter: {status: [scheduled], channelIds: [%s]}}) { edges { node { id status dueAt text } } } }"
                          % (json.dumps(org["id"]), json.dumps(k["id"])))["posts"]
                aus[k["service"]] += [e["node"] for e in d["edges"] if e["node"]["status"] == "scheduled"]
    return aus


def zum_entwurf(b, post):
    r = b.gql("""mutation($i: EditPostInput!) { editPost(input: $i) { __typename
                 ... on PostActionSuccess { post { id status } } ... on MutationError { message } } }""",
              {"i": {"id": post["id"], "text": post["text"], "saveToDraft": True}})["editPost"]
    if (r.get("post") or {}).get("status") != "draft":
        raise RuntimeError("Buffer hat den Beitrag nicht zum Entwurf gemacht")


def stoppe(p, yt, b, posts):
    """Rückgabe (fertig, Text). Ein Fehler auf einer Plattform hält die anderen nicht auf und wird beim nächsten Lauf wiederholt."""
    aus, fertig, titel = [], True, [p["titel"]]
    try:
        vid = p.get("yt") or yt_suchen(yt, p)
        if vid:
            v = yt_lesen(yt, vid)
            titel.append(v["snippet"]["title"] if v else "")
            aus.append("YouTube: " + yt_stoppen(yt, vid))
        else:
            aus.append("YouTube: nichts Geplantes gefunden, prüft Claude am PC")
    except Exception as e:  # noqa: BLE001
        if str(e).startswith("HTTP 403"):                    # Zugang gehört noch zum alten Kanal, wiederholen hilft nicht
            aus.append("YouTube: unser Zugang darf dort noch nichts ändern, Claude nimmt sie am PC raus"); print("YouTube 403")
        else:
            fertig = False; aus.append("YouTube: hat nicht geklappt, neuer Versuch folgt"); print("YouTube-Fehler", type(e).__name__)
    for pf, name in (("tiktok", "TikTok"), ("instagram", "Instagram")):
        try:
            treffer = passende(posts[pf], titel, zeit(p["zeit"]))
            if len(treffer) > 1:
                aus.append(f"{name}: mehrere Beiträge passen, prüft Claude am PC")
            elif treffer:
                zum_entwurf(b, treffer[0]); aus.append(f"{name}: gestoppt")
            else:
                aus.append(f"{name}: bei Buffer nichts geplant" + (", falls direkt bei TikTok geplant, nimmt Claude sie am PC raus" if pf == "tiktok" else ""))
        except Exception as e:  # noqa: BLE001
            fertig = False; aus.append(f"{name}: hat nicht geklappt, neuer Versuch folgt"); print(name, "Fehler", type(e).__name__)
    return fertig, ". ".join(aus) + "."


def main():
    sb, jetzt = lib.Supabase(), dt.datetime.now(UTC)
    plan = (sb.info_lesen("studio", {}) or {}).get("plan") or []
    if "--probe" in sys.argv:
        yt, posts, aus = lib.YouTube.aus_supabase(sb, pfad="youtube_krumm.json"), buffer_posts(lib.Buffer()), []
        for p in plan:
            if p["stand"] in ("geplant", "teilweise") and zeit(p["zeit"]) > jetzt:
                vid = p.get("yt") or yt_suchen(yt, p)
                v = yt_lesen(yt, vid) if vid else None
                t = [p["titel"], v["snippet"]["title"] if v else ""]
                aus.append({"titel": p["titel"], "zeit": p["zeit"], "yt": v and v["status"].get("publishAt"),
                            **{k: [q["text"].split("\n")[0] + " @" + q["dueAt"] for q in passende(posts[k], t, zeit(p["zeit"]))] for k in posts}})
        sb.info_schreiben("studio_stopp_probe", aus)
        return print("Probe:", len(aus), "Folgen,", sum(len(x) for x in posts.values()), "Beiträge")
    zeilen = sb.holen("haus_auftraege", "select=id,text,erstellt,von&text=like.*aus%20dem%20Studio*&order=id.desc&limit=500")
    stand = sb.info_lesen("studio_stopp", {}) or {}
    liste = offen(entscheidungen(zeilen), stand, plan, sb.info_lesen("studio_medien", {}) or {}, jetzt)
    if any(p for _, p, _ in liste):
        yt, b = lib.YouTube.aus_supabase(sb, pfad="youtube_krumm.json"), lib.Buffer()
        posts = buffer_posts(b)
    for nr, p, text in liste:
        fertig, text = stoppe(p, yt, b, posts) if p else (True, text)
        stand[str(nr)] = {"fertig": fertig, "text": text, "zeit": jetzt.isoformat()}
        sb.info_schreiben("studio_stopp", stand)
    print("Nein bearbeitet:", len(liste))


if __name__ == "__main__":
    main()
