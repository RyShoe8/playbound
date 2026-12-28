// CnCNet Dune 2000 spawner stats.dmp, big-endian Westwood fields.
// See CnCNet/d2k-patches src/spawner/stats-func.c and DuneGameService.php
// in CnCNet/cncnet-ladder-api. The spawner reports an outcome per client.
function fields(file:Buffer){
  if(file.length<4 || file.length!==file.readUInt16BE())throw Error("Incomplete Dune report");
  const values=new Map<string,string|number>();
  for(let i=4;i<file.length;){
    if(i+8>file.length)throw Error("Truncated Dune header");
    const key=file.toString("latin1",i,i+4), type=file.readUInt16BE(i+4), size=file.readUInt16BE(i+6);
    i+=8;
    const next=i+Math.ceil(size/4)*4;
    if(next>file.length)throw Error("Truncated Dune field");
    if(/^(ACCN|NUMP|AIPL|ENDS|TICK|SCEN|GID |FINI|(PL_|SPC|DED|RSG|CMP|LCN|CON)\d)$/.test(key)){
      if(values.has(key))throw Error("Duplicate Dune field");
      if(type===7 && size && file[i+size-1]===0)values.set(key,file.toString("latin1",i,i+size-1));
      else if(type>=1 && type<=6 && size===2**Math.floor((type-1)/2))values.set(key,file.readUIntBE(i,size));
      else throw Error("Unknown Dune field layout");
    }
    i=next;
  }
  return values;
}

function duel(file:Buffer,accounts:Set<string>,map:string,match:string){
  const f=fields(file);
  const reporter=f.get("ACCN"), end=f.get("ENDS"), tick=f.get("TICK");
  if(typeof reporter!=="string" || !accounts.has(reporter) || f.get("NUMP")!==2 || f.get("AIPL")!==0 || f.get("FINI")===0 ||
     typeof tick!=="number" || !tick || (end!==0 && end!==1 && end!==2) ||
     (f.has("SCEN") && f.get("SCEN")!==map) || (f.has("GID ") && String(f.get("GID "))!==match))
    throw Error("Unrelated or unfinished Dune duel");
  const people=new Set<string>();
  let loser:string|undefined;
  for(const [key,value] of f){
    if(!key.startsWith("PL_") || value==="Neutral" || value==="Special")continue;
    const seat=key[3], player=String(value).split("/")[0];
    const cmp=Number(f.get("CMP"+seat)??0);
    if(!accounts.has(player) || people.has(player) || f.get("SPC"+seat)!==0 ||
       f.get("LCN"+seat) || f.get("CON"+seat) || (cmp & (2|8|64)))throw Error("Unexpected Dune participant");
    people.add(player);
    if(f.get("DED"+seat) || f.get("RSG"+seat) || (cmp & (16|512))){
      if(loser || (cmp&256))throw Error("Conflicting Dune defeats");
      loser=player;
    }
  }
  if(people.size!==2)throw Error("Missing Dune player");
  if(end){
    const surrendered=end===1?reporter:[...people].find(p=>p!==reporter);
    if(loser && loser!==surrendered)throw Error("Conflicting Dune surrender");
    loser=surrendered;
  }else if(!loser)throw Error("No completed Dune result");
  return {reporter,loser,end,tick,map:f.get("SCEN"),gameId:f.get("GID ")};
}

export function duneWinner(files:Buffer[],accounts:Set<string>,map:string,match:string){
  if(files.length!==2 || accounts.size!==2)throw Error("Expected a pair of Dune reports");
  const [a,b]=files.map(file=>duel(file,accounts,map,match));
  if(a.reporter===b.reporter || a.loser!==b.loser || a.tick!==b.tick ||
      a.map!==b.map || a.gameId!==b.gameId ||
      !((!a.end && !b.end) || a.end+b.end===3))throw Error("Dune reports disagree");
  return a.loser===a.reporter?b.reporter:a.reporter;
}
