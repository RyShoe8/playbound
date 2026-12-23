import { test } from "node:test";
import assert from "node:assert/strict";
import { createCouchVideo } from "./couchVideo.mjs";

function senderFixture(encoding = {}) {
  return {
    track: { kind: "video", readyState: "live" },
    params: { encodings: [{ active: true, priority: "high", ...encoding }] },
    writes: [],
    getParameters() { return structuredClone(this.params); },
    async setParameters(params) {
      this.params = params;
      this.writes.push(params.encodings[0].maxBitrate);
    },
  };
}

function report(tick, { reason = "bandwidth", loss = 0.05, capacity, encode = 0.004 } = {}) {
  const timestamp = tick * 4000;
  const framesEncoded = tick * 240;
  return new Map([
    ["audio", { id: "audio", type: "outbound-rtp", kind: "audio" }],
    ["out", { id: "out", type: "outbound-rtp", kind: "video", timestamp, framesEncoded,
      bytesSent: tick * 1_500_000, qualityLimitationReason: reason, totalEncodeTime: framesEncoded * encode,
      remoteId: "remote", transportId: "transport" }],
    ["remote", { type: "remote-inbound-rtp", timestamp: timestamp - 200, localId: "out", fractionLost: loss }],
    ["transport", { type: "transport", selectedCandidatePairId: "selected" }],
    ["selected", { type: "candidate-pair", state: "succeeded", timestamp, availableOutgoingBitrate: capacity }],
    ["other", { type: "candidate-pair", state: "succeeded", timestamp, availableOutgoingBitrate: 500_000 }],
  ]);
}

const healthy = { reason: "none", loss: 0, capacity: 8_000_000 };

async function fixture(encoding) {
  const sender = senderFixture(encoding);
  const video = createCouchVideo(sender);
  await Promise.resolve();
  let tick = 0;
  async function feed(count, options, { auto = true, controller } = {}) {
    for (let i = 0; i < count; i++) {
      tick++;
      const stats = typeof options === "function" ? options(tick) : report(tick, options);
      await video.observe(stats, { packets: tick * 30, transport: "webrtc", ...controller }, auto);
    }
  }
  return { sender, video, feed, writes: sender.writes };
}

test("sustained video congestion steps down to a floor and recovers more slowly per viewer", async () => {
  const { sender, feed, writes } = await fixture();
  const other = await fixture();
  const original = sender.getParameters();
  await feed(3);
  await feed(1, healthy);
  await feed(2);
  assert.deepEqual(writes, [6_000_000]);
  await feed(1);
  assert.deepEqual(writes, [6_000_000, 4_500_000]);
  await feed(12);
  await feed(4, healthy);
  assert.deepEqual(writes, [6_000_000, 4_500_000, 3_000_000, 2_000_000]);
  await feed(12, healthy);
  assert.deepEqual(writes.slice(4), [3_000_000, 4_500_000, 6_000_000]);
  assert.deepEqual(sender.params, original);
  assert.deepEqual(other.writes, [6_000_000]);
});

test("selected path bandwidth corroborates congestion without remote loss, busy input delays recovery", async () => {
  const { feed, writes } = await fixture();
  await feed(4, { loss: null, capacity: 3_500_000 });
  await feed(6, healthy, { controller: { pingMs: 220 } });
  assert.deepEqual(writes, [6_000_000, 4_500_000]);
  await feed(5, { ...healthy, capacity: 4_500_000 });
  assert.equal(writes.at(-1), 6_000_000);
});

test("CPU, decode symptoms, idle frames, stale or unrelated feedback and controller gaps cannot lower video", async () => {
  for (const sample of [
    { reason: "cpu" }, { reason: "other" }, { reason: "none" }, { encode: 0.025 },
    { loss: 0 }, { loss: null }, { loss: NaN }, { loss: 2 },
    () => report(1),
    (i) => { const stats = report(i); stats.get("out").framesEncoded = 1; return stats; },
    (i) => { const stats = report(i); stats.get("remote").timestamp -= 5000; return stats; },
    (i) => {
      const stats = report(i, { loss: 0, capacity: 500_000 });
      stats.get("selected").timestamp -= 8000;
      return stats;
    },
    (i) => { const stats = report(i); stats.get("remote").localId = "audio"; return stats; },
    (i) => { const stats = report(i); stats.set("extra", { ...stats.get("out"), id: "extra" }); return stats; },
  ]) {
    const { feed, writes } = await fixture();
    await feed(8, sample, { controller: { pingMs: 300, jitterMs: 75, packetLoss: 0.6 } });
    assert.deepEqual(writes, [6_000_000], String(sample));
  }
});

test("disable, capture reset and missing stats release temporary limits and discard history", async () => {
  const { video, feed, writes } = await fixture();
  await feed(8, {}, { auto: false });
  assert.equal(writes.length, 1);
  await feed(4);
  await feed(1, {}, { auto: false });
  await feed(3);
  assert.deepEqual(writes, [6_000_000, 4_500_000, 6_000_000]);
  await feed(1);
  await video.reset();
  await feed(4);
  await feed(4, () => null);
  assert.deepEqual(writes.slice(3), [4_500_000, 6_000_000, 4_500_000, 6_000_000]);
});

