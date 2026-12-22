// Local-only cross-device checks for the disposable preview-local.cjs dataset.
const {chromium, expect}=require("@playwright/test");
const fs=require("node:fs"),assert=require("node:assert/strict");
const root="dist/preview-checks/",baseURL="http://127.0.0.1:3216";
const {email,password}=JSON.parse(fs.readFileSync(root+"local-accounts.json"));
assert(email[0].endsWith("@example.invalid"));
(async()=>{
 const browser=await chromium.launch();
 try {
   for (const width of [1366,390,320]) {
     const phone=width<600;
     const ctx=await browser.newContext({baseURL,viewport:{width,height:850},reducedMotion:"reduce",
       ...(phone?{hasTouch:true,isMobile:true,userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"}:{})});
     const {csrfToken}=await (await ctx.request.get("/api/auth/csrf")).json();
     await ctx.request.post("/api/auth/callback/credentials",{form:{email:email[0],password,csrfToken,callbackUrl:baseURL,json:"true"},maxRedirects:0});
     const p=await ctx.newPage();
     const errors=[];p.on("pageerror",e=>errors.push(e.message));
     p.setDefaultTimeout(12000);
     async function visit(url){
       const res=await p.goto(url,{waitUntil:"domcontentloaded",timeout:42000});
       assert.equal(res.status(),200);
       await p.waitForTimeout(480);
     }
     async function record(key) {
       await p.waitForTimeout(180);
       await p.screenshot({path:root+"review-"+key+width+".png"});
       assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,key+" overflow at "+width);
     }
     if (process.argv.includes("--extras")) {
       await visit("/hosting");
       for (const [name,key] of [["Check hardware","forge"],["Explore cloud setup","orbit"]]) {
         await p.getByRole("button",{name,exact:true}).first().click();
         await p.waitForTimeout(500);
         await record(key);
       }
       await expect(p.locator(".pbp-license[open]").first()).toContainText("Lightsail");
       await visit("/events/688000000000000000000002");
       const progress=p.getByRole("region",{name:"Campaign progress"});
       await progress.getByText("Battle report",{exact:true}).click();
       await expect(progress.getByText("Player totals · 1 map",{exact:true})).toBeAttached();
       const scores=progress.getByText(/16 kills/).first();
       await expect(scores).toBeVisible();
       await scores.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
       await record("outcome");
       await visit("/multi-pass");
       await record("membership");
       assert.deepEqual(errors,[]);
       console.log("Forge, Orbit, chapter and membership",width);
       await ctx.close();
       continue;
     }
     await visit("/library");
     await expect(p.locator("h1").first()).toContainText("1 game · 0 editions · 0 mods installed across devices");
     const account=await (await ctx.request.get("/api/library?scope=account")).json();
     assert.ok(account.entries.some(e=>e.gameSlug==="openra" && e.owned));
     assert.ok(!account.entries.some(e=>e.gameSlug==="openttd" && (e.owned || e.installed)));
     await visit("/library?view=owned");
     const cells=p.locator(".pb-covers .pb-cell");
     console.log(width,await p.locator("h1").first().innerText());
     await record("owned");
     await expect(cells).toHaveCount(4);
     await expect(p.locator("h1").first()).toContainText("1 installed across devices");
     const picker=p.locator('select[aria-label="Library source"]');
     for (const [value,n] of [["custom-steam-",2],["custom-gog-",1],["custom-epic-",2],["",4]]){
       await picker.selectOption(value);
       await expect(cells).toHaveCount(n);
     }
     await p.locator('select[aria-label="Show games"]').selectOption("uninstalled");
     await expect(cells).toHaveCount(3);
     await visit("/library?view=saved");
     await expect(cells).toHaveCount(1);
     await expect(cells).toContainText(/Xonotic/i);
     await visit("/discover");
     await p.locator(".pb-refine-bar button").first().click();
     const buttons=p.locator("#pb-refine .new-desktop-genres button");
     await buttons.nth(1).click();await buttons.nth(2).click();
     await expect(p.locator("#pb-refine [aria-pressed=true]")).toHaveCount(2);
     await record("filters");
     await p.reload({waitUntil:"domcontentloaded"});
     await expect(p.locator("#pb-refine [aria-pressed=true]")).toHaveCount(2);
     await p.locator(".pb-refine-bar").getByText("Clear filters").click();
     await expect(p.locator(".pb-refine-bar")).not.toContainText("Clear filters");
     await visit("/hosting");
     await expect(p.locator(".pb-offers")).toHaveAttribute("data-offer","packages");
     for(const id of ["dedicated-games","party-games","panel-tour","locations","help","packages"]){
       await p.locator('.pb-offer-nav a[href="#'+id+'"]').click();
       await expect(p.locator("#"+id)).toBeVisible();
       await expect(p.locator(".pb-offer-nav [aria-current]")).toHaveCount(1);
       await expect(p.locator("#dedicated-games:visible,#party-games:visible")).toHaveCount(id.endsWith("-games")?1:0);
       await record(id);
     }
     await p.goBack();
     await expect(p.locator("#help")).toBeVisible();
     const section=async label=>{
       const btn=p.locator(".pb-section-nav").getByRole("button",{name:label,exact:true});
       await btn.click();
       await expect(btn).toHaveAttribute("aria-pressed","true");
     };
     await visit("/profile");
     await section("Devices");
     await expect(p.getByRole("heading",{name:"Connected computers"})).toBeVisible();
     const signout=p.locator(".pb-profile-identity").getByRole("button",{name:"Sign out"});
     const a=await p.locator(".pb-profile-identity h1").boundingBox(),b=await signout.boundingBox();
     assert.ok(a.x+a.width<=b.x || a.y+a.height<=b.y,"Sign out overlaps account details");
     await record("hub");
     await section("Connections");await section("Activity");await section("Account");
     await visit("/friends");await section("Friends");await record("friends");
     await section("Find a time");await record("schedule");
     await section("Activity privacy");await p.goBack();
     await expect(p.locator(".pb-section-nav [aria-pressed=true]")).toHaveText("Find a time");
     await visit("/multiplayer");await section("Open parties");await record("play");
     const list=p.getByRole("heading",{name:"Live Community & Dedicated Servers"});
     await expect(list).toBeHidden();
     await section("Public servers");await expect(list).toBeVisible();await record("servers");
     await section("Friends");await expect(list).toBeHidden();
     await section("Scheduled");await record("scheduled");
     assert.deepEqual(errors,[]);
     console.log("Ownership, stores, saved, discovery, hosting, Hub, friends and play passed",width);
     await ctx.close();
   }
 } finally {await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,430),e.stack.split("\n").filter(l=>l.includes("preview-parity")).slice(-1));process.exitCode=1});
