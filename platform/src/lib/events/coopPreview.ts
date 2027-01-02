import {crewHonors} from "./campaignHonors";
import {routeMetrics} from "../../../public/library-owned/campaignSamples.mjs";
import type { MissionCard } from "../../../public/library-owned/campaignSamples.mjs";
import type { CoopStory } from "../../../public/library-owned/coopStories.mjs";
import type { ExampleStats } from "./campaignExampleStats";

const playbooks = {
  "battle-for-wesnoth": {
    sender: "The quartermaster", team: "Alliance",
    limits: [12, 14, 5],
    tips: ["Check movement range before you leave cover. A unit in sight can still be a turn away.",
      "Compare the time of day with each unit’s alignment before ordering the attack.",
      "Move the wounded first. An empty hex can be worth more than a fresh recruit."],
    start: "Read the victory and defeat conditions together before the first player moves.",
    finish: "Mark the strongest enemy’s reach before handing over the turn.",
    rule: "The scenario’s victory screen decides the outcome. The dispatch gives you a suggested tactic.",
  },
  freedoom: {
    sender: "Dispatch", team: "Entry team",
    limits: [85, 3, 530],
    tips: ["Call out spare shells before taking a second box.", "Open the automap and trace a path back to the last locked door.",
      "Leave a medikit for the teammate covering your exit."],
    start: "Call which door you are taking so the second player can watch the blind side.",
    finish: "Check the automap together and call the exit before you use it.",
    rule: "Finish the level in co-op. Secret rooms and kills are optional.",
  },
  mindustry: {
    sender: "Core control", team: "Engineers",
    limits: [128, 18, 4],
    tips: ["Start at a starved building and trace the missing resource backwards.",
      "Keep a second supply route clear while you rebuild the first.",
      "Leave space beside junctions so you can expand without moving the line."],
    start: "Agree who will feed the factory and who will handle the front.",
    finish: "Inspect the core and follow the busiest line to its first bottleneck.",
    rule: "The whole crew shares the result when the sector is captured or the last core falls.",
  },
  "hurry-curry": {
    sender: "The landlord", team: "Kitchen",
    limits: [14, 120, 60],
    tips: ["Put chopped ingredients on the nearest counter so the stove never waits for you.",
      "Wash plates while something is in the oven. Running out of clean ones stops everything.",
      "Call out what you put on a belt so the other cook has a free hand for it."],
    start: "Agree who cooks and who serves before you press Accept.",
    finish: "Serve whatever is ready before the clock runs out. Half a dish earns nothing.",
    rule: "The kitchen’s closing score decides the shift. One star clears it, and a shift without a star starts over.",
  },
};

// Preview fixtures have no player IDs, event IDs or scoring credentials.
function scoreboards(route: CoopStory, names: string[]): ExampleStats {
  const metrics=routeMetrics[route.slug];
  const {limits} = playbooks[route.slug];
  const columns = ["Player", ...metrics];
  const seed = Array.from(route.key).reduce((n, c) => n + c.charCodeAt(0), 0);
  const missions = route.chapters.map(({ name }, i) => ({
    headline: name + " · Cleared", columns,
    rows: names.map((player, seat) => [player, ...limits.map((max, field) =>
      (seed + 13 * i + 7 * seat + 11 * field + i * seat) % max + (field === 0 ? 2 : 0))]),
  }));
  const rows = names.map((player, seat) => [player, ...metrics.map((_, col) =>
    missions.reduce((sum, board) => sum + Number(board.rows[seat][col + 1]), 0))]);
  return { missions, total: { headline: missions.length + " missions cleared", columns, rows } };
}

export function coopPreview(route: CoopStory, card: MissionCard) {
  const names = ["Ace", "Skye", "Kit", "Mo", "Ray"].slice(0, route.seats);
  const chapters=routeChapters(route,card.setup,names);
  return { card, stats: scoreboards(route, names), achievements: crewHonors(route.key), theme: route.slug, summary: card.story, chapters };
}

export function routeChapters(route: CoopStory, setup: string, names:string[]){
  const book = playbooks[route.slug];
  const chapters = route.chapters.map(({ name, scene, goal }, i) => ({
    name,
    sides: names.map((recipient, seat) => ({
      title: name, chapter: i + 1, art: "coop-" + route.slug, sender: book.sender, recipient,
      lead: "On your team · " + names.filter((_, j) => j !== seat).join(", "),
      story: scene + "\n\n" + goal,
      note: undefined, voice: undefined,
      orders: [{ team: book.team, role: "Co-op", goal: setup,
        steps: [book.start, goal, book.finish] as [string, string, string], tip: book.tips[i] }],
      rule: book.rule,
    })),
  }));
  return chapters;
}
