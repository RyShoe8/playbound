"use strict";

// These signals identify a program fault. SIGTERM/SIGINT/SIGQUIT can be a
// player's cancellation; SIGKILL can be external termination. Neither is
// sufficient evidence that the update is broken.
const CRASH_SIGNALS = new Set(["SIGSEGV", "SIGABRT", "SIGIOT", "SIGILL", "SIGBUS", "SIGFPE", "SIGTRAP", "SIGSYS"]);

function shouldRestoreAfterExit(code, signal, elapsedMs, crashWindowMs) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 ||
      !Number.isFinite(crashWindowMs) || elapsedMs >= crashWindowMs) return false;
  // Node reports signal exits with a null code. Never infer a crash from a
  // signal we do not recognize, even if a wrapper also supplies an exit code.
  if (signal != null) return CRASH_SIGNALS.has(signal);
  return Number.isInteger(code) && code !== 0;
}

module.exports = { shouldRestoreAfterExit };
