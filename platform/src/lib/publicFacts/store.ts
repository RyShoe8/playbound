import { cache } from "react";
import dbConnect from "@/lib/db";
import CatalogEvidence from "@/lib/models/CatalogEvidence";
import type { Game } from "@/lib/data/types";
import { listMods } from "@/lib/mods";
import { listPublicEditionsForGame } from "@/lib/editions";
import { referenced, reasonForReview, incompatibleRules, type Subject } from "./context";
import { factsEnabled } from "./index";
import { publishedEvidence, type RecordState, type PublicEvidence } from "./evidence";

export function answersEnabled(slug: string) {
  return factsEnabled(slug, process.env.PLAYBOUND_ANSWER_GAMES ?? process.env.PLAYBOUND_FACT_GAMES);
}

export type { Subject } from "./context";
export function applicable(item: PublicEvidence, subject: Subject) {
  return !reasonForReview(item, subject);
}

export async function resolveLinks(item: PublicEvidence, subject: Subject) {
  if (!subject.mod) return subject;
  const [related, editions] = await Promise.all([
    referenced(item).length ? listMods({ baseGameSlug: subject.game.slug }) : [],
    subject.mod.editionSlug ? listPublicEditionsForGame(subject.game) : [],
  ]);
  return { ...subject, related, editions };
}

function visible(rows: RecordState[]) {
  const now = new Date();
  return rows.flatMap(row => {
    const item = publishedEvidence(row, now);
    return item ? [{ item, context: row.live?.context }] : [];
  });
}

// Request-local only. A retracted or expired note must disappear without waiting for a long catalog cache.
const family = cache(async (slug: string) => {
  if (!answersEnabled(slug) || !process.env.MONGODB_URI) return [];
  await dbConnect();
  const rows = await CatalogEvidence.find({ "scope.game": slug, "live.expires": { $gt: new Date().toISOString().slice(0, 10) } })
    .select("scope live").sort({ "scope.topic": 1, "scope.platform": 1 }).lean();
  return visible(rows);
});
export async function answersFor(subject: Subject, strict = false) {
  try {
    const records = await family(subject.game.slug);
    const matches = records.filter(({ item }) => item.scope.entity === (subject.mod ? "mod" : subject.edition ? "edition" : "game") &&
      item.scope.target === (subject.mod?.slug ?? subject.edition?.slug ?? subject.game.slug));
    if (!matches.length) return [];
    const linked = matches.find(({ item }) => referenced(item).length) ?? matches[0];
    const resolved = await resolveLinks(linked.item, subject);
    return matches.flatMap(({ item, context }) => reasonForReview(item, resolved, context) ||
      incompatibleRules(item, records.map(r => r.item)) ? [] : [item]);
  } catch (error) {
    if (strict) throw error;
    console.warn("[catalog evidence] Optional facts unavailable");
    return [];
  }
}

export async function guideInventory(games: Game[]) {
  if (!process.env.MONGODB_URI || !games.some(g => answersEnabled(g.slug))) return [];
  const bySlug = new Map(games.map(g => [g.slug, g]));
  await dbConnect();
  const rows = await CatalogEvidence.find({ "live.guide": true, "live.expires": { $gt: new Date().toISOString().slice(0, 10) } })
    .select("scope live").lean();
  return visible(rows).flatMap(({item, context}) => {
    const game = bySlug.get(item.scope.game);
    return game && answersEnabled(game.slug) && !reasonForReview(item, { game }, context) ? [item] : [];
  });
}

export async function reviewedGuide(game: Game, topic: string) {
  return (await answersFor({ game }, true)).find(item => item.guide && item.scope.topic === topic);
}
