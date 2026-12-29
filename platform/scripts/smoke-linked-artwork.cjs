// Local fixtures exercise the real gallery and the shared private session UI.
const { buildSync } = require("esbuild");
const path = require("node:path");
const { chromium } = require(
  require.resolve("playwright", { paths: [path.resolve(__dirname, "../../launcher")] }),
);
const assert = require("node:assert/strict");
process.chdir(path.resolve(__dirname, ".."));
const bundle = buildSync({
  stdin: {
    contents: `
    import {createRoot} from "react-dom/client";
    import {GameHeroMedia} from "./src/components/GameHeroMedia";
    import {mountGamingProfile} from "./public/library-owned/gamingProfile.mjs";
    const picture = "https://app.test/picture.svg";
    createRoot(document.getElementById("hero")).render(
      <GameHeroMedia cover="https://app.test/old-cover.webp" wide="https://app.test/missing.webp" items={[{type:"image",src:picture}]} title="Test" />
    );
    window.showArcade=()=>createRoot(document.getElementById("arcade")).render(
      <GameHeroMedia arcade={{screenshot:picture,logo:"https://app.test/title/picture.svg"}}
        wide="https://app.test/box/picture.svg" items={[{type:"image",src:picture}]} title="Arcade" />
    );
    window.showScene=()=>createRoot(document.getElementById("scene")).render(
      <GameHeroMedia scene="game" logoBackdrop="light" wide={picture} logo={"https://app.test/title/picture.svg"} items={[{type:"image",src:picture}]} title="Art" />
    );
    window.showLogo=()=>createRoot(document.getElementById("brand")).render(
      <GameHeroMedia logo={picture} items={[{type:"image",src:"https://app.test/shot.svg"}]} title="Project" />
    );
    window.showProfile=async({slug="blue",shared=false,web=true})=>{
      window.calls=[];
      const review=slug==="missing"?null:{name:slug?"Blue":null,editionSlug:slug,wide:picture};
      const data={sharing:"private",stats:{
        games:1,total:120000,sessions:1,best:1,parties:0,
        tiers:{gold:0,platinum:0,bronze:0,silver:0},medals:[],style:null,
        library:[{slug:"cove",title:"Cove",total:120000,sessions:1,earned:2,last:1}],
        lastSession:{slug:"cove",edition:slug?"Blue":null,minutes:2,review},
      }};
      await mountGamingProfile(document.getElementById("profile"),{
        icons:{},shared:shared?data:undefined,request:async()=>data,achievementLink:web,
        reviewGame:(game,edition)=>window.calls.push([game,edition]),sessionImage:src=>src,
        openGame:game=>window.calls.push([game,"detail"]),retro:()=>{},
      });
    };
  `,
    resolveDir: process.cwd(),
    loader: "tsx",
  },
  bundle: true,
  write: false,
  format: "iife",
  jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"development"',
    "process.env": "{}",
    "import.meta.url": '"https://app.test/fixture.mjs"',
  },
}).outputFiles[0].text;
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_BIN });
  try {
    const page = await browser.newPage();
    const errors = [];
    const requests = [];
    page.on("request", req=>requests.push(req.url()));
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.route("**/*", (route) =>
      route.request().url().endsWith("/picture.svg")
        ? route.fulfill({
            contentType: "image/svg+xml",
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"/>',
          })
        : route.fulfill({ status: 404 }),
    );
    await page.setContent('<div id="hero"></div><div id="profile"></div>');
    await page.addStyleTag({ path: "src/app/game-media.css" });
    await page.addStyleTag({ path: "public/library-owned/profile.css" });
    await page.addScriptTag({ content: bundle });
    await page.waitForFunction(
      () => document.querySelector('.game-media-stage img[src$="picture.svg"]')?.naturalWidth > 0,
    );
    await page.getByRole("button", { name: "Screenshot 1", exact: true }).click();
    await page.getByRole("button", { name: "Artwork", exact: true }).click();
    await page.evaluate(()=>{
      document.getElementById("hero").hidden=true;
      const brand=document.createElement("div");
      brand.id="brand";
      document.body.append(brand);
      window.showLogo();
    });
    const mark=page.locator("#brand .game-media-stage img");
    await mark.waitFor();
    assert.equal(await mark.evaluate(el=>getComputedStyle(el).objectFit),"scale-down");
    await page.evaluate(()=>document.getElementById("brand").remove());
    await page.evaluate(()=>{
      const scene=document.createElement("div");
      scene.id="scene";
      document.body.append(scene);
      window.showScene();
    });
    const scene=page.locator("#scene");
    await scene.locator(".game-media-mark img").waitFor();
    assert.equal(await scene.locator(".game-media-stage").getAttribute("data-logo-backdrop"),"light");
    for(const width of [360,1100]){
      await page.setViewportSize({width,height:780});
      assert.ok(await scene.evaluate(el=>{
        const stage=el.querySelector(".game-media-stage").getBoundingClientRect();
        const logo=el.querySelector(".game-media-mark").getBoundingClientRect();
        return logo.width>0 && logo.width<stage.width*0.4 && logo.x>stage.x && logo.bottom<stage.bottom;
      }));
    }
    await scene.getByRole("button",{name:"Screenshot 1",exact:true}).click();
    assert.equal(await scene.locator(".game-media-mark").count(),0);
    await scene.getByRole("button",{name:"Artwork",exact:true}).click();
    await scene.locator(".game-media-stage > img").evaluate(img=>img.dispatchEvent(new Event("error")));
    await scene.locator(".game-media-mark").waitFor({state:"detached"});
    await scene.evaluate(el=>el.remove());
    await page.evaluate(()=>{
      const root=document.createElement("div");
      root.id="arcade";
      document.body.append(root);
      window.showArcade();
    });
    const arcade=page.locator("#arcade");
    const frame=arcade.locator(".game-media-stage > img");
    await arcade.locator(".game-media-mark img").waitFor();
    assert.equal(await frame.evaluate(img=>getComputedStyle(img).clipPath),"inset(0px 10%)");
    await page.setViewportSize({width:1440,height:720});
    await arcade.locator(".game-media").evaluate(el=>el.requestFullscreen());
    await page.waitForFunction(()=>{
      const img=document.querySelector("#arcade .game-media-stage > img");
      const stage=img.parentElement;
      const expected=Math.min(stage.clientWidth,stage.clientHeight*16/9);
      return Math.abs(img.getBoundingClientRect().width-expected)<2;
    });
    await page.evaluate(()=>document.exitFullscreen());
    await arcade.getByRole("button",{name:"Screenshot 1",exact:true}).click();
    assert.equal(await frame.evaluate(img=>getComputedStyle(img).clipPath),"none");
    assert.equal(await arcade.locator(".game-media-mark").count(),0);
    await arcade.getByRole("button",{name:"Artwork",exact:true}).click();
    await frame.evaluate(img=>img.dispatchEvent(new Event("error")));
    await arcade.locator(".game-media-mark").waitFor({state:"detached"});
    assert.equal(await frame.evaluate(img=>getComputedStyle(img).clipPath),"none");
    assert.equal(await frame.getAttribute("src"),"https://app.test/box/picture.svg");
    await arcade.evaluate(el=>el.remove());
    const card = page.locator(".gp-last-session");
    const button = (name) => card.getByRole("button", { name, exact: true });
    for (const web of [true, false]) {
      await page.setViewportSize({ width: web ? 360 : 1050, height: 840 });
      for (const slug of ["blue", null]) {
        await page.evaluate((args) => window.showProfile(args), { slug, web });
        await card.waitFor();
        assert.deepEqual(await page.evaluate(() => window.calls), []);
        assert(await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
        await button("Play again").click();
        assert.deepEqual(await page.evaluate(() => window.calls), [["cove", slug]]);
        await button("Dismiss").click();
        assert.equal(await card.count(), 0);
      }
      await page.evaluate((args) => window.showProfile(args), { slug: "missing", web });
      assert.equal(await button("Play again").count(), 0);
      assert.equal(await button("View game").count(), 1);
      await page.evaluate(() => window.showProfile({ shared: true }));
      assert.equal(await card.count(), 0);
    }
    assert(!requests.some(url=>url.endsWith("/old-cover.webp")), "a working source keeps the old cover idle");
    assert.deepEqual(errors, []);
    console.log(
      "PASS gallery fallback, screenshot numbering, owner-only session review, base and alternate routing, missing build and dismissal.",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
