// Exercise both actual Home panels without signing in or delivering invitations.
// Run npm run sync:ui from launcher first.
const { build } = require("esbuild");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require(
  require.resolve("playwright", { paths: [path.resolve(__dirname, "../../launcher")] }),
);
const root = path.resolve(__dirname, "..");
const fixture = `
import {createRoot} from "react-dom/client";
import {HomePlayTogether} from "./src/components/new/HomePlayTogether";
import {SendToPC} from "./src/components/launch/SendToPC";
import {mountPlayTogether} from "../launcher/renderer/playTogether";
import "../launcher/renderer/views/events.js";
const host=document.getElementById("home");
const later=new Date(Date.now()+3600000).toISOString();
const availability={timezone:"UTC",weekly:[],window:{startsAt:new Date().toISOString(),endsAt:new Date(Date.now()+7200000).toISOString()}};
const nextParty={title:"Team night",id:"scheduled",startsAt:later,endsAt:availability.window.endsAt,gameSlug:"demo",editionSlug:"blue"};
const friends=["Sam","Ari"].map((username,index)=>({username,id:String(index),sharedGames:[],availability,online:false}));
const panel={nextParty,friends,availability,groupGamesEnabled:true,partyPlansEnabled:true};
const game={title:"Shared game",slug:"demo",editionSlug:"blue",edition:"Blue Edition"};
window.requests=[];
const request=async (url,data)=>{
  if(url==="/api/friends/availability") return panel;
  window.requests.push({url,data});
  if(url==="/api/friends/group-games") return {games:[game]};
  if(url==="/api/events") return {event:{...data,id:"new"}};
  if(url==="/api/friends/message")return {ok:true};
  if(url==="/api/launcher/transfer") {
    if(data.action==="devices")return {devices:[{device:"pc",name:"Desk",os:"windows"},{device:"other",name:"Laptop",os:"macos"}]};
    if(data.action==="send")return {id:"slot",expiresAt:new Date(Date.now()+120000).toISOString()};
    if(data.action==="cancel")return {phase:"cancelled"};
    return {phase:window.phase};
  }
  throw Error("Unexpected request "+url);
};
window.phase="received";
window.fetch=async(url,init)=>Response.json(await request(url,init?.body&&JSON.parse(init.body)));
if(location.pathname==="/web"){
  createRoot(host).render(<HomePlayTogether viewerId="owner" games={[]}/>);
  const control=createRoot(document.getElementById("transfer"));
  window.pickEdition=editionSlug=>control.render(<SendToPC title={"Demo · "+editionSlug} target={{gameSlug:"demo",editionSlug,eventId:"scheduled",eventStartsAt:later}} platforms={["Windows"]} />);
  window.pickEdition("blue");
}else{
  window.edition="blue";
  window.playbound={
    redesign:true, platform:{getOS:()=>"windows"},
    rsvpEvent:async(id,status)=>{window.response=status;return {ok:true}},
    getEventDetail:async id=>{
      const editionSlug=window.edition;
      return {
        event:{...nextParty,id,eventType:"party",editionSlug,status:"registration_open"},
        game:{slug:"demo",title:"Shared game"},myRsvp:window.response,
        preparation:window.response==="going"?{
          title:"Shared game · "+editionSlug,platforms:["Windows"],
          target:{gameSlug:"demo",editionSlug,eventId:id,eventStartsAt:later}
        }:null
      };
    },
    getCatalog:async()=>[],getParties:async()=>({myParties:[]}),getPlayAvailability:async()=>panel,
    findGroupGames:friends=>request("/api/friends/group-games",{friends}),
    createEvent:data=>request("/api/events",data),sendFriendMessage:data=>request("/api/friends/message",data),
    showMainWindow:async data=>{
      if(!data.navigate.force) throw Error("Plan should refresh when opened");
      window.opened=data.navigate.eventId;
      host.hidden=true;
      await window.eventApi.renderEventDetailView(window.opened);
    },
  };
  mountPlayTogether(host);
}
`;
async function run() {
  const stubs = {
    "../uiIcons.js": 'export const uiIcon=()=>"";',
    "../campaign.js": "export const showCampaign=()=>{}, showMissionDesk=()=>{};",
    "../shared.js": `
      export const api=window.eventApi={
        openEditionDetail:(game,edition)=>window.setup=[game,edition],
        openGameDetail:game=>window.setup=[game]
      };
      export const views={eventDetail:document.getElementById("transfer")}, state={}, CACHE_TTL={};
      export const escapeHtml=String, cacheInvoke=(_key,_ttl,load)=>load();
      const noop=()=>{};
      export const cacheInvalidate=noop,cachePeek=noop,enhanceSelect=noop,filterRelatedByDiscovery=noop,
        markViewDirty=noop,markViewReady=noop,prefetchEventDetail=noop,prefetchGameDetail=noop,setStatus=noop;
    `,
    "next/link": 'export default "a"',
    "next/navigation":
      'const router={push:path=>window.opened=path.split("/").at(-1)};export const useRouter=()=>router;',
    "@/stores/partyStore":
      "export const usePartyStore=fn=>fn({activeParty:null});usePartyStore.getState=()=>({fetchParties:async()=>{}});",
    "@/components/friends/PartyWorkspace": 'export const PartyLink="a";',
    "@/components/MultiPassBadge": "export const MultiPassBadge=()=>null;",
    "@/components/icons":
      "export const Check=LaptopIcon, Laptop=LaptopIcon, Loader2=LaptopIcon, Monitor=LaptopIcon, Send=LaptopIcon, X=LaptopIcon, Users=LaptopIcon, ChevronDown=LaptopIcon;function LaptopIcon(){return null;}",
  };
  const result = await build({
    absWorkingDir: root,
    stdin: { contents: fixture, loader: "tsx", resolveDir: root },
    outdir: "out",
    bundle: true,
    format: "esm",
    write: false,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    plugins: [
      {
        name: "browser-fixture",
        setup(builder) {
          builder.onResolve({ filter: /.*/ }, (args) =>
            Object.hasOwn(stubs, args.path) ? { namespace: "stub", path: args.path } : undefined,
          );
          builder.onLoad({ filter: /.*/, namespace: "stub" }, (args) => ({ contents: stubs[args.path] }));
        },
      },
    ],
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
  try {
    for (const platform of ["web", "launcher"]) {
      const page = await browser.newPage({
        viewport: { width: platform === "web" ? 360 : 480, height: 820 },
      });
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("**/*", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><div id="home"></div><div id="transfer"></div>',
        }),
      );
      await page.goto("https://app.test/" + platform);
      await page.addStyleTag({
        content:
          "*{box-sizing:border-box}body{font-family:system-ui;background:#14151d;color:#eee;--accent:#38bdf8;--foreground:#eee;--primary:#ffdb86;--background:#14151d;--border:#454756;}button{color:inherit;background:transparent;border:1px solid #888;border-radius:10px;padding:8px}a{color:inherit}" +
          readFileSync(
            path.join(
              root,
              platform === "web" ? "src/app/warm-preview.css" : "../launcher/renderer/playTogether.css",
            ),
            "utf8",
          ),
      });
      await page.addStyleTag({ content: result.outputFiles.find((f) => f.path.endsWith(".css")).text });
      await page.addScriptTag({
        type: "module",
        content: result.outputFiles.find((f) => f.path.endsWith(".js")).text,
      });
      const click = (text) => page.getByText(text, { exact: true }).click();
      try {
        await page.getByText("Team night", { exact: true }).waitFor();
        if (platform === "web") {
          assert.equal(await page.locator(".pb-next-party").getAttribute("href"), "/events/scheduled");
          if (await page.locator(".home-play-toggle").isVisible())
            await page.locator(".home-play-toggle").click();
        }
        await click("Find a game for the group");
        await page.getByLabel("Sam", { exact: true }).check();
        await page.getByLabel("Ari", { exact: true }).check();
        await click("Find games for 3");
        await page.getByText("Shared game", { exact: true }).waitFor();
        await page
          .locator(platform === "web" ? ".play-when select" : "select[data-when]")
          .selectOption({ index: 3 });
        await page.getByText(/2 of 2 friends marked free/).waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        assert.equal(await page.evaluate(() => window.requests.length), 1);
        if (process.env.PARTY_SHOTS)
          await page.screenshot({ path: path.join(process.env.PARTY_SHOTS, platform + ".png") });
        await click("Schedule & invite 2");
        await page.getByText(/Invited 2 to Shared game/).waitFor();
        await click("Open plan");
        await page.waitForFunction(() => window.opened === "new");
        assert.deepEqual(await page.evaluate(() => window.requests.map((r) => r.url)), [
          "/api/friends/group-games",
          "/api/friends/group-games",
          "/api/events",
          "/api/friends/message",
          "/api/friends/message",
        ]);
        if (platform === "web") {
          await click("Prepare on PC");
          const desk = page.getByRole("button", { name: /Desk/i });
          await desk.waitFor();
          assert.equal(await page.getByRole("button", { name: /Laptop/i }).count(), 0);
          await desk.click();
          await page.getByText(/Your PC received/).waitFor();
          const data = await page.evaluate(() => window.requests.find((r) => r.data?.action === "send").data);
          assert.equal(data.device, "pc");
          assert.equal(data.target.editionSlug, "blue");
          assert.equal(data.target.eventId, "scheduled");
          assert.equal(data.target.intent, undefined);
          await click("Cancel request");
          await page.getByText(/Request cancelled/).waitFor();
          await page.evaluate(() => window.pickEdition("green"));
          await click("Prepare on PC");
          await page.getByText("Demo · green").waitFor();
          assert.equal(await page.getByText(/Request cancelled/).count(), 0);
        } else {
          await click("View Game");
          assert.deepEqual(await page.evaluate(() => window.setup), ["demo"]);
          await page.evaluate(() => {
            window.setup = null;
          });
          await page.locator('[data-rsvp="going"]').click();
          await page.getByText("Prepare on this PC", { exact: true }).waitFor();
          await page.evaluate(() => {
            window.edition = "green";
          });
          await click("Prepare on this PC");
          await click("Plan changed · Refresh event");
          assert.equal(await page.evaluate(() => window.setup), null);
          await page.getByText("Shared game · green", { exact: true }).waitFor();
          await click("Prepare on this PC");
          assert.deepEqual(await page.evaluate(() => window.setup), ["demo", "green"]);
          await page.locator('[data-rsvp="maybe"]').click();
          await page.locator(".active-maybe").waitFor();
          assert.equal(await page.getByText("Prepare on this PC", { exact: true }).count(), 0);
        }
        assert.deepEqual(errors, []);
        console.log(platform + " plan, review and invitation checks passed");
      } catch (err) {
        console.error(errors, (await page.locator("body").innerText()).slice(-560));
        throw err;
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
