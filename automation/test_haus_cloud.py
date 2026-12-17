import unittest
import haus_cloud as h

BERICHT = """Projekt-Check 17.12. 21:07: 27/37 grün

## Clips: 7/10 grün

- 🟢 **Anweisung gebaut**: ok
- 🔴 **Offene Punkte**: 102 offen, 60 ohne [[Notiz|Name]]
## Zentrale: 5/8 grün
- 🔴 **Links**: 2 tote Links
"""
POST = """# Postfach Clips
## Offen
- [ ] 2026-12-17 20:40 | von: Chef | art: Auftrag | Besprechung bauen. Ansehen: [[X|Haus]] ghp_abcdefghijklmnopqrstuv
- [ ] 2026-12-17 20:41 | von: Roblox | art: Frage | Darf ich?
- [x] 2026-12-16 10:00 | von: Chef | art: Auftrag | erledigt
## Erledigt
- [ ] 2026-12-01 10:00 | von: Chef | art: Auftrag | zählt nicht
"""


class T(unittest.TestCase):
    def test_check(self):
        c = h.check_lesen(BERICHT)
        self.assertEqual(c["projekte"]["Clips"]["gruen"], 7)
        self.assertEqual(c["projekte"]["Zentrale"]["gesamt"], 8)
        self.assertIn("Name", c["projekte"]["Clips"]["rot"][0])
        self.assertNotIn("[[", c["projekte"]["Clips"]["rot"][0])

    def test_post(self):
        p = h.post_lesen(POST)
        self.assertEqual(len(p), 2)
        self.assertEqual(p[0]["art"], "Auftrag")
        self.assertIn("[Schlüssel]", p[0]["text"])
        self.assertNotIn("ghp_", p[0]["text"])

    def test_leer(self):
        self.assertEqual(h.post_lesen(None), [])
        self.assertEqual(h.check_lesen(None)["projekte"], {})
        self.assertEqual(h.entscheidungen_lesen("x"), [])

    def test_entscheidungen(self):
        t = "## Entscheidungen des Chefs\n(x)\n- a\n- b\n## PRs\n- c"
        self.assertEqual(h.entscheidungen_lesen(t), ["b", "a"])


if __name__ == "__main__":
    unittest.main()
