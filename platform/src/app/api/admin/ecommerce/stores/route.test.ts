import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ auth: vi.fn(), update: vi.fn(), invalidate: vi.fn() }));
vi.mock("@/lib/requireAdmin", () => ({ requireAdminSession: mock.auth, requireAdminViewSession: mock.auth }));
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
vi.mock("@/lib/models/StoreProvider", () => ({ default: { updateOne: mock.update } }));
vi.mock("@/lib/models/IngestionLog", () => ({ default: {} }));
vi.mock("@/lib/commerce/ensureStores", () => ({ ensureCommerceStores: vi.fn() }));
vi.mock("next/cache", () => ({ revalidateTag: mock.invalidate }));
import { PATCH } from "./route";

const request = (body: unknown) => new Request("https://test/api/admin/ecommerce/stores", {
  method: "PATCH", body: JSON.stringify(body),
});
beforeEach(() => { vi.resetAllMocks(); mock.auth.mockResolvedValue({ error: null }); mock.update.mockResolvedValue({ modifiedCount: 1 }); });

it.each([true, false])("invalidates affiliate links immediately when the switch becomes %s, without replacing the campaign", async enabled => {
  expect((await PATCH(request({ slug: "ebay", affiliateDefault: enabled }))).status).toBe(200);
  expect(mock.update).toHaveBeenCalledWith({ slug: "ebay" }, { $set: { affiliateDefault: enabled } }, { upsert: false });
  expect(mock.invalidate).toHaveBeenCalledWith("store-affiliates", { expire: 0 });
});
it("does not invalidate on a failed settings write", async () => {
  mock.update.mockRejectedValue(new Error("write failed"));
  await expect(PATCH(request({ slug: "ebay", affiliateDefault: true }))).rejects.toThrow("write failed");
  expect(mock.invalidate).not.toHaveBeenCalled();
});
it("rejects unauthorized changes before updating or invalidating", async () => {
  mock.auth.mockResolvedValue({ error: Response.json({}, { status: 403 }) });
  expect((await PATCH(request({ slug: "ebay", affiliateDefault: true }))).status).toBe(403);
  expect(mock.update).not.toHaveBeenCalled();
  expect(mock.invalidate).not.toHaveBeenCalled();
});
