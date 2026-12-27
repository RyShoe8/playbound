import data from "../../../game-host/campaignLibrary.json";
import type { Campaign } from "./campaign";
import type { CampaignTemplate } from "./campaignTemplates";
import type { ExampleStats } from "./campaignExampleStats";

/** Campaigns whose authors allow anyone to host, show and film them. */
export type LibraryMission = {
  name: string; map: string; title?: string;
  /** How the mission ends: a later battle loads, a later map loads, waves are outlasted, or cores fall. */
  scenarios?: string[]; through?: string; waves?: number; cores?: boolean;
  /** The last battle of a campaign without an epilogue. The server can't tell who won it. */
  fought?: boolean;
  objective: string; story: string; storyFrom: string; steps: string[]; tip: string;
};
export type LibraryCampaign = {
  key: string; slug: string; game: string; title: string; label: string; min: number; max: number; story: string;
  by: string; licence: string; version: string; source: string; addon: string | null;
  needs: { id: string; title: string; version: string }[];
  after?: string[]; repeat?: boolean; versus?: boolean; planet?: string;
  ending: string[]; missions: LibraryMission[];
};
export const libraryCampaigns = data as unknown as readonly LibraryCampaign[];
const byKey = new Map(libraryCampaigns.map(c => [c.key, c]));
export const libraryCampaign = (key?: string | null) => (key && byKey.get(key)) || null;

// Wesnoth multiplayer works between any two releases of the same series.
export const libraryBuilds: Record<string, string> = { mindustry: "160.9", freedoom: "3.2.1", "battle-for-wesnoth": "1.18" };
/** These games load the next mission by themselves, so the room stays open for it. */
export const keepsPlaying = (slug: string) => slug === "battle-for-wesnoth" || slug === "freedoom";
export const buildMatches = (version: string | null | undefined, build: string) => !!version && (version === build || version.startsWith(build + "."));

export function libraryPlan(key: string) {
  const card = libraryCampaign(key);
  if (!card) return null;
  return {
    gameSlug: card.slug, editionSlug: "official", build: libraryBuilds[card.slug],
    template: { key: card.key, version: 1 }, source: "library-" + card.slug + "-v1",
    min: card.min, size: card.max, teams: ["Crew"], maps: card.missions.map(m => m.map),
    stages: card.missions.map(m => ({ map: m.map, objective: m.objective, target: 1, briefing: m.objective, fought: !!m.fought })),
    library: card,
  };
}

/** The name a player signs in to Wesnoth with. The launcher passes it to the game. */
export function playerSeat(name: string) {
  return name.normalize("NFKD").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20) || "Player";
}

export const libraryTemplates: CampaignTemplate[] = libraryCampaigns.map(card => ({
  key: card.key, version: 1, gameSlug: card.slug, editions: ["official"], name: card.title, summary: card.story,
  chapters: card.missions.map(m => ({ name: m.name, briefing: m.objective })),
  presentation: { theme: "standard", section: "Campaign", next: "Next mission", log: "Mission reports", stats: "Crew report", art: "cover" },
  dispatch: (map, winner) => winner ? "The crew finished " + map + "." : "The crew lost " + map + ".",
  leader: (name, n) => name + " led with " + n + " kills.",
  losses: (name, n) => name + " took " + n + " losses.",
}));

const rules: Record<string, string> = {
  "battle-for-wesnoth": "A mission counts when your crew wins it and the next battle loads. Saves stay in Wesnoth, so you can load one another night.",
  freedoom: "A mission counts when the map after its last exit loads. Everyone in the room shares the result.",
  mindustry: "Use /pb followed by your own code. Keep the code private. Everyone shares the result when the mission ends or your core falls.",
};

export function libraryBriefing(c: Campaign, viewer?: string | null) {
  const card = libraryCampaign(c.template.key);
  const mission = card?.missions[c.next];
  const chapter = c.chapters[c.next];
  if (!card || !mission || !chapter) return;
  const me = c.players.find(p => !p.bot && p.id === viewer);
  const mates = c.players.filter(p => !p.bot && p !== me).map(p => p.name);
  const previous = c.chapters[c.next - 1];
  return {
    title: mission.name, chapter: c.next + 1, art: card.slug, sender: card.title, recipient: me?.name ?? "Crew",
    lead: [
      previous?.evidence ? "The crew " + (previous.evidence.winner ? "finished " : "lost ") + previous.name + "." : "",
      me && mates.length ? "You’re playing with " + mates.join(", ").replace(/, ([^,]*)$/, " and $1") + "." : "",
    ].filter(Boolean).join(" "),
    story: mission.story, voice: undefined,
    note: chapter.briefing !== mission.objective ? chapter.briefing : undefined,
    orders: [{ team: me?.team ?? "Crew", role: chapter.name, goal: mission.objective, steps: mission.steps as [string, string, string], tip: mission.tip }],
    rule: rules[card.slug],
  };
}

export function libraryEnding(c: Campaign, viewer?: string | null) {
  const card = libraryCampaign(c.template.key);
  if (!card || c.next !== c.chapters.length || !c.chapters.every(ch => ch.evidence)) return;
  const me = c.players.find(p => !p.bot && p.id === viewer);
  return (me ? me.name + ", that was the last one. " : "") + card.ending[c.chapters.at(-1)!.evidence!.winner ? 0 : 1];
}

const clock = (s: number) => (s >= 3600 ? Math.floor(s / 3600) + ":" + String(Math.floor(s / 60) % 60).padStart(2, "0") : String(Math.floor(s / 60))) + ":" + String(s % 60).padStart(2, "0");
/** Display data only, made from the mission list. */
export function libraryStats(card: LibraryCampaign, players: { name: string }[]): ExampleStats {
  const base = card.slug === "battle-for-wesnoth" ? 2100 : card.slug === "freedoom" ? 1500 : 1100;
  const times = card.missions.map((_, i) => base + (i * 397 + card.key.length * 53) % 900);
  const names = players.map(p => p.name);
  return {
    missions: times.map(time => ({ headline: "Mission finished · " + clock(time), columns: ["Player", "Result", "Time"], rows: names.map(name => [name, "Won", clock(time)]) })),
    total: {
      headline: times.length + " of " + times.length + " missions · " + clock(times.reduce((a, b) => a + b, 0)),
      columns: ["Mission", "Result", "Time"], rows: card.missions.map((m, i) => [m.name, "Won", clock(times[i])]),
    },
  };
}
