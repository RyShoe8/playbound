import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GameServer } from "@/lib/servers/types";
import type { PartyDoc } from "@/lib/models/Party";
import { launchSelection } from "@/lib/playTogether/party/launchSelection";
import { bumpPartyVersion } from "@/lib/realtime/partyVersion";
import { pulseRoster, rankForParty } from "@/lib/playTogether/party/pulse";
import { recheckPulseChoice } from "@/lib/playTogether/party/pulseServers";
import { GET } from "../version/route";
import { POST } from "./route";

const id = "123456789abcdef123456789";
const ctx = { params: Promise.resolve({ id }) };
const cache = new Map<string, unknown>();
const write = vi.fn();
let user: string;
let party: PartyDoc;
let servers: GameServer[];
let unavailable = false;

vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/friendsAuth", () => ({ getFriendsUserId: () => user }));
vi.mock("@/lib/models/Party", () => ({ default: {
  findOne: (q: Record<string, string>) => ({
    lean: async () => party.members.some(m => String(m.userId) === q["members.userId"]) ? party : null,
  }),
  findOneAndUpdate: (...args: unknown[]) => write(...args),
} }));
vi.mock("@/lib/realtime/sharedCache", () => ({
  sharedCacheSet: async (key: string, value: unknown) => cache.set(key, value),
  sharedCacheGet: async (key: string) => cache.get(key) ?? null,
}));
vi.mock("@/lib/servers/registry", () => ({
  listServersForGame: async () => {
    if (unavailable) throw new Error("offline");
    return { supported: true, updatedAt: new Date().toISOString(), servers };
  },
}));
vi.mock("@/lib/playTogether/party/configSync", () => ({
  checkConfigSync: async () => ({
    hostEditionVersion: "release-20250330",
    sync: { hostUserId: party.leaderId, gameSlug: party.gameSlug, editionSlug: party.editionSlug,
      modSlugs: [], members: party.members },
  }),
}));

function room(host: string, overrides: Partial<GameServer> = {}): GameServer {
  return { id: host, name: host, host, port: 27960, players: 6, maxPlayers: 16, bots: 0,
    gameType: null, protected: false, map: null, location: null, ...overrides };
}
beforeEach(() => {
  vi.useFakeTimers();
  cache.clear();
  unavailable = false;
  user = "host";
  party = {
    _id: id, leaderId: user, gameSlug: "openarena", editionSlug: "official",
    members: ["host","guest","old"].map(userId => ({userId, ready:true, joinedAt:new Date()})),
    hostMode: "public", status: "ready", modSlugs: [],
  } as unknown as PartyDoc;
  servers = [room("8.8.8.8"), room("1.1.1.1")];
  write.mockReset().mockImplementation((filter, update) => {
    const next = { ...party, ...update.$set };
    return { toObject: () => next };
  });
});
afterEach(() => {vi.useRealTimers();});

async function post(body: unknown) {
  const req = new Request("https://example.invalid", {method:"POST", body:JSON.stringify(body)});
  return (await POST(req, ctx)).json();
}
const start = () => post({action:"start", selection:launchSelection(party), roster:pulseRoster(party)});
const stamp = async () => (await GET(new Request("https://example.invalid"), ctx)).json();

it("chooses one room using the slowest player, preserving ready and counting silent members", async () => {
  servers.push(room("10.0.0.1"), room("8.8.4.4", {players:14}), room("9.9.9.9", {protected:true}));
  const {pulse} = await start();
  expect(pulse.candidates).toHaveLength(2);
  const [a,b] = pulse.candidates;
  user = "stranger";
  expect((await stamp()).pulse).toBeUndefined();
  expect((await post({action:"report",id:pulse.id,summary:[]})).error).toBeTruthy();
  user = "guest";
  expect((await stamp()).pulse).toEqual(pulse);
  const report = {action:"report",id:pulse.id,summary:[{id:a.id,ms:148},{id:b.id,ms:65}]};
  expect(await post(report)).toEqual({ok:true});
  expect((await post({...report, action:"finish"})).error).toBeTruthy();
  vi.advanceTimersByTime(2401);
  expect(await post(report)).toEqual({ok:false});
  expect((await stamp()).pulse).toBeUndefined();
  user = "host";
  const result = await post({action:"finish",id:pulse.id,summary:[{id:a.id,ms:26},{id:b.id,ms:49}]});
  const [guard, update] = write.mock.calls[0];
  expect(guard).toMatchObject({leaderId:user,"publicServer.host":null, members:{$size:3}});
  expect(update.$set.publicServer.host).toBe(b.host);
  expect(update.$set).not.toHaveProperty("members");
  expect(Object.keys(update.$set)).toEqual(["hostMode","lastActivity","publicServer"]);
  expect(result).toEqual({ok:true,selection:launchSelection({...party,...update.$set})});
  expect(JSON.stringify(update)).not.toContain('"ms"');
});

