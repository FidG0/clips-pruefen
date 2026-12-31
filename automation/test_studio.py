"""Tests für studio.py. Alle Zahlen und Titel hier sind erfundene Testdaten."""
import datetime as dt
import json
import unittest

import studio as s

UTC = dt.timezone.utc
JETZT = dt.datetime(2027, 3, 10, 12, 0, tzinfo=UTC)
PLAN = """Text davor
## Tabelle
| Tag | Uhr | Thema | Aufbau | Stand |
|---|---|---|---|---|
| 11.03. | 13 | [[Notiz\\|Testfolge Kran]] (Turm, Text) | Papier: Warum | fertig, überall eingeplant (AAAAAAAAAA1) |
| 11.03. | 20:30 | Testfolge Haus (Roblox-Folge 9) | Roblox-Look | fertig, wartet auf sein Ja |
| 12.03. | 16 | Testfolge Tunnel | 3D: Lage | fertig, auf YouTube eingeplant, TikTok folgt |
| 13.03. | 13 | Testfolge Schacht | Papier: Lage | offen |
"""


def video(kennung, titel, tag, aufrufe):
    return {"id": kennung, "titel": titel, "zeit": f"2027-03-{tag:02d}T12:00:00Z", "dauer": 60, "aufrufe": aufrufe, "likes": 1, "kommentare": None}


def metrik(pf, titel, views, **mehr):
    return {"meta": {"plattform": pf, "titel": titel, "gesendet": "2027-03-01T12:00:00Z"},
            "verlauf": {"2027-03-02": {"abgerufen": "2027-03-02T05:00:00Z", "views": 5}, "2027-03-03": {"abgerufen": "2027-03-03T05:00:00Z", "views": views, **mehr}}}


YT = {"follower": 7, "aufrufe": 90, "videos": [video("AAAAAAAAAA0", "Warum kippt der Testturm?", 1, 100), video("AAAAAAAAAA2", "Ganz anderes Thema hier", 2, None)]}


