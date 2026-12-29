import { describe, it, expect, vi, afterEach } from "vitest";
import { externalReleaseAsset, probeDirectUrl, probeGameInstall, probeGithubZip } from "./catalogVersionProbe";

/**
 * These encode the failures that made the previous probe untrustworthy: it
 * called throttling and transient network blips "broken", which filled
 * admin/version-issues with healthy games and would now also hide their
 * install buttons.
 */

function response({ ok, status, headers = {}, body = {} }: {
  ok: boolean;
  status: number;
  headers?: Record<string, string>;
  body?: unknown;
}) {
  return {
    ok,
    status,
    headers: { get: (h: string) => headers[h.toLowerCase()] ?? null },
    json: async () => body,
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("probeDirectUrl", () => {
  it("passes a URL that answers HEAD", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ ok: true, status: 200 })));
    expect((await probeDirectUrl("https://x.test/a.zip")).status).toBe("ok");
  });

  it("accepts a host that rejects HEAD but serves a ranged GET", async () => {
    // SourceForge and friends behave exactly this way.
    let call = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        call++;
        return call === 1 ? response({ ok: false, status: 405 }) : response({ ok: true, status: 206 });
      })
    );
    expect((await probeDirectUrl("https://x.test/a.zip")).status).toBe("ok");
  });

  it.each([200, 206, 404])("cancels GET response bodies after inspecting HTTP %s", async status => {
    const cancel = vi.fn(async () => undefined);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(response({ ok: false, status: 405 }))
      .mockResolvedValueOnce({ ok: status < 400, status, body: { cancel } }));
    expect((await probeDirectUrl("https://x.test/large.zip")).status).toBe(status < 400 ? "ok" : "broken");
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("retries a dropped connection instead of believing the first blip", async () => {
    let call = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        call++;
        if (call <= 2) throw new Error("fetch failed");
        return response({ ok: true, status: 200 });
      })
    );
    const r = await probeDirectUrl("https://flaky.test/a.zip");
    expect(r.status).toBe("ok");
    expect(call).toBeGreaterThan(1);
  });

  it.each([
    new TypeError("fetch failed"),
    new DOMException("The operation was aborted due to timeout", "TimeoutError"),
  ])("keeps exhausted transport failures inconclusive: %s", async (error) => {
    const fetch = vi.fn().mockRejectedValue(error);
    vi.stubGlobal("fetch", fetch);
    const result = await probeDirectUrl("https://unreachable.test/a.zip", "v1");
    expect(result.status).toBe("skipped");
    expect(result.detectedVersion).toBe("v1");
    expect(result.note).toContain(error.message);
    expect(result.note).toContain("3 attempts");
    expect(result.patch).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it.each(["not a URL", "file:///game.zip", "ftp://x.test/game.zip"])("rejects an invalid recipe URL: %s", async (url) => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await probeDirectUrl(url)).status).toBe("broken");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not hide a confirmed missing file after a transport failure", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValue(response({ ok: false, status: 404 }));
    vi.stubGlobal("fetch", fetch);
    expect(await probeDirectUrl("https://gone.test/a.zip", "v1")).toEqual({
      status: "broken", detectedVersion: "v1", note: "HTTP 404",
    });
  });

  it("keeps a failed GET fallback inconclusive even when HEAD rejects the URL", async () => {
    const fetch = vi.fn(async (_url: string, init: RequestInit) => {
      if (init.method === "HEAD") return response({ ok: false, status: 404 });
      throw new TypeError("fetch failed");
    });
    vi.stubGlobal("fetch", fetch);
    expect((await probeDirectUrl("https://cdn.test/a.zip")).status).toBe("skipped");
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("treats HTTP request timeout as inconclusive", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ ok: false, status: 408 })));
    expect((await probeDirectUrl("https://busy.test/a.zip")).status).toBe("skipped");
  });

  it("treats a throttled host as skipped, not broken", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ ok: false, status: 429 })));
    expect((await probeDirectUrl("https://busy.test/a.zip")).status).toBe("skipped");
  });

  it("treats a server error as skipped, not broken", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ ok: false, status: 503 })));
    expect((await probeDirectUrl("https://down.test/a.zip")).status).toBe("skipped");
  });

  it("treats a retired vhost (421) as skipped, not broken", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ ok: false, status: 421 })));
    expect((await probeDirectUrl("https://mrboom.mumble.info/")).status).toBe("skipped");
  });

  it.each([404, 410])("still reports a genuine HTTP %s as broken", async (status) => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ ok: false, status })));
    expect((await probeDirectUrl("https://gone.test/a.zip")).status).toBe("broken");
  });
});

