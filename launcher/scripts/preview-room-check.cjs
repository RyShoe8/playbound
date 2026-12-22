// Local-only end-to-end check. Do not accept remote endpoints or real credentials.
const {request}=require("@playwright/test");
const assert=require("node:assert/strict");
const fs=require('node:fs');
const file=__dirname+"/../dist/preview-checks/local-accounts.json";
const {email,password,legacyToken}=JSON.parse(fs.readFileSync(file));
const origin="http://127.0.0.1:3216";
const path="/api/parties/688000000000000000000001";
const contexts=[];
let browser;
async function capture(client,url,key,focus){
 if(!process.argv.includes("--screens"))return;
 browser??=await require("@playwright/test").chromium.launch();
 const ctx=await browser.newContext({baseURL:origin,storageState:await client.storageState(),reducedMotion:"reduce"});
 try{
  const page=await ctx.newPage();
  const response=await page.goto(url,{waitUntil:"domcontentloaded"});
  assert.equal(response.status(),200);
  assert.equal(new URL(page.url()).origin,origin);
  await page.waitForTimeout(750);
  if(key==="composer"){
   await page.getByRole("button",{name:"Start a discussion",exact:true}).first().click({timeout:8000});
   const related=page.waitForResponse(res=>new URL(res.url()).origin===origin && new URL(res.url()).searchParams.get("q")==="Where should we start with OpenRA?",{timeout:8000});
   await page.getByPlaceholder("Discussion title").fill("Where should we start with OpenRA?");
   await page.getByPlaceholder("Write your post. Markdown is supported.").fill("Two of us are learning Red Alert. Which map would you pick for a first match?");
   const suggestions=await related;
   assert.equal(suggestions.status(),200);
   assert(Array.isArray((await suggestions.json()).topics));
  }
  if(key==="notifications")await page.getByRole("button",{name:"Inbox",exact:true}).first().click();
  for(const width of [1187,390,320]){
   await page.setViewportSize({width,height:850});
   await page.waitForTimeout(280);
   const target=page.locator(focus).first();
   if(await target.isVisible())await target.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
   if(key==="notifications" || key==="readylaunch"){
    const panel=page.locator(key==="notifications"?".pb-inbox-popover":".party-endpoint").first();
    await panel.waitFor({state:"visible",timeout:6000});
    const rect=await panel.boundingBox();
    assert(rect && rect.x>=0 && rect.x+rect.width<=width+1,key+" clipped at "+width+"px");
    if(key==="readylaunch"){
     const copy=panel.getByRole("button",{name:"Copy IP"});
     const address=panel.locator("span").nth(1);
     const btn=await copy.boundingBox(),addr=await address.boundingBox();
     assert(btn && addr && addr.x+addr.width<=btn.x && btn.x+btn.width<=width,"overlapping address");
     if(width<=390){
      const textLine=await address.evaluate(el=>Number.parseFloat(getComputedStyle(el).lineHeight));
      console.log("Address bounds",width,btn,addr,textLine);
      await panel.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      assert(btn.height>=44 && addr.height<=textLine+1,"address or tap target too small at "+width+"px");
     }
    }
   }
   await page.screenshot({path:__dirname+"/../dist/preview-checks/"+key+width+".png"});
   console.log(key,width,new URL(page.url()).pathname,await target.isVisible(),await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
  }
 }finally{await ctx.close()}
}
async function session(user){
 const http=await request.newContext({baseURL:origin,timeout:120000,maxRedirects:0,extraHTTPHeaders:{Origin:origin}});
 contexts.push(http);
 if(user){
   assert(user.endsWith("@example.invalid"));
   const {csrfToken}=await (await http.get("/api/auth/csrf")).json();
   const login=await http.post("/api/auth/callback/credentials",{form:{email:user,password,csrfToken,callbackUrl:origin+"/friends",json:"true"},maxRedirects:0});
   const data=await (await http.get("/api/auth/session")).json();
   if(!data.user?.id) throw Error("Local authentication failed "+login.status()+" "+new URL((await login.json()).url||origin,origin).searchParams.get('error'));
 }
 return http;
}
async function result(res,expected=200){
 const body=await res.json();
 assert.equal(res.status(),expected,String(res.status())+" "+(body?.error||""));
 return body;
}
async function switches(host,member,guest){
 const set=async patch=>(await result(await host.patch(path,{data:patch}))).party;
 const fetchState=async who=>(await result(await who.get(path))).party;
 const see=async action=>(await result(await guest.post(path+"/visitor",{data:{action}}))).room;
 const current=await fetchState(host);
 if(!current.members.some(m=>m.username==="PreviewPlayer"))await result(await member.post(path+"/join",{data:{}}));
 await see("enter");
 try{
   const initial=await fetchState(host);
   await result(await member.post(path+"/ready",{data:{ready:true,selection:initial.selection}}));
   const first=await set({editionSlug:"combined-arms"});
   assert.notEqual(first.selection,initial.selection);
   assert(first.members.every(p=>!p.ready));
   const edition=await see("ping");
   assert.equal(edition.game,"/games/openra/editions/combined-arms");
   assert(edition.edition);
   await result(await member.post(path+"/ready",{data:{ready:true,selection:initial.selection}}),409);
   await set({editionSlug:null});
   const mod=await set({openRaMod:"cnc"});
   assert.equal(mod.openRaMod,"cnc");
   const other=await set({gameSlug:"openttd"});
   assert.equal(other.gameSlug,"openttd");
   assert(!other.openRaMod && !other.publicServer?.host);
   assert.equal((await fetchState(member)).gameSlug,"openttd");
   assert.equal((await see("ping")).title,"OpenTTD");
   assert.equal((await member.patch(path,{data:{gameSlug:"openra"}})).status(),403);
   console.log("Live local room switched editions, rulesets and games for host, member and visitor, with stale ready refused.");
 }finally{
   await set({gameSlug:"openra"});
   await set({editionSlug:null});
   await set({openRaMod:null});
   await set({hostMode:"public"});
   await set({publicServer:{id:"example-only",name:"Local rehearsal",host:"192.0.2.42",port:1234}});
   await see("leave");
   await result(await member.post(path+"/leave",{data:{}}));
 }
}
async function legacyBind(){
 assert.match(legacyToken,/^[0-9a-f]{64}$/);
 const old=await request.newContext({baseURL:origin,timeout:30000,maxRedirects:0,
   extraHTTPHeaders:{authorization:"Bearer "+legacyToken,"user-agent":"playbound-launcher"}});
 contexts.push(old);
 const route="/api/parties/6880000000000000000000bf/self-host-ready";
 for(const data of ["broken",{}, {attempt:null},{attempt:"12345678-1234-1234-1234-123456789abc"}])
   await result(await old.post(route,{data}),400);
 const accepted=await result(await old.post(route));
 assert.equal(accepted.party.status,"playing");
 assert.equal(accepted.party.selfHostReady,true);
 await result(await old.post(route),400);
 console.log("Legacy launcher bind passed. Invalid, replaced and repeated acknowledgements rejected.");
}
async function run(){
 if(process.argv.includes("--legacy"))return legacyBind();
 const host=await session(email[0]), member=await session(email[1]), guest=await session();
 console.log("Both local users authenticated");
 if(process.argv.includes("--composer"))return capture(host,"/games/openra?tab=discussion","composer",'input[placeholder="Discussion title"]');
 if(process.argv.includes("--ready-only"))return capture(host,"/friends","readylaunch","#active-party");
 if(process.argv.includes("--inbox"))return capture(host,"/friends","notifications",'button[aria-label="Inbox"]');
 if(process.argv.includes("--switches"))return switches(host,member,guest);
 const story="/api/events/688000000000000000000002/story";
 const leaveCampaign=await member.post("/api/events/688000000000000000000002/rsvp",{data:{status:"not_going"}});
 assert.equal(leaveCampaign.status(),400);
 const chapter={revision:2,index:0,field:"recap",text:"Westguard pulled back. Northwatch held the ridge."};
 assert.equal((await guest.patch(story,{data:chapter})).status(),401);
 assert.equal((await member.patch(story,{data:chapter})).status(),403);
 assert.equal((await host.patch(story,{data:{...chapter,winner:"Westguard"}})).status(),400);
 const saved=await host.patch(story,{data:chapter});
 if(saved.status()===200){
   const summary=await saved.json();
   assert.equal(summary.chapters[0].winner,"Northwatch");
   assert.equal(summary.chapters[0].recap,chapter.text);
   assert.equal(summary.next,1);
   assert.equal(summary.teams[0].mine,true);
   assert.equal(summary.teams[0].team,"Northwatch");
   assert.deepEqual(summary.teams[0].record,["Win"]);
   assert.equal((await host.patch(story,{data:{...chapter,text:"Outdated"}})).status(),409);
 }else assert.equal(saved.status(),409);
 const reopened=await member.get("/events/688000000000000000000002");
 assert.equal(reopened.status(),200);
 assert.ok((await reopened.text()).includes(chapter.text));
 console.log("Campaign passed: organizer-only story, rejected score submission, stale write conflict and cross-session reload");
 const second=await result(await member.get(story.slice(0,-6)));
 assert.equal(second.campaign.teams[0].team,"Westguard");
 assert.deepEqual(second.campaign.teams[0].record,["Loss"]);
 const spectator=await result(await guest.get(story.slice(0,-6)));
 assert.ok(spectator.campaign.teams.every(team=>!team.mine));
 const lobby=await result(await host.get(path));
 if(!lobby.party?.members?.some(m=>m.username==='PreviewPlayer')){
   await result(await member.post(path+"/join",{data:{}}));
 }
 const data=await result(await guest.post(path+"/visitor",{data:{action:"enter"}}));
 assert.equal(data.room.game,"/games/openra");
 assert.equal(data.room.title,"OpenRA");
 assert.equal(data.room.status,"forming");
 assert.equal(data.room.playing,2);
 assert.equal(data.room.guests,1);
 assert.equal(data.room.capacity,4);
 assert.equal(data.room.mode,"public");
 const extra=await Promise.all([session(),session()]);
 const claims=await Promise.all(extra.map(user=>user.post(path+"/visitor",{data:{action:"enter"}})));
 assert.deepEqual(claims.map(r=>r.status()).sort(),[200,409]);
 const lastSeat=extra[claims.findIndex(r=>r.ok())];
 await result(await lastSeat.post(path+"/visitor",{data:{action:"leave"}}));
 console.log("Two guests contended for one slot, exactly one admitted.");
 assert.equal(data.room.selection,undefined);
 assert(!data.room.address && !data.room.voice && !data.room.members);
 assert.equal((await guest.get(path)).status(),401);
 assert.equal((await guest.post(path+"/launch",{data:{}})).status(),401);
 const line="Local party chat "+Date.now();
 await result(await guest.post(path+"/visitor",{data:{action:"say",content:line}}));
 const messages=await result(await member.get(path+"/chat"));
 assert(messages.messages.some(m=>m.content===line));
 await result(await host.post(path+"/chat",{data:{content:"Welcome to the match!"}}));
 const reply=await result(await guest.post(path+"/visitor",{data:{action:"ping"}}));
 assert(reply.messages.some(m=>m.content==="Welcome to the match!"));
 await result(await guest.post(path+"/visitor",{data:{action:"leave"}}));
 await result(await guest.post(path+"/visitor",{data:{action:"ping"}}),401);
 const selection=(await result(await host.get(path))).party.selection;
 assert.match(selection,/^[a-f0-9]{64}$/);
 const stale={selection:"0".repeat(64)};
 await result(await host.post(path+"/ready",{data:{...stale,ready:true}}),409);
 await result(await host.post(path+"/ready",{data:{ready:true,selection:null}}),400);
 await result(await host.post(path+"/ready",{data:{ready:true,selection}}));
 const before=await host.post(path+"/launch",{data:{}});
 assert.equal(before.status(),403,"must wait for the other player");
 await result(await host.post(path+"/ready",{data:{ready:false,selection}}));
 await Promise.all([member,host].map(async client=>result(await client.post(path+"/ready",{data:{ready:true,selection}}))));
 assert.equal((await result(await member.get(path))).party.status,"ready");
 for(const route of ["/launch","/join-game"]){
   await result(await host.post(path+route,{data:stale}),409);
   await result(await host.post(path+route,{data:{selection:0}}),400);
 }
 console.log("Both players ready concurrently. Stale selections blocked before launch.");
 const other={id:"another-preview",name:"Test lobby",host:"192.0.2.47",port:1234};
 const switched=await result(await host.patch(path,{data:{publicServer:other}}));
 assert.notEqual(switched.party.selection,selection);
 assert.equal(switched.party.status,"forming");
 assert.ok(switched.party.members.every(m=>!m.ready));
 await result(await member.post(path+"/ready",{data:{selection,ready:true}}),409);
 const chosen=switched.party.selection;
 const confirm=async client=>result(await client.post(path+"/ready",{data:client===member?{ready:true}:{selection:chosen,ready:true}}));
 await Promise.all([confirm(host),confirm(member)]);
 const same=await result(await host.patch(path,{data:{publicServer:other}}));
 assert.equal(same.party.status,"ready");
 assert.ok(same.party.members.every(m=>m.ready));
 console.log("Switching the selected server cleared both players, selecting it again kept both ready.");
 await capture(host,"/friends","readylaunch","#active-party");
 const attempts=await Promise.all([host.post(path+"/launch",{data:{selection:chosen}}),host.post(path+"/launch")]);
 assert.equal(attempts.filter(res=>res.ok()).length,1,"one overlapping launch must succeed, got "+attempts.map(r=>r.status()));
 const started=await result(attempts.find(res=>res.ok()));
 assert.ok(started.party.launchAttempt);
 assert.notEqual(started.party.selection,chosen);
 await result(await member.post(path+"/join-game",{data:{selection:chosen}}),409);
 const joined=await result(await member.post(path+"/join-game"));
 assert.equal(joined.party.launchAttempt,started.party.launchAttempt);
 await result(await host.post(path+"/exit-game",{data:{}}));
 await result(await host.post(path+"/ready",{data:{ready:false}}));
 console.log("Launch checks passed: waited for readiness, one accepted double-click and identical session for second player");
 await result(await member.post(path+"/leave",{data:{}}));
 console.log("Room passed: 2 signed-in players, visitor, bidirectional chat, denied controls and expired session");
 const cup="/api/events/688000000000000000000003";
 const post=(client,action,data={})=>client.post(cup+"/tournament",{data:{action,...data}});
 const board=async client=>(await result(await client.get(cup))).tournament.board;
 const initial=await board(host);
 if(initial.rounds.length===0){
   await result(await post(member,"generate_bracket"),403);
   await result(await post(host,"check_in"));
   await result(await post(host,"generate_bracket"),400);
   await result(await post(member,"check_in"));
   await result(await post(host,"generate_bracket"));
 }
 const [final]= (await board(host)).rounds;
 const matchId=final.id;
 if(!final.winner){
   await result(await post(guest,"match_party",{matchId}),401);
   const match=await result(await post(member,"match_party",{matchId}));
   assert.ok(match.roomId && !match.party);
   await capture(member,"/friends","matchroom","#active-party");
   await result(await post(host,"match_party",{matchId}),409);
   await result(await post(member,"complete_match",{matchId,winnerParticipantId:final.b}),403);
   const report={matchId,winnerParticipantId:final.a,scoreA:2,scoreB:0};
   await result(await post(host,"complete_match",report));
   await result(await post(host,"complete_match",report));
   await result(await post(host,"complete_match",{...report,winnerParticipantId:final.b,scoreA:0,scoreB:1}),409);
   await result(await post(member,"dispute",{matchId,reason:"The two sides were reversed."}));
   await capture(host,"/events/688000000000000000000003","dispute",".pb-competition");
   await result(await post(host,"resolve",{matchId,reason:"Checked against the server result.",scoreA:0,scoreB:2,winnerParticipantId:final.b}));
 }
 await result(await post(host,"generate_bracket"));
 const recorded=(await board(host)).rounds[0];
 assert.equal(recorded.id,matchId);
 assert.equal(recorded.winner,final.b);
 assert.equal(recorded.disputed,false);
 assert.deepEqual(recorded.log.map(entry=>entry.action),["complete_match","dispute","resolve"]);
 assert.equal((await board(guest)).rounds[0].log.length,0);
 console.log("Cup passed: check-in, locked seeds, restricted party, retry, dispute and audited correction");
}
run().catch(e=>{console.error(e.message.slice(0,140),e.stack?.split("\n").slice(1,4));process.exitCode=1}).finally(()=>Promise.all([browser?.close(),...contexts.map(x=>x.dispose())]));
