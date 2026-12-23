const test=require("node:test");
const assert=require("node:assert/strict");
const {limits,transfers,updateAllowed}=require("./transferPolicy");
test("update windows use local hour and exclude upper bound",()=>{
  for(let h=0;h<24;h++){
    assert.equal(updateAllowed("night",h),h>=2&&h<8);
    assert.equal(updateAllowed("day",h),h>=8&&h<18);
    assert.equal(updateAllowed("evening",h),h>=18||h<2);
    assert.equal(["night","day","evening"].filter(p=>updateAllowed(p,h)).length,1);
    assert.equal(updateAllowed("any",h),true);
  }
  for(const updates of ["any","night","day","evening"])assert.equal(limits({updates}).updates,updates);
  assert.deepEqual(limits({rate:-1,updates:"invalid"}),{rate:0,updates:"any"});
});
test("backpressure limits throughput and never banks idle time",async()=>{
  let clock=0;
  const p=transfers(()=>({rate:2}),()=>clock,async ms=>{clock+=ms;});
  await p.gate(1048576);assert.equal(clock,500);
  clock+=10000;await p.gate(1048576);assert.equal(clock,11000);
  p.configure({rate:0});await p.gate(1048576);assert.equal(clock,11000);
});
test("resume and abort unblock stalled transfers",async()=>{
  const p=transfers(()=>({}));
  p.pause(true);
  assert.equal(p.canUpdate(),false);
  const controller=new AbortController();
  const pending=p.gate(20,controller.signal);controller.abort();
  await assert.rejects(pending,{name:"AbortError"});
  const resumed=p.gate(20);p.pause(false);await resumed;
  assert.equal(p.canUpdate(),true);
});

test("Pulse only limits eligible transfers, preserving stricter caps and mid-game choices",async()=>{
  let clock=0;
  const policy=transfers(()=>({rate:10}),()=>clock,async ms=>{clock+=ms;});
  const duration=async eligible=>{
    const start=clock;
    await policy.gate(1024**2,undefined,eligible);
    return clock-start;
  };
  assert.equal(await duration(true),100);
  policy.setPlaying(true,false);
  assert.equal(await duration(true),100);
  policy.configure({pulse:true,rate:10});
  assert.equal(await duration(),100);
  assert.equal(await duration(true),500);
  policy.configure({rate:1},true);
  assert.equal(await duration(true),1000);
  policy.setPlaying(false);
  policy.setPlaying(true);
  assert.equal(await duration(true),1000);
  policy.configure({rate:5},true);
  policy.configure({rate:5,updates:"day"});
  assert.equal(await duration(true),200);
  policy.setPlaying(false);
  assert.equal(await duration(true),200);
  policy.setPlaying(true);
  assert.equal(await duration(true),500);
  policy.configure({rate:0},true);
  assert.equal(await duration(true),0);
});

test("opting out releases in-flight Pulse debt only, without blocking unrelated traffic",async()=>{
  let clock=0,release;
  const p=transfers(()=>({}),()=>clock,ms=>new Promise(resolve=>{release=()=>{clock+=ms;resolve();};}));
  p.setPlaying(true);
  const limited=p.gate(40*1024**2,undefined,true);
  await p.gate(1024**2);
  assert.equal(clock,0);
  p.configure({pulse:false});
  release();await limited;
  assert.equal(clock,250);
  p.configure({pulse:true});
  const ending=p.gate(40*1024**2,undefined,true);
  p.setPlaying(false);release();await ending;
  assert.equal(clock,500);
});

test("Pulse does not accumulate missed waits after sleep or keep an aborted transfer alive",async()=>{
  let clock=0;
  const p=transfers(()=>({}),()=>clock,async()=>{clock+=3600000;});
  p.setPlaying(true);
  await p.gate(1024**2,undefined,true);
  assert.equal(clock,3600000);
  const live=transfers(()=>({}));
  live.setPlaying(true);
  const controller=new AbortController();
  const pending=live.gate(1024**2,controller.signal,true);
  controller.abort();
  await assert.rejects(pending,{name:"AbortError"});
});
