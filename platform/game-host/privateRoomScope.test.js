import test from "node:test";
import assert from "node:assert/strict";
import { privateRoomScope } from "./privateRoomScope.js";

const id = "a".repeat(24);
const game = "minecraft-java";
const env = { PLAYBOUND_PRIVATE_ROOM_ID: id, PLAYBOUND_PRIVATE_ROOM_GAME: game,
  GAME_HOST_BIND_ADDRESS: "127.0.0.1", GAME_HOST_PUBLIC_IP: "127.0.0.1" };

test("private assignment refuses partial, unknown and externally bound configurations", () => {
  assert.equal(privateRoomScope({}), null);
  for (const field of Object.keys(env)) assert.throws(() => privateRoomScope({...env, [field]:""}));
  assert.throws(() => privateRoomScope({...env, GAME_HOST_BIND_ADDRESS:"0.0.0.0"}));
});

test("private agent has exactly one managed game and cannot reach fleet endpoints", () => {
  const room = privateRoomScope(env);
  const request = { communityServerId:id, gameSlug:game, customerOwned:true };
  assert.ok(room.start(request));
  for (const override of [{communityServerId:"b".repeat(24)}, {gameSlug:"rust"}, {customerOwned:false}, {mod:"other"}])
    assert.equal(room.start({...request, ...override}), false);
  for (const url of ["/updates","/rooms","/mirror","/managed/"+ "b".repeat(24)+"/world-backups","/managed/"+id+"/files"]) {
    for (const method of ["POST","GET","DELETE"]) assert.equal(room.route(method, url), false);
  }
  assert.ok(room.route("POST", "/managed/"+id+"/world-backups"));
  assert.ok(room.route("DELETE", "/managed/"+id));
});

test("backup actions are bound to both the assigned room and its exact game", () => {
  for (const game of ["minecraft-java", "minecraft-bedrock", "rust"]) {
    const scope = privateRoomScope({ ...env, PLAYBOUND_PRIVATE_ROOM_GAME: game });
    assert.equal(scope.matchesWorld(id, game), true);
    assert.equal(scope.matchesWorld("b".repeat(24), game), false);
    for (const other of [undefined, "", [game], "minecraft", "minecraft-java", "minecraft-bedrock", "rust"]) {
      if (other !== game) assert.equal(scope.matchesWorld(id, other), false);
    }
  }
});

test("only the active CS2 room accepts console commands", () => {
  const room = privateRoomScope({...env, PLAYBOUND_PRIVATE_ROOM_GAME:"counter-strike-2"});
  const url = "/rooms/active/rcon";
  assert.ok(room.route("POST", url, "active"));
  assert.equal(room.route("POST", url), false);
  assert.equal(room.route("POST", url, "other"), false);
  assert.equal(room.route("GET", url, "active"), false);
  assert.equal(privateRoomScope(env).route("POST", url, "active"), false);
});

test("panel edition routing survives recovery without crossing Minecraft runtimes", () => {
  for (const edition of ["java", "bedrock"]) {
    const gameSlug = "minecraft-" + edition;
    const room = privateRoomScope({...env, PLAYBOUND_PRIVATE_ROOM_GAME:gameSlug});
    const request = { communityServerId:id, gameSlug, editionSlug:edition, customerOwned:true };
    assert.equal(room.start(request), true);
    room.checkState([], [request], new Map());
    for (const mismatch of [edition === "java" ? "bedrock" : "java", "official", false]) {
      const wrong = {...request, editionSlug:mismatch};
      assert.equal(room.start(wrong), false);
      assert.throws(() => room.checkState([], [wrong], new Map()));
    }
    assert.throws(() => room.checkState([], [{...request,mod:"other"}], new Map()));
  }
});

test("private recovery refuses mixed or reassigned state", () => {
  const room = privateRoomScope(env);
  const saved = {communityServerId:id, gameSlug:game, customerOwned:true};
  room.checkState([], [saved], new Map([[id, {}]]));
  assert.throws(() => room.checkState([{}], [], new Map()));
  assert.throws(() => room.checkState([], [saved,saved], new Map()));
  assert.throws(() => room.checkState([], [{...saved,gameSlug:"rust"}], new Map()));
  assert.throws(() => room.checkState([], [], new Map([["other",{}]])));
});

test("private workers accept the assigned runtime identity only", () => {
  const scope = privateRoomScope({ PLAYBOUND_PRIVATE_ROOM_ID: id, PLAYBOUND_PRIVATE_ROOM_GAME: "valheim",
    GAME_HOST_BIND_ADDRESS: "127.0.0.1", GAME_HOST_PUBLIC_IP: "127.0.0.1" });
  const request = {communityServerId:id, gameSlug:"valheim", customerOwned:true, identityProfile:"valheim-unix-v1"};
  assert.ok(scope.start(request));
  assert.ok(!scope.start({...request, identityProfile:"rust-unix-v1"}));
  scope.checkState([], [request], new Map());
  assert.throws(() => scope.checkState([], [{...request, identityProfile:"rust-unix-v1"}], new Map()));
});
