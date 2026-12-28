import { afterEach, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCaptureFiles, readRecording, writeRescueOrder } from "../../../scripts/campaign-files";
import { logRound } from "./campaignLogs";
import { captureRound } from "./campaignCaptures.server";
import { demo, report, rescue } from "./campaignCaptureFixtures";
import { flagLog, swatReport, utMatch } from "./campaignLogFixtures";

let folder:string;
function dir(){
  return folder ||= mkdtempSync(join(tmpdir(),"pb-recording-"));
}
afterEach(()=>{
  if(folder)rmSync(folder,{recursive:true,force:true});
  folder="";
});
const start=1700000000000,end=start+60000;
const attempt="abcd".repeat(8);
const accounts=["76561198000000001","76561198000000002"];
const roster=accounts.map((account,i)=>({id:"p"+i,account,side:"crew",team:"crew",bot:false}));
const binding={game:"no-more-room-in-hell",edition:"official",attempt,match:attempt,build:"1.1.5.0",map:"nmo_broadway",
  startedAfter:start,endedBy:end,goal:{objective:"extract"},roster};

it("decodes a Linux UT log, credits the captor's side, and rejects unsafe or partial rounds",()=>{
  const b={...binding,game:"unreal-tournament",map:"CTF-Face",build:"469",match:utMatch,
    roster:roster.map((p,i)=>({...p,side:String(i),team:"team-"+i}))};
  const file=join(dir(),"ctf.log"),slots=join(dir(),"slots.json");
  writeFileSync(slots,JSON.stringify({0:accounts[0],1:accounts[1]}));
  const parse=()=>{
    const record=readRecording(b,[String(start),String(end),file,slots]);
    if(record.kind!=="log")throw Error("No log");
    return logRound(b.game,b,record);
  };
  const log=flagLog();
  const bytes=Buffer.alloc(log.length*4);
  for(let i=0;i<log.length;i++)bytes.writeUInt32LE(log.charCodeAt(i),4*i);
  writeFileSync(file,bytes);
  expect(parse().result).toEqual({kind:"teams",winner:"0"});
  expect(parse().players.map(p=>p.score)).toEqual([1,0]);
  writeFileSync(file,bytes.subarray(0,-1));
  expect(parse).toThrow("Truncated");
  for(const broken of [log.replace("Face","Coret"),log.replace("teamscorelimit","serverquit"),
    log.replace(utMatch,utMatch+"1"),log.replace("IsABot\t0\tFalse","IsABot\t0\tTrue"),
    log.replace("captured\t0","captured\t1"),log.slice(0,log.indexOf("5.00")),log+log,
    log.replace("game_start","game_start\n3.00\tplayer\tDisconnect\t0")]){
    writeFileSync(file,broken);
    expect(parse).toThrow();
  }
  writeFileSync(file,log.replace("captured\t0\t1","captured\t1\t0"));
  expect(parse().result).toEqual({kind:"teams",winner:"1"});
  writeFileSync(slots,JSON.stringify({0:accounts[1],1:accounts[0]}));
  expect(parse).toThrow("linked human");
});

it("checks SWAT objectives independently of round success and requires the complete crew",()=>{
  const b={...binding,game:"swat-4-gold-edition",map:"A-Bomb Nightclub",build:"1.1",
    match:"entry-a",goal:{objective:"rescue-civilians"}};
  const file=join(dir(),"coop.form"),slots=join(dir(),"slots.json");
  writeFileSync(slots,JSON.stringify({0:accounts[0],1:accounts[1]}));
  const run=(body:string)=>{
    writeFileSync(file,body);
    const record=readRecording(b,[String(start),String(end),file,slots]);
    if(record.kind!=="log")throw Error("No log");
    return logRound(b.game,b,record).result;
  };
  expect(run(swatReport())).toMatchObject({cleared:true});
  expect(run(swatReport({"5":"0","8":"3","9":"0"}).replace(/(2[57])\.(\d+)\.(\d+)/g,"$1[$2][$3]"))).toMatchObject({cleared:true});
  expect(run(swatReport({"22":"11"}))).toMatchObject({cleared:false});
  expect(run(swatReport({"25.0.1":"2"}))).toMatchObject({cleared:false});
  for(const [field,value] of Object.entries({"0":"other","5":"1","6":"1.0","9":"1","11":"3","15":"61","22":"1",
    "25.0.0":"27","27.1.2":"1","27.1.0":"0","27.0.7":"1","27.1.38":"1","27.1.6":"1","25[0][1]":"1"})){
    expect(()=>run(swatReport({[field]:value})),field).toThrow();
  }
  b.goal.objective="mission";
  expect(run(swatReport({"25.0.1":"2"}))).toMatchObject({cleared:true});
});

