import { beforeEach, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  createIndex: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn(),
  countDocuments: vi.fn().mockResolvedValue(2), findOne: vi.fn(),
  exists: vi.fn().mockResolvedValue(true), user: vi.fn().mockResolvedValue("player"),
  rate: vi.fn().mockResolvedValue({ok:true}),
}));
vi.mock("@/lib/db", () => ({default: async () => ({connection:{collection:()=>db}})}));
vi.mock("@/lib/models/CatalogGame", () => ({default:{exists: db.exists}}));
vi.mock("@/lib/presenceAuth", () => ({getPresenceUserId: db.user}));
vi.mock("@/lib/discussion/rateLimit", () => ({checkRateLimit: db.rate}));
import { GET, POST } from "@/app/api/games/[slug]/checkin/route";

const origin = "https://playbound.club";
const context = (slug = "wild-rift") => ({params: Promise.resolve({slug})});
const post = (action: string, from = origin) => new Request(origin, {
  method:"POST", headers: {origin:from, "content-type":"application/json"}, body:JSON.stringify({action}),
});
beforeEach(() => vi.clearAllMocks());
it("does not count a page visit, exposes no identities and filters expired rows immediately", async () => {
  db.user.mockResolvedValueOnce(null);
  const response = await GET(new Request(origin), context());
  expect(await response.json()).toEqual({count:2, signedIn:false, until:null});
  expect(db.countDocuments).toHaveBeenCalledWith({slug:"wild-rift", expiresAt:{$gt:expect.any(Date)}});
  expect(db.updateOne).not.toHaveBeenCalled();
  expect(db.findOne).not.toHaveBeenCalled();
});
it("refuses anonymous, cross-origin, invalid, throttled and non-public starts", async () => {
  db.user.mockResolvedValueOnce(null);
  expect((await POST(post("start"), context())).status).toBe(401);
  expect((await POST(post("start","https://example.org"), context())).status).toBe(403);
  expect((await POST(post("start"), context("other"))).status).toBe(404);
  expect((await POST(post("unknown"), context())).status).toBe(400);
  db.exists.mockResolvedValueOnce(null);
  expect((await POST(post("start"), context())).status).toBe(404);
  db.rate.mockResolvedValueOnce({ok:false});
  expect((await POST(post("start"), context())).status).toBe(429);
  expect(db.updateOne).not.toHaveBeenCalled();
});
it("keeps one entry per account and an old tab can only stop its own game", async () => {
  const slug = "pokemon-dawn-of-darkness";
  const result = await POST(post("start"), context(slug));
  expect(result.status).toBe(200);
  expect(db.updateOne.mock.calls[0][1].$set.slug).toBe(slug);
  expect(db.countDocuments.mock.calls[0][0].slug).toBe(slug);
  expect(db.createIndex).toHaveBeenCalledWith({expiresAt:1},{expireAfterSeconds:0});
  const [selector, update] = db.updateOne.mock.calls[0];
  expect(selector).toEqual({_id:"player"});
  expect(update.$set.expiresAt.getTime() - db.countDocuments.mock.calls[0][0].expiresAt.$gt.getTime()).toBe(900000);
  await POST(post("stop"), context("pixreveal"));
  expect(db.deleteOne).toHaveBeenCalledWith({_id:"player", slug:"pixreveal"});
});
