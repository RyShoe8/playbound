import { z } from "zod";
import { modId } from "./registry";

// Luanti's own library. Only the search words leave PlayBound, never who is asking.
const library = "https://content.luanti.org/api/packages/";
const found = z.array(
  z.object({
    author: z.string(),
    name: z.string(),
    title: z.string(),
    short_description: z.string().nullish(),
  }),
);
export type ModResult = { id: string; title: string; about: string };

/** Free mods made for Minetest Game, which is what our Luanti rooms run. */
export async function searchMods(words: string): Promise<ModResult[]> {
  const url = new URL(library);
  url.search = new URLSearchParams({
    type: "mod",
    game: "Luanti/minetest_game",
    fmt: "short",
    limit: "12",
    ...(words ? { q: words } : { sort: "score", order: "desc" }),
  }).toString();
  const reply = await fetch(url, {
    headers: { "User-Agent": "game-host/1" },
    signal: AbortSignal.timeout(10_000),
    next: { revalidate: 3600 },
  });
  if (!reply.ok) throw Error("The mod library is unavailable.");
  return found
    .parse(await reply.json())
    .map((item) => ({
      id: item.author + "/" + item.name,
      title: item.title.slice(0, 80),
      about: (item.short_description ?? "").slice(0, 200),
    }))
    .filter((item) => modId.safeParse(item.id).success)
    .slice(0, 12);
}
