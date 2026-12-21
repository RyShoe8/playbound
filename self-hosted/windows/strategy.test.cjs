const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const { once } = require("node:events");
const net = require("node:net");
const java = process.env.PB_TEST_JAVA ? require("../../launcher/services/selfHosted/windowsJava.json").games : [];
const native = process.env.PB_TEST_NATIVE_WORLDS ? require("../../launcher/services/selfHosted/windowsNative.json").filter(p => !p.candidate) : [];
const extra = [...java,...native];
const catalog = [...require("../../launcher/services/selfHosted/windowsStrategy.json"), ...extra];

test("strategy lobbies use separate TCP listeners and recover after a service restart", {
  skip: process.platform !== "win32" || !process.env.PB_TEST_STRATEGY,
  timeout: 900000,
}, async () => {
  const sid = execFileSync("whoami.exe", ["/user", "/fo", "csv", "/nh"], { encoding: "utf8" }).match(/S-1-5-[0-9-]+/)[0];
  const pipe = "\\\\.\\pipe\\PlayBound.RecoveryTest." + sid;
  const exchange = (game, action="status", limit, map) => new Promise((resolve,reject)=>{
    const client=net.connect(pipe,()=>client.write(JSON.stringify({game,action,limit,map})+"\n"));
    let result="";
    client.setTimeout(28000,()=>client.destroy(Error("No reply")));
    client.on("error",reject);
    client.on("data",chunk=>{result+=chunk;if(result.endsWith("\n"))client.end();});
    client.on("end",()=>{try{resolve(JSON.parse(result));}catch(e){reject(e);}});
  });
  async function call(game,action,limit,map){
    for(let retry=0;;retry++){
      try{return await exchange(game,action,limit,map);}
      catch(e){
        if(!["ENOENT","EBUSY"].includes(e.code)||retry>=20||service?.exitCode!==null)throw e;
        await delay(100);
      }
    }
  }
  let service;
  async function start() {
    service=spawn(process.env.DOTNET_ROOT+"\\dotnet.exe",[process.env.PB_TEST_DLL,"--recovery-test"],{windowsHide:true,stdio:"inherit"});
    for(let i=0;i<60;i++){
      await delay(150);
      assert.equal(service.exitCode,null);
      try{await call("openra");return;}catch(e){if(e.code!=="ENOENT")throw e;}
    }
    assert.fail("No test agent");
  }
  async function kill(){
    if(service?.exitCode===null){const closed=once(service,"exit");service.kill();await closed;}
  }
  async function online({slug,port}) {
    for(let i=0;i<135;i++){
      const result=await call(slug);
      assert.equal(result.port,20000+port,JSON.stringify(result));
      const state=result.rooms[0].state;
      if(state==="online")return;
      assert.equal(state,"starting",slug);
      await delay(1000);
    }
    assert.fail(slug+" still starting");
  }
  await assert.rejects(call("openra"),{code:"ENOENT"});
  try{
    await start();
    for(const profile of catalog){
      const {slug}=profile;
      assert.ok((await call(slug,"configure")).error);
      if(slug==="supertuxkart" || slug==="warzone-2100")assert.equal((await call(slug,"configure",8)).limit,8);
      else if(slug==="mindustry" || profile.exe)assert.equal((await call(slug,"configure",9)).limit,9);
      assert.equal((await call(slug,"start")).error,undefined,slug);
      await online(profile);
      if(profile.maps) {
        assert.ok((await call(slug,"map",undefined,"invalid-map")).error);
        for(const level of profile.maps) {
          if((await call(slug)).savedMap===level)continue;
          assert.equal((await call(slug,"map",undefined,level)).error,undefined,level);
          await online(profile);
          assert.equal((await call(slug)).rooms[0].map,level);
        }
      }
      console.log(slug,"online");
    }
    for(const p of catalog)await online(p);
    for(const profile of extra) {
      assert.equal((await call(profile.slug,"restart")).error,undefined);
      await online(profile);
    }
    for(const {slug} of catalog.slice(1))assert.equal((await call(slug,"stop")).rooms[0].state,"stopped");
    for(const {slug} of native) {
      assert.equal((await call(slug,"backup")).backup,true);
      assert.equal((await call(slug,"restore")).worldReady,!!require("../../launcher/services/selfHosted/games.json")[slug].world);
      assert.equal((await call(slug)).limit,(slug==="supertuxkart" || slug==="warzone-2100")?8:9);
    }
    if(java.length){
      assert.equal((await call("mindustry","backup")).backup,true);
      assert.equal((await call("mindustry","restore")).worldReady,true);
      assert.equal((await call("mindustry")).limit,9);
      assert.ok((await call("ysoccer","backup")).error);
    }
    await kill();
    await start();
    await online(catalog[0]);
    assert.equal((await call(catalog[1].slug)).rooms[0].state,"stopped");
    await call(catalog[0].slug,"restart");
    await online(catalog[0]);
  } finally {
    if(service?.exitCode===null)for(const {slug} of catalog)await call(slug,"stop").catch(()=>{});
    await kill();
  }
});
