import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { TopicGuide, metadataFor } from "./TopicGuide";
import { guideInventory, answersFor } from "@/lib/publicFacts/store";
import { ReviewedAnswers } from "@/components/catalog/ReviewedAnswers";
import type { Game } from "@/lib/data/types";

const db = vi.hoisted(() => ({ read: vi.fn(), game: { title: "Example", slug: "example", status: "published" } }));
vi.mock("@/lib/catalog", () => ({ getGame: () => db.game }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/models/CatalogEvidence", () => ({ default: {
  find: () => ({ select: () => ({ lean: db.read, sort: () => ({ lean: db.read }) }) }),
} }));
const params = Promise.resolve({ slug: "example" });
const game = db.game as Game;
const record = {
  scope: { game: "example", entity: "game", target: "example", topic: "fixes", platform: "All" },
  live: { kind: "documented", version: "", observed: "2026-05-01", expires: "2026-06-01",
    answer: "Check the launcher settings.", limitations: "Single player only.", source: "https://example.org/manual",
    sourceLabel: "Manual", details: ["Open settings", "Choose display", "Check resolution"], guide: true,
    author: "privateAuthor", reviewer: "privateReviewer", published: "2026-05-02T12:00:00.000Z" },
  draft: { answer: "privateDraft" },
};
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.resetAllMocks(); });
function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-05-10"));
  vi.stubEnv("MONGODB_URI", "mock");
  vi.stubEnv("PLAYBOUND_FACT_GAMES", "");
  vi.stubEnv("PLAYBOUND_ANSWER_GAMES", "example");
  db.read.mockResolvedValue([record]);
}
it("uses the same approved answer on the hub, guide and sitemap during panel rollback", async () => {
  setup();
  const url = "/games/example/fixes";
  expect(await guideInventory([game])).toHaveLength(1);
  const hub = renderToStaticMarkup(await ReviewedAnswers({ game }));
  expect(hub).toContain('href="' + url + '"');
  const html = renderToStaticMarkup(await TopicGuide({ params, topic: "fixes" }));
  expect(html).toContain("Check resolution");
  expect(html).toContain("https://example.org/manual");
  expect(html + hub).not.toMatch(/privateAuthor|privateReviewer|privateDraft/);
  expect(String((await metadataFor({params}, "fixes")).alternates?.canonical)).toContain(url);
});
it("withdraws expired guides and distinguishes an outage from a missing guide", async () => {
  setup();
  vi.setSystemTime(new Date("2026-06-01"));
  expect(await guideInventory([game])).toHaveLength(0);
  await expect(TopicGuide({ params, topic: "fixes" })).rejects.toThrow(/404/);
  db.read.mockRejectedValue(new Error("outage"));
  await expect(TopicGuide({ params, topic: "fixes" })).rejects.toThrow("outage");
  vi.stubEnv("PLAYBOUND_ANSWER_GAMES", "");
  expect(await answersFor({ game }, true)).toEqual([]);
});
