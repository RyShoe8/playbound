import { test } from "node:test";
import assert from "node:assert/strict";
import { partyPulseClient, publicIPv4 } from "./partyPulse.mjs";
import { clientConnectArgs, applyConnectTemplates } from "../services/connectArgs.js";

test("ET Legacy uses the party's shared server and existing connection syntax", () => {
  const args = clientConnectArgs("wolfenstein-enemy-territory", "et-legacy");
  assert.deepEqual(applyConnectTemplates(args, {host:"8.8.4.4",port:27960}, "et-legacy"),
    ["+connect", "8.8.4.4:27960"]);
});

function fixture() {
  const party = {
    id: "p", leaderId: "a", status: "ready", hostMode: "public", selection: "v", pulseAvailable: true,
    members: ["a","b"].map(userId => ({ userId, joinedAt: "now" })),
  };
  const candidates = [{ id:"one", host:"8.8.8.8", port:1234 }, { id:"two", host:"10.0.0.1", port:1234 }];
  const pulse = { id:"r", selection: "v", candidates, remaining: 50 };
  const reports = [], probes = [];
  const api = {
    experience: async name => name === "pulse-enabled",
    pulsePings: async rows => {
      probes.push(rows);
      return [{id:"one",ms:45,host:"private"}, {id:"two",ms:3}, {id:"other",ms:30}];
    },
    partyPulse: async (id, body) => {
      reports.push({id, ...body});
      return body.action === "start" ? {pulse} : {ok:true};
    },
  };
  return {party, pulse, reports, probes, api, client: user => partyPulseClient(api, () => party, () => user)};
}

test("only canonical public IPv4 can enter the party ping batch", () => {
  for (const host of ["0.0.0.0","012.3.4.5","169.254.1.1","127.0.0.1","100.64.0.1","10.0.0.1",
    "172.31.1.1","192.168.1.1","198.18.1.1","203.0.113.2","224.1.1.1","1.1.1.256","localhost","::1"]) {
    assert.equal(publicIPv4(host), false, host);
  }
  assert.equal(publicIPv4("1.1.1.1"), true);
});

test("members vote once per stamp, by ID only, ignoring unsolicited and private endpoints", async () => {
  const {client, pulse, probes, reports} = fixture();
  pulse.remaining = 500;
  const member = client("b");
  await Promise.all([member.respond(pulse), member.respond(pulse), client("a").respond(pulse)]);
  assert.deepEqual(probes, [[pulse.candidates[0]]]);
  assert.deepEqual(reports, [{id:"r",action:"report",summary:[{id:"one",ms:45}]}]);
});

test("host asks for one lock, including the host summary, with no competing pick", async () => {
  const {client, reports} = fixture();
  const host = client("a");
  await Promise.all([host.prepare(),host.choose(),host.choose()]);
  assert.deepEqual(reports, [
    {id:"p",action:"start",selection:"v",roster:["a/now","b/now"]},
    {id:"r",action:"finish",summary:[{id:"one",ms:45}]},
  ]);
});

test("Ready prewarms without locking and a roster change discards the result", async () => {
  const {client, party, reports} = fixture();
  const host = client("a");
  await host.prepare();
  assert.deepEqual(reports.map(r => r.action), ["start"]);
  party.members.push({userId:"c",joinedAt:"later"});
  await host.choose();
  assert.deepEqual(reports.map(r => r.action), ["start","start","finish"]);
  assert.equal(reports[1].roster.length, 3);
});

test("a longer party window cannot extend the per-device limit", async () => {
  const {client, pulse, api} = fixture();
  pulse.remaining = 2400;
  let budget;
  api.pulsePings = async (_,ms) => {budget = ms; return [];};
  await client("b").respond(pulse);
  assert.equal(budget, 1200);
});

test("off, incompatible, stale and unavailable clients never submit", async () => {
  for (const setup of [
    f => { f.api.experience = async () => false; },
    f => { delete f.api.pulsePings; },
    f => { f.party.publicServer = {host:"explicit"}; },
    f => { f.party.status = "playing"; },
    f => { f.pulse.selection = "old"; },
    f => { f.api.pulsePings = async () => { f.party.selection = "changed"; return [{id:"one",ms:1}]; }; },
    f => { f.api.pulsePings = async () => { throw new Error("unreachable"); }; },
  ]) {
    const f = fixture();
    f.pulse.remaining = 500;
    setup(f);
    await f.client("b").respond(f.pulse);
    assert.equal(f.reports.length, 0);
  }
});

test("a late member forwards the remaining ICMP budget, leaving time for the report", async () => {
  const {client, pulse, api, reports} = fixture();
  pulse.remaining = 320;
  let budget;
  api.pulsePings = async (rows, ms) => {
    budget = ms;
    return [{id:rows[0].id,ms:55}];
  };
  await client("b").respond(pulse);
  assert.ok(budget > 0 && budget <= 220);
  assert.equal(reports.length, 1);
});

test("no shared round means no ICMP requests or waiting on the host", async () => {
  const {client, api, probes} = fixture();
  api.partyPulse = async () => ({ok:false});
  await client("a").choose();
  assert.deepEqual(probes, []);
});

test("a manual click during probing wins and a hung bridge has a deadline", async () => {
  const {client, api, reports} = fixture();
  const host = client("a");
  api.pulsePings = () => {host.cancel(); return new Promise(()=>{});};
  await host.choose();
  assert.deepEqual(reports.map(r => r.action), ["start"]);
});
