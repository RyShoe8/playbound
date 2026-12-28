import type { SharedGamingProfile } from "../../src/lib/gameActivity/sharedProfile";
import type { CampaignHonor } from "../../src/lib/events/campaignHonors";
export function mountGamingProfile(root:HTMLElement, options:{
  recaps?:(action:Record<string,unknown>)=>Promise<unknown>;
  icons:Record<string,string>; shared?:SharedGamingProfile; openGame:(slug:string)=>void;
  achievementLink?:boolean;
  reviewGame?:(slug:string,edition:string|null)=>void;
  sessionImage?:(src:string)=>string|undefined;
  openCampaign:()=>void; openStores:()=>void; retro:(host:HTMLElement,onUser?:(user:string|null)=>void)=>void;
  downloadExtension:()=>void;
  request:(action?:Record<string,unknown>)=>Promise<unknown>;
}):Promise<void>;
export function platformAwards(root:HTMLElement, game:import("../../src/lib/gameActivity/platformAchievements").PlatformGame):void;
export function heroicGogProgress(library:unknown,cache:unknown):{source:"heroic-gog";games:import("../../src/lib/gameActivity/platformAchievements").PlatformGame[]};
export function campaignAwards(root:HTMLElement,badges:CampaignHonor[],icons:Record<string,string>,preview?:boolean):void;

export function mountMissionRecaps(root:HTMLElement,request:(action:Record<string,unknown>)=>Promise<unknown>,own?:boolean):Promise<void>;
