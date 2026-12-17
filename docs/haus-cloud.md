# Agenten-Haus: Cloud-Teil (läuft bei PC aus)

Stand 17.12.2026, Entwurf. Plan im Gehirn: "90 Meta/Agenten-Haus alle Projekte und ohne PC 17-12.md".

Was es tut: Alle 30 Minuten holt eine GitHub-Aktion den Projekt-Check, die vier Projekt-Postfächer und die letzten
Chef-Entscheidungen aus dem Gehirn sowie alle offenen Pull Requests von FidG0 und schreibt sie als Teil `cloud`
nach Supabase. Kosten: 0 € (öffentliches Repo, GitHub-Aktionen gratis; Supabase Free).

## Was Marvin einmal machen muss (nach dem Mergen)
1. In Supabase den SQL Editor öffnen, den Inhalt von `docs/haus-cloud.sql` einfügen und auf Run drücken.
2. Auf GitHub unter Einstellungen, Developer settings, Fine-grained tokens einen neuen Token anlegen:
   Name "Haus lesen", Ablauf 1 Jahr, Zugriff "All repositories" von FidG0, Rechte nur **Contents: Read-only**
   und **Pull requests: Read-only**. Den Token kopieren.
3. Im Repo clips-pruefen unter Settings, Secrets and variables, Actions ein neues Secret `GEHIRN_LESEN` anlegen und den Token einfügen.
Claude tippt keine Schlüssel. Ohne Schritt 2 und 3 läuft die Aktion trotzdem, meldet aber nur "GEHIRN_LESEN fehlt".

## Sicherheit
- Der Token kann nur lesen. Er liegt nur als GitHub-Secret, nie im Code.
- Das Log zeigt nur Zahlen (Repo ist öffentlich).
- Lesen in Supabase darf weiter nur Marvins Konto (Regel "haus_stand lesen" bleibt).
- Zurückdrehen: `select cron.unschedule('haus-cloud-30min');`

## Danach
Die Haus-Seite bekommt den Reiter "Projekte" (Variante nach Marvins Wahl) und zeigt den Cloud-Teil, wenn der PC-Spiegel älter als 10 Minuten ist.
