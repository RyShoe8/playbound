import { emptyGameMedia, mergeGameMedia, type GameMediaBundle } from "../fetchGameMedia";

type Result = GameMediaBundle | null;
type Source = { key: string; load: () => Promise<Result> };
const pending = new Map<string, Promise<Result>>();
const recent = new Map<string, { until: number; data: GameMediaBundle }>();

// Limit refresh bursts to two active requests per source host per process.
const slots = new Map<string, { active: number; queue: (() => void)[] }>();
async function limited(key: string, load: Source["load"]) {
  const host = key.startsWith("site:") ? new URL(key.slice(5)).hostname : key.split(":")[0];
  const pool = slots.get(host) ?? { active: 0, queue: [] as (() => void)[] };
  slots.set(host, pool);
  if (pool.active >= 2) await new Promise<void>(resolve => pool.queue.push(resolve));
  else pool.active++;
  try { return await load(); }
  finally {
    const next = pool.queue.shift();
    if (next) next();
    else if (--pool.active === 0) slots.delete(host);
  }
}

// This process stores at most 64 successful public metadata responses, never
// image bytes. Share an in-flight request but allow a failed source to retry.
function read({ key, load }: Source): Promise<Result> {
  const hit = recent.get(key);
  if (hit && hit.until > Date.now()) return Promise.resolve(hit.data);
  const running = pending.get(key);
  if (running) return running;
  const job = Promise.resolve().then(() => limited(key, load)).then(data => {
    if (data && (data.coverImage || data.screenshots.length || data.videos.length)) {
      recent.delete(key);
      if (recent.size >= 64) recent.delete(recent.keys().next().value!);
      recent.set(key, { until: Date.now() + 300_000, data });
    }
    return data;
  }).catch(() => null).finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

export async function collectMedia(store?: Source, site?: Source, project?: Source) {
  let bundle = emptyGameMedia();
  if (store) {
    const found = await read(store);
    if (found) bundle = mergeGameMedia(bundle, found);
  }
  const thin = bundle.screenshots.length < 3 || !bundle.coverImage;
  const sources = [site && (thin || !bundle.videos.length) ? site : null, thin ? project : null];
  const results = await Promise.all(sources.map(s => s && read(s)));
  for (const result of results) if (result) bundle = mergeGameMedia(bundle, result);
  return bundle;
}