describe("probeGithubZip", () => {
  it("does not promote an inconclusive zipball check to a verified update", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(response({ ok: true, status: 200, body: { tag_name: "v2", assets: [] } }))
      .mockRejectedValue(new TypeError("fetch failed")));
    const result = await probeGithubZip({ repo: "a/b", currentVersion: "v1" });
    expect(result.status).toBe("skipped");
    expect(result.detectedVersion).toBe("v1");
    expect(result.patch).toBeUndefined();
  });
  it("resolves a release asset matching the pattern", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response({
          ok: true,
          status: 200,
          body: {
            tag_name: "v2.0",
            assets: [{ name: "Game-win64.zip", browser_download_url: "https://x.test/g.zip" }],
          },
        })
      )
    );
    const r = await probeGithubZip({ repo: "a/b", assetPattern: "win64\\.zip$" });
    expect(["ok", "updated"]).toContain(r.status);
    expect(r.detectedVersion).toBe("v2.0");
  });

  it("never reports broken when GitHub is rate limiting", async () => {
    // The single most important case: a throttled cron run must not mark the
    // catalog broken and hide working install buttons.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response({ ok: false, status: 403, headers: { "x-ratelimit-remaining": "0" } })
      )
    );
    const r = await probeGithubZip({ repo: "a/b", assetPattern: "\\.zip$" });
    expect(r.status).toBe("skipped");
    expect(r.note).toMatch(/rate limit/i);
  });

  it("treats a rejected token as unknown rather than broken", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ ok: false, status: 401 })));
    const r = await probeGithubZip({ repo: "a/b" });
    expect(r.status).toBe("skipped");
  });
});

describe("probeGameInstall", () => {
  const desktop = { kind: "github-zip", repo: "TES3MP/TES3MP", assetPattern: "^tes3mp\\.Win64\\.release\\.[0-9.]+\\.zip$", versionLabel: "tes3mp-0.8.1" };
  const latest = { tag_name: "tes3mp-0.8.1-vr", assets: [{ name: "tes3mp.Win64.release.0.8.1.VR.client.zip" }] };
  const stable = { tag_name: "tes3mp-0.8.1", assets: [{ name: "tes3mp.Win64.release.0.8.1.zip", browser_download_url: "https://example.org/client.zip" }] };
  it.each(["locate-then-zip","locate-then-nsis"])("checks the pinned %s overlay", async kind => {
    const fetch = vi.fn().mockResolvedValue(response({ok:true,status:200}));
    vi.stubGlobal("fetch", fetch);
    const overlayUrl = kind === "locate-then-nsis" ? "https://example.org/vr.exe" : "https://example.org/OpenEnroth.zip";
    const result = await probeGameInstall({kind,overlayUrl,repo:"org/other",versionLabel:"nightly"});
    expect(result.status).toBe("ok");
    expect(fetch).toHaveBeenCalledWith(overlayUrl,expect.objectContaining({method:"HEAD"}));
    expect(result.patch).toBeUndefined();
  });

  it.each(["direct-zip","locate-then-zip"])("never substitutes a source archive for a %s release", async kind => {
    const fetch = vi.fn();
    if (kind === "direct-zip") fetch.mockResolvedValueOnce(response({ok:true,status:200}));
    fetch.mockResolvedValueOnce(response({ok:true,status:200,body:latest}))
      .mockResolvedValueOnce(response({ok:true,status:200,body:[latest]}));
    vi.stubGlobal("fetch", fetch);
    const result = await probeGameInstall({...desktop,kind,url:"https://example.org/client.zip"});
    expect(result.status).toBe("skipped");
    expect(result.patch).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(kind === "direct-zip" ? 3 : 2);
  });

  it("selects the same stable desktop asset as the launcher when latest is VR", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ok: true, status: 200, body: latest}))
      .mockResolvedValueOnce(response({ok: true, status: 200, body: [
        latest, {...stable, tag_name: "preview", prerelease: true}, {...stable, tag_name: "draft", draft: true}, stable,
      ]}));
    vi.stubGlobal("fetch", fetch);
    expect(await probeGameInstall(desktop)).toMatchObject({
      status: "ok", detectedVersion: stable.tag_name, patch: {url: stable.assets[0].browser_download_url},
    });
    expect(fetch.mock.calls[1][0]).toMatch(/releases\?per_page=10$/);
  });
  it.each([200, 429])("keeps the game package intact after an unmatched or throttled lookback (%s)", async status => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ok: true, status: 200, body: latest}))
      .mockResolvedValueOnce(response({ok: status === 200, status, body: [latest]}));
    vi.stubGlobal("fetch", fetch);
    const result = await probeGameInstall(desktop);
    expect(result).toMatchObject({status: "skipped", detectedVersion: desktop.versionLabel});
    expect(result.patch).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each(["direct-installer", "direct-zip"])("propagates inconclusive transport checks for %s", async (kind) => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    expect((await probeGameInstall({ kind, url: "https://cdn.test/game.zip", versionLabel: "v1" })).status).toBe("skipped");
  });
  it("recognises anonymous SteamCMD recipes without calling them broken", async () => {
    const r = await probeGameInstall({
      kind: "steamcmd",
      versionLabel: "Anonymous SteamCMD",
    });
    expect(r.status).toBe("skipped");
    expect(r.detectedVersion).toBe("Anonymous SteamCMD");
    expect(r.note).toMatch(/anonymous SteamCMD/i);
  });
});

