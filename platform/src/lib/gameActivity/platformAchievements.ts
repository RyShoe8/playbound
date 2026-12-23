import { z } from "zod";
import { ownedStoreKey } from "@/lib/ownedStoreGames";

const label = z.string().trim().min(1).max(512);
export const platformGameId=z.union([z.string().uuid().toLowerCase(),z.string().regex(/^gog:[1-9]\d{0,15}$/)]);
export const platformGame = z.object({
  id: platformGameId,
  store: label.max(80),
  title: label.max(256),
  earned: z.array(label).max(20000),
  locked: z.array(label).max(20000),
}).strict().refine(g => g.earned.length + g.locked.length > 0);

export const importProgress = z.object({
  action: z.literal("importAchievements"),
  source: z.enum(["successstory","heroic-gog"]),
  games: z.array(platformGame).min(1).max(10000),
}).strict();

export type PlatformGame = z.infer<typeof platformGame>;
const stores = new Map(Object.entries({
  gog:"GOG", xbox:"Xbox", epic:"Epic Games", origin:"EA", ea:"EA", eaapp:"EA",
  battlenet:"Battle.net", steam:"Steam", playstation:"PlayStation", psn:"PlayStation",
  ubisoftconnect:"Ubisoft Connect", uplay:"Ubisoft Connect", gamejolt:"Game Jolt",
}));
export function platformProgress(input: PlatformGame[]) {
  const ids = new Set<string>();
  let count = 0;
  const games = input.map(g => {
    ids.add(g.id);
    count += g.earned.length + g.locked.length;
    return {...g, store:stores.get(ownedStoreKey(g.store)) ?? g.store};
  });
  if (ids.size !== games.length || count > 100000) return null;
  const summary = {
    updated:Date.now(),
    games:games.map(({id,store,title,earned,locked})=>({
      id, store, title, earned:earned.length, total:earned.length + locked.length,
    })),
  };
  return {games, summary};
}
export type PlatformSummary = NonNullable<ReturnType<typeof platformProgress>>["summary"];
