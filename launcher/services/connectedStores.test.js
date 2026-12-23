"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {controller,epicCandidates}=require("./connectedStores");

test("Epic catalog is a review list. Skip extras, ambiguous builds and invalid app IDs",()=>{
  const game={title:"Full game",id:"item",namespace:"space",categories:[{path:"games"}],releaseInfo:[{appId:"game",platform:["Windows"]}]};
  const encoded=Buffer.from(JSON.stringify([game,game,{...game,title:"Trial"},{...game,title:"DLC"},
    {...game,mainGameItem:{id:"base"}},{...game,releaseInfo:[...game.releaseInfo,...game.releaseInfo]},
    {...game,releaseInfo:[{appId:"game?cmd",platform:["Windows"]}]}])).toString("base64");
  assert.deepEqual(epicCandidates(encoded),{source:"epic-reviewed",games:[{id:"game",title:"Full game",store:"Epic",epicArtifact:"space:item:game"}]});
});

test("Legendary input keeps product identity without leaking metadata",async()=>{
  const {parseLibraryFile,storeActions}=await import("../../platform/public/library-owned/owned.mjs");
  const input=[{app_title:"A",app_name:"app",metadata:{namespace:"space",id:"item",description:"private"}},{is_dlc:true,app_name:"DLC"}];
  const parsed=parseLibraryFile(JSON.stringify(input),"legendary.json");
  assert.equal(parsed.source,"legendary");
  assert.equal(parsed.games.length,1);
  assert.equal(JSON.stringify(parsed).includes("private"),false);
  assert.deepEqual(storeActions(parsed.games[0]),[["Install via Epic","com.epicgames.launcher://apps/space%3Aitem%3Aapp?action=installer"]]);
});

function setup(){
  const settings={launcherToken:"initial"};
  const opened=[],actions=[];
  const pc=controller({loadSettings:()=>({...settings}),saveSettings:update=>Object.assign(settings,update),
    name:()=>"Desktop",inventory:()=>[],open:async url=>opened.push(url),
    request:async(path,options)=>{
      const action=options?.body?.action;
      actions.push(action);
      if(action==="enroll")return {id:"device"};
      if(action==="poll")return await settings.respond();
      return {};
    }});
  return {pc,settings,opened,actions};
}
test("inactive devices, reused credentials and an account change cannot start a download",async()=>{
  const {pc,settings,opened,actions}=setup();
  await pc.poll();assert.deepEqual(actions,[]);
  await pc.enable();
  settings.respond=async()=>{settings.launcherToken="second";return {jobId:"id",game:{id:"20",store:"Steam"}}};
  await pc.poll();
  await pc.poll();
  assert.equal(actions.filter(a=>a==="poll").length,1);
  assert.deepEqual(opened,[]);
});
test("coalesces two polls and reconstructs only store actions, ignoring an arbitrary URL",async()=>{
  const {pc,settings,opened,actions}=setup();
  await pc.enable();
  settings.respond=async()=>({jobId:"id",url:"file:///untrusted",game:{store:"Steam",id:"44"}});
  await Promise.all([pc.poll(),pc.poll()]);
  assert.deepEqual(opened,["steam://install/44"]);
  assert.equal(actions.filter(a=>a==="ack").length,1);
  settings.respond=async()=>({jobId:"id2",game:{store:"Epic",id:"a",epicArtifact:"a:b:a?command=x"}});
  await pc.poll();
  assert.equal(opened.length,1);
});

const {createHandoffs}=require("./storeHandoffs");
function client() {
  let settings={launcherToken:"account-a"};
  const accepted=[],opened=[],files=[];
  const deps={
    loadSettings:()=>settings,saveSettings:next=>{settings=next},
    open:async url=>{opened.push(url);return true},
    scan:async()=>files,accept:async candidate=>{accepted.push(candidate);return true},
  };
  return {deps,opened,accepted,files,queue:createHandoffs(deps)};
}
test("a restart resumes detection for just the requested release without reopening the client",async()=>{
  const {deps,opened,accepted,files,queue}=client();
  const url="com.epicgames.launcher://apps/space%3Aitem%3AApp?action=installer";
  await Promise.all([queue.start(url),queue.start(url)]);
  const restarted=createHandoffs(deps);
  await restarted.start(url);
  assert.deepEqual(opened,[url]);
  files.push({storeNamespace:"different",storeId:"App",storeItemId:"item"});
  await restarted.check();
  assert.deepEqual(accepted,[]);
  files.push({storeNamespace:"space",storeId:"App",storeItemId:"item"});
  await Promise.all([restarted.check(),restarted.check()]);
  assert.deepEqual(accepted,[files[1]]);
  assert.equal(deps.loadSettings().storeWatches.length,0);
});
test("canceled, expired and switched-user handoffs never register a game",async()=>{
  const {deps,opened,accepted,queue}=client();
  await assert.rejects(queue.start("file:///untrusted"));
  await assert.rejects(queue.start("steam://install/5?args=other"));
  assert.deepEqual(opened,[]);
  await queue.start("steam://install/5");
  const expired=createHandoffs({...deps,now:()=>Date.now()+86400001});
  await expired.check();
  assert.deepEqual(deps.loadSettings().storeWatches,[]);
  await queue.start("goggalaxy://openGameView/19");
  const switched=createHandoffs({...deps,scan:async()=>{
    deps.saveSettings({...deps.loadSettings(),launcherToken:"account-b"});
    return [{slug:"custom-gog-19"}];
  }});
  await switched.check();
  await switched.check();
  assert.deepEqual(accepted,[]);
  assert.deepEqual(deps.loadSettings().storeWatches,[]);
});

test("Owned reads exact local store matches without importing, launching or leaking a path",async()=>{
  const {queue,accepted,opened,files}=client();
  files.push({slug:"custom-gog-19",exe:"private"},{slug:"custom-epic-item",storeNamespace:"space",storeId:"App",storeItemId:"item"});
  const {matchInstalls}=require("./connectedStores");
  const found=await matchInstalls([{games:[
    {store:"GOG",id:"19",title:"Same title"},{store:"GOG",id:"20",title:"Same title"},
    {store:"Epic",id:"App",title:"Another",epicArtifact:"space:item:App"},
  ]}],queue);
  assert.deepEqual(found.sort(),["custom-epic-App","custom-gog-19"]);
  assert.deepEqual(accepted,[]);
  assert.deepEqual(opened,[]);
  files.pop();
  assert.deepEqual(await queue.find(["com.epicgames.launcher://apps/space%3Aitem%3AApp?action=installer"],true),[]);
  assert.deepEqual(await queue.find(["goggalaxy://openGameView/19"],true),["custom-gog-19"]);
  assert.equal(accepted.length,1);
});
