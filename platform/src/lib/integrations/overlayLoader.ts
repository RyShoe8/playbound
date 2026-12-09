/**
 * Server side of overlay.ts: loads every catalog `integrations` block on
 * database connect. Registered from instrumentation.ts so it runs on every
 * Node server instance without any registry importing database code.
 */
import mongoose from "mongoose";
import { onDbConnected } from "@/lib/db";
import { catalogIntegrationsLoadedAt, setCatalogIntegrations } from "./overlay";

const STALE_MS = 60_000;
let inFlight: Promise<void> | null = null;

async function load(): Promise<void> {
  const collection = mongoose.connection.db?.collection("cataloggames");
  if (!collection) return;
  const docs = await collection
    .find({ integrations: { $type: "object" } }, { projection: { slug: 1, integrations: 1 } })
    .toArray();
  setCatalogIntegrations(docs.map((d) => [String(d.slug), d.integrations] as [string, unknown]));
}

export function refreshCatalogIntegrations(): Promise<void> {
  if (!inFlight) {
    inFlight = load()
      .catch((err) => console.warn("[integrations] catalog load failed:", err instanceof Error ? err.message : err))
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

let registered = false;
export function registerCatalogIntegrationsLoader(): void {
  if (registered) return;
  registered = true;
  onDbConnected(async () => {
    const loadedAt = catalogIntegrationsLoadedAt();
    if (loadedAt === 0) return refreshCatalogIntegrations();
    if (Date.now() - loadedAt > STALE_MS) void refreshCatalogIntegrations();
  });
}
