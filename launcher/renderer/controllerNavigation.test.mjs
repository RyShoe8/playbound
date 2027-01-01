import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {createPadReader,padAction} from "./controllerNavigation.js";

function pad(buttons=[], axes=[0,0], index=0) {
  return {index, axes, mapping:"standard", buttons:Array.from({length:18}, (_,i)=>({pressed:buttons.includes(i)}))};
}
test("single actions do not repeat, movement repeats, and drifty sticks settle",()=>{
  const {read}=createPadReader();
  assert.equal(read([pad([0])],0),"ok");
  assert.equal(read([pad([0])],2000),undefined);
  assert.equal(read([pad([], [.8,0])],2010),"right");
  assert.equal(read([pad([], [.5,0])],2200),undefined);
  assert.equal(read([pad([], [.5,0])],2500),"right");
  assert.equal(read([pad([], [.35,0])],3000),undefined);
  assert.equal(read([pad([], [.5,0])],4000),undefined);
  assert.equal(padAction(pad([1]),"",true),"ok");
  assert.equal(padAction(pad([0]),"",true),"back");
});
test("bumper chord never switches tabs and reconnect waits for release",()=>{
  const {read, reset}=createPadReader();
  assert.equal(read([pad([4])],0),undefined);
  assert.equal(read([pad([4,5])],60),"center");
  assert.equal(read([pad([5])],120),undefined);
  assert.equal(read([pad()],180),undefined);
  assert.equal(read([pad([5])],240),undefined);
  assert.equal(read([pad()],300),"tabRight");
  reset();
  assert.equal(read([pad([0])],400),undefined);
  read([pad()],450);
  assert.equal(read([{...pad([1]),mapping:""},pad([0],[],2)],500),"ok");
  assert.equal(read([pad([0])],550),undefined);
});
for (const [button,delay,argv] of [[9,700,[]],[8,1500,["--pb-menu=8","--pb-hold=1500"]]]) {
test(`isolated shortcut ${button} responds once per ${delay}ms hold without exposing a page API`,()=>{
  let now=0, tick, down=false;
  const sent=[], listeners={};
  const listen=(type,fn)=>{listeners[type]=fn;};
  const page={addEventListener:listen};
  runInNewContext(readFileSync(new URL("./browserGameInput.cjs",import.meta.url),"utf8"),{
    window:page, document:{addEventListener:listen,hasFocus:()=>true},
    require:name=>{assert.equal(name,"electron");return {ipcRenderer:{send:(...args)=>sent.push(args)}};},
    navigator:{getGamepads:()=>[pad(down?[button]:[])]}, process:{isMainFrame:true,argv},performance:{now:()=>now},
    setInterval:fn=>{tick=fn;return 1;},clearInterval:()=>{tick=null;},clearTimeout,
  });
  listeners.focus();
  function advance(ms){
    const end=now+ms;
    while(now<end){now=Math.min(now+50,end);tick();}
  }
  down=true;tick();advance(delay-1);assert.equal(sent.length,0);
  now=delay;tick();now=1800;tick();
  assert.deepEqual(sent,[["reveal-game-frame","pad"]]);
  down=false;tick();down=true;tick();advance(delay);
  assert.equal(sent.length,2);
  listeners.blur();listeners.focus();advance(delay+100);
  assert.equal(sent.length,2);
  down=false;tick();down=true;tick();now+=3000;tick();advance(delay);
  assert.equal(sent.length,2);
  down=false;tick();down=true;tick();advance(delay);
  assert.equal(sent.length,3);
  listeners.blur();
  assert.equal(tick,null);
  assert.deepEqual(Object.keys(page),["addEventListener"]);
});
}

test("Back taps defer to release and a long hold goes Home only once",()=>{
  const history=[];
  const {read,reset}=createPadReader(n=>history.push(n));
  assert.equal(read([pad([1])],0,false,true),undefined);
  assert.equal(read([pad()],100,false,true),"back");
  read([pad()],110,true,true);
  read([pad([0])],120,true,true);
  read([pad([0])],520,true,true);
  assert.equal(read([pad([0])],920,true,true),"home");
  assert.deepEqual(history,[.5,0]);
  assert.equal(read([pad([0])],2000,true,true),undefined);
  read([pad()],2100,true,true);
  assert.equal(read([pad([0])],2200,true,false),"back");
  reset();
  read([pad()],2300);
  read([pad([1])],2400,false,true);
  assert.equal(read([pad([1])],3450,false,false),undefined);
});
