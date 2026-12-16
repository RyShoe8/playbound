import assert from "node:assert/strict";
import { test } from "node:test";
import { valheimLogOccupancy } from "./valheimReadiness.js";

test("Valheim uses a recent native summary only until the next connection change", () => {
  const now = new Date(2026, 11, 14, 12, 0, 30).getTime();
  const stamp = "12/14/2026 12:00:00: ";
  const summary = stamp + " Connections 2 ZDOS:170678  sent:0 recv:0";
  const read = (...lines) => valheimLogOccupancy(lines, now);
  assert.deepEqual(read(summary), { players: 2, maxPlayers: null, bots: 0 });
  assert.equal(read(summary.replace("Connections 2", "Connections 0")).players, 0);
  assert.equal(read(stamp + "Chat: " + summary), null);
  assert.equal(read(summary, stamp + "Got connection SteamID 100"), null);
  assert.equal(read(summary, stamp + "Closing socket 100"), null);
  assert.equal(valheimLogOccupancy([summary], now + 60000), null);
  assert.equal(valheimLogOccupancy([summary], now - 60000), null);
  assert.equal(valheimLogOccupancy([summary], now, now - 2000), null);
});

test("only a matching private Valheim room reads its own private join password", {skip:process.platform!=="linux"}, async t => {
  const {valheimJoinPassword} = await import("./valheimReadiness.js");
  const {privateRoomScope} = await import("./privateRoomScope.js");
  const fs = await import("node:fs/promises");
  const home = await fs.mkdtemp("/tmp/pb-valheim-");
  t.after(()=>fs.rm(home,{recursive:true,force:true}));
  const id = "e".repeat(24);
  const room = {gameSlug:"valheim",communityServerId:id,customerOwned:true};
  const scope = game => privateRoomScope({PLAYBOUND_PRIVATE_ROOM_ID:id, PLAYBOUND_PRIVATE_ROOM_GAME:game,
    GAME_HOST_BIND_ADDRESS:"127.0.0.1", GAME_HOST_PUBLIC_IP:"127.0.0.1"});
  const route = "/managed/"+id+"/join-password";
  assert.equal(scope("valheim").route("GET",route),true);
  assert.equal(scope("valheim").route("GET",route.replace(id,"f".repeat(24))),false);
  assert.equal(scope("rust").route("GET",route),false);
  const dir = home+"/valheim-servers/pb-"+id;
  await fs.mkdir(dir,{recursive:true});
  const file = dir+"/join-password";
  const read = () => valheimJoinPassword(room,id,home);
  const password = "b".repeat(32);
  await fs.writeFile(file,password,{mode:0o600});
  assert.equal(await read(),password);
  assert.equal(await valheimJoinPassword({...room,customerOwned:false},id,home),null);
  await fs.chmod(file,0o644);
  assert.equal(await read(),null);
  await fs.chmod(file,0o600);
  await fs.rename(file,file+".other");
  await fs.symlink(file+".other",file);
  assert.equal(await read(),null);
});
