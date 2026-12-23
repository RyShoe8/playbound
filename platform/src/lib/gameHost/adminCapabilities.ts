import type {ServerOption} from "./catalogSnapshot";
import {getServerSettingProfile} from "../serverControl/settings";
import {gameRulePresets} from "../serverControl/gameRulePresets";
import {serverCommandChoices} from "../serverControl/commandCatalog";
import {companions} from "../../../public/library-owned/worldTools.mjs";
import {hasWorldBackups,hasWorldFileBrowser} from "../dedicatedHosting/worldSupport";
import {campaignTemplate} from "../events/campaignTemplates";
import {hostedCampaign,evidenceKey} from "../events/campaignVerification";

export function adminCapabilities(r:Pick<ServerOption,"slug"|"key"|"recipe"|"title"|"edition"|"name"|"occupancy"|"reason"|"version"|"verified"|"ready"|"testedAt"|"eligible"|"eventHosting"|"published"|"archived">){
  const profile=getServerSettingProfile(r.slug,r.edition);
  const channel=profile?.controlChannel;
  const reads:string[]=[];
  if(r.occupancy)reads.push("Connected player count");
  if(channel)reads.push("Player name","Session ID");
  if(channel && channel!=="console-rimworld")reads.push("Bot flag");
  if(channel==="rcon-source"||channel==="rcon-quake3"||channel==="rcon-quake2")reads.push("Ping when reported");
  if(channel==="rcon-quake3"||channel==="rcon-quake2"||channel==="rcon-darkplaces")reads.push("Live points");
  if(channel&&profile?.maps)reads.push("Current map");
  const files=hasWorldFileBrowser(r.recipe);
  const archive=hasWorldBackups(r.recipe);
  const companion=files&&Object.hasOwn(companions,r.slug)?companions[r.slug]:null;
  const world=companion?[companion.roster,...(companion.log?[companion.log]:[]),
    ...(companion.hasMap!==false?["Saved map positions"]:[]),
    ...(r.recipe==="minecraft-java"||r.recipe==="minecraft-bedrock"?["Mode","Difficulty","Day","Spawn coordinates"]:[]),
    ...(r.recipe==="minecraft-java"?["Saved player inventories"]:[]),
    ...(r.recipe==="ark-survival-evolved"?["Tame levels, sex, tamer and imprint · The Island"]:[])]:[];
  const restartMap=profile?.settings.find(s=>s.feature==="map");
  const actions=["Start","Stop","Restart","Settings backup and restore",
    ...(channel?["Inspect roster","Console","Kick player","Ban by address when available",channel==="rcon-darkplaces"?"Unban on restart":"Unban"]:[]),
    ...(channel&&profile?.maps?["Change map now",...(profile.maps.nextCommand?["Queue next map"]:[]),...(profile.maps.rotation?["Map rotation"]:[])]:[]),
    ...(!profile?.maps&&restartMap?["Change map on restart"]:[]),
    ...(archive?["World backup and restore"]:[]),...(files?["World files"]:[])];
  const pilot=hostedCampaign(r.slug,r.edition);
  const coop=r.slug==="mindustry"||r.slug==="factorio";
  const et=r.slug==="wolfenstein-enemy-territory";
  return {
    key:r.key,title:r.title,name:r.name,recipe:r.recipe,version:r.version,reason:r.reason,ready:r.ready,verified:r.verified,
    channel,reads,actions,world,queryUnknown:r.occupancy==null,
    testedAt:r.testedAt,eligible:r.eligible,published:r.published,eventHosting:r.eventHosting,archived:r.archived,
    commands:serverCommandChoices(channel,profile?.slug).map(c=>({name:c.label,help:c.description})),
    presets:gameRulePresets(r.slug).map(p=>p.name),
    controls:profile?.settings.map(s=>({locked:s.feature==="slots",name:s.label,apply:s.apply,help:s.help,backend:s.backend,values:s.type==="enum"?s.options.map(o=>o.label).join(", "):s.type==="number"?[s.min!=null?"Min "+s.min:"",s.max!=null?"Max "+s.max:""].filter(Boolean).join(" · "):s.type==="boolean"?"On / off":"Text"}))??[],
    maps:channel&&profile?.maps?profile.maps.options.map(m=>m.label):restartMap?.type==="enum"?restartMap.options.map(m=>m.label):[],
    rotation:!!channel&&!!profile?.maps?.rotation,
    pilot:pilot&&{
      evidenceKey:evidenceKey(pilot),
      build:pilot.build,source:coop?"Server objective report":et?"ET: Legacy objective scoreboard":"Authenticated server log and replay footer",
      maps:campaignTemplate(pilot.gameSlug,pilot.editionSlug,pilot.template).chapters.map(ch=>ch.name),label:coop?campaignTemplate(pilot.gameSlug,pilot.editionSlug,pilot.template).name:et?"Dead Letter · ET: Legacy":"Northline · Red Alert",
      reads:coop?["Crew","Objective","Target","Progress","Duration"]:["Teams","Map winner","Duration","Campaign wins","Human appearances",...(et?["Seat","Attack or defense","Bot substitutions","Kills","Deaths","Assists","XP"]:["Individual outcome","Time of decision"])],
      controls:coop?["Three stages","Confirm crew","Start mission"]:et?["Five objective maps","Alternate sides","Assign squads","Fill up to four bots","Start match"]:["Five 1v1 maps","Two authenticated profiles","Record server replay","Lock map pool"],
      limit:coop?"All players must be present for the objective.":et?"No credit to humans for bot performance.":"No unit kills, economy totals or in-match points in the replay footer."
    }
  };
}
