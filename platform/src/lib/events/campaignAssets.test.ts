import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { campaignAssets } from "./campaignAssets";
import { previewCampaign } from "./campaignPreview";
import { coopStories } from "../../../public/library-owned/coopStories.mjs";
import { matchesCampaign, missions, previewCards } from "../../../public/library-owned/campaignSamples.mjs";

describe("co-op library", () => {
  it("keeps keys unique and the live Mindustry mission independent of its two previews", () => {
    expect(new Set(previewCards.map(c=>c.key)).size).toBe(previewCards.length);
    expect(missions.filter(c=>c.slug==="mindustry").map(c=>c.key)).toEqual(["series-mindustry"]);
    expect(previewCards.filter(c=>matchesCampaign(c,"Mindustry"," ereKIR ")).map(c=>c.key)).toEqual(["coop-erekir"]);
    expect(previewCards.filter(c=>matchesCampaign(c,"Freedoom","erekir"))).toHaveLength(0);
    expect(["battle-for-wesnoth","freedoom","mindustry","hurry-curry"].map(slug=>coopStories.filter(c=>c.slug===slug).length)).toEqual([28,2,2,1]);
  });
  it.each(coopStories)("checks files, seats and totals for $key", route => {
    const preview=previewCampaign(route.key)!;
    expect(preview.card.previewOnly).toBe(true);
    expect(missions.some(m=>m.key===route.key)).toBe(false);
    const {fields,assets}=campaignAssets(preview.card,preview);
    expect(Object.values(fields).every(Boolean)).toBe(true);
    for (const [name, path] of Object.entries(assets)) {
      const file=readFileSync("public"+path);
      if(name==="Video") expect(file.toString("ascii",4,8)).toBe("ftyp");
      else if(name==="Poster") expect(file.readUInt16BE(0)).toBe(0xffd8);
      else expect(file.toString()).toContain("<svg");
    }
    const {total,missions:rounds}=preview.stats;
    expect(total.rows.length).toBe(route.seats);
    for (const chapter of preview.chapters) {
      expect(new Set(chapter.sides.map(s=>s.recipient)).size).toBe(route.seats);
    }
    total.rows.forEach((row,s)=>row.slice(1).forEach((n,k)=>{
      expect(n).toEqual(rounds.reduce((sum,r)=>sum+Number(r.rows[s][k+1]),0));
    }));
  });
  it("flags incomplete preview data before anyone can mistake it for a finished route", () => {
    const data=previewCampaign("coop-ooze")!;
    const {fields}=campaignAssets(data.card,{...data,chapters:[]});
    expect(fields["Mission order and map pins"]).toBe(false);
    expect(fields["Story and player orders"]).toBe(false);
  });
});
