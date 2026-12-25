import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), games: vi.fn(), developers: vi.fn(), editions: vi.fn(), mods: vi.fn(), drafts: vi.fn() }));
vi.mock("next-auth/next", () => ({ getServerSession: mocks.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/developerAccess", () => ({ listManageableGames: mocks.games, listManageableDevelopers: mocks.developers, listManageableEditions: mocks.editions, listManageableMods: mocks.mods }));
vi.mock("@/lib/submissionClaim", () => ({ availableSubmissionDrafts: mocks.drafts, claimSubmissionDraft: vi.fn() }));
import DeveloperDashboard from "./page";
import DeveloperLayout from "./layout";
import { DeveloperPromo } from "@/components/developer/DeveloperPromo";
beforeEach(() => vi.resetAllMocks());
it("shows visitors the promo without looking up private managed games", async () => {
  mocks.session.mockResolvedValue(null);
  expect((await DeveloperDashboard()).type).toBe(DeveloperPromo);
  expect(mocks.games).not.toHaveBeenCalled();
  expect(mocks.developers).not.toHaveBeenCalled();
  expect(mocks.drafts).not.toHaveBeenCalled();
  expect((await DeveloperLayout({ children: "promo" })).props.children).toBe("promo");
});
it("preserves the signed-in dashboard", async () => {
  mocks.session.mockResolvedValue({ user: { id: "creator" } });
  mocks.games.mockResolvedValue([]);
  mocks.developers.mockResolvedValue([]);
  mocks.editions.mockResolvedValue([]);
  mocks.mods.mockResolvedValue([]);
  mocks.drafts.mockResolvedValue([]);
  expect((await DeveloperDashboard()).type).toBe("div");
  expect(mocks.games).toHaveBeenCalledWith("creator");
  expect(mocks.drafts).toHaveBeenCalledWith("creator");
});
