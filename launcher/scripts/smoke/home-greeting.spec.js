const {test,expect,_electron}=require("@playwright/test");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");

test("the Home greeting does not restart when the player's name arrives", async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-greeting-"));
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_PREVIEW:"",PLAYBOUND_REDESIGN:"1",PLAYBOUND_SMOKE_SIGNED_OUT:"1"};
  delete env.ELECTRON_RUN_AS_NODE;
  const args=[path.join(__dirname,"entry.js")];
  if(process.platform==="linux"&&process.env.CI)args.push("--no-sandbox");
  let app;
  try{
    app=await _electron.launch({args,env});
    const page=await app.firstWindow();
    await page.emulateMedia({reducedMotion:"no-preference"});
    const heading=page.locator(".site-page-heading h1");
    await expect(heading).toBeVisible();
    // Leave Home and return, so the greeting plays from the start under test.
    const result=await page.evaluate(async()=>{
      const {applyAccountToSidebar}=await import("./shared.js");
      const h=document.querySelector(".site-page-heading h1");
      const started=()=>new Promise(done=>h.addEventListener("animationstart",done,{once:true}));
      const playing=started();
      h.style.display="none";h.getBoundingClientRect();h.style.display="";
      await playing;
      const original=h.lastElementChild.getAnimations()[0].startTime;
      await new Promise(done=>setTimeout(done,300));
      applyAccountToSidebar({connected:true,userId:"u1",username:"Tester"});
      const during=h.lastElementChild.getAnimations()[0].startTime;
      // Renamed is longer than Tester. Let the full original 2.5s elapse on
      // the animation timeline, even if a busy runner delays rendering.
      await new Promise(resolve => {
        const check = now => {
          if (now >= original + 2500) resolve();
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
      applyAccountToSidebar({connected:true,userId:"u1",username:"Renamed"});
      return {original,during,label:h.getAttribute("aria-label"),
        after:[...h.children].map(letter=>getComputedStyle(letter).opacity)};
    });
    expect(result.during).toBe(result.original);
    expect(result.label).toBe("Good to see you, Renamed");
    expect(result.after.every(opacity=>opacity==="1")).toBe(true);
  }finally{
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true});
  }
});
