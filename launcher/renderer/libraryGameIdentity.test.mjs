import test from "node:test";
import assert from "node:assert/strict";
import { installedGameOwner } from "../../platform/public/library-owned/gameIdentity.mjs";

test("PlayBound owns the card for a matching import", () => {
  const owner = installedGameOwner([
    {slug:"arma",title:"ARMA: Cold War Assault Remastered"},
    {slug:"locomotion",title:"Chris Sawyer\u2019s Locomotion"},
    {slug:"empire-at-war",title:"Star Wars Empire at War: Gold Pack"},
    {slug:"morrowind",title:"The Elder Scrolls III: Morrowind"},
    {slug:"rimworld",title:"RimWorld",steamAppId:"294100"},
  ]);
  assert.equal(owner("custom-folder-1","ARMA: Cold War Assault Remastered"),"arma");
  assert.equal(owner("custom-gog-1","Chris Sawyer's Locomotion"),"locomotion");
  assert.equal(owner("custom-gog-2","STAR WARS\u2122 Empire at War: Gold Pack"),"empire-at-war");
  assert.equal(owner("custom-gog-3","The Elder Scrolls III: Morrowind GotY"),"morrowind");
  assert.equal(owner("custom-steam-294100",undefined),"rimworld");
});

test("keeps sequels, ambiguous titles, conflicting store IDs and unmatched imports", () => {
  const owner = installedGameOwner([
    {slug:"rct",title:"RollerCoaster Tycoon",steamAppId:"1"},
    {slug:"same-a",title:"Same Title"},{slug:"same-b",title:"Same Title"},
  ]);
  for (const [slug,title] of [["custom-gog-2","RollerCoaster Tycoon 2 Triple Thrill Pack"],
    ["custom-import","Same Title"],["custom-steam-2","RollerCoaster Tycoon"],["other-catalog","RollerCoaster Tycoon"]]) {
    assert.equal(owner(slug,title),slug);
  }
  assert.equal(installedGameOwner([])("custom-steam-1","RollerCoaster Tycoon"),"custom-steam-1");
});

test("launcher keeps the PlayBound executable and attaches imported aliases to its card", async () => {
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const source = readFileSync(new URL("./views/library.js", import.meta.url), "utf8");
  const start = source.indexOf("function catalogListFrom(");
  const end = source.indexOf("function paintLibraryLoading(", start);
  const catalog = {slug:"rimworld",title:"RimWorld",steamAppId:"294100"};
  const installed = [
    {slug:"custom-steam-294100",title:"RimWorld",exe:"/steam/RimWorld",custom:true},
    {...catalog,exe:"/playbound/RimWorld",installedEditions:[{editionSlug:"together",exe:"/playbound/Together"}]},
  ];
  const snapshot = await runInNewContext(source.slice(start,end) + "\nloadLibraryLocalData()", {
    state:{}, CACHE_TTL:{}, cacheInvoke:(_key,_ttl,fn)=>fn(),
    loadOwnedModule:async()=>({view:{installedGameOwner}}),
    window:{playbound:{getCatalog:()=>[catalog],getInstalled:()=>installed,getInstalledMods:()=>[]}},
  });
  assert.equal(snapshot.installed.length,1);
  assert.equal(snapshot.installed[0].exe,"/playbound/RimWorld");
  assert.equal(snapshot.installed[0].installedEditions[0].editionSlug,"together");
  assert.equal(snapshot.installed[0].libraryAliases[0],"custom-steam-294100");
});

