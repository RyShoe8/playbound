// Public entry points and signed-out gates. This process has no account or device token.
const {chromium, expect}=require("@playwright/test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const baseURL="http://127.0.0.1:3216", out="dist/preview-checks/";
const entries=[
 ["signin","/login"],["recover","/reset-password"],["pair","/link"],["signup","/signup"],
 ["player","/users/PreviewHost"],["creator","/developers/izma"],["moddetail","/mods/0ad-community-mod"],
 ["event","/events/688000000000000000000005"],["game","/games/openra"],["terms","/terms"],
 ["tier","/hosting/basic"],["tierpro","/hosting/pro"],["tierextreme","/hosting/extreme"]
];
(async()=>{
 const browser=await chromium.launch();
 try{
  const reports=[];
  const ctx=await browser.newContext({baseURL,reducedMotion:"reduce"});
  for(const [name,url] of entries) {
   const page=await ctx.newPage();
   const errors=[];
   try{
    page.on("pageerror",err=>errors.push(err.message.slice(0,140)));
    const resp=await page.goto(url,{waitUntil:"domcontentloaded",timeout:30000});
    assert.equal(new URL(page.url()).origin,baseURL);
    assert.equal(resp.status(),200);
    await page.waitForTimeout(540);
    const text=await page.locator("body").innerText();
    assert.ok(text.length>30 && !/Respawn point not found|Application error/i.test(text),"missing view "+name);
    if(name==="game"){
      // A dedicated answer page only exists for a published, reviewed guide.
      for(const suffix of ["mods","editions","requirements","saves"])
        await expect(page.locator('a[href="/games/openra/'+suffix+'"]')).toHaveCount(0);
      await expect(page.locator('a[href="/games/openra?tab=editions"]').first()).toBeAttached();
    }
    const widths=[];
    for(const width of [320,390,768,1187]){
      await page.setViewportSize({width,height:850}); await page.waitForTimeout(200);
      const extra=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      widths.push(extra);
      if(width===1187 ||width===390)await page.screenshot({path:out+name+width+".png"});
    }
    reports.push({name,url,errors,widths,final:new URL(page.url()).pathname});
    assert.ok(!errors.length && widths.every(n=>n<=0),errors.join(",")+" overflow "+widths.join(","));
    console.log(name,"passed",new URL(page.url()).pathname);
   }catch(e){console.log(name,e.message.slice(0,172));process.exitCode=1}
   finally{await page.close()}
  }
  fs.writeFileSync(out+"states.json",JSON.stringify(reports));
 }finally{await browser.close()}
})().catch(err=>{console.error(err.message);process.exitCode=1})
