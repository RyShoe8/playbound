import type {MissionCard} from "./campaignSamples.mjs";
export function mountTrial(host:HTMLElement,card:MissionCard,chapters:{name:string}[],
  request:(data:unknown)=>Promise<unknown>,openParty:(id:string)=>void,select:(i:number)=>void):()=>void;
