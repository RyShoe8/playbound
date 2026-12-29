/**
 * Probe remote sources for catalog game/mod install versions.
 * Used by the daily cron and admin "Check now".
 */

import { readLimited } from "./readLimited";
import { resolveModdbOnHost } from "@/lib/gameHost/client";

export type VersionCheckStatus = "ok" | "stale" | "broken" | "skipped" | "updated";

function isModdbFilePage(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && /^(www\.)?moddb\.com$/i.test(u.hostname) &&
      /^\/(games|mods|addons|engines)\/[^/]+\/downloads\/[^/]+\/?$/.test(u.pathname);
  } catch { return false; }
}

/** Track the exact file revision, including replacements with unchanged titles. */
export async function probeModdbFile(page: string, currentVersion?: string | null, pinned = false): Promise<ProbeResult> {
  try {
    const file = await resolveModdbOnHost(page);
    const detectedVersion = `moddb-${file.id}-${file.md5}`;
    return { status: detectedVersion === currentVersion ? "ok" : "updated", detectedVersion,
      note: `${file.title}: ${file.filename} (${file.sizeBytes} bytes)`,
      ...(!pinned ? { patch: { url: page, directUrl: page, fileName: file.filename, versionLabel: detectedVersion } } : {}),
    };
  } catch (error) {
    return { status: "stale", detectedVersion: currentVersion || null,
      note: error instanceof Error ? error.message : "ModDB file check failed" };
  }
}

export type ProbeResult = {
  status: VersionCheckStatus;
  detectedVersion: string | null;
  note?: string;
  /** When set, cron / Check now may write these onto the recipe. */
  patch?: {
    url?: string;
    urlMac?: string;
    urlLinux?: string;
    fileName?: string;
    versionLabel?: string;
    directUrl?: string;
    assetPattern?: string;
    kind?: string;
    githubRepo?: string;
    website?: string;
  };
};

function ghHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    accept: "application/vnd.github+json",
    "user-agent": "playbound-catalog-probe",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

/**
 * Thrown when GitHub declined to answer rather than answering "no".
 *
 * Anonymous GitHub allows 60 requests an hour and this cron walks the whole
 * catalog, so being throttled is routine. Without separating it from a real
 * 404 the cron would mark most of the catalog broken every time it ran out of
 * quota, and admin/version-issues would fill with games that install fine.
 */
class ProbeUnknown extends Error {}

type GithubRelease = {
  tag_name?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: { name: string; browser_download_url: string }[];
};

async function githubReleases<T>(repo: string, path: "latest" | "recent"): Promise<T | null> {
  const res = await fetch(`https://api.github.com/repos/${repo}/releases${path === "latest" ? "/latest" : "?per_page=10"}`, {
    headers: ghHeaders(),
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(8_000),
  });
  if (res.status === 404) return null;
  if (res.status === 403 || res.status === 429) {
    const remaining = res.headers.get("x-ratelimit-remaining");
    throw new ProbeUnknown(
      remaining === "0" ? "GitHub rate limit reached" : `GitHub ${res.status}`
    );
  }
  if (res.status === 401) {
    throw new ProbeUnknown("GitHub rejected the configured token");
  }
  if (!res.ok) throw new Error(`GitHub releases ${res.status} for ${repo}`);
  return (await res.json()) as T;
}

async function githubLatestRelease(repo: string, requiredAsset?: RegExp) {
  let release = await githubReleases<GithubRelease>(repo, "latest");
  if (requiredAsset) {
    // The desktop launcher looks back when the newest tag is for another
    // build (e.g. TES3MP VR). A source zip cannot replace a game binary.
    const matches = (row: GithubRelease) => row.tag_name && !row.draft && !row.prerelease &&
      row.assets?.some(asset => requiredAsset.test(asset.name));
    if (!release) throw new ProbeUnknown("No published game release found");
    if (!matches(release)) {
      const recent = await githubReleases<GithubRelease[]>(repo, "recent")
        .catch(() => { throw new ProbeUnknown("Could not check recent game releases"); });
      const found = recent?.find(matches);
      if (!found) throw new ProbeUnknown("No matching game package in recent releases");
      release = found;
    }
  }
  return release && {
    tag: String(release.tag_name || ""),
    assets: Array.isArray(release.assets) ? release.assets : [],
  };
}