it("selects the bound advancement only and rejects partial, recycled or mixed-version snapshots",()=>{
  const world="survival-17",objective="minecraft:story/mine_stone";
  const b={...binding,game:"minecraft",edition:"java",goal:{world,objective,baseline:0,target:1},
    roster:roster.map((p,i)=>({...p,account:"56010ee0-fc0b-48a2-a44d-00000000000"+i}))};
  const [before,after]=["before","after"].map(p=>join(dir(),p,world));
  const earned={done:true,criteria:{stone:"2023-11-14 16:13:22 -0600"}};
  const load=()=>readCaptureFiles(b,[String(start),String(end),before,after]);
  const save=(root:string,i:number,version=3000)=>{
    mkdirSync(join(root,"advancements"),{recursive:true});
    writeFileSync(join(root,"advancements",b.roster[i].account+".json"),
      JSON.stringify({DataVersion:version,"minecraft:unrelated":earned,...(root===after && !i?{[objective]:earned}:{})}));
  };
  save(before,0);save(after,0);save(after,1);
  expect(load).toThrow("ENOENT");
  save(before,1,3001);
  expect(load).toThrow("versions differ");
  save(before,1);
  expect(JSON.stringify(load())).not.toContain("unrelated");
  expect(captureRound(b.game,b,load()).players.map(p=>p.score)).toEqual([1,0]);
  expect(()=>readCaptureFiles(b,[String(start),String(end),after,after])).toThrow("independent");
  b.roster[0].account="../elsewhere";
  expect(load).toThrow("UUID");
});

it("imports a host's original commander result and rejects the wrong recording",()=>{
  const b={...binding,game:"total-annihilation-commander-pack",edition:"open-annihilation",build:"0.9.13",
    match:"a".repeat(64),map:"Metal",roster:roster.map((p,i)=>({...p,team:String(i+1),side:String(i+1)}))};
  const files=["meta.json","index.json"].map(f=>join(dir(),f));
  writeFileSync(files[0],JSON.stringify({oademo:1,recording:{sha256:b.match},
    recorded:{by:"open-annihilation 0.9.13",how:"multiplayer",after_crash:false},
    game:{kind:"multiplayer",ended:"finished",length_ticks:1800},map:{name:b.map},
    players:[1,2].map(number=>({number,kind:"human"}))}));
  writeFileSync(files[1],JSON.stringify({oademo_timeline:1,length:{ticks:1800},ended:{how:"finished",tick:1800},
    verdict:{finished:true,clean:true,paced:true,content_differs:false,errors:0},result:{by:"commanders",winners:[2]},
    players:[1,2].map(number=>({number,watcher:false,final:{kills:5,losses:4,commanders_lost:2-number}}))}));
  const check=()=>captureRound(b.game,b,readCaptureFiles(b,[String(start),String(end),...files]));
  expect(check().result).toEqual({kind:"strategy",winner:"2"});
  b.match="b".repeat(64);
  expect(check).toThrow("Unrelated");
});

