import { expect, test } from "vitest";
import { withSaveDefaults } from "./catalogSaveDefaults";
import { installerRecipeForClient } from "./launcherRecipeCompatibility";

test("Poco requires the Steam release, an enabled recipe and folder picker v8",()=>{
  const recipe = {enabled:true, kind:"external" as const,url:"https://store.steampowered.com/app/3454610/Poco/"};
  const result=withSaveDefaults("poco",recipe);
  expect(launchFixesSchema.safeParse(result.fixes).success).toBe(true);
  const get=(v:number)=>installerRecipeForClient(result,new Request("https://playbound.club/?installCapabilities=platform-routes-v2&worldPicker="+v));
  expect(get(7).fixes?.saves).toBeUndefined();
  expect(get(8).fixes?.saves).toMatchObject({win32:{path:{directory:{game:"poco"}}}});
  for(const over of [{enabled:false},{url:"https://example.org"},{steamAppId:"123"},{fixes:{saves:false as const}}]){
    const other={...recipe,...over};
    expect(withSaveDefaults("poco",other)).toBe(other);
  }
});

test("Containment keeps the selected episode slot off older clients",()=>{
  const fixes=launchFixesSchema.parse({"saves":{"win32":{"path":{"directory":{"requires":"picked-world","game":"resident-evil-containment"},"notice":"Choose an existing savedatN.dat in Data/savedata or its episode0 to episode4 folders. Link one slot per episode. Recovery exports Recovered-slot.dat separately. Close the game and keep your original before renaming the copy to match that slot."},"verified":"Standalone v1.3 REC.exe checksum and shipped Save_folder configuration. Selected slot only. In-game loading unverified."}}});
  const recipe={enabled:true,kind:"direct-zip" as const,fixes};
  const feed=(v:number)=>installerRecipeForClient(recipe,new Request("https://playbound.club/api/launcher/catalog?installCapabilities=platform-routes-v2&worldPicker="+v));
  expect(feed(6).fixes?.saves).toBeUndefined();
  expect(feed(7).fixes?.saves).toEqual(fixes.saves);
});

test.each([
  ["marble-blast","external","https://marbleblast.com/",["win32"]],
  ["norco-act-one","external","https://www.gog.com/en/game/norco_act_one",["win32","darwin"]],
  ["wings-of-dawn","direct-7z","https://www.moddb.com/mods/wings-of-dawn/downloads/wings-of-dawn2",["win32","linux"]],
] as const)("%s exposes only reviewed builds and clients", (slug,kind,url,platforms)=>{
  const src={enabled:true,kind,url};
  const recipe=withSaveDefaults(slug,src);
  expect(launchFixesSchema.safeParse(recipe.fixes).success).toBe(true);
  expect(withSaveDefaults(slug,{...src,fixes:{saves:false}}).fixes?.saves).toBe(false);
  expect(withSaveDefaults(slug,{...src,url:"https://example.org"}).fixes).toBeUndefined();
  const client=(v:number)=>installerRecipeForClient(recipe,new Request("https://playbound.club/api/launcher/catalog?installCapabilities=platform-routes-v2&worldPicker="+v)).fixes?.saves;
  expect(client(5)).toBeUndefined();
  expect(Object.keys(client(6)||{})).toEqual(platforms);
});

