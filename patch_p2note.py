p = "web/src/api.ts"
s = open(p, encoding="utf-8").read()
anchor = """export const sendSubmission = """
assert s.count(anchor) == 1
note = """/**
 * Where a real destination list would come from.
 *
 * The dispatch screen used to offer a short list of chamber names as "الوجهة",
 * and no choice in it could ever match a destination id, so the field was
 * removed rather than left guessing. `destinationId` is still an optional field
 * of the dispatch and permit bodies, and the permission matrix already holds
 * `destination.manage` for the admin, so the list is one read away: a
 * `GET /destinations` route behind `masterdata.read`, and a select on the form
 * that sends the chosen id. Nothing is written into the screens until that
 * exists, because a list invented in the interface is what recorded the wrong
 * place in the first place.
 */

"""
s = s.replace(anchor, note + anchor, 1)
open(p, "w", encoding="utf-8").write(s)
print("documented")
