export type OwnedStoreGame = { store:string; id:string; title:string; coverUrl?:string; playniteId?:string; epicArtifact?:string; catalogSlug?:string };
import { ownedStoreKey } from "../../public/library-owned/storeModel.mjs";
export { storeProductIds, connectedStoreIndex, ownedStoreKey, ownedStoreActions, ownedStoreSlug, uniqueOwnedStoreGames } from "../../public/library-owned/storeModel.mjs";

export function ownedStoreCover(game: OwnedStoreGame): string {
  if (game.coverUrl) return game.coverUrl;
  const key = ownedStoreKey(game.store);
  if ((key === "steam" || key === "gog") && /^[1-9]\d{0,15}$/.test(game.id)) return `/api/library/artwork/custom-${key}-${game.id}`;
  if (key === "xbox" && /^[a-z0-9]{12}$/i.test(game.id)) return `/api/library/artwork/custom-xbox-${game.id.toUpperCase()}`;
  return `/api/library/artwork/custom-title-lookup?title=${encodeURIComponent(game.title)}`;
}
