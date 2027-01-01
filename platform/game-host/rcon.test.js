import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { once } from "node:events";
import { parseArgonneRoom } from "./tools/argonne-room.mjs";
import { sendRoomRcon, sendSourceRcon } from "./rcon.js";

const room = { gameSlug:"openarena",rcon:"quake3",port:27980,rconPassword:"fixture-only" };
test("silent OpenArena bot assignment is verified without replaying the write", async () => {
  const commands = [];
  const udp = async ({command}) => {
    commands.push(command);
    if (commands.length === 1) throw Error("rcon timed out");
    return '"bot_minplayers" is:"0^7", the default\n';
  };
  assert.equal(await sendRoomRcon(room,'set bot_minplayers "0"',{udp}),"bot_minplayers verified: 0");
  assert.deepEqual(commands,['set bot_minplayers "0"',"bot_minplayers"]);
});

test("lost or wrong readback cannot confirm a bot change", async () => {
  for (const response of ['"bot_minplayers" is:"2^7"','Bad rconpassword.','']) {
    let count=0;
    await assert.rejects(sendRoomRcon(room,'set bot_minplayers "0"',{udp:async()=>{
      if (++count===1) throw Error("rcon timed out");
      return response;
    }}),/did not confirm/);
    assert.equal(count,2);
  }
});

test("other commands, engines and authentication failures are not retried", async () => {
  for (const [target,command,message] of [[room,"map oa_dm2","rcon timed out"],
    [{...room,gameSlug:"xonotic"},'set bot_minplayers "0"',"rcon timed out"],
    [room,'set bot_minplayers "0"',"Bad rconpassword"],
    [room,'set bot_minplayers "0"; quit',"rcon timed out"]]) {
    let count=0;
    await assert.rejects(sendRoomRcon(target,command,{udp:async()=>{count++;throw Error(message);}}));
    assert.equal(count,1);
  }
});

test("a timeout just after start is reported as still loading, later ones are real failures", async () => {
  const { rconStillLoading, RCON_STARTUP_GRACE_MS } = await import("./rcon.js");
  const room = { createdAt: 1_000_000 };
  assert.equal(rconStillLoading(room, new Error("rcon timed out"), 1_000_000 + 14_000), true);
  assert.equal(rconStillLoading(room, new Error("rcon timed out"), 1_000_000 + RCON_STARTUP_GRACE_MS + 1), false);
  assert.equal(rconStillLoading(room, new Error("Bad password"), 1_000_000 + 1_000), false);
  assert.equal(rconStillLoading({ processStartedAt: 5, createdAt: 1 }, new Error("connect ECONNREFUSED"), 10), true);
  assert.equal(rconStillLoading({}, new Error("rcon timed out")), false);
});

test("Argonne needs a live roster and one matching session capacity", () => {
  const status = "Local Address: 0.0.0.0:28670\nMap: Argonne [Argonne]\n" +
    "Game Mode: Advance and Secure [BP_HDGame_AdvanceAndSecure_C]\n2 Human Players, 1 Bots, 0 Spectators\n";
  const limit = "0) HDGameSession /Michael/Maps/Argonne/GameplayLayers/Argonne.Argonne:PersistentLevel.HDGameSession_2147482513.MaxPlayers = 6\n";
  assert.deepEqual(parseArgonneRoom(status, limit), {players:2, bots:1, maxPlayers:6});
  assert.deepEqual(parseArgonneRoom(status.replace("2 Human", "0 Human"), limit.replace("= 6","= 10")),
    {players:0, bots:1, maxPlayers:10});
  for (const bad of ["", status + status, status.replace("28670","28671"),
    status.replace("Argonne", "TestMap"), status.replace("2 Human", "6 Human"),
    status.replace("0 Spectators","1 Spectators")]) assert.equal(parseArgonneRoom(bad, limit), null);
  for (const bad of ["",limit + limit, limit.replace("Argonne","TestMap"), limit.replace("= 6","= 0")])
    assert.equal(parseArgonneRoom(status, bad), null);
});

test("required Source status waits through first-tick latency and rejects silence", async t => {
  function response(id, type, body = "") {
    const bytes = Buffer.alloc(14 + body.length);
    bytes.writeInt32LE(bytes.length - 4);
    bytes.writeInt32LE(id,4);
    bytes.writeInt32LE(type,8);
    bytes.write(body,12);
    return bytes;
  }
  const listener = net.createServer(socket => {
    socket.on("error", () => {});
    socket.once("data", () => {
      socket.write(response(1,2));
      socket.once("data", () => {
        socket.write(Buffer.concat([response(2,0),response(1,0,"wrong")]));
        const timer = setTimeout(() => socket.write(response(2,0,"ready")), 900);
        socket.once("close", () => clearTimeout(timer));
      });
    });
  });
  listener.listen(0, "127.0.0.1");
  await once(listener,"listening");
  t.after(() => listener.close());
  const request = {port:listener.address().port, password:"staging", command:"status", requireReply:true};
  assert.equal(await sendSourceRcon(request), "ready");
  await assert.rejects(sendSourceRcon({...request, timeoutMs:400}), /timed out/);
});
