"use strict";

// Nightjar reports rates, not cumulative counters. Never infer exact dropped
// frames or physical latency from those rates. Keep at most one heartbeat.
function measurements() {
  const rates = ["shownFps", "receivedFps", "mbps", "hostMs", "decodeMs", "rttMs", "lossPct"];
  let samples = [],
    format;
  return {
    add(value) {
      const key = JSON.stringify([value.width, value.height, value.targetFps, value.codec]);
      if (key !== format) {
        samples = [];
        format = key;
      }
      samples.push(value);
      if (samples.length > 20) samples.shift();
    },
    take() {
      if (!samples.length) return null;
      const summary = { ...samples.at(-1), samples: samples.length };
      for (const key of rates) {
        const values = samples.map((s) => s[key]).filter(Number.isFinite);
        summary[key] = values.length
          ? Math.round((100 * values.reduce((a, b) => a + b, 0)) / values.length) / 100
          : null;
      }
      samples = [];
      return summary;
    },
  };
}
module.exports = { measurements };
