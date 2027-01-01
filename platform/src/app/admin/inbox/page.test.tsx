import { expect, it, vi } from "vitest";
import AdminInboxPage from "./page";

const mocks = vi.hoisted(() => ({
  view: vi.fn(), db: vi.fn(), reports: vi.fn(async () => []), count: vi.fn(async () => 0),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: () => { throw Error("redirect"); } }));
vi.mock("@/lib/requireAdmin", () => ({ requireAdminViewSession: mocks.view }));
vi.mock("@/lib/db", () => ({ default: mocks.db }));
vi.mock("@/lib/models/BugReport", () => ({ default: { countDocuments: mocks.count } }));
vi.mock("@/lib/models/GameSubmission", () => ({ default: { countDocuments: mocks.count } }));
vi.mock("@/lib/models/CatalogGame", () => ({ default: { countDocuments: mocks.count } }));
vi.mock("@/lib/models/CatalogMod", () => ({ default: { countDocuments: mocks.count } }));
vi.mock("@/lib/integrations/report.server", () => ({ loadIntegrationReports: mocks.reports }));
vi.mock("@/lib/integrations/runs.server", () => ({ recentRunCounts: async () => ({done:0, failed:0}) }));

it("gates the inbox before fetching any counts or reports", async () => {
  mocks.view.mockResolvedValueOnce({ error: true });
  await expect(AdminInboxPage()).rejects.toThrow("redirect");
  expect(mocks.db).not.toHaveBeenCalled();
  expect(mocks.count).not.toHaveBeenCalled();
  expect(mocks.reports).not.toHaveBeenCalled();
  mocks.view.mockResolvedValueOnce({ session: { user: { id: "viewer", role: "admin_viewer" } } });
  await AdminInboxPage();
  expect(mocks.reports).toHaveBeenCalledOnce();
});
