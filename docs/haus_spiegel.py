"""Agenten-Haus Spiegel (15.12.2026): schreibt den Stand des Hauses nach Supabase, damit das Handy ihn ohne PC sieht.

Gehört nach Documents\\Clips-Pipeline\\agenten-haus\\haus_spiegel.py. Nutzt den Supabase-Zugang von cloud\\cloud_sync.py
(Secret-Key aus dem DPAPI-Tresor, verlässt den PC nie). Handy-Seite: clips-pruefen/haus.html.

Jede Minute:
  1. Stand vom Haus-Dienst holen (http://127.0.0.1:8810), vereinfachen, schwärzen.
  2. Nur geänderte Teile nach haus_stand hochladen (agenten, prs, besprechung, zahlen, projekte).
  3. Handy-Aufträge aus haus_auftraege abarbeiten (nur anhängen an zwei Gehirn-Dateien, nie etwas anderes).

Aufruf:
  py -X utf8 haus_spiegel.py            Dauerlauf (für den Wächter)
  py -X utf8 haus_spiegel.py --einmal   ein Durchgang, Ergebnis in die Konsole
  py -X utf8 haus_spiegel.py --probe    nichts hochladen: zeigt rohe Felder des Haus-Dienstes und das Ergebnis
  py -X utf8 haus_spiegel.py --test     Selbsttest der Umwandlung und des Schwärzens (ohne Netz)
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

HIER = Path(__file__).resolve().parent
BASIS = HIER.parent                                   # Documents\Clips-Pipeline
HAUS = "http://127.0.0.1:8810"
GEHIRN = Path.home() / "Documents" / "Robloxgame"     # echter Ordner, Documents\Gehirn ist nur eine Verknüpfung
INBOX = GEHIRN / "00 Inbox" / "Marvin Antworten.md"
OFFENE = GEHIRN / "Business" / "85 Aufgaben" / "Business Offene Punkte.md"
LOG = HIER / "haus_spiegel.log"
STAND = HIER / "haus_spiegel_stand.json"              # Prüfsummen der zuletzt hochgeladenen Teile
TEILE = ("agenten", "prs", "besprechung", "zahlen", "projekte")
BESPRECHUNG_ALLE = 15 * 60                             # Besprechung nur alle 15 Min holen (kann teuer sein)
STATUS_OK = {"arbeitet", "wartet", "bereit", "fertig", "pause"}
LINK_OK = re.compile(r"^(https://(claude\.ai|github\.com)/|codex://)")


def notiz(text: str) -> None:
    with LOG.open("a", encoding="utf-8") as f:
        f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + text + "\n")


# ---------- Schwärzen: nichts Privates in die Cloud ----------
_SCHWARZ = [
    (re.compile(r"(?<![\w])[A-Za-z]:[\\/](?:[^\\/\"'<>|\r\n]*[\\/])*[^\s\"'<>|]*"), "[Pfad]"),   # auch Ordner mit Leerzeichen
    (re.compile(r"\\\\[^\s\"'<>]+"), "[Pfad]"),                                       # Netzwerkpfade
    (re.compile(r"(?<![\w/:])~?/(?:home|Users|mnt|root|tmp|etc|var|opt)/[^\s\"'<>]+"), "[Pfad]"),
    (re.compile(r"https?://\S*[?&](?:token|key|code|sig|secret)=\S*", re.I), "[Link]"),
    (re.compile(r"\beyJ[\w-]+\.[\w-]+\.[\w-]+"), "[Schlüssel]"),
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "[Mail]"),
    (re.compile(r"\b(?:sk|pk|sb|ghp|gho|github_pat|xox[abp])[-_][A-Za-z0-9_\-]{12,}\b"), "[Schlüssel]"),
    (re.compile(r"\b[A-Za-z0-9_\-]{32,}\b"), "[ID]"),
]


def schwaerzen(text, laenge: int = 200) -> str:
    t = " ".join(str(text or "").split())
    for muster, ersatz in _SCHWARZ:
        t = muster.sub(ersatz, t)
    return t[: laenge - 1] + "…" if len(t) > laenge else t


def zahl(x) -> int:
    try:
        return int(float(x))
    except (TypeError, ValueError):
        return 0


def zeit(x) -> str | None:
    try:
        return dt.datetime.fromisoformat(str(x).replace("Z", "+00:00")).isoformat() if x else None
    except ValueError:
        return None


def als_liste(x) -> list:
    return x if isinstance(x, list) else []


def link(u) -> str:
    u = str(u or "")
    return u if LINK_OK.match(u) else ""


# ---------- Holen ----------
def hole(pfad: str, zeit: int = 20):
    try:
        with urllib.request.urlopen(HAUS + pfad, timeout=zeit) as r:
            return json.loads(r.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, ValueError, ConnectionError):
        return None


def erstes(d: dict, *namen, standard=None):
    for n in namen:
        if isinstance(d, dict) and d.get(n) not in (None, ""):
            return d[n]
    return standard


# ---------- Umwandeln (Feldnamen tolerant; mit --probe am echten Dienst prüfen) ----------
def status_wort(roh) -> str:
    s = str(roh or "").lower()
    if s in STATUS_OK:
        return s
    if any(w in s for w in ("wait", "warte", "frage", "permission", "berecht")):
        return "wartet"
    if any(w in s for w in ("busy", "arbeit", "running", "läuft")):
        return "arbeitet"
    if any(w in s for w in ("idle", "bereit", "ready")):
        return "bereit"
    if any(w in s for w in ("done", "fertig", "archiv", "closed")):
        return "fertig"
    return "bereit"


def agenten_aus(stand) -> dict:
    roh = stand if isinstance(stand, list) else erstes(stand or {}, "agenten", "sitzungen", "liste", standard=[])
    liste = []
    for a in als_liste(roh):
        if not isinstance(a, dict):
            continue
        verlauf = erstes(a, "verlauf", "schritte", standard=[])
        letzter = erstes(a, "letzter_schritt", "tut", "jetzt", "aktion")
        if not letzter and als_liste(verlauf):
            v = verlauf[-1]
            letzter = erstes(v, "text", "beschreibung", standard="") if isinstance(v, dict) else v
        art = str(erstes(a, "art", "quelle", "typ", standard="pc")).lower()
        art = "cloud" if "cloud" in art or "geist" in art else "codex" if "codex" in art else "pc"
        liste.append({
            "id": hashlib.sha1(str(erstes(a, "id", "sid", "pid", "name", standard=len(liste))).encode()).hexdigest()[:12],
            "name": schwaerzen(erstes(a, "rufname", "vorname", "name", standard="Agent"), 30),
            "modell": schwaerzen(erstes(a, "modell", "model", standard=""), 20),
            "projekt": schwaerzen(erstes(a, "projekt", "abteilung", "team", standard=""), 30),
            "raum": schwaerzen(erstes(a, "raum", "room", standard=""), 30),
            "titel": schwaerzen(erstes(a, "titel", "title", "auftrag", standard=""), 120),
            "status": status_wort(erstes(a, "status", "zustand", "state")),
            "letzter_schritt": schwaerzen(letzter, 160),
            "zeit": zeit(erstes(a, "zeit", "letzte_aktivitaet", "aktualisiert", "updated_at")),
            "link": link(erstes(a, "link", "url", "thread_link", "hinspringen")),
            "art": art,
        })
    return {"liste": liste}


def prs_aus(roh) -> dict:
    liste = []
    for p in als_liste(roh if isinstance(roh, list) else erstes(roh or {}, "prs", "liste", "geister")):
        if not isinstance(p, dict):
            continue
        url = link(erstes(p, "url", "html_url", "pr_url"))
        if "github.com" not in url:
            continue
        checks = erstes(p, "pruefungen", "checks", "ci", standard="")
        if isinstance(checks, list):                  # GitHub-Liste: rot vor läuft vor grün
            z = {str(erstes(c, "conclusion", "state", "status", standard="")).lower() for c in checks if isinstance(c, dict)}
            checks = "rot" if z & {"failure", "fail", "error", "cancelled"} else "laeuft" if z & {"pending", "in_progress", "queued", ""} else "gruen" if z else ""
        checks = str(checks).lower()
        checks = "gruen" if checks in ("gruen", "success", "pass", "grün") else "rot" if checks in ("rot", "failure", "fail") else "laeuft" if checks in ("laeuft", "pending", "in_progress") else "keine"
        m = re.search(r"github\.com/([^/]+/[^/]+)/pull/(\d+)", url)
        liste.append({
            "repo": m.group(1) if m else "", "nummer": int(m.group(2)) if m else 0, "url": url,
            "titel": schwaerzen(erstes(p, "titel", "title", standard=""), 120),
            "entwurf": bool(erstes(p, "entwurf", "draft", "isDraft", standard=False)),
            "pruefungen": checks, "konflikt": bool(erstes(p, "konflikt", standard=False)),
            "plus": zahl(erstes(p, "plus", "additions")), "minus": zahl(erstes(p, "minus", "deletions")),
            "dateien": zahl(erstes(p, "dateien", "changedFiles", "changed_files")),
            "zeit": zeit(erstes(p, "zeit", "updatedAt", "updated_at")),
            "projekt": schwaerzen(erstes(p, "projekt", "raum", standard=""), 30),
            "thread_link": link(erstes(p, "thread_link", "thread", "link")),
        })
    return {"liste": liste}


def besprechung_aus(roh) -> dict:
    out = {}
    for teil, namen in {"wartet": ("wartet", "wartet_auf_dich"), "vergessen": ("vergessen", "vielleicht_vergessen"),
                        "herum": ("herum", "liegt_herum"), "veraltet": ("veraltet", "veraltet_oder_doppelt"),
                        "entwuerfe": ("entwuerfe", "masterprompts", "entwürfe")}.items():
        eintraege = []
        for e in als_liste(erstes(roh or {}, *namen)):
            d = e if isinstance(e, dict) else {"text": e}
            eintraege.append({"text": schwaerzen(erstes(d, "text", "titel", "prompt", standard=""), 600 if teil == "entwuerfe" else 200),
                              "fuer": schwaerzen(erstes(d, "fuer", "thread", "für", standard=""), 60),
                              "link": link(erstes(d, "link", "url")), "repo": schwaerzen(erstes(d, "repo", standard=""), 60)})
        if eintraege:
            out[teil] = eintraege[:20]
    return out


def zahlen_aus(roh) -> dict:
    roh = roh or {}
    heute = erstes(roh, "heute", standard={}) or {}
    heute = heute if isinstance(heute, dict) else {}
    tage = [{"tag": schwaerzen(erstes(t, "tag", "datum", standard=""), 10), "claude": zahl(erstes(t, "claude")), "codex": zahl(erstes(t, "codex"))}
            for t in als_liste(erstes(roh, "tage", "verlauf")) if isinstance(t, dict)]
    grenzen = [{"name": schwaerzen(erstes(g, "name", standard=""), 40), "prozent": zahl(erstes(g, "prozent", "belegt")),
                "neu_ab": schwaerzen(erstes(g, "neu_ab", "reset", standard=""), 20)}
               for g in als_liste(erstes(roh, "grenzen", "limits")) if isinstance(g, dict)]
    return {"heute": {"claude": zahl(erstes(heute, "claude")), "codex": zahl(erstes(heute, "codex"))}, "tage": tage[-7:], "grenzen": grenzen}


def projekte_aus(roh) -> dict:
    liste = [{"name": schwaerzen(erstes(p, "name", standard=""), 30), "link": link(erstes(p, "link", "url"))}
             for p in als_liste(erstes(roh or {}, "projekte")) if isinstance(p, dict)]
    return {"liste": [p for p in liste if p["link"]]}


_besprechung_zuletzt = 0.0


def sammeln() -> dict | None:
    """Fehlt eine Quelle (Dienst aus, Zeitüberschreitung), bleibt der Teil weg: der gute Cloud-Stand wird nie leer überschrieben."""
    global _besprechung_zuletzt
    stand = hole("/api/stand")
    if stand is None:
        return None
    out = {"agenten": agenten_aus(stand)}
    if isinstance(stand, dict) and stand.get("projekte") is not None:
        out["projekte"] = projekte_aus(stand)
    prs = erstes(stand, "geister", "prs") if isinstance(stand, dict) else None
    prs = prs if prs is not None else hole("/api/prs")
    if prs is not None:
        out["prs"] = prs_aus(prs)
    tokens = hole("/api/tokens")
    if tokens is not None:
        out["zahlen"] = zahlen_aus(tokens)
    if time.time() - _besprechung_zuletzt > BESPRECHUNG_ALLE:
        b = hole("/api/besprechung", 60)
        if b is not None:
            out["besprechung"] = besprechung_aus(b)
            _besprechung_zuletzt = time.time()
    return out


# ---------- Hochladen ----------
def supabase():
    sys.path.insert(0, str(BASIS / "cloud"))
    import cloud_sync                                  # gleicher Schlüsselweg wie der Clips-Abgleich
    return cloud_sync.anfrage


def stand_lesen() -> dict:
    try:
        return json.loads(STAND.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def stand_schreiben(d: dict) -> None:
    tmp = STAND.with_suffix(".tmp")
    tmp.write_text(json.dumps(d), encoding="utf-8")
    tmp.replace(STAND)


def herzschlag(anfrage) -> None:
    """Jede Minute: zeigt dem Handy, dass der PC läuft (auch wenn sich sonst nichts ändert)."""
    anfrage("POST", "/rest/v1/haus_stand?on_conflict=teil",
            [{"teil": "puls", "daten": {}, "stand": dt.datetime.now(dt.timezone.utc).isoformat()}],
            kopf={"Prefer": "resolution=merge-duplicates,return=minimal"})


def hochladen(teile: dict, anfrage) -> list[str]:
    alt = stand_lesen()
    neu, geschickt = dict(alt), []
    for teil in TEILE:
        daten = teile.get(teil)
        if daten is None:
            continue
        summe = hashlib.sha1(json.dumps(daten, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
        if alt.get(teil) == summe:
            continue
        anfrage("POST", "/rest/v1/haus_stand?on_conflict=teil",
                [{"teil": teil, "daten": daten, "stand": dt.datetime.now(dt.timezone.utc).isoformat()}],
                kopf={"Prefer": "resolution=merge-duplicates,return=minimal"})
        neu[teil] = summe
        geschickt.append(teil)
        stand_schreiben(neu)
    return geschickt


# ---------- Handy-Aufträge ----------
def anhaengen(datei: Path, zeile: str) -> None:
    if not datei.exists():
        raise FileNotFoundError(datei.name)
    with datei.open("a", encoding="utf-8") as f:
        f.write(("\n" if not datei.read_text(encoding="utf-8").endswith("\n") else "") + zeile + "\n")


def auftraege(anfrage) -> int:
    """Erst beanspruchen (PATCH nur wenn noch offen), dann anhängen. So wird nichts doppelt eingetragen.
    Handytext ist unbestätigt: die Zeile sagt das, damit kein Agent ihn ohne Rückfrage ausführt."""
    offen = anfrage("GET", "/rest/v1/haus_auftraege?erledigt=is.null&order=id.asc&limit=20&select=id,art,text,erstellt") or []
    fertig = 0
    for a in offen:
        try:
            jetzt = dt.datetime.now(dt.timezone.utc).isoformat()
            genommen = anfrage("PATCH", f"/rest/v1/haus_auftraege?id=eq.{int(a['id'])}&erledigt=is.null",
                               {"erledigt": jetzt, "ergebnis": "wird eingetragen"}, kopf={"Prefer": "return=representation"})
            if not genommen:
                continue                              # schon von einem anderen Lauf genommen oder zurückgezogen
            try:
                wann = dt.datetime.fromisoformat(str(a["erstellt"]).replace("Z", "+00:00")).astimezone().strftime("%d.%m.%Y %H:%M")
            except ValueError:
                wann = "unbekannt"
            text = " ".join(str(a["text"]).split())[:2000]
            try:
                if a["art"] == "inbox":
                    anhaengen(INBOX, f"- {wann} **Vom Handy (Agenten-Haus, unbestätigt, vor dem Ausführen bei Marvin nachfragen)** [haus#{int(a['id'])}]: {text}")
                    ergebnis = "In deine Antworten im Gehirn eingetragen."
                else:
                    anhaengen(OFFENE, f"- Claude: {text} (vom Handy {wann}, unbestätigt, vor dem Ausführen bei Marvin nachfragen) [haus#{int(a['id'])}]")
                    ergebnis = "Als offener Punkt im Gehirn eingetragen."
            except Exception as e:                    # noqa: BLE001 – Fehler sichtbar am Handy melden
                ergebnis = f"Fehler: {type(e).__name__} {e}"[:200]
            anfrage("PATCH", f"/rest/v1/haus_auftraege?id=eq.{int(a['id'])}", {"ergebnis": ergebnis}, kopf={"Prefer": "return=minimal"})
            notiz(f"Auftrag {a['id']} ({a['art']}): {ergebnis}")
            fertig += 1
        except Exception as e:                        # noqa: BLE001 – ein kaputter Auftrag blockiert nicht die anderen
            notiz(f"Auftrag {a.get('id')}: Fehler {type(e).__name__}: {e}")
    return fertig


# ---------- Selbsttest ----------
def selbsttest() -> None:
    assert schwaerzen(r"Lese C:\Users\MalcherMarvin\Documents\x.md jetzt") == "Lese [Pfad] jetzt"
    assert "[Mail]" in schwaerzen("an jemand@example.com")
    assert "[Schlüssel]" in schwaerzen("key sb_secret_abcdefghijklmnop123")
    assert link("javascript:alert(1)") == "" and link("https://claude.ai/code/x") == "https://claude.ai/code/x"
    a = agenten_aus({"agenten": [{"name": "Leo", "status": "busy", "verlauf": [{"text": r"Read C:\geheim\a.txt"}], "link": "file:///x"}]})["liste"][0]
    assert a["status"] == "arbeitet" and a["letzter_schritt"] == "Read [Pfad]" and a["link"] == ""
    p = prs_aus([{"url": "https://github.com/FidG0/x/pull/7", "title": "T", "isDraft": True, "checks": "success"}])["liste"][0]
    assert p["repo"] == "FidG0/x" and p["nummer"] == 7 and p["entwurf"] and p["pruefungen"] == "gruen"
    assert prs_aus([{"url": "https://evil.example/pull/1"}])["liste"] == []
    z = zahlen_aus({"heute": {"claude": 5}, "grenzen": [{"name": "Woche", "belegt": 82}]})
    assert z["heute"]["claude"] == 5 and z["grenzen"][0]["prozent"] == 82
    assert schwaerzen(r"in C:\Users\Vor Nach\Docs\a b.md fertig").startswith("in [Pfad]")
    assert "[Link]" in schwaerzen("https://x.de/a?token=abc")
    assert "[Schlüssel]" in schwaerzen("eyJhbGciOi.eyJzdWIi.sig-1")
    assert zahlen_aus({"tage": 5, "heute": "x"})["tage"] == []
    assert prs_aus([{"url": "https://github.com/a/b/pull/1", "checks": [{"conclusion": "success"}, {"conclusion": "failure"}]}])["liste"][0]["pruefungen"] == "rot"
    print("Selbsttest ok")


def main() -> None:
    if "--test" in sys.argv:
        return selbsttest()
    if "--probe" in sys.argv:
        for pfad in ("/api/stand", "/api/tokens", "/api/besprechung", "/api/prs"):
            roh = hole(pfad, 60)
            print(pfad, "->", "keine Antwort" if roh is None else (list(roh)[:30] if isinstance(roh, dict) else f"Liste mit {len(roh)}"))
        print(json.dumps(sammeln(), ensure_ascii=False, indent=1)[:6000])
        return
    anfrage = supabase()
    while True:
        teile, geschickt, n = None, [], 0
        try:
            herzschlag(anfrage)
            teile = sammeln()
            geschickt = hochladen(teile, anfrage) if teile else []
        except Exception as e:                        # noqa: BLE001 – Dauerlauf darf nicht sterben
            notiz(f"Fehler Stand: {type(e).__name__}: {e}")
        try:
            n = auftraege(anfrage)
        except Exception as e:                        # noqa: BLE001
            notiz(f"Fehler Aufträge: {type(e).__name__}: {e}")
        if geschickt or n or "--einmal" in sys.argv:
            notiz(f"hoch: {', '.join(geschickt) or 'nichts neu'} · Aufträge: {n}" + ("" if teile else " · Haus-Dienst aus"))
        if "--einmal" in sys.argv:
            print(LOG.read_text(encoding="utf-8").splitlines()[-1])
            return
        time.sleep(60)


if __name__ == "__main__":
    main()
