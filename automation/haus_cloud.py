"""Cloud-Teil fürs Agenten-Haus (17.12.2026): läuft ohne Marvins PC.

Holt aus dem privaten Gehirn (FidG0/gehirn, main) den Projekt-Check und die Projekt-Postfächer,
dazu alle offenen Pull Requests von FidG0, und schreibt alles als Teil "cloud" nach Supabase haus_stand.
Die Haus-Seite zeigt ihn, wenn der PC-Spiegel alt ist ("PC aus, Stand aus der Cloud").

Umgebung (GitHub-Aktion haus-cloud.yml):
  SUPABASE_SECRET   Secret-Key (gibt es schon im Repo)
  GEHIRN_LESEN      fein granularer GitHub-Token NUR LESEN: Contents und Pull requests, alle Repos von FidG0
                    (Marvin legt ihn an, Anleitung docs/haus-cloud.md). Fehlt er: nur Hinweis, kein Fehler.
  --probe           nichts schreiben, Ergebnis als JSON ausgeben (Tests)
Liest nur, schreibt nur die eine Zeile haus_stand.teil = 'cloud'. Gibt nie Inhalte ins Log aus.
"""
import datetime as dt
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

SUPABASE_URL = (os.environ.get("SUPABASE_URL") or "https://ycmecdixsdfhcspqeinw.supabase.co").rstrip("/")
GEHIRN = "FidG0/gehirn"
PROJEKTE = ("Clips", "Roblox", "Klavier", "Chef")
KURZ = 160


def _get(url, token, roh=False):
    kopf = {"Accept": "application/vnd.github.raw" if roh else "application/vnd.github+json", "User-Agent": "haus-cloud"}
    if token:
        kopf["Authorization"] = f"Bearer {token}"
    with urllib.request.urlopen(urllib.request.Request(url, headers=kopf), timeout=60) as r:
        t = r.read().decode("utf-8", "replace")
    return t if roh else json.loads(t)


def datei(pfad, token):
    url = f"https://api.github.com/repos/{GEHIRN}/contents/{urllib.parse.quote(pfad)}?ref=main"
    try:
        return _get(url, token, roh=True)
    except urllib.error.HTTPError:
        return None


