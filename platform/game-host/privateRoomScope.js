/** Private one-room agent. A per-instance credential is never fleet authority. */
const supported = new Set(["minecraft-java","minecraft-bedrock","7-days-to-die","ark-survival-evolved",
  "project-zomboid","rust","valheim","satisfactory","enshrouded","palworld","counter-strike-2"]);

export function needsPrivateAgent(game) {
  return supported.has(game) && game !== "counter-strike-2";
}

export function privateRoomScope(env) {
  const id = env.PLAYBOUND_PRIVATE_ROOM_ID;
  const game = env.PLAYBOUND_PRIVATE_ROOM_GAME;
  if (id === undefined && game === undefined) return null;
  if (!/^[a-f0-9]{24}$/.test(id || "") || !supported.has(game) ||
      env.GAME_HOST_BIND_ADDRESS !== "127.0.0.1" || env.GAME_HOST_PUBLIC_IP !== "127.0.0.1") {
    throw new Error("Invalid private room assignment");
  }
  // The panel sends the public edition slug alongside the resolved runtime.
  // A legacy private agent may have saved only the runtime name.
  const edition = game === "minecraft-java" ? "java" : game === "minecraft-bedrock" ? "bedrock" : null;
  const matchesEdition = value => value == null || value === "" || value === edition;
  const matchesIdentity = value => value == null || value === game + "-unix-v1";
  return {
    route(method, pathname, activeRoomId) {
      if (game === "counter-strike-2" && method === "POST" && activeRoomId &&
          pathname === "/rooms/" + activeRoomId + "/rcon") return true;
      if (pathname === "/managed") return method === "GET" || method === "POST";
      const room = "/managed/" + id;
      if (method === "DELETE") return pathname === room;
      if (method === "GET") return (game === "valheim" && pathname === room + "/join-password") || pathname === room + "/players" || pathname === room + "/logs";
      return method === "POST" && pathname === room + "/world-backups";
    },
    matchesWorld(serverId, gameSlug) {
      return serverId === id && gameSlug === game;
    },
    start(body) {
      return body?.communityServerId === id && body.gameSlug === game && body.customerOwned === true &&
        matchesIdentity(body.identityProfile) && matchesEdition(body.editionSlug) && !body.mod;
    },
    checkState(parties, managed, jobs) {
      if (parties.length || managed.length > 1 || managed.some(r =>
        r.communityServerId !== id || r.gameSlug !== game || r.customerOwned !== true ||
        !matchesIdentity(r.identityProfile) || r.mod || !matchesEdition(r.editionSlug)) || [...jobs.keys()].some(key => key !== id)) {
        throw new Error("Private room state belongs to another assignment");
      }
    },
    id, game,
  };
}
