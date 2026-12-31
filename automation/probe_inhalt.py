"""Nur lesen: Rohfelder textloser Kommentare, privat nach info.studio_stopp_probe. Log ohne Inhalte."""
import json, lib
b, sb = lib.Buffer(), lib.Supabase()
aus = []
for org, ks in sb.info_lesen("studio_buffer")["orgs"].items():
    d = b.gql("""query{engagementInboxByChannelIds(first:50,input:{organizationId:%s,channelIds:%s,engagementType:comment}){edges{node{id status text contentType serviceType publicUrl publishedAt parentId author{username}
      assets{__typename ... on ImageAsset{source thumbnail} ... on VideoAsset{source thumbnail}} annotations{__typename} reactions{__typename} ... on Comment{labels postId}}}}}""" % (json.dumps(org), json.dumps(ks)))
    aus += [e["node"] for e in d["engagementInboxByChannelIds"]["edges"]]
sb.info_schreiben("studio_stopp_probe", aus)
print("ok", len(aus))
