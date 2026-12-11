import { describe, expect, it } from "vitest";
import { probeSourceRevision, revisionArtifactId, revisionVersion } from "./sourceRevision";

const respond = (status: number, headers: Record<string, string>) =>
  (async () => new Response(status === 206 ? "x" : null, { status, headers })) as unknown as typeof fetch;

describe("source revision", () => {
  it("reads the full size from a ranged response", async () => {
    const result = await probeSourceRevision("https://example.com/a.zip", respond(206, {
      "content-range": "bytes 0-0/7033085768", "last-modified": "Thu, 10 Dec 2026 06:41:24 GMT",
    }));
    expect(result).toEqual({ sizeBytes: 7033085768, lastModified: "Thu, 10 Dec 2026 06:41:24 GMT" });
  });

  it("falls back to content-length when Range is ignored", async () => {
    const result = await probeSourceRevision("https://example.com/a.zip", respond(200, { "content-length": "42" }));
    expect(result).toEqual({ sizeBytes: 42, lastModified: null });
  });

  it("returns null for errors", async () => {
    expect(await probeSourceRevision("https://example.com/a.zip", respond(403, {}))).toBeNull();
  });

  it("dates the new version from Last-Modified", () => {
    expect(revisionVersion("Thu, 10 Dec 2026 06:41:24 GMT")).toBe("2026-12-10");
  });

  it("swaps the version inside launcher ids and appends otherwise", () => {
    expect(revisionArtifactId("wc--rtx--2026-12-03--Wing-Commander-RTX.zip", "2026-12-03", "2026-12-10"))
      .toBe("wc--rtx--2026-12-10--Wing-Commander-RTX.zip");
    expect(revisionArtifactId("wing-commander", "2026-12-03", "2026-12-10")).toBe("wing-commander--2026-12-10");
  });
});
