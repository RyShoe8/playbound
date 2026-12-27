import { readFileSync, statSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { seriesDefinition, seriesGames } from "@/lib/events/campaignFormats";
import { previewCampaign } from "@/lib/events/campaignPreview";
import { missions, previewCards, missionMap, campaignPart, campaignScores, countParts, savedCampaignLabel } from "../../../public/library-owned/campaignSamples.mjs";
import { CampaignPreview } from "./CampaignPreview";

vi.mock("next-auth/react", () => ({ useSession: () => ({data:null}) }));

it.each(previewCards)("embeds the public recap and each $title mission in order", card => {
  const data = previewCampaign(card.key)!;
  const html = renderToStaticMarkup(<CampaignPreview data={data}/>);
  expect(html.match(/<video /g)).toHaveLength(1);
  expect(html).toContain(`src="/library-owned/recaps/${card.key}.mp4"`);
  expect(html).toContain('poster="/library-owned/recaps/'+card.key+'.jpg"');
  for(const ext of ["mp4","jpg"])expect(statSync("public/library-owned/recaps/"+card.key+"."+ext).size).toBeGreaterThan(0);
  expect(html).toContain("Sample recap · "+card.sample);
  const part = campaignPart(card.slug);
  expect(html).toContain(countParts(card.slug,data.chapters.length));
  expect(html).not.toMatch(/chapter \d|this chapter|next chapter/i);
  expect(html).toContain(card.setup);
  if(card.slug==="valorant"){
    expect(html).toContain('href="/events/riot"');
    expect(html).toContain("Red · Ascent");
    expect(html).toContain("Blue · Ascent");
  }
  expect(html).toContain("Example stats");
  expect(html).toContain("Campaign totals");
  expect(html).toContain(data.stats.total.headline);
  expect(html).toContain(data.stats.missions[0].headline);
  expect(data.stats.missions).toHaveLength(data.chapters.length);
  expect(html).toContain('aria-label="Show example results"');
  if(card.previewOnly){
    expect(html).toContain("Preview only");
    expect(missions.some(m=>m.slug===card.slug)).toBe(false);
    expect(html).not.toContain("Start with your party");
    expect(html).not.toContain("No dates required");
  }else{
  expect(html).toContain("saves your progress automatically after each finished "+part.one);
  expect(html).toContain("No dates required");
  expect(html).toContain("Unfinished "+part.many+" must be replayed");
  }
  expect(html).not.toContain("Watch sample recap");
  if (card.library) {
    // These pick missions from the list. Their art is shared by every campaign of the game.
    expect(html).toContain(card.credit!.replaceAll("&", "&amp;").replaceAll("'", "&#x27;"));
    expect(data.chapters[0].sides[0].art).toBe(card.slug);
    return;
  }
  expect(html).toContain(`data-route="${card.key}"`);
  const art = data.chapters[0].sides[0].art + "-route.svg";
  expect(statSync("public/library-owned/"+art).size).toBeGreaterThan(0);
  expect(readFileSync("public/library-owned/preview.css","utf8")).toContain(`[data-route="${card.key}"] {background-image:url("./${art}")`);
  expect(readFileSync("../launcher/scripts/sync-shared-ui.js","utf8")).toContain(art);
  for (const [i,chapter] of data.chapters.entries()) {
    expect(html).toContain(`aria-label="${part.title} ${i+1}: ${chapter.name}" aria-pressed="${i===0}"`);
  }
});

it("names the parts of a campaign by how the game is played",()=>{
  for(const slug of seriesGames){
    const [format]=seriesDefinition(slug)!;
    expect(campaignPart(slug).one).toBe(format==="racing"?"race":format==="teams"?"match":"mission");
  }
  expect(countParts("librecorsa",1)).toBe("1 race");
  expect(countParts("valorant",3)).toBe("3 matches");
  expect(countParts("openra",5)).toBe("5 missions");
});

it("shows the next mission until the last one is complete",()=>{
  const row={name:"Dead Letter",total:5};
  expect(savedCampaignLabel({...row,next:0})).toContain("Continue to Mission 1");
  expect(savedCampaignLabel({...row,next:2})).toBe("Dead Letter · 2 of 5 complete · Continue to Mission 3");
  expect(savedCampaignLabel({...row,next:0,game:"valorant"})).toContain("Continue to Match 1");
  expect(savedCampaignLabel({...row,next:5})).toBe("Dead Letter · 5 of 5 complete · View results");
});

it("keeps positions with their mission and falls back for uncharted missions", () => {
  const {card,chapters} = previewCampaign("dead-letter")!;
  const {stops} = missionMap(card,chapters)!;
  expect(missionMap(card,[...chapters].reverse())!.stops).toEqual([...stops].reverse());
  expect(missionMap(card,[{name:"Unknown"}])).toBeNull();
});

it("separates missing scores from zero and only labels recorded metrics",()=>{
  const rows=[{name:"Ace",team:"Fox",kills:0,losses:1,score:1200},{name:"Pax",team:"Baker",kills:2}];
  const scores=campaignScores(rows,true,false);
  expect(scores.labels).toEqual(["Kills","Deaths","XP"]);
  expect(scores.rows.map(row=>row.values)).toEqual([["0","1","1,200"],["2","—","—"]]);
  expect(campaignScores(rows,false,false).labels).toEqual(["Kills","Losses","Points"]);
  const totals=rows.map(row=>({...row,played:3,wins:1}));
  expect(campaignScores(totals,false,true).labels).toEqual(["Won","Played"]);
  expect(campaignScores(rows,false,false,"valorant").labels).toEqual(["Kills","Deaths","Points"]);
  expect(campaignScores(totals.map(row=>({...row,deaths:0})),false,true,"valorant").labels).toEqual(["Won","Played","Kills","Deaths"]);
});