test.each(["freetrain","openciv3"])("%s requires explicit file selection and hides it from older launchers",slug=>{
  const recipe = withSaveDefaults(slug,{enabled:true,kind:"direct-zip"});
  expect(launchFixesSchema.safeParse(recipe.fixes).success).toBe(true);
  const url = "https://playbound.club/api/launcher/catalog?installCapabilities=platform-routes-v2";
  expect(installerRecipeForClient(recipe,new Request(url)).fixes?.saves).toBeUndefined();
  expect(installerRecipeForClient(recipe,new Request(url+"&worldPicker=1")).fixes?.saves).toMatchObject({
    win32:{path:{directory:{requires:"picked-world",game:slug}}}
  });
  expect(withSaveDefaults(slug,{enabled:true,kind:"external",fixes:{saves:false}}).fixes?.saves).toBe(false);
});
test.each([
  ["castlevania-revamped","https://archive.org/download/castlevania-revamped/Castlevania%20ReVamped%20%28Windows%29.zip"],
  ["unfortunate-spacemen","steam://run/408900"],
])("%s needs a compatible Windows file picker and a matching release", (slug,url) => {
  const source = {enabled:true, kind: slug === "castlevania-revamped" ? "direct-zip" as const : "external" as const, url};
  const result = withSaveDefaults(slug,source);
  expect(launchFixesSchema.safeParse(result.fixes).success).toBe(true);
  expect(withSaveDefaults(slug,{...source,url:url+"9"})).toMatchObject({url:url+"9"});
  expect(withSaveDefaults(slug,{...source,url:url+"9"}).fixes).toBeUndefined();
  expect(withSaveDefaults(slug,{...source,fixes:{saves:false}}).fixes?.saves).toBe(false);
  for (const version of [1,2,3,4,5,6,7,8]) {
    const req = new Request("https://playbound.club/api/launcher/catalog?installCapabilities=platform-routes-v2&worldPicker="+version);
    const saves=installerRecipeForClient(result,req).fixes?.saves;
    if (version >= (slug === "unfortunate-spacemen" ? 8 : 4)) expect(saves).toMatchObject({win32:{path:{directory:{game:slug}}}});
    else expect(saves).toBeUndefined();
  }
});

test.each([
  ["minecraft","external","https://www.minecraft.net/en-us/store/minecraft-java-bedrock-edition-pc"],
  ["veloren","direct-installer","https://gitlab.com/veloren/airshipper/-/releases/v0.17.0/downloads/binaries/windows-installer-x86_64"],
  ["gemrb","direct-zip","https://downloads.sourceforge.net/project/gemrb/Releases/0.9.5/gemrb-win32-v0.9.5.zip"],
  ["dont-starve-together","external","http://www.dontstarvegame.com"],
] as const)("%s requires the folder-capable client", (slug,kind,url)=>{
  const src={enabled:true,kind,url,steamAppId:slug==="dont-starve-together"?"322330":undefined};
  const result=withSaveDefaults(slug,src);
  expect(launchFixesSchema.safeParse(result.fixes).success).toBe(true);
  expect(withSaveDefaults(slug,{...src,fixes:{saves:false}}).fixes?.saves).toBe(false);
  expect(withSaveDefaults(slug,{...src,url:"https://example.com",steamAppId:"1"}).fixes).toBeUndefined();
  for(const version of [1,2,3,4,5]){
    const req=new Request("https://playbound.club/api/launcher/catalog?installCapabilities=platform-routes-v2&worldPicker="+version);
    const saves=installerRecipeForClient(result,req).fixes?.saves;
    if(version===5)expect(saves).toMatchObject({win32:{path:{directory:{game:slug}}},linux:{},darwin:{}});
    else expect(saves).toBeUndefined();
  }
});

test("Legacy Story Mode needs the second picker on Windows",()=>{
  const recipe = withSaveDefaults("grand-theft-auto-v-legacy",{enabled:true,kind:"external"});
  expect(launchFixesSchema.safeParse(recipe.fixes).success).toBe(true);
  const forVersion = (v:number) => installerRecipeForClient(recipe,new Request("https://playbound.club/api/launcher/catalog?installCapabilities=platform-routes-v2&worldPicker="+v)).fixes?.saves;
  expect(forVersion(1)).toBeUndefined();
  expect(Object.keys(forVersion(2) || {})).toEqual(["win32"]);
});
import local from "./data/reviewedSaves.json";
import steam from "./data/steamSaveDefaults.json";
import { launchFixesSchema } from "./launchFixes";
import { toLauncherCatalogEntry } from "./launcherInstall";

