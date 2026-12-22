// Exercise the worker-to-campaign boundary using framed test bytes only.
// No browser upload, real lobby connection or external game process.
const {strict:assert}=require("node:assert");
const {open,mkdtemp,rm,writeFile}=require("node:fs/promises");
const path=require("node:path");
const os=require("node:os");

module.exports=async function rehearse({campaigns,key,template,leader,roster}){
  const {openRaBuild,openRaReader}=require("../src/lib/events/openraReplay.ts");
  const {campaignSummary}=require("../src/lib/events/campaign.ts");
  const schedule=Array.from({length:5},(_,i)=>({mapId:String(i+1).repeat(40),startsAt:"2026-02-0"+(i+1)+"T11:30:00Z"}));
  const players=roster.map(({id,team},i)=>({id,team,teamNumber:i+1,clientIndex:i+4,fingerprint:"local-player-"+i}));
  const dir=await mkdtemp(path.join(os.tmpdir(),"pb-rehearse-"));
  try {
    for(const [i,map] of schedule.entries()){
      const date=map.startsAt.slice(0,10);
      const attempt="night-"+i;
      const lobby={players,attempt,mapId:map.mapId,startedAt:date+"T12:00:00Z",closedAt:date+"T12:31:00Z"};
      const text=["Root:","\tMod: ra","\tVersion: "+openRaBuild.build,"\tMapUid: "+map.mapId,
        "\tStartTimeUtc: "+date+" 12-00-00","\tEndTimeUtc: "+date+" 12-30-00",
        ...players.flatMap((p,index)=>["Player@"+index+":","\tClientIndex: "+p.clientIndex,"\tFingerprint: "+p.fingerprint,
          "\tTeam: "+p.teamNumber,"\tIsHuman: True","\tIsBot: False","\tOutcome: "+(index===i%2?"Won":"Lost"),
          "\tOutcomeTimestampUtc: "+date+" 12-27-00"])].join("\n");
      const bytes=Buffer.from(text);
      const number=n=>{const b=Buffer.alloc(4);b.writeInt32LE(n);return b};
      const target=path.join(dir,attempt+".orarep");
      await writeFile(target,Buffer.concat([Buffer.from("fixture"),number(-1),number(1),number(bytes.length),bytes,number(bytes.length+4),number(-2)]));
      const handle=await open(target,"r");
      try{
        const source=openRaReader(lobby,handle);
        if(!i)await campaigns().create({...openRaBuild,eventId:key,organizerId:String(leader),template,players:roster,schedule},source);
        const current=await campaigns().get(key);
        assert.equal(current.next,i);
        await campaigns().start(key,current.revision,attempt,source);
        await Promise.all([campaigns().finish(key,attempt,source),campaigns().finish(key,attempt,source)]);
        const persisted=await campaigns().get(key);
        assert.equal(persisted.revision,(i+1)*2);
        assert.equal(persisted.chapters[i].evidence.durationSeconds,1620);
        assert(!JSON.stringify(persisted).includes("local-player-"));
      }finally{await handle.close()}
    }
    const summary=campaignSummary(await campaigns().get(key));
    assert.deepEqual(summary.teams.map(t=>t.wins),[3,2]);
    assert.equal(summary.next,5);
    assert.equal(summary.standing,players[0].team+" won the campaign.");
    console.log("OpenRA v1 replay fixture passed all five maps with duplicate delivery");
  }finally{await rm(dir,{recursive:true,force:true})}
};
