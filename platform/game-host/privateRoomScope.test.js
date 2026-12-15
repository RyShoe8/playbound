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

test("only the active CS2 room accepts console commands", () => {
  const room = privateRoomScope({...env, PLAYBOUND_PRIVATE_ROOM_GAME:"counter-strike-2"});
  const url = "/rooms/active/rcon";
  assert.ok(room.route("POST", url, "active"));
  assert.equal(room.route("POST", url), false);
  assert.equal(room.route("POST", url, "other"), false);
  assert.equal(room.route("GET", url, "active"), false);
  assert.equal(privateRoomScope(env).route("POST", url, "active"), false);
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
