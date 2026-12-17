// Optional build-time enrichment. Only published media IDs leave the server.
// No catalog writes, no external metadata requests during page rendering.
import { MongoClient } from "mongodb";
import { writeFile } from "node:fs/promises";
import dates from "../src/lib/data/youtubePublished.json";
import { youtubeVideoKey } from "../src/lib/videoMetadata";

async function refresh() {
  const key = process.env.YOUTUBE_API_KEY;
  const uri = process.env.MONGODB_URI;
  if (!key || !uri) return;
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, timeoutMS: 10000 });
  const missing = new Set<string>();
  function collect(urls?: string[]) {
    for (const url of urls ?? []) {
      const id = youtubeVideoKey(url);
      if (id && !Object.hasOwn(dates, id)) missing.add(id);
    }
  }
  try {
    const db = client.db();
    const [games, gear] = await Promise.all([
      db.collection("cataloggames").find({status:"published"}, {projection:{slug:1,videos:1}}).toArray(),
      db.collection("gears").find({status:"published"}, {projection:{videos:1}}).toArray(),
    ]);
    for (const row of [...games, ...gear]) collect(row.videos);
    const editions = await db.collection("editions").find({
      gameSlug: { $in: games.map(g => g.slug) }, visibility:"public", status: { $in:["active","coming_soon"] },
    }, {projection:{"branding.videos":1}}).toArray();
    for (const row of editions) collect(row.branding?.videos);
  } finally {
    await client.close();
  }
  const ids = [...missing];
  const verified: Record<string,string> = { ...dates };
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    const params = new URLSearchParams({ part:"snippet,status", id:batch.join(","), fields:"items(id,snippet(publishedAt),status(privacyStatus,embeddable))" });
    const response = await fetch("https://www.googleapis.com/youtube/v3/videos?" + params, {
      headers: { "X-Goog-Api-Key": key }, signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) {
      console.warn("[videos] YouTube HTTP", response.status);
      break;
    }
    const result = await response.json();
    for (const item of result.items ?? []) {
      const time = item.snippet?.publishedAt;
      if (batch.includes(item.id) && item.status?.privacyStatus === "public" && item.status.embeddable &&
          typeof time === "string" && Date.parse(time) <= Date.now()) verified[item.id] = time;
    }
  }
  const added = Object.keys(verified).length - Object.keys(dates).length;
  if (added) await writeFile("src/lib/data/youtubePublished.json", JSON.stringify(Object.fromEntries(Object.entries(verified).sort()), null, 2) + "\n");
  console.log("[videos] Verified", added, "of", ids.length, "missing YouTube dates");
}

refresh().catch(() => console.warn("[videos] Using previously verified publication dates"));
