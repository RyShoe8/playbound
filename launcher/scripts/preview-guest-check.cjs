// UI-only rehearsal. Never follow a voice link or contact a game server.
const {chromium,expect}=require("@playwright/test");
const {strict:assert}=require("node:assert");
const origin="http://127.0.0.1:3216";
const destination="/party/688000000000000000000001";
async function main(){
 const browser=await chromium.launch();
 try{
   const context=await browser.newContext({baseURL:origin,reducedMotion:"reduce"});
   const page=await context.newPage();
   await page.addInitScript(()=>{
     Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.testClipboard=text}}});
   });
   let state="active";
   const address="192.0.2.24:1234";
   const voice="https://discord.gg/preview-only";
   const game="/games/openra/editions/preview-example";
   await page.route("**/api/parties/*/visitor",async r=>{
     const message=r.request().postDataJSON();
     if(state==="expired")return r.fulfill({status:401,json:{error:"Your visit expired. Reopen the invitation."}});
     if(state==="offline")return r.abort();
     if(message.action==="leave")return r.fulfill({json:{left:true}});
     const live=state==="active";
     return r.fulfill({json:{label:"Guest 5D102",room:{name:"Friday night skirmish",
       game:live?game:"/games/openra",title:"OpenRA",edition:live?"Red Alert · Preview edition":null,cover:null,
       voice:live?voice:null,address:live?address:null,mode:"public",status:live?"playing":"forming",
       playing:2,guests:1,capacity:4},messages:[{_id:"1",username:"Host",content:"We're on the public server. Copy the address and join us."}]}});
   });
   await page.goto(destination,{waitUntil:"domcontentloaded"});
   const copy=page.getByRole("button",{name:"Copy IP"});
   const link=page.getByRole("link",{name:"Join voice"});
   await expect(copy).toBeVisible();
   await expect(link).toHaveAttribute("href",voice);
   await expect(page.getByRole("link",{name:"View edition"})).toHaveAttribute("href",game);
   await expect(page.getByText("3 of 4 in party")).toBeVisible();
   for(const width of [320,390,430,768,1187,1440]){
     await page.setViewportSize({width,height:width===1187?793:900});
     await page.waitForTimeout(180);
     const layout=await page.evaluate(()=>({
        extra:document.documentElement.scrollWidth-innerWidth,
        small:[...document.querySelectorAll('section .new-button')].filter(el=>el.getBoundingClientRect().height<42).map(el=>el.textContent)
     }));
     assert.equal(layout.extra,0);
     assert.deepEqual(layout.small,[]);
     if(width===390 || width===1187)await page.screenshot({path:"dist/preview-checks/guestPlaying"+width+".png"});
   }
   await copy.click();
   assert.equal(await page.evaluate(()=>window.testClipboard),address);
   const poll=()=>page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
   state="offline";await poll();
   await expect(page.getByText("Reconnecting",{exact:true})).toBeVisible();
   await expect(link).toHaveCount(0);
   await expect(page.getByText(address)).toHaveCount(0);
   state="different";await page.getByRole("button",{name:"Retry",exact:true}).click();
   await expect(page.getByRole("link",{name:"View game"})).toHaveAttribute("href","/games/openra");
   await expect(copy).toHaveCount(0);
   state="expired";await poll();
   await expect(page.getByPlaceholder("Message the party…")).toHaveCount(0);
   for (const width of [390,1187]) {
     await page.setViewportSize({width,height:850});
     await page.screenshot({path:"dist/preview-checks/expired"+width+".png"});
   }
   state="active";await page.getByRole("button",{name:"Retry",exact:true}).click();
   await expect(copy).toBeVisible();
   await page.getByRole("button",{name:"Leave",exact:true}).click();
   await expect(page.getByText(/You left the party/)).toBeVisible();
   console.log("Guest fixture passed six widths, voice and edition destinations, IP copy, offline, host change, expiration, rejoin and exit.");
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
