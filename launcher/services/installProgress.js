"use strict";

// Package sizes and unpack times are often unknown. Give each planned package
// equal weight, split between transfer and unpacking. Reserve the last part for
// checking the files, moving them into place and registering the install.
function updateInstallProgress(task, event) {
  const phase = event.phase || task.phase;
  const changed = phase !== task.lastPhase;
  if (event.packageCount > 0) task.packageCount = event.packageCount;
  const next = phase === "downloading" && (event.nextPackage || task.lastPhase === "extracting");
  if (next) task.packageIndex = (task.packageIndex || 0) + 1;

  if (changed || next) {
    task.phaseStartedAt = Date.now();
    task.lastPhase = phase;
    task.message = "";
    if (phase !== "extracting") task.addon = null;
  }
  task.phase = phase;
  if (event.message !== undefined) task.message = event.message;
  if (event.addon !== undefined) task.addon = event.addon;
  if (changed || next || event.received === 0) {
    task.received = task.total = 0;
    task.bytesPerSecond = task.etaMs = null;
  }

  let fraction;
  if (phase === "downloading") {
    task.received = event.received ?? task.received;
    task.total = event.total ?? task.total;
    task.bytesPerSecond = event.bytesPerSecond ?? null;
    task.etaMs = event.etaMs > 0 ? event.etaMs : null;
    fraction = task.total > 0 ? 0.75 * Math.min(1, task.received / task.total) : 0;
  } else if (phase === "extracting") {
    fraction = 0.75 + 0.25 * Math.min(100, Math.max(0, event.pct || 0)) / 100;
  } else if (phase === "finalizing") {
    task.pct = 99;
  } else if (phase === "done" && task.status === "completed") {
    task.pct = 100;
  }

  if (fraction != null) {
    const index = task.packageIndex || 0;
    const count = Math.max(task.packageCount || 1, index + 1);
    const estimate = Math.floor(97 * (index + fraction) / count);
    // A mirror retry, corrected file length or extra archive cannot rewind the bar.
    task.pct = Math.max(task.pct || 0, estimate);
  }
}

module.exports = { updateInstallProgress };