class T(unittest.TestCase):
    def test_plan(self):
        p = s.plan_lesen(PLAN, dt.date(2027, 3, 1))
        self.assertEqual([x["titel"] for x in p], ["Testfolge Kran", "Testfolge Haus", "Testfolge Tunnel", "Testfolge Schacht"])
        self.assertEqual([x["stand"] for x in p], ["geplant", "wartet", "teilweise", "offen"])
        self.assertEqual([x["art"] for x in p], ["papier", "roblox", "3d", "papier"])
        self.assertEqual(p[0]["yt"], "AAAAAAAAAA1")
        self.assertEqual(p[1]["zeit"], "2027-03-11T20:30:00+01:00")

    def test_zusammen(self):
        m = {"a": metrik("instagram", "Warum kippt der Testturm? #x", 40, reach=0, averageTimeWatched=12.5), "b": metrik("tiktok", "Unbekannter Post", 9)}
        tt = {"follower": 3, "likes": 4, "videos": [{"id": "1", "titel": "Warum kippt der Testturm? #bau", "aufrufe": 50}]}
        d = s.bauen(YT, tt, m, s.plan_lesen(PLAN, dt.date(2027, 3, 1)), {}, {}, JETZT)
        f = {x["id"]: x for x in d["folgen"]}["AAAAAAAAAA0"]
        self.assertEqual((f["pf"]["youtube"]["aufrufe"], f["pf"]["tiktok"]["aufrufe"], f["pf"]["instagram"]["aufrufe"]), (100, 50, 40))
        self.assertNotIn("erreicht", f["pf"]["instagram"])            # Reichweite 0 von Buffer ist keine echte Null
        self.assertEqual([x["titel"] for x in d["ohne_folge"]], ["Unbekannter Post"])
        self.assertNotIn("aufrufe", {x["id"]: x for x in d["folgen"]}["AAAAAAAAAA2"]["pf"]["youtube"])   # fehlt, nicht 0

    def test_ausfall_behaelt_alten_stand(self):
        tt = {"follower": 3, "likes": 4, "videos": [{"id": "1", "titel": "Warum kippt der Testturm?", "aufrufe": 50}]}
        alt = s.bauen(YT, tt, {}, s.plan_lesen(PLAN, dt.date(2027, 3, 1)), {}, {}, JETZT)
        d = s.bauen(None, None, {}, [], {}, json.loads(json.dumps(alt)), JETZT + dt.timedelta(days=1))
        f = {x["id"]: x for x in d["folgen"]}["AAAAAAAAAA0"]
        self.assertEqual((f["pf"]["youtube"]["aufrufe"], f["pf"]["tiktok"]["aufrufe"]), (100, 50))
        self.assertEqual(d["konten"]["youtube"]["follower"], 7)
        self.assertIn("youtube", d["fehler"])
        self.assertEqual(len(d["plan"]), 4)
        self.assertEqual([v["tag"] for v in d["verlauf"]][-2:], ["2027-03-10", "2027-03-11"])

    def test_teilantwort_und_leere_quelle(self):
        m = {"a": metrik("instagram", "Warum kippt der Testturm?", 40)}
        alt = json.loads(json.dumps(s.bauen(YT, None, m, [], {}, {}, JETZT)))
        d = s.bauen({**YT, "videos": YT["videos"][1:]}, None, {}, [], {}, alt, JETZT + dt.timedelta(hours=1))
        f = {x["id"]: x for x in d["folgen"]}["AAAAAAAAAA0"]
        self.assertEqual((f["pf"]["youtube"]["aufrufe"], f["pf"]["instagram"]["aufrufe"]), (100, 40))
        self.assertEqual(set(d["fehler"]), {"youtube", "instagram"})
        self.assertEqual(d["verlauf"][-1]["aufrufe"], {})             # Lücke, keine Null

    def test_leerer_buffer_tag(self):
        m = metrik("instagram", "Warum kippt der Testturm?", 40)
        m["verlauf"]["2027-03-04"] = {"abgerufen": "2027-03-04T05:00:00Z", "views": None}
        self.assertEqual(s.buffer_posts({"a": m})[0]["aufrufe"], 40)

    def test_kennung_vor_titel(self):
        yt = {**YT, "videos": [video("AAAAAAAAAA3", "Die lange Testreihe vom Turm, Teil 1", 1, 1), video("AAAAAAAAAA4", "Die lange Testreihe vom Turm, Teil 2", 2, 1)]}
        links = {"AAAAAAAAAA3": {"tiktok": "31"}, "AAAAAAAAAA4": {"tiktok": "42"}}
        tt = {"follower": 1, "likes": 1, "videos": [{"id": "42", "titel": "Die lange Testreihe vom Turm", "aufrufe": 222}, {"id": "31", "titel": "Die lange Testreihe vom Turm", "aufrufe": 111}, {"id": "99", "titel": "Fremd", "aufrufe": 5}]}
        d = s.bauen(yt, tt, {}, [], links, {}, JETZT)
        self.assertEqual({f["id"][-1]: f["pf"]["tiktok"]["aufrufe"] for f in d["folgen"]}, {"3": 111, "4": 222})
        self.assertEqual([p["titel"] for p in d["ohne_folge"]], ["Fremd"])

    def test_ausgeblieben(self):
        plan = s.plan_lesen(PLAN, dt.date(2027, 3, 1))
        d = s.bauen(YT, None, {}, plan, {}, {}, dt.datetime(2027, 3, 11, 13, 0, tzinfo=UTC))
        self.assertEqual([p["stand"] for p in d["plan"]][:2], ["ausgeblieben", "wartet"])

    def test_stand_mit_verneinung(self):
        self.assertEqual([s.stand_von(x) for x in ("fertig, noch nicht online", "fertig, noch nicht eingeplant", "fertig, wartet auf Marvins Ja", "online seit gestern", "wird neu geschnitten, alte Fassung wartet auf sein Ja")],
                         ["fertig", "fertig", "wartet", "online", "neu"])

    def test_freigabe_nur_fuer_die_fassung(self):
        import freigaben
        z = lambda i, x, von="u": {"id": i, "text": x, "erstellt": "2027-03-01T10:00:00Z", "von": von}
        ja, nein = "Freigabe aus dem Studio: Ja für „Testfolge“, ganz angesehene Fassung [%s] darf wie geplant raus.", "Ablehnung aus dem Studio: Nein für „Testfolge“, Fassung [%s] nicht posten."
        e = freigaben.entscheidungen([z(3, nein % ("a" * 12)), z(1, ja % ("a" * 12)), z(2, ja % ("b" * 12)), z(4, ja % ("c" * 12), None), z(5, "Wunsch aus dem Studio zu „Testfolge“: " + ja % ("d" * 12))])
        self.assertEqual({k[1][0]: v["ja"] for k, v in e.items()}, {"a": False, "b": True})

    def test_tiktok_seite(self):
        daten = {"source": {"data": {"/embed/@x": {"userInfo": {"followerCount": 2, "heartCount": 3}, "videoList": [{"id": 5, "desc": "Test", "playCount": 6}]}}}}
        html = f'<script id="__FRONTITY_CONNECT_STATE__" type="application/json">{json.dumps(daten)}</script>'
        self.assertEqual(s.tiktok_lesen(html)["videos"], [{"id": "5", "titel": "Test", "aufrufe": 6}])
        with self.assertRaises(ValueError):
            s.tiktok_lesen("<html>Bitte bestätigen</html>")


