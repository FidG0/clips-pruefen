"""Nur lesen: Status der offenen Buffer-Beiträge, Ergebnis privat nach info.studio_stopp_probe. Log ohne Inhalte."""
import json
import lib
b, sb, aus = lib.Buffer(), lib.Supabase(), []
for o in b.gql("query{account{organizations{id name}}}")["account"]["organizations"]:
    ch = b.gql("query{channels(input:{organizationId:%s}){id service}}" % json.dumps(o["id"]))["channels"]
    for k in ch:
        for st in ("scheduled", "sending", "needs_approval", "draft", "error"):
            d = b.gql("query{posts(first:50,input:{organizationId:%s,filter:{status:[%s],channelIds:[%s]}}){edges{node{id status dueAt text}}}}" % (json.dumps(o["id"]), st, json.dumps([k["id"]])[1:-1]))["posts"]["edges"]
            aus.append([k["service"], st, [(e["node"]["status"], e["node"]["dueAt"], e["node"]["text"][:30]) for e in d]])
sb.info_schreiben("studio_stopp_probe", aus)
print("ok", len(aus))
