import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { TextDecoder } from "node:util";

// Configure these channels at server startup from the isolated process, never
// from a submitted result. The independent observer must see every roster change.
const sourceGames = new Set(["team-fortress-2", "counter-strike-source"]);
export function trialObserver({gameSlug, closedMatch, scoreSegment, historyPort}) {
  if (typeof closedMatch !== "function") throw Error("Missing host match observer");
  if (sourceGames.has(gameSlug) && scoreSegment) {
    return {closedMatch, async finalScores() {
      const file = await open(scoreSegment, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = await file.stat();
        if (!stat.isFile() || !stat.size || stat.size > 2048) throw Error("Invalid final segment");
        const buffer = Buffer.alloc(stat.size+1);
        const result = await file.read(buffer,0,buffer.length,0);
        const after=await file.stat();
        if (result.bytesRead!==stat.size || after.size!==stat.size || after.mtimeMs!==stat.mtimeMs)
          throw Error("Score segment still changing");
        return new TextDecoder("utf8",{fatal:true}).decode(buffer.subarray(0,stat.size));
      } finally { await file.close(); }
    }};
  }
  if (gameSlug !== "red-eclipse" || !Number.isInteger(historyPort) || historyPort<1024 || historyPort>65535)
    throw Error("Unconfigured match channel");
  return {closedMatch, async matchHistory() {
    const res=await fetch("http://127.0.0.1:"+historyPort+"/matches",{
      redirect:"error",signal:AbortSignal.timeout(4000),cache:"no-store"
    });
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      throw Error("No local match history");
    }
    const chunks=[];
    let bytes=0;
    for await (const chunk of res.body) {
      bytes+=chunk.length;
      if (bytes>4*1024*1024) throw Error("Oversized match history");
      chunks.push(chunk);
    }
    return JSON.parse(new TextDecoder("utf8",{fatal:true}).decode(Buffer.concat(chunks)));
  }};
}

// A private, server-side reader. No inbound URL, player file, or score payload.
// lookup must use the agent's active room table. Observations are made by a
// trusted match observer, outside the game's writable directory.
export function trialCapture(lookup) {
  return async ({id,instance}, attempt) => {
    const room = lookup(id);
    if (!room?.testSpawn || !instance || room.instance !== instance ||
        !attempt || room.attempt !== attempt || room.editionSlug !== "official" ||
        !(sourceGames.has(room.gameSlug) || room.gameSlug === "red-eclipse")) throw Error("Wrong trial room");
    const {gameSlug:game, editionSlug:edition, map, build, observer} = room;
    const end = observer?.closedMatch();
    if (!build || !map || !end?.completed || end.uninterrupted !== true ||
        end.instance !== instance || end.attempt !== attempt || end.build !== build || end.map !== map)
      throw Error("Missing uninterrupted match witness");
    const common = {id,instance,attempt,game,edition,map,build,completed:true,uninterrupted:true,
      started:end.started,ended:end.ended};
    let result;
    if (sourceGames.has(game)) {
      const slots = structuredClone(end.slots);
      // This is a closed three-line segment, not a player's transcript.
      const scores = await observer.finalScores(attempt);
      if (typeof scores !== "string" || Buffer.byteLength(scores)>2048) throw Error("Invalid score segment");
      result = { ...common, slots, scores };
    } else {
      // The room's own history channel must be bound at process startup.
      const history = await observer.matchHistory(attempt);
      if (!Array.isArray(history) || history.length>1000 || Buffer.byteLength(JSON.stringify(history))>4*1024*1024)
        throw Error("Invalid match history");
      result = { ...common, history };
    }
    // A room ID or port may have been reused while the read was in flight.
    if (lookup(id)!==room || room.instance!==instance || room.attempt!==attempt ||
        room.gameSlug!==game || room.editionSlug!==edition ||
        room.observer!==observer || room.map!==map || room.build!==build || !room.testSpawn)
      throw Error("Trial room changed");
    return result;
  };
}
