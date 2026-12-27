/**
 * A few seconds of per-instance memory in front of a large unstable_cache read.
 *
 * unstable_cache fetches its value from Vercel's data cache and JSON.parses it
 * on every hit. For the full catalog that is ~2 MB per request, and production
 * profiles of real event-loop stalls were topped by exactly that: the data
 * cache client, JSON parsing, UTF-8 decoding and the garbage collector
 * clearing up after it, with database connections timing out behind the
 * blocked loop. Holding the decoded value for a short TTL means a busy
 * instance parses it once per window instead of once per request.
 *
 * The TTL is the staleness budget on top of the cache's own window: an admin
 * write's revalidateTag reaches other instances at most `ttlMs` late. The
 * promise is stored, so concurrent callers share one read, and a rejected read
 * is forgotten so the next caller retries.
 */
const entries = new Map<string, { at: number; expires: number; pending: boolean; value: Promise<unknown> }>();
let nextSweep = 0;

/*
 * Monotonic milliseconds. Not Date.now(): with Cache Components a prerender may
 * not read the current time before real data, and this runs first on /about's
 * catalog read, which failed the build.
 */
function nowMs(): number {
  const [s, ns] = process.hrtime();
  return s * 1000 + ns / 1e6;
}

export function instanceMemo<T>(key: string, ttlMs: number, read: () => Promise<T>): Promise<T> {
  const now = nowMs();
  // A busy process can otherwise retain every provider's full server list
  // indefinitely, even after the last request for that game. No idle timers.
  if (now >= nextSweep) {
    nextSweep = now + 30_000;
    for (const [name, entry] of entries) {
      if (!entry.pending && entry.expires <= now) entries.delete(name);
    }
  }
  const hit = entries.get(key);
  // A slow read must not expire while still running: otherwise each TTL
  // starts another full catalog read during the very outage causing the delay.
  if (hit && (hit.pending || (now < hit.expires && now - hit.at < ttlMs))) return hit.value as Promise<T>;
  const value = Promise.resolve().then(read);
  const entry = { at: now, expires: now + ttlMs, pending: true, value };
  entries.set(key, entry);
  void value.then(() => {
    entry.pending = false;
    // Keep the freshness budget measured from start, not completion.
  }, () => {
    if (entries.get(key) === entry) entries.delete(key);
  });
  return value;
}
