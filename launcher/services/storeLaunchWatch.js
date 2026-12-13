"use strict";
/** Store protocols provide no child process handle. Bound startup waiting and
 * release synthetic controls after the executable disappears or never starts. */
function watchStoreLaunch({ isRunning, onStart, onEnd, now = Date.now, schedule = setInterval, cancel = clearInterval, startupMs = 120000, exitGraceMs = 3000 }) {
  const startedAt = now();
  let seen = false;
  let missingSince = null;
  let stopped = false;
  let timer;
  function stop() { stopped = true; if (timer) cancel(timer); }
  function tick() {
    if (stopped) return;
    let running;
    try { running = isRunning(); } catch { running = false; }
    if (running && !seen) onStart?.();
    if (running) { seen = true; missingSince = null; return; }
    if (seen && missingSince === null) missingSince = now();
    if ((!seen && now() - startedAt >= startupMs) || (seen && now() - missingSince >= exitGraceMs)) {
      stop();
      onEnd(seen);
    }
  }
  timer = schedule(tick, 5000);
  timer?.unref?.();
  return stop;
}
module.exports = { watchStoreLaunch };
