"use strict";
// Optional local QA tool. Run during an existing PlayBound stream. It only
// owns the JSON reader. Neither raw replies nor host/app IDs leave memory.
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { parseReply, stats, executable, runOptions, VERSION } = require("../services/streaming/nightjar");
function summarize(data) {
  const sorted = data.filter(Number.isFinite).sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return null;
  const round = (n) => Math.round(n * 100) / 100;
  const middle = Math.floor(n / 2);
  return {
    observations: n,
    min: sorted[0],
    max: sorted[n - 1],
    mean: round(sorted.reduce((a, b) => a + b, 0) / n),
    median: n % 2 ? sorted[middle] : round((sorted[middle - 1] + sorted[middle]) / 2),
    p95: sorted[Math.ceil(0.95 * n) - 1],
  };
}
function trial() {
  let owner,
    profile,
    missing = 0;
  const samples = [];
  return {
    add(line) {
      const { stream } = parseReply(line);
      if (!stream) {
        if (owner) throw Error("Stream ended before the trial finished.");
        throw Error("Start a PlayBound stream first.");
      }
      if (!stream.host || !stream.game || stream.game_name !== "PlayBound")
        throw Error("Select the active PlayBound application in Nightjar.");
      const id = JSON.stringify([stream.host, stream.game]);
      if (owner && owner !== id) throw Error("Stream changed during this trial.");
      owner = id;
      const sample = stats(stream);
      if (!sample) {
        missing++;
        return;
      }
      const { codec, width, height, targetFps } = sample;
      const current = { codec, width, height, targetFps };
      if (profile && JSON.stringify(profile) !== JSON.stringify(current))
        throw Error("Profile changed. Start another trial to keep the measurements comparable.");
      profile = current;
      samples.push(sample);
    },
    report() {
      if (!samples.length) throw Error("Nightjar did not supply playback measurements.");
      const fields = ["shownFps", "receivedFps", "mbps", "hostMs", "decodeMs", "rttMs", "lossPct"];
      return {
        nightjar: VERSION,
        profile,
        samples: samples.length,
        missing,
        measurements: Object.fromEntries(fields.map((key) => [key, summarize(samples.map((row) => row[key]))])),
      };
    },
  };
}
async function run(seconds) {
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 7200) throw Error("Choose 5 to 7200 seconds.");
  const reader = spawn(executable(), ["json", "state", "--watch"], {
    ...runOptions(),
    stdio: ["ignore", "pipe", "ignore"],
  });
  const result = trial();
  const lines = createInterface({ input: reader.stdout, crlfDelay: Infinity });
  let failed = false,
    complete = false;
  reader.once("error", () => {
    failed = true;
    lines.close();
  });
  const timeout = setTimeout(() => {
    complete = true;
    lines.close();
  }, seconds * 1000);
  try {
    for await (const line of lines) result.add(line);
    if (!complete || failed) throw Error("Nightjar status stopped early.");
    console.log(JSON.stringify({ seconds, ...result.report() }, null, 2));
  } finally {
    clearTimeout(timeout);
    lines.close();
    reader.kill();
  }
}
if (require.main === module)
  run(Number(process.argv[2] ?? 600)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
module.exports = { trial, summarize };