def kurz(text, n=KURZ):
    text = re.sub(r"\[\[([^\]|]*\|)?([^\]]*)\]\]", r"\2", text or "")
    text = re.sub(r"(?:sk|pk|sb|ghp|gho|github_pat)[-_][A-Za-z0-9_\-]{12,}", "[Schlüssel]", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= n else text[: n - 1] + "…"


def check_lesen(text):
    """Projekt-Check-Bericht -> {kopf, projekte: {name: {gruen, gesamt, rot: [..]}}}"""
    out = {"kopf": "", "projekte": {}}
    if not text:
        return out
    m = re.search(r"^Projekt-Check .*$", text, re.M)
    out["kopf"] = m.group(0) if m else ""
    for block in re.split(r"^## ", text, flags=re.M)[1:]:
        kopf, _, rest = block.partition("\n")
        m = re.match(r"(\w+): (\d+)/(\d+) grün", kopf)
        if not m:
            continue
        rot = [kurz(re.sub(r"^- 🔴 ", "", z).replace("**", ""), 120) for z in rest.splitlines() if z.startswith("- 🔴")]
        out["projekte"][m.group(1)] = {"gruen": int(m.group(2)), "gesamt": int(m.group(3)), "rot": rot}
    return out


def post_lesen(text):
    """Postfach -> offene Einträge (Datum, von, art, text)"""
    offen = []
    if not text:
        return offen
    teil = text.split("## Offen", 1)[-1].split("\n## ", 1)[0]
    for z in teil.splitlines():
        m = re.match(r"^- \[ \] (\S+ \S+) \| von: ([^|]+)\| art: (\w+) \| (.*)$", z)
        if m:
            offen.append({"zeit": m.group(1), "von": kurz(m.group(2), 40), "art": m.group(3), "text": kurz(m.group(4))})
    return offen


def entscheidungen_lesen(text, n=5):
    if not text or "## Entscheidungen des Chefs" not in text:
        return []
    teil = text.split("## Entscheidungen des Chefs", 1)[1].split("\n## ", 1)[0]
    zeilen = [z[2:] for z in teil.splitlines() if re.match(r"^- \d{4}-\d\d-\d\d \d\d:\d\d \|", z)]
    zeilen.sort(key=lambda z: z[:16], reverse=True)   # neueste zuerst, egal wie das Postfach sortiert ist
    return [kurz(z) for z in zeilen[:n]]


def prs_lesen(token):
    if not token:
        return None
    q = urllib.parse.urlencode({"q": "is:pr is:open user:FidG0", "per_page": 100})
    items = _get(f"https://api.github.com/search/issues?{q}", token).get("items", [])
    jetzt = dt.datetime.now(dt.timezone.utc)
    out = []
    for i in items:
        alter_h = (jetzt - dt.datetime.fromisoformat(i["created_at"].replace("Z", "+00:00"))).total_seconds() / 3600
        out.append({"repo": i["repository_url"].split("/repos/")[-1], "nummer": i["number"], "titel": kurz(i["title"], 90),
                    "link": i["html_url"] if i["html_url"].startswith("https://github.com/") else None,
                    "entwurf": bool(i.get("draft")), "alter_h": round(alter_h, 1)})
    return sorted(out, key=lambda x: -x["alter_h"])


def sammeln(token):
    check = check_lesen(datei("00 Inbox/Projekt-Check.md", token))
    chef = datei("00 Inbox/Projekt-Post/Chef.md", token)
    projekte = []
    for name in PROJEKTE:
        post = post_lesen(datei(f"00 Inbox/Projekt-Post/{name}.md", token))
        c = check["projekte"].get("Zentrale" if name == "Chef" else name, {})
        projekte.append({"name": name, "gruen": c.get("gruen"), "gesamt": c.get("gesamt"), "rot": c.get("rot", []),
                         "post_offen": len(post), "auftraege": [p for p in post if p["art"] == "Auftrag"][:5],
                         "fragen": [p for p in post if p["art"] in ("Frage", "Bitte")][:5]})
    prs = prs_lesen(token)
    return {"stand": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "check_kopf": check["kopf"],
            "projekte": projekte, "chef_entscheidungen": entscheidungen_lesen(chef),
            "prs": prs, "prs_alt": None if prs is None else sum(1 for p in prs if p["alter_h"] > 24),
            "hinweis": None if token else "GEHIRN_LESEN fehlt: Gehirn und PRs nicht lesbar"}


def schreiben(daten):
    key = os.environ["SUPABASE_SECRET"]
    req = urllib.request.Request(f"{SUPABASE_URL}/rest/v1/haus_stand?on_conflict=teil", method="POST",
                                 data=json.dumps({"teil": "cloud", "daten": daten, "stand": daten["stand"]}).encode(),
                                 headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json",
                                          "Prefer": "resolution=merge-duplicates,return=minimal"})
    urllib.request.urlopen(req, timeout=60).read()


def main():
    token = os.environ.get("GEHIRN_LESEN", "").strip() or None
    daten = sammeln(token)
    if "--probe" in sys.argv:
        print(json.dumps(daten, ensure_ascii=False, indent=1))
        return
    schreiben(daten)
    # Nur Zahlen ins Log, keine Inhalte (Repo ist öffentlich)
    print(f"cloud geschrieben: {len(daten['projekte'])} Projekte, PRs {'?' if daten['prs'] is None else len(daten['prs'])}, "
          f"alt {daten['prs_alt']}, Hinweis: {daten['hinweis'] or 'keiner'}")


if __name__ == "__main__":
    main()
