import { test } from "node:test";
import assert from "node:assert/strict";
import dgram from "node:dgram";
import { once } from "node:events";
import { parseSwatStatus, querySwat, checkSwatRoom } from "./tools/swat-private-smoke.mjs";

const port = 10480;
const header = "\\gamevariant\\SWAT 4\\gamever\\1.1\\gametype\\VIP Escort\\mapname\\Fairfax Residence\\hostport\\10480";
const counts = "\\numplayers\\2\\maxplayers\\16";
const status = { version: "1.1", mode: "VIP Escort", map: "Fairfax Residence", players: 2, slots: 16 };
const buf = x => Buffer.from(x, "latin1");
const first = buf(header + "\\queryid\\1");
const last = buf(counts + "\\player_0\\Private\\queryid\\2\\final\\");
const single = (body = header + counts) => buf(body + "\\final\\\\queryid\\1.1");

test("SWAT 4 reports only room fields from single or shuffled multipart status", () => {
  for (const packets of [[single()], [last, first], [first, first, last]])
    assert.deepEqual(parseSwatStatus(packets, port), status);
  assert.equal(parseSwatStatus([single(header + "\\numplayers\\0\\maxplayers\\8")], port).players, 0);
});

test("AdminMod can split keys and values over multiple packets", () => {
  const part = (id, body) => buf("\\statusresponse\\" + id + body + "\\eof\\");
  const a = part(0, header + "\\numplayers");
  const b = part(1, "\\2\\maxplayers\\16\\queryid\\AMv1\\final\\");
  assert.deepEqual(parseSwatStatus([b, a], port), status);
  assert.equal(parseSwatStatus([b, first], port), null);
});

test("partial, conflicting, extraneous and oversized packets cannot imply availability", () => {
  for (const packets of [
    [], [first], [last], [first, buf(header + "\\queryid\\2")],
    [first, buf("\\hostport\\1234\\queryid\\1"), last], [first, last, buf("\\queryid\\3")],
    [first, last, buf("\\queryid\\3\\final\\")], [Buffer.alloc(2049), single()], Array(33).fill(single()),
    [buf(header + counts + "\\queryid\\0\\final\\")], [single(header + counts + "\\numplayers\\0")],
    [single(header)], [single(counts)], [single(header + "\\numplayers\\0\\maxplayers\\0")],
  ]) assert.equal(parseSwatStatus(packets, port), null);
});

test("wrong game, port, ambiguous counters and invalid room sizes cannot pass", () => {
  assert.equal(parseSwatStatus([single()], port + 1), null);
  for (const body of [
    header.replace("SWAT 4", "other") + counts, header.replace("1.1", "9.0") + counts,
    ...["-1","", "2e0", "17", "2 players"].map(x => header + "\\numplayers\\" + x + "\\maxplayers\\16"),
  ]) assert.equal(parseSwatStatus([single(body)], port), null);
});

async function fixture(t, reply) {
  const server = dgram.createSocket("udp4");
  t.after(() => server.close());
  let requests = 0;
  server.on("message", (request, remote) => {
    assert.equal(request.toString(), "\\status\\");
    for (const bytes of reply(requests++)) server.send(bytes, remote.port, remote.address);
  });
  server.bind(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

test("loopback checks require two readings of the same room", async t => {
  const query = await fixture(t, () => [last, first]);
  assert.deepEqual(await checkSwatRoom(port, query, 16, 2, status.mode), { ...status, readings: 2 });
  await assert.rejects(checkSwatRoom(port, query, 12, 2, status.mode), /did not match/);
  await assert.rejects(checkSwatRoom(port, query, 16, 2, "CO-OP"), /did not match/);
  await assert.rejects(checkSwatRoom(port, query, 16, 0, status.mode), /did not match/);
});

test("reject a new map on the second poll and a non-target build", async t => {
  const query = await fixture(t, n => [single(n === 0 ? header + counts :
    n === 1 ? header.replace("Fairfax Residence", "Red Library Offices") + counts :
    header.replace("1.1", "1.0") + counts)]);
  await assert.rejects(checkSwatRoom(port, query, 16, 2, status.mode), /Map changed/);
  await assert.rejects(checkSwatRoom(port, query, 16, 2, status.mode), /did not match/);
});

test("an incomplete response times out as unknown, invalid ports do not send", async t => {
  const query = await fixture(t, () => [first]);
  assert.equal(await querySwat(port, query, 80), null);
  for (const bad of [port, 0, -1, "80", 65536]) assert.throws(() => querySwat(port, bad), /ports/);
});
