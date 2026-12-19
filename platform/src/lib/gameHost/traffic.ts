import type { NetworkReport, TrafficEvent } from "./client";

export function customerTraffic(report:NetworkReport,id:string,now:number){
  const p=report.protection;
  const room=report.rooms.find(r=>r.key===id && r.kind==="customer");
  const fresh=p?.valid && now-p.at<25 && p.at<=now+5 && now-report.updated<125;
  const m=fresh && room?.state==="open"?p.rooms[id]:undefined;
  return {
    at:m?p!.at:null,
    state:room?.state??"offline",
    level:m?.level??"unavailable",active:m?.active??false,
    incoming:m?.pps??null,rejected:m?.rejected??null,
    events:(p?.events??[]).filter(e=>e.key===id&&e.kind==="customer").slice(-6).reverse()
      .map(e=>({at:e.at,level:e.level,active:e.active})),
  };
}
export type CustomerTraffic=ReturnType<typeof customerTraffic>&{notify:boolean};
export function eventKey(node:string,e:TrafficEvent){
  return [node,e.version,e.key,e.at,e.level,Number(e.active)].join("/");
}
