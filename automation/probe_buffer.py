"""Nur lesen: Aufbau der Kommentar-Schnittstelle von Buffer, Ergebnis privat nach info.studio_stopp_probe. Log ohne Inhalte."""
import lib
b, sb = lib.Buffer(), lib.Supabase()
T = "name kind ofType{name kind ofType{name kind ofType{name kind}}}"
s = b.gql("{__schema{queryType{fields{name args{name type{%s}} type{%s}}} mutationType{fields{name args{name type{%s}}}} types{name kind enumValues{name} inputFields{name type{%s}} fields{name type{%s}} possibleTypes{name}}}}" % (T, T, T, T, T))["__schema"]
sb.info_schreiben("studio_stopp_probe", {"q": s["queryType"], "m": [f for f in s["mutationType"]["fields"] if "ngagement" in f["name"]], "t": [t for t in s["types"] if not t["name"].startswith("__")]})
print("ok")