const definitions = { ...local, ...steam };
const recipe = { enabled: true, kind: "external" as const, steamAppId: "2990" };
test.each(Object.keys(definitions))("%s sends valid per-platform rules to the launcher", slug => {
  const url = slug.startsWith("s-t-a-l-k-e-r-") ? "https://www.gog.com/en/game/stalker_" + slug.slice("s-t-a-l-k-e-r-".length).replaceAll("-", "_") : undefined;
  const launcherInstall = withSaveDefaults(slug, { ...recipe, url, steamAppId: slug === "the-elder-scrolls-v-skyrim-special-edition" ? "489830" : recipe.steamAppId, fixes: null });
  const fixes = launchFixesSchema.parse(launcherInstall.fixes);
  expect(Object.keys(fixes.saves || {}).length).toBeGreaterThan(0);
  expect(toLauncherCatalogEntry({ slug, title: slug, tagline: slug, sizeMB: 0, art: { from: '#000', to: '#fff' }, launcherInstall })?.fixes).toEqual(fixes);
});

test("Shock Troopers targets only the first Windows GOG game", () => {
  const slug = "shock-troopers";
  const gog = "https://www.gog.com/game/shock_troopers";
  for (const url of [undefined, "https://store.steampowered.com/app/366270/", gog + "_2nd_squad"]) {
    expect(withSaveDefaults(slug, {...recipe, url}).fixes).toBeUndefined();
  }
  const saves = withSaveDefaults(slug, {...recipe, url:gog}).fixes?.saves;
  expect(Object.keys(saves || {})).toEqual(["win32"]);
  expect(saves).toMatchObject({win32:{path:{directory:{requires:"picked-world",game:slug}}}});
  const config = withSaveDefaults(slug, {...recipe, url:gog});
  expect(launchFixesSchema.safeParse(config.fixes).success).toBe(true);
  for (const version of [1,2,3]) {
    const req = new Request("https://playbound.club/api/launcher/catalog?installCapabilities=platform-routes-v2&worldPicker="+version);
    expect(installerRecipeForClient(config,req).fixes?.saves).toEqual(version===3 ? saves : undefined);
  }
});

test("preserves overrides, revocations, disabled and unrelated recipes", () => {
  for (const fixes of [{}, { saves: false as const }, { saves: { linux: false as const } }]) {
    const stored = { ...recipe, fixes };
    expect(withSaveDefaults("flatout-2", stored)).toBe(stored);
  }
  const disabled = { ...recipe, enabled: false };
  expect(withSaveDefaults("flatout-2", disabled)).toBe(disabled);
  expect(withSaveDefaults("flatout", recipe)).toBe(recipe);
  expect(withSaveDefaults("flatout-2", recipe)).not.toBe(recipe);
  expect(recipe).not.toHaveProperty("fixes");
});

test("Skyrim Special Edition separates GOG and Steam folders and skips ambiguous routes", () => {
  const resolve = (url: string) => withSaveDefaults("the-elder-scrolls-v-skyrim-special-edition", { enabled: true, kind: "external", url });
  const steam = resolve("https://store.steampowered.com/app/489830/");
  const gog = resolve("https://www.gog.com/en/game/the_elder_scrolls_v_skyrim_special_edition");
  expect(JSON.stringify(steam.fixes)).toContain("Skyrim Special Edition/Saves");
  expect(JSON.stringify(gog.fixes)).toContain("Skyrim Special Edition GOG/Saves");
  expect(JSON.stringify(gog.fixes)).toContain("GOG save slots");
  expect(resolve("https://www.gog.com/en/game/the_elder_scrolls_v_skyrim_special_edition_other").fixes).toBeUndefined();
});

