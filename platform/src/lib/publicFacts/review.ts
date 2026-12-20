import { getGame } from "@/lib/catalog";
import { listPublicEditionsForGame } from "@/lib/editions";
import { getMod, listMods } from "@/lib/mods";
import CatalogEvidence from "@/lib/models/CatalogEvidence";
import { evidenceKey, publishedEvidence, type PublicEvidence, type RecordState } from "./evidence";
import { contextKey, referenced, incompatibleRules, reasonForReview } from "./context";

export function reviewBatch(now: Date) {
  const games = new Map<string, ReturnType<typeof getGame>>();
  const editions = new Map<string, ReturnType<typeof listPublicEditionsForGame>>();
  const mods = new Map<string, ReturnType<typeof listMods>>();
  const rules = new Map<string, Promise<PublicEvidence[]>>();
  async function siblings(game: string) {
    const records = await CatalogEvidence.find({ "scope.game": game, "scope.entity": "mod", "live.expires": { $gt: now.toISOString().slice(0,10) } })
      .select("scope live").lean();
    return records.flatMap(row => publishedEvidence(row, now) ?? []);
  }
  return async function inspect(row: RecordState) {
    const item = publishedEvidence(row, now);
    if (!item) return { issue: "Expired or invalid evidence" };
    const { scope } = item;
    const slug = scope.game;
    if (!games.has(slug)) games.set(slug, getGame(slug));
    const game = await games.get(slug);
    if (!game || game.slug !== slug) return { issue: "No public game at this address." };
    if (!editions.has(slug)) editions.set(slug, listPublicEditionsForGame(game));
    const choices = await editions.get(slug);
    const edition = scope.entity === "edition" ? choices?.find(e => e.slug === scope.target) : undefined;
    const mod = scope.entity === "mod" ? await getMod(scope.target) : undefined;
    const linked = referenced(item).length > 0;
    if (linked && !mods.has(slug)) mods.set(slug, listMods({ baseGameSlug: slug }));
    const subject = { game, edition, editions: choices, mod, related: linked ? await mods.get(slug) : [] };
    const issue = reasonForReview(item, subject, row.live?.context);
    if (issue) return { issue };
    if (linked) {
      if (!rules.has(slug)) rules.set(slug, siblings(slug));
      const family = (await rules.get(slug))?.filter(r => evidenceKey(r.scope) !== evidenceKey(scope)) ?? [];
      if (incompatibleRules(item, [...family, item])) return { issue: "Circular load order or a required mod conflicts with another requirement." };
    }
    return { context: contextKey(item, subject) };
  };
}
