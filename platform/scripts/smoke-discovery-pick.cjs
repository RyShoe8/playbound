// Run after launcher sync:ui. Use real result lists and toolbar interactions
// with local catalog data, navigation targets and artwork requests.
const { build } = require("esbuild");
const path = require("node:path");
const { readFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const { chromium } = require(require.resolve("playwright", { paths: [path.resolve(root, "../launcher")] }));
const fixture = `
import { createRoot } from "react-dom/client";
import { ArtworkInventory } from "./src/components/admin/ArtworkInventory";
import { DiscoverFilters } from "./src/components/DiscoverFilters";
import { SearchGameResults } from "./src/components/SearchGameResults";
import { createCatalogToolbar } from "../launcher/renderer/views/catalogToolbar.js";
import { paintSearchResults } from "../launcher/renderer/views/search.js";

const mode=location.pathname.slice(1), host=document.getElementById("content");
const all = [
  ["cove","Cove",4,true],["forest","Forest",6,true],["duo","Duo",2,true],
  ["quest","Quest",4,false],["unknown","Unknown",null,true],["phone","Phone",5,true],
].map(([slug,title,maxPlayers,hasControllerSupport])=>({
  slug,title,genres:["Strategy"], tags:[],features:["Multiplayer"],maxPlayers,hasControllerSupport,
  launchMethods:["install"],partyLaunchable:true,platforms:slug==="phone"?["Android"]:["Windows"],
  coverImage:"https://app.test/cover.svg",pickArt:"https://app.test/broken.png",
  baseHeroImage:"https://app.test/broken.png",isMultiplayer:true,status:"published",
}));
const editions = [{...all[0],slug:"cove/editions/blue",parentGameSlug:"cove",parentGameTitle:"Cove",
  editionSlug:"blue",title:"Blue edition",pickEligible:true,pickArt:"https://app.test/edition.svg"}];
window.opened=[];
window.playbound={redesign:true,getCatalogRatings:()=>new Promise(r=>window.ratingsReady=r),getInstalled:async()=>[{slug:"cove",exe:"a"},{slug:"forest",pending:true,exe:"b"}]};
window.fetch=async url=>url==="/api/library"?Response.json({entries:[{gameSlug:"cove"}],
  savedEditionsByGame:{cove:["blue"]}}):Response.json({byGame:[{slug:"cove",playingNow:4}]});
if (mode==="artwork"){
  window.reports=0;
  const item={gameSlug:"cove",title:"Cove",public:true,editor:"/admin/games/cove/edit",kind:"Game",
    status:"published",source:"Game cover",wide:"/games/cove.svg",cover:"/games/cove.svg"};
  window.fetch=async()=>{
    window.reports++;
    if(window.reports>1)item.wide=item.cover="/games/uncached.svg";
    return Response.json({asOf:"2026-11-04T12:00:00Z",rows:[
      item,{...item,editionSlug:"blue",title:"Blue edition",kind:"Edition",wide:"/games/broken.png",cover:"https://other.invalid/x"},
      {...item,title:"Private",editor:"/admin/games/private/edit",public:false,status:"testing",wide:null},
    ]});
  };
  createRoot(host).render(<ArtworkInventory/>);
} else if (mode.startsWith("web")){
  const original=history.replaceState.bind(history);
  history.replaceState=(...args)=>{original(...args);window.dispatchEvent(new Event("params"))};
  const games=mode==="web-editions"?editions:all;
  createRoot(host).render(mode==="web-search"?<SearchGameResults games={[games[0]]}/>:
    <DiscoverFilters noun={mode==="web-editions"?"edition":"game"} games={games}/>);
} else if(mode==="search"){
  window.launcherState.searchQuery="cove";
  paintSearchResults(all);
} else {
  host.innerHTML='<div class="game-grid"></div>';
  const games=mode==="editions"?[...editions,
    {...editions[0],slug:"cove/editions/hidden",editionSlug:"hidden",title:"Hidden edition",pickEligible:false},
    {...editions[0],slug:"cove/editions/legacy",editionSlug:"legacy",title:"Legacy cache",pickEligible:undefined}
  ]:all;
  const update=()=>{window.list=bar.filter(games,new Map([["cove",4]])).map(g=>g.slug)};
  const bar=createCatalogToolbar(host,mode,update);
  update();
}
`;
const stubs = {
  "next/link": 'export default "a";',
  "next/navigation": `
    import {useSyncExternalStore} from "react";
    const router={push:href=>window.opened.push(href)};
    export const useRouter=()=>router,usePathname=()=>location.pathname;
    export const useSearchParams=()=>new URLSearchParams(useSyncExternalStore(cb=>{
      window.addEventListener("params",cb);return ()=>window.removeEventListener("params",cb);
    },()=>location.search));`,
  "next-auth/react": 'export const useSession=()=>({data:{user:{id:"viewer"}}});',
  "@/hooks/useCompatibilityFilter":
    'export const useCompatibilityFilter=()=>({mode:"all",device:{type:"desktop",isMobile:false}});',
  "@/hooks/useDiscoveryMode": 'export const useDiscoveryMode=()=>({mode:"ALL"});',
  "@/lib/telemetry": "const track=()=>{};export const useTelemetry=()=>({track});",
  "@/lib/multiplayer/support": "export const supportsMultiplayer=g=>g.isMultiplayer;",
  "@/components/icons":
    "export const Check=()=>null, ChevronRight=Check,SlidersHorizontal=Check,Search=Check,ChevronDown=Check;",
  "./CatalogHeading": "export const CatalogHeading=()=>null;",
  "@/components/GenreGameRow": "export const GenreGameRow=()=>null;",
  "@/components/CompatibleGameCardGrid": "export const CompatibleGameCardGrid=()=>null;",
  "@/components/ui/bits": "export const SectionHeader=()=>null;",
  "../shared.js": `
    export const api={openGameDetail:slug=>window.opened.push("/games/"+slug),openEditionDetail:(slug,ed)=>window.opened.push("/games/"+slug+"/editions/"+ed)};
    export const state=window.launcherState={currentView:"search",searchFilters:{},catalogCache:[],discoveryMode:"ALL"};
    export const views={search:document.getElementById("content")},accessPriceLabel=()=>"FREE",resizedImageUrl=src=>src;
    export const isGameDesktopCompatible=g=>g.platforms.includes("Windows");
    export const escapeHtml=String,enhanceSelect=()=>{},cacheInvoke=async()=>[],CACHE_TTL={},
     filterCatalogGames=x=>x,filterGamesByPrice=x=>x,filterRelatedByDiscovery=x=>x,
     loadPlayingNowBySlug=async()=>new Map(),markViewReady=()=>{},parsePriceFilter=()=>"any";`,
  "./shared.js": 'export * from "../shared.js";',
  "../uiIcons.js": 'export const uiIcon=()=>"";',
  "../cards.js": 'export const createGameCard=()=>document.createElement("div");',
  "./library.js": "export const libraryShortcuts=()=>[],loadOwnedStoreGames=async()=>new Map();",
  "../vocabulary.js": "export const TAGS=[],FEATURES=[];",
};
async function run() {
  const bundle = await build({
    absWorkingDir: root,
    stdin: { contents: fixture, resolveDir: root, loader: "tsx" },
    outdir: "out",
    bundle: true,
    write: false,
    format: "esm",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    plugins: [
      {
        name: "fixtures",
        setup(builder) {
          builder.onResolve({ filter: /.*/ }, ({ path }) =>
            Object.hasOwn(stubs, path) ? { namespace: "stub", path } : undefined,
          );
          builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
            contents: stubs[path],
            resolveDir: root,
          }));
        },
      },
    ],
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
  try {
    for (const mode of ["web", "games", "web-editions", "editions", "web-search", "search", "artwork"]) {
      const web = mode.startsWith("web"),
        width = web ? 360 : 960;
      const page = await browser.newPage({ viewport: { width, height: 820 } });
      page.setDefaultTimeout(15000);
      const errors = [],
        images = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (route) => {
        if (route.request().resourceType() === "image") {
          images.push(route.request().url());
          if (images.at(-1).includes("broken")) return route.fulfill({ status: 404 });
          return route.fulfill({
            contentType: "image/svg+xml",
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="320"><rect width="200" height="320" fill="#3176a2"/></svg>',
          });
        }
        return route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><html data-pb="catalog"><body><div id="content"></div></body></html>',
        });
      });
      await page.goto("https://app.test/" + mode + "?source=keep");
      const css = web ? "public/library-owned/preview.css" : "../launcher/renderer/release.css";
      await page.addStyleTag({
        content:
          "*{box-sizing:border-box}body{font:14px system-ui;color:white;background:#101722}button{color:inherit;background:none;border:0} .hidden,.sr-only{display:none}" +
          readFileSync(path.join(root, css), "utf8"),
      });
      await page.addStyleTag({ content: bundle.outputFiles.find((f) => f.path.endsWith(".css")).text });
      await page.addScriptTag({
        type: "module",
        content: bundle.outputFiles.find((f) => f.path.endsWith(".js")).text,
      });
      const button = (name) => page.getByRole("button", { name, exact: true });
      const pick = button("Pick for us");
      const title = () => page.locator(".pb-pick-title").innerText();
      try {
        if (mode === "artwork") {
          const summary = page.getByText("Game and edition artwork", { exact: true });
          await summary.waitFor();
          assert.equal(await page.evaluate(() => window.reports), 0);
          await summary.click();
          const batch = button("Check next 2 images");
          await batch.waitFor();
          assert.equal(images.length, 0);
          assert.equal(await page.getByText("Private", { exact: true }).count(), 0);
          await batch.click();
          await page.getByText("Load failed", { exact: true }).waitFor();
          assert.deepEqual(images, ["https://app.test/games/cove.svg", "https://app.test/games/broken.png"]);
          await button("Below 1080p").click();
          await page.getByText("Below 720p").first().waitFor();
          assert.equal(await page.locator("tbody tr").count(), 1);
          await button("Load issues").click();
          await page.locator("tbody").getByText("Manual review", { exact: true }).waitFor();
          await button("Review poster art for Blue edition").click();
          assert.equal(await page.locator("tbody figure").count(),0);
          await button("Close review poster art for Blue edition").click();
          const [csv] = await Promise.all([page.waitForEvent("download"),button("Export matches as CSV").click()]);
          const contents=readFileSync(await csv.path(),"utf8");
          assert.match(contents,/Blue edition/);
          assert.match(contents,/Load failed/);
          assert.doesNotMatch(contents,/Private|"Cove"/);
          await button("Other records").click();
          await page.locator("tbody strong", { hasText: "Private" }).waitFor();
          const [download] = await Promise.all([
            page.waitForEvent("download"),
            button("Export all as JSON").click(),
          ]);
          const report = JSON.parse(readFileSync(await download.path(), "utf8"));
          assert.equal(report.rows.length, 3);
          assert.equal(report.rows[0].wideCheck, "Below 720p");
          assert.equal(report.rows[1].wideCheck, "Load failed");
          assert.equal(report.rows[2].public, false);
          assert.equal(Object.keys(report.measurements).length, 2);
          await button("Published").click();
          await button("Preview wide art for Cove").click();
          // The preview renders before onLoad measures the fixture and selects its layout.
          await page.getByRole("status").filter({ hasText: "200 × 320 · 16∶9 crop reaches" }).waitFor();
          assert.equal(await page.locator("tbody figure").count(), 6);
          for (const surface of ["TV","Launch screen","Ultrawide"])
            assert.equal(await page.getByAltText(surface+" crop",{exact:true}).evaluate(i=>i.style.objectFit),"scale-down");
          await page.getByRole("combobox",{name:"Decision",exact:true}).selectOption("Replace");
          await page.getByLabel("Preview notes").fill("=Clip, top edge");
          assert.ok(await button("Save review").isDisabled());
          await page.getByLabel("Source or replacement reference").fill("Publisher reference");
          await button("Save review").click();
          await page.getByText("Saved in this tab").waitFor();
          await button("Close preview wide art for Cove").click();
          await button("Preview poster art for Cove").click();
          assert.equal(await page.getByLabel("Preview notes").inputValue(), "");
          await button("Close preview poster art for Cove").click();
          await button("Reviewed").click();
          assert.equal(await page.locator("tbody tr").count(), 1);
          const [notesCsv] = await Promise.all([page.waitForEvent("download"),button("Export matches as CSV").click()]);
          assert.match(readFileSync(await notesCsv.path(),"utf8"), /"Replace","Unverified","Publisher reference","'=Clip, top edge"/);
          await button("Published").click();
          assert.equal(await page.locator("tbody figure").count(), 0);
          const afterPreview = images.length;
          await button("Refresh inventory").click();
          await batch.waitFor();
          assert.equal(await page.getByText("Replace · Unverified").count(),0);
          const [notesExport] = await Promise.all([page.waitForEvent("download"),button("Export all as JSON").click()]);
          const reviewed = JSON.parse(readFileSync(await notesExport.path(),"utf8")).reviews;
          assert.equal(reviewed.length,1);
          assert.equal(reviewed[0].original,"/games/cove.svg");
          assert.equal(reviewed[0].current,false);
          assert.equal(reviewed[0].role,"wide");
          assert.ok(reviewed[0].dimensions.width>0);
          // Hold the first image until Stop to test cancellation without a timer.
          let held;
          await page.route("**/games/uncached.svg", route => { held = route; });
          await Promise.all([page.waitForRequest("**/games/uncached.svg"), batch.click()]);
          await button("Stop").click();
          await held.abort().catch(() => {});
          await batch.waitFor();
          assert.equal(images.length, afterPreview);
          assert.match(await page.getByRole("status").innerText(), /0 distinct images checked/);
          assert.deepEqual(errors, []);
          console.log("admin artwork checks and export passed");
          continue;
        }
        await pick.waitFor();
        assert.equal(images.length, 0);
        if (mode === "web" || mode === "games") {
          if (web) {
            await button("Party size").click();
            await page.getByRole("listbox").getByRole("option", { name: "4 players", exact: true }).click();
            await page.getByText("Controller", { exact: true }).click();
            assert.match(page.url(), /players=4/);
            assert.match(page.url(), /controller=1/);
            assert.match(page.url(), /source=keep/);
          } else {
            await page.locator('[data-filter="players"]').click();
            await page.locator('[data-value="4"]').click();
            await page.locator('[data-quick="controller"]').click();
            assert.deepEqual(await page.evaluate(() => window.list), ["cove", "forest", "phone"]);
          }
          await pick.click();
          const first = await title();
          assert.ok(["Cove", "Forest"].includes(first));
          await page.locator(".pb-pick-cover.pb-fit").waitFor();
          assert.match(await page.locator(".pb-pick-reason").innerText(), /Fits 4 players/);
          assert.equal(
            await page.locator(".pb-pick-panel").evaluate((el) => el.scrollWidth <= el.clientWidth),
            true,
          );
          await button("Pick another").click();
          assert.notEqual(await title(), first);
          await button("Undo").click();
          assert.equal(await title(), first);
          assert.equal(await page.evaluate(() => window.opened.length), 0);
          if (process.env.PICK_SHOTS)
            await page.screenshot({ path: path.join(process.env.PICK_SHOTS, mode + ".png") });
          await button("View game").click();
          assert.deepEqual(await page.evaluate(() => window.opened), ["/games/" + first.toLowerCase()]);
          await button("Remove Controller").click();
          await pick.waitFor();
          if (web) {
            assert.doesNotMatch(page.url(), /controller=/);
            await button("Clear filters").click();
            assert.equal(new URL(page.url()).search, "?source=keep");
          } else {
            await page.locator("#games-performance").selectOption("recommended");
            assert.equal(await pick.isVisible(), false);
            await page.evaluate(() =>
              window.ratingsReady({ ratings: { cove: "Game On", forest: "Long Shot" } }),
            );
            await pick.waitFor();
            assert.deepEqual(await page.evaluate(() => window.list), ["cove"]);
            await page.locator("#games-performance").selectOption("");
            await button("Installed on this PC").click();
            await page.waitForFunction(() => window.list.join() === "cove");
            await pick.click();
            assert.equal(await title(), "Cove");
            assert.equal(await button("Pick another").isVisible(), false);
            await button("Dismiss").click();
            assert.ok(await pick.evaluate((el) => document.activeElement === el));
          }
        } else {
          await pick.click();
          const build = mode.includes("editions");
          if (build) await page.locator(".pb-pick-cover").waitFor();
          assert.equal(await title(), build ? "Blue edition" : "Cove");
          if (build) assert.equal(await button("Pick another").isVisible(), false);
          if (build) assert.ok(images.every((url) => url.includes("edition.svg")));
          await button(build ? "View edition" : "View game").click();
          assert.deepEqual(await page.evaluate(() => window.opened), [
            build ? "/games/cove/editions/blue" : "/games/cove",
          ]);
          if (mode === "web-editions") {
            await page.getByText("Exclude my library", { exact: true }).click();
            await page.getByText("No editions match your filters", { exact: true }).waitFor();
            assert.equal(await pick.isVisible(), false);
            await button("Remove Exclude my library").click();
            await pick.waitFor();
          }
        }
        assert.deepEqual(errors, []);
        console.log(mode + " discovery passed");
      } catch (err) {
        console.error(mode, errors, (await page.locator("body").innerText()).slice(0, 430));
        throw err;
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
