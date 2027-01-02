import { z } from "zod";
import type { Binding } from "./campaignReaders";

// Daybreak Census streaming payloads. Keep character IDs as strings. They
// cannot safely round-trip through JS numbers. Outfits do not identify seats.
const id = z.string().regex(/^[1-9]\d{0,19}$/);
const scope = z.object({
  world_id:id, zone_id:id, facility_id:id, timestamp:z.string().regex(/^[1-9]\d{0,9}$/),
});
const faction = z.enum(["1","2","3"]);
const payload = z.discriminatedUnion("event_name", [
  scope.extend({event_name:z.literal("FacilityControl"),old_faction_id:z.enum(["0","1","2","3"]),new_faction_id:faction}),
  scope.extend({event_name:z.literal("PlayerFacilityCapture"),character_id:id}),
]);
const events = z.array(payload).min(3).max(13);

export function checkPlanetSideReservation(b:Binding) {
  if (![b.goal?.world, b.map, b.goal?.objective].every(value => id.safeParse(value).success))
    throw Error("Use numeric world, zone and facility IDs");
  if (b.roster.length < 2 || b.roster.length > 12 ||
      new Set(b.roster.map(p=>p.team)).size !== 1 || new Set(b.roster.map(p=>p.side)).size !== 1 ||
      b.roster.some(p=>p.bot || !id.safeParse(p.account).success || !faction.safeParse(p.side).success))
    throw Error("Reserve one squad with character IDs on faction 1, 2 or 3");
}

// Offline consistency check for one cooperative squad only. A public
// facility flip has no PlayBound attempt ID, match boundary or signed build.
export function checkPlanetSideCapture(b:Binding, raw:unknown) {
  const reports = events.parse(raw);
  const flips = reports.filter(e=>e.event_name==="FacilityControl");
  const flip = flips[0];
  if (flips.length!==1 || flip.old_faction_id===flip.new_faction_id)
    throw Error("Expected one change of facility ownership");
  const time = Number(flip.timestamp)*1000;
  if (flip.world_id!==b.goal?.world || flip.zone_id!==b.map || flip.facility_id!==b.goal.objective ||
      time<b.startedAfter || time>b.endedBy ||
      reports.some(r=>r.timestamp!==flip.timestamp || r.world_id!==flip.world_id ||
        r.zone_id!==flip.zone_id || r.facility_id!==flip.facility_id))
    throw Error("Events do not describe the reserved facility and time");
  const remaining = new Set(b.roster.map(p=>p.account));
  if (remaining.size!==b.roster.length || new Set(b.roster.map(p=>p.id)).size!==remaining.size ||
      new Set(b.roster.map(p=>p.team)).size!==1 ||
      b.roster.some(p=>p.bot || !p.id || !p.team || p.side!==flip.new_faction_id))
    throw Error("Expected one linked squad on the capturing faction");
  for (const r of reports) {
    if (r.event_name==="PlayerFacilityCapture" && !remaining.delete(r.character_id))
      throw Error("Unexpected or duplicate character");
  }
  if (remaining.size) throw Error("Missing squad capture");
  return {matchedSeats:b.roster.length,facility:flip.facility_id,faction:flip.new_faction_id,
    capturedAt:time,attemptVerified:false,buildVerified:false};
}
