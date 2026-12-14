import { test } from "node:test";
import assert from "node:assert/strict";
import { createPortReservations, isLinuxPortBound, procNetHasPort, startupReadyTimeout } from "./portReadiness.js";

const header = "  sl  local_address rem_address   st tx_queue rx_queue\n";

test("observes a bound UDP server without binding its port", () => {
  const table = `${header}  1: 00000000:6A54 00000000:0000 07 00000000:00000000\n`;
  const reads = [];
  const readFile = (file) => { reads.push(file); return file.endsWith("/udp") ? table : header; };
  assert.equal(isLinuxPortBound(27220, "udp", readFile), true);
  assert.deepEqual(reads, ["/proc/net/udp"]);
  assert.equal(procNetHasPort(table, 27221), false);
});

test("only listening TCP sockets count and IPv6 tables may be absent", () => {
  const table = `${header}  1: 00000000:6A54 00000000:0000 01 00000000:00000000\n`;
  assert.equal(procNetHasPort(table, 27220, true), false);
  assert.equal(procNetHasPort(table.replace(" 01 ", " 0A "), 27220, true), true);
  assert.equal(isLinuxPortBound(27220, "tcp", (file) => {
    if (file.endsWith("tcp6")) throw new Error("IPv6 disabled");
    return header;
  }), false);
});

test("tenant world-creation deadlines do not change ordinary party startup",()=>{
  const recipe={startupReadyTimeoutMs:180_000,identityStartupReadyTimeoutMs:600_000};
  assert.equal(startupReadyTimeout(recipe),180_000);
  assert.equal(startupReadyTimeout(recipe,"terraria-unix-v1"),600_000);
  assert.equal(startupReadyTimeout({startupReadyTimeoutMs:30_000},"teeworlds-unix-v1"),30_000);
  assert.equal(startupReadyTimeout({},"terraria-unix-v1"),10_000);
});

test("overlapping game and query ports stay reserved during concurrent startup and recovery", async () => {
  let unblock;
  const pending = new Promise(resolve => { unblock = resolve; });
  const pool = createPortReservations(async () => { await pending; return true; });
  const pair = {portStart: 20000, portEnd: 20003, portStride: 2, portSpan: 2, protocol: "both"};
  const one = {portStart: 20001, portEnd: 20003, protocol: "udp"};
  const first = pool.allocate(pair, "first");
  const second = pool.allocate(one, "second");
  unblock();
  assert.deepEqual(await Promise.all([first, second]), [20000, 20002]);
  pool.release("first", 20000);
  pool.recover(pair, "first", 20000);
  assert.equal(await pool.allocate(one, "third"), 20003);
  pool.release("first", 20000);
  assert.equal(await pool.allocate(one, "fourth"), 20001);
});

test("port probe failures release the entire bundle and TCP and UDP can share a number", async () => {
  let fail = true;
  const pool = createPortReservations(async () => {
    if (fail) throw new Error("probe unavailable");
    return true;
  });
  const recipe = {portStart: 20000, portEnd: 20000, protocol: "udp"};
  await assert.rejects(pool.allocate(recipe, "one"), /probe unavailable/);
  fail = false;
  assert.equal(await pool.allocate(recipe, "two"), 20000);
  assert.equal(await pool.allocate({...recipe, protocol: "tcp"}, "three"), 20000);
});
