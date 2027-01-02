import { isTrial, trialCards, trialStory, trialPins } from "./campaignTrials.mjs";
import { coopStories } from "./coopStories.mjs";
import { duelCards, duelForGame, duelForKey } from "./duelStories.mjs";

const coopGames = {
  "battle-for-wesnoth": ["The Battle for Wesnoth", "Follow the scenario objectives together. Keep every required leader alive."],
  freedoom: ["Freedoom", "Find the keys, regroup at the exit and finish the map together."],
  mindustry: ["Mindustry", "Protect your core and capture each sector before moving on."],
  "hurry-curry": ["Hurry Curry!", "Cook what the customers order and earn at least one star before the kitchen closes."],
};

export const missions = [
  {
    "slug": "wolfenstein-enemy-territory",
    "key": "dead-letter",
    "players": [2, 6],
    "versus": true,
    "title": "Dead Letter",
    "game": "Wolfenstein: Enemy Territory",
    "label": "ET: Legacy · 2–6 players",
    "story": "Follow the forged orders from Oasis to Fuel Dump. Two squads of three swap attack and defense each mission. The squad with the most mission wins takes the campaign.",
    "chapters": 5,
    "sample": "Oasis",
    "gameplay": true,
    "setup": "Bots fill empty seats. At least one player from each squad must ready up."
  },
  {
    "slug": "openra",
    "key": "northline",
    "players": [2, 2],
    "versus": true,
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
    "players": [1, 6],
    "title": "Keep the core alive",
    "game": "Mindustry",
    "label": "Co-op · 1–6 players",
    "story": "Defend the core together. Survive 5 waves on Fork, 10 on Maze and 15 on Fortress. Each defense counts as one team objective.",
    "chapters": 3,
    "sample": "Fork",
    "setup": "Everyone must ready up. Enter your private /pb code in Mindustry to claim your seat."
  },
  {
    "slug": "factorio",
    "key": "series-factorio",
    "players": [2, 6],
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
    "players": [10, 10],
    "versus": true,
    "title": "After the buy round",
    "game": "VALORANT",
    "label": "5v5 · Custom games",
    "story": "Play Standard custom games on Ascent, Bind and Haven with the same two teams. The team with the most match wins takes the campaign.",
    "chapters": 3,
    "sample": "Ascent",
    "setup": "All ten players must link their Riot accounts before starting and ready up for each match."
  },
  ...duelCards
];

// Party playtests have a separate start path and cannot issue a hosted room.
export const previewCards = [...missions, {
  "slug": "project-reality-bf2",
  "key": "series-project-reality-bf2",
  "versus": true,
  "title": "Last Convoy",
  "game": "Project Reality: BF2",
  "label": "Conquest · Two factions",
  "story": "A truck missed its last check-in. Fight for the supply route across three rounds of conquest, where a well-timed revive can save the last ticket.",
  "chapters": 3,
  "sample": "The missing truck",
  "setup": "Two factions fight over the active flags. The side with the most tickets left wins the mission.",
  "previewOnly": true
}, {
  "slug": "dune-2000",
  "key": "series-dune-2000",
  "players": [2, 2],
  "versus": true,
  "title": "The Second Claim",
  "game": "Dune 2000",
  "label": "Strategy · 1v1",
  "story": "Two commanders, one disputed spice field and three duels. Protect the harvesters or watch your rival buy an army with your share of the spice.",
  "chapters": 3,
  "sample": "The survey crew",
  "setup": "Both commanders play the same private CnCNet duel. Each victory or confirmed surrender decides a mission.",
  "previewOnly": true
}, {
  "slug": "no-more-room-in-hell",
  "key": "series-no-more-room-in-hell",
  "players": [2, 8],
  "title": "Emergency Frequency",
  "game": "No More Room in Hell",
  "label": "Co-op · 2–8 players",
  "story": "A voice on the radio knows your street. Follow the signal across three pickups. One survivor aboard earns the mission for the whole crew.",
  "chapters": 3,
  "sample": "Is anybody there?",
  "setup": "Work through the map objectives together. At least one player must escape before the rescue window closes.",
  "previewOnly": true
}, ...trialCards, ...coopStories.map(route => ({
  key: route.key,
  slug: route.slug,
  title: route.title,
  game: coopGames[route.slug][0],
  label: "Co-op · " + route.seats + " players",
  players: [route.seats, route.seats],
  story: route.story,
  setup: coopGames[route.slug][1],
  chapters: route.chapters.length,
  sample: route.chapters[0].name,
  gameplay: true,
  previewOnly: true,
  collection: route.slug,
  requirements: route.requires.join(" · "),
  joinSteps: route.slug==="battle-for-wesnoth"?
    (route.key==="coop-world-conquest"?"Choose World Conquest for four players. ":"PlayBound installs the campaign and everything it needs. ")+
    "The leader creates or loads the campaign with PlayBound tracking enabled. Each player takes a human side. Save at each transition.":
    route.slug==="freedoom"?"Use the Zandronum edition. Stay together through the exit and the next map loading.":
    route.slug==="hurry-curry"?"Join from PlayBound and you walk straight into the kitchen. The shift starts once both cooks are there.":
    "Join from PlayBound and enter /pb followed by your own seat code in chat. Both engineers must be connected.",

  credit: route.author,
}))];

