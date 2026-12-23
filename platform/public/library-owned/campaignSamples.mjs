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

export const campaignProgress = "No dates required. PlayBound saves your progress automatically after each verified map. Come back to Events whenever your group is ready. Unfinished maps must be replayed.";

export function campaignFacts(card) {
  return [
    [card.chapters + " maps", "Play back to back or come back another night. Your party leader can add dates for individual missions if you want."],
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

// Opened only by the leader, once a campaign has been chosen.
export function planWithGroup(card) {
  return new Promise(resolve => {
    const dialog = document.createElement("dialog");
    dialog.className = "pb-group-plan";
    dialog.setAttribute("aria-label", "Schedule " + card.title);
    dialog.innerHTML = `<form>
      <small>PLAN WITH YOUR PARTY</small><h2></h2>
      <p><strong>Play whenever your group is ready.</strong> No dates required. We’ll save each completed map so you can pick up where you left off.</p>
      <details>
        <summary>Set mission dates <span>Optional</span></summary>
        <p>Leave any mission blank to play it whenever you like. A date sets the earliest you can start that mission. Everyone sees their local time.</p>
        <div class="pb-plan-times"></div>
        <div class="pb-plan-tools"><button type="button">Fill daily</button><button type="button">Fill weekly</button><button type="button">Clear dates</button></div>
      </details>
      <p role="alert"></p>
      <footer><button type="button">Cancel</button><button type="submit">Create campaign</button></footer>
    </form>`;
    const form=dialog.querySelector("form");
    form.querySelector("h2").textContent=card.title;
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
      label.textContent="Mission "+(index+1);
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
          error.textContent="Choose upcoming dates in mission order, or clear this date to play whenever.";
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
