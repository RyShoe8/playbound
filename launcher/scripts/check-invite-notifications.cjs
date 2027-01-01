// The actual isolated tray page with a simulated clock and local-only IPC.
const assert = require("node:assert/strict");
const path = require("node:path");
const {chromium} = require("playwright");
async function run(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN});
  try {
    const page=await browser.newPage();
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.origin!=="https://fixture.test" || !/^\/[\w/-]+\.(html|m?js|css)$/.test(url.pathname))return route.abort();
      return route.fulfill({path:path.join(__dirname,"../renderer",url.pathname.slice(1)),
        contentType:url.pathname.endsWith(".html")?"text/html":url.pathname.endsWith(".css")?"text/css":"text/javascript"});
    });
    await page.clock.install({time:new Date("2026-12-01T00:00:00Z")});
    await page.addInitScript(()=>{
      window.calls=[];
      window.playbound={
        onPartyInvite:fn=>{window.invite=fn;},
        playInviteAction:(id,action)=>{
          window.calls.push([id,action]);
          return new Promise(resolve=>{window.finish=resolve;});
        },
        markNotificationsRead:({id})=>window.calls.push(["read",id]),
        hidePartyNotification:()=>window.calls.push("hide"),
        showMainWindow:()=>window.calls.push("show"),
      };
    });
    await page.goto("https://fixture.test/party-notification.html");
    assert.deepEqual(errors,[]);
    const invite=async(id,ms=60000)=>page.evaluate(({id,ms})=>window.invite({
      id,type:"play_invite",title:id,meta:{inviteId:id,expiresAt:new Date(Date.now()+ms).toISOString()}
    }),{id,ms});
    const join=()=>page.locator("#btn-join").evaluate(el=>el.click());
    const calls=()=>page.evaluate(()=>window.calls);
    await invite("expired",500);
    await page.clock.fastForward(700);
    await join();
    await invite("next");
    await page.clock.fastForward(300);
    assert.deepEqual(await calls(),[]);
    await join();
    await join();
    assert.deepEqual(await calls(),[["next","accept"]]);
    await page.evaluate(()=>window.finish({ok:false,error:"Try again"}));
    assert.equal(await page.locator("#notif-detail").textContent(),"Try again");
    await join();
    await invite("new");
    await page.evaluate(()=>window.finish({ok:true}));
    await page.clock.fastForward(350);
    assert.deepEqual(await calls(),[["next","accept"],["next","accept"]]);
    await join();
    await page.evaluate(()=>window.finish({ok:true}));
    await page.clock.fastForward(300);
    assert.deepEqual((await calls()).slice(-4),[["new","accept"],["read","new"],"show","hide"]);
    await page.evaluate(()=>window.invite({id:"room",type:"party_invite",meta:{partyId:"room",partyInviteId:"grant"}}));
    await page.locator("#btn-decline").evaluate(el=>el.click());
    assert.deepEqual((await calls()).at(-1),["grant","decline"]);
    await page.evaluate(()=>window.finish({ok:true}));
    await page.clock.fastForward(300);
    assert.deepEqual((await calls()).slice(-2),[["read","room"],"hide"]);
    assert.deepEqual(errors,[]);
    console.log("Tray expiration, retry, double press and replacement passed.");
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