it("requires the independent slot mapping for a closed Jedi Academy team log",()=>{
  const [red,blue]=["a".repeat(32),"b".repeat(32)];
  const b={...binding,game:"star-wars-jedi-knight-jedi-academy",roster:roster.map((p,i)=>({...p,
    account:i?blue:red,team:i?"blue":"red",side:i?"blue":"red"}))};
  const log=join(dir(),"final.log"),slots=join(dir(),"slots.json");
  writeFileSync(log,["10:00 Exit: Capturelimit hit.","10:00 red:2  blue:3",
    '10:00 (RED) score: 6  ping: 30  client: ['+red+'] 1 "Same^7"',
    '10:00 (BLUE) score: 4  ping: 50  client: ['+blue+'] 3 "Same^7"'].join("\n"));
  function read() {
    const r=readRecording(b,[String(start),String(end),log,slots]);
    if(r.kind!=="log")throw Error("Unexpected format");
    return logRound(b.game,b,r);
  }
  writeFileSync(slots,JSON.stringify({1:red,3:blue}));
  expect(read().result).toEqual({kind:"teams",winner:"blue"});
  writeFileSync(slots,JSON.stringify({1:blue,3:red}));
  expect(read).toThrow("Unbound");
  writeFileSync(slots,JSON.stringify({32:red,3:blue}));
  expect(read).toThrow("slot map");
});

it("writes a single exclusive private order and reads the recorder's result",()=>{
  writeRescueOrder(binding,dir());
  expect(readFileSync(join(dir(),"pb_rescue_order.txt"),"utf8").trim().split("\n"))
    .toEqual([attempt,binding.map,"2",...accounts]);
  expect(()=>writeRescueOrder(binding,dir())).toThrow("EEXIST");
  const file=join(dir(),"result.json");
  for(const success of [true,false]){
    const {events}=rescue(success);
    const connections=accounts.map((account,i)=>({player_id:i?7:1,account}));
    const record={source:"nmrih",attempt,match:attempt,build:binding.build,map:binding.map,
      started:start,ended:end,connections,events};
    writeFileSync(file,JSON.stringify(record));
    const read=()=>captureRound(binding.game,binding,readCaptureFiles(binding,[file]));
    expect(read().players.map(p=>p.extracted)).toEqual([false,success]);
    writeFileSync(file,JSON.stringify({...record,connections:[connections[0],{...connections[1],account:"other"}]}));
    expect(read).toThrow();
  }
  writeFileSync(file,Buffer.alloc(8193));
  expect(()=>readCaptureFiles(binding,[file])).toThrow("size limit");
});
it("never writes orders for unsupported maps, bots, duplicated identities or mismatched attempts",()=>{
  for (const edit of [{game:"other"},{edition:"mod"},{build:"next"},{match:"other"},{attempt:"../outside"},
    {map:"nms_isolated"},{map:"nmo_nonexistent"},{roster:[roster[0],roster[0]]},
    {roster:[roster[0],{...roster[1],bot:true}]},{roster:[roster[0],{...roster[1],account:"invalid"}]}])
    expect(()=>writeRescueOrder({...binding,...edit},dir())).toThrow("private NMO");
});
it("imports raw Tracker and paired CnCNet files with an independent witness window",()=>{
  const seats=roster.map((p,i)=>({...p,account:String(i+1),side:String(i+1),team:String(i+1)}));
  const tracker={...binding,game:"project-reality-bf2",roster:seats,map:"black_gold:gpm_cq:64"};
  const dune={...binding,game:"dune-2000",roster:seats,map:"arena"};
  const replay=join(dir(),"game.PRdemo"), one=join(dir(),"1.dmp"), two=join(dir(),"2.dmp");
  writeFileSync(replay,Buffer.from(demo(start),"base64"));
  writeFileSync(one,Buffer.from(report("1"),"base64"));
  writeFileSync(two,Buffer.from(report("2"),"base64"));
  const args=[String(start),String(end)];
  expect(captureRound(tracker.game,tracker,readCaptureFiles(tracker,[...args,replay])).result.kind).toBe("territory");
  expect(captureRound(dune.game,dune,readCaptureFiles(dune,[...args,one,two])).result).toEqual({kind:"strategy",winner:"1"});
  expect(()=>captureRound(dune.game,dune,readCaptureFiles(dune,[...args,one,one]))).toThrow("disagree");
  expect(()=>readCaptureFiles(dune,[...args,one])).toThrow();
  expect(()=>readCaptureFiles(tracker,[String(start-1),String(end),replay])).toThrow("reservation");
});
