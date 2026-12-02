"""Gemeinsame Helfer: Supabase (REST + Storage), Buffer (GraphQL), Slots, Captions.

Nur Standardbibliothek, damit es ohne Installation in GitHub Actions und auf dem PC läuft.
Geheimnisse kommen NUR aus Umgebungsvariablen:
  SUPABASE_URL, SUPABASE_SECRET   (Secret-Key, umgeht Zeilenschutz)
  BUFFER_API_KEY                  (persönlicher Key, Buffer > Settings > API)
  BUFFER_LIVE=ja                  (sonst Probelauf: es wird nichts an Buffer geschickt)
"""
import datetime as dt
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

HIER = Path(__file__).resolve().parent
CONFIG = json.loads((HIER / "config.json").read_text(encoding="utf-8"))
BUFFER_URL = "https://api.buffer.com"


def env(name, pflicht=True):
    wert = os.environ.get(name, "").strip()
    if pflicht and not wert:
        raise SystemExit(f"{name} fehlt (als Secret/Umgebungsvariable setzen).")
    return wert


def live():
    return os.environ.get("BUFFER_LIVE", "").strip().lower() == "ja"


# ---------------------------------------------------------------- HTTP
def _anfrage(url, methode="GET", daten=None, kopf=None, timeout=60):
    body = None if daten is None else json.dumps(daten).encode()
    req = urllib.request.Request(url, data=body, method=methode, headers={"Content-Type": "application/json", **(kopf or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            text = r.read().decode() or "null"
            return json.loads(text)
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{methode} {url.split('?')[0]} -> HTTP {e.code}: {e.read().decode()[:400]}") from None


# ---------------------------------------------------------------- Supabase
SUPABASE_URL_STANDARD = "https://ycmecdixsdfhcspqeinw.supabase.co"  # öffentlich, steht auch in index.html
SECRET_DATEI_PC = Path(r"C:\Users\MalcherMarvin\Documents\Clips-Pipeline\cloud\supabase_secret.txt")


class Supabase:
    def __init__(self):
        self.url = (env("SUPABASE_URL", pflicht=False) or SUPABASE_URL_STANDARD).rstrip("/")
        self.key = env("SUPABASE_SECRET", pflicht=False)
        if not self.key:  # auf dem PC: Key liegt nur lokal, zuerst im DPAPI-Tresor (25.11.), sonst Klartext
            try:
                import sys
                sys.path.insert(0, str(SECRET_DATEI_PC.parents[1]))
                import geheim
                self.key = (geheim.lies_text("cloud/supabase_secret.txt") or "").strip() or None
            except Exception:  # noqa: BLE001
                self.key = None
            if not self.key and SECRET_DATEI_PC.exists():
                self.key = SECRET_DATEI_PC.read_text(encoding="utf-8").strip()
        if not self.key:
            raise SystemExit("SUPABASE_SECRET fehlt.")
        self.kopf = {"apikey": self.key}

    def holen(self, tabelle, query):
        return _anfrage(f"{self.url}/rest/v1/{tabelle}?{query}", kopf=self.kopf)

    def info_lesen(self, schluessel, standard=None):
        q = urllib.parse.urlencode({"select": "wert", "schluessel": f"eq.{schluessel}"})
        zeilen = self.holen("info", q)
        return zeilen[0]["wert"] if zeilen else standard

    def info_schreiben(self, schluessel, wert):
        _anfrage(f"{self.url}/rest/v1/info?on_conflict=schluessel", "POST", {"schluessel": schluessel, "wert": wert},
                 {**self.kopf, "Prefer": "resolution=merge-duplicates,return=minimal"})

    def kopieren(self, bucket, quelle, ziel):
        """27.11.: Datei im selben Bucket kopieren (Storage copy). Für eingefrorene Fassungen freigegebener Clips."""
        return _anfrage(f"{self.url}/storage/v1/object/copy", "POST",
                        {"bucketId": bucket, "sourceKey": quelle, "destinationKey": ziel}, self.kopf)

    def sha24(self, bucket, pfad):
        """02.12. Codex P1: Inhalts-Kennung (sha256, erste 24 Zeichen) einer Datei im Storage, wie entscheid.fassung_id."""
        import hashlib
        h = hashlib.sha256()
        with urllib.request.urlopen(self.signierter_link(bucket, pfad, 300), timeout=120) as r:
            for block in iter(lambda: r.read(1 << 20), b""):
                h.update(block)
        return h.hexdigest()[:24]

    def signierter_link(self, bucket, pfad, sekunden):
        pfad_q = urllib.parse.quote(pfad)
        r = _anfrage(f"{self.url}/storage/v1/object/sign/{bucket}/{pfad_q}", "POST", {"expiresIn": int(sekunden)}, self.kopf)
        signiert = r.get("signedURL") or r.get("signedUrl")
        if not signiert:
            raise RuntimeError(f"Kein signierter Link für {pfad}: {r}")
        return signiert if signiert.startswith("http") else f"{self.url}/storage/v1{signiert}"


# ---------------------------------------------------------------- Buffer
class Buffer:
    def __init__(self):
        self.key = env("BUFFER_API_KEY")

    def gql(self, query, variablen=None):
        r = _anfrage(BUFFER_URL, "POST", {"query": query, "variables": variablen or {}},
                     {"Authorization": f"Bearer {self.key}"})
        if r.get("errors"):
            raise RuntimeError(f"Buffer-Fehler: {r['errors']}")
        return r["data"]

    def kanaele(self, name):
        """Liefert (organizationId, {plattform: channel}) für alle Kanäle, deren Name `name` enthält."""
        orgs = self.gql("query { account { organizations { id name } } }")["account"]["organizations"]
        for org in orgs:
            # IDs werden direkt eingesetzt, damit wir keine Scalar-Typnamen raten müssen.
            alle = self.gql(
                "query { channels(input: {organizationId: %s}) { id name displayName service } }" % json.dumps(org["id"])
            )["channels"]
            treffer = {k["service"].lower(): k for k in alle
                       if name.lower() in (k["name"] + " " + (k.get("displayName") or "")).lower()}
            if treffer:
                return org["id"], treffer
        raise RuntimeError(f"Keine Buffer-Kanäle mit '{name}' gefunden.")

    def kanal(self, name, service="tiktok"):
        org, k = self.kanaele(name)
        if service not in k:
            raise RuntimeError(f"Kein {service}-Kanal '{name}' in Buffer.")
        return org, k[service]

    def post_planen(self, kanal_id, text, video_url, faellig_utc, metadata=None):
        q = """mutation($i: CreatePostInput!) { createPost(input: $i) {
                 ... on PostActionSuccess { post { id dueAt } }
                 ... on MutationError { message } } }"""
        eingabe = {"channelId": kanal_id, "text": text, "schedulingType": "automatic", "mode": "customScheduled",
                   "dueAt": faellig_utc.strftime("%Y-%m-%dT%H:%M:%S.000Z"), "needsApproval": False,
                   "assets": [{"video": {"url": video_url}}]}
        if metadata:
            eingabe["metadata"] = metadata
        r = self.gql(q, {"i": eingabe})["createPost"]
        if "post" not in r:
            raise RuntimeError(f"Buffer lehnt ab: {r.get('message')}")
        return r["post"]

    def post_bearbeiten(self, post_id, text, metadata=None):
        """25.11.: nur Text und Metadaten (Titel) eines geplanten Posts ändern (editPost). Video und Uhrzeit bleiben,
        weil assets und dueAt weggelassen werden (laut Buffer-Doku: weglassen = unverändert)."""
        q = """mutation($i: EditPostInput!) { editPost(input: $i) { __typename
                 ... on PostActionSuccess { post { id dueAt } } ... on MutationError { message } } }"""
        eingabe = {"id": post_id, "text": text}
        if metadata:
            eingabe["metadata"] = metadata
        r = self.gql(q, {"i": eingabe})["editPost"]
        if "post" not in r:
            raise RuntimeError(f"Buffer ändert nicht: {r.get('message') or r.get('__typename')}")
        return r["post"]

    def post_loeschen(self, post_id):
        """25.11.: geplanten Post in Buffer löschen (deletePost). Veröffentlichte Posts löscht Buffer nicht auf der Plattform."""
        q = """mutation($i: DeletePostInput!) { deletePost(input: $i) { __typename
                 ... on DeletePostSuccess { id } ... on VoidMutationError { message } } }"""
        r = self.gql(q, {"i": {"id": post_id}})["deletePost"]
        if r.get("__typename") != "DeletePostSuccess":
            raise RuntimeError(f"Buffer löscht nicht: {r.get('message') or r}")
        return r.get("id")

    def post_ids(self, org_id, kanal_ids, status, max_seiten=4):
        """25.11.: IDs aller Posts mit diesen Status (z. B. scheduled, sending, sent, error) in den Kanälen."""
        q = """query($a: String) {
                 posts(first: 50, after: $a, input: {organizationId: %s, filter: {status: %s, channelIds: %s}}) {
                   edges { node { id } } pageInfo { endCursor hasNextPage } } }""" % (
            json.dumps(org_id), "[" + ", ".join(status) + "]", json.dumps(list(kanal_ids)))
        ids, nach = set(), None
        for _ in range(max_seiten):
            d = self.gql(q, {"a": nach})["posts"]
            ids |= {e["node"]["id"] for e in d["edges"]}
            if not d["pageInfo"]["hasNextPage"]:
                break
            nach = d["pageInfo"]["endCursor"]
        return ids

    def offene_posts(self, org_id, kanal_ids, max_seiten=4):
        """27.11.: alle noch nicht gesendeten Posts (auch die von Hand in Buffer geplanten) mit Text, Zeit und Kanal."""
        q = """query($a: String) {
                 posts(first: 50, after: $a, input: {organizationId: %s, filter: {status: [scheduled, sending, needs_approval, draft], channelIds: %s}}) {
                   edges { node { id text dueAt channelId } } pageInfo { endCursor hasNextPage } } }""" % (
            json.dumps(org_id), json.dumps(list(kanal_ids)))
        posts, nach = [], None
        for _ in range(max_seiten):
            d = self.gql(q, {"a": nach})["posts"]
            posts += [e["node"] for e in d["edges"]]
            if not d["pageInfo"]["hasNextPage"]:
                break
            nach = d["pageInfo"]["endCursor"]
        return posts

    def gesendete_posts(self, org_id, kanal_ids, max_seiten=10):
        q = """query($a: String) {
                 posts(first: 50, after: $a, input: {organizationId: %s, filter: {status: [sent], channelIds: %s}}) {
                   edges { node { id text dueAt channelId metrics { type name value unit } metricsUpdatedAt } }
                   pageInfo { endCursor hasNextPage } } }""" % (json.dumps(org_id), json.dumps(list(kanal_ids) if isinstance(kanal_ids, (list, tuple, set)) else [kanal_ids]))
        posts, nach = [], None
        for _ in range(max_seiten):
            d = self.gql(q, {"a": nach})["posts"]
            posts += [e["node"] for e in d["edges"]]
            if not d["pageInfo"]["hasNextPage"]:
                break
            nach = d["pageInfo"]["endCursor"]
        return posts


# ---------------------------------------------------------------- Slots
def tagesgrenze(plattform, cfg=CONFIG):
    """25.11.: Buffer plant bei YouTube nur 2 Posts pro Tag („maximum number of posts YouTube allows in a day (2)“)."""
    return cfg.get("plattformen", {}).get(plattform or "", {}).get("max_posts_pro_tag", cfg["max_posts_pro_tag"])


def naechster_slot(belegt_utc, jetzt_utc=None, cfg=CONFIG, plattform=None, ab_utc=None, streamer=None, geplant=None):
    """Nächster freier Slot (Slots aus config.json ohne Bonus-Slots, Berlin), der mind. X Min in der Zukunft liegt.

    belegt_utc: Menge von ISO-Strings (UTC) bereits geplanter Posts.
    streamer + geplant (28.11., P07): nie derselbe Streamer zweimal hintereinander auf einer Plattform. Der Slot wird
    übersprungen, wenn der Post direkt davor oder danach denselben Streamer hat. Findet sich so in 14 Tagen kein Slot
    (z. B. nur Clips eines Streamers), gilt wieder der nächste freie Slot.
    """
    if streamer and geplant is not None:
        try:
            return _slot_suchen(belegt_utc, jetzt_utc, cfg, plattform, ab_utc, tage=14,
                                passt=lambda s: not nachbar_gleicher_streamer(s, streamer, geplant, plattform, cfg))
        except RuntimeError:
            pass
    return _slot_suchen(belegt_utc, jetzt_utc, cfg, plattform, ab_utc)


AKTIV_IM_KALENDER = ("geplant", "gesendet", "probelauf")


def nachbar_gleicher_streamer(slot_utc, streamer, geplant, plattform=None, cfg=CONFIG):
    """True, wenn im Slot direkt davor oder direkt danach (Slot-Raster, auch über Mitternacht) auf derselben Plattform
    ein Post desselben Streamers liegt. Ein leerer Nachbar-Slot zählt nicht."""
    streamer = {str(s).lower() for s in streamer or []}
    if not streamer:
        return False
    tz = ZoneInfo(cfg["zeitzone"])
    lokal = slot_utc.astimezone(tz)
    raster = []
    for d in (-1, 0, 1):
        tag = (lokal + dt.timedelta(days=d)).date()
        for s in cfg["slots"]:
            if s in cfg.get("bonus_slots", []):
                continue
            h, m = map(int, s.split(":"))
            raster.append(dt.datetime(tag.year, tag.month, tag.day, h, m, tzinfo=tz))
    raster.sort()
    if lokal not in raster:
        return False
    i = raster.index(lokal)
    nachbarn = {raster[j].astimezone(dt.timezone.utc) for j in (i - 1, i + 1) if 0 <= j < len(raster)}
    for g in geplant or []:
        if g.get("plattform", "tiktok") != (plattform or "tiktok") or g.get("status") not in AKTIV_IM_KALENDER:
            continue
        if _utc(g.get("slot_utc")) in nachbarn and streamer & streamer_von(g, cfg):
            return True
    return False


def ist_frisch(karte, jetzt_utc=None, cfg=CONFIG):
    """28.11. (P07, Frische zuerst): Moment jünger als frische_stunden (Standard 24). moment_zeit = Unix-Zeit des Moments,
    vom PC in karten.checks.moment_zeit (oder Feld moment_zeit). Ohne Wert: nicht frisch."""
    if not cfg.get("frische_zuerst", True):
        return False
    m = (karte or {}).get("moment_zeit")
    if m is None:
        m = ((karte or {}).get("checks") or {}).get("moment_zeit")
    try:
        m = float(m)
    except (TypeError, ValueError):
        return False
    jetzt = jetzt_utc or dt.datetime.now(dt.timezone.utc)
    return 0 <= jetzt.timestamp() - m < float(cfg.get("frische_stunden", 24)) * 3600


def frisch_vorziehen(geplant, plattform, jetzt_utc=None, cfg=CONFIG, ab_utc=None):
    """Frische Freigabe bekommt den frühesten Slot, den gerade ein älterer Vorrat-Eintrag hält (noch nicht bei Buffer,
    kein Wunsch-Slot, nicht selbst frisch). Diese Vorrat-Einträge rücken je einen freien Slot nach hinten, mit Hinweis.
    Posts bei Buffer, Wunsch-Slots und fremde Posts werden nie verschoben. Rückgabe (slot_utc oder None, Protokoll)."""
    jetzt = jetzt_utc or dt.datetime.now(dt.timezone.utc)
    tz = ZoneInfo(cfg["zeitzone"])
    frueh = max(jetzt + dt.timedelta(minutes=cfg["mindest_vorlauf_minuten"]), ab_utc or jetzt)
    alt = sorted([g for g in geplant if g.get("vorrat") and g.get("status") == "geplant" and not g.get("wunsch")
                  and not g.get("frisch") and g.get("plattform", "tiktok") == plattform
                  and _utc(g.get("slot_utc")) and _utc(g["slot_utc"]) >= frueh], key=lambda g: g["slot_utc"])
    if not alt:
        return None, []
    slot = _utc(alt[0]["slot_utc"])
    protokoll = []
    rest = [g for g in geplant if all(g is not a for a in alt)]
    belegt = {x["slot_utc"] for x in rest if x.get("plattform", "tiktok") == plattform and x.get("status") in AKTIV_IM_KALENDER
              and x.get("slot_utc")} | {slot.isoformat()}
    for g in alt:   # in Slot-Reihenfolge je den nächsten freien Slot ab dem bisherigen
        vorher = g.get("slot_lokal")
        neu = naechster_slot(belegt, jetzt, cfg, plattform=plattform, ab_utc=_utc(g["slot_utc"]))
        belegt.add(neu.isoformat())
        lokal = neu.astimezone(tz)
        g.update(slot_utc=neu.isoformat(), slot=lokal.strftime("%H:%M"), slot_lokal=lokal.strftime("%a %d.%m. %H:%M"),
                 hinweis=f"rückt nach ({vorher} -> {lokal.strftime('%a %d.%m. %H:%M')}), weil ein frischer Clip Vorrang hat.")
        protokoll.append(f"rückt nach {plattform} {vorher} -> {g['slot_lokal']}  {g.get('titel')}")
    return slot, protokoll


def _slot_suchen(belegt_utc, jetzt_utc=None, cfg=CONFIG, plattform=None, ab_utc=None, tage=60, passt=None):
    tz = ZoneInfo(cfg["zeitzone"])
    jetzt = (jetzt_utc or dt.datetime.now(dt.timezone.utc)).astimezone(tz)
    frueh = jetzt + dt.timedelta(minutes=cfg["mindest_vorlauf_minuten"])
    if ab_utc is not None and ab_utc.astimezone(tz) > frueh:   # 25.11.: versetzt posten (Reels/Shorts nach TikTok)
        frueh = ab_utc.astimezone(tz)
    belegt = {dt.datetime.fromisoformat(b.replace("Z", "+00:00")).astimezone(tz) for b in belegt_utc}
    for tag in range(0, tage):
        datum = (frueh + dt.timedelta(days=tag)).date()
        pro_tag = sum(1 for b in belegt if b.date() == datum)
        for s in cfg["slots"]:
            if s in cfg.get("bonus_slots", []):   # Bonus-Slot nur, wenn Marvin ihn ausdrücklich wählt
                continue
            if pro_tag >= tagesgrenze(plattform, cfg):
                break
            h, m = map(int, s.split(":"))
            kandidat = dt.datetime(datum.year, datum.month, datum.day, h, m, tzinfo=tz)
            if kandidat >= frueh and kandidat not in belegt and (passt is None or passt(kandidat.astimezone(dt.timezone.utc))):
                return kandidat.astimezone(dt.timezone.utc)
    raise RuntimeError(f"Kein freier Slot in den nächsten {tage} Tagen.")


# Wunsch-Slots (25.11., Kalender in der Zentrale): steht im Kommentar der Freigabe hinter dem Marker, z. B.
# "[posten] slot:tiktok=2026-11-26T15:00:00+00:00 slot:youtube=2026-11-26T15:00:00+00:00". Ohne slot:-Teil gilt
# wie bisher "nächster freier Slot auf allen aktiven Plattformen" (Handyseite unverändert).
_WUNSCH = re.compile(r"slot:([a-z]+)=(\S+)")


def wunsch_slots(kommentar):
    """{plattform: slot_utc (datetime)} aus dem Kommentar. Kaputte Einträge werden ignoriert."""
    aus = {}
    for p, wert in _WUNSCH.findall(str(kommentar or "")):
        if wert == "sofort":   # 25.11.: Bonus-Clip jetzt posten (siehe sofort_slot)
            aus[p] = "sofort"
            continue
        try:
            t = dt.datetime.fromisoformat(wert.replace("Z", "+00:00"))
        except ValueError:
            continue
        if t.tzinfo is not None:
            aus[p] = t.astimezone(dt.timezone.utc)
    return aus


def wunsch_kommentar(slots, cfg=CONFIG):
    """Gegenstück zu wunsch_slots: {plattform: slot_utc} -> Kommentar mit Marker."""
    teile = [cfg["marker"]] + [f"slot:{p}={t if t == 'sofort' else t.astimezone(dt.timezone.utc).isoformat()}" for p, t in sorted(slots.items())]
    return " ".join(teile)


def slot_aus_lokal(text, cfg=CONFIG):
    """'2026-11-26T16:00' (Berliner Zeit, wie im Kalender) -> UTC-datetime."""
    t = dt.datetime.fromisoformat(str(text)[:16])
    return t.replace(tzinfo=ZoneInfo(cfg["zeitzone"])).astimezone(dt.timezone.utc)


def ist_bonus(slot_utc, cfg=CONFIG):
    return slot_utc.astimezone(ZoneInfo(cfg["zeitzone"])).strftime("%H:%M") in cfg.get("bonus_slots", [])


def sofort_slot(geplant, plattform, jetzt_utc=None, cfg=CONFIG):
    """Bonus-Clip jetzt: (slot_utc, None). 25.11. abends (Marvin): Bonus geht IMMER sofort raus. Abstand und „ein Bonus
    pro Tag“ sind keine Sperre mehr, nur noch Warnungen (sofort_warnungen). Rückgabe bleibt (t, grund) für alte Aufrufer."""
    if not cfg.get("bonus_sofort_an", False):   # 28.11. (Marvin): 4 Clips am Tag, kein Bonus. „Bonus jetzt“ ist abgeschaltet.
        return None, "„Bonus jetzt“ ist abgeschaltet (4 Clips am Tag, Marvin 28.11.), nächster freier Slot genommen."
    jetzt = jetzt_utc or dt.datetime.now(dt.timezone.utc)
    return (jetzt + dt.timedelta(minutes=cfg.get("sofort_vorlauf_minuten", 5))).replace(second=0, microsecond=0), None


def sofort_warnungen(geplant, plattform, jetzt_utc=None, cfg=CONFIG):
    """Hinweise für den Bestätigungsdialog, nie eine Sperre. Grund: viele Posts kurz hintereinander teilen sich die
    Reichweite und können bei TikTok und Instagram wie Spam wirken (Plattform drosselt). Marvin entscheidet."""
    tz = ZoneInfo(cfg["zeitzone"])
    t, grund = sofort_slot(geplant, plattform, jetzt_utc, cfg)
    if t is None:
        return [grund]
    tag = t.astimezone(tz).date()
    heute = []
    for g in geplant:
        if g.get("plattform", "tiktok") != plattform or g.get("status") not in ("geplant", "gesendet"):
            continue
        try:
            s = dt.datetime.fromisoformat(g["slot_utc"].replace("Z", "+00:00"))
        except (KeyError, ValueError):
            continue
        if s.astimezone(tz).date() == tag:
            heute.append((s, g))
    aus = []
    abstand = cfg.get("sofort_warnung_abstand_minuten", 60)
    nah = sorted(s for s, _ in heute if abs((s - t).total_seconds()) < abstand * 60)
    if nah:
        aus.append(f"Nur {int(abs((nah[0] - t).total_seconds()) // 60)} Min Abstand zum Post um {nah[0].astimezone(tz).strftime('%H:%M')}. "
                   "Kurz hintereinander teilen sich die Posts die Reichweite.")
    if any(g.get("bonus") or ist_bonus(s, cfg) for s, g in heute):
        aus.append("Heute gibt es schon einen Bonus-Clip.")
    if len(heute) >= tagesgrenze(plattform, cfg):
        aus.append(f"Heute sind schon {len(heute)} Posts auf {plattform} geplant oder gesendet (sonst max. {tagesgrenze(plattform, cfg)})."
                   + (" Buffer lehnt bei YouTube mehr als 2 pro Tag ab." if plattform == "youtube" else ""))
    return aus


def buffer_voll(geplant, plattform, jetzt_utc=None, cfg=CONFIG):
    """Grund oder None. Buffer Free erlaubt nur N geplante (noch nicht gesendete) Posts je Kanal gleichzeitig."""
    grenze = cfg.get("buffer_max_geplant")
    if not grenze:
        return None
    jetzt = jetzt_utc or dt.datetime.now(dt.timezone.utc)
    offen = 0
    for g in geplant:
        if g.get("plattform", "tiktok") != plattform or g.get("status") != "geplant" or g.get("weg") == "direkt" or g.get("vorrat"):
            continue   # 27.11.: Vorrat-Einträge liegen nur bei uns, nicht in Buffer
        try:
            if dt.datetime.fromisoformat(g["slot_utc"].replace("Z", "+00:00")) > jetzt:
                offen += 1
        except (KeyError, ValueError):
            pass
    if offen >= grenze:
        return f"Buffer Free: schon {offen} von {grenze} Posts auf {plattform} geplant. Wird nach dem nächsten gesendeten Post neu versucht."
    return None



# ---------------------------------------------------------------- Vorrat (27.11., Rolling Window für Buffer Free)
# Buffer Free hält höchstens 10 geplante Posts je Kanal, gesendete geben den Platz sofort wieder frei
# (buffer.com/pricing: "10 scheduled posts per channel - refill anytime"). Darum bekommt jede Freigabe ihren Slot sofort
# (Kalender für 7 Tage voll), liegt aber als Vorrat-Eintrag bei uns (status "geplant", vorrat True, keine buffer_id).
# Jeder Lauf (alle 15 Min) schiebt die Vorrat-Einträge mit den frühesten Slots nach, bis Buffer wieder 10 hat.

def buffer_frei(geplant, plattform, jetzt_utc=None, cfg=CONFIG):
    """Wie viele Posts Buffer auf diesem Kanal gerade noch annimmt (ohne Grenze: 999)."""
    grenze = cfg.get("buffer_max_geplant")
    if not grenze:
        return 999
    jetzt = jetzt_utc or dt.datetime.now(dt.timezone.utc)
    offen = 0
    for g in geplant:
        if g.get("plattform", "tiktok") != plattform or g.get("status") != "geplant" or g.get("weg") == "direkt" or g.get("vorrat"):
            continue
        try:
            if dt.datetime.fromisoformat(g["slot_utc"].replace("Z", "+00:00")) > jetzt:
                offen += 1
        except (KeyError, ValueError):
            offen += 1
    return max(0, grenze - int(cfg.get("buffer_reserve", 0)) - offen)


def vorrat_nachschieben(geplant, plattform, senden, jetzt_utc=None, cfg=CONFIG, max_versuche=4):
    """Schiebt Vorrat-Einträge einer Plattform in Slot-Reihenfolge zu Buffer, solange Platz ist.

    senden(e) plant e bei Buffer und setzt e["buffer_id"] (oder status "fehler"). Verpasste Slots (Lauf ausgefallen,
    Buffer war voll) rücken auf den nächsten freien Slot. Ein Fehler kostet einen Versuch, nach max_versuche bleibt
    der Eintrag auf "fehler". Gibt die Liste der Zeilen für das Protokoll zurück."""
    jetzt = jetzt_utc or dt.datetime.now(dt.timezone.utc)
    frueh = jetzt + dt.timedelta(minutes=cfg["mindest_vorlauf_minuten"])
    tz = ZoneInfo(cfg["zeitzone"])
    vorrat = [g for g in geplant if g.get("vorrat") and g.get("status") == "geplant" and g.get("plattform", "tiktok") == plattform]
    protokoll = []
    for g in sorted(vorrat, key=lambda x: x.get("slot_utc") or ""):
        try:
            slot = dt.datetime.fromisoformat(g["slot_utc"].replace("Z", "+00:00"))
        except (KeyError, ValueError):
            slot = None
        if slot is None or slot < frueh:
            belegt = {x["slot_utc"] for x in geplant if x is not g and x.get("plattform", "tiktok") == plattform
                      and x.get("status") in ("geplant", "gesendet") and x.get("slot_utc")}
            neu = naechster_slot(belegt, jetzt, cfg, plattform=plattform)
            alt = g.get("slot_lokal")
            lokal = neu.astimezone(tz)
            g.update(slot_utc=neu.isoformat(), slot=lokal.strftime("%H:%M"), slot_lokal=lokal.strftime("%a %d.%m. %H:%M"),
                     hinweis=f"Slot {alt} verpasst (Buffer war voll oder Lauf ausgefallen), verschoben auf {lokal.strftime('%a %d.%m. %H:%M')}.")
            protokoll.append(f"verschoben {plattform} {alt} -> {g['slot_lokal']}  {g.get('titel')}")
    vorrat = sorted(vorrat, key=lambda x: x.get("slot_utc") or "")
    frei = buffer_frei(geplant, plattform, jetzt, cfg)
    for g in vorrat[:frei]:
        senden(g)
        if g.get("status") == "geplant" and (g.get("buffer_id") or g.get("youtube_id")):
            g.pop("vorrat", None)
            g["nachgeschoben"] = jetzt.isoformat()
            protokoll.append(f"nachgeschoben {plattform} {g.get('slot_lokal')}  {g.get('titel')}")
            continue
        g["versuche"] = int(g.get("versuche") or 0) + 1
        if g["versuche"] < max_versuche:   # nächster Lauf versucht es wieder, Slot bleibt
            g.update(status="geplant", vorrat_fehler=g.pop("fehler", None))
        protokoll.append(f"fehler {plattform} {g.get('slot_lokal')} Versuch {g['versuche']}: {g.get('fehler') or g.get('vorrat_fehler')}  {g.get('titel')}")
    return protokoll


# ---------------------------------------------------------------- Von Hand in Buffer (27.11.)
# Marvin will weiter selbst Posts in den Buffer-Kalender legen. Die zählen mit (Buffer-Grenze 10 je Kanal, Posts pro Tag,
# belegte Slots), werden aber nie angefasst: sie landen nur in zustand["buffer_fremd"], nie in zustand["geplant"].
# Alles, was löscht oder bearbeitet, läuft nur über zustand["geplant"]. Hat Marvin einen unserer Posts in Buffer
# verschoben, übernehmen wir die neue Zeit statt ihn zurückzusetzen.
FREMD_FANG_MINUTEN = 45   # ein Hand-Post bis 45 Min neben einem Slot belegt diesen Slot


def _utc(text):
    try:
        return dt.datetime.fromisoformat(str(text).replace("Z", "+00:00")).astimezone(dt.timezone.utc)
    except (TypeError, ValueError):
        return None


def _slot_fangen(t, cfg=CONFIG):
    """Nächster Posting-Slot am selben Tag, wenn er höchstens FREMD_FANG_MINUTEN entfernt ist, sonst t selbst."""
    tz = ZoneInfo(cfg["zeitzone"])
    lokal = t.astimezone(tz)
    beste = None
    for s in cfg["slots"]:
        h, m = map(int, s.split(":"))
        k = lokal.replace(hour=h, minute=m, second=0, microsecond=0)
        d = abs((k - lokal).total_seconds())
        if d <= FREMD_FANG_MINUTEN * 60 and (beste is None or d < beste[0]):
            beste = (d, k)
    return (beste[1] if beste else lokal).astimezone(dt.timezone.utc)


def fremde_posts(posts, geplant, kanal_plattform, cfg=CONFIG):
    """Teilt Buffers offene Posts auf. Gibt (fremd, verschoben) zurück.

    fremd: Einträge für Posts, die nicht von uns sind (Marvin von Hand), im Format von zustand["geplant"] mit fremd=True,
    damit Zähler und Slot-Suche sie mitzählen. verschoben: unsere Einträge, deren Zeit Marvin in Buffer geändert hat
    (die Einträge selbst werden angepasst)."""
    tz = ZoneInfo(cfg["zeitzone"])
    eigene = {g["buffer_id"]: g for g in geplant if g.get("buffer_id")}
    fremd, verschoben = [], []
    for p in posts:
        plattform = kanal_plattform.get(p.get("channelId"))
        if not plattform:
            continue
        t = _utc(p.get("dueAt"))
        g = eigene.get(p.get("id"))
        if g is not None:
            alt = _utc(g.get("slot_utc"))
            if t and g.get("status") == "geplant" and alt and abs((t - alt).total_seconds()) >= 60:
                lokal = t.astimezone(tz)
                g.update(slot_utc=t.isoformat(), slot=lokal.strftime("%H:%M"), slot_lokal=lokal.strftime("%a %d.%m. %H:%M"),
                         hinweis=f"In Buffer von Hand verschoben auf {lokal.strftime('%a %d.%m. %H:%M')}.")
                verschoben.append(g)
            continue
        e = {"fremd": True, "plattform": plattform, "buffer_id": p.get("id"), "titel": "Von Hand in Buffer",
             "text": str(p.get("text") or "")[:400], "status": "geplant" if t else "entwurf"}
        if t:
            slot = _slot_fangen(t, cfg)
            lokal = t.astimezone(tz)
            e.update(slot_utc=slot.isoformat(), due_utc=t.isoformat(), slot_lokal=lokal.strftime("%a %d.%m. %H:%M"))
        fremd.append(e)
    return fremd, verschoben


def _woerter(text):
    return [w for w in re.findall(r"[a-zäöüß0-9]+", str(text or "").lower()) if not w.startswith("#")]


def _hashfrei(text):
    return re.sub(r"[#@]\S+", " ", str(text or ""))


def fremd_doppelt(karte, fremd, plattform, titel=None):
    """Der Hand-Post auf dieser Plattform, der denselben Clip zeigt (gleicher Titel oder fast gleicher Text), sonst None.

    Bewusst streng (Titel mit mind. 3 Wörtern als zusammenhängende Wortfolge im Text), damit ein ähnlicher Hand-Post
    nie einen echten neuen Clip blockiert."""
    kandidaten = [t for t in (titel, (karte or {}).get("titel"), (karte or {}).get("hook")) if t]
    for e in fremd:
        if e.get("plattform", "tiktok") != plattform or e.get("status") not in ("geplant", "entwurf"):
            continue
        text = " ".join(_woerter(_hashfrei(e.get("text"))))
        for t in kandidaten:
            w = _woerter(_hashfrei(t))
            if len(w) >= 3 and f" {' '.join(w)} " in f" {text} ":
                return e
    return None


def vorrat_ausweichen(geplant, fremd, plattform, jetzt_utc=None, cfg=CONFIG):
    """Vorrat-Einträge (noch nicht bei Buffer), deren Slot Marvin inzwischen von Hand belegt hat, rücken auf den
    nächsten freien Slot. Gibt Protokollzeilen zurück. Fremde Posts werden nie verschoben."""
    jetzt = jetzt_utc or dt.datetime.now(dt.timezone.utc)
    tz = ZoneInfo(cfg["zeitzone"])
    hand = {e["slot_utc"] for e in fremd if e.get("plattform", "tiktok") == plattform and e.get("slot_utc")}
    hand_t = {_utc(x) for x in hand}
    protokoll = []
    for g in sorted([g for g in geplant if g.get("vorrat") and g.get("status") == "geplant"
                     and g.get("plattform", "tiktok") == plattform], key=lambda x: x.get("slot_utc") or ""):
        if _utc(g.get("slot_utc")) not in hand_t:
            continue
        belegt = {x["slot_utc"] for x in geplant + fremd if x is not g and x.get("plattform", "tiktok") == plattform
                  and x.get("status") in ("geplant", "gesendet") and x.get("slot_utc")}
        alt = g.get("slot_lokal")
        neu = naechster_slot(belegt, jetzt, cfg, plattform=plattform, ab_utc=_utc(g.get("slot_utc")))
        lokal = neu.astimezone(tz)
        g.update(slot_utc=neu.isoformat(), slot=lokal.strftime("%H:%M"), slot_lokal=lokal.strftime("%a %d.%m. %H:%M"),
                 hinweis=f"Slot {alt} von Hand in Buffer belegt, verschoben auf {lokal.strftime('%a %d.%m. %H:%M')}.")
        protokoll.append(f"ausgewichen {plattform} {alt} -> {g['slot_lokal']}  {g.get('titel')}")
    return protokoll


def slot_pruefen(slot_utc, belegt_utc, jetzt_utc=None, cfg=CONFIG, plattform=None):
    """None = Slot ist erlaubt. Sonst der Grund. Gleiche Regeln wie naechster_slot:
    nur die festen Uhrzeiten, mindestens X Min Vorlauf, nicht schon belegt, höchstens N Posts pro Tag."""
    tz = ZoneInfo(cfg["zeitzone"])
    lokal = slot_utc.astimezone(tz)
    if lokal.strftime("%H:%M") not in cfg["slots"]:
        return f"{lokal.strftime('%H:%M')} ist kein Posting-Slot ({', '.join(cfg['slots'])})."
    jetzt = (jetzt_utc or dt.datetime.now(dt.timezone.utc)).astimezone(tz)
    if lokal < jetzt + dt.timedelta(minutes=cfg["mindest_vorlauf_minuten"]):
        return f"Slot {lokal.strftime('%d.%m. %H:%M')} ist zu knapp oder vorbei (mind. {cfg['mindest_vorlauf_minuten']} Min Vorlauf)."
    belegt = {dt.datetime.fromisoformat(b.replace("Z", "+00:00")).astimezone(tz) for b in belegt_utc}
    if lokal in belegt:
        return f"Slot {lokal.strftime('%d.%m. %H:%M')} ist schon belegt."
    if sum(1 for b in belegt if b.date() == lokal.date()) >= tagesgrenze(plattform, cfg):
        return f"Am {lokal.strftime('%d.%m.')} sind schon {tagesgrenze(plattform, cfg)} Posts geplant (Grenze {plattform or 'je Plattform'})."
    return None


# ---------------------------------------------------------------- Caption
def _hashtags(karte, cfg, vorhanden):
    """Reihenfolge = Wichtigkeit: Creator, Marke, Format, Rest."""
    tags = []
    for creator, t in cfg["hashtags_nach_creator"].items():
        if creator.lower() in (str(karte.get("kanal")) + " " + str(karte.get("titel"))).lower():
            tags += t
    tags += cfg["hashtags_basis"][:1]
    tags += cfg["hashtags_nach_format"].get(format_von(karte) or "", [])
    tags += cfg["hashtags_basis"][1:]
    neu = []
    for t in tags:
        if t.lower() not in vorhanden and t.lower() not in {x.lower() for x in neu}:
            neu.append(t)
    return neu


def format_von(karte):
    return karte.get("format") or karte.get("art")


def caption_bauen(karte, cfg=CONFIG, plattform="tiktok", trends=None):
    """Posttext für Buffer (Feld text). 25.11.: aus texte_bauen, nie mehr der rohe Block „Titel: … Beschreibung: …“."""
    return texte_text(texte_bauen(karte, plattform, cfg, trends), plattform, cfg)


def metadata_bauen(karte, plattform, cfg=CONFIG, teile=None):
    """Buffer PostInputMetaData je Plattform (Feldnamen laut developers.buffer.com, Stand 25.11.2026).
    YouTube: echter Titel aus teile['titel'] (ohne Hashtags). TikTok hat für Videos kein Titelfeld (nur für Fotos)."""
    p = cfg.get("plattformen", {}).get(plattform, {})
    if plattform == "youtube":
        teile = teile or texte_bauen(karte, "youtube", cfg)
        titel = re.sub(r"\s+", " ", (teile.get("titel") or "Clip")).strip()[:100]
        kat = p.get("kategorie_nach_format", {}).get(format_von(karte) or "", p.get("kategorie", "24"))
        return {"youtube": {"title": titel, "categoryId": kat, "privacy": "public", "madeForKids": False,
                            "notifySubscribers": True, "type": "short"}}
    if plattform == "instagram":
        return {"instagram": {"type": "reel", "shouldShareToFeed": True}}
    return None


# ---------------------------------------------------------------- Titel, Beschreibung, Hashtags (25.11.)
# Die Karten-Caption ist ein Block für Menschen: „Titel: X\n\nBeschreibung:\nY\n\n🎥 Quelle\n#tags“, manchmal mit
# „YouTube Shorts: kürzerer Titel #tags“ am Ende. Bis 25.11. ging der ganze Block als Posttext raus (Marvin: „falsch“).
# Jetzt: zerlegen und je Plattform sauber zusammensetzen. Marvins Änderungen aus der Vorschau kommen als texte: im Kommentar.
_HASHTAG = re.compile(r"#[^\s#.,!?;:()\[\]{}\"'„“”»«]+")
_NUR_TAGS = re.compile(r"(\s*#\S+)+\s*")
_QUELLE = re.compile(r"(🎥|📺|fanpage|eigener schnitt|quelle\s*:)", re.I)


def _tags_aus(text):
    return [t for t in _HASHTAG.findall(text or "") if len(t) > 1]


def _ohne_tags(text):
    return re.sub(r"[ \t]{2,}", " ", _HASHTAG.sub("", text or "")).strip()


def texte_zerlegen(karte):
    """{'titel', 'yt_titel', 'beschreibung', 'quelle', 'hashtags'} aus karte['caption'] und karte['titel']."""
    roh = str(karte.get("caption") or "").replace("\r", "")
    yt = None
    m = re.search(r"(?im)^[ \t]*youtube[ -]?shorts?[ \t]*:[ \t]*(.+)$", roh)
    if m:
        yt = _ohne_tags(m.group(1)) or None
        roh = roh[:m.start()] + roh[m.end():]
    tags = _tags_aus(roh)
    titel_block = None
    m = re.match(r"(?is)\s*titel\s*:\s*(.*?)(?:\n\s*beschreibung\s*:[ \t]*|\Z)", roh)
    if m:
        titel_block = _ohne_tags(m.group(1).split("\n")[0]) or None
        roh = roh[m.end():]
    roh = re.sub(r"(?im)^\s*beschreibung\s*:\s*", "", roh)
    zeilen, quelle = [], None
    for z in roh.split("\n"):
        z = z.strip()
        if not z:
            if zeilen and zeilen[-1]:
                zeilen.append("")
            continue
        if _QUELLE.search(z) and len(z) < 160:
            quelle = quelle or _ohne_tags(z)
            continue
        if _NUR_TAGS.fullmatch(z):   # reine Hashtag-Zeile: Tags wandern nach hinten
            continue
        worte = z.split()
        while worte and worte[-1].startswith("#"):   # Hashtags am Zeilenende auch, mitten im Satz bleiben sie stehen
            worte.pop()
        if worte:
            zeilen.append(" ".join(worte))
    while zeilen and not zeilen[-1]:
        zeilen.pop()
    beschreibung = "\n".join(zeilen).strip()
    titel = _ohne_tags(str(karte.get("titel") or "").strip() or titel_block or "")
    if not titel and beschreibung:
        titel = re.split(r"(?<=[.!?])\s", beschreibung, maxsplit=1)[0][:100]
    if beschreibung == titel:
        beschreibung = ""
    im_text = {t.lower() for t in _tags_aus(beschreibung + " " + titel)}
    eindeutig = []
    for t in tags:
        if t.lower() not in im_text and t.lower() not in {x.lower() for x in eindeutig}:
            eindeutig.append(t)
    # Karte hat einen anderen Titel als der Block (später geändert, z. B. von Marvin): der gilt dann überall, auch auf YouTube
    geaendert = bool(titel_block and karte.get("titel") and _ohne_tags(str(karte["titel"])) != titel_block)
    return {"titel": titel, "yt_titel": yt, "beschreibung": beschreibung, "quelle": quelle, "hashtags": eindeutig,
            "titel_geaendert": geaendert}


_KEIN_NAME = {"fanpage", "sichtung", "vod", "live", "clips", "clip", "unbekannt", ""}


def _quelle_bauen(karte, titel):
    """Quellenzeile, wenn der Block keine hat: Streamer so geschrieben wie im Titel."""
    kanal = str(karte.get("kanal") or "").strip()
    name = None
    if kanal.lower() not in _KEIN_NAME:
        m = re.search(re.escape(kanal), titel, re.I)
        name = m.group(0) if m else kanal
    else:
        m = re.match(r"\s*([^\s']{2,30})(?:'s)?", titel)
        name = m.group(1) if m else None
    return f"🎥 {name} (Fanpage, eigener Schnitt)" if name else None


def _gluecksspiel(text, cfg=CONFIG):
    t = str(text or "").lower().replace("#", " ")
    return any(re.search(r"(?<!\w)" + re.escape(w) + r"(?!\w)", t) or w.replace(" ", "") in t.split()
               for w in cfg.get("sperren", {}).get("gluecksspiel_woerter", []))


def trend_tags(karte, trends, cfg=CONFIG, ohne=()):
    """Trend-Hashtags, die zum Clip passen: Streamer im Clip, Spiel des Clips oder erlaubte allgemeine Tags.
    Nie fremde Kanal-Marken (Konkurrenz aus trends.top_clips), nie Glücksspiel. trends = lernen/trends.json bzw. info.trends."""
    if not trends:
        return []
    t_cfg = cfg.get("trend_hashtags", {})
    text = " ".join(str(karte.get(k) or "") for k in ("titel", "caption", "kanal", "art", "format")).lower()
    streamer = {str(s.get("name") or "").lower() for s in trends.get("streamer") or []}
    streamer |= {c.lower() for c in cfg.get("hashtags_nach_creator", {})}
    im_clip = {s for s in streamer if s and re.search(r"(?<!\w)" + re.escape(s) + r"(?!\w)", text)}
    spiele = {t.lower().lstrip("#") for spiel, tags in t_cfg.get("spiele", {}).items() if spiel.lower() in text for t in tags}
    fremd = {re.sub(r"[^a-z0-9]", "", str(c.get("kanal") or "").lower()) for c in trends.get("top_clips") or []}
    fremd |= {x.lower().lstrip("#") for x in t_cfg.get("gesperrt", [])}
    erlaubt = {x.lower().lstrip("#") for x in t_cfg.get("allgemein", [])}
    aus = []
    for h in sorted(trends.get("hashtags") or [], key=lambda x: -float(x.get("gewicht") or 0)):
        tag = str(h.get("tag") or "").lower().lstrip("#")
        if not tag or tag in fremd or "#" + tag in ohne or _gluecksspiel(tag, cfg):
            continue
        if tag in im_clip or tag in spiele or tag in erlaubt:
            aus.append("#" + tag)
    return aus[: t_cfg.get("max", 2)]


# 26.11. Marvins Vorlage (sein eigener Post, gilt auf ALLEN Plattformen):
#   „@GetOnMyLvL findet @SCHRADIN in GTA 6 und kennt keine Gnade Wer hätte das gedacht? Wen würdest du im Spiel zuerst
#    verprügeln?“  dann  #gta6 #gta #Gaming #viral #fyp
# Also: kein Titel in der Beschreibung (der Titel steht schon groß im Video), Streamer als @Handle, ein kurzer natürlicher
# Satz, eine Frage ans Publikum, keine Emojis, keine Quellenzeile, 5 Hashtags nach Vorlage.
_EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D\u2190-\u21FF\u2300-\u23FF]+")


def _ohne_emoji(text):
    return re.sub(r"[ \t]{2,}", " ", _EMOJI.sub("", str(text or ""))).strip()


def handles_mischen(auto, cfg=CONFIG):
    """Geprüfte Handles (config.json) plus automatisch gefundene (info.handles von tools/handles.py, bisher nur YouTube).
    Geprüfte gewinnen, automatische füllen nur Lücken."""
    tabelle = [dict(h) for h in cfg.get("handles", [])]
    for a in (auto or {}).get("auto", []) if isinstance(auto, dict) else []:
        namen = {str(n).lower() for n in a.get("namen", [])}
        ziel = next((h for h in tabelle if namen & {n.lower() for n in h.get("namen", [])}), None)
        if ziel is None:
            ziel = {"namen": list(a.get("namen", []))}
            tabelle.append(ziel)
        for p in ("tiktok", "instagram", "youtube"):
            if a.get(p) and not ziel.get(p):
                ziel[p] = a[p]
    return tabelle


def handles_setzen(text, plattform, cfg=CONFIG):
    """Streamer-Namen durch das geprüfte @Handle der Plattform ersetzen (nur der erste Treffer je Streamer).
    Ohne geprüftes Handle bleibt der Name stehen (lieber kein @ als ein falsches)."""
    for h in cfg.get("handles", []):
        ziel = h.get(plattform)
        if not ziel:
            continue
        for name in sorted(h.get("namen", []), key=len, reverse=True):
            m = re.search(r"(?<![@\w])" + re.escape(name) + r"(?:s(?=\s))?(?!\w)", text, re.I)
            if m:
                text = text[:m.start()] + ziel + text[m.end():]
                break
    return text


def _frage(text, cfg=CONFIG):
    if "?" in text:
        return text
    fragen = cfg.get("caption_vorlage", {}).get("fragen", ["Was sagt ihr dazu?"])
    return (text.rstrip(" .!") + (". " if text and not text.rstrip().endswith((".", "!")) else " ") + fragen[sum(map(ord, text)) % len(fragen)]).strip()


def _vorlage_tags(karte, plattform, cfg=CONFIG, trends=None, eigene=()):
    """26.11. nachmittags (Marvin: „du musst nicht immer diese hashtags wählen, denke selber nach was passt“):
    1. Hashtags, die der Text schon mitbringt (lokal von tools/posttext.py nach Trends gewählt), haben Vorrang.
    2. Sonst: Spiel-Tags, passende Tages-Trends (lernen/trends.json, täglich), Streamer, dann #fyp/#viral zum Auffüllen."""
    v = cfg.get("caption_vorlage", {})
    eig = list(dict.fromkeys("#" + str(t).lstrip("#") for t in eigene or ()))
    if len(eig) >= 3:   # der Text bringt genug eigene mit, sonst unten auffüllen
        if plattform == "youtube":
            return (["#shorts"] + [t for t in eig if t.lower() != "#shorts"])[:3]
        return eig[:5]
    text = " ".join(str(karte.get(k) or "") for k in ("titel", "caption", "art", "format")).lower()
    spiel = []
    for name, tags in v.get("spiele", {}).items():
        if name.lower() in text:
            spiel = list(tags)
            break
    if not spiel:   # kein bekanntes Spiel: Streamer-Tag und #twitch statt Spiel-Tags
        st = sorted(streamer_von(karte, cfg))
        spiel = (["#" + st[0]] if st else []) + ["#twitch"]
    trend = [t for t in trend_tags(karte, trends, cfg, ohne={x.lower() for x in spiel}) if t.lower() not in {x.lower() for x in spiel}]
    tags = []
    if plattform == "youtube":
        return list(dict.fromkeys(["#shorts"] + eig + spiel[:1] + trend[:1] + ["#Gaming"]))[:3]
    for t in eig + spiel[:2] + trend[:2] + list(v.get("immer", ["#Gaming", "#viral", "#fyp"])):
        if t.lower() not in {x.lower() for x in tags}:
            tags.append(t)
    return tags[:5]


def texte_bauen(karte, plattform, cfg=CONFIG, trends=None, titel_gesetzt=False):
    """Vorschlag je Plattform nach Marvins Vorlage: {'titel' (nur YouTube-Titelfeld), 'beschreibung', 'hashtags'}."""
    z = texte_zerlegen(karte)
    titel = z["titel"]
    if plattform == "youtube" and z["yt_titel"] and not (titel_gesetzt or z["titel_geaendert"]):
        titel = z["yt_titel"]
    if plattform == "youtube" and len(titel) > 100:
        titel = titel[:99].rsplit(" ", 1)[0] + "…"
    satz = " ".join(x.strip() for x in z["beschreibung"].split("\n") if x.strip() and x.strip() != titel)
    satz = re.sub(r"[ \t]{2,}", " ", satz).strip()   # 26.11. nachmittags: Emojis sind erlaubt (Marvin)
    satz = _frage(satz, cfg)
    satz = handles_setzen(satz, plattform, cfg)
    return {"titel": titel, "beschreibung": satz, "hashtags": _vorlage_tags(karte, plattform, cfg, trends, z["hashtags"])}


def texte_text(teile, plattform, cfg=CONFIG):
    """Feld text für Buffer bzw. YouTube-Beschreibung: Satz, dann Hashtags. Der Titel kommt nie in die Beschreibung
    (Marvin 26.11.). TikTok in einer Zeile (API kann keine Umbrüche), sonst Hashtags in einer eigenen Zeile."""
    p = cfg.get("plattformen", {}).get(plattform, {})
    besch = str(teile.get("beschreibung") or "").strip()
    tags = " ".join("#" + str(t).strip().lstrip("#") for t in (teile.get("hashtags") or []) if str(t).strip().lstrip("#"))
    if plattform == "tiktok":
        return " ".join(x for x in (re.sub(r"\s*\n+\s*", " ", besch), tags) if x).strip()[:2200]
    return "\n\n".join(x for x in (besch, tags) if x).strip()[:p.get("max_zeichen", 2200)]


def texte_pruefen(teile, plattform, cfg=CONFIG):
    """None = ok, sonst Grund. Gilt für Vorschlag und für Marvins Änderung gleich (Sperre bleibt Sperre)."""
    gesamt = " ".join([str(teile.get("titel") or ""), str(teile.get("beschreibung") or "")] + [str(t) for t in teile.get("hashtags") or []])
    if _gluecksspiel(gesamt, cfg):
        return "Glücksspiel-Wort im Text, wird nie gepostet."
    if re.search(r"(?im)^\s*(titel|beschreibung)\s*:", str(teile.get("titel") or "") + "\n" + str(teile.get("beschreibung") or "")):
        return "Text enthält noch „Titel:“ oder „Beschreibung:“."
    p = cfg.get("plattformen", {}).get(plattform, {})
    alles = texte_text(teile, plattform, cfg) + (" " + str(teile.get("titel") or "") if plattform == "youtube" else "")
    anzahl = len({t.lower() for t in _tags_aus(alles)})
    grenze = p.get("max_hashtags_hart")
    if grenze and anzahl > grenze:
        return f"{anzahl} Hashtags, {plattform} erlaubt höchstens {grenze}."
    if plattform == "youtube" and not str(teile.get("titel") or "").strip():
        return "YouTube braucht einen Titel."
    if plattform == "youtube" and len(str(teile.get("titel") or "")) > 100:
        return "YouTube-Titel ist länger als 100 Zeichen."
    return None


def texte_aus_kommentar(kommentar):
    """Marvins bearbeitete Texte aus dem Freigabe-Kommentar: 'texte:<base64url JSON>' -> {plattform: teile}."""
    import base64
    m = re.search(r"(?<!\S)texte:([A-Za-z0-9_\-]+)", str(kommentar or ""))
    if not m:
        return {}
    try:
        roh = json.loads(base64.urlsafe_b64decode(m.group(1) + "=" * (-len(m.group(1)) % 4)).decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return {}
    aus = {}
    for p, t in (roh.items() if isinstance(roh, dict) else []):
        if isinstance(t, dict):
            tags = t.get("hashtags") or []
            if isinstance(tags, str):
                tags = tags.replace(",", " ").split()
            aus[str(p)] = {"titel": str(t.get("titel") or "")[:300], "beschreibung": str(t.get("beschreibung") or "")[:2200],
                           "hashtags": ["#" + str(x).strip().lstrip("#") for x in tags if str(x).strip().lstrip("#")][:30]}
    return aus


def texte_kommentar(texte):
    """Gegenstück zu texte_aus_kommentar (die Handyseite baut dasselbe in JavaScript)."""
    import base64
    roh = json.dumps(texte, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return "texte:" + base64.urlsafe_b64encode(roh).decode().rstrip("=")


def ohne_texte(kommentar):
    """Kommentar ohne den texte:-Teil (für Lernen und Anzeige)."""
    return re.sub(r"\s*(?<!\S)texte:[A-Za-z0-9_\-]+", "", str(kommentar or "")).strip()


def titel_typ(titel):
    t = (titel or "").strip()
    if re.search(r'[„"“»«]', t):
        return "zitat"
    if t.endswith("?"):
        return "frage"
    if re.match(r"^(top|platz)\s*\d", t, re.I):
        return "liste"
    return "aussage"


# ---------------------------------------------------------------- Zurücknehmen (26.11.)
# „Überarbeiten“ aus Posten: Auftrag mit Kommentar [zurueckziehen]. Alle noch geplanten Posts der Karte werden gelöscht,
#   ältere Freigaben verfallen, der PC schneidet den Clip nach Marvins Wunsch neu, danach liegt er wieder im Prüffach.
# „×“ (rausnehmen): Kommentar [rausnehmen], optional „nur:tiktok,youtube“. Nur geplante Posts gehen raus, Clip bleibt postbar.
# Veröffentlichte Posts fasst beides nie an.
RUECKZUG = "[zurueckziehen]"
RAUSNEHMEN = "[rausnehmen]"


def rueckzug_art(kommentar):
    k = (kommentar or "").strip()
    return "schlecht" if k.startswith(RUECKZUG) else "raus" if k.startswith(RAUSNEHMEN) else None


def rueckzug_plattformen(kommentar):
    """None = alle Plattformen, sonst die Menge aus „nur:tiktok,youtube“."""
    m = re.search(r"\bnur:([a-z,]+)", kommentar or "")
    return {p for p in m.group(1).split(",") if p} if m else None


# ---------------------------------------------------------------- Sperren vor dem Posten
# ---------------------------------------------------------------- Strike-Regel (25.11., Marvin: „ja genau so“)
# info.strikes = {"liste": [{"karte_id", "streamer", "plattform", "zeit", "notiz"}]}. Erster Urheberrechts-Strike:
# Clip löschen (Marvin in der App bzw. YouTube direkt per API) und diesen Streamer pausieren. Ab dem zweiten Strike:
# keine Fanpage-Clips mehr. Aufheben nur, indem Marvin einen Eintrag in info.strikes entfernt.
_GENERISCH = {"fanpage", "sichtung", "vod", "live", "clips", "clip", "unbekannt", ""}


def streamer_von(karte, cfg=CONFIG):
    """Streamer eines Clips: Kanal, wenn er ein Name ist, sonst bekannte Creator im Titel oder in der Caption."""
    aus = set()
    kanal = str(karte.get("kanal") or "").strip().lower()
    if kanal not in _GENERISCH:
        aus.add(kanal)
    text = " ".join(str(karte.get(k) or "") for k in ("titel", "caption")).lower()
    for c in list(cfg.get("hashtags_nach_creator", {})) + cfg.get("streamer_namen", []):
        if re.search(r"(?<!\w)" + re.escape(c.lower()) + r"(?!\w)", text):
            aus.add(c.lower())
    return aus


def strike_sperre(karte, strikes, cfg=CONFIG):
    liste = (strikes or {}).get("liste") or []
    if not liste:
        return None
    anzahl = len([x for x in liste if not x.get("zusatz")])   # ein Strike mit zwei Streamern zählt einmal
    if anzahl >= 2 and "fanpage" in str(karte.get("art") or "").lower():
        return f"{anzahl} Urheberrechts-Strikes: Fanpage-Clips sind gestoppt (Strike-Regel)."
    pausiert = {str(x.get("streamer") or "").lower() for x in liste} - {""}
    treffer = streamer_von(karte, cfg) & pausiert
    if treffer:
        return f"Streamer {', '.join(sorted(treffer))} nach Urheberrechts-Strike pausiert."
    return None


def ist_test(karte):
    """Test-Karte: Feld test/nicht_posten, oder Titel bzw. ein Hinweis beginnt mit „TEST“ (Hinweise kommen sicher in Supabase an)."""
    if karte.get("test") or karte.get("nicht_posten"):
        return True
    if re.match(r"\s*TEST\b", str(karte.get("titel") or "")):
        return True
    return any(re.match(r"\s*TEST\b", str(h)) for h in (karte.get("hinweise") or []))


def sperrgrund(karte, cfg=CONFIG, strikes=None):
    """None = darf gepostet werden. Sonst der Grund, warum nicht (wird jeden Lauf neu geprüft).
    1) Glücksspiel nie. 2) Nur neu gerenderte Originale (Feld datei im Fach 'fertig'), nicht die alte Charge.
    3) Ton-Sync-Ampel muss grün sein (rot, gelb oder ungeprüft = gesperrt). 4) Strike-Regel (25.11.)."""
    if ist_test(karte):   # 26.11.: Test-Clips (z. B. Gegencheck „von der KI fälschlich gewählt“) nie posten, egal was sonst grün ist
        return "TEST-Clip, wird nie gepostet."
    st = strike_sperre(karte, strikes, cfg)
    if st:
        return st
    s = cfg.get("sperren", {})
    c = karte.get("checks") or {}
    # 28.11. (P03, Marvin: „keine geklauten clips mehr“): nur selbst geladenes VOD oder eigener Live-Mitschnitt
    h = c.get("herkunft") or {}
    if h.get("erlaubt") is False:
        return f"Herkunft {h.get('klasse') or 'unbekannt'}: kein eigener Schnitt aus dem VOD, wird nicht gepostet."
    if s.get("herkunft_pflicht") and "erlaubt" not in h:
        return "Herkunft ungeprüft, wird nicht gepostet."
    if karte.get("status") == "abgelehnt":   # 26.11.: abgelehnte Clips nie posten
        return "Abgelehnt, wird nicht gepostet."
    text = " ".join(str(karte.get(k) or "") for k in ("titel", "caption", "art", "format", "kanal", "quelle", "spiel"))
    text += " " + " ".join(str(h) for h in (karte.get("hinweise") or []))
    text = text.lower()
    if c.get("gluecksspiel") or any(re.search(r"(?<!\w)" + re.escape(w) + r"(?!\w)", text) for w in s.get("gluecksspiel_woerter", [])):
        return "Glücksspiel-Szene, wird nie gepostet."
    if s.get("original_pflicht", True) and not karte.get("datei"):
        return "Alte Charge: kein neu gerendertes Original im Fach 'fertig'."
    if (c.get("caption_box") or {}).get("status") == "nein":   # 26.11. Marvin: jeder Clip braucht Caption im Bild
        return "Keine Caption im Bild, wird nicht gepostet."
    if (c.get("wiederholung") or {}).get("status") == "rot":   # 26.11.: überlappende Teile oder doppelte Untertitel im Clip
        return "Wiederholung im Clip (doppelter Ton oder Untertitel), wird nicht gepostet."
    ek = c.get("endkontrolle") or {}
    if ek.get("status") == "rot":   # 26.11.: tools/endkontrolle.py am PC (Ton länger als Bild, Standbild/Schwarzbild am Ende, Stille)
        return f"Endkontrolle rot ({ek.get('grund') or 'Fehler im fertigen Render'}), wird nicht gepostet."
    pflicht = s.get("ton_sync_pflicht", "gruen")
    status = (c.get("ton_sync") or {}).get("status")
    if pflicht and status != pflicht:
        return f"Ton-Sync-Ampel {status or 'ungeprüft'}, gepostet wird nur bei grün."
    return checks_sperre(karte)


CHECK_NAMEN = {"bestaetigt": "Nicht die bestätigte Fassung", "texte": "Texte riskant", "bild": "Bild-Prüfung",
               "cam": "Facecam", "herkunft": "Herkunft"}


def checks_sperre(karte):
    """28.11. (P07): eine Stelle für alle PC-Prüfer. Sperrt, wenn ein Eintrag in karte["checks"] ein Dict mit
    gesperrt is True, erlaubt is False oder ok is False ist. Grund aus dem Feld grund (sonst text, hinweis) oder dem Namen.
    Listen wie reupload_tor.gesperrt oder nur_plattformen sperren hier nie die ganze Karte (das regeln Reupload-Tor und
    nur_plattformen je Plattform). Neue Prüfer am PC (bestätigt, Texte, Cam) brauchen so keinen neuen PR."""
    for name, wert in sorted((karte.get("checks") or {}).items()):
        if not isinstance(wert, dict):
            continue
        if wert.get("gesperrt") is True or wert.get("erlaubt") is False or wert.get("ok") is False:
            grund = next((str(wert[f]) for f in ("grund", "text", "hinweis") if wert.get(f)), "")
            titel = CHECK_NAMEN.get(name, name)
            return f"{titel}: {grund}, wird nicht gepostet." if grund else f"{titel}, wird nicht gepostet."
    return None


# ---------------------------------------------------------------- YouTube direkt (25.11.2026, Marvin: mehr als 2 pro Tag)
# Offizieller Weg: YouTube Data API v3 videos.insert mit OAuth des Kanal-Kontos. Seit 02.11.2026 laden auch nicht
# geprüfte API-Projekte öffentlich hoch (developers.google.com/youtube/v3/revision_history), 100 Uploads pro Tag
# und Projekt in einem eigenen Kontingent. Zugang liegt NICHT im Repo: Supabase Storage, privater Bucket „geheim“,
# Datei youtube.json {client_id, client_secret, refresh_token}, nur mit dem Supabase-Secret lesbar.
# Eingerichtet wird er am PC mit cloud/youtube_einrichten.py (Marvin klickt einmal „Zulassen“).
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
YT_API = "https://www.googleapis.com/youtube/v3"
YT_UPLOAD = "https://www.googleapis.com/upload/youtube/v3/videos"
YT_ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports"


def _roh(url, methode="GET", daten=None, kopf=None, timeout=300):
    """Wie _anfrage, aber gibt (status, header, bytes) zurück (für Uploads und Storage-Dateien)."""
    req = urllib.request.Request(url, data=daten, method=methode, headers=kopf or {})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code} bei {url.split('?')[0]}: {e.read().decode(errors='replace')[:400]}") from None


class YouTube:
    def __init__(self, zugang):
        self.zugang = zugang
        self._token = None

    @classmethod
    def aus_supabase(cls, sb, bucket="geheim", pfad="youtube.json"):
        _, _, roh = _roh(f"{sb.url}/storage/v1/object/{bucket}/{pfad}", kopf={**sb.kopf, "Authorization": f"Bearer {sb.key}"})
        return cls(json.loads(roh.decode("utf-8")))

    def token(self):
        if self._token:
            return self._token
        daten = urllib.parse.urlencode({"client_id": self.zugang["client_id"], "client_secret": self.zugang["client_secret"],
                                        "refresh_token": self.zugang["refresh_token"], "grant_type": "refresh_token"}).encode()
        _, _, roh = _roh(GOOGLE_TOKEN_URL, "POST", daten, {"Content-Type": "application/x-www-form-urlencoded"}, 60)
        self._token = json.loads(roh)["access_token"]
        return self._token

    def _kopf(self, extra=None):
        return {"Authorization": f"Bearer {self.token()}", **(extra or {})}

    def hochladen(self, video, teile, kategorie, veroeffentlichen_utc=None):
        """Resumable Upload. veroeffentlichen_utc in der Zukunft: privat mit publishAt (YouTube veröffentlicht selbst),
        sonst sofort öffentlich. Gibt die Video-ID zurück. Kostet 1 Einheit im Upload-Kontingent (100 pro Tag)."""
        tags = [str(t).lstrip("#") for t in teile.get("hashtags") or [] if str(t).lstrip("#")]
        status = {"privacyStatus": "public", "selfDeclaredMadeForKids": False, "containsSyntheticMedia": False}
        if veroeffentlichen_utc and veroeffentlichen_utc > dt.datetime.now(dt.timezone.utc) + dt.timedelta(minutes=2):
            status.update(privacyStatus="private", publishAt=veroeffentlichen_utc.strftime("%Y-%m-%dT%H:%M:%S.000Z"))
        meta = {"snippet": {"title": re.sub(r"\s+", " ", teile.get("titel") or "Clip").strip()[:100],
                            "description": texte_text(teile, "youtube")[:4900], "tags": tags[:30],
                            "categoryId": str(kategorie or "20"), "defaultLanguage": "de"},
                "status": status}
        _, kopf, _ = _roh(f"{YT_UPLOAD}?uploadType=resumable&part=snippet,status", "POST", json.dumps(meta).encode(),
                          self._kopf({"Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "video/mp4",
                                      "X-Upload-Content-Length": str(len(video))}), 60)
        ziel = kopf.get("Location") or kopf.get("location")
        if not ziel:
            raise RuntimeError("YouTube gab keine Upload-Adresse zurück.")
        _, _, roh = _roh(ziel, "PUT", video, self._kopf({"Content-Type": "video/mp4", "Content-Length": str(len(video))}), 600)
        return json.loads(roh)["id"]

    def bearbeiten(self, video_id, teile, kategorie):
        """Titel, Beschreibung und Tags eines Videos ändern (videos.update, 50 Einheiten). Status bleibt."""
        tags = [str(t).lstrip("#") for t in teile.get("hashtags") or [] if str(t).lstrip("#")]
        body = {"id": video_id, "snippet": {"title": re.sub(r"\s+", " ", teile.get("titel") or "Clip").strip()[:100],
                                            "description": texte_text(teile, "youtube")[:4900], "tags": tags[:30],
                                            "categoryId": str(kategorie or "20"), "defaultLanguage": "de"}}
        _roh(f"{YT_API}/videos?part=snippet", "PUT", json.dumps(body).encode(), self._kopf({"Content-Type": "application/json"}), 60)

    def loeschen(self, video_id):
        _roh(f"{YT_API}/videos?id={urllib.parse.quote(video_id)}", "DELETE", kopf=self._kopf(), timeout=60)

    def status(self, ids):
        """{id: {'privacy', 'publishAt', 'upload'}} für bis zu 50 Videos (1 Einheit)."""
        if not ids:
            return {}
        _, _, roh = _roh(f"{YT_API}/videos?part=status&id={','.join(ids[:50])}", kopf=self._kopf(), timeout=60)
        return {v["id"]: {"privacy": v["status"].get("privacyStatus"), "publishAt": v["status"].get("publishAt"),
                          "upload": v["status"].get("uploadStatus")} for v in json.loads(roh).get("items", [])}

    def eigene_video_ids(self, max_ids=50):
        """P07 Teil C: die neuesten Videos des eigenen Kanals (Upload-Liste), egal ob direkt oder über Buffer hochgeladen.
        2 Einheiten (channels.list + playlistItems.list)."""
        _, _, roh = _roh(f"{YT_API}/channels?part=contentDetails&mine=true", kopf=self._kopf(), timeout=60)
        kanaele = json.loads(roh).get("items") or []
        if not kanaele:
            return []
        liste = kanaele[0]["contentDetails"]["relatedPlaylists"]["uploads"]
        _, _, roh = _roh(f"{YT_API}/playlistItems?part=contentDetails&maxResults={min(50, max_ids)}&playlistId={urllib.parse.quote(liste)}",
                         kopf=self._kopf(), timeout=60)
        return [i["contentDetails"]["videoId"] for i in json.loads(roh).get("items", [])][:max_ids]

    def videos_statistik(self, ids):
        """P07 Teil C: videos.list mit statistics, contentDetails, status, snippet für beliebig viele IDs, 50 je Aufruf
        (1 Einheit je Aufruf). {id: {views, likes, comments, alter_gesperrt, privacy, titel, veroeffentlicht}}.
        Zahlen, die YouTube nicht liefert (z. B. Likes ausgeblendet), bleiben None, nie 0."""
        aus = {}
        ids = [i for i in dict.fromkeys(ids) if i]
        for start in range(0, len(ids), 50):
            teil = ids[start:start + 50]
            _, _, roh = _roh(f"{YT_API}/videos?part=statistics,contentDetails,status,snippet&id={','.join(teil)}",
                             kopf=self._kopf(), timeout=60)
            for v in json.loads(roh).get("items", []):
                st = v.get("statistics") or {}
                rating = (v.get("contentDetails") or {}).get("contentRating") or {}
                sn = v.get("snippet") or {}
                aus[v["id"]] = {"views": _zahl(st.get("viewCount")), "likes": _zahl(st.get("likeCount")),
                                "comments": _zahl(st.get("commentCount")),
                                "alter_gesperrt": rating.get("ytRating") == "ytAgeRestricted",
                                "privacy": (v.get("status") or {}).get("privacyStatus"),
                                "titel": sn.get("title"), "veroeffentlicht": sn.get("publishedAt")}
        return aus

    def analytics(self, ids, start, ende):
        """Zahlen je Video aus der YouTube Analytics API (eigener Kanal):
        views, engagedViews (nicht direkt weggewischt), averageViewPercentage, averageViewDuration, likes, shares, subscribersGained."""
        if not ids:
            return {}
        metriken = "views,engagedViews,averageViewPercentage,averageViewDuration,likes,shares,subscribersGained"
        q = urllib.parse.urlencode({"ids": "channel==MINE", "startDate": start, "endDate": ende, "metrics": metriken,
                                    "dimensions": "video", "filters": "video==" + ",".join(ids[:200]), "maxResults": 200})
        _, _, roh = _roh(f"{YT_ANALYTICS}?{q}", kopf=self._kopf(), timeout=60)
        d = json.loads(roh)
        namen = [h["name"] for h in d.get("columnHeaders", [])]
        return {z[0]: dict(zip(namen[1:], z[1:])) for z in d.get("rows", [])}


def _zahl(x):
    try:
        return int(x)
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------- Posten-Regeln aus der Zentrale (25.11.)
REGELN_STANDARD = {"youtube_weg": "buffer", "youtube_pro_tag": 2, "versatz_stunden": {"instagram": 24, "youtube": 24},
                   "youtube_entscheid_stunden": 18, "youtube_warte_tage": 7}


def regeln(sb=None, cfg=CONFIG):
    """config.json „posten_regeln“, überschrieben von info.posten_regeln (Zentrale > Einstellungen). Grenzen fest:
    YouTube höchstens 2 pro Tag über Buffer (Buffer lehnt mehr ab), über die eigene API höchstens 20 (Kontingent 100)."""
    r = {**REGELN_STANDARD, **cfg.get("posten_regeln", {})}
    if sb is not None:
        try:
            r.update({k: v for k, v in (sb.info_lesen("posten_regeln", {}) or {}).items() if k in REGELN_STANDARD})
        except Exception:  # noqa: BLE001
            pass
    r["youtube_weg"] = "direkt" if r.get("youtube_weg") == "direkt" else "buffer"
    hoechstens = 20 if r["youtube_weg"] == "direkt" else 2
    try:
        r["youtube_pro_tag"] = max(0, min(hoechstens, int(r.get("youtube_pro_tag", 2))))
    except (TypeError, ValueError):
        r["youtube_pro_tag"] = 2
    v = {**REGELN_STANDARD["versatz_stunden"], **(r.get("versatz_stunden") or {})}
    r["versatz_stunden"] = {p: max(0, min(168, float(x or 0))) for p, x in v.items()}
    return r


def clip_wert(karte, trends=None):
    """Rangfolge für „die besten N auf YouTube“: Punkte der Pipeline (0 bis 100), fehlen sie 50,
    plus 3 je passendem Trend-Hashtag. Nur grüne Ton-Ampel kommt überhaupt so weit (sperrgrund)."""
    try:
        p = float(karte.get("punkte"))
    except (TypeError, ValueError):
        p = 50.0
    return p + 3 * len(trend_tags(karte, trends))
