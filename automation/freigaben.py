"""Liest die Entscheidungen aus der Handy-App (Studio) für den Upload am PC. Schreibt und postet nichts.

  python freigaben.py                     alle Entscheidungen, je Folge und Fassung zählt die neueste
  python freigaben.py <Titel> <Datei>     Rückgabe 0 nur, wenn es für genau diese Datei ein gültiges Ja gibt
Ein Ja ohne passende Datei gilt nicht: die Fassung ist der Anfang der sha256 der fertigen Datei (studio_medien.fassung).
Zeilen kann nur ein angemeldetes, erlaubtes Konto anlegen (Regel der Tabelle haus_auftraege).
"""
import re
import sys

MUSTER = re.compile(r"^(Freigabe|Ablehnung) aus dem Studio: (?:Ja|Nein) für „(.+)“, .*?\[([0-9a-f]{12})\]")


def entscheidungen(zeilen):
    aus = {}
    for z in sorted(zeilen, key=lambda z: z["id"]):
        m = MUSTER.match(z.get("text") or "")
        if m and z.get("von"):
            aus[(m[2], m[3])] = {"ja": m[1] == "Freigabe", "zeit": z["erstellt"], "id": z["id"]}
    return aus


def main():
    import lib
    from studio_medien import fassung
    e = entscheidungen(lib.Supabase().holen("haus_auftraege", "select=id,text,erstellt,von&text=like.*aus%20dem%20Studio*&order=id.desc&limit=500"))
    if len(sys.argv) == 3:
        d = e.get((sys.argv[1], fassung(sys.argv[2])))
        print("JA" if d and d["ja"] else "NEIN" if d else "KEINE ENTSCHEIDUNG für diese Datei", d or "")
        sys.exit(0 if d and d["ja"] else 1)
    for (titel, f), d in e.items():
        print("Ja  " if d["ja"] else "Nein", d["zeit"][:16], f, titel)


if __name__ == "__main__":
    main()
