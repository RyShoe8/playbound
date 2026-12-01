import { baseGameIncludesOfficialUgc } from "@/lib/editions";
import { gameScopedUgcFilter } from "@/lib/ugcTarget";

/** Shared by web/launcher lists, counts and ratings. Never changes stored posts. */
export async function resolvedGameUgcFilter(gameSlug: string) {
  return gameScopedUgcFilter(await baseGameIncludesOfficialUgc(gameSlug));
}
