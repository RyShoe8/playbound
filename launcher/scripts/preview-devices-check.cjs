// Desktop and phone checks. Use only credentials from the disposable local catalog.
const { chromium,expect }=require("@playwright/test");
const fs=require("node:fs");
const baseURL="http://127.0.0.1:3216";
const folder="dist/preview-checks";
(async()=>{
 const browser=await chromium.launch();
 const {email,password}=JSON.parse(fs.readFileSync(folder+"/local-accounts.json"));
 try{
   expect(email[0]).toMatch(/@example\.invalid$/);
   const ctx=await browser.newContext({baseURL,reducedMotion:"reduce"});
   const page=await ctx.newPage();
   page.setDefaultTimeout(10000);
   const errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   async function shot(key,width) {
     await page.setViewportSize({width,height:width>700?960:868});
     await page.waitForTimeout(520);
     await page.screenshot({path:folder+"/web-"+key+"-"+width+".png"});
     const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
     console.log(key,width,"overflow",overflow);
     expect(overflow).toBeLessThanOrEqual(1);
   }
   await page.goto("/",{waitUntil:"domcontentloaded"});
   await expect(page.locator("h1.pb-welcome:visible")).toHaveAccessibleName("Good to see you, Commander");
   await shot("guest",390);
   await page.goto("/devices",{waitUntil:"domcontentloaded"});
   await expect(page.getByRole("link",{name:"Enter code"})).toHaveAttribute("href","/c");
   await shot("pair",390);
   const {csrfToken}=await (await ctx.request.get("/api/auth/csrf")).json();
   await ctx.request.post("/api/auth/callback/credentials",{form:{email:email[0],password,csrfToken,callbackUrl:baseURL,json:"true"},maxRedirects:0});
   const {user}=await (await ctx.request.get("/api/auth/session")).json();
   expect(user?.id).toBeTruthy();
   await page.goto("/",{waitUntil:"domcontentloaded"});
   await expect(page.locator("h1.pb-welcome:visible")).toHaveAccessibleName("Good to see you, "+user.username);
   await shot("account",1440);
   // Check explicit linking on a touch device, cross-device visibility and access isolation.
   const accountRequest=ctx.request;
   const api="/api/devices/accessories";
   const phone=await browser.newContext({baseURL,isMobile:true,hasTouch:true,viewport:{width:390,height:844},storageState:await ctx.storageState()});
   const mobile=await phone.newPage();
   await mobile.goto("/devices",{waitUntil:"domcontentloaded"});
   const link=mobile.getByRole("button",{name:"Link this phone",exact:true});
   await link.click({timeout:15000});
   await expect(mobile.getByRole("button",{name:"Unlink this phone"})).toBeVisible();
   await mobile.reload({waitUntil:"domcontentloaded"});
   await expect(mobile.getByRole("button",{name:"Unlink this phone"})).toBeVisible();
   await mobile.screenshot({path:folder+"/web-linked-390.png"});
   const synced=await (await accountRequest.get(api)).json();
   expect(synced.devices.some(item=>item.kind==="Phone")).toBeTruthy();
   const isolated=await browser.newContext({baseURL});
   expect((await isolated.request.get(api)).status()).toBe(401);
   const token=await (await isolated.request.get("/api/auth/csrf")).json();
   await isolated.request.post("/api/auth/callback/credentials",{form:{email:email[1],password,csrfToken:token.csrfToken,callbackUrl:baseURL,json:"true"},maxRedirects:0});
   const separate=await isolated.request.get(api);
   expect(separate.ok()).toBeTruthy();
   expect((await separate.json()).devices).toEqual([]);
   const id=synced.devices.find(item=>item.kind==="Phone").key;
   await isolated.request.post(api,{data:{action:"unlink",key:id}});
   expect((await (await accountRequest.get(api)).json()).devices.some(item=>item.key===id)).toBeTruthy();
   await mobile.getByRole("button",{name:"Unlink this phone"}).click();
   await expect(link).toBeVisible();
   await phone.close();
   await isolated.close();
   const pad={action:"link",device:{key:"sample-pad-1",name:"Test controller",kind:"Controller"}};
   const paired=await Promise.all([accountRequest.post(api,{data:pad}),accountRequest.post(api,{data:pad})]);
   expect(paired.every(r=>r.ok())).toBeTruthy();
   expect((await (await accountRequest.get(api)).json()).devices.filter(d=>d.key===pad.device.key)).toHaveLength(1);
   await accountRequest.post(api,{data:{action:"unlink",key:pad.device.key}});
   const deviceId="preview-device-living-room";
   const register=async on=>expect((await ctx.request.post("/api/devices",{data:{deviceId,platform:"linux",name:"Living room PC",capabilities:{remotePlayHost:on,remotePlayClient:true}}})).ok()).toBeTruthy();
   await register(false);
   expect((await ctx.request.patch("/api/devices",{data:{deviceId,streamingAllowed:true}})).ok()).toBe(true);
   const denied=await ctx.request.post("/api/remote-play/requests",{data:{hostDeviceId:deviceId,clientDeviceId:"preview-player",gameSlug:"openra"}});
   expect(denied.status()).toBe(409);
   await register(true);
   const outdated=await ctx.request.post("/api/remote-play/requests",{data:{hostDeviceId:deviceId,clientDeviceId:"preview-player",gameSlug:"openra"}});
   expect(outdated.status()).toBe(426);
   for(const [key,path] of [["devices","/devices"],["game","/games/openra"],["campaigns","/events"]]){
     await page.goto(path,{waitUntil:"domcontentloaded"});
     if(key==="devices"){
       await expect(page.getByText("Living room PC").first()).toBeVisible();
       await expect(page.getByText("Controllers & flight sticks").first()).toBeVisible();
       await expect(page.getByText("Online · Streaming on").first()).toBeVisible();
       const toggle=page.getByRole("switch",{name:"Allow streaming from Living room PC"});
       await toggle.click();
       await expect(toggle).not.toBeChecked();
       await register(true);
       await page.reload({waitUntil:"domcontentloaded"});
       await expect(toggle).toHaveAttribute("aria-checked","false");
       await toggle.press("Space");
       await expect(toggle).toBeChecked();
     }
     if(key==="campaigns"){
       await expect(page.getByText("Dead Letter",{exact:true}).first()).toBeVisible();
       await expect(page.getByText("Northline",{exact:true}).first()).toBeVisible();
       await expect(page.getByRole("button",{name:/^(Parties|Game nights)$/i})).toHaveCount(0);
     }
     for(const width of [1440,1000,390,320])await shot(key,width);
   }
   if(errors.length)throw Error(errors[0].slice(0,180));
   console.log("Devices, streaming, greetings and game screens verified");
 }finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
