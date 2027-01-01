import { checkRecordingFiles } from "./campaignReviewFixture";
import { afterEach, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCaptureFiles, readRecording, writeGoldenEyeOrder, writeKartOrder, writeRescueOrder } from "../../../scripts/campaign-files";
import { logRound } from "./campaignLogs";
import { captureRound } from "./campaignCaptures.server";
import { demo, report, rescue } from "./campaignCaptureFixtures";
import { dayzIds, dayzReport, flagLog, swatReport, utMatch } from "./campaignLogFixtures";
import { dayzGoals, dayzMap } from "./campaignDayZ.server";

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

it("checks DayZ timed survival, displacement and final squad spacing over UTC midnight",async ()=>{
  const time=Date.UTC(2026,0,1,23,56),file=join(dir(),"timed.ADM");
  function reservation(stage:number){
    const endedBy=time+(stage+1)*300000;
    return {...binding,game:"dayz",build:"test",startedAfter:time,endedBy,map:dayzMap,
      goal:{objective:dayzGoals[stage]},roster:roster.map((seat,i)=>({...seat,account:dayzIds[i]}))};
  }
  function run(stage:number,body:string){
    const b=reservation(stage);
    writeFileSync(file,body);
    const segment=readRecording(b,[String(time),String(b.endedBy),file]);
    if(segment.kind!=="log")throw Error("Expected DayZ admin log");
    return logRound(b.game,b,segment).result;
  }
  for(const [i,objective] of dayzGoals.entries()){
    expect(run(i,dayzReport(time,i+1))).toEqual({kind:"cooperative",objective,cleared:true});
    const b=reservation(i);
    await checkRecordingFiles(b,[String(time),String(b.endedBy),file],{matchedSeats:b.roster.length});
  }
  expect(run(1,dayzReport(time,2,249))).toMatchObject({cleared:false});
  expect(run(2,dayzReport(time,3,200,51))).toMatchObject({cleared:false});
  expect(run(2,dayzReport(time,3,200,50))).toMatchObject({cleared:true});
  const valid=dayzReport(time,1);
  for(const change of [" (DEAD) died."," bled out"," killed by infected"," has been disconnected"," was teleported from: camp"]){
    const death='23:58:00 | Player "Survivor" (id='+dayzIds[0]+' pos=<1000, 4000, 0>)'+change+'\r\n';
    expect(()=>run(0,valid.replace("00:01:00",death+"00:01:00"))).toThrow(/continuity/);
  }
  for(const invalid of [
    valid.replace(dayzIds[0],dayzIds[1]),valid.replace(dayzIds[1],"C".repeat(43)+"="),
    valid.replace("2 players","1 players"),valid.replace(" (id="," (DEAD) (id="),
    valid.replaceAll("00:01:00","00:00:58"),valid.slice(0,-7),dayzReport(time,2),
  ])expect(()=>run(0,invalid)).toThrow();
});

it("binds the GE:S map to balanced Steam teams and every consecutive round",async ()=>{
  const b={...binding,game:"goldeneye-source",map:"ge_archives",build:"5.0.6",
    roster:roster.map((p,i)=>({...p,side:String(i+2),team:"team-"+i}))};
  const file=join(dir(),"pb_ge_"+attempt+".json");
  const prepare=()=>writeGoldenEyeOrder(b,dir());
  expect(()=>writeGoldenEyeOrder({...b,roster:b.roster.map(p=>({...p,side:"2"}))},dir())).toThrow("balanced");
  expect(()=>writeGoldenEyeOrder({...b,build:"5.0.5"},dir())).toThrow("5.0.6");
  prepare();
  expect(readFileSync(join(dir(),"pb_ge_order.txt"),"utf8")).toBe([attempt,b.map,2,accounts[0],2,accounts[1],3,""].join("\n"));
  expect(prepare).toThrow("EEXIST");
  const seats=b.roster.map(({side,account})=>({side,account}));
  const rounds=["2","3","3"].map((team,i)=>({number:i+1,team,seconds:16,score:4,final:i===2}));
  const parse=(fields:Record<string,unknown>={})=>{
    writeFileSync(file,JSON.stringify({source:"ges-team",map:b.map,build:b.build,attempt,seats,rounds,started:start,ended:end,...fields}));
    return captureRound(b.game,b,readCaptureFiles(b,[file])).result;
  };
  expect(parse()).toEqual({kind:"teams",winner:"3"});
  await checkRecordingFiles(b,[file]);
  expect(prepare).toThrow("already recorded");
  expect(parse({rounds:[rounds[0],{...rounds[1],final:true}]})).toEqual({kind:"teams",winner:null});
  for(const invalid of [{map:"ge_aztec"},{attempt:"b".repeat(32)},{ended:start+1000},{seats:[seats[1],seats[1]]},
    {seats:[seats[0],{...seats[1],side:"2"}]},{rounds:rounds.slice(0,2)},{rounds:[rounds[0],rounds[2]]},
    {rounds:[rounds[0],rounds[0],rounds[2]]},{rounds:rounds.map(r=>({...r,final:true}))},
    {rounds:rounds.map(r=>({...r,team:"0"}))}]) expect(()=>parse(invalid)).toThrow();
});

