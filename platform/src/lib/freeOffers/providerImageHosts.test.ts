import { describe, expect, it } from "vitest";
import { hasRemoteMatch } from "next/dist/shared/lib/match-remote-pattern";
import nextConfig from "../../../next.config";
import { STORE_SLUGS } from "./types";
import { PROVIDER_IMAGE_HOSTS, allProviderImageHosts } from "./providerImageHosts";

/**
 * Free-offer cover images must survive next/image.
 *
 * The bug this guards: Prime Gaming and Alienware Arena were added as providers,
 * returned a `coverImage` for every single live offer, stored them correctly —
 * and rendered nothing, because `images.remotePatterns` in next.config.ts had
 * never learned their CDNs. next/image answers an unlisted host with 400
 * INVALID_IMAGE_OPTIMIZE_REQUEST, so 31 of 36 live offers showed a gradient
 * placeholder while every layer anyone would think to debug looked healthy.
 *
 * Allowlisting a CDN is a different file from adding a provider, which is why it
 * was missed. This test is the only thing that connects them.
 */

const allowed = (host: string) => hasRemoteMatch([], nextConfig.images?.remotePatterns ?? [], new URL("https://" + host + "/cover.jpg"));

describe("free-offer provider image hosts", () => {
  it("has an entry for every store slug", () => {
    // A provider with no recorded host would pass the coverage test below by
    // being invisible to it, which is the one way this guard can rot.
    expect(Object.keys(PROVIDER_IMAGE_HOSTS).sort()).toEqual([...STORE_SLUGS].sort());
  });

  it("records at least one host per provider", () => {
    for (const [store, hosts] of Object.entries(PROVIDER_IMAGE_HOSTS)) {
      expect(hosts.length, `${store} has no recorded image host`).toBeGreaterThan(0);
    }
  });

  it("allowlists every provider image host in next.config remotePatterns", () => {
    const missing: string[] = [];
    for (const [store, hosts] of Object.entries(PROVIDER_IMAGE_HOSTS)) {
      for (const host of hosts) {
        if (!allowed(host)) {
          missing.push(`${store} → ${host}`);
        }
      }
    }
    expect(
      missing,
      `these provider image hosts are not in next.config.ts images.remotePatterns, so ` +
        `next/image will answer 400 and their cards will render blank:\n  ${missing.join("\n  ")}`
    ).toEqual([]);
  });

  it("matches subdomain wildcards but not unrelated hosts", () => {
    expect(allowed("cdn2.unrealengine.com")).toBe(true);
    expect(allowed("m.media-amazon.com")).toBe(true);
    expect(allowed("evil-m.media-amazon.com")).toBe(false);
    expect(allowed("unrealengine.com.attacker.net")).toBe(false);
    expect(allowed("unrealengine.com")).toBe(false);
  });

  it("exposes a flat de-duplicated host list", () => {
    const flat = allProviderImageHosts();
    expect(new Set(flat).size).toBe(flat.length);
    expect(flat).toContain("m.media-amazon.com");
    expect(flat).toContain("media.alienwarearena.com");
  });
});
