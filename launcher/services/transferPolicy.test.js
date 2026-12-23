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
