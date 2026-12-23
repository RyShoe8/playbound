import { readFileSync, statSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { previewCampaign } from "@/lib/events/campaignPreview";
import { missions, missionMap } from "../../../public/library-owned/campaignSamples.mjs";
import { CampaignPreview } from "./CampaignPreview";

vi.mock("next-auth/react", () => ({ useSession: () => ({data:null}) }));

it.each(missions)("embeds the public recap and each $title mission in order", card => {
  const data = previewCampaign(card.key)!;
  const html = renderToStaticMarkup(<CampaignPreview data={data}/>);
  expect(html.match(/<video /g)).toHaveLength(1);
  expect(html).toContain(`src="/library-owned/recaps/${card.key}.mp4"`);
  expect(html).toContain("Sample recap · "+card.sample);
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

it("keeps positions with their mission and falls back for uncharted missions", () => {
  const {card,chapters} = previewCampaign("dead-letter")!;
  const {stops} = missionMap(card,chapters)!;
  expect(missionMap(card,[...chapters].reverse())!.stops).toEqual([...stops].reverse());
  expect(missionMap(card,[{name:"Unknown"}])).toBeNull();
});
