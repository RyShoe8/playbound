import type {MissionCard} from "./campaignSamples.mjs";
type TrialGame={
  title:string;game:string;edition:string;players:[number,number];versus?:boolean;race?:boolean;
  mode:string;setup:string;join:string;steps:string[];tips:string[];sender:string;
  metric:string;scores:[number,number][];accent:string;style:string;
};
export const trialGames:Record<string,TrialGame>;
export function trialStory(slug:string):{summary:string;chapters:{name:string;briefing:string}[]}|undefined;
export function trialInfo(slug:string):TrialGame|undefined;
export function isTrial(card?:Pick<MissionCard,"slug"|"key">):boolean;
export function trialGameLink(card:MissionCard,party?:boolean):string;
export const trialCards:MissionCard[];
export const trialPins:[number,number][];
export function trialEnding(slug:string,winners:(string|null)[],label?:(id:string)=>string):string|undefined;
