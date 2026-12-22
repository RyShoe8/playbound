import {renderToStaticMarkup} from "react-dom/server";
import {expect,it} from "vitest";
import {CampaignProgress} from "./CampaignProgress";
import {campaignSummary,editStory} from "../../lib/events/campaign";
import {scheduleMissions,etBuild} from "../../lib/events/campaignMissions";

const pair=[{id:"a",name:"Ace"},{id:"b",name:"Skye"}];
function campaign(slug=etBuild.gameSlug as string){
  return scheduleMissions(slug,"demo","a",pair,new Date("2026-12-01T12:00:00Z"));
}
it("personalizes opposite orders and carries stable bot callsigns from the roster to the radio",()=>{
  const c=campaign();
  const one=campaignSummary(c,"a");
  const two=campaignSummary(c,"b");
  expect(one.mission?.orders).toHaveLength(1);
  expect(one.mission?.recipient).toBe("Ace");
  expect(one.mission?.lead).toContain("Sparrow and Piper");
  expect(one.mission?.orders[0].role).toBe("Allies · Attack");
  expect(two.mission?.orders[0].role).toBe("Axis · Defend");
  expect(two.mission?.lead).toContain("Duke and Flint");
  expect(campaignSummary(c).mission?.orders).toHaveLength(2);
  const markup = '<img src="x" alt="Mission flag" />';
  const revised=editStory(c,"a",0,"briefing","Meet by the flag " + markup);
  const html=renderToStaticMarkup(<CampaignProgress initial={campaignSummary(revised,"a")} eventId="demo" gameSlug={c.gameSlug}
    organizer={false} sample gameName="ET" description="Mission"/>);
  expect(html).toContain('data-mural="dead-letter"');
  expect(html).toContain('data-scene="1"');
  expect(html).toContain("Sparrow on the radio");
  expect(html).toContain("Meet by the flag &lt;img");
  expect(html).not.toContain(markup);
  expect(html).toContain("Destroy both anti-tank guns");
});
it.each([etBuild.gameSlug,"openra"])("has a unique scene, an objective and three steps on each %s map",slug=>{
  const c=campaign(slug);
  const titles=new Set();
  for(let i=0;i<5;i++){
    const m=campaignSummary({...c,next:i},"b").mission!;
    expect(m.chapter).toBe(i+1);
    titles.add(m.title);
    expect(m.orders[0].steps).toHaveLength(3);
    if(slug==="openra"){
      expect(m.lead).toContain("Ace");
      expect(m.recipient).toBe("Commander Skye");
      expect(m.voice).toBeUndefined();
    }else expect(m.orders[0].role).toContain(i%2?"Attack":"Defend");
  }
  expect(titles.size).toBe(5);
});
