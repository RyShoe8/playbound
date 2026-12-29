import type { Binding } from "./campaignReaders";
import type { Round } from "./campaignFormats";
import { tournamentRound } from "./campaignTournament.server";
import { swatRound } from "./campaignSwat.server";
import { dayzRound } from "./campaignDayZ.server";
import { kartRound, kartSlug } from "./campaignKart.server";

// Read one closed segment from a server collector. The collector binds
// connection IDs to accounts during the match. Display names are never IDs.
export type LogSegment = {
  kind:"log"; body:string; started:number; ended:number; map:string; build:string;
  attempt:string; match:string; connections:ReadonlyMap<string,string>;
};
export function logRound(slug:string,b:Binding,segment:LogSegment):Round {
  if(slug===kartSlug)return kartRound(b,segment);
  if(slug==="unreal-tournament")return tournamentRound(b,segment);
  if(slug==="swat-4-gold-edition")return swatRound(b,segment);
  if(slug==="dayz")return dayzRound(b,segment);
  if(segment.body.length>1024*1024)throw Error("Oversized final segment");
  const rows=segment.body.trim().split(/\r?\n/);
  const scores=new Map<string,number>();
  const seats=new Map<string,{account:string;side:string;bot:boolean;score?:number}>();
  const accountIndex=new Map(b.roster.map(p=>[p.account,p]));
  function add(connection:string,side?:string,score?:number){
    const account=segment.connections.get(connection);
    const seat=account && accountIndex.get(account);
    if(!seat||seats.has(seat.account)||(side&&side!==seat.side))throw Error("Unbound log seat");
    seats.set(seat.account,{account:seat.account,side:seat.side,bot:seat.bot,score});
  }
  if(slug==="star-wars-jedi-knight-jedi-academy"){
    // OpenJK codemp/game/g_main.c LogExit emits one contiguous block and
    // stops at 32 clients. Each slot must still have its original GUID.
    const lines=rows.map(row=>row.replace(/^\s*\d+:[0-5]\d\s+/,""));
    const total=/^red:(-?\d{1,9})\s+blue:(-?\d{1,9})$/.exec(lines[1]??"");
    if(!/^Exit: (?:Capturelimit|Timelimit|Kill limit) hit\.$/.test(lines[0]) || !total ||
      b.roster.some(p=>p.bot) || b.roster.length>32 || segment.connections.size!==b.roster.length ||
      lines.length!==b.roster.length+2)throw Error("Incomplete OpenJK team result");
    scores.set("red",Number(total[1]));
    scores.set("blue",Number(total[2]));
    const used=new Set<string>();
    for(const line of lines.slice(2)){
      const seat=/^\((RED|BLUE)\) score: (-?\d{1,9})\s+ping: \d{1,3}\s+client: \[([a-f0-9]{32})\] ([0-9]|[12]\d|3[01]) ".*\^7"$/i.exec(line);
      if(!seat || used.has(seat[4]) || segment.connections.get(seat[4])!==seat[3])
        throw Error("Unbound OpenJK player");
      used.add(seat[4]);
      add(seat[4],seat[1].toLowerCase(),Number(seat[2])>=0?Number(seat[2]):undefined);
    }
  }else if(slug==="xonotic"){
    // Only the final event log carries connection IDs and team sort keys.
    // A printstats snapshot or a nickname-only score file is insufficient.
    const header=/^:scores:(?:ctf|tdm)_([^:]+):[1-9]\d*$/.exec(rows[0]);
    if(!header||header[1]!==segment.map||rows.pop()!==":end")throw Error("Missing final Xonotic scores");
    let playerLabels:string[]=[];
    let teamLabels:string[]=[];
    const sideScores=new Map<string,number[]>();
    function values(raw:string,labels:string[]){
      const cols=raw.split(",");
      if(!labels.length||cols.length!==labels.length||cols.some(s=>!/^-?\d+$/.test(s)||!Number.isSafeInteger(Number(s))))
        throw Error("Bad score columns");
      return cols.map(Number);
    }
    for(const line of rows.slice(1)){
      const player=/^:player:see-labels:([^:]+):\d+:(5|14|spectator):(\d+):/.exec(line);
      const team=/^:teamscores:see-labels:([^:]+):(5|14)$/.exec(line);
      if(line.startsWith(":labels:player:")&&!playerLabels.length&&!teamLabels.length){
        playerLabels=line.slice(":labels:player:".length).split(",");
      }else if(line.startsWith(":labels:teamscores:")&&!teamLabels.length&&playerLabels.length){
        teamLabels=line.slice(":labels:teamscores:".length).split(",");
      }else if(player&&!teamLabels.length){
        const cols=values(player[1],playerLabels);
        if(player[2]==="spectator"){
          if(segment.connections.has(player[3]))throw Error("Participant became spectator");
          continue;
        }
        const points=cols[playerLabels.findIndex(label=>/^score[<!]*$/.test(label))];
        add(player[3],player[2],points>=0?points:undefined);
      }else if(team&&!sideScores.has(team[2])){
        sideScores.set(team[2],values(team[1],teamLabels));
      }else throw Error("Ambiguous Xonotic score block");
    }
    const red=sideScores.get("5"),blue=sideScores.get("14");
    const primary=teamLabels.flatMap((label,i)=>label.endsWith("!!")?[i]:[]);
    const secondary=teamLabels.flatMap((label,i)=>/[^!]!$/.test(label)?[i]:[]);
    if(!red||!blue||primary.length!==1||secondary.length>1)throw Error("Incomplete Xonotic team scores");
    const key=red[primary[0]]===blue[primary[0]]&&secondary.length?secondary[0]:primary[0];
    const direction=teamLabels[key].includes("<")?-1:1;
    scores.set("5",red[key]*direction);
    scores.set("14",blue[key]*direction);
  }else if(slug==="openarena"){
    let exit=false;
    for(const line of rows){
      const message=line.replace(/^\s*\d+:\d\d\s+/,"");
      if(message.startsWith("Exit: ")){
        if(exit)throw Error("Multiple exits");
        exit=true;
      } else if(exit){
        const teams=/^red:(-?\d+)\s+blue:(-?\d+)$/.exec(message);
        const player=/^score: (-?\d+)\s+ping: \d+\s+client: (\d+) /.exec(message);
        if(teams&&!scores.size){scores.set("red",Number(teams[1]));scores.set("blue",Number(teams[2]));}
        else if(player)add(player[2],undefined,Number(player[1]));
        else if(message!=="ShutdownGame:")throw Error("Invalid exit block");
      }
    }
  }else if(slug==="team-fortress-2"||slug==="counter-strike-source"){
    for(const [side,points] of sourceFinal(slug,b,segment.body)) scores.set(side,points);
    for(const key of segment.connections.keys())add(key);
  }else throw Error("No final log parser");
  if(scores.size!==2||seats.size!==b.roster.length||[...seats.values()].some(s=>!scores.has(s.side)))throw Error("Incomplete log");
  const [[a,x],[d,y]]=[...scores];
  return {match:segment.match,attempt:segment.attempt,started:segment.started,ended:segment.ended,build:segment.build,
    map:segment.map,players:[...seats.values()],result:{kind:"teams",winner:x===y?null:x>y?a:d}};
}

// The collector sends only the two final totals and the close marker.
// Keep the score values for offline checks of the configured round limit.
export function sourceFinal(game:string,b:Binding,body:string){
  const sides=game==="team-fortress-2"?["Red","Blue"]:["CT","TERRORIST"];
  const rows=body.trim().split(/\r?\n/).map(line=>line.replace(/^L \d\d\/\d\d\/\d{4} - \d\d:\d\d:\d\d: /,""));
  if(rows.length!==3 || !/^Log file closed\.?$/.test(rows[2]) || b.roster.some(p=>p.bot))
    throw Error("Incomplete Source log");
  const scores=new Map<string,number>();
  for(const line of rows.slice(0,2)){
    const team=/^Team "([^"]+)" scored "(\d{1,6})" with "(\d{1,3})" players?$/.exec(line);
    if(!team || !sides.includes(team[1]) || scores.has(team[1]) || !Number(team[3]) ||
      Number(team[3])!==b.roster.filter(p=>p.side===team[1]).length)throw Error("Ambiguous final scores");
    scores.set(team[1],Number(team[2]));
  }
  return scores;
}
