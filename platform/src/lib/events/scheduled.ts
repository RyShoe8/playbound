// Game Nights retain their original ids, attendee rows, calendar links and
// reminder keys. Scheduling a new party always uses the existing party type.
export function scheduledKind(kind:string, _preview:boolean) {
  return kind === "game_night" ? "party" : kind;
}
export function canOpenScheduled(event:{eventType:string;status:string;startsAt:Date|string;endsAt?:Date|string|null},preview:boolean, now=Date.now()){
  if (event.eventType!=="tournament" && scheduledKind(event.eventType,preview)!=="party") return false;
  const start=new Date(event.startsAt).getTime();
  const end=event.endsAt ? new Date(event.endsAt).getTime() : start+2*3600_000;
  return !["cancelled","draft","completed","ended"].includes(event.status) && start<=now && now<end;
}
