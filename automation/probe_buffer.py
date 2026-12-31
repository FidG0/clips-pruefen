"""Nur lesen: Aufbau der Buffer-Schnittstelle und offene Posts, Ergebnis privat nach info.studio_stopp_probe. Log ohne Inhalte."""
import json
import lib
b, sb, aus = lib.Buffer(), lib.Supabase(), {}
for t in ("EditPostInput", "CreatePostInput", "PostStatus"):
    d = b.gql('{__type(name:"%s"){inputFields{name type{name kind ofType{name}}} enumValues{name}}}' % t)["__type"]
    aus[t] = d
aus["mut"] = [f["name"] for f in b.gql("{__schema{mutationType{fields{name}}}}")["__schema"]["mutationType"]["fields"]]
aus["orgs"] = []
for o in b.gql("query{account{organizations{id name}}}")["account"]["organizations"]:
    ch = b.gql("query{channels(input:{organizationId:%s}){id name displayName service}}" % json.dumps(o["id"]))["channels"]
    aus["orgs"].append({"kanaele": ch, "posts": b.offene_posts(o["id"], [c["id"] for c in ch])})
sb.info_schreiben("studio_stopp_probe", aus)
print("ok", sum(len(o["posts"]) for o in aus["orgs"]))
