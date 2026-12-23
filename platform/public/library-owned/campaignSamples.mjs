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

// Both clients stream the same public samples on demand. Never load a player recording.
export function watchSample(card, trigger) {
  const dialog = document.createElement("dialog");
  dialog.className = "pb-recap-player";
  const label = card.title + " · " + card.sample;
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
  note.textContent = card.gameplay ? "Gameplay sample · Bot exhibition" : "Illustrated sample · Fictional match";
  video.onerror = () => {
    note.textContent = "This sample couldn’t play. Close the player and try again.";
  };
  const origin = location.protocol === "file:" ? "https://playbound.club" : location.origin;
  video.src = origin + "/library-owned/recaps/" + card.key + ".mp4";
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
