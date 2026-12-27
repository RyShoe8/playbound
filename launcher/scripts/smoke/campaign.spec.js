const {test,expect,_electron}=require("@playwright/test");
const picture = require('./picture');
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");

test("campaign shows the chosen template, persists the host story and preserves stats",async ({},info)=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"pb-preview-story-"));
  const full=process.env.PB_TEST_LOCAL_CAMPAIGN==="1";
  if(full) {
    const res=await fetch("http://127.0.0.1:3216/api/events/688000000000000000000002",{redirect:"error"});
    const demo=await res.json();
    expect(demo.sampleCampaign).toBe(true);
    expect(demo.campaignArt).toMatch(/^https:\/\//);
    fs.writeFileSync(path.join(root,"local-story.json"),JSON.stringify(demo));
    const cup=await (await fetch("http://127.0.0.1:3216/api/events/688000000000000000000003",{redirect:"error"})).json();
    expect(cup.tournament.board.referee).toBe(false);
    fs.writeFileSync(path.join(root,"local-cup.json"),JSON.stringify(cup));
  }
  const env={...process.env,PLAYBOUND_SMOKE_ROOT:root,PLAYBOUND_SMOKE_CAMPAIGN:"1",PLAYBOUND_PREVIEW:"1"};
  if(full) env.PB_TEST_CAMPAIGN_ART=JSON.parse(fs.readFileSync(path.join(root,"local-story.json"),"utf8")).campaignArt;
  delete env.ELECTRON_RUN_AS_NODE;
  const args=[path.join(__dirname,"entry.js")];
  if(process.platform==="linux" && process.env.CI)args.push("--no-sandbox");
  const app=await _electron.launch({args,env});
  try{
    const page=await app.firstWindow();
    await expect(page.locator("#site-account-name")).toHaveText("Smoke User");
    // The CI desktop can open below the toolbar breakpoint. Check both layouts
    // at known widths so the result is independent of the runner's display.
    await page.setViewportSize({width:980,height:760});
    await expect(page.locator(".site-preferences .sidebar-compat-options")).toHaveCount(2);
    await page.setViewportSize({width:1360,height:840});
    await page.locator('#sidebar [data-view="events"]').first().click();
    await expect(page.locator("#view-games")).toHaveCSS("content-visibility","hidden");
    const card=page.locator(".site-event-row").filter({hasText:"Northline"});
    const desk = page.locator("#campaign-desk");
    await page.locator('[data-event-filter="tournament"]').click();
    await expect(desk).toBeHidden();
    await expect(card).toHaveCount(0);
    const tournament=page.getByRole("region",{name:"Tournament guide"});
    await tournament.getByRole("button",{name:"2v2"}).click();
    await expect(tournament.getByRole("status")).toContainText("8 players");
    const matches=tournament.locator(".pb-demo-match");
    for(const match of [0,1,2]) await matches.nth(match).locator("button").first().click();
    await expect(tournament.getByRole("status")).toContainText("Fox Club won");
    await matches.first().locator("button").last().click();
    await expect(tournament.getByRole("status")).toContainText("Pick your champion");
    await tournament.getByRole("button",{name:"Reset"}).click();
    await expect(matches.last().locator("button").first()).toBeDisabled();
    await tournament.locator(".pb-tourney-create").click();
    await expect(page.locator("#event-team-size")).toHaveValue("2");
    await expect(page.locator("#event-type")).toHaveValue("tournament");
    await page.locator("#btn-cancel-create-event").click();
    await page.locator('[data-event-filter="campaign"]').click();
    await expect(tournament).toBeHidden();
    await expect(desk).toBeVisible();
    await expect(desk.locator('[data-operation="series-factorio"]')).toContainText("3 missions");
    await expect(desk.locator('[data-operation="dead-letter"]')).toContainText("5 missions");
    await expect(desk.getByText(/saves your progress automatically after each finished mission/)).toBeVisible();
    await expect(desk.locator('[data-preview="dead-letter"]')).toBeVisible();
    await expect(desk.locator("[data-sample],video")).toHaveCount(0);
    const search=desk.getByRole("searchbox",{name:"Search campaigns"});
    await search.fill("Erekir");
    await expect(desk.locator("[data-operation]:visible")).toHaveCount(1);
    await expect(desk.locator('[data-preview="coop-erekir"]')).toBeVisible();
    await expect(desk.locator('[data-operation="coop-erekir"] [data-slug]')).toHaveCount(0);
    await search.fill("");
    await expect(desk.locator("[data-operation]")).toHaveCount(8);
    await desk.getByRole("button",{name:/^Show all/}).click();
    await expect(desk.locator('[data-operation^="coop-"]:visible')).toHaveCount(32);
    await desk.getByRole("group",{name:"Game"}).getByRole("button",{name:/^Mindustry/}).click();
    await expect(desk.locator("[data-operation]")).toHaveCount(3);
    await desk.getByRole("button",{name:"Open to start now"}).click();
    await expect(desk.locator("[data-operation]")).toHaveCount(1);
    await desk.getByRole("button",{name:"Clear filters"}).click();
    await expect(desk.locator('[data-operation="coop-serpulo"] [data-slug]')).toBeVisible();
    await expect(desk.locator('[data-operation="coop-serpulo"]')).not.toContainText("Signups closed");
    await expect(desk.locator('[data-operation="series-mindustry"] [data-slug]')).toBeHidden();
    await desk.locator('[data-operation="coop-serpulo"] [data-slug]').click();
    const plan = page.getByRole("dialog",{name:"Schedule Serpulo"});
    await expect(plan).toContainText("Both players must ready up");
    await expect(plan).toContainText("/pb");
    await plan.getByRole("button",{name:"Cancel"}).click();
    await expect(page.locator("#btn-create-event")).toBeHidden();
    await expect(card).toBeVisible();
    await page.locator('[data-event-filter="all"]').click();
    await card.click();
    const campaign=page.locator('.view.active [data-campaign="operations"]');
    await expect(campaign).toContainText("The rail crossing");
    await expect(campaign.locator(".pb-briefing")).toHaveCSS("display","flex");
    await expect(campaign.locator(".pb-teams")).toHaveCSS("display","grid");
    await expect(page.locator(".preview-scope .sidebar-compat-options").first()).toHaveCSS("flex-direction","row");
    const positions = await page.locator(".preview-scope .sidebar-compat-options").evaluateAll(items=>items.map(el=>el.getBoundingClientRect().top));
    expect(positions.length).toBe(2);
    expect(Math.abs(positions[0]-positions[1])).toBeLessThan(1);
    await expect(campaign.locator(".pb-map-track span")).toHaveCount(full?5:2);
    await expect(campaign.locator(".pb-map-track .current")).toHaveCount(1);
    if(full) {
      await expect(campaign.locator(".pb-record [data-result]")).toHaveCount(2);
      await expect(campaign.locator(".pb-standing")).toContainText([
        "Northwatch leads by 1 map", "Campaign after this map · Northwatch 1"
      ]);
      await expect(campaign.getByText("Player totals · 1 map",{exact:true})).toBeAttached();
      await expect(campaign.getByRole("button",{name:"OpenRA"})).toBeVisible();
      await expect.poll(()=>campaign.locator(".pb-intel").evaluate(node=>node.naturalWidth)).toBeGreaterThan(0);
    }
    await page.screenshot(picture(info.outputPath("operation.png")));
    await campaign.getByRole("button",{name:"Edit recap"}).click();
    await campaign.getByRole("textbox").fill("Westguard fell back to the river.");
    await campaign.getByText("Save story").click();
    await expect(campaign).toContainText("Westguard fell back");
    await page.locator("#btn-event-detail-back").click();
    await card.click();
    await expect(campaign).toContainText("Westguard fell back");
    const kills=campaign.getByRole("table",{name:"Battle report"}).locator('td[data-label="Kills"]').getByText(full?"16":"8",{exact:true});
    await expect(kills.first()).toBeVisible();
    if(full){
      await kills.first().evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      await page.screenshot(picture(info.outputPath("results.png")));
      await page.locator("#btn-event-detail-back").click();
      await page.locator(".site-event-row").filter({hasText:"River Cup"}).click();
      const cup=page.locator(".view.active .pb-competition");
      await expect(cup).toContainText("Tournament bracket");
      await cup.evaluate(el=>el.scrollIntoView({behavior:"instant",block:"center"}));
      await page.screenshot(picture(info.outputPath("cup.png")));
    }
  } finally {
    await app.close();
    fs.rmSync(root,{recursive:true,force:true,maxRetries:4,retryDelay:150});
  }
});
