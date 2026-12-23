export const missions = [
  {
    "slug": "wolfenstein-enemy-territory",
    "key": "dead-letter",
    "title": "Dead Letter",
    "game": "Wolfenstein: Enemy Territory",
    "label": "ET: Legacy · 2–6 players",
    "story": "Follow a trail of forged orders from Oasis to the fuel depot. Two squads switch sides each chapter. Bots fill empty seats.",
    "chapters": 5,
    "sample": "Oasis",
    "gameplay": true
  },
  {
    "slug": "openra",
    "key": "northline",
    "title": "Northline",
    "game": "OpenRA",
    "label": "Red Alert · 1v1",
    "story": "A freight train just left a shuttered railway. Scout the route and protect your ore supply in a series of Red Alert duels.",
    "chapters": 5,
    "sample": "Blitz",
    "gameplay": true
  },
  {
    "slug": "mindustry",
    "key": "series-mindustry",
    "title": "Keep the core alive",
    "game": "Mindustry",
    "label": "Co-op · 2–6 players",
    "story": "Hold Fork, Maze and Fortress for 5, 10 and 15 waves. Use your private /pb code in game to claim your seat.",
    "chapters": 3,
    "sample": "Fork"
  },
  {
    "slug": "factorio",
    "key": "series-factorio",
    "title": "Launch window",
    "game": "Factorio",
    "label": "Co-op · 2–6 players",
    "story": "Build three fresh factories together. Ship green circuits, red science and steel. Bring your Factorio username.",
    "chapters": 3,
    "sample": "Copper line"
  },
  {
    "slug": "valorant",
    "key": "series-valorant",
    "title": "After the buy round",
    "game": "VALORANT",
    "label": "5v5 · Custom games",
    "story": "Play Ascent, Bind and Haven with the same two teams. All ten players must link their Riot accounts before starting.",
    "chapters": 3,
    "sample": "Ascent"
  }
];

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
    label: card.title + " · " + card.sample,
    note: card.gameplay ? "Gameplay sample · Bot exhibition" : "Illustrated sample · Fictional match",
  };
}

export function watchSample(card, trigger) {
  const dialog = document.createElement("dialog");
  dialog.className = "pb-recap-player";
  const {label, path, note:description} = recapSample(card);
  dialog.setAttribute("aria-label", "Sample recap for " + label);
  const header = document.createElement("header");
  const title = document.createElement("strong");
  title.textContent = label;
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Close";
  close.onclick = () => dialog.close();
  header.append(title, close);
  const video = document.createElement("video");
  video.controls = true;
  video.playsInline = true;
  video.setAttribute("aria-label", label + " sample recap");
  const note = document.createElement("p");
  note.setAttribute("role","status");
  note.textContent = description;
  video.onerror = () => {
    note.textContent = "This sample couldn’t play. Close the player and try again.";
  };
  const origin = location.protocol === "file:" ? "https://playbound.club" : location.origin;
  video.src = origin + path;
  dialog.append(header, video, note);
  document.body.append(dialog);
  const observer = new MutationObserver(() => {
    if (!trigger.isConnected || !trigger.getClientRects().length) dialog.close();
  });
  observer.observe(document.body, {childList:true, subtree:true, attributes:true, attributeFilter:["hidden","class"]});
  dialog.onclose = () => {
    observer.disconnect();
    video.pause();
    video.removeAttribute("src");
    video.load();
    dialog.remove();
    if (trigger.isConnected) trigger.focus({preventScroll:true});
  };
  dialog.showModal();
  video.play().catch(() => { /* Native controls remain available. */ });
}
