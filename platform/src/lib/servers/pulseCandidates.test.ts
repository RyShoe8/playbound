import { describe, expect, it } from "vitest";
import { eligiblePulseServers, pulseShortlist } from "./pulseCandidates";
import { supportsPulseSelection } from "./pulseCoverage";
import type { GameServer, ServerListResult } from "./types";

const now = Date.UTC(2026, 11, 23);
const fresh = new Date(now - 60_000).toISOString();
const stale = new Date(now - 11 * 60_000).toISOString();
function room(over: Partial<GameServer> = {}): GameServer {
  return { id: "one", name: "Lobby", host: "8.8.8.8", port: 27960, players: 6, maxPlayers: 8,
    map: "map", gameType: "ctf", location: null, protected: false, ...over };
}
function list(...servers: GameServer[]): ServerListResult {
  return { servers, supported: true, updatedAt: fresh };
}

describe("PlayBound Pulse public room eligibility", () => {
  it("only opts in known editions and adapters", () => {
    expect(supportsPulseSelection("openra","combined-arms")).toBe(true);
    expect(supportsPulseSelection("openra","unsupported")).toBe(false);
    expect(supportsPulseSelection("wolfenstein-enemy-territory","et-legacy")).toBe(true);
    expect(eligiblePulseServers("unlisted",null,list(room()),now)).toEqual([]);
  });
  it("keeps live people in joinable rooms, deduplicating endpoints", () => {
    const rooms = [room(), room({id:"dup"}), ...[
      {players:0}, {players:null}, {players:8}, {maxPlayers:null}, {protected:true},
      {players:2,bots:2}, {acceptingPlayers:false}, {port:-1}, {host:"bad name"},
      {gameType:"steam-concurrent"}, {editionSlug:"other"},
    ].map((over,i) => room({ id: String(i), host: "8.8.4."+(i+1), ...over }))];
    expect(eligiblePulseServers("openarena",null,list(...rooms),now)).toEqual([room()]);
    expect(eligiblePulseServers("xonotic",null,{...list(room()),updatedAt:stale},now)).toEqual([]);
    expect(eligiblePulseServers("xonotic",null,{...list(room()),error:"offline"},now)).toEqual([]);
  });
  it("ET never treats curated or starting rooms as live", () => {
    const hosted = room({ sourceType:"playbound_hosted", editionSlug:"et-legacy", acceptingPlayers:true,
      populationCheckedAt:fresh });
    const check = (s: GameServer) => eligiblePulseServers("wolfenstein-enemy-territory",null,
      {...list(s), updatedAt:stale, error:"unavailable"},now);
    expect(check(room())).toEqual([]);
    expect(check(hosted)).toEqual([hosted]);
    expect(check({...hosted,acceptingPlayers:false})).toEqual([]);
    expect(check({...hosted,populationCheckedAt:stale})).toEqual([]);
    expect(check({...hosted,populationCheckedAt:undefined})).toEqual([]);
  });
  it("requires the correct OpenRA mod, available lobby and matching known release", () => {
    const valid = room({mod:"ra",players:1,bots:3,gameVersion:"release-20250330",acceptingPlayers:true});
    const select = (s: GameServer, edition?: string) =>
      eligiblePulseServers("openra",edition,list(s),now,"release-20250330");
    expect(select(valid)).toEqual([valid]);
    expect(select({...valid,mod:"cnc"})).toEqual([]);
    expect(select({...valid,acceptingPlayers:false})).toEqual([]);
    expect(select({...valid,gameVersion:"release-20240101"})).toEqual([]);
    expect(select(valid,"combined-arms")).toEqual([]);
    expect(select({...valid,mod:"ca"},"combined-arms")).toHaveLength(1);
  });
  it("bounds the shortlist, keeps the normal choice and allows unknown locations", () => {
    const rows = Array.from({length:7},(_,i) => room({id:String(i),host:"8.8.8."+i}));
    const result = pulseShortlist([room({host:rows[0].host}),...rows],null,"6");
    expect(result).toHaveLength(4);
    expect(result[0]).toMatchObject({id:"6",latencyMs:null});
    expect(new Set(result.map(row=>row.host)).size).toBe(4);
  });
});
