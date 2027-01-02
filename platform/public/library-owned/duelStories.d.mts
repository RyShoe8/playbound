import type { MissionCard } from "./campaignSamples.mjs";
export type DuelStory = {
  key:string; slug:string; game:string; title:string; label:string; story:string; summary:string; setup:string; credit:string;
  sender:string; role:string; goal:string; rule:string;
  /** Leads into the rival's name. */
  contact:string; log:string; caption:string; pins:[number,number][];
  chapters:{name:string;title:string;story:string;steps:string[];tip:string}[];
  /** Read after a won campaign, then after a lost one. */
  ending:[string,string];
  honors:[string,string,string,string];
  /** A strategy game has units to lose, not a score. */
  strategy?:boolean;
  /** A race is decided by time alone. The score is each player's time in tenths of a second. */
  race?:boolean;
  /** The one number a result shows, for games that report no kills. Company value is in thousands of pounds. */
  counts?:"Company value"|"Rounds won"|"Civilization score";
  /** Example board: winning seat, score or time, then kills and deaths by seat if the server reports them. */
  sample:[number,string,[number,number][]][];
};
export const duelStories:readonly DuelStory[];
export function duelForGame(slug:string):DuelStory|undefined;
export function duelForKey(key:string):DuelStory|undefined;
export const duelCards:readonly MissionCard[];
