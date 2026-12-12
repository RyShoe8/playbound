import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ connect: vi.fn(), rows: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: mocks.connect, onDbConnected: vi.fn() }));
vi.mock("mongoose", () => ({ default: { connection: { db: { collection: () => ({ find: () => ({ toArray: mocks.rows }) }) } } } }));
import { ensureCatalogIntegrations } from "./overlayLoader";
import { catalogIntegrations, invalidateCatalogIntegrations } from "./overlay";

beforeEach(() => {
  vi.clearAllMocks();
  invalidateCatalogIntegrations();
  mocks.connect.mockResolvedValue(undefined);
  mocks.rows.mockResolvedValue([{ slug: "example", integrations: { playerCounter: { provider: "steam-concurrent", appId: 630 } } }]);
});

it("loads dynamic counts even when a cached game read skipped DB hooks", async () => {
  await ensureCatalogIntegrations();
  expect(catalogIntegrations("example")?.playerCounter?.appId).toBe(630);
  expect(mocks.connect).toHaveBeenCalledTimes(1);
  expect(mocks.rows).toHaveBeenCalledTimes(1);
});

it("reuses the current snapshot and reloads after invalidation", async () => {
  await ensureCatalogIntegrations();
  await ensureCatalogIntegrations();
  expect(mocks.rows).toHaveBeenCalledTimes(1);
  invalidateCatalogIntegrations();
  await ensureCatalogIntegrations();
  expect(mocks.rows).toHaveBeenCalledTimes(2);
});