class Fragen(unittest.TestCase):
    def test_antwort_gilt_nur_fuer_die_gesehene_fassung(self):
        import fragen as f
        q = f.frage_bauen("test-farbe", "Welche Farbe?", "Testthread", ["Rot", "Blau"], "Blau")
        neu = f.frage_bauen("test-farbe", "Welche Farbe wirklich?", "Testthread", ["Rot", "Blau"])
        z = lambda i, wahl, text, ver=q["ver"], von="k": {"id": i, "von": von, "erstellt": "x", "text": f"Antwort aus dem Studio [test-farbe:{ver}#{wahl}]: {text}"}
        zeilen = [z(1, 0, "Rot"), z(3, 1, "Blau"), z(2, 0, "Rot"), z(9, 0, "Rot", von=None), z(8, 7, "?")]
        self.assertEqual(f.antwort(q, zeilen)["wahl"], "Blau")
        self.assertIsNone(f.antwort(neu, zeilen))
        self.assertIsNone(f.antwort(q, [z(4, "frei", "lieber Grün")])["wahl"])

    def test_frage_wird_geprueft(self):
        import fragen as f
        for falsch in (("Groß", ["Ja"], "", False), ("test-a", [], "", False), ("test-a", ["Ja"], "Nein", False), ("test-a", ["Ja"], "", True)):
            with self.assertRaises(ValueError):
                f.frage_bauen(falsch[0], "?", "T", falsch[1], falsch[2], ansehen=falsch[3])


class Stopp(unittest.TestCase):
    P = {"titel": "Testfolge Kran", "zeit": "2027-03-11T13:00:00+01:00", "yt": "AAAAAAAAAA1"}

    def test_nur_neuestes_nein_zur_gesehenen_fassung(self):
        import stopp as st
        med = {"AAAAAAAAAA1": {"f": "f1"}}
        nein, ja = {"ja": False, "id": 5}, {"ja": True, "id": 5}
        lauf = lambda k, e, erl={}, jetzt=JETZT: [(n, bool(p)) for n, p, _ in st.offen({k: e}, erl, [self.P], med, jetzt)]
        self.assertEqual(lauf(("Testfolge Kran", "f1"), nein), [(5, True)])
        self.assertEqual(lauf(("Testfolge Kran", "f1"), ja), [])
        self.assertEqual(lauf(("Testfolge Kran", "alt"), nein), [(5, False)])
        self.assertEqual(lauf(("Weg", "f1"), nein), [(5, False)])
        self.assertEqual(lauf(("Testfolge Kran", "f1"), nein, {"5": {"fertig": True}}), [])
        self.assertEqual(lauf(("Testfolge Kran", "f1"), nein, jetzt=JETZT + dt.timedelta(days=3)), [(5, False)])

    def test_stoppt_und_wiederholt_bei_fehler(self):
        import json as js
        from unittest import mock
        import stopp as st
        status = {"privacyStatus": "private", "publishAt": "2027-03-11T12:00:00Z", "license": "youtube", "embeddable": True, "uploadStatus": "processed"}
        gesendet = []

        def roh(url, art="GET", daten=None, kopf=None, timeout=0):
            if art == "PUT":
                gesendet.append(js.loads(daten)["status"]); status.pop("publishAt")
            return 200, {}, js.dumps({"items": [{"status": status, "snippet": {"title": "Der Kran, der nie umfällt"}}]}).encode()
        post = lambda i, text, t: {"id": i, "text": text, "dueAt": t}
        posts = {"tiktok": [post("t1", "Der Kran, der nie umfällt\nText", "2027-03-11T12:00:00.000Z"), post("t2", "Ein Tunnel", "2027-03-11T12:00:00.000Z")], "instagram": []}
        b = mock.Mock(); b.gql.return_value = {"editPost": {"post": {"id": "t1", "status": "draft"}}}
        with mock.patch.object(st.lib, "_roh", roh):
            fertig, text = st.stoppe(self.P, mock.Mock(), b, posts)
            self.assertTrue(fertig); self.assertIn("YouTube: gestoppt. TikTok: gestoppt. Instagram: bei Buffer nichts", text)
            self.assertEqual(gesendet, [{"privacyStatus": "private", "license": "youtube", "embeddable": True, "selfDeclaredMadeForKids": False}])
            self.assertEqual(b.gql.call_args[0][1]["i"], {"id": "t1", "text": posts["tiktok"][0]["text"], "saveToDraft": True})
            b.gql.return_value = {"editPost": {"message": "geht nicht"}}
            self.assertFalse(st.stoppe(self.P, mock.Mock(), b, posts)[0])
        with mock.patch.object(st.lib, "_roh", side_effect=RuntimeError("HTTP 403 bei x")):
            fertig, text = st.stoppe(self.P, mock.Mock(), b, {"tiktok": [], "instagram": []})
            self.assertTrue(fertig); self.assertIn("Claude nimmt sie am PC raus", text)


