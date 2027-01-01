const test=require("node:test");
const assert=require("node:assert/strict");
const {frameWindow}=require("./sessionMetrics");
test("Pulse separates processes, swap chains, empty intervals and weighted samples",()=>{
  const f=frameWindow(14);
  f.line("Application,ProcessID,SwapChainAddress,MsBetweenPresents");
  function measure(n,ms){
    for(let i=0;i<n;i++){
      f.line("game,14,main,"+ms);
      f.line("other,140,main,1");
      if(i%2===0)f.line("game,14,panel,30");
    }
    return f.tick();
  }
  assert.equal(measure(100,10).fps,100);
  assert.equal(f.summary(),null);
  assert.equal(f.tick().fps,null);
  for(let i=0;i<9;i++)measure(50,20);
  assert.deepEqual(f.summary(),{fps:55,measuredMs:10000});
  for(let i=0;i<90;i++)f.tick();
  assert.equal(f.tick().graph.length,60);
  f.line("ProcessID,MsBetweenPresents");
  assert.equal(measure(100,10).fps,null);
});

test("stopping observation is idempotent and frees the worker and timer",async t=>{
  const {EventEmitter}=require("node:events");
  const {PassThrough}=require("node:stream");
  const {startCapture}=require("./sessionMetrics");
  let kills=0,ends=0,name;
  const stops=[];
  t.mock.method(require("node:child_process"),"execFile",(tool,args)=>{stops.push([tool,...args]);});
  const proc=Object.assign(new EventEmitter(),{pid:100,exitCode:null,stdout:new PassThrough(),kill(){kills++;}});
  t.mock.method(require("node:child_process"),"spawn",(tool,args)=>{
    assert.equal(args[1],"42");
    assert.ok(args.includes("--terminate_on_proc_exit"));
    name=args[args.indexOf("--session_name")+1];
    assert.match(name,/^PlayBound-[0-9a-f-]+$/);
    return proc;
  });
  const close=startCapture("tool",42,assert.fail,summary=>{ends++;assert.equal(summary,null);});
  close();close();proc.emit("exit");
  assert.deepEqual([kills,ends],[1,1]);
  assert.deepEqual(stops,[["tool","--session_name",name,"--terminate_existing_session"]]);
});

test("capture waits for stderr on exit and exposes only the troubleshooting message",t=>{
  const {startCapture,captureProblem}=require("./sessionMetrics");
  const {PassThrough}=require("node:stream");
  const proc=Object.assign(new (require("node:events").EventEmitter)(),{
    exitCode:6,stdout:new PassThrough(),stderr:new PassThrough(),
  });
  t.mock.method(require("node:child_process"),"spawn",()=>proc);
  const calls=[];
  const stop=startCapture("tool",42,assert.fail,(result,problem)=>calls.push({result,problem}));
  proc.emit("exit",6);
  assert.equal(calls.length,0);
  proc.stderr.write("private path: failed to start trace session: access ");
  proc.stderr.end("denied");
  proc.emit("close",6);
  stop();
  assert.equal(calls.length,1);
  assert.equal(calls[0].result,null);
  assert.match(calls[0].problem,/Windows blocked/);
  assert.doesNotMatch(calls[0].problem,/private/);
  assert.doesNotMatch(captureProblem("private path: file missing"),/private|Windows blocked/);
});
