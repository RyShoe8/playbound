import { it, expect, vi } from "vitest";
import { setupDownload, acceptsDownload, installer } from "./ubuntuDownload";
it("bounds Ubuntu downloads by time and content without placing pairing secrets in the file", () => {
  vi.stubEnv("NEXTAUTH_SECRET", "fixture");
  try {
    const d = setupDownload(1000);
    const query = new URL(d.url, "https://playbound.club").searchParams;
    expect(acceptsDownload(query, 1001)).toBe(true);
    expect(acceptsDownload(query, d.expires)).toBe(false);
    query.set("expires", String(d.expires - 100));
    expect(acceptsDownload(query, 1001)).toBe(false);
    expect(installer.startsWith("#!/bin/bash")).toBe(true);
    expect(installer).not.toContain("fixture");
  } finally {
    vi.unstubAllEnvs();
  }
});