describe("pinned itch.io packages", () => {
  const install = { kind: "itch-zip", url: "https://retrodnagames.itch.io/amiga-1942",
    uploadId: "20487995", versionLabel: "1.0.4" };
  const html = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/html" } });

  it("checks the exact upload even when the project page and other downloads still work", async () => {
    const page = `<a data-upload_id="20487998">HDD</a><a data-upload_id='20487995'>Floppy</a>`;
    const fetch = vi.fn().mockResolvedValueOnce(html(page)).mockResolvedValueOnce(html(page));
    vi.stubGlobal("fetch", fetch);
    expect(await probeGameInstall(install)).toMatchObject({status: "ok", detectedVersion: "1.0.4"});
    const missing = await probeGameInstall({...install, uploadId: "20364440", repo: "example/game"});
    expect(missing.status).toBe("broken");
    expect(missing.note).toContain("20364440");
    expect(missing.patch).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([403, 429, 502, 200])("leaves the recipe alone without a usable list (%s)", async status => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(html("Unavailable", status)));
    expect(await probeGameInstall(install)).toMatchObject({status: "skipped", detectedVersion: "1.0.4"});
  });

  it("does not diagnose truncated content or follow unexpected hosts", async () => {
    const fetch = vi.fn().mockResolvedValue(html('<a data-upload_id="123">' + " ".repeat(2_000_000)));
    vi.stubGlobal("fetch", fetch);
    expect((await probeGameInstall(install)).status).toBe("skipped");
    expect((await probeGameInstall({...install, url:"https://abc.itch.io.example.org/"})).status).toBe("skipped");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

it("checks only pinned external release binaries", () => {
  const repo = "https://github.com/ostoich/caesar4-mac";
  const url = repo + "/releases/download/v1.0/Caesar.IV.Installer.zip";
  expect(externalReleaseAsset(url)).toBe(url);
  for (const value of [undefined, repo, repo + "/releases/latest", url + ".html",
    url.replace("github.com", "github.com.example"), url.replace("https:", "http:"), url + "?token=x"]) {
    expect(externalReleaseAsset(value)).toBeNull();
  }
});

it("reports an unavailable direct patch without replacing the primary overlay URL", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(response({ok:true, status:200}))
    .mockResolvedValue(response({ok:false, status:404}));
  vi.stubGlobal("fetch", fetch);
  const result = await probeGameInstall({
    kind: "locate-then-zip", versionLabel: "1.0", overlayUrl: "https://example.org/mod.zip",
    extraOverlays: [{ url: "https://example.org/patch.zip" }],
  });
  expect(result).toMatchObject({ status: "broken", detectedVersion: "1.0", note: expect.stringMatching(/^Patch 1:/) });
  expect(result.patch).toBeUndefined();
});
