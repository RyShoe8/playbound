"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { primary, choose } = require("./editionPreference");
const { pathToFileURL } = require("node:url");
const path = require("node:path");

test("an installed build stays selected after another install, without changing explicit targets", () => {
  const base = {editionSlug:"official", exe:"original"};
  const alt = {editionSlug:"alternate", exe:"modern"};
  const before = {editions:{official:base, alternate:alt}, other:true};
  const updated = choose(before,"official", e=>e.exe);
  assert.equal(updated.other,true);
  assert.equal(before.preferredEditionSlug,undefined);
  assert.equal(primary([alt,base],updated.preferredEditionSlug),base);
  assert.equal(primary([alt],updated.preferredEditionSlug),alt);
  assert.equal(updated.editions.alternate,alt);
  assert.throws(()=>choose(before,"unknown",()=>true));
  assert.throws(()=>choose(before,"official",()=>false));
  assert.throws(()=>choose(before,"constructor",()=>true));
  assert.throws(()=>choose({editions:{alternate:{...alt,pending:true}}},"alternate",()=>true));
});

test("device and website share choices, scoped to game, edition and OS with no stale fallback", async () => {
  const {editionChoices} = await import(pathToFileURL(path.resolve(__dirname,"../../platform/public/library-owned/editionChoices.mjs")));
  const spec = {base:"classic", platforms:["windows"], label:"Modern", detail:"Larger menus"};
  const base = {slug:"classic",gameSlug:"game"};
  const alternate = {slug:"modern",gameSlug:"game",installConfig:{playbound_installer:{fixes:{editionChoice:spec}}}};
  const rows = [base,alternate];
  assert.equal(editionChoices(rows,"classic")[0].target,"modern");
  assert.equal(editionChoices(rows,"modern","windows")[0].target,"classic");
  assert.deepEqual(editionChoices(rows,"modern","macos"),[]);
  assert.deepEqual(editionChoices(rows,"multiplayer"),[]);
  assert.deepEqual(editionChoices([{...base,gameSlug:"other"},alternate],"modern"),[]);
  assert.deepEqual(editionChoices([base],"classic"),[]);
  assert.deepEqual(editionChoices([],"classic"),[]);
  assert.deepEqual(editionChoices([base,{...alternate,installConfig:{}}],"classic"),[]);
  assert.deepEqual(editionChoices([base,{...alternate,status:"archived"}],"classic"),[]);
  const launcher = rows.map(({slug,...rest})=>({...rest,editionSlug:slug}));
  assert.deepEqual(editionChoices(launcher,"classic"),editionChoices(rows,"classic"));
});
