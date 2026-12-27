import { statSync } from "node:fs";
import { missions } from "./campaignCards";
import { describe, expect, it } from "vitest";
import { previewCampaign } from "./campaignPreview";

describe("read-only campaign previews", () => {
  it.each(["mindustry","factorio","valorant"])("previews all three %s chapters", game => {
    const { chapters } = previewCampaign("series-"+game)!;
    expect(chapters).toHaveLength(3);
    chapters.forEach(({sides}, i) => {
      expect(sides[0]).toMatchObject({art:game, chapter:i+1, recipient:"Ace"});
      expect(sides[0].orders[0].goal).toBeTruthy();
    });
  });
  it("shows both squads' actual orders on every Dead Letter map", () => {
    const { chapters } = previewCampaign("dead-letter")!;
    expect(chapters.map(c => c.name)).toEqual(["Oasis", "Battery", "Gold Rush", "Radar", "Fuel Dump"]);
    chapters.forEach(({ sides }, index) => {
      expect(sides.map(m => m.orders[0].role).sort()).toEqual(["Allies · Attack", "Axis · Defend"]);
      expect(sides[0].orders[0].team).not.toBe(sides[1].orders[0].team);
      expect(sides[0].chapter).toBe(index + 1);
      expect(sides[0].orders[0].goal).not.toBe(sides[1].orders[0].goal);
    });
  });
  it("previews five distinct Red Alert duels without a saved campaign", () => {
    const { chapters } = previewCampaign("northline")!;
    expect(new Set(chapters.map(c => c.name)).size).toBe(5);
    expect(chapters.every(c => c.sides[0].orders[0].role === "Red Alert · 1v1")).toBe(true);
    expect(previewCampaign("unknown")).toBeNull();
  });
});

it.each(missions)("matches the chapter count, sample and dispatches for $title", card => {
  const { chapters } = previewCampaign(card.key)!;
  expect(chapters).toHaveLength(card.chapters);
  expect(chapters[0].name).toBe(card.sample);
  expect(statSync("public/library-owned/recaps/"+card.key+".mp4").size).toBeGreaterThan(0);
  for (const { sides } of chapters) {
    for (const { story } of sides) {
      const paragraphs = story.split("\n\n");
      expect(paragraphs.length).toBeGreaterThanOrEqual(card.library ? 1 : 2);
      if (!card.library) expect(paragraphs.length).toBeLessThanOrEqual(3);
      expect(paragraphs.every(p => p.trim().length > 0)).toBe(true);
    }
  }
});

it.each(missions)("computes $title totals from all its missions without changing the example roster",card=>{
  const {stats,chapters}=previewCampaign(card.key)!;
  expect(stats.missions.length).toBe(chapters.length);
  for(const board of [...stats.missions,stats.total]){
    expect(board.rows.length).toBeGreaterThan(0);
    for(const row of board.rows)expect(row).toHaveLength(board.columns.length);
  }
  for(const metric of ["Kills","Deaths","Assists","XP","Final hits","Losses"]){
    const col=stats.total.columns.indexOf(metric);
    if(col<0 || !stats.missions[0].columns.includes(metric))continue;
    for(const row of stats.total.rows){
      const sum=stats.missions.reduce((v,m)=>v+Number(m.rows.find(other=>other[0]===row[0])![m.columns.indexOf(metric)]),0);
      expect(row[col]).toBe(sum);
    }
  }
});
it("keeps the rescue, duel and conquest recaps aligned with the sample boards",()=>{
  const rescue=previewCampaign("series-no-more-room-in-hell")!;
  expect(rescue.stats.missions[0].headline).toBe("2 of 4 rescued");
  expect(rescue.stats.total.headline).toContain("5 rescues");
  expect(previewCampaign("series-dune-2000")!.stats.missions[0].headline).toContain("Ace wins");
  expect(previewCampaign("series-project-reality-bf2")!.stats.missions[0].headline).toContain("12–0 tickets");
});
