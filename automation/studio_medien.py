"""Legt Titelbild und kleine Videofassung einer geplanten Folge für das Krumm Studio ab (läuft am PC, braucht ffmpeg).

Aufruf: python studio_medien.py <YouTube-Kennung oder genauer Titel aus dem Plan> <Videodatei> [--probe]
Speicher: privater Bucket "vorschau", Ordner studio/. Zuordnung in info.studio_medien. Veröffentlicht nichts.
Die Fassung (sha256 der Originaldatei) steht im Dateinamen: ein Ja gilt nur für genau diese Datei.
"""
import hashlib
import pathlib
import re
import subprocess
import sys
import tempfile

import lib

BUCKET = "vorschau"


def fassung(datei):
    h = hashlib.sha256()
    with open(datei, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()[:12]


def eintrag(kennung, f):
    stamm = f"studio/{re.sub(r'[^A-Za-z0-9]+', '_', kennung)[:40]}__{f}"
    return {"b": stamm + ".jpg", "v": stamm + ".mp4", "f": f}


def klein(quelle, ordner):
    v, b = ordner / "v.mp4", ordner / "b.jpg"
    leise = {"creationflags": 0x4000} if sys.platform == "win32" else {}      # niedrige Priorität
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-threads", "4", "-i", str(quelle), "-vf", "scale=-2:640", "-r", "30", "-c:v", "libx264", "-preset", "veryfast",
                    "-crf", "29", "-maxrate", "700k", "-bufsize", "1400k", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "80k", "-movflags", "+faststart", str(v)], check=True, **leise)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "1.2", "-i", str(quelle), "-frames:v", "1", "-vf", "scale=360:640:force_original_aspect_ratio=increase,crop=360:640",
                    "-q:v", "4", str(b)], check=True, **leise)
    return v, b


def main():
    kennung, quelle = sys.argv[1], pathlib.Path(sys.argv[2])
    e = eintrag(kennung, fassung(quelle))
    with tempfile.TemporaryDirectory() as t:
        v, b = klein(quelle, pathlib.Path(t))
        print(e, f"{v.stat().st_size / 1e6:.1f} MB")
        if "--probe" in sys.argv:
            return
        sb = lib.Supabase()
        for datei, pfad, typ in ((v, e["v"], "video/mp4"), (b, e["b"], "image/jpeg")):
            lib._roh(f"{sb.url}/storage/v1/object/{BUCKET}/{pfad}", "POST", datei.read_bytes(), {**sb.kopf, "Content-Type": typ, "x-upsert": "true"})
        alle = sb.info_lesen("studio_medien", {}) or {}
        alle[kennung] = e
        sb.info_schreiben("studio_medien", alle)


if __name__ == "__main__":
    main()
