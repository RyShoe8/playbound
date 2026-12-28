import type { Binding } from "./campaignReaders";
import type { LogSegment } from "./campaignLogs";
import type { Round } from "./campaignFormats";

export const dayzMap="dayzOffline.chernarusplus";
export const dayzGoals=["stay-alive","move-out","regroup"] as const;

// PluginAdminLog.PlayerList prints X, Z, altitude once per five minutes.
// https://github.com/BohemiaInteractive/DayZ-Script-Diff/blob/main/scripts/4_world/plugins/pluginbase/pluginadminlog.c
// Only accept a complete UTC segment from a single private, unmodified host.
// The reservation supplies the identities. Never save positions or nicknames.
type Point = readonly [number,number];
const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const guid=/^[a-zA-Z0-9+/_-]{43}=?$/;
const player=/^Player "[^"\r\n]{1,128}" \(id=([^ ]+) pos=<(-?\d{1,5}(?:\.\d)?), (-?\d{1,5}(?:\.\d)?), -?\d{1,5}(?:\.\d)?>\)$/;
const day=86400;

export function checkDayzBinding(b:Binding) {
  if (b.map!==dayzMap || !b.build.trim() || b.roster.length<2 || b.roster.length>12 ||
      new Set(b.roster.map(p=>p.side)).size!==1 || new Set(b.roster.map(p=>p.team)).size!==1 ||
      new Set(b.roster.map(p=>p.account)).size!==b.roster.length ||
      b.roster.some(p=>p.bot || !guid.test(p.account)))
    throw Error("Choose one human DayZ squad with linked server identities on Chernarus");
}

export function dayzRound(b:Binding, s:LogSegment):Round {
  checkDayzBinding(b);
  const stage=dayzGoals.findIndex(goal=>goal===b.goal?.objective);
  if (stage<0 || s.connections.size || s.body.length>1024*1024 || s.match!==b.match || s.attempt!==b.attempt ||
      s.build!==b.build || s.map!==b.map || !Number.isSafeInteger(s.started) || !Number.isSafeInteger(s.ended) ||
      s.started<b.startedAfter || s.ended>b.endedBy || s.ended<=s.started || s.ended-s.started>960000)
    throw Error("Unexpected DayZ mission or capture window");
  const firstSecond=Math.floor(s.started/1000);
  const duration=Math.floor(s.ended/1000)-firstSecond;
  let last=0;
  const rows=s.body.replace(/^\uFEFF/,"").replace(/\r?\n$/,"").split(/\r?\n/);
  const ids=new Set(b.roster.map(p=>p.account));
  const samples:Map<string,Point>[]=[];
  let positions:Map<string,Point>|undefined, sampleTime=0;
  for (const line of rows) {
    const stamp=/^([01]\d|2[0-3]):([0-5]\d):([0-5]\d) \| (.{1,2048})$/.exec(line);
    if (!stamp) throw Error("Malformed DayZ admin log");
    const clock=Number(stamp[1])*3600+Number(stamp[2])*60+Number(stamp[3]);
    const elapsed=(clock-firstSecond%day+day)%day;
    if (elapsed<last || elapsed>duration) throw Error("DayZ clock outside the witnessed interval");
    last=elapsed;
    const message=stamp[4];
    if (positions) {
      if (elapsed!==sampleTime) throw Error("Interrupted DayZ player list");
      if (message==="#####") {
        if (positions.size!==ids.size) throw Error("Incomplete DayZ player list");
        samples.push(positions);
        positions=undefined;
        continue;
      }
      const row=player.exec(message);
      if (!row || !ids.has(row[1]) || positions.has(row[1])) throw Error("Unknown, dead or duplicated DayZ survivor");
      positions.set(row[1],[Number(row[2]),Number(row[3])]);
      continue;
    }
    if (message==="##### PlayerList log: "+ids.size+" players") {
      if (!samples.length ? elapsed!==0 : elapsed-sampleTime<300 || elapsed-sampleTime>315)
        throw Error("Missing or repeated DayZ sample");
      sampleTime=elapsed;
      positions=new Map();
      continue;
    }
    // Allow routine damage and chat between lists. A death (including bleed
    // out), reconnect, teleport, server restart or unknown event voids the run.
    if (samples.length && samples.length<=stage+1 && (
      /^Chat\("[^"]+" ?\(id=[^ )]+\)\): /.test(message) ||
      /^Player "[^"]+" ?\(id=[^ )]+ pos=<[-\d., ]+>\)\[HP: [\d.]+\] hit by /.test(message)
    )) continue;
    throw Error("DayZ life, connection or position continuity could not be verified");
  }
  if (positions || samples.length!==stage+2 || sampleTime!==duration)
    throw Error("Expected complete consecutive DayZ player lists");
  const initial=samples[0], final=samples[samples.length-1];
  const points=[...final.values()];
  const moved=[...ids].every(id=>distance(initial.get(id)!,final.get(id)!)>=500);
  const together=points.every(a=>points.every(b=>distance(a,b)<=50));
  const cleared=stage===0 || (moved && (stage===1 || together));
  const {match,map,build,attempt,started,ended}=s;
  return {match,map,build,attempt,started,ended,
    players:b.roster.map(({account,side})=>({account,side,bot:false})),
    result:{kind:"cooperative",objective:dayzGoals[stage],cleared}};
}
