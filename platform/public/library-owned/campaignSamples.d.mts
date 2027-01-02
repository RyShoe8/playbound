export type MissionCard = {
  slug: string;
  edition?: string;
  key: string;
  title: string;
  game: string;
  label: string;
  story: string;
  setup: string;
  chapters: number;
  /** Fewest and most people one party can bring. Absent when the game sets no useful limit. */
  players?: [number, number];
  versus?: boolean;
  sample: string;
  collection?: string;
  requirements?:string;
  joinSteps?:string;
  credit?: string;
  gameplay?: boolean;
  previewOnly?:boolean;
};
export const campaignGames: readonly string[];
export function matchesCampaign(card:MissionCard,game:string,search:string):boolean;
export const previewCards: readonly MissionCard[];
export function visibleCampaigns(testing?:boolean):readonly MissionCard[];
export {isTrial} from "./campaignTrials.mjs";
export function partyTrial(party:{name?:string|null;status?:string;gameSlug?:string|null;editionSlug?:string|null;campaign?:unknown;eventId?:unknown;tournamentMatchId?:unknown}):MissionCard|null;
export const missions: readonly MissionCard[];
export function campaignPart(slug?: string): {one:string;many:string;title:string};
export function countParts(slug: string, count: number): string;
export function campaignWait(slug: string): {status:string;hint:string};
export function campaignProgress(slug?: string): string;
export function crewSetup(key?: string, stage?: number): {text:string} | undefined;
export function campaignFacts(card: MissionCard): [string,string][];
export function savedCampaignLabel(row: {name:string;next:number;total:number;game?:string}): string;
export function recapSample(card: MissionCard): {path:string;poster:string;label:string;note:string};
export function missionNames(card: MissionCard): string[];
export function missionMap(card: MissionCard, chapters: readonly {name:string}[]): {
  caption: string;
  stops: {name:string;x:number;y:number}[];
} | null;
export function campaignScores(players: readonly {name:string;team:string}[], et:boolean, totals:boolean, gameSlug?:string): {
  labels:string[];
  rows:{name:string;team:string;values:string[]}[];
};

export function planWithGroup(card:MissionCard): Promise<{schedule?:(string | null)[]} | null>;

export const routeMetrics: Record<"battle-for-wesnoth"|"freedoom"|"mindustry"|"hurry-curry",string[]>;
