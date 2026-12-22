// Run against preview-local.cjs. Intercept the protocol before it can reach the OS.
const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dir = path.resolve(__dirname, "../dist/preview-checks");
const origin = "http://127.0.0.1:3216";
const edition = "combined-arms";

async function check(browser, phone) {
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: phone ? 390 : 1187, height: 850 },
    hasTouch: phone, isMobile: phone,
    ...(phone ? {userAgent:"Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/132.0.0.0 Mobile Safari/537.36"} : {}),
  });
  try {
    const {email,password} = JSON.parse(fs.readFileSync(path.join(dir,"local-accounts.json")));
    assert(email[0].endsWith("@example.invalid"));
    const http = context.request;
    const {csrfToken} = await (await http.get("/api/auth/csrf")).json();
    await http.post("/api/auth/callback/credentials", {form:{email:email[0],password,csrfToken,callbackUrl:origin,json:"true"},maxRedirects:0});
    assert((await (await http.get("/api/auth/session")).json()).user?.id);
    const page = await context.newPage();
    await page.addInitScript(()=>{
      window.attempts=[];
      Object.defineProperty(navigator,"clipboard",{value:{writeText:async value=>{window.copied=value;}}});
      document.addEventListener("click", event=>{
        const link=event.target.closest?.("a");
        if (!link?.protocol.startsWith("playbound")) return;
        event.preventDefault();
        window.attempts.push(link.href);
      },true);
    });
    for (const action of ["play","install","join","missing"]) {
      const query = new URLSearchParams({ game:"openra",edition,action:action==="missing"?"join":action });
      if (action==="join") { query.set("host","192.0.2.42"); query.set("port","1234"); query.set("name","Test room"); }
      const response = await page.goto("/launch?"+query,{waitUntil:"domcontentloaded"});
      assert.equal(response.status(),200);
      const button = name=>page.getByRole("button",{name,exact:true});
      await button("Send to PC").waitFor({timeout:15000});
      const main=page.getByRole("main");
      await main.getByText("Combined Arms",{exact:true}).waitFor({timeout:10000});
      if (action==="missing") await main.getByText("Server address unavailable",{exact:true}).waitFor();
      if (action==="join") {
        await button("Copy address").click();
        assert.equal(await page.evaluate(()=>window.copied),"192.0.2.42:1234");
      }
      const expected = phone || action==="missing" ? 0 : 1;
      if (expected) await page.waitForFunction(()=>window.attempts.length>0);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const links = await page.evaluate(()=>window.attempts);
      assert.equal(links.length,expected);
      assert.equal(await button("Try opening again").count(),expected);
      if (action==="join") await page.screenshot({path:path.join(dir,phone?"gateway390.png":"gateway1187.png")});
      if (!expected) continue;
      const link = new URL(links[0]);
      assert.equal(link.protocol,"playbound-preview:");
      assert.equal(link.host,action);
      assert.equal(link.pathname,"/openra");
      assert.equal(link.searchParams.get("edition"),edition);
      if(action==="join"){
        assert.equal(link.searchParams.get("host"),"192.0.2.42");
        assert.equal(link.searchParams.get("port"),"1234");
      }
      await button("Try opening again").click();
      assert.deepEqual(await page.evaluate(()=>window.attempts),[links[0],links[0]]);
    }
    console.log(phone?"Phone":"Desktop","passed play, install, join and missing destination checks");
  } finally { await context.close(); }
}
(async()=>{
  const browser=await chromium.launch();
  try { await check(browser,true); await check(browser,false); }
  finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