test("manual quality wins before initialization, during adaptation and on cleanup", async () => {
  for (const encoding of [{ maxBitrate: 5_000_000 }, { maxFramerate: 30 }, { scaleResolutionDownBy: 2 }]) {
    const { feed, writes } = await fixture(encoding);
    await feed(6);
    assert.deepEqual(writes, []);
  }
  const { sender, video, feed, writes } = await fixture();
  await feed(4);
  sender.params.encodings[0].maxBitrate = 1_000_000;
  await video.reset();
  await feed(10);
  assert.equal(sender.params.encodings[0].maxBitrate, 1_000_000);
  assert.deepEqual(writes, [6_000_000, 4_500_000]);
  const changed = await fixture();
  await changed.feed(4);
  changed.sender.params.encodings[0].maxFramerate = 30;
  await changed.feed(10);
  assert.equal(changed.sender.params.encodings[0].maxFramerate, 30);
  assert.deepEqual(changed.writes, [6_000_000, 4_500_000, 6_000_000]);
});

test("audio, multiple encodings and unavailable sender APIs are left alone", async () => {
  const audio = senderFixture();
  audio.track.kind = "audio";
  assert.equal(createCouchVideo(audio), null);
  assert.deepEqual(audio.writes, []);
  const multi = senderFixture();
  multi.params.encodings.push({ rid: "second" });
  const video = createCouchVideo(multi);
  await video.observe(report(1), null, true);
  assert.deepEqual(multi.writes, []);
  const unsupported = senderFixture();
  unsupported.getParameters = () => { throw new Error("unsupported"); };
  await createCouchVideo(unsupported).observe(report(1), null, true);
  assert.deepEqual(unsupported.writes, []);
});

test("disable during an outstanding write restores after it settles, failed writes do not advance levels", async () => {
  const { sender, video, feed, writes } = await fixture();
  const write = sender.setParameters.bind(sender);
  sender.setParameters = async () => { throw new Error("busy"); };
  await feed(4);
  assert.deepEqual(writes, [6_000_000]);
  let finish;
  sender.setParameters = (params) => new Promise((resolve) => {
    finish = () => { sender.setParameters = write; resolve(write(params)); };
  });
  await feed(2);
  const pending = feed(1);
  video.reset();
  finish();
  await pending;
  assert.deepEqual(writes, [6_000_000, 4_500_000, 6_000_000]);
});

test("host reuses stats, honors preference events over a late read, and releases the peer at session end", async (t) => {
  const sender = senderFixture();
  const audio = { track: { kind: "audio" }, setParameters: assert.fail };
  const state = { active: true, session: { sessionId: "test" } };
  let preference, onState, resolvePreference, sample, closed = false;
  let reads = 0, posts = 0, gets = 0;
  const bridge = {
    onExperience(fn) { preference = fn; },
    onCouchState(fn) { onState = fn; },
    experience(action) {
      assert.equal(action, "pulse-enabled");
      reads++;
      return new Promise((resolve) => { resolvePreference = resolve; });
    },
    couchState: async () => state,
    couchSignalPoll: async () => ({ messages: [{ id: "1", payload: JSON.stringify({
      kind: "offer", from: "viewer", sdp: { type: "offer", sdp: "fixture" },
    }) }] }),
    couchSignalPost: async () => { posts++; },
  };
  class Peer {
    connectionState = "connected";
    getSenders() { return [audio, sender]; }
    getTransceivers() { return [{ sender, direction: "sendonly" }]; }
    async setRemoteDescription() {}
    async createAnswer() { return { type: "answer" }; }
    async setLocalDescription() {}
    async getStats() { return report(++gets); }
    close() { closed = true; }
  }
  class Stream {
    active = true;
    getVideoTracks() { return [sender.track]; }
    getAudioTracks() { return [audio.track]; }
    getTracks() { return this.getVideoTracks(); }
  }
  Object.assign(sender.track, { addEventListener() {}, stop() {} });
  const globals = {
    window: {
      playbound: bridge,
      setInterval(fn, ms) { if (ms === 4000) sample = fn; return ms; },
      clearInterval() {},
    },
    document: { createElement: () => ({
      play: async () => {}, getContext: () => ({}), captureStream: () => new Stream(),
    }) },
    navigator: { mediaDevices: { getDisplayMedia: async () => new Stream() } },
    MediaStream: Stream, RTCPeerConnection: Peer,
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  t.mock.method(console, "log", () => {});
  const { ensureCouchBackground } = await import("./couch.js");
  ensureCouchBackground();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(reads, 1);
  preference({ type: "pulse-preference", enabled: false });
  resolvePreference(true);
  for (let i = 0; i < 4; i++) await sample();
  assert.deepEqual(sender.writes, [6_000_000]);
  preference({ type: "pulse-preference", enabled: true });
  for (let i = 0; i < 4; i++) await sample();
  assert.equal(sender.writes.at(-1), 4_500_000);
  preference({ type: "pulse-preference", enabled: false });
  assert.equal(sender.writes.at(-1), 6_000_000);
  preference({ type: "pulse-preference", enabled: true });
  state.session.autoQuality = false;
  for (let i = 0; i < 4; i++) await sample();
  assert.equal(sender.writes.length, 3);
  state.session.autoQuality = true;
  for (let i = 0; i < 4; i++) await sample();
  assert.equal(sender.writes.at(-1), 4_500_000);
  onState({ active: false });
  await sample();
  assert.equal(sender.writes.at(-1), 6_000_000);
  assert.equal(closed, true);
  assert.equal(posts, 1);
  assert.equal(gets, 16);
  assert.equal(reads, 1);
});
