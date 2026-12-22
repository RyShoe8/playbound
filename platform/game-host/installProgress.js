import fs from "node:fs";
import path from "node:path";

/** Archive restores usually arrive at 25 to 35 MB/s. Used until this download has its own speed. */
const TYPICAL_RATE = 30e6;
/** Customer runtimes hash a freshly downloaded game before it may run. */
const VERIFY_RATE = 270e6;
const DEFAULT_START_MS = 90_000;
const FAILURE_KEPT_MS = 30 * 60_000;
const VOLUME_CACHE = "/var/cache/playbound-master-volumes";

/** What a restore of a published volume has written so far, or null before it begins. */
export function volumeProgress(name, cache = VOLUME_CACHE) {
  if (!/^playbound-isolated-[a-z0-9-]+$/.test(name)) return null;
  try {
    const { bytes, total } = JSON.parse(fs.readFileSync(path.join(cache, ".progress", `${name}.json`), "utf8"));
    return Number.isSafeInteger(bytes) && bytes >= 0 && Number.isSafeInteger(total) && total > 0
      ? { bytes: Math.min(bytes, total), total } : null;
  } catch { return null; }
}

/**
 * Follows a server from "fetching its game files" to "loading the game", so the
 * website can show a progress bar and an approximate ready time.
 *
 * Everything here is an estimate for display. Nothing may depend on it to start
 * or stop a server.
 */
export function createInstallProgress({ stateDir, now = Date.now, volumeFiles = volumeProgress }) {
  const filename = path.join(stateDir, "server-start-times.json");
  const starts = new Map();
  let durations = {};
  try {
    const saved = JSON.parse(fs.readFileSync(filename, "utf8"));
    if (saved && typeof saved === "object" && !Array.isArray(saved)) durations = saved;
  } catch { /* Every game begins with the default. */ }

  function remember(slug, ms) {
    durations[slug] = Math.round(ms);
    const temp = `${filename}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(stateDir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(temp, JSON.stringify(durations), { mode: 0o600 });
      fs.renameSync(temp, filename);
    } catch { fs.rmSync(temp, { force: true }); }
  }

  /** Bytes in and expected so far. `total` is null while any part's size is still unknown. */
  function measure(start) {
    let done = 0, total = 0, known = true;
    if (start.local.total) {
      total += start.local.total;
      done += Math.max(0, start.local.total - start.local.remaining());
    }
    for (const volume of start.volumes) {
      const seen = volume.finished ? null : volumeFiles(volume.name);
      if (seen) Object.assign(volume, seen);
      if (volume.finished) volume.bytes = volume.total;
      if (volume.total) { total += volume.total; done += volume.bytes; } else if (!volume.finished) known = false;
    }
    // Partly measured downloads never move backwards on the bar.
    start.done = Math.max(start.done, Math.min(done, total));
    return { done: start.done, total: known && total ? total : null };
  }

  /**
   * @param {string} id party or server this start belongs to
   * @param {{gameSlug: string, local?: {total: number, remaining: () => number}, volumes?: string[]}} work
   */
  function begin(id, { gameSlug, local = { total: 0, remaining: () => 0 }, volumes = [] }) {
    const start = { gameSlug, local, volumes: volumes.map(name => ({ name, bytes: 0, total: 0, finished: false })),
      startedAt: now(), loadingAt: null, done: 0, downloads: local.total > 0 || volumes.length > 0 };
    starts.set(id, start);
    const current = () => starts.get(id) === start;
    return {
      volumeReady(name) {
        const volume = start.volumes.find(row => row.name === name);
        if (volume) { measure(start); volume.finished = true; }
      },
      loading() { if (!start.loadingAt) { measure(start); start.loadingAt = now(); } },
      finish(error) {
        // A start that also had to verify new files says nothing about the usual time.
        if (!error && start.loadingAt && !start.volumes.length) remember(gameSlug, now() - start.loadingAt);
        if (!current()) return;
        if (error) starts.set(id, { failed: String(error).slice(0, 500), at: now() });
        else starts.delete(id);
      },
    };
  }

  function view(id) {
    const start = starts.get(id);
    if (!start || start.failed) return null;
    const { done, total } = measure(start);
    const loadMs = Object.hasOwn(durations, start.gameSlug) ? durations[start.gameSlug] : DEFAULT_START_MS;
    const verifyMs = start.volumes.reduce((sum, volume) => sum + volume.total, 0) / VERIFY_RATE * 1000;
    const downloading = start.downloads && !start.loadingAt;
    let readyAt = null;
    if (!downloading) readyAt = (start.loadingAt ?? start.startedAt) + verifyMs + loadMs;
    else if (total) {
      const elapsed = (now() - start.startedAt) / 1000;
      // Some archives only show up once complete. Count down from the usual speed until then.
      const downloadedAt = done > 0 && elapsed >= 10 ? now() + (total - done) / (done / elapsed) * 1000
        : start.startedAt + total / TYPICAL_RATE * 1000;
      readyAt = downloadedAt + verifyMs + loadMs;
    }
    return {
      phase: downloading ? "downloading" : "starting",
      bytesDone: downloading ? done : null,
      bytesTotal: downloading ? total : null,
      // An estimate that has already passed is not worth showing.
      readyAt: readyAt && readyAt > now() ? Math.round(readyAt) : null,
    };
  }

  /** Starts in progress and recent failures, keyed by party or server. */
  function list() {
    const rows = {};
    for (const [id, start] of starts) {
      if (!start.failed) rows[id] = { status: "pending", install: view(id) };
      else if (now() - start.at < FAILURE_KEPT_MS) rows[id] = { status: "failed", error: start.failed, at: start.at };
      else starts.delete(id);
    }
    return rows;
  }

  return { begin, view, list };
}