class Kommentare(unittest.TestCase):
    Z = "2027-03-10T11:00:00Z"

    def test_listen(self):
        import kommentare as k
        c = lambda i, text, wer, eltern=None, eigen=False: {"id": i, "status": "unreplied", "text": text, "publishedAt": self.Z, "createdAt": self.Z, "publicUrl": "https://example.com/" + i, "isOwnEngagement": eigen, "parentId": eltern, "serviceType": "tiktok", "author": {"name": wer, "username": wer}, "postId": "p1", "isHidden": False, "isDeleted": False}
        l = k.buffer_liste([c("a", "Super", "Testperson"), c("b", "Danke", "wir", "a", True), c("c", "Und?", "Zweite")], {"p1": {"meta": {"titel": "Testfolge Kran!\nText"}}}, [{"id": "AAAAAAAAAA1", "titel": "Testfolge Kran", "zeit": self.Z}])
        self.assertEqual([(x["k"], x["folge"], x["beantwortet"], len(x["antworten"])) for x in l], [("bu:a", "AAAAAAAAAA1", True, 1), ("bu:c", "AAAAAAAAAA1", False, 0)])
        s = lambda wer, text: {"authorDisplayName": wer, "authorChannelId": {"value": wer}, "textDisplay": text, "publishedAt": self.Z}
        fa = lambda i, wer, *ant: {"snippet": {"videoId": "v", "topLevelComment": {"id": i, "snippet": s(wer, "Hallo")}}, "replies": {"comments": [{"snippet": {**s(w, "x"), "publishedAt": f"2027-03-1{n}T11:00:00Z"}} for n, w in enumerate(ant)]}}
        y = k.yt_liste({"items": [fa("x", "Test", k.KANAL), fa("y", k.KANAL), fa("z", "Test", k.KANAL, "Test"), fa("w", k.KANAL, "Test")]})
        self.assertEqual([(x["k"], x["beantwortet"]) for x in y], [("yt:x", True), ("yt:y", False), ("yt:z", False), ("yt:w", False)])    # wer nachfragt, ist wieder offen

        self.assertEqual([x["k"] for x in y if x["nur_eigen"]], ["yt:y"])

    def test_direkt_getippte_eigene_antworten(self):
        import kommentare as k
        c = lambda i, wer, h, text="x", eltern=None: {"id": i, "status": "unreplied", "text": text, "publishedAt": f"2027-03-10T{h}:00:00Z", "publicUrl": "https://example.com/reel/ABC/c/" + i, "isOwnEngagement": False, "parentId": eltern, "serviceType": "instagram", "author": {"name": None, "username": wer}, "postId": "p", "postPublishedAt": "2027-03-10T08:00:04Z"}
        l = k.buffer_liste([c("a", "eins", "10"), c("b", "zwei", "11", eltern="a"), c("c", "krummgebaut", "12", "@eins Danke", "a"), c("d", "drei", "10"), c("e", "krummgebaut", "11", "Danke", "d"), c("f", "drei", "12", "Und?", "d"), c("g", "krummgebaut", "13", "Eigener Hinweis")], {}, [{"id": "AAAAAAAAAA1", "titel": "Testfolge", "zeit": "2027-03-10T08:00:00Z", "pf": {}}])
        self.assertEqual([(x["k"][-1], x["beantwortet"]) for x in l if not x["nur_eigen"]], [("a", True), ("b", False), ("d", True), ("f", False)])
        self.assertEqual([x["k"][-1] for x in l if x["nur_eigen"]], ["g"])
        self.assertEqual({x["folge"] for x in l}, {"AAAAAAAAAA1"})                                                # über den Sendetermin, die Zahlen kommen erst morgens

    def test_erledigt_und_wieder_offen(self):
        import kommentare as k
        z = lambda i, text, von="u1": {"id": i, "text": text, "von": von, "erstellt": f"2027-03-10T10:0{i}:00Z"}
        l = [z(1, "Kommentar-Antwort erledigt [yt:a]"), z(2, "Kommentar-Antwort erledigt [bu:b]"), z(3, "Kommentar-Antwort offen [yt:a]"), z(4, "Kommentar-Antwort erledigt [yt:c]", "u2")]
        self.assertEqual(k.abgehakt(l, "u1"), {"bu:b": "2027-03-10T10:02:00Z"})
        self.assertEqual(k.abgehakt(l, None), {})
        self.assertEqual(k.offene_antworten(l, {}, [], "u1"), [])                                                   # wird nie als Antwort verschickt
        n = {"id": "a", "status": "unreplied", "text": "", "publishedAt": "2027-03-10T10:00:00Z", "publicUrl": "", "isOwnEngagement": False, "parentId": None, "serviceType": "tiktok", "author": {"name": None, "username": "Zweitkonto"}, "postId": "p"}
        self.assertEqual([k.buffer_liste([n], {}, [], x)[0]["nur_eigen"] for x in ([], ["zweitkonto"])], [False, True])

    def test_antwort_geht_hoechstens_einmal_raus(self):
        import kommentare as k
        liste = [{"k": "bu:a", "pf": "tiktok", "beantwortet": False}, {"k": "yt:x", "pf": "youtube", "beantwortet": False}]
        z = lambda i, ziel, text="Danke dir!", von="marvin", wann=None: {"id": i, "von": von, "erstellt": wann or JETZT.isoformat(), "text": f"Kommentar-Antwort aus dem Studio [{ziel}]: {text}"}
        raus, stand = [], {}

        class Sender:
            fehler = None

            def antworten(self, nr, text):
                raus.append((nr, text))
                if self.fehler:
                    raise self.fehler
                return "unterwegs", "e1"

            def nachsehen(self, eid):
                return "ok"
        s = Sender()
        lauf = lambda zeilen, sender: k.senden(k.offene_antworten(zeilen, stand, liste, "marvin"), stand, lambda: None, sender, JETZT)
        zeilen = [z(1, "bu:a"), z(2, "bu:a", von="fremd"), z(7, "bu:a"), z(8, "bu:a", "Alt", wann=self.Z.replace("2027", "2020")), z(3, "bu:fremd"), z(4, "bu:a", "x" * 151), z(5, "yt:x")]
        lauf(zeilen, {"bu": s}); lauf(zeilen, {"bu": s})
        self.assertEqual(raus, [("a", "Danke dir!")])
        self.assertEqual({i: v["status"] for i, v in stand.items()}, {"1": "unterwegs", "7": "fehler", "8": "fehler", "3": "fehler", "4": "fehler"})      # 5 wartet auf den YouTube-Zugang
        k.nachsehen(stand, s, JETZT); self.assertEqual(stand["1"]["status"], "ok")
        self.assertEqual(k.offene_antworten(zeilen, {}, liste, None), [])                                          # ohne hinterlegtes Konto geht nichts raus
        s.fehler = TimeoutError(); lauf(zeilen, {"yt": s}); lauf(zeilen, {"yt": s})
        self.assertEqual((stand["5"]["status"], len(raus)), ("unklar", 2))
        s.fehler = k.Abgelehnt("Limit"); lauf([z(6, "bu:a", "Neu")], {"bu": s})
        self.assertEqual(stand["6"]["status"], "fehler")


if __name__ == "__main__":
    unittest.main()
