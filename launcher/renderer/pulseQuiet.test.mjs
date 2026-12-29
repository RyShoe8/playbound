import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

test("tray events quiet only catalog media during play, restoring only Pulse's changes",async t=>{
  const events=new globalThis.EventTarget();
  let handler,quiet=false;
  const changes=[];
  events.addEventListener("pb-pulse-quiet",e=>changes.push(e.detail));
  function video(paused=false){
    return {tagName:"VIDEO",paused,closest:()=>null,
      pause(){this.paused=true;},async play(){this.paused=false;}};
  }
  const trailer=video(),manual=video(true),stream=video(),pip=video();
  stream.srcObject={};
  const embed={tagName:"IFRAME",src:"https://example.test/trailer",closest:()=>null,
    hasAttribute(){return !!this.src;},removeAttribute(){delete this.src;}};
  globalThis.document=Object.assign(new globalThis.EventTarget(),{
    body:{classList:{toggle(name,value){assert.equal(name,"pulse-quiet");quiet=value;}}},
    querySelector:()=>null,hasFocus:()=>false,hidden:false,pictureInPictureElement:pip,
    querySelectorAll(selector){
      assert.match(selector,/\.game-media-stage video/);
      return [trailer,manual,stream,pip,embed];
    }
  });
  globalThis.window=Object.assign(events,{playbound:{
    onExperience:fn=>{handler=fn;},
    experience:async()=>({prefs:{pulse:true},sessions:[]}),
  }});
  t.after(()=>{delete globalThis.document;delete globalThis.window;});
  await import("./experience.js");
  handler({type:"launcher-visibility",hidden:true});
  assert.equal(quiet,false);
  handler({type:"pulse-activity",playing:true});
  assert.equal(quiet,true);
  assert.equal(trailer.paused,true);
  assert.equal(embed.src,undefined);
  assert.equal(stream.paused,false);
  assert.equal(pip.paused,false);
  handler({type:"pulse-preference",enabled:false});
  assert.equal(trailer.paused,false);
  assert.equal(manual.paused,true);
  assert.equal(embed.src,"https://example.test/trailer");
  handler({type:"pulse-preference",enabled:true});
  handler({type:"pulse-activity",playing:false});
  assert.deepEqual(changes,[true,false,true,false]);
});

test("hidden download progress repaints once with the latest queue, never over a terminal event",()=>{
  const source=readFileSync(new URL("./boot.js",import.meta.url),"utf8");
  const code=source.slice(source.indexOf("let quiet = document.body.classList"),source.indexOf("window.playbound.onInstallDetected"));
  let progress,wake,queueUpdates=0;
  const statuses=[],state={};
  const playbound={onProgress:fn=>{progress=fn;}};
  runInNewContext(code,{
    state,window:{playbound,addEventListener:(_,fn)=>{wake=fn;}},
    document:{body:{classList:{contains:()=>true}}},
    setProgress:()=>{},setStatus:text=>statuses.push(text),updateInstallQueueUI:()=>queueUpdates++,
    fmtBytes:String,fmtRate:()=>"",fmtEta:()=>"",
  });
  const send=n=>progress({phase:"downloading",received:n,total:100,queue:{n}});
  send(1);send(2);send(3);
  assert.deepEqual(statuses,[]);
  assert.equal(state.installQueue.n,3);
  wake({detail:false});
  assert.equal(queueUpdates,1);
  assert.deepEqual(statuses,["Downloading 3 of 100 (3%)"]);
  wake({detail:true});
  send(4);progress({phase:"cancelled"});
  wake({detail:false});
  assert.equal(statuses.at(-1),"Install cancelled.");
});

test("status bar follows the whole install even when individual archives finish",()=>{
  const source=readFileSync(new URL("./boot.js",import.meta.url),"utf8");
  const code=source.slice(source.indexOf("let quiet = document.body.classList"),source.indexOf("window.playbound.onInstallDetected"));
  let progress;
  const bars=[],statuses=[];
  runInNewContext(code,{
    window:{playbound:{onProgress:fn=>{progress=fn;}},addEventListener(){}},
    document:{body:{classList:{contains:()=>false}}},
    setProgress:n=>bars.push(n),setStatus:text=>statuses.push(text),setInstallQueueState(){},
    fmtBytes:String,fmtRate:()=>"",fmtEta:()=>"almost done",
  });
  const queue={active:{addon:"Game Assets"}};
  progress({phase:"downloading",received:100,total:100,etaMs:0,installPercent:36,queue});
  progress({phase:"extracting",pct:100,installPercent:48,queue});
  progress({phase:"queued",queue});
  progress({phase:"downloading",received:0,total:0,installPercent:48,queue});
  progress({phase:"extracting",pct:100,installPercent:97,queue});
  progress({phase:"finalizing",installPercent:99,queue});
  progress({phase:"done",installPercent:100,queue});
  assert.deepEqual(bars,[36,48,48,97,99,null]);
  assert.match(statuses[0],/Game Assets.*36% installed/);
  assert.doesNotMatch(statuses.join(" "),/100%|almost done|undefined/);
  assert.equal(statuses.at(-1),"Complete!");
});
