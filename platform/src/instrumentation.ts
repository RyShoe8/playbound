/**
 * Next.js calls register() once per server instance.
 *
 * Catalog integrations (per-game multiplayer, party, couch, server and
 * player-count wiring) load on database connect so the synchronous registry
 * lookups can read them. See lib/integrations/overlay.ts.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerCatalogIntegrationsLoader } = await import("@/lib/integrations/overlayLoader");
    registerCatalogIntegrationsLoader();
  }
}
