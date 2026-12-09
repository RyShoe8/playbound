/**
 * Catalog `integrations` blocks, held in memory so the synchronous registry
 * lookups (getMultiplayerAdapter, canUseCouch, getHostableGame, …) can consult
 * the catalog before their code defaults.
 *
 * No database code here, so client-reachable registries can import it (on the
 * client it is simply empty). overlayLoader.ts fills it on the server, on
 * database connect; until it has loaded, lookups fall back to the code
 * registries, which is exactly the behaviour before this existed.
 */
import { parseCatalogIntegrations, type CatalogIntegrations } from "./catalogConfig";

let bySlug = new Map<string, CatalogIntegrations>();
let loadedAt = 0;

/** The catalog's integrations for a game, if it has any. */
export function catalogIntegrations(slug: string | null | undefined): CatalogIntegrations | null {
  if (!slug) return null;
  return bySlug.get(String(slug).toLowerCase()) ?? null;
}

/** Every game with a catalog integrations block (for registries that list games). */
export function catalogIntegrationEntries(): Array<[string, CatalogIntegrations]> {
  return [...bySlug.entries()];
}

/** Replace the snapshot. Tests and the loader use this. */
export function setCatalogIntegrations(entries: Iterable<[string, unknown]>): void {
  const next = new Map<string, CatalogIntegrations>();
  for (const [slug, raw] of entries) {
    const parsed = parseCatalogIntegrations(raw);
    if (parsed) next.set(String(slug).toLowerCase(), parsed);
  }
  bySlug = next;
  loadedAt = Date.now();
}

/** Force the next connect to reload (after an admin or pipeline write). */
export function invalidateCatalogIntegrations(): void {
  loadedAt = 0;
}

/** When the snapshot was last loaded (0 = never or invalidated). */
export function catalogIntegrationsLoadedAt(): number {
  return loadedAt;
}

