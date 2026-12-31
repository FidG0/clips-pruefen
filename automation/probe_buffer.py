"""Nur lesen: neueste Kommentare über Buffer, Ergebnis privat nach info.studio_stopp_probe. Log ohne Inhalte."""
import json
import lib
b, sb, aus = lib.Buffer(), lib.Supabase(), []
for o in b.gql("query{account{organizations{id}}}")["account"]["organizations"]:
    for k in b.gql("query{channels(input:{organizationId:%s}){id service}}" % json.dumps(o["id"]))["channels"]:
        try:
            d = b.gql("""query{engagementInboxByChannelIds(first:50,input:{organizationId:%s,channelIds:[%s],engagementType:comment,sort:[{field:publishedAt,direction:desc}]}){edges{node{
              id status text publishedAt publicUrl isOwnEngagement parentId author{name username avatar} ... on Comment{postId postPublishedAt isHidden isDeleted}}}}}""" % (json.dumps(o["id"]), json.dumps(k["id"])))
            aus.append([k["service"], [e["node"] for e in d["engagementInboxByChannelIds"]["edges"]]])
        except Exception as e:
            aus.append([k["service"], str(e)[:600]])
sb.info_schreiben("studio_stopp_probe", aus)
print("ok", [(a, len(x)) for a, x in aus])