it("rejects stale, swapped, unknown, duplicate and expired summaries", async () => {
  const {pulse} = await start();
  const hit = {id:pulse.candidates[0].id,ms:20};
  const finish = {action:"finish", id:pulse.id, summary:[hit]};
  expect(await post(finish)).toEqual({ok:false});
  vi.advanceTimersByTime(2401);
  for (const summary of [[hit,hit],[{...hit,ms:-1}],[{...hit,id:"other"}],[]]) {
    expect(await post({...finish,summary})).toEqual({ok:false});
  }
  const saved = party;
  for (const patch of [{leaderId:"guest"},{hostMode:"self"},{editionSlug:null},{status:"playing"},
    {publicServer:{host:"1.2.3.4"}},{savedWorldId:"world"},{eventId:"event"},{tournamentMatchId:"match"},
    {members:party.members.slice(0,2)}, {members:party.members.map(m=>({...m,joinedAt:new Date(0)}))}]) {
    party = {...saved,...patch} as PartyDoc;
    expect((await post(finish)).ok).toBeFalsy();
  }
  party = saved;
  vi.advanceTimersByTime(25001);
  expect((await post(finish)).ok).toBe(false);
  expect(write).not.toHaveBeenCalled();
});

it("does not announce a voting window if the shared cache discards writes", async () => {
  const disabled = vi.spyOn(cache, "set").mockReturnValue(cache);
  try {
    expect(await start()).toEqual({ok:false});
    expect(await stamp()).toEqual({v:null});
  } finally { disabled.mockRestore(); }
});

it("keeps the invitation through a 1.5s version poll and a simultaneous Ready update", async () => {
  const {pulse} = await start();
  expect(pulse.remaining).toBe(2400);
  user = "guest";
  bumpPartyVersion(id, true);
  await vi.advanceTimersByTimeAsync(1500);
  expect((await stamp()).pulse).toMatchObject({id:pulse.id,remaining:900});
  vi.advanceTimersByTime(500);
  const summary = [{id:pulse.candidates[0].id,ms:55}];
  expect(await post({action:"report",id:pulse.id,summary})).toEqual({ok:true});
  vi.advanceTimersByTime(10000);
  user = "host";
  expect((await post({action:"finish",id:pulse.id,summary})).ok).toBe(true);
});

it("rechecks the locked room once at launch and only retries for the same roster", async () => {
  const {pulse} = await start();
  const [a,b] = pulse.candidates;
  vi.advanceTimersByTime(2401);
  await post({action:"finish",id:pulse.id,summary:[{id:a.id,ms:22},{id:b.id,ms:33}]});
  party.publicServer = write.mock.calls[0][1].$set.publicServer;
  servers.find(s=>s.host===a.host)!.players = 15;
  expect(await recheckPulseChoice(party)).toMatchObject({publicServer:{host:b.host}});
  party.members.pop();
  expect((await recheckPulseChoice(party))?.error).toBeTruthy();
  unavailable = true;
  expect(await recheckPulseChoice(party)).toBeUndefined();
  party.publicServer = {host:a.host,port:a.port};
  expect(await recheckPulseChoice(party)).toBeUndefined();
});

it("keeps ET Legacy on a live hosted room and ignores the static directory", async () => {
  party.gameSlug = "wolfenstein-enemy-territory";
  party.editionSlug = "et-legacy";
  servers.push(room("8.8.4.4", {sourceType:"playbound_hosted", populationCheckedAt:new Date().toISOString(),
    acceptingPlayers:true, editionSlug:"et-legacy"}));
  const {pulse} = await start();
  expect(pulse.candidates).toEqual([{id:expect.any(String),host:"8.8.4.4",port:27960}]);
  vi.advanceTimersByTime(2401);
  await post({action:"finish",id:pulse.id,summary:[{id:pulse.candidates[0].id,ms:30}]});
  expect(write.mock.calls[0][0].editionSlug).toBe("et-legacy");
  expect(write.mock.calls[0][1].$set).not.toHaveProperty("editionSlug");
});

it("selects a public JK2 room for the full party without changing editions", async () => {
  party.gameSlug = "star-wars-jedi-knight-ii";
  party.editionSlug = "jk2mv";
  const live = { sourceType:"playbound_hosted", populationCheckedAt:new Date().toISOString(),
    acceptingPlayers:true, editionSlug:"jk2mv" } as const;
  servers = [room("8.8.4.4",{...live,editionSlug:"official"}), room("8.8.8.8",{...live,players:14}),
    room("1.1.1.1",{...live,port:28070})];
  const {pulse} = await start();
  expect(pulse.candidates).toEqual([{id:expect.any(String),host:"1.1.1.1",port:28070}]);
  vi.advanceTimersByTime(2401);
  await post({action:"finish",id:pulse.id,summary:[{id:pulse.candidates[0].id,ms:42}]});
  expect(write.mock.calls[0][1].$set.publicServer).toMatchObject({host:"1.1.1.1",port:28070});
});

it("respects the OpenRA mod and installed build", async () => {
  party.gameSlug = "openra";
  servers = ["cnc","ra","ra"].map((mod,i) => room("8.8.8."+(i+1), {mod,acceptingPlayers:true,
    gameVersion:i === 1 ? "release-20190101" : "release-20250330"}));
  expect((await start()).pulse.candidates).toEqual([{id:expect.any(String),host:"8.8.8.3",port:27960}]);
  party.openRaMod = "cnc";
  expect((await start()).ok).toBe(false);
});

it("compares equal coverage for two to eight players and breaks worst-delay ties by median", () => {
  const candidates = ["a","b"].map(id => ({id,host:id,port:90}));
  const row = (a:number,b:number) => [{id:"a",ms:a},{id:"b",ms:b}];
  for(let n=2;n<=8;n++){
    const votes = [row(90,90), ...Array.from({length:n-1},()=>row(60,50))];
    expect(rankForParty(candidates,votes)).toEqual(["b","a"]);
    expect(rankForParty(candidates,[...votes,[{id:"a",ms:33}]])).toEqual(["a"]);
  }
});
