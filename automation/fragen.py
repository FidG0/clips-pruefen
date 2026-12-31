"""Fragen an Marvin in der Handy-App (Studio): stellen, auf die Antwort warten, schließen. Läuft am PC, postet nichts.

  python fragen.py stellen <kennung> "<Frage>" --thread "<Titel des Threads>" --option "Ja" --option "Nein"
         [--empfehlung "Ja"] [--text "<Erklärung>"] [--bild "<Datei>=<Beschriftung>"] [--video "<Datei>"] [--ansehen]
  python fragen.py warten <kennung> [--stunden 12]              endet mit 0, sobald Marvin geantwortet hat (im Hintergrund starten)
  python fragen.py warten --folge "<Titel>" "<fertige Datei>"   dasselbe für Ja oder Nein zu einer Folge
  python fragen.py schliessen <kennung> "<Ergebnis in einem Satz>"
  python fragen.py offen                                        alle offenen Fragen und Antworten

Jede Frage ist eine eigene Zeile info.studio_frage_<kennung>, so überschreiben sich Threads nicht gegenseitig.
Eine Antwort gilt nur für genau die gesehene Fassung der Frage: ändert sich etwas, ändert sich die Fassung.
--ansehen: alle Antworten außer „Nein…“ gehen erst auf, wenn das Video ganz gelaufen ist (für Freigaben).
"""
import argparse
import datetime as dt
import hashlib
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import time

VOR = "studio_frage_"
MUSTER = re.compile(r"^Antwort aus dem Studio \[([a-z0-9-]+):([0-9a-f]{8})#(\d+|frei)\]: (.*)$", re.S)


def frage_bauen(kennung, frage, thread, optionen, empfehlung="", text="", medien=(), ansehen=False, jetzt=None):
    if not re.fullmatch(r"[a-z0-9-]{3,50}", kennung):
        raise ValueError("Kennung nur aus a-z, 0-9 und Bindestrich")
    if empfehlung and empfehlung not in optionen:
        raise ValueError("Empfehlung muss eine der Optionen sein")
    if not optionen:
        raise ValueError("mindestens eine Option")
    if ansehen and not any(m["art"] == "video" for m in medien):
        raise ValueError("--ansehen braucht ein --video")
    q = {"id": kennung, "frage": frage, "thread": thread, "optionen": list(optionen), "empfehlung": empfehlung, "text": text,
         "medien": list(medien), "ansehen": bool(ansehen)}
    q["ver"] = hashlib.sha256(json.dumps(q, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:8]
    return {**q, "status": "offen", "gestellt": (jetzt or dt.datetime.now(dt.timezone.utc)).isoformat()}


def antwort(q, zeilen):
    """Neueste Antwort eines angemeldeten Kontos auf genau diese Fassung der Frage, sonst None."""
    for z in sorted(zeilen, key=lambda z: -z["id"]):
        m = MUSTER.match(z.get("text") or "")
        if m and z.get("von") and m[1] == q["id"] and m[2] == q["ver"]:
            if m[3] != "frei" and int(m[3]) >= len(q["optionen"]):
                continue
            return {"wahl": None if m[3] == "frei" else q["optionen"][int(m[3])], "text": m[4], "id": z["id"], "zeit": z["erstellt"]}
    return None


def zeilen(sb):
    return sb.holen("haus_auftraege", "select=id,text,erstellt,von&text=like.*aus%20dem%20Studio*&order=id.desc&limit=500")


def ablegen(sb, dateien):
    import lib
    from studio_medien import BUCKET, fassung, klein
    aus, leise = [], {"creationflags": 0x4000} if sys.platform == "win32" else {}
    for art, datei, titel in dateien:
        with tempfile.TemporaryDirectory() as t:
            stamm = f"studio/frage_{fassung(datei)}"
            if art == "video":
                v, b = klein(pathlib.Path(datei), pathlib.Path(t))
                teile = [(v, stamm + ".mp4", "video/mp4"), (b, stamm + ".jpg", "image/jpeg")]
            else:
                b = pathlib.Path(t) / "b.jpg"
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(datei), "-frames:v", "1", "-vf", "scale='min(1080,iw)':-2", "-q:v", "3", str(b)], check=True, **leise)
                teile = [(b, stamm + "_b.jpg", "image/jpeg")]
            for d, pfad, typ in teile:
                lib._roh(f"{sb.url}/storage/v1/object/{BUCKET}/{pfad}", "POST", d.read_bytes(), {**sb.kopf, "Content-Type": typ, "x-upsert": "true"})
        aus.append({"art": art, "p": teile[0][1], "b": teile[-1][1], "titel": titel})
    return aus


