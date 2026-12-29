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
    await page.setViewportSize({width:960,height:640});
    await page.emulateMedia({reducedMotion:"no-preference"});
    const heading=page.locator(".site-page-heading h1");
    await expect(heading).toBeVisible();
    // Keep finished animations inspectable even if a virtual display drops
    // frames. The keyframes, stagger and duration still come from the launcher.
    await page.addStyleTag({content:".pb-welcome > span { animation-fill-mode: both; }"});
    const result=await page.evaluate(async()=>{
      const {applyAccountToSidebar}=await import("./shared.js");
      const h=document.querySelector(".site-page-heading h1");
      await Promise.all(h.getAnimations({subtree:true}).map(a=>a.finished));
      const playing=new Promise(done=>h.firstElementChild.addEventListener("animationstart",done,{once:true}));
      h.style.display="none";h.getBoundingClientRect();h.style.display="";
      await playing;
      const original=h.lastElementChild.getAnimations()[0].startTime;
      await new Promise(done=>setTimeout(done,300));
      applyAccountToSidebar({connected:true,userId:"u1",username:"Tester"});
      const during=h.lastElementChild.getAnimations()[0].startTime;
      // The replacement is longer. Allow the entire stagger to finish.
      while (document.timeline.currentTime < original + 2500) await new Promise(requestAnimationFrame);
      applyAccountToSidebar({connected:true,userId:"u1",username:"Renamed"});
      // A compositor can take another frame to apply startTime to new spans.
      // Check their timeline immediately so waiting for paint cannot mask a replay.
      const restarted=h.getAnimations({subtree:true}).some(a=>a.startTime!==original);
      await new Promise(requestAnimationFrame);
      return {original,during,restarted,label:h.getAttribute("aria-label"),
        after:[...h.children].map(letter=>getComputedStyle(letter).opacity)};
    });
    expect(result.original).not.toBeNull();
    expect(result.during).toBe(result.original);
    expect(result.restarted).toBe(false);
    expect(result.label).toBe("Welcome back, Renamed");
    expect(result.after.every(opacity=>opacity==="1")).toBe(true);
  }finally{
    await app?.close();
    fs.rmSync(root,{recursive:true,force:true});
  }
});
