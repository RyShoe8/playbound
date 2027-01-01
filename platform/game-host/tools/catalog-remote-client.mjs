// One private, framed UDP stream over an existing operator SSH session.
// No listeners outside loopback. The agent supplies the actual allocated
// game port. Never forward administrative TCP, query ranges or master traffic.
import { clientEndpoint, forwardDatagram, receiveDatagrams } from "./catalog-datagrams.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import dgram from "node:dgram";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { catalogTrialsEnabled, isolatedNetwork } from "../catalogTrials.js";

// Vril uses a new UDP socket per client (net_dgrm.c, CCREP_ACCEPT).
// Accept the game's handoff only in this isolated namespace, with a
// single owner matching the already verified managed process.
export function vrilPort(reply, pid, read = fs) {
  if (reply.length !== 9 || reply.readUInt32BE() !== 0x80000009 || reply[4] !== 0x81) return null;
  const port = reply.readUInt32LE(5);
  assert.ok(Number.isSafeInteger(pid) && pid > 1 && port >= 1024 && port <= 65535);
  const rows = read.readFileSync("/proc/net/udp", "utf8").trim().split("\n").slice(1)
    .map(line => line.trim().split(/\s+/))
    .filter(cols => parseInt(cols[1].split(":")[1], 16) === port);
  assert.equal(rows.length, 1, "Ambiguous or missing game socket");
  const dir = "/proc/" + pid + "/fd";
  assert.ok(read.readdirSync(dir).some(fd => {
    try { return read.readlinkSync(dir + "/" + fd) === "socket:[" + rows[0][9] + "]"; }
    catch { return false; }
  }), "Socket does not belong to the game");
  return port;
}

export async function verifyRemote(gameSlug, managed) {
  assert.ok(catalogTrialsEnabled && isolatedNetwork());
  const endpoint = clientEndpoint(gameSlug);
  assert.ok(process.env.PB_PRIVATE_MANAGED_TEST === "1");
  const udp = dgram.createSocket("udp4");
  const samples = [];
  const vril = gameSlug === "nazi-zombies-portable";
  let gamePort = managed.port;
  let received = 0, sent = 0, failure;
  const fail = err => { failure = err; };
  const input = receiveDatagrams(message => {
    if (vril) udp.send(message, gamePort, "127.0.0.1");
    else udp.send(message);
    sent++;
  }, fail);
  udp.on("error", fail);
  udp.on("message", (message, sender) => {
    if (vril) {
      if (sender.address !== "127.0.0.1" || sender.port !== gamePort) return;
      if (gamePort === managed.port) {
        try {
          const next = vrilPort(message, managed.pid);
          if (next) {
            gamePort = next;
            message.writeUInt32LE(endpoint.port, 5);
          }
        } catch (err) { return fail(err); }
      }
    }
    if (forwardDatagram(process.stdout, message)) received++;
  });
  async function observe(players, consecutive, limit) {
    let matches = 0;
    for (let i = 0; i < limit; i++) {
      if (failure) throw failure;
      if (process.stdin.readableEnded) throw Error("SSH stream closed");
      const count = await managed.read();
      assert.equal(count.maxPlayers, managed.maxPlayers);
      assert.ok([0, 1].includes(count.players));
      matches = players === count.players ? matches + 1 : 0;
      if (matches === consecutive) {
        samples.push(...Array(matches).fill(players));
        return;
      }
      if (i % 10 === 0) console.error("Players", count.players, "packets", sent, received);
      await sleep(1000);
    }
    throw Error("Did not observe " + players + " players");
  }
  try {
    if (endpoint.address !== "127.0.0.1") {
      udp.bind(0, endpoint.address);
      await once(udp, "listening");
    }
    if (vril) {
      udp.bind(0, "127.0.0.1");
      await once(udp, "listening");
    } else {
      udp.connect(managed.port, "127.0.0.1");
      await once(udp, "connect");
    }
    await observe(0, 1, 3);
    process.stdin.on("data", input);
    console.error("READY", gameSlug);
    await observe(1, 5, 145);
    // Some engines allocate a slot at handshake and then spend tens of
    // seconds loading the map. Require sustained traffic before recovery.
    for (let i = 0; i < 10 && (sent < 30 || received < 30); i++) {
      await observe(1, 5, 5);
    }
    assert.ok(sent >= 30 && received >= 30, "Client did not finish connecting");
    await managed.whileOccupied();
    const before = { sent, received };
    await observe(1, 5, 5);
    assert.ok(sent > before.sent && received > before.received, "No live traffic after recovery");
    console.error("DISCONNECT", gameSlug);
    await observe(0, 2, 110);
    return { samples, transport: "private-ssh" };
  } finally {
    process.stdin.off("data", input);
    process.stdin.pause();
    udp.close();
  }
}
