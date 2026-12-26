const {test} = require("node:test");
const assert = require("node:assert/strict");
const {EventEmitter}=require("node:events");
const {partitionFor,allowedDestination,createBrowserGames} = require("./browserGames");
const {createExperience, preferences} = require("./playExperience");

test("only supported browser shortcuts are forwarded to games",()=>{
  const defaults=preferences({gameMenuButton:1,gameMenuHold:-1});
  assert.equal(defaults.gameMenuButton,9);
  assert.equal(defaults.gameMenuHold,700);
  const custom=preferences({gameMenuButton:8,gameMenuHold:1500});
  assert.equal(custom.gameMenuButton,8);
  assert.equal(custom.gameMenuHold,1500);
});

test("web storage is persistent and separated by account and title",()=>{
  const owner={launcherToken:"token",localLibraryUser:"alice"};
  const first=partitionFor("game",owner);
  assert.match(first,/^persist:pb-game-/);
  assert.equal(first,partitionFor("game",{...owner,launcherToken:"refreshed"}));
  assert.notEqual(first,partitionFor("game",{...owner,localLibraryUser:"bob"}));
  assert.notEqual(first,partitionFor("game",{}));
  assert.notEqual(first,partitionFor("other",owner));
  assert.equal(partitionFor("game",{launcherToken:"pending"}),null);
});
test("gameplay navigation stays on the approved HTTPS origin",()=>{
  const origin="https://example.org";
  assert.equal(allowedDestination(origin+"/room/one",origin),true);
  for (const target of ["https://example.org.evil.test/","file:///game","http://example.org/","https://example.org/setup.exe","https://name@example.org/","playbound://play/foo"]) {
    assert.equal(allowedDestination(target,origin),false);
  }
});
test("only qualifying browser sessions affect recent play, once, using active game time",()=>{
  const settings={};
  const xp=createExperience({loadSettings:()=>settings,saveSettings:()=>{},windowForGame:()=>null,launches:()=>new Map()});
  xp.start("demo","official",false,null,true);
  xp.end("demo",29999);
  assert.equal(settings.recentlyPlayed,undefined);
  xp.start("demo","official",false,null,true);
  xp.end("demo",31000);
  xp.end("demo",32000);
  assert.equal(settings.recentlyPlayed.demo.launchCount,1);
  assert.equal(settings.localPlayHistory["demo:official"].ms,31000);
  assert.equal(settings.workingExperience,undefined);
});

test("repeated browser games clean up on failures and ignore stale frame commands",()=>{
  const states=[], ended=[], store=new EventEmitter();
  store.setPermissionRequestHandler=store.setPermissionCheckHandler=()=>{};
  let guest, fullscreen=false, views=0, starts=0;
  const host=Object.assign(new EventEmitter(),{
    isDestroyed:()=>false, focus(){}, send:(_,message)=>states.push(message),
  });
  const win=Object.assign(new EventEmitter(),{
    webContents:host, contentView:{addChildView(){views++;},removeChildView(){views--;}},
    isVisible:()=>true,isFocused:()=>true,isDestroyed:()=>false,isMaximized:()=>false,
    isFullScreen:()=>fullscreen,setFullScreen:on=>{fullscreen=on;},
    focus(){},getContentSize:()=>[900,600],getNormalBounds:()=>({width:900}),setBounds:b=>assert.equal(b.width,900),
  });
  const url="https://example.org/game";
  class View {
    constructor({webPreferences}) {
      assert.equal(webPreferences.nodeIntegration,false);
      assert.equal(webPreferences.sandbox,true);
      guest=this.webContents=Object.assign(new EventEmitter(),{
        ipc:new EventEmitter(),isDestroyed:()=>false,getURL:()=>url,loadURL:async()=>{},
        close(){this.emit("destroyed");},focus(){},setWindowOpenHandler(fn){assert.equal(fn().action,"deny");},
      });
    }
    setVisible(){}
    setBounds(){}
    setBackgroundColor(){}
  }
  const games=createBrowserGames({
    WebContentsView:View,session:{fromPartition:()=>store},getWindow:()=>win,settings:()=>({}),
    entry:()=>({kind:"external",browserPlayable:true,url}),quitting:()=>false,
    started:()=>starts++,ended:slug=>ended.push(slug),presence(){},
  });
  for(let id=1;id<=10;id++){
    games.start("game");
    assert.equal(views,1);
    assert.equal(fullscreen,true);
    if (id===1) {
      guest.emit("did-fail-load",{},-105,"offline",url,true);
      assert.equal(states.at(-1).state,"error");
    } else {
      guest.emit("dom-ready");
      assert.equal(games.playing(),"game");
      assert.equal(games.interceptClose(),true);
      assert.equal(states.at(-1).state,"confirm");
      games.action(id-1,"close");
      assert.equal(views,1);
      guest.emit("render-process-gone");
      assert.equal(games.playing(),null);
    }
    games.action(id,"close");
    assert.equal(views,0);
    assert.equal(fullscreen,false);
    assert.equal(win.eventNames().length,0);
    assert.equal(host.eventNames().length,0);
    assert.equal(guest.eventNames().length,0);
    assert.equal(store.listenerCount("will-download"),1);
    assert.equal(games.interceptClose(),false);
  }
  assert.equal(starts,9);
  assert.equal(ended.length,9);
});
