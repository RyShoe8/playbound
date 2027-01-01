import { test } from "node:test";
import assert from "node:assert/strict";
import { clientEndpoint, forwardDatagram, receiveDatagrams } from "./tools/catalog-datagrams.mjs";
import { verifyRemote, vrilPort } from "./tools/catalog-remote-client.mjs";

test("preserve UDP message boundaries across partial and batched SSH reads", () => {
  const packets = [Buffer.from([0, 255, 10]), Buffer.from([1]), Buffer.alloc(65507, 9)];
  const writes = [];
  for (const packet of packets) {
    assert.ok(forwardDatagram({ write: data => writes.push(data) }, packet));
  }
  const stream = Buffer.concat(writes);
  for (const cut of [0, 1, 2, 3, 5, 6, 8, stream.length - 1]) {
    const result = [];
    const input = receiveDatagrams(data => result.push(data), assert.fail);
    input(stream.subarray(0, cut));
    input(stream.subarray(cut));
    assert.deepEqual(result, packets);
  }
});

test("malformed lengths fail once and stop forwarding", () => {
  for (const size of [0, 65508, 65535]) {
    let errors = 0;
    const input = receiveDatagrams(assert.fail, () => errors++);
    const header = Buffer.alloc(2);
    header.writeUInt16BE(size);
    input(header);
    input(Buffer.from([0, 1, 42]));
    assert.equal(errors, 1);
  }
});

test("do not buffer unbounded datagrams when backpressured", () => {
  const output = { write: assert.fail };
  for (const n of [0, 65508]) assert.equal(forwardDatagram(output, Buffer.alloc(n)), false);
  assert.equal(forwardDatagram({ ...output, writableNeedDrain: true }, Buffer.from("x")), false);
});

test("remote smoke rejects arbitrary games before opening a socket", async () => {
  assert.throws(() => clientEndpoint("unknown"), /Unsupported/);
  await assert.rejects(verifyRemote("unknown", {}), /Unsupported|AssertionError/);
  for (const slug of ["dystopia", "zombie-panic-source", "pirates-vikings-and-knights-ii", "pre-fortress-2"]) {
    assert.deepEqual(clientEndpoint(slug), { address: "127.0.0.2", port: 39632 });
  }
  for (const slug of ["cs2d", "soldat", "nazi-zombies-portable", "sven-co-op", "srb2"]) {
    assert.deepEqual(clientEndpoint(slug), { address: "127.0.0.1", port: 39631 });
  }
});

test("Vril accepts only the room process's unique client socket", () => {
  const accept = Buffer.from("800000098101a00000", "hex");
  const row = "0: 0100007F:A001 00000000:0000 07 0 0 0 1001 0 712";
  const read = {
    readFileSync: () => "header\n" + row,
    readdirSync: dir => dir === "/proc/125/fd" ? ["3"] : [],
    readlinkSync: () => "socket:[712]",
  };
  assert.equal(vrilPort(accept, 125, read), 40961);
  assert.equal(vrilPort(accept.subarray(0, 8), 125, read), null);
  assert.equal(vrilPort(Buffer.alloc(9), 125, read), null);
  assert.throws(() => vrilPort(accept, 126, read), /belong/);
  assert.throws(() => vrilPort(accept, 125, { ...read, readFileSync: () => "header\n" + row + "\n" + row }), /Ambiguous/);
  assert.throws(() => vrilPort(accept, 125, { ...read, readFileSync: () => "header" }), /missing/);
  for (const port of [0, 22, 65536]) {
    accept.writeUInt32LE(port, 5);
    assert.throws(() => vrilPort(accept, 125, read));
  }
});