it("imports a dedicated Kart heat only with a complete grid, unique finish times and an independent slot map",async ()=>{
  const b={...binding,game:"sonic-robo-blast-2-kart",map:"MAP01",build:"1.6",
    roster:roster.map((p,i)=>({...p,side:String(i),team:"driver-"+i}))};
  const file=join(dir(),"pb-kart-result.txt"),slots=join(dir(),"links.json");
  const prepare=()=>writeKartOrder(b,dir());
  expect(()=>writeKartOrder({...b,roster:[b.roster[0]]},dir())).toThrow("distinct human");
  expect(()=>writeKartOrder({...b,roster:b.roster.map(p=>({...p,bot:true}))},dir())).toThrow("distinct human");
  prepare();
  const order=readFileSync(join(dir(),"pb-kart-order.txt"),"utf8");
  expect(order).toBe([attempt,"MAP01","2",""].join("\n"));
  expect(prepare).toThrow("EEXIST");
  writeFileSync(slots,JSON.stringify({1:accounts[0],2:accounts[1]}));
  const run=(body:string)=>{
    writeFileSync(file,body);
    const r=readRecording(b,[String(start),String(end),file,slots]);
    if(r.kind!=="log")throw Error("Expected a Kart log");
    return logRound(b.game,b,r);
  };
  expect(()=>readRecording(b,[String(start),String(end),join(dir(),"solo.lmp"),slots])).toThrow("Client replays");
  const body=["KART 1.6 "+attempt+" MAP01 2","GRID 1","GRID 2","TIME 1 1440","TIME 2 1380","END",""].join("\r\n");
  expect(run(body).result).toEqual({kind:"racing",finish:[{account:accounts[1],position:1},{account:accounts[0],position:2}]});
  await checkRecordingFiles(b,[String(start),String(end),file,slots]);
  expect(prepare).toThrow("fresh Kart");
  for(const bad of [body+body,body.replace("MAP01","MAP02"),body.replace(attempt,"a".repeat(32)),
    body.replace("GRID 1","GRID 2"),body.replace("TIME 1","TIME 2"),body.replace("END","CANCEL disconnect"),
    body.replace("1440","1380"),body.replace("1440","999999"),body.replace("1380","0"),body.slice(0,-4)])
    expect(()=>run(bad)).toThrow();
  writeFileSync(slots,JSON.stringify({1:accounts[1],2:accounts[1]}));
  expect(()=>run(body)).toThrow("Unlinked");
});

