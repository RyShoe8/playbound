import { expect, it, vi } from "vitest";
import { boardTopics } from "./board";

const store = vi.hoisted(() => ({ find: vi.fn(), sort: vi.fn() }));
vi.mock("@/lib/catalogPageQuery", () => ({ safeQuery: (fn: () => unknown) => fn() }));
vi.mock("@/lib/models/DiscussionTopic", () => ({ default: store }));
vi.mock("./participants", () => ({ authorPhotos: async () => ({ user: "avatar" }) }));

function topics(rows: object[]) {
  store.find.mockReturnValue({ sort: store.sort });
  store.sort.mockReturnValue({ limit: () => ({ lean: async () => rows }) });
}

it("limits search to the selected edition and separates pinned discussions once", async () => {
  topics([{ _id: 1, isPinned: true, authorId: "user" }, { _id: 2 }]);
  const scope = { gameSlug: "openra", editionSlug: "combined-arms" };
  const page = await boardTopics(scope, { filter: "unanswered", sort: "newest", category: "help", q: "  setup " });
  expect(store.find).toHaveBeenCalledWith({
    ...scope, status: { $ne: "removed" }, category: "help", replyCount: 0, isSolved: false, $text: { $search: "setup" },
  });
  expect(store.sort).toHaveBeenCalledWith({ isPinned: -1, createdAt: -1 });
  expect(page.pinned).toMatchObject([{ _id: "1", image: "avatar" }]);
  expect(page.topics).toMatchObject([{ _id: "2" }]);
});

it("preserves a mod alias for links without duplicating the pinned-only list", async () => {
  topics([{ _id: 3, modSlug: "old-name", isPinned: true }]);
  const scope = { modSlug: { $in: ["new-name", "old-name"] } };
  const page = await boardTopics(scope, { filter: "pinned" });
  expect(store.find).toHaveBeenCalledWith({ ...scope, status: { $ne: "removed" }, isPinned: true });
  expect(page.pinned).toEqual([]);
  expect(page.topics).toMatchObject([{ _id: "3", modSlug: "old-name" }]);
});