async function githubDefaultBranch(repo: string): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${repo}`, {
    headers: ghHeaders(),
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`GitHub repo ${res.status} for ${repo}`);
  const data = (await res.json()) as { default_branch?: string };
  return data.default_branch || "master";
}

export async function probeGithubZip(opts: {
  requireGameAsset?: boolean;
  repo: string;
  assetPattern?: string | null;
  currentVersion?: string | null;
}): Promise<ProbeResult> {
  const { repo, assetPattern, currentVersion } = opts;
  try {
    const pattern = new RegExp(assetPattern || "\\.zip$", "i");
    const release = await githubLatestRelease(repo, opts.requireGameAsset ? pattern : undefined);
    if (release?.tag) {
      const asset = release.assets.find((a) => pattern.test(a.name));
      if (asset) {
        const newer = currentVersion && currentVersion !== release.tag;
        return {
          status: newer ? "updated" : "ok",
          detectedVersion: release.tag,
          note: asset.name,
          patch: {
            url: asset.browser_download_url,
            fileName: asset.name,
            versionLabel: release.tag,
            directUrl: asset.browser_download_url,
          },
        };
      }
      // Match launcher resolveModDownload: no matching upload → use release zipball.
      const zipball = `https://github.com/${repo}/archive/refs/tags/${encodeURIComponent(release.tag)}.zip`;
      const reach = await probeDirectUrl(zipball, release.tag);
      if (reach.status === "skipped") return { ...reach, detectedVersion: currentVersion || null };
      if (reach.status !== "broken") {
        const newer = currentVersion && currentVersion !== release.tag;
        return {
          status: newer ? "updated" : "ok",
          detectedVersion: release.tag,
          note: "Using release zipball (no matching assets)",
          patch: {
            url: zipball,
            fileName: `${repo.split("/").pop() || "mod"}-${release.tag}.zip`,
            versionLabel: release.tag,
            directUrl: zipball,
          },
        };
      }
    }
    const branch = await githubDefaultBranch(repo);
    return {
      status: "ok",
      detectedVersion: branch,
      note: "Using default-branch archive (no release assets)",
      patch: {
        directUrl: `https://github.com/${repo}/archive/refs/heads/${encodeURIComponent(branch)}.zip`,
        versionLabel: branch,
      },
    };
  } catch (err) {
    // Being throttled is not evidence of breakage.
    if (err instanceof ProbeUnknown) {
      return { status: "skipped", detectedVersion: currentVersion || null, note: err.message };
    }
    return {
      status: "broken",
      detectedVersion: null,
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Identify as the launcher, because that is whose experience is being tested.
 *
 * A probe-specific agent answers a different question: GitLab serves 406 to
 * unfamiliar clients while serving the same file to "playbound-launcher", which
 * would report a perfectly good download as broken.
 */
const PROBE_UA = "playbound-launcher";

/** Bounded retries for transport failures; exhaustion is still inconclusive. */
const PROBE_ATTEMPTS = 3;

async function reachOnce(url: string): Promise<{ ok: boolean; status?: number; threw?: boolean; detail?: string }> {
  try {
    const res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      headers: { "user-agent": PROBE_UA },
      signal: AbortSignal.timeout(8_000),
    });
    if (res.ok) return { ok: true };
    // Some CDNs reject HEAD — try a one-byte GET.
    const get = await fetch(url, {
      method: "GET",
      headers: { "user-agent": PROBE_UA, Range: "bytes=0-0" },
      redirect: "follow",
      signal: AbortSignal.timeout(8_000),
    });
    // Some hosts ignore Range and begin a full multi-GB package response.
    // A reachability probe needs only headers; release the body immediately.
    await get.body?.cancel().catch(() => undefined);
    if (get.ok || get.status === 206) return { ok: true };
    return { ok: false, status: get.status, detail: `HTTP ${get.status}` };
  } catch (err) {
    return { ok: false, threw: true, detail: err instanceof Error ? err.message : String(err) };
  }
}

