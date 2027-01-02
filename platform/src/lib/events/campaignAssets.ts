import type { CampaignPreviewData } from "./campaignPreview";
import { missionMap, recapSample, type MissionCard } from "../../../public/library-owned/campaignSamples.mjs";
import { duelForKey } from "../../../public/library-owned/duelStories.mjs";
import { isTrial } from "../../../public/library-owned/campaignTrials.mjs";
import { coopStories } from "../../../public/library-owned/coopStories.mjs";

export function campaignAssets(card: MissionCard, preview: CampaignPreviewData) {
  if (preview.card.key !== card.key) throw Error("Campaign key mismatch");
  const route = coopStories.find(row => row.key === card.key);
  const chapters = preview.chapters;
  const complete = chapters.length === card.chapters && chapters.length > 0;
  const map = missionMap(card, chapters);
  const {path, poster} = recapSample(card);
  const art = chapters[0]?.sides[0]?.art;
  const cover = art === "dead-letter" || art === "northline" || duelForKey(card.key) ? art+".webp" :
    ["project-reality-bf2", "no-more-room-in-hell", "dune-2000"].includes(art) ? art+"-route.svg" : art+".svg";
  const assets = {
    Banner: "/library-owned/" + cover,
    Map: "/library-owned/" + art + "-route.svg",
    Poster: poster,
    Video: path,
  };
  const fields = {
    "Game, player count and premise": Boolean(card.slug && card.label && card.story && card.setup),
    ...(isTrial(card)
      ? {"Game and playtest instructions":Boolean(card.setup && card.story && card.sample && (!art?.startsWith("trial-") || card.joinSteps))}
      : {"Source, version and credits": Boolean(route?.url && route.author && route.version && route.capture && route.requires.length)}),
    "Mission order and map pins": complete && map?.stops.length === card.chapters,
    "Story and player orders": complete && chapters.every(c => c.name && c.sides.length &&
      c.sides.every(s => s.recipient && s.story && s.rule && s.orders.length && s.orders.every(o => o.goal && o.steps.length && o.tip))),
    "Mission stats and totals": complete && preview.stats.missions.length === card.chapters &&
      [...preview.stats.missions, preview.stats.total].every(board => board.rows.length &&
        board.rows.every(row => row.length === board.columns.length)),
  };
  return {assets, fields};
}

export const readerChecks = {
  "battle-for-wesnoth": "Verify scenario victory, carryover and player-to-side handoffs against an authoritative replay.",
  freedoom: "Verify map exit, player identity and scores on the correct WAD with a Zandronum server export.",
  mindustry: "Verify sector capture and core loss. The survival wave reader cannot decide a sector campaign.",
  "hurry-curry": "Verify the closing star score with both cooks present. An interrupted shift must not count.",
};
