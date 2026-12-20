/** Edge-safe: no catalog, MongoDB, sessions or private content in this module.
 * Uppercase is accepted so a mangled slug (e.g. "...-sagaSunday") still gets
 * an exact-match lookup and a real 404, instead of skipping the guard and
 * streaming a 200 soft-404 shell. */
export function catalogDocumentPath(pathname: string): string | null {
  return /^\/(games|mods)\/[a-zA-Z0-9][a-zA-Z0-9_-]{0,149}\/?$/.test(pathname)
    ? pathname.replace(/\/$/, "") : null;
}

export function topicDocumentPath(pathname: string) {
  return /^\/games\/[a-z0-9][a-z0-9_-]{0,149}\/(editions|saves|requirements|mods|fixes)\/?$/.test(pathname)
    ? pathname.replace(/\/$/, "") : null;
}

export function officialEditionBasePath(pathname: string): string | null {
  const match = /^\/games\/([a-z0-9][a-z0-9_-]{0,149})\/editions\/official\/?$/.exec(pathname);
  return match ? `/games/${match[1]}` : null;
}

/** Only a confirmed synthetic Official may redirect before React streams.
 * No result is cached: a newly stored real edition must remain reachable. */
export function createOfficialEditionRedirectGuard(fetcher: typeof fetch = fetch) {
  return async (pathname: string, origin: string): Promise<string | null> => {
    const target = officialEditionBasePath(pathname);
    if (!target) return null;
    const path = `${target}/editions/official`;
    try {
      const response = await fetcher(`${origin}/api/catalog/routes?path=${encodeURIComponent(path)}`, {
        cache: "no-store", signal: AbortSignal.timeout(1500), redirect: "error",
      });
      if (!response.ok) return null;
      const data = await response.json();
      return data.version === 1 && data.path === path && data.redirectTo === target ? target : null;
    } catch {
      return null;
    }
  };
}

export const syntheticOfficialRedirect = createOfficialEditionRedirectGuard();

/** One small route inventory per warm instance. Negative results are always
 * confirmed fresh, so a recently published page cannot get a cached 404. */
export function createCatalogRouteGuard(fetcher: typeof fetch = fetch) {
  let cached: { origin: string; expires: number; paths: Set<string> } | undefined;
  let pending: { origin: string; value: Promise<Set<string>> } | undefined;
  async function inventory(origin: string): Promise<Set<string>> {
    if (cached?.origin === origin && cached.expires > Date.now()) return cached.paths;
    if (pending?.origin === origin) return pending.value;
    const value = (async () => {
      const response = await fetcher(`${origin}/api/catalog/routes`, { signal: AbortSignal.timeout(1500), redirect: "error" });
      if (!response.ok) throw new Error("Route inventory unavailable");
      const data = await response.json();
      if (data.version !== 1 || !Array.isArray(data.paths) || !data.paths.every((p: unknown) => typeof p === "string" && catalogDocumentPath(p) === p)) {
        throw new Error("Incomplete route inventory");
      }
      const paths = new Set<string>(data.paths);
      cached = { origin, paths, expires: Date.now() + 60_000 };
      return paths;
    })();
    pending = { origin, value };
    try { return await value; } finally { if (pending?.value === value) pending = undefined; }
  }
  return async (pathname: string, origin: string): Promise<boolean> => {
    const topic = topicDocumentPath(pathname);
    const path = topic ?? catalogDocumentPath(pathname);
    if (!path) return false;
    try {
      if (!topic && (await inventory(origin)).has(path)) return false;
      const response = await fetcher(`${origin}/api/catalog/routes?path=${encodeURIComponent(path)}`, {
        cache: "no-store", signal: AbortSignal.timeout(1500), redirect: "error",
      });
      if (!response.ok) return false;
      const data = await response.json();
      return data.version === 1 && data.path === path && data.exists === false;
    } catch {
      // Fail open on upstream trouble: availability is not evidence of absence.
      return false;
    }
  };
}

export const missingCatalogDocument = createCatalogRouteGuard();

/** Static, accessible response before React streams its 200 shell. No request
 * text is interpolated. Client RSC navigation still uses the normal notFound UI. */
export const CATALOG_NOT_FOUND_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,follow"><title>Page not found · PlayBound</title><style>body{margin:0;background:#0b111b;color:#f8fafc;font:18px/1.6 system-ui,sans-serif;display:grid;min-height:100dvh;place-items:center}main{max-width:38rem;padding:2rem}a{color:#38bdf8}nav{display:flex;gap:1.5rem;flex-wrap:wrap}h1{font-size:clamp(2rem,6vw,3rem);line-height:1.15}.brand{font-weight:800;letter-spacing:.02em;text-decoration:none}</style></head><body><main><a class="brand" href="/">playbound</a><p>404 — Page not found</p><h1>That page isn’t here.</h1><p>The link may be outdated, or the game or mod may no longer be available. There’s plenty more to play.</p><nav aria-label="Find something to play"><a href="/discover">Discover games</a><a href="/mods">Browse mods</a><a href="/">Home</a></nav></main></body></html>`;