export async function probeDirectUrl(url: string, currentVersion?: string | null): Promise<ProbeResult> {
  // Invalid recipes are deterministic failures, unlike an unreachable host.
  try {
    const parsed = new URL(url);
    if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error("Expected an HTTP(S) download URL without embedded credentials");
    }
  } catch (err) {
    return { status: "broken", detectedVersion: currentVersion || null,
      note: `Invalid download URL: ${err instanceof Error ? err.message : String(err)}` };
  }
  try {
    let last = await reachOnce(url);
    /*
     * Retry dropped connections rather than believing the first one. A single
     * blip is far more often our network or a host briefly throttling a
     * scripted client than a dead download — Freeciv, a published game, was
     * reported broken by one run and fine by the next for exactly this reason.
     */
    for (let i = 1; i < PROBE_ATTEMPTS && !last.ok && last.threw; i++) {
      await new Promise((r) => setTimeout(r, 400 * i));
      last = await reachOnce(url);
    }

    if (last.ok) {
      return {
        status: "ok",
        detectedVersion: currentVersion || "fixed",
        note: "URL reachable",
      };
    }

    // No HTTP response means no evidence that the file is missing. Repeated
    // timeouts/DNS/TLS/socket failures can all originate in the probe's network.
    if (last.threw) {
      return { status: "skipped", detectedVersion: currentVersion || null,
        note: `URL check inconclusive after ${PROBE_ATTEMPTS} attempts: ${last.detail}` };
    }

    /*
     * 429 and 5xx mean "ask again later". Marking them broken would pull a
     * working game's install button over someone else's bad afternoon.
     *
     * 406 and 403 belong with them. They are refusals of the caller, not
     * statements about the file: GitLab answers 406 to requests from cloud
     * egress while serving the identical URL to a browser, which is what put
     * the FlightGear Blacklist add-on in the broken list while it downloaded
     * fine for every actual player. A file that is gone answers 404.
     *
     * 421 is used by retired hosts (e.g. mrboom.mumble.info) that no longer
     * serve the vhost — not evidence our RetroArch/buildbot install is broken.
     */
    const status = last.status ?? 0;
    if (status === 408 || status === 429 || status === 406 || status === 403 || status === 421 || status >= 500) {
      return { status: "skipped", detectedVersion: currentVersion || null, note: last.detail };
    }

    return { status: "broken", detectedVersion: currentVersion || null, note: last.detail };
  } catch (err) {
    return {
      status: "broken",
      detectedVersion: currentVersion || null,
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

const BOMBSQUAD_INDEX = "https://files.ballistica.net/bombsquad/builds/";

/** 1.8.0b3 -> alpha < beta < release; higher number wins within a stage. */
export function bombSquadVersionKey(v: string): number[] | null {
  const m = v.match(/^(\d+)\.(\d+)\.(\d+)(?:([ab])(\d+))?$/);
  if (!m) return null;
  const stage = m[4] === "a" ? 0 : m[4] === "b" ? 1 : 2;
  return [Number(m[1]), Number(m[2]), Number(m[3]), stage, Number(m[5] || 0)];
}

function compareKeys(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** Pick the newest build that ships all three desktop packages. */
export function pickBombSquadBuild(listing: string): {
  version: string;
  windows: string;
  mac: string;
  linux: string;
} | null {
  const have = new Map<string, { windows?: string; mac?: string; linux?: string }>();
  const re = /BombSquad_(Windows|Mac|Linux_x86_64)_(\d+\.\d+\.\d+(?:[ab]\d+)?)\.(zip|dmg|tar\.gz)/g;
  for (const m of listing.matchAll(re)) {
    const entry = have.get(m[2]) || {};
    if (m[1] === "Windows" && m[3] === "zip") entry.windows = m[0];
    if (m[1] === "Mac" && m[3] === "dmg") entry.mac = m[0];
    if (m[1] === "Linux_x86_64" && m[3] === "tar.gz") entry.linux = m[0];
    have.set(m[2], entry);
  }
  let best: { version: string; key: number[]; files: { windows?: string; mac?: string; linux?: string } } | null = null;
  for (const [version, files] of have) {
    if (!files.windows || !files.mac || !files.linux) continue;
    const key = bombSquadVersionKey(version);
    if (!key) continue;
    if (!best || compareKeys(key, best.key) > 0) {
      best = { version, key, files };
    }
  }
  if (!best) return null;
  return { version: best.version, windows: best.files.windows!, mac: best.files.mac!, linux: best.files.linux! };
}

/**
 * BombSquad publishes every build into one directory listing and retires the
 * old files, so a pinned filename goes 404 at each release. Read the listing and
 * return the newest build's three desktop URLs.
 */
async function probeBombSquadBuilds(currentVersion?: string | null, currentUrl?: string | null): Promise<ProbeResult> {
  try {
    const res = await fetch(BOMBSQUAD_INDEX, { headers: { "user-agent": PROBE_UA }, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return { status: "skipped", detectedVersion: currentVersion || null, note: `BombSquad index HTTP ${res.status}` };
    const build = pickBombSquadBuild(await res.text());
    if (!build) return { status: "skipped", detectedVersion: currentVersion || null, note: "No complete BombSquad build in index" };
    const url = BOMBSQUAD_INDEX + build.windows;
    const stale = build.version !== currentVersion || url !== currentUrl;
    return {
      status: stale ? "updated" : "ok",
      detectedVersion: build.version,
      note: "BombSquad build index",
      patch: {
        url,
        urlMac: BOMBSQUAD_INDEX + build.mac,
        urlLinux: BOMBSQUAD_INDEX + build.linux,
        versionLabel: build.version,
      },
    };
  } catch (err) {
    return { status: "skipped", detectedVersion: currentVersion || null, note: err instanceof Error ? err.message : String(err) };
  }
}

async function probeOpenttdLatest(): Promise<ProbeResult> {
  try {
    const res = await fetch("https://cdn.openttd.org/openttd-releases/latest.yaml", {
      headers: { "user-agent": "playbound-catalog-probe" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return { status: "broken", detectedVersion: null, note: `HTTP ${res.status}` };
    const text = await res.text();
    const match = text.match(/version:\s*["']?([^\s"']+)/i);
    const version = match?.[1] || null;
    return { status: version ? "ok" : "broken", detectedVersion: version, note: "OpenTTD CDN latest.yaml" };
  } catch (err) {
    return {
      status: "broken",
      detectedVersion: null,
      note: err instanceof Error ? err.message : String(err),
    };
  }
}

/** `https://content.luanti.org/packages/Wuzzy/mineclone2/download/` -> Wuzzy/mineclone2 */
function contentDbPackageFromUrl(url: string): { author: string; name: string } | null {
  const match = /content\.luanti\.org\/packages\/([^/]+)\/([^/]+)/i.exec(String(url || ""));
  return match ? { author: match[1], name: match[2] } : null;
}

/** "5.17.0" / "5.10" -> comparable tuple. Non-numeric segments sort as 0. */
function versionTuple(value: string): number[] {
  return String(value || "")
    .replace(/^v/i, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
}

function compareVersionStrings(a: string, b: string): number {
  const left = versionTuple(a);
  const right = versionTuple(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

/**
 * Check a ContentDB overlay against the engine version it will be installed on.
 *
 * Recipes like the Luanti VoxeLibre edition pin the engine to a GitHub release
 * while pulling the game package from ContentDB's `/download/` endpoint, which
 * always serves the newest build. Nothing coordinated the two, so the day
 * ContentDB shipped a release needing a newer engine than our pinned one, the
 * install would break for every new player and nothing here would have noticed
 * — the existing probe only ever looked at the engine repo.
 *
 * ContentDB publishes each release's supported engine range, so the check is a
 * real comparison rather than a guess.
 */
async function probeContentDbOverlay(
  overlayUrl: string,
  engineVersion: string | null
): Promise<ProbeResult> {
  const pkg = contentDbPackageFromUrl(overlayUrl);
  if (!pkg) {
    return { status: "skipped", detectedVersion: null, note: "not a ContentDB package URL" };
  }
  let releases: Array<{
    title?: string;
    min_minetest_version?: { name?: string } | null;
    max_minetest_version?: { name?: string } | null;
  }>;
  try {
    const res = await fetch(
      `https://content.luanti.org/api/packages/${encodeURIComponent(pkg.author)}/${encodeURIComponent(pkg.name)}/releases/`,
      { headers: { "user-agent": "playbound-catalog-probe", accept: "application/json" }, signal: AbortSignal.timeout(8_000) }
    );
    if (!res.ok) {
      return { status: "skipped", detectedVersion: null, note: `ContentDB returned ${res.status}` };
    }
    releases = await res.json();
  } catch (err) {
    // Unreachable is not the same as incompatible; say nothing rather than
    // marking a working game broken because ContentDB had a bad minute.
    return {
      status: "skipped",
      detectedVersion: null,
      note: `ContentDB unreachable: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
  const latest = Array.isArray(releases) ? releases[0] : null;
  if (!latest) return { status: "skipped", detectedVersion: null, note: "no ContentDB releases" };

  // "0.92.1 – Undaunted" -> "0.92.1"; the codename is decoration.
  const detectedVersion = String(latest.title || "").split(/[\s–-]/)[0] || null;
  const min = latest.min_minetest_version?.name || null;
  const max = latest.max_minetest_version?.name || null;

  if (!engineVersion) {
    return { status: "ok", detectedVersion, note: min ? `needs engine >= ${min}` : undefined };
  }
  if (min && compareVersionStrings(engineVersion, min) < 0) {
    return {
      status: "broken",
      detectedVersion,
      note: `ContentDB ${detectedVersion} needs engine >= ${min}, but the pinned engine is ${engineVersion}. New installs will fail.`,
    };
  }
  if (max && compareVersionStrings(engineVersion, max) > 0) {
    return {
      status: "broken",
      detectedVersion,
      note: `ContentDB ${detectedVersion} supports engine <= ${max}, but the pinned engine is ${engineVersion}.`,
    };
  }
  return {
    status: "ok",
    detectedVersion,
    note: `engine ${engineVersion} within ContentDB range${min ? ` (>= ${min}` : ""}${max ? `, <= ${max})` : min ? ")" : ""}`,
  };
}

// A project page can stay up after an author replaces the selected upload.
// Match the launcher's public download buttons. Never choose a different file
// automatically: a press kit or a different disk format can share the page.
async function probeItchUpload(url: string, uploadId: string, version?: string | null): Promise<ProbeResult> {
  const detectedVersion = version || null;
  const inconclusive: ProbeResult = { status: "skipped", detectedVersion, note: "Could not confirm the itch.io download list" };
  try {
    const page = new URL(url);
    if (page.protocol !== "https:" || !page.hostname.endsWith(".itch.io") || page.username || page.password || page.port) {
      return inconclusive;
    }
    const res = await fetch(page.href, {
      headers: { "user-agent": PROBE_UA, accept: "text/html" },
      signal: AbortSignal.timeout(8_000), redirect: "manual",
    });
    if (res.status === 404 || res.status === 410) {
      return {status: "broken", detectedVersion, note: `itch.io page returned HTTP ${res.status}`};
    }
    if (res.status !== 200 || !res.headers.get("content-type")?.includes("text/html")) return inconclusive;
    const html = (await readLimited(res, 2_000_000))?.toString("utf8");
    if (!html) return inconclusive;
    const ids = Array.from(html.matchAll(/data-upload_id=["'](\d+)["']/g), m => m[1]);
    if (!ids.length) return inconclusive;
    return ids.includes(uploadId)
      ? { status: "ok", detectedVersion, note: `itch.io lists upload ${uploadId}` }
      : { status: "broken", detectedVersion, note: `itch.io no longer lists upload ${uploadId}. Review the replacement file, version and launch path.` };
  } catch {
    return inconclusive;
  }
}

// A hand-off may also have an obsolete launcher recipe. Check only the
// actual pinned asset, never a publisher homepage or the repo's latest tag.
export function externalReleaseAsset(url: unknown): string | null {
  return typeof url === "string" && !url.split("/").some(part => part === "." || part === "..") &&
    /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/download\/[\w.+-]+\/[\w.+-]+\.(?:zip|exe|msi|dmg|pkg|tar\.gz|AppImage)$/i.test(url)
    ? url : null;
}

type OverlaySource = { url: string; checksumMd5?: string | null };

/** Verify the exact overlays in install order without repinning a curated mod or patch. */
async function probeOverlaySources(sources: OverlaySource[], version?: string | null): Promise<ProbeResult> {
  const detectedVersion = version || null;
  for (const [index, source] of sources.entries()) {
    const label = index ? `Patch ${index}` : "Overlay";
    if (!source || typeof source.url !== "string" || (index && !/^https:\/\//i.test(source.url))) {
      return { status: "broken", detectedVersion, note: `${label}: missing or insecure package URL` };
    }
    if (isModdbFilePage(source.url)) {
      // A successful HEAD to the HTML page says nothing about its current archive.
      try {
        const file = await resolveModdbOnHost(source.url);
        if (source.checksumMd5 && file.md5.toLowerCase() !== source.checksumMd5.toLowerCase()) {
          return { status: "stale", detectedVersion, note: `${label}: ModDB checksum changed. Review the pinned package.` };
        }
      } catch {
        return { status: "stale", detectedVersion, note: `${label}: could not confirm the ModDB archive.` };
      }
    } else {
      const result = await probeDirectUrl(source.url, version);
      if (result.status !== "ok") return { ...result, note: `${label}: ${result.note}` };
      if (sources.length === 1) return result;
    }
  }
  return { status: "ok", detectedVersion, note: sources.length === 1 ? "Overlay archive confirmed" : `Checked ${sources.length} overlay packages` };
}

export async function probeGameInstall(install: {
  kind?: string | null;
  repo?: string | null;
  assetPattern?: string | null;
  url?: string | null;
  uploadId?: string | null;
  versionLabel?: string | null;
  autoUpdatePinned?: boolean | null;
  overlayUrl?: string | null;
  checksumMd5?: string | null;
  extraOverlays?: OverlaySource[] | null;
}): Promise<ProbeResult> {
  const kind = install.kind || "";
  if (kind === "external" || !kind) {
    return { status: "skipped", detectedVersion: null, note: "external or missing recipe" };
  }
  if (kind === "itch-zip" && install.url && install.uploadId) {
    return probeItchUpload(install.url, install.uploadId, install.versionLabel);
  }
  if (kind === "steamcmd") {
    return {
      status: "skipped",
      detectedVersion: install.versionLabel || null,
      note: "Anonymous SteamCMD depot; version is resolved during install",
    };
  }
  if (kind.startsWith("github") && install.repo) {
    const engine = await probeGithubZip({
      requireGameAsset: Boolean(install.assetPattern),
      repo: install.repo,
      assetPattern: install.assetPattern,
      currentVersion: install.versionLabel,
    });
    /*
     * An engine that resolves fine can still be paired with an overlay that
     * refuses to run on it, and that combination is what a player actually
     * installs. A broken overlay outranks a healthy engine here.
     */
    if (install.overlayUrl && engine.status !== "broken") {
      const overlay = await probeContentDbOverlay(install.overlayUrl, engine.detectedVersion);
      if (overlay.status === "broken") {
        return { ...engine, status: "broken", note: overlay.note };
      }
      if (overlay.note) {
        return { ...engine, note: [engine.note, overlay.note].filter(Boolean).join(" · ") };
      }
    }
    return engine;
  }
  if (kind === "openttd-zip") return probeOpenttdLatest();
  if (kind.startsWith("direct") && install.url?.startsWith(BOMBSQUAD_INDEX)) {
    return probeBombSquadBuilds(install.versionLabel, install.url);
  }
  if (kind.startsWith("direct") && install.url) {
    if (isModdbFilePage(install.url)) return probeModdbFile(install.url, install.versionLabel, install.autoUpdatePinned === false);
    const reach = await probeDirectUrl(install.url, install.versionLabel);
    if (reach.status === "broken") return reach;
    if (install.repo && install.autoUpdatePinned !== false) {
      const gh = await probeGithubZip({
        repo: install.repo,
        requireGameAsset: true,
        assetPattern: install.assetPattern || "\\.(exe|zip)$",
        currentVersion: install.versionLabel,
      });
      // An upstream archive of the sources cannot replace an installer.
      if (gh.status === "skipped") return gh;
      if (gh.status === "updated" || (gh.status === "ok" && gh.patch?.url && gh.detectedVersion !== install.versionLabel)) {
        return {
          ...gh,
          status: gh.detectedVersion && gh.detectedVersion !== install.versionLabel ? "updated" : gh.status,
        };
      }
    }
    return reach;
  }
  if ((kind === "locate-then-zip" || kind === "locate-then-nsis") && install.overlayUrl) {
    return probeOverlaySources([
      { url: install.overlayUrl, checksumMd5: install.checksumMd5 },
      ...(install.extraOverlays || []),
    ], install.versionLabel);
  }
  if (install.repo) {
    return probeGithubZip({
      requireGameAsset: Boolean(install.assetPattern),
      repo: install.repo,
      assetPattern: install.assetPattern,
      currentVersion: install.versionLabel,
    });
  }
  if (install.url) {
    return probeDirectUrl(install.url, install.versionLabel);
  }
  return { status: "skipped", detectedVersion: install.versionLabel || null, note: `Unhandled kind ${kind}` };
}

export async function probeModInstall(mod: {
  downloadKind?: string | null;
  githubRepo?: string | null;
  assetPattern?: string | null;
  directUrl?: string | null;
  detectedVersion?: string | null;
  autoUpdatePinned?: boolean | null;
}): Promise<ProbeResult> {
  const kind = mod.downloadKind || "";
  if (kind === "external") {
    return { status: "skipped", detectedVersion: null, note: "external link" };
  }
  if (kind === "github-zip" && mod.githubRepo) {
    return probeGithubZip({
      repo: mod.githubRepo,
      assetPattern: mod.assetPattern,
      currentVersion: mod.detectedVersion,
    });
  }
  if (kind === "direct-zip" && mod.directUrl) {
    if (isModdbFilePage(mod.directUrl)) return probeModdbFile(mod.directUrl, mod.detectedVersion, mod.autoUpdatePinned === false);
    const reach = await probeDirectUrl(mod.directUrl, mod.detectedVersion);
    if (reach.status === "broken") return reach;
    if (mod.githubRepo && mod.autoUpdatePinned !== false) {
      const gh = await probeGithubZip({
        repo: mod.githubRepo,
        assetPattern: mod.assetPattern || "\\.zip$",
        currentVersion: mod.detectedVersion,
      });
      if (gh.patch?.directUrl && gh.detectedVersion && gh.detectedVersion !== mod.detectedVersion) {
        return { ...gh, status: "updated" };
      }
    }
    return reach;
  }
  return { status: "skipped", detectedVersion: null, note: `Unhandled kind ${kind}` };
}
