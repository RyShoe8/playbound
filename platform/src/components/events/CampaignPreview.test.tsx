import { readFileSync, statSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { previewCampaign } from "@/lib/events/campaignPreview";
import { missions, missionMap, campaignScores, savedCampaignLabel } from "../../../public/library-owned/campaignSamples.mjs";
import { CampaignPreview } from "./CampaignPreview";

vi.mock("next-auth/react", () => ({ useSession: () => ({data:null}) }));

it.each(missions)("embeds the public recap and each $title mission in order", card => {
  const data = previewCampaign(card.key)!;
  const html = renderToStaticMarkup(<CampaignPreview data={data}/>);
  expect(html.match(/<video /g)).toHaveLength(1);
  expect(html).toContain(`src="/library-owned/recaps/${card.key}.mp4"`);
  expect(html).toContain('poster="/library-owned/recaps/'+card.key+'.jpg"');
  for(const ext of ["mp4","jpg"])expect(statSync("public/library-owned/recaps/"+card.key+"."+ext).size).toBeGreaterThan(0);
  expect(html).toContain("Sample recap · "+card.sample);
  expect(html).toContain(data.chapters.length+" maps");
  expect(html).toContain(card.setup);
  if(card.slug==="valorant"){
    expect(html).toContain('href="/events/riot"');
    expect(html).toContain("Red · Ascent");
    expect(html).toContain("Blue · Ascent");
  }
  expect(html).toContain("saves your progress automatically after each verified map");
  expect(html).toContain("No dates required");
  expect(html).toContain("Unfinished maps must be replayed");
  expect(html).not.toContain("Watch sample recap");
  expect(html).toContain(`data-route="${card.key}"`);
  const art = data.chapters[0].sides[0].art + "-route.svg";
  expect(statSync("public/library-owned/"+art).size).toBeGreaterThan(0);
  expect(readFileSync("public/library-owned/preview.css","utf8")).toContain(`[data-route="${card.key}"] {background-image:url("./${art}")`);
  expect(readFileSync("../launcher/scripts/sync-shared-ui.js","utf8")).toContain(art);
  for (const [i,chapter] of data.chapters.entries()) {
    expect(html).toContain(`aria-label="Mission ${i+1}: ${chapter.name}" aria-pressed="${i===0}"`);
  }
});

it("shows the next chapter until the last map is complete",()=>{
  const row={name:"Dead Letter",total:5};
  expect(savedCampaignLabel({...row,next:0})).toContain("Continue to chapter 1");
  expect(savedCampaignLabel({...row,next:2})).toBe("Dead Letter · 2 of 5 complete · Continue to chapter 3");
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
