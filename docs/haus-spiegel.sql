-- Agenten-Haus Spiegel (15.12.2026). Einmal im Supabase SQL Editor ausführen (Run), Projekt ycmecdixsdfhcspqeinw.
-- Baut auf supabase_einrichtung.sql auf (Tabelle erlaubt, Funktion ist_erlaubt). Ändert keine bestehende Tabelle.
-- Lesen nur für Konten in "erlaubt" (Marvin). Schreiben des Stands nur der PC mit dem Secret-Key (umgeht Zeilenschutz).

-- 1. Der letzte Stand des Hauses: eine Zeile je Teil (agenten, prs, besprechung, zahlen), Inhalt als JSON.
create table if not exists public.haus_stand (
  teil text primary key check (teil in ('agenten', 'prs', 'besprechung', 'zahlen', 'projekte', 'puls')),   -- puls = Herzschlag jede Minute
  daten jsonb not null default '{}'::jsonb,
  stand timestamptz not null default now()
);

-- 2. Aufträge vom Handy, die der PC beim nächsten Abgleich abarbeitet.
--    inbox   = Zeile in "00 Inbox/Marvin Antworten.md" (lesen alle Threads beim Start)
--    aufgabe = Satz "Claude: ..." in "Business/85 Aufgaben/Business Offene Punkte.md"
create table if not exists public.haus_auftraege (
  id bigint generated always as identity primary key,
  art text not null check (art in ('inbox', 'aufgabe')),
  text text not null check (char_length(text) between 3 and 2000),
  erstellt timestamptz default now(),
  erledigt timestamptz,
  ergebnis text,
  von uuid default auth.uid()
);

alter table public.haus_stand enable row level security;
alter table public.haus_auftraege enable row level security;

drop policy if exists "haus_stand lesen" on public.haus_stand;
create policy "haus_stand lesen" on public.haus_stand for select to authenticated using (public.ist_erlaubt());

drop policy if exists "haus_auftraege lesen" on public.haus_auftraege;
create policy "haus_auftraege lesen" on public.haus_auftraege for select to authenticated using (public.ist_erlaubt());

drop policy if exists "haus_auftraege anlegen" on public.haus_auftraege;
create policy "haus_auftraege anlegen" on public.haus_auftraege for insert to authenticated
  with check (public.ist_erlaubt() and erledigt is null and ergebnis is null and von = auth.uid()
    and erstellt > now() - interval '5 minutes'
    and (select count(*) from public.haus_auftraege o where o.erledigt is null) < 50);   -- Flutbremse

-- Zurückziehen, solange der PC ihn noch nicht abgearbeitet hat.
drop policy if exists "haus_auftraege offene loeschen" on public.haus_auftraege;
create policy "haus_auftraege offene loeschen" on public.haus_auftraege for delete to authenticated
  using (public.ist_erlaubt() and erledigt is null and von = auth.uid());

-- Kein update und kein insert auf haus_stand für Handy-Konten: dafür gibt es absichtlich keine Policy.
-- Prüfen nach dem Ausführen (ohne Login muss leer kommen):
--   curl "https://ycmecdixsdfhcspqeinw.supabase.co/rest/v1/haus_stand?select=teil" -H "apikey: <publishable>"   -> []
