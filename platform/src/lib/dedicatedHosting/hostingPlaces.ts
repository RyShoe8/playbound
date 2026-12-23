import { regionMapPoint } from "@/components/hosting/HostingRegionMap";
import type { HostingPlace } from "@/components/hosting/HostingFlow";

type Region = { key: string; label: string; salesEnabled: boolean; latitude?: number | null; longitude?: number | null };

/** Every location on sale, once, with what the map and the ping estimate need. */
export function hostingPlaces(tiers: { tier: { regions: Region[] } }[], plans: { region: string }[]): HostingPlace[] {
  const onSale = new Set(plans.map((p) => p.region));
  const places = new Map<string, HostingPlace>();
  for (const { tier } of tiers)
    for (const r of tier.regions) {
      if (!onSale.has(r.key) || places.has(r.key)) continue;
      const lat = r.latitude ?? null;
      const lon = r.longitude ?? null;
      places.set(r.key, { key: r.key, label: r.label, lat, lon, point: lat === null || lon === null ? null : regionMapPoint(lat, lon) });
    }
  return [...places.values()];
}
