export function canOpenScheduled(event:{eventType:string;status:string;startsAt:Date|string;endsAt?:Date|string|null},_preview:boolean, now=Date.now()){
  if (event.eventType!=="tournament" && event.eventType!=="party") return false;
  const start=new Date(event.startsAt).getTime();
  const end=event.endsAt ? new Date(event.endsAt).getTime() : start+2*3600_000;
  return !["cancelled","draft","completed","ended"].includes(event.status) && start<=now && now<end;
}
