-- Agenten-Haus Cloud-Teil (17.12.2026). Einmal im Supabase SQL Editor ausführen (Run), Projekt ycmecdixsdfhcspqeinw.
-- Baut auf haus-spiegel.sql auf. Ändert nur die erlaubten Teile von haus_stand und legt einen Zeitplan an.

-- 1. Neuer Teil "cloud" (schreibt nur die GitHub-Aktion mit dem Secret-Key, lesen nur Marvins Konto wie bisher).
alter table public.haus_stand drop constraint if exists haus_stand_teil_check;
alter table public.haus_stand add constraint haus_stand_teil_check
  check (teil in ('agenten', 'prs', 'besprechung', 'zahlen', 'projekte', 'puls', 'cloud'));

-- 2. Alle 30 Minuten die Aktion haus-cloud.yml starten (wie posten-15min und zahlen-taeglich).
select cron.unschedule('haus-cloud-30min') where exists (select 1 from cron.job where jobname = 'haus-cloud-30min');
select cron.schedule('haus-cloud-30min', '11,41 * * * *', $$select public.github_dispatch('haus-cloud.yml')$$);

-- Prüfen: select jobname, schedule from cron.job;  -> haus-cloud-30min steht drin
-- Zurück: select cron.unschedule('haus-cloud-30min');