export { isTrial };
// A preview, scorecard, or admin switch alone never puts a game on the live shelf.
export function visibleCampaigns(testing = false) {
  return testing === true ? previewCards : previewCards.filter(card => !isTrial(card));
}
export function partyTrial(party) {
  if (!party?.name || party.status === "ended" || party.campaign || party.eventId || party.tournamentMatchId) return null;
  return previewCards.find(card => isTrial(card) && card.slug === party.gameSlug &&
    card.title === party.name && (party.editionSlug || "official") === (card.edition || "official")) ?? null;
}
export const campaignGames = [...new Set(previewCards.map(card => card.game))];

export function matchesCampaign(card, game, search) {
  return (!game || card.game === game) &&
    (card.title + " " + card.game).toLowerCase().includes(search.trim().toLowerCase());
}

// It is a campaign in every genre. What one part of it is called depends on
// how the game is played. Stored data keeps the neutral name "chapters".
const parts = {
  mission: {one:"mission", many:"missions", title:"Mission"},
  race: {one:"race", many:"races", title:"Race"},
  match: {one:"match", many:"matches", title:"Match"},
};
const races = ["librecorsa","re-volt-rvgl","supertuxkart","sonic-robo-blast-2-kart"];
const matches = ["dota-2","league-of-legends","valorant","red-eclipse","team-fortress-2","counter-strike-source","openarena","xonotic","luanti","0ad","star-wars-jedi-knight-jedi-academy","unreal-tournament","goldeneye-source"];

export function campaignPart(slug) {
  return parts[races.includes(slug) ? "race" : matches.includes(slug) ? "match" : "mission"];
}
export function countParts(slug, count) {
  const part = campaignPart(slug);
  return count + " " + (count === 1 ? part.one : part.many);
}

// Who a player still needs, and what opens the room.
export function campaignWait(slug) {
  if (slug === "openra" || duelForGame(slug)) return {status:"Waiting for an opponent", hint:"Both players must ready up to open the room."};
  if (slug === "wolfenstein-enemy-territory") return {status:"Waiting for an opponent", hint:"One player from each squad opens the room."};
  if (slug === "mindustry" || slug === "factorio" || slug === "hurry-curry") return {status:"Waiting for a teammate", hint:"Ready up when you’re at your computer."};
  return {status:"Waiting for players", hint:"Everyone must ready up."};
}

export function campaignProgress(slug) {
  const {one, many} = campaignPart(slug);
  return "No dates required. PlayBound saves your progress automatically after each finished " + one +
    ". Come back to Events whenever your group is ready. Unfinished " + many + " must be replayed.";
}

// Shared by the party planner and both ready screens. Never infer the route
// from a game slug — Mindustry also has a flexible, solo-capable campaign.
export function crewSetup(key, stage = 0) {
  const route = coopStories.find(row => row.key === key);
  if (!route || !route.chapters[stage]) return;
  const ready = route.seats === 2 ? "Both players must ready up." : "All " + route.seats + " players must ready up.";
  const card = previewCards.find(row => row.key === key);
  if (route.slug !== "battle-for-wesnoth") return {text: ready + " " + card.requirements + ". " + card.joinSteps};

  const packages = route.requires.slice(1).join(", ");
  const install = packages ? " PlayBound installs " + packages + " for you." : "";
  const start = stage === 0 ? "create " + route.title : "load the save for " + route.chapters[stage].name;
  return {
    text: ready + " Use Wesnoth 1.18.x." + install + " The leader must " + start +
      " with PlayBound tracking enabled. Assign each player a human side." +
      (stage < route.chapters.length - 1 ? " Save at the next scenario." : ""),
  };
}

