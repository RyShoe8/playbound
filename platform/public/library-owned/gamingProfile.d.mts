import type { GamingProfile } from "../../src/lib/gameActivity/profile";
import type { CampaignHonor } from "../../src/lib/events/campaignHonors";
export function mountGamingProfile(root:HTMLElement, options:{
  icons:Record<string,string>; shared?:GamingProfile; openGame:(slug:string)=>void;
  openCampaign:()=>void; openStores:()=>void; retro:(host:HTMLElement)=>void;
  request:(action?:Record<string,unknown>)=>Promise<unknown>;
}):Promise<void>;
export function campaignAwards(root:HTMLElement,badges:CampaignHonor[],icons:Record<string,string>,preview?:boolean):void;
