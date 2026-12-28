// Reading notes are keyed to the published article, never inferred from its
// score. Keep the original score and byline even when the link has moved.
const index = "https://www.metacritic.com/game/battlefield-1942/critic-reviews/?platform=pc";
type Note = { summary: string; canonical?: string; excerptSource?: string };
const excerpts = (summary:string): Note => ({ summary, excerptSource:index });
const notes = new Map<string, Note>([
  ["ew.com/article/2002/10/11/battlefield-1942", excerpts("The online battles were the highlight of Entertainment Weekly’s review.")],
  ["gamerevolution.com/review/36135-battlefield-1942-review", {
    canonical:"https://www.gamerevolution.com/review/36135-battlefield-1942-review",
    summary:"Ben Silverman liked how the maps left room for improvised team tactics. Crashes in the unpatched game occasionally cut those stories short.",
  }],
  ["ign.com/articles/2002/09/16/battlefield-1942", excerpts("IGN’s office multiplayer sessions drew a bigger crowd than even Warcraft III had managed.")],
  ["web.archive.org/web/20060315140919/http://www.pcgamer.com/archives/2005/06/battlefield_194.html", {
    canonical:"https://www.pcgamer.com/battlefield-1942-review/",
    summary:"The bots make useful practice partners for learning the maps. PC Gamer found the real payoff in coordinating with human teammates online.",
  }],
  ["cgwmuseum.org/galleries/issues/cgw_222.pdf", excerpts("Computer Gaming World singled out the way the game kept large groups of players involved in the action.")],
  ["web.archive.org/web/20080627162805/http://www.gameinformer.com/Games/Review/200211/R03.0807.1220.38047.htm", excerpts("For Game Informer, the battles lived up to the magazine’s wish list for a World War II game.")],
  ["pc.gamespy.com/pc/battlefield-1942/545027p1.html", excerpts("GameSpy recommended the online battles enthusiastically, with one caveat. You needed a powerful enough PC to enjoy them.")],
  ["gamespot.com/reviews/battlefield-1942-review/1900-2880344", excerpts("GameSpot found that the quality of a match depended on capable teammates and a session free of technical trouble.")],
  ["gamezone.com/reviews/battlefield_1942_pc_review", excerpts("GameZone liked the sound in isolation but thought it fell short of the rest of the game.")],
]);

export function reviewReading(url:string, outlet:string, raw:unknown) {
  const key = url.replace(/^https?:\/\/(?:www\.)?/i,"").replace(/\/$/,"");
  const note = notes.get(key);
  const copy = typeof raw === "string" ? raw.trim().replace(/\s+/g," ") : "";
  const snippet = !note && copy && !/page \d+ at |read all of |enable javascript|accept cookies|access denied/i.test(copy) ? copy : null;
  const initials = outlet.replace(/([a-z])([A-Z])/g,"$1 $2").split(/\s+/).map(w=>w[0]).join("");
  const mark = (outlet.length <= 4 ? outlet : initials.length > 1 ? initials : outlet.slice(0,2)).slice(0,4).toUpperCase();
  return { url:note?.canonical || url, snippet, summary:note?.summary, excerptSource:note?.excerptSource, mark };
}
