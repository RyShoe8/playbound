"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createPulse, publicHost, parsePingMs, pickMeasured } = require("./pulse");
const { parseDeepLink } = require("./deepLinks").createDeepLinks("playbound");

// These are inert fixtures. Every test injects a fake timing function.
const servers = [1,2,3,4].map(n => ({
  id: String(n), host: "8.8.4." + n, port: 27960, name: "Test " + n,
  players: 6, maxPlayers: 8, mod: "ra", latencyMs: 36,
}));
const response = { server: servers[0], candidates: servers, joinUrl: "old", canDirectJoin: true };
const setup = opts => createPulse({ enabled: () => true, network: () => "one", ...opts });

test("Steam-managed Linux joins preserve the game endpoint and reject extra flags", () => {
  const {linuxSteamJoin} = require("./main/steam");
  const endpoint = {host:"8.8.4.4",port:27015};
  const args = ["-applaunch","304930","+connect","8.8.4.4:27015"];
  const join = (over,dir) => linuxSteamJoin("304930","unturned","official",{...endpoint,...over},dir);
  assert.deepEqual(join({}),{file:"steam",args});
  assert.deepEqual(join({}, "/com.valvesoftware.Steam/data/Steam"),{file:"flatpak",args:["run","com.valvesoftware.Steam",...args]});
  assert.equal(join({host:"example.org +quit"}),null);
  assert.equal(join({port:65536}),null);
  assert.equal(linuxSteamJoin("1","openra","official",endpoint),null);
  assert.equal(linuxSteamJoin("1","terraria","official",endpoint),null);
});

test("only a public automatic pick can be reconsidered, explicit joins stay explicit", () => {
  const url = "playbound://join/openra?host=server.example&port=1234&gameMod=ra&edition=official";
  assert.equal(parseDeepLink(url).autoPick, undefined);
  const auto = parseDeepLink(url + "&autoPick=1");
  assert.equal(auto.autoPick, true);
  assert.equal(auto.editionSlug, "official");
  assert.equal(auto.gameMod, "ra");
  const handoff = parseDeepLink("playbound://join/openra?autoPick=1&edition=combined-arms");
  assert.equal(handoff.autoPick, true);
  assert.equal(handoff.editionSlug, "combined-arms");
  assert.ok(!handoff.host && !handoff.port);
});

test("reads host ping on Windows and Unix, never interprets timeout as zero", () => {
  assert.equal(parsePingMs("Reply from 8.8.4.1: bytes=32 time<1ms TTL=55"), 1);
  assert.equal(parsePingMs("64 bytes from host: icmp_seq=0 ttl=50 time=42.7 ms"), 43);
  assert.equal(parsePingMs("temps=22,8 ms"), 23);
  assert.equal(parsePingMs("Request timed out."), null);
});

test("never pass raw names, alternate address syntax or nonpublic networks to ping", () => {
  for (const host of ["example.org","::1","10.2.3.4","localhost","127.0.0.1","192.168.1.1",
    "172.18.0.1","100.64.0.1","169.254.169.254","224.0.0.3","255.255.255.255",
    "198.18.0.1","203.0.113.1","-n 5","010.2.3.4","0.0.0.0"]) assert.equal(publicHost(host), false, host);
});

test("only one public address can represent a directory hostname", async () => {
  const pings = [];
  const rows = servers.map((s,i) => ({ ...s, host: "room"+i+".games.org" }));
  const pulse = setup({
    resolve: async host => [["8.8.8.8"], ["127.0.0.1"], ["8.8.8.8","10.0.0.1"], []][Number(host[4])],
    ping: async ip => { pings.push(ip); return 22; },
  });
  const selected = await pulse.select({ candidates:rows, canDirectJoin:true });
  assert.equal(selected.server.host, rows[0].host);
  assert.deepEqual(pings, ["8.8.8.8"]);
});

test("real host delay can override geography, without carrying the other room's URL", async () => {
  const pulse = setup({ ping: async host => host.endsWith(".2") ? 19 : 75 });
  const result = await pulse.select(response);
  assert.deepEqual(result.server, { ...servers[1], latencyMs: 19, latencySource: "host" });
  assert.equal(result.joinUrl, undefined);
  assert.equal(result.candidates, undefined);
});

test("busy servers win near ties, full or invalid rooms never win", () => {
  const candidates = [{ ...servers[0], players: 8 }, servers[1], { ...servers[2], players: 1 }, servers[3]];
  const hits = [1, 32, 8, 28].map((ms,i) => ({ id: servers[i].id, ms }));
  assert.equal(pickMeasured(candidates,hits).id, "2");
  assert.equal(pickMeasured(servers, [{ id: "1", ms: 101 }]), null);
});

test("a failed measurement uses the existing fallback, an actual slow result is respected", async () => {
  const missing = setup({ ping: async () => { throw Error("No system ping"); } });
  assert.equal((await missing.select(response)).server, servers[0]);
  const slow = setup({ ping: async () => 123 });
  assert.equal((await slow.select(response)).server, null);
  const previous = { server: servers[0] };
  assert.equal(await missing.select(previous), previous);
});

test("concurrent requests share checks, expire after 30s, and invalidate on connection changes", async () => {
  let now = 1, network = "wifi", calls = 0;
  const pulse = setup({ now: () => now, network: () => network, ping: async () => { calls++; return 29; } });
  await Promise.all([pulse.select(response),pulse.select(response)]);
  assert.equal(calls, 4);
  await pulse.select(response);
  assert.equal(calls, 4);
  now += 30001;
  await pulse.select(response);
  assert.equal(calls, 8);
  network = "wired";
  await pulse.select(response);
  assert.equal(calls, 12);
});

test("preference and size guards suppress work", async () => {
  let enabled = false, calls = 0;
  const pulse = setup({ enabled: () => enabled, ping: async () => { calls++; return 18; } });
  assert.equal((await pulse.select(response)).server, servers[0]);
  enabled = true;
  await pulse.select({ ...response, candidates: [...servers,servers[0]] });
  assert.equal(calls, 0);
});

test("each party check needs a matching unexpired server-issued destination", async () => {
  let now = 0, calls = 0;
  const pulse = setup({ now: () => now, ping: async () => { calls++; return 22; } });
  const round = { pulse: { candidates: servers, remaining: 1200 } };
  assert.deepEqual(await pulse.partyPings(servers), []);
  assert.equal(pulse.rememberRound(round), round);
  assert.deepEqual(await pulse.partyPings([{ ...servers[0], host: servers[1].host }]), []);
  assert.deepEqual(await pulse.partyPings([servers[0]]), [{id:"1",ms:22}]);
  assert.deepEqual(await pulse.partyPings([servers[0]]), []);
  now = 1201;
  assert.deepEqual(await pulse.partyPings(servers), []);
  assert.equal(calls, 1);
});
