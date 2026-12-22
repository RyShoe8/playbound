// This preview always allocates its own loopback database. Never accept a database URI.
const {MongoMemoryReplSet} = require("mongodb-memory-server");
const mongoose = require("mongoose");
const path = require("node:path");
const crypto = require("node:crypto");
const {spawn} = require("node:child_process");
const fs = require("node:fs");
const gameList = require("../../launcher/catalog.js").filter(g => !g.testing && g.status === "published");
const dir = path.resolve(__dirname, "..");
const port = 3216;
const origin = "http://127.0.0.1:" + port;
let mongo, child;
async function close() {
  if (child && child.exitCode === null) child.kill();
  if (mongo) await mongo.stop();
}
async function main() {
  if (fs.readdirSync(dir).some(name=>/^\.env(\.(local|development|development\.local|production|production\.local))?$/.test(name))) throw Error("Run in a worktree without live service environment files");
  mongo = await MongoMemoryReplSet.create({binary:{version:"7.0.24"},replSet:{count:1,ip:"127.0.0.1",dbName:"playbound_preview",storageEngine:"wiredTiger"}});
  const uri = mongo.getUri("playbound_preview");
  if(!/^mongodb:\/\/127\.0\.0\.1:\d+\/playbound_preview\?replicaSet=[a-zA-Z0-9_-]+$/.test(uri))throw Error("Unexpected preview instance");
  const conn=await mongoose.createConnection(uri).asPromise();
  try {
    // The disposable preview skips automatic model indexes. TopicComposer uses
    // the DiscussionTopic text index to check for related posts while typing.
    await conn.collection("discussiontopics").createIndex({title:"text",body:"text",tags:"text"});
    const demos = new Map();
    // Public read endpoints supply the complete editorial for the example titles.
    await Promise.all(["openra","deus-ex-goty-edition"].map(async slug => {
      const r=await fetch("https://playbound.club/api/launcher/games/"+slug,{signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error("Game detail unavailable for "+slug);
      const detail=await r.json();
      if(detail.slug!==slug)throw Error("Unexpected title");
      demos.set(slug,detail);
    }));
    const games=gameList.map(g=>{
      const d = demos.get(g.slug) || {};
      const paid = g.accessTier==="VALUE";
      const fields = ["screenshots","videos","website","controls","hasControllerSupport","thatOneThing","whyWePickedIt","faq","installSteps","bestFor","notFor","longDescription","hardwareRequirements","firstPlaySteps","multiplayerGamingSteps"];
      return {
        slug:g.slug,title:g.title,tagline:g.blurb,description:d.description||g.blurb,developerSlug:g.developerSlug||"independent",
        developerName:d.developer?.name|| (typeof d.developer==="string"?d.developer:null),
        license:d.license||"",genres:g.genres||[],tags:g.tags||[],releaseYear:g.releaseYear,sizeMB:0,platforms:g.platforms||[],
        features:g.features||[],launchMethods:g.launchMethods||[],coverImage:g.coverImage,art:{from:g.art?.[0],to:g.art?.[1],icon:""},
        status:"published",publishedAt:new Date(g.publishedAt||Date.now()),createdAt:new Date(g.createdAt||Date.now()),playboundSupported:true,
        access:{priceType:paid?"PAID":"FREE",purchaseRequired:paid,regularPriceCents:d.commerce?.regularPriceCents||g.fromPriceCents,currentPriceCents:g.fromPriceCents,qualifyingPriceCents:d.commerce?.qualifyingPriceCents||g.fromPriceCents,offers:(d.commerce?.sources||[]).map(o=>({...o,isActive:true}))},
        systemRequirements:d.systemRequirements||{min:"",recommended:""},...Object.fromEntries(fields.filter(k=>d[k]!=null).map(k=>[k,d[k]]))
      };
    });
    if(!games.length)throw Error("Sync the public launcher catalog first");
    await conn.collection("cataloggames").insertMany(games);
    const editions = gameList.flatMap(g=>(g.editions||[]).filter(e=>!e.virtual).map((e,i)=>({
      ...e,gameSlug:g.slug,visibility:"public",status:"active",sortOrder:i,createdAt:new Date(),updatedAt:new Date()
    })));
    if(editions.length)await conn.collection("editions").insertMany(editions);
    const leader=new mongoose.Types.ObjectId();
    // Ordinary local users for multi-device tests, with no admin rights.
    const pass=crypto.randomBytes(18).toString("base64url");
    const password=await require("bcryptjs").hash(pass,10);
    const identities=[{_id:leader,username:"PreviewHost"},{_id:new mongoose.Types.ObjectId(),username:"PreviewPlayer"}];
    await conn.collection("users").insertMany(identities.map(user=>({...user,email:user.username.toLowerCase()+"@example.invalid",name:user.username,
      role:"user",password,emailVerified:true,createdAt:new Date(),updatedAt:new Date()})));
    // Isolated ownership cases. The same product can be on several stores,
    // a phone can own desktop games and a store redirect confirms nothing.
    if(process.env.PB_LOCAL_LIBRARY === "1") {
      await conn.collection("libraryentries").insertMany([
        {gameSlug:"openra",platform:"desktop",installed:true,source:"launcher"},
        {gameSlug:"xonotic",platform:"desktop",installed:false,saved:true,source:"manual"},
        {gameSlug:"openttd",platform:"android",installed:true,source:"store_redirect"},
      ].map(row=>({...row,userId:leader,addedAt:new Date(),updatedAt:new Date()})));
      await conn.collection("ownedstorelibraries").insertOne({userId:leader,source:"playnite",games:[
        {store:"Steam",id:"110",title:"OpenRA"},
        {store:"Steam",id:"220",title:"Half-Life 2"},
        {store:"Epic",id:"celeste",title:"Celeste"},
        {store:"GOG",id:"400",title:"Deus Ex"},
        {store:"Epic",id:"deus-ex",title:"Deus Ex"},
      ]});
    }
    if(process.env.PB_LOCAL_ACCOUNT_FILE){
      const deviceToken=crypto.randomBytes(32).toString("hex");
      // Separate authenticated host for pre-selection launchers. No executable
      // is started and no real party or user is touched by this fixture.
      const legacyToken=crypto.randomBytes(32).toString("hex");
      const legacy=new mongoose.Types.ObjectId();
      await conn.collection("users").insertOne({_id:legacy,username:"LegacyHost",role:"user",
        email:"legacy@example.invalid",launcherTokenCreatedAt:new Date(),
        launcherTokenHash:crypto.createHash("sha256").update(legacyToken).digest("hex")});
      await conn.collection("parties").insertOne({_id:new mongoose.Types.ObjectId("6880000000000000000000bf"),
        gameSlug:"openra",leaderId:legacy,hostMode:"self",launchAttempt:crypto.randomUUID(),
        name:"Legacy bind",visibility:"private",status:"launching",selfHostReady:false,maxSize:2,
        members:[{userId:legacy,role:"leader",ready:true,joinedAt:new Date()}],
        modSlugs:[],createdAt:new Date(),updatedAt:new Date(),lastActivity:new Date()});
      await conn.collection("users").updateOne({_id:leader},{$set:{
        launcherTokenHash:crypto.createHash("sha256").update(deviceToken).digest("hex"),
        launcherTokenCreatedAt:new Date()
      }});
      const folder=path.resolve(__dirname,"../../launcher/dist/preview-checks");
      fs.mkdirSync(folder,{recursive:true});
      fs.writeFileSync(path.join(folder,"local-accounts.json"),JSON.stringify({deviceToken,legacyToken,email:identities.map(u=>u.username.toLowerCase()+"@example.invalid"),password:pass}),{mode:0o600});
    }
    // Run a single fictional result through the same validation as a real reader.
    // This fixture lives only in the temporary loopback database.
    require("tsx/cjs");
    const {campaignRepository}=require("../src/lib/events/campaignRepository.ts");
    const campaigns=()=>campaignRepository(conn.collection("event_campaigns"));
    const campaignId=new mongoose.Types.ObjectId("688000000000000000000002");
    const dates=[-1,1,2,3,4].map(d=>new Date(Date.now()+d*86400000));
    const roster=identities.map((u,i)=>({id:String(u._id),name:u.username,team:i?"Westguard":"Northwatch"}));
    const identity={source:"local-demo",gameSlug:"openra",editionSlug:"official",build:"simulated"};
    const reader={...identity,readFinal:async attempt=>({...identity,matchId:"demo-round-1",mapId:"map-1",attempt,
      players:roster.map(({id,team},i)=>({id,team,kills:i?9:16,losses:i?16:9})),
      winner:roster[0].team,finishedAt:new Date(dates[0].getTime()+1800000).toISOString()})};
    const template={key:"northline",version:1};
    const story=require("../src/lib/events/campaignTemplates.ts").campaignTemplate(identity.gameSlug,identity.editionSlug,template);
    const campaign=await campaigns().create({...identity,eventId:String(campaignId),organizerId:String(leader),template,
      players:roster,schedule:dates.map((date,i)=>({mapId:"map-"+(i+1),startsAt:date.toISOString()}))
    },reader);
    await campaigns().start(String(campaignId),campaign.revision,"demo-1",reader);
    await campaigns().finish(String(campaignId),"demo-1",reader);
    await conn.collection("platformevents").insertOne({_id:campaignId,title:campaign.name,eventType:"campaign",gameSlug:identity.gameSlug,
      organizerId:leader,hostType:"community",startsAt:dates[0],endsAt:new Date(dates[4].getTime()+7200000),publishedAt:dates[0],
      visibility:"public",status:"live",createdAt:dates[0],updatedAt:new Date(),description:story.summary});
    // Rehearse all five nights in a separate fixture. Drop only this exact temporary row.
    const key=String(new mongoose.Types.ObjectId());
    await require("./preview-openra.cjs")({campaigns,key,template,leader,roster});
    await conn.collection("event_campaigns").deleteOne({_id:key});
    console.log("Northline rehearsal passed all five saves with duplicate result delivery");
    await conn.collection("eventrsvps").insertMany(identities.map(user=>({userId:user._id,eventId:campaignId,status:"going",createdAt:new Date(),updatedAt:new Date()})));
    console.log("Local campaign",origin+"/events/"+campaignId);
    const etId=new mongoose.Types.ObjectId("688000000000000000000005");
    const {scheduleMissions,etBuild,etReader,missionReader}=require("../src/lib/events/campaignMissions.ts");
    const {applyFinal,beginChapter}=require("../src/lib/events/campaign.ts");
    const squad=scheduleMissions(etBuild.gameSlug,String(etId),String(leader),roster.slice(0,2).map(({id,name})=>({id,name})),dates[0]);
    const etStart=beginChapter(squad,"demo-et",missionReader(etBuild.gameSlug));
    const report={build:etBuild.build,attempt:"demo-et",map:"oasis",winner:"allies",seconds:943,
      players:squad.players.map((player,i)=>({seat:i,bot:!!player.bot,side:i%2?"axis":"allies",kills:10-i,deaths:5+i,assists:i,xp:90-i*7}))};
    const etFinished=await applyFinal(etStart,etReader(etStart,report,+dates[0],+dates[0]+943000),"demo-et");
    await conn.collection("event_campaigns").insertOne({_id:String(etId),campaign:{...etFinished,source:"local-demo"}});
    await conn.collection("platformevents").insertOne({_id:etId,title:squad.name,eventType:"campaign",gameSlug:squad.gameSlug,editionSlug:squad.editionSlug,
      organizerId:leader,hostType:"community",startsAt:dates[0],endsAt:new Date(+dates[4]+7200000),publishedAt:dates[0],
      visibility:"public",status:"live",createdAt:dates[0],updatedAt:new Date(),description:"ET: Legacy · Two human players and four bots in an objective campaign."});
    await conn.collection("eventrsvps").insertMany(identities.slice(0,2).map(user=>({userId:user._id,eventId:etId,status:"going",createdAt:new Date(),updatedAt:new Date()})));
    console.log("Local ET campaign",origin+"/events/"+etId);
    const duelId=new mongoose.Types.ObjectId("688000000000000000000006");
    const duel=scheduleMissions("openra",String(duelId),String(leader),roster.slice(0,2).map(({id,name})=>({id,name})),new Date());
    await conn.collection("event_campaigns").insertOne({_id:String(duelId),campaign:{...duel,source:"local-demo"}});
    await conn.collection("platformevents").insertOne({_id:duelId,title:duel.name+" · Duel",eventType:"campaign",gameSlug:duel.gameSlug,editionSlug:duel.editionSlug,
      organizerId:leader,hostType:"community",startsAt:new Date(duel.chapters[0].startsAt),endsAt:new Date(Date.parse(duel.chapters[4].startsAt)+7200000),publishedAt:new Date(),
      visibility:"public",status:"live",createdAt:new Date(),updatedAt:new Date(),description:"Red Alert · Five maps and two commanders on the Northline."});
    await conn.collection("eventrsvps").insertMany(identities.slice(0,2).map(user=>({userId:user._id,eventId:duelId,status:"going",createdAt:new Date(),updatedAt:new Date()})));
    console.log("Local duel campaign",origin+"/events/"+duelId);
    const tourId=new mongoose.Types.ObjectId("688000000000000000000003");
    const bracket=new mongoose.Types.ObjectId();
    await conn.collection("platformevents").insertOne({_id:tourId,title:"OpenRA • River Cup",eventType:"tournament",
      gameSlug:"openra",organizerId:leader,hostType:"community",startsAt:new Date(Date.now()-600000),
      endsAt:new Date(Date.now()+86400000),publishedAt:dates[0],visibility:"public",status:"live",
      createdAt:new Date(),updatedAt:new Date(),description:"Local tournament rehearsal. Check in and play for the river crossing."});
    await conn.collection("tournaments").insertOne({_id:bracket,eventId:tourId,format:"single_elim",teamSize:1,checkInRequired:true});
    await conn.collection("tournamentparticipants").insertMany(identities.map((user,i)=>({userId:user._id,
      state:"registered",tournamentId:bracket,createdAt:new Date(Date.now()+i)})));
    await conn.collection("eventrsvps").insertMany(identities.map(user=>({userId:user._id,eventId:tourId,status:"going",createdAt:new Date(),updatedAt:new Date()})));
    const id=new mongoose.Types.ObjectId("688000000000000000000001");
    await conn.collection("parties").insertOne({_id:id,leaderId:leader,gameSlug:"openra",name:"Preview game night",
      status:"forming",visibility:"public",members:[{userId:leader,role:"leader",ready:false,joinedAt:new Date()}],
      // The address belongs to the documentation range. No real server is dialled.
      hostMode:"public",publicServer:{id:"example-only",name:"Local rehearsal",host:"192.0.2.42",port:1234},
      maxSize:4,modSlugs:[],createdAt:new Date(),updatedAt:new Date(),lastActivity:new Date()});
    console.log("Guest room",origin+"/party/"+id);
    console.log("Isolated catalog",games.length,"games",editions.length,"editions");
  } finally {await conn.close()}
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(systemroot|comspec|path|pathext|userprofile|localappdata|appdata|temp|tmp|home|windir|programfiles|next_public_preview_areas)$/i.test(k)));
  Object.assign(env,{VERCEL_ENV:"preview",NEXT_PUBLIC_PLAYBOUND_PREVIEW:"1",PLAYBOUND_LOCAL_PREVIEW:"1",MONGODB_URI:uri,NEXTAUTH_URL:origin,NEXTAUTH_SECRET:crypto.randomBytes(36).toString("hex"),NEXT_TELEMETRY_DISABLED:"1"});
  const build=process.argv.includes("--build");
  const start=process.argv.includes("--serve");
  function run(args) {
    child=spawn(process.execPath,[require.resolve("next/dist/bin/next"),...args],{
      env:{...env,RAYON_NUM_THREADS:"3"},stdio:"inherit",cwd:dir,windowsHide:true
    });
    child.once("exit",async code=>{
      if(code===0 && args[0]==="build" && start) return run(["start","--hostname","127.0.0.1","--port",String(port)]);
      await close(); process.exitCode=code??1;
    });
  }
  run(build?["build"]:[start?"start":"dev","--hostname","127.0.0.1","--port",String(port)]);
}
process.once("SIGINT",close);
process.once("SIGTERM",close);
main().catch(async error=>{ console.error(error.message); await close(); process.exitCode=1 });