def main():
    import lib
    a = argparse.ArgumentParser()
    u = a.add_subparsers(dest="tu", required=True)
    s = u.add_parser("stellen"); s.add_argument("kennung"); s.add_argument("frage"); s.add_argument("--thread", required=True)
    s.add_argument("--option", action="append", default=[]); s.add_argument("--empfehlung", default=""); s.add_argument("--text", default="")
    s.add_argument("--bild", action="append", default=[]); s.add_argument("--video", action="append", default=[]); s.add_argument("--ansehen", action="store_true")
    w = u.add_parser("warten"); w.add_argument("kennung", nargs="?"); w.add_argument("--folge", nargs=2); w.add_argument("--stunden", type=float, default=12)
    c = u.add_parser("schliessen"); c.add_argument("kennung"); c.add_argument("ergebnis")
    u.add_parser("offen")
    x, sb = a.parse_args(), lib.Supabase()
    if x.tu == "stellen":
        dateien = [("bild", *(b.split("=", 1) if "=" in b else (b, ""))) for b in x.bild] + [("video", v, "") for v in x.video]
        q = frage_bauen(x.kennung, x.frage, x.thread, x.option, x.empfehlung, x.text, ablegen(sb, dateien), x.ansehen)
        sb.info_schreiben(VOR + x.kennung, q)
        print("steht in der App:", x.kennung, q["ver"])
    elif x.tu == "warten":
        if bool(x.kennung) == bool(x.folge):
            sys.exit("Entweder eine Kennung oder --folge angeben.")
        ende = time.time() + x.stunden * 3600
        if x.folge:
            from freigaben import entscheidungen
            from studio_medien import fassung
            f = fassung(x.folge[1])
        while time.time() < ende:
            try:
                if x.folge:
                    e = entscheidungen(zeilen(sb)).get((x.folge[0], f))
                    if e:
                        print("JA" if e["ja"] else "NEIN", e); return
                else:
                    q = sb.info_lesen(VOR + x.kennung)
                    if not q or q["status"] != "offen":
                        print("Frage ist geschlossen oder fehlt."); sys.exit(2)
                    e = antwort(q, zeilen(sb))
                    if e:
                        print(json.dumps(e, ensure_ascii=False)); return
            except (OSError, RuntimeError) as f2:       # Netz kurz weg: weiter warten
                print("Netzfehler:", type(f2).__name__, file=sys.stderr)
            time.sleep(20)
        print("Noch keine Antwort."); sys.exit(3)
    elif x.tu == "schliessen":
        q = sb.info_lesen(VOR + x.kennung) or sys.exit("Frage gibt es nicht.")
        sb.info_schreiben(VOR + x.kennung, {**q, "status": "zu", "ergebnis": x.ergebnis, "zu": dt.datetime.now(dt.timezone.utc).isoformat()})
        print("geschlossen")
    else:
        z = zeilen(sb)
        for r in sb.holen("info", f"select=wert&schluessel=like.{VOR}*"):
            q = r["wert"]
            if q["status"] == "offen":
                e = antwort(q, z)
                print(q["id"], "|", q["thread"], "|", q["frage"], "|", f"ANTWORT: {e['text']}" if e else "wartet")


if __name__ == "__main__":
    main()
