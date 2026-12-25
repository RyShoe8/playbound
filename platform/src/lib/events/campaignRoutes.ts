import routes from "../../../game-host/campaignRoutes.json";
import {coopStories} from "../../../public/library-owned/coopStories.mjs";
import type {CampaignTemplate} from "./campaignTemplates";

export function routeFor(key?:string) {
  if(!key || !Object.hasOwn(routes,key))return;
  const route=routes[key as keyof typeof routes];
  const story=coopStories.find(c=>c.key===key);
  if(!story || route.slug!==story.slug || route.seats!==story.seats || route.maps.length!==story.chapters.length)
    throw Error("Campaign catalog mismatch");
  return {...route, story, key, edition:route.slug==="freedoom"?"zandronum":"official"};
}

export const routeTemplates:CampaignTemplate[]=Object.keys(routes).map(key=>{
  const {story,edition}=routeFor(key)!;
  return {
    key, version:1, gameSlug:story.slug, editions:[edition], name:story.title, summary:story.story,
    chapters:story.chapters.map(ch=>({name:ch.name,briefing:ch.goal})),
    presentation:{theme:"operations",section:story.title,next:"Next mission",log:"After-action reports",stats:"Crew totals",art:"cover"},
    dispatch:(name,winner)=>winner?"The crew cleared "+name+".":"The crew fell at "+name+".",
    leader:(name,n)=>name+" scored "+n+" kills.",
    losses:(name,n)=>name+" took "+n+" losses.",
  };
});
