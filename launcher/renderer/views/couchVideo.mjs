// Couch's normal sender profile is the only automatic quality mode. Each
// viewer has its own cap even when multiple viewers share a capture track.
const BITRATES = [6_000_000, 4_500_000, 3_000_000, 2_000_000];
const FPS = 60;
export const COUCH_STATS_MS = 4000;

function readSample(stats, controller) {
  let video;
  for (const report of stats.values()) {
    if (report.type !== "outbound-rtp" || report.kind !== "video" || report.active === false) continue;
    if (video) return null; // Ambiguous sender or simulcast.
    video = report;
  }
  if (!video || !Number.isFinite(video.timestamp) || !Number.isFinite(video.bytesSent) ||
      !Number.isFinite(video.framesEncoded)) return null;

  const remote = stats.get(video.remoteId);
  const transport = stats.get(video.transportId);
  const pair = stats.get(transport?.selectedCandidatePairId);
  const loss = remote?.type === "remote-inbound-rtp" && remote.localId === video.id &&
    video.timestamp >= remote.timestamp && video.timestamp - remote.timestamp <= COUCH_STATS_MS &&
    Number.isFinite(remote.fractionLost) && remote.fractionLost >= 0 && remote.fractionLost <= 1
    ? remote.fractionLost : null;
  const available = pair?.type === "candidate-pair" && pair.state === "succeeded" &&
    Math.abs(video.timestamp - pair.timestamp) < COUCH_STATS_MS &&
    Number.isFinite(pair.availableOutgoingBitrate) && pair.availableOutgoingBitrate > 0
    ? pair.availableOutgoingBitrate : null;
  return {
    id: video.id, timestamp: video.timestamp, bytes: video.bytesSent, frames: video.framesEncoded,
    encodeTime: video.totalEncodeTime, reason: video.qualityLimitationReason,
    remoteTime: remote?.timestamp, loss, available, path: transport?.selectedCandidatePairId,
    packets: controller?.packets,
  };
}

function signal(previous, sample, controller, level) {
  if (!previous || !sample || sample.id !== previous.id || sample.path !== previous.path) return null;
  const elapsed = sample.timestamp - previous.timestamp;
  const frames = sample.frames - previous.frames;
  // Reject duplicates, sleep gaps, idle captures and encoder overload.
  if (elapsed < COUCH_STATS_MS / 2 || elapsed > COUCH_STATS_MS * 2 ||
      frames <= 0 || sample.bytes <= previous.bytes) return null;
  const encodeSeconds = sample.encodeTime - previous.encodeTime;
  if (encodeSeconds < 0 || encodeSeconds / frames > 1 / FPS) return null;

  const loss = sample.remoteTime > previous.remoteTime ? sample.loss : null;
  const capacity = sample.available;
  if (loss == null && capacity == null) return null;
  if (sample.reason === "bandwidth") {
    return loss >= 0.03 || (capacity != null && capacity < BITRATES[level] * 0.85) ? 1 : 0;
  }
  if (sample.reason !== "none") return null;
  // Controller gaps are estimates, never RTP loss. Fresh input latency can
  // defer a quality increase, but cannot trigger a reduction on its own.
  if (sample.packets > previous.packets && controller?.transport === "webrtc" &&
      (controller.pingMs > 150 || controller.jitterMs > 30)) return 0;
  // An estimate may plateau at our own cap. Allow one cautious step on
  // clean feedback once the current cap is sustainable.
  if (loss > 0.01 || (capacity != null && capacity < BITRATES[level])) return 0;
  return -1;
}

export function createCouchVideo(sender) {
  if (sender.track?.kind !== "video") return null;
  let level = 0;
  let previous = null;
  let bad = 0, good = 0, unknown = 0;
  let manual = false;
  let writing = false;
  let restorePending = false;

  // Read a fresh parameters transaction for every write. Never replay a
  // snapshot over a user change, including during a track replacement.
  async function change(next, initial = false) {
    writing = true;
    try {
      const params = sender.getParameters();
      if (initial && !params.encodings?.length) params.encodings = [{}];
      if (params.encodings?.length !== 1) return;
      const enc = params.encodings[0];
      if (initial) {
        if (enc.active === false || enc.maxBitrate != null ||
            (enc.maxFramerate != null && enc.maxFramerate !== FPS) ||
            enc.scaleResolutionDownBy > 1 || params.degradationPreference === "maintain-resolution") {
          manual = true;
          return;
        }
        enc.maxFramerate = FPS;
        delete enc.scaleResolutionDownBy;
        params.degradationPreference = "maintain-framerate";
      } else if (enc.maxBitrate !== BITRATES[level]) {
        manual = true;
        level = 0;
        return;
      }
      enc.maxBitrate = BITRATES[next];
      await sender.setParameters(params);
      level = next;
    } catch {
      // Unsupported or negotiating senders keep their last applied profile.
    } finally {
      writing = false;
      if (restorePending) {
        restorePending = false;
        await reset();
      }
    }
  }

  function reset() {
    previous = null;
    bad = good = unknown = 0;
    if (writing) restorePending = true;
    else if (level) return change(0);
  }

  function observe(stats, controller, autoQuality) {
    if (!autoQuality || sender.track?.readyState !== "live") return reset();
    if (writing) return;
    if (manual) return reset();
    let params;
    try {
      params = sender.getParameters();
    } catch {
      return reset();
    }
    const enc = params.encodings?.[0];
    if (params.encodings?.length !== 1 || enc.active === false || enc.maxBitrate !== BITRATES[level] ||
        enc.maxFramerate !== FPS || enc.scaleResolutionDownBy > 1 ||
        params.degradationPreference !== "maintain-framerate") {
      manual = true;
      return reset();
    }
    const sample = stats && readSample(stats, controller);
    const direction = signal(previous, sample, controller, level);
    previous = sample;
    bad = direction === 1 ? bad + 1 : 0;
    good = direction === -1 ? good + 1 : 0;
    unknown = direction == null ? unknown + 1 : 0;
    // At the existing four-second cadence require 12s of congestion and
    // 20s of headroom per step. Expire a temporary cap if stats disappear.
    if (unknown >= 4) return reset();
    if (bad >= 3 && level < BITRATES.length - 1) {
      bad = 0;
      return change(level + 1);
    }
    if (good >= 5 && level > 0) {
      good = 0;
      return change(level - 1);
    }
  }

  void change(0, true);
  return { sender, observe, reset };
}
