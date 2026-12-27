import DiscussionTopic from "@/lib/models/DiscussionTopic";
import { safeQuery } from "@/lib/catalogPageQuery";
import { authorPhotos } from "./participants";

export type BoardQuery = { category?: string; sort?: string; filter?: string; q?: string };

// Only the caller supplies the entity scope. The URL can narrow it but never
// select another game's discussions or change the moderation filter.
export async function boardTopics(scope: Record<string, unknown>, query: BoardQuery) {
  const { filter = "all", sort = "activity", category } = query;
  const q = query.q?.trim();
  const mongoQuery: Record<string, unknown> = { ...scope, status: { $ne: "removed" } };
  if (category && category !== "all") mongoQuery.category = category;
  if (filter === "unanswered") {
    mongoQuery.replyCount = 0;
    mongoQuery.isSolved = false;
  } else if (filter === "solved") {
    mongoQuery.isSolved = true;
  } else if (filter === "pinned") {
    mongoQuery.isPinned = true;
  }
  if (q) mongoQuery.$text = { $search: q };

  let sortSpec: Record<string, 1 | -1> = { isPinned: -1, lastReplyAt: -1, createdAt: -1 };
  if (sort === "newest") sortSpec = { isPinned: -1, createdAt: -1 };
  else if (sort === "replies") sortSpec = { isPinned: -1, replyCount: -1, lastReplyAt: -1 };

  const all = await safeQuery(
    () => DiscussionTopic.find(mongoQuery).sort(sortSpec).limit(40).lean(),
    []
  );
  const photos = await authorPhotos(all).catch(() => ({} as Record<string, string>));
  const mapTopic = (t: (typeof all)[number]) => ({
    _id: String(t._id),
    slug: t.slug,
    ...("modSlug" in scope ? { modSlug: t.modSlug } : {}),
    title: t.title,
    category: t.category,
    replyCount: t.replyCount,
    viewCount: t.viewCount,
    isPinned: Boolean(t.isPinned),
    isSolved: Boolean(t.isSolved),
    status: t.status,
    lastReplyAt: t.lastReplyAt,
    createdAt: t.createdAt,
    authorUsername: t.authorUsername,
    image: photos[String(t.authorId)],
    lastReplyUsername: t.lastReplyUsername,
  });

  const topics = all.map(mapTopic);
  if (filter === "pinned") return { topics, pinned: [] };
  return {
    topics: topics.filter(topic => !topic.isPinned),
    pinned: topics.filter(topic => topic.isPinned),
  };
}