export function campaignFacts(card) {
  if(card.collection)return [["What you need",card.requirements],["How to join",card.joinSteps],["Party play","The leader starts with a full party. Everyone must ready up for each mission."]];
  if(isTrial(card))return [[countParts(card.slug,card.chapters),card.joinSteps||"Gather the players in a party and join the same match."],["How to win",card.setup],["Party playtest","The leader records results after each "+campaignPart(card.slug).one+". Test scores stay with the group."]];
  if(card.previewOnly)return [[countParts(card.slug,card.chapters),"Explore each mission on the map."],["How to win",card.setup],["Preview only","Read the orders and see example results. Signups are closed."]];
  return [
    [countParts(card.slug, card.chapters), "Play back to back or come back another night. Your party leader can add dates for individual " + campaignPart(card.slug).many + " if you want."],
    ["Before you play", card.setup],
    ["Saved progress", campaignProgress(card.slug)],
  ];
}

export function savedCampaignLabel({name, next, total, game}) {
  if (!total) return name + " · " + next + " complete";
  return name + " · " + next + " of " + total + " complete · " +
    (next >= total ? "View results" : "Continue to " + campaignPart(game).title + " " + (next + 1));
}

// Pin centres in % of the 16:9 artwork. Match by map name so reordered
// chapters still open the right orders. Unknown routes keep the text picker.
const maps = {
  "series-project-reality-bf2": {caption:"Convoy route · Field sketch", pins:{"The missing truck":[22,60],"A very short detour":[51,24],"Last vehicle out":[79,59]}},
  "series-dune-2000": {caption:"Spice basin · Survey sketch", pins:{"The survey crew":[23,29],"Freight charges":[49,66],"Transfer of power":[76,28]}},
  "series-no-more-room-in-hell": {caption:"Rescue frequency · Evacuation sketch", pins:{"Is anybody there?":[21,60],"Please hold":[50,25],"One more stop":[79,61]}},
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

/** Mission names in play order, for screens that never load the briefings. */
export function missionNames(card) {
  if(trialStory(card.slug))return trialStory(card.slug).chapters.map(chapter=>chapter.name);
  if (card.collection) return coopStories.find(route => route.key === card.key).chapters.map(chapter => chapter.name);
  const duel = duelForKey(card.key);
  if (duel) return duel.chapters.map(chapter => chapter.name);
  return Object.keys(maps[card.key]?.pins ?? {});
}

export function missionMap(card, chapters) {
  if(trialStory(card.slug))return {
    caption:"Campaign route · Choose a stop for orders and example scores.",
    stops:chapters.map(({name},i)=>({name,x:trialPins[i][0],y:trialPins[i][1]}))
  };
  if (card.collection) {
    const positions = [[19,62],[50,27],[81,57]];
    return {
      caption: "Campaign route · Select a stop for orders and results.",
      stops: chapters.map(({name}, i) => ({name, x: positions[i][0], y: positions[i][1]})),
    };
  }
  const duel = duelForKey(card.key);
  const map = duel
    ? {caption: duel.caption, pins: Object.fromEntries(duel.chapters.map((chapter, i) => [chapter.name, duel.pins[i]]))}
    : maps[card.key];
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
    note: card.credit || (card.gameplay ? "Gameplay sample · Bot exhibition" : "Illustrated sample · Fictional match"),
  };
}

// A missing measurement and a measured zero mean different things.
export const routeMetrics = {
  "battle-for-wesnoth":["Recruits","Moves","Attacks"],
  freedoom:["Attacks","Deaths","Active seconds"],
  mindustry:["Blocks built","Blocks removed","Deaths"],
  "hurry-curry":["Dishes served together","Grabs","Dashes"],
};

/** A race is scored in tenths of a second. Zero means the driver never crossed the line. */
const raceTime = tenths => tenths <= 0 ? "Didn’t finish" : Math.floor(tenths / 600) + ":" + ((tenths % 600) / 10).toFixed(1).padStart(4, "0");

