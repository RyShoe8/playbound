export const missions = [
  {
    "slug": "wolfenstein-enemy-territory",
    "key": "dead-letter",
    "title": "Dead Letter",
    "game": "Wolfenstein: Enemy Territory",
    "label": "ET: Legacy · 2–6 players",
    "story": "Follow the forged orders from Oasis to Fuel Dump. Two squads of three swap attack and defense each map. The squad with the most map wins takes the campaign.",
    "chapters": 5,
    "sample": "Oasis",
    "gameplay": true,
    "setup": "Bots fill empty seats. At least one player from each squad must ready up."
  },
  {
    "slug": "openra",
    "key": "northline",
    "title": "Northline",
    "game": "OpenRA",
    "label": "Red Alert · 1v1",
    "story": "Follow a freight train through five Red Alert duels. Build a new base and protect your ore supply on each map. The commander with the most wins takes the line.",
    "chapters": 5,
    "sample": "Blitz",
    "gameplay": true,
    "setup": "Both players need their own OpenRA profile number and must ready up for each duel."
  },
  {
    "slug": "mindustry",
    "key": "series-mindustry",
    "title": "Keep the core alive",
    "game": "Mindustry",
    "label": "Co-op · 2–6 players",
    "story": "Defend the core together. Survive 5 waves on Fork, 10 on Maze and 15 on Fortress. Each defense counts as one team objective.",
    "chapters": 3,
    "sample": "Fork",
    "setup": "Everyone must ready up. Enter your private /pb code in Mindustry to claim your seat."
  },
  {
    "slug": "factorio",
    "key": "series-factorio",
    "title": "Launch window",
    "game": "Factorio",
    "label": "Co-op · 2–6 players",
    "story": "Start a fresh factory on each map. Make 100 green circuits, then 100 red science packs, then 150 steel plates. Only your campaign results carry over.",
    "chapters": 3,
    "sample": "Copper line",
    "setup": "Everyone must ready up with their own Factorio username. Use the exact name you play with."
  },
  {
    "slug": "valorant",
    "key": "series-valorant",
    "title": "After the buy round",
    "game": "VALORANT",
    "label": "5v5 · Custom games",
    "story": "Play Standard custom games on Ascent, Bind and Haven with the same two teams. The team with the most map wins takes the series.",
    "chapters": 3,
    "sample": "Ascent",
    "setup": "All ten players must link their Riot accounts before starting and ready up for each match."
  }
];

export const campaignProgress = "PlayBound saves your progress automatically after each verified map. Return to Events with your group for the next chapter. Unfinished maps must be replayed.";

export function campaignFacts(card) {
  return [
    [card.chapters + " maps", "One map per chapter. Your party leader schedules the first for today and the rest daily or weekly."],
    ["Before you play", card.setup],
    ["Saved progress", campaignProgress],
  ];
}

export function savedCampaignLabel({name, next, total}) {
  if (!total) return name + " · " + next + " complete";
  return name + " · " + next + " of " + total + " complete · " +
    (next >= total ? "View results" : "Continue to chapter " + (next + 1));
}

// Pin centres in % of the 16:9 artwork. Match by map name so reordered
// chapters still open the right orders. Unknown routes keep the text picker.
const maps = {
  "dead-letter": {
    caption: "North Africa & Europe · Approximate positions",
    pins: { Oasis:[84,69], Battery:[31,69], "Gold Rush":[59,56], Radar:[28,20], "Fuel Dump":[66,19] },
  },
  northline: {
    caption: "Northline railway · Route schematic",
    pins: { Blitz:[12,60], Sidestep:[30,21], "Ore Lord":[47,60], "Behind the Veil":[65,21], Pitfight:[86,60] },
  },
  "series-mindustry": {
    caption: "Underground cable · Sector schematic",
    pins: { Fork:[17,60], Maze:[48,23], Fortress:[82,55] },
  },
  "series-factorio": {
    caption: "Factory rail network · Site schematic",
    pins: { "Copper line":[18,28], "Night shift":[50,63], Foundry:[81,26] },
  },
  "series-valorant": {
    caption: "Venice, Rabat & Thimphu · Map locations",
    pins: { Ascent:[29,24], Bind:[13,61], Haven:[84,59] },
  },
};

export function missionMap(card, chapters) {
  const map = maps[card.key];
  if (!map || !chapters.every(c => Object.hasOwn(map.pins, c.name))) return null;
  return {
    caption: map.caption,
    stops: chapters.map(({name}) => {
      const [x,y] = map.pins[name];
      return {name,x,y};
    }),
  };
}

// Both clients stream the same public samples on demand. Never load a player recording.
export function recapSample(card) {
  return {
    path: "/library-owned/recaps/" + card.key + ".mp4",
    poster: "/library-owned/recaps/" + card.key + ".jpg",
    label: card.title + " · " + card.sample,
    note: card.gameplay ? "Gameplay sample · Bot exhibition" : "Illustrated sample · Fictional match",
  };
}

// A missing measurement and a measured zero mean different things.
export function campaignScores(players, et, totals, gameSlug) {
  const valorant = gameSlug === "valorant";
  const fields = totals
    ? [["wins","Won"],["played","Played"],...(et || valorant ? [["kills","Kills"],["deaths","Deaths"]] : []),...(et ? [["assists","Assists"],["xp","XP"]] : [])]
    : [["decision","Result"],["kills","Kills"],["losses",et||valorant?"Deaths":"Losses"],["assists","Assists"],["score",et?"XP":"Points"]];
  const columns = fields.filter(([key]) => players.some(p => p[key] != null));
  return {
    labels: columns.map(([,label]) => label),
    rows: players.map(p => ({
      name: p.name, team: p.team,
      values: columns.map(([key]) => typeof p[key] === "number" ? p[key].toLocaleString("en-US") : p[key] ?? "—"),
    })),
  };
}