test("keeps GOG classic saves separate from other editions and titles", () => {
  const slug = "s-t-a-l-k-e-r-clear-sky";
  for (const url of ["https://store.steampowered.com/app/20510/", "https://www.gog.com/en/game/stalker_clear_sky_enhanced", "https://www.gog.com/en/game/stalker_call_of_pripyat"]) {
    expect(withSaveDefaults(slug, { ...recipe, url }).fixes).toBeUndefined();
  }
  expect(JSON.stringify(withSaveDefaults(slug, { ...recipe, url: "https://www.gog.com/en/game/stalker_clear_sky?ref=game" }).fixes)).toContain("Stalker-STCS/savedgames");
});

test("BLUE REVOLVER score backup requires the exact Windows demo and picker v9", () => {
  const slug = "blue-revolver-demo";
  const src = {enabled:true, kind:"itch-zip" as const, url:"https://woofycakes.itch.io/blue-revolver-v05",
    uploadId:"102019", versionLabel:"0.51"};
  const recipe = withSaveDefaults(slug,src);
  expect(launchFixesSchema.safeParse(recipe.fixes).success).toBe(true);
  for (const change of [{enabled:false}, {uploadId:"102018"}, {versionLabel:"1.0"}, {url:"https://example.org"}]) {
    expect(withSaveDefaults(slug,{...src,...change}).fixes).toBeUndefined();
  }
  expect(withSaveDefaults(slug,{...src,fixes:{saves:false}}).fixes?.saves).toBe(false);
  const client = (v:number) => installerRecipeForClient(recipe,
    new Request("https://playbound.club/?installCapabilities=platform-routes-v2&worldPicker="+v));
  expect(client(8).fixes?.saves).toBeUndefined();
  expect(Object.keys(client(9).fixes?.saves || {})).toEqual(["win32"]);
  expect(recipe.fixes?.saves).toMatchObject({win32:{path:{directory:{requires:"picked-world",game:slug}}}});
});

test("1942 saves require the reviewed ADF, picker v9 and no admin override", () => {
  const src = {enabled:true, kind:"itch-zip" as const, url:"https://retrodnagames.itch.io/amiga-1942",
    uploadId:"20487995", versionLabel:"1.0.4", fileName:"1942_release_v1.0.4.adf"};
  const recipe = withSaveDefaults("1942",src);
  expect(launchFixesSchema.safeParse(recipe.fixes).success).toBe(true);
  for (const change of [{enabled:false}, {uploadId:"20487994"}, {versionLabel:"1.0.2"},
    {url:"https://example.org"}, {fileName:"1942_hd_release_v1.0.4.lha"}, {urlLinux:"https://example.org/linux"}]) {
    expect(withSaveDefaults("1942",{...src,...change}).fixes).toBeUndefined();
  }
  expect(withSaveDefaults("1942",{...src,fixes:{}}).fixes).toEqual({});
  expect(withSaveDefaults("1942",{...src,fixes:{saves:false}}).fixes?.saves).toBe(false);
  const client = (v:number) => installerRecipeForClient(recipe,
    new Request("https://playbound.club/?installCapabilities=platform-routes-v2&worldPicker="+v));
  expect(client(8).fixes?.saves).toBeUndefined();
  expect(Object.keys(client(9).fixes?.saves || {}).sort()).toEqual(["darwin","linux","win32"]);
  for (const fixes of [null, undefined, {amigaKickstart:"aros" as const}, {amigaKickstart:"1.3" as const}]) {
    const stored = withSaveDefaults("1942",{...src,fixes});
    for (const v of [8,9]) {
      const launcherInstall = installerRecipeForClient(stored,new Request("https://playbound.club/?worldPicker="+v));
      const entry = toLauncherCatalogEntry({slug:"1942", title:"1942", tagline:"", sizeMB:1,
        art:{from:"#000",to:"#fff"}, launcherInstall});
      expect(entry.fixes?.amigaKickstart).toBe(fixes === null ? "aros" : fixes?.amigaKickstart ?? "1.3");
    }
  }
});
