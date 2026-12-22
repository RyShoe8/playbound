import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { managedConfig } from "./managedRooms.js";

test("Red Eclipse and Hypersomnia write bounded targets only on request", async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "pb-bot-fill-"));
  const old = process.env.HOME;
  t.after(() => {
    if (old === undefined) delete process.env.HOME;
    else process.env.HOME = old;
    fs.rmSync(home, { recursive: true, force: true });
  });
  process.env.HOME = home;
  const { recipes } = await import("./recipes.js?bot-config");
  for (const target of [undefined, 0, 6, 99]) {
    const ctx = { managed: true, partyId: "example", settings: { maxPlayers: 12, botFill: target } };
    await recipes.hypersomnia.prepareSpawn(8412, ctx);
    const config = JSON.parse(fs.readFileSync(path.join(home,"hypersomnia/pb-example/user/conf.d/50-playbound.json")));
    await recipes["red-eclipse"].prepareSpawn(28801, ctx);
    const red = fs.readFileSync(path.join(home,"red-eclipse-servers-rooms/pb-example/servinit.cfg"),"utf8");
    if (target === undefined) {
      assert.equal(config.server.bot_quota, undefined);
      assert.doesNotMatch(red,/sv_bot/);
    } else {
      assert.deepEqual(config.server.bot_quota, [Math.min(10, target)]);
      assert.ok(red.includes("sv_botbalance " + Math.min(11, target) + "\n"));
      assert.ok(red.includes("sv_botlimit " + Math.min(11, target) + "\n"));
    }
  }
});

test("isolated UT99, Classified and FoF rooms forward only a bounded integer bot target", () => {
  for (const [slug,port,exe] of [["unreal-tournament",27770,"System/ucc-bin"],["fistful-of-frags",27650,"srcds_linux64"],["tf2-classified",28470,"srcds_linux64"]]) {
    for (const [botFill, expected] of [[undefined,undefined],["3",undefined],[6,6],[99,11],[0,0]]) {
      const ctx = { managed:true, customerOwned:true, identityProfile:slug+"-unix-v1",
        editionSlug:slug==="tf2-classified"?slug:null,settings:{maxPlayers:12,botFill},rconPassword:"x".repeat(24) };
      const config = managedConfig(slug,port,ctx,path.join("/opt/playbound-host/games",slug,exe),[]);
      assert.equal(config.botFill,expected);
    }
  }
});
