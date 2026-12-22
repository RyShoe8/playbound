// Run only against the private development build, never the installed service.
const test = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const {spawn,execFileSync} = require("node:child_process");
const {setTimeout:delay} = require("node:timers/promises");
const {once} = require("node:events");

test("native pilot recovers rooms, bounds retries, and preserves explicit stops", {
  skip: process.platform !== "win32" || process.env.PLAYBOUND_RECOVERY_TEST !== "1",
  timeout: 120000
}, async () => {
  const root = process.env.PB_RECOVERY_ROOT || "D:\\PlayBound\\SelfHosted\\NativeTest";
  const dir = path.join(root,"recovery");
  const sid = execFileSync("whoami.exe",["/user","/fo","csv","/nh"],{encoding:"utf8"}).match(/S-1-5-[0-9-]+/)[0];
  const pipe = "\\\\.\\pipe\\PlayBound.RecoveryTest." + sid;
  const call = (action,map)=>new Promise((resolve,reject)=>{
    const socket=net.connect(pipe,()=>socket.write(JSON.stringify({action,map})+"\n"));
    let result="";
    socket.setTimeout(25000,()=>socket.destroy(Error("Timeout")));
    socket.on("data",d=>{result+=d;if(result.endsWith("\n"))socket.end()});
    socket.on("error",reject);
    socket.on("end",()=>{
      try{
        const data=JSON.parse(result);
        assert.equal(data.port,27968);
        assert.equal(data.service,false);
        resolve(data);
      }catch(e){reject(e)}
    });
  });
  const before = await call("status").catch(e=>{if(e.code!=="ENOENT")throw e;return null});
  assert.equal(before,null,"Another test is already running");
  // This fixture only exercises OpenArena. Do not duplicate the full Windows archive cache.
  const fixture = path.join(dir, "game");
  fs.mkdirSync(fixture, { recursive: true });
  for (const file of ["baseoa", "omega.exe", "SDL3.dll", "COPYING"]) {
    fs.cpSync(path.join(root, "pilot", "game", file), path.join(fixture, file), {recursive:true});
  }
  let child;
  async function launch(){
    child=spawn(path.join(dir,"PlayBoundPilot.exe"),["--recovery-test"],{windowsHide:true,stdio:"inherit"});
    for(let i=0;i<60;i++){
      await delay(200);
      assert.equal(child.exitCode,null,"Agent exited");
      try{return await call("status")}catch(e){if(e.code!=="ENOENT")throw e}
    }
    throw Error("Agent unavailable");
  }
  async function terminate(){
    if(child?.exitCode===null && child.signalCode===null) {
      const done=once(child,"exit");
      child.kill();
      await done;
    }
  }
  try{
    await launch();
    await call("stop");
    let current=await call("start","oa_dm4");
    assert.equal(current.rooms[0].map,"oa_dm4");
    const old=current.testPid;
    await terminate();
    await delay(1200);
    assert.throws(()=>process.kill(old,0),{code:"ESRCH"});
    current=await launch();
    assert.equal(current.rooms[0].map,"oa_dm4");
    for(let i=1;i<=4;i++){
      const pid=current.testPid;
      await call("test-crash");
      for(let j=0;j<30;j++){
        await delay(500);
        current=await call("status");
        if(current.paused||current.testPid)break;
      }
      if(i<4){
        assert.notEqual(current.testPid,pid);
        assert.equal(current.rooms[0].map,"oa_dm4");
      }
    }
    assert.equal(current.paused,true);
    assert.equal(current.testPid,0);
    assert.equal((await call("start")).rooms[0].map,"oa_dm4");
    assert.equal((await call("stop")).rooms[0].state,"stopped");
    await terminate();
    assert.equal((await launch()).rooms[0].state,"stopped");
  }finally{await terminate()}
});