export function campaignScores(players, et, totals, gameSlug) {
  if (Object.hasOwn(routeMetrics,gameSlug) && players.some(p=>p.campaignStats)) {
    return { labels: [...(totals?["Won","Played"]:["Result"]), ...routeMetrics[gameSlug]],
      rows: players.map(p=>({name:p.name,team:p.team,
        values:[...(totals?[p.wins,p.played]:[p.decision]),...(p.campaignStats??["—","—","—"])].map(v=>String(v??"—"))})) };
  }
  const duel = duelForGame(gameSlug);
  const shooter = gameSlug === "valorant" || Boolean(duel && !duel.strategy && !duel.race && !duel.counts);
  const fields = duel?.race || duel?.counts ? (totals ? [["wins","Won"],["played","Played"]] : [["decision","Result"],["score",duel.counts??"Time"]]) : totals
    ? [["wins","Won"],["played","Played"],...(et || shooter ? [["kills","Kills"],["deaths","Deaths"]] : []),...(et ? [["assists","Assists"],["xp","XP"]] : [])]
    : [["decision","Result"],["kills","Kills"],["losses",et||shooter?"Deaths":"Losses"],["assists","Assists"],["score",et?"XP":"Points"]];
  const columns = fields.filter(([key]) => players.some(p => p[key] != null));
  return {
    labels: columns.map(([,label]) => label),
    rows: players.map(p => ({
      name: p.name, team: p.team,
      values: columns.map(([key,label]) => label === "Time" && p[key] != null ? raceTime(p[key]) : label === "Company value" && p[key] != null ? "£"+p[key].toLocaleString("en-US")+"k" : typeof p[key] === "number" ? p[key].toLocaleString("en-US") : p[key] ?? "—"),
    })),
  };
}

// Opened only by the leader, once a campaign has been chosen.
export function planWithGroup(card) {
  const part = campaignPart(card.slug);
  return new Promise(resolve => {
    const dialog = document.createElement("dialog");
    dialog.className = "pb-group-plan";
    dialog.setAttribute("aria-label", "Schedule " + card.title);
    dialog.innerHTML = `<form>
      <small>PLAN WITH YOUR PARTY</small><h2></h2>
      <p><strong>Play whenever your group is ready.</strong> No dates required. We’ll save each finished ${part.one} so you can pick up where you left off.</p>
      <details>
        <summary>Set ${part.one} dates <span>Optional</span></summary>
        <p>Leave any ${part.one} blank to play it whenever you like. A date sets the earliest you can start that ${part.one}. Everyone sees their local time.</p>
        <div class="pb-plan-times"></div>
        <div class="pb-plan-tools"><button type="button">Fill daily</button><button type="button">Fill weekly</button><button type="button">Clear dates</button></div>
      </details>
      <p role="alert"></p>
      <footer><button type="button">Cancel</button><button type="submit">Create campaign</button></footer>
    </form>`;
    const form=dialog.querySelector("form");
    form.querySelector("h2").textContent=card.title;
    const setup=crewSetup(card.key);
    if(setup){
      const instructions=document.createElement("p");
      instructions.textContent=setup.text;
      form.querySelector("details").before(instructions);
    }
    const dates=form.querySelector("details");
    const error=form.querySelector("[role=alert]");
    const count=form.querySelector("summary span");
    function updateCount(){
      const n=fields.filter(field=>field.value).length;
      count.textContent=n?n+" scheduled":"Optional";
      error.textContent="";
    }
    form.noValidate=true;
    const fields=Array.from({length:card.chapters},(_,index)=>{
      const label=document.createElement("label");
      label.textContent=part.title+" "+(index+1);
      const input=document.createElement("input");
      input.type="datetime-local";
      input.oninput=updateCount;
      label.append(input);
      form.querySelector(".pb-plan-times").append(label);
      return input;
    });
    function fill(days){
      const start=fields[0].value ? new Date(fields[0].value) : new Date();
      if(!Number.isFinite(+start))return;
      fields.forEach((field,i)=>{
        if(!i)return;
        const d=new Date(start);
        d.setDate(d.getDate()+i*days);
        field.value=new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
      });
    }
    form.querySelectorAll(".pb-plan-tools button").forEach((button,i)=>button.onclick=()=>{
      if(i===2)fields.forEach(field=>{field.value="";});
      else fill(i?7:1);
      updateCount();
    });
    let result=null;
    form.onsubmit=e=>{
      e.preventDefault();
      const schedule=[];
      let previous=-Infinity;
      for(const field of fields){
        if(!field.value&&!field.validity.badInput){schedule.push(null);continue;}
        const time=Date.parse(field.value);
        if(!Number.isFinite(time)||time<Date.now()-60000||time<=previous){
          dates.open=true;
          error.textContent="Choose upcoming dates in "+part.one+" order, or clear this date to play whenever.";
          field.focus();
          return;
        }
        previous=time;
        schedule.push(new Date(time).toISOString());
      }
      result=schedule.some(Boolean)?{schedule}:{};
      dialog.close();
    };
    form.querySelector("footer button").onclick=()=>dialog.close();
    dialog.onclose=()=>{dialog.remove();resolve(result);};
    document.body.append(dialog);
    dialog.showModal();
  });
}