it("decodes a Linux UT log, credits the captor's side, and rejects unsafe or partial rounds",async ()=>{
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
  await checkRecordingFiles(b,[String(start),String(end),file,slots]);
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

it("checks SWAT objectives independently of round success and requires the complete crew",async ()=>{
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
  await checkRecordingFiles(b,[String(start),String(end),file,slots]);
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

it("selects the bound advancement only and rejects partial, recycled or mixed-version snapshots",async ()=>{
  const world="survival-17",objective="minecraft:story/mine_stone";
  const b={...binding,game:"minecraft",edition:"java",goal:{world,objective,baseline:0,target:2},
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
  await checkRecordingFiles(b,[String(start),String(end),before,after]);
  expect(()=>readCaptureFiles(b,[String(start),String(end),after,after])).toThrow("independent");
  b.roster[0].account="../elsewhere";
  expect(load).toThrow("UUID");
});

it("imports a host's original commander result and rejects the wrong recording",async ()=>{
  const b={...binding,game:"total-annihilation-commander-pack",edition:"open-annihilation",build:"0.9.13",
    match:"a".repeat(64),map:"Metal",roster:roster.map((p,i)=>({...p,team:String(i+1),side:String(i+1)}))};
  const files=["meta.json","index.json","observation.json"].map(f=>join(dir(),f));
  writeFileSync(files[2],JSON.stringify({attempt,map:b.map,build:b.build,
    players:b.roster.map(({side,account})=>({side,account}))}));
  writeFileSync(files[0],JSON.stringify({oademo:1,recording:{sha256:b.match},
    recorded:{by:"open-annihilation 0.9.13",how:"multiplayer",after_crash:false},
    game:{kind:"multiplayer",ended:"finished",length_ticks:1800},map:{name:b.map},
    players:[1,2].map(number=>({number,kind:"human"}))}));
  writeFileSync(files[1],JSON.stringify({oademo_timeline:1,length:{ticks:1800},ended:{how:"finished",tick:1800},
    verdict:{finished:true,clean:true,paced:true,content_differs:false,errors:0},result:{by:"commanders",winners:[2]},
    players:[1,2].map(number=>({number,watcher:false,final:{kills:5,losses:4,commanders_lost:2-number}}))}));
  const check=()=>captureRound(b.game,b,readCaptureFiles(b,[String(start),String(end),...files]));
  expect(check().result).toEqual({kind:"strategy",winner:"2"});
  await checkRecordingFiles(b,[String(start),String(end),...files]);
  b.match="b".repeat(64);
  expect(check).toThrow("Unrelated");
});

it("requires the independent slot mapping for a closed Jedi Academy team log",async ()=>{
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
  await checkRecordingFiles(b,[String(start),String(end),log,slots]);
  writeFileSync(slots,JSON.stringify({1:blue,3:red}));
  expect(read).toThrow("Unbound");
  writeFileSync(slots,JSON.stringify({32:red,3:blue}));
  expect(read).toThrow("slot map");
});

it("writes a single exclusive private order and reads the recorder's result",async ()=>{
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
    await checkRecordingFiles(binding,[file]);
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
it("imports raw Tracker and paired CnCNet files with an independent witness window",async ()=>{
  const seats=roster.map((p,i)=>({...p,account:String(i+1),side:String(i+1),team:String(i+1)}));
  const tracker={...binding,game:"project-reality-bf2",roster:seats,map:"black_gold:gpm_cq:64"};
  const dune={...binding,game:"dune-2000",roster:seats,map:"arena"};
  const observation=join(dir(),"observation.json");
  writeFileSync(observation,JSON.stringify({attempt,map:dune.map,build:dune.build,
    players:seats.map(({side,account})=>({side,account}))}));
  const replay=join(dir(),"game.PRdemo"), one=join(dir(),"1.dmp"), two=join(dir(),"2.dmp");
  writeFileSync(replay,Buffer.from(demo(start),"base64"));
  writeFileSync(one,Buffer.from(report("1"),"base64"));
  writeFileSync(two,Buffer.from(report("2"),"base64"));
  const args=[String(start),String(end)];
  await checkRecordingFiles(tracker,[...args,replay]);
  await checkRecordingFiles(dune,[...args,one,two,observation]);
  expect(captureRound(tracker.game,tracker,readCaptureFiles(tracker,[...args,replay])).result.kind).toBe("territory");
  expect(captureRound(dune.game,dune,readCaptureFiles(dune,[...args,one,two,observation])).result).toEqual({kind:"strategy",winner:"1"});
  expect(()=>captureRound(dune.game,dune,readCaptureFiles(dune,[...args,one,one,observation]))).toThrow("disagree");
  expect(()=>readCaptureFiles(dune,[...args,one,two])).toThrow();
  expect(()=>readCaptureFiles(dune,[...args,one])).toThrow();
  expect(()=>readCaptureFiles(tracker,[String(start-1),String(end),replay])).toThrow("reservation");
});

it.each(["counter-strike-source","team-fortress-2"])("requires final scores and an independent room witness for %s",async game=>{
  const tf=game==="team-fortress-2";
  const [left,right]=tf?["Red","Blue"]:["CT","TERRORIST"];
  const map=tf?"koth_king":"de_dust2";
  const seats=Array.from({length:tf?6:4},(_,i)=>({
    account:"7656119800000000"+i,id:"p"+i,team:i%2?"b":"a",side:i%2?right:left,bot:false
  }));
  const b={...binding,game,map,roster:seats};
  const slots=seats.map(({account,side},i)=>({slot:i+1,account,side,bot:false}));
  const witness={game,map,build:b.build,attempt,match:b.match,started:start,ended:end,completed:true,slots};
  const score=join(dir(),"final.log"),room=join(dir(),"room.json");
  const lines=(x:number,y:number)=>[
    'Team "'+right+'" scored "'+y+'" with "'+seats.length/2+'" players',
    'Team "'+left+'" scored "'+x+'" with "'+seats.length/2+'" players',
    'Log file closed.'
  ].map(line=>"L 11/14/2023 - 22:14:20: "+line).join("\r\n");
  const final=tf?lines(2,1):lines(8,7);
  function read(text=final,changes:object={}){
    writeFileSync(score,text);
    writeFileSync(room,JSON.stringify({...witness,...changes}));
    const segment=readRecording(b,[score,room]);
    if(segment.kind!=="log")throw Error("Expected Source log");
    return logRound(game,b,segment).result;
  }
  expect(read()).toEqual({kind:"teams",winner:left});
  await checkRecordingFiles(b,[score,room]);
  expect(read(tf?lines(0,2):lines(3,12))).toEqual({kind:"teams",winner:right});
  for(const invalid of [lines(1,0),lines(2,2),lines(3,1),final.replace(right,left),final.replace("Log file closed.",""),
    final+"\nLog file closed.",'World triggered "Round_Start"\n'+final,final.replace(/with "\d+"/,'with "1"')])
    expect(()=>read(invalid)).toThrow();
  for(const changes of [{completed:false},{map:"other"},{game:"other"},{build:"other"},{attempt:"other"},{match:"other"},
    {started:start-1},{ended:end+1},{slots:slots.slice(1)},...[{bot:true},{slot:2},{account:slots[2].account},
      {account:"76561198000000009"},{side:right}].map(change=>({slots:[{...slots[0],...change},...slots.slice(1)]}))])
    expect(()=>read(final,changes)).toThrow();
});

it("selects the reserved Red Eclipse team duel from server history and excludes other modes and players",async ()=>{
  const file=join(dir(),"matches.json");
  const seats=roster.map((p,i)=>({...p,side:i?"omega":"alpha",team:i?"two":"one"}));
  const b={...binding,game:"red-eclipse",map:"bloodlust",match:"bloodlust-"+end/1000,roster:seats};
  const players=seats.map(p=>({handle:p.account,team:p.side,frags:3,deaths:2}));
  const teams=seats.map((p,i)=>({team:p.side,score:5-i}));
  const match={map:b.map,ended:end/1000,duration:60,modeid:2,mutators:0,players,teams};
  function read(changes:object={},extra:object={...match,ended:match.ended+60}){
    writeFileSync(file,JSON.stringify([extra,{...match,...changes}]));
    return readRecording(b,[file]);
  }
  expect(read()).toMatchObject({kind:"provider",body:match});
  await checkRecordingFiles(b,[file]);
  expect(()=>read({},match)).toThrow();
  for(const changes of [{map:"other"},{ended:match.ended-1},{duration:61},{draw:true},{timed:true},{modeid:3},{mutators:1},
    {teams:teams.map(t=>({...t,score:1}))},{players:players.slice(1)},...[{bot:true},{handle:"unlinked"},{team:"omega"}]
      .map(change=>({players:[{...players[0],...change},players[1]]}))])
    expect(()=>read(changes)).toThrow();
});
