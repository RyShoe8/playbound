export type MissionCard = {
  slug: string;
  key: string;
  title: string;
  game: string;
  label: string;
  story: string;
  setup: string;
  chapters: number;
  sample: string;
  gameplay?: boolean;
  previewOnly?:boolean;
  /** Made by the game's own community under an open licence. */
  library?:boolean;
  credit?:string; source?:string; addons?:string[]; media?:boolean; min?:number; max?:number;
};
export const previewCards: readonly MissionCard[];
export const missions: readonly MissionCard[];
export function campaignPart(slug?: string): {one:string;many:string;title:string};
export function countParts(slug: string, count: number): string;
export function campaignWait(slug: string): {status:string;hint:string};
export function campaignProgress(slug?: string): string;
export function campaignFacts(card: MissionCard): [string,string][];
export function savedCampaignLabel(row: {name:string;next:number;total:number;game?:string}): string;
export function recapSample(card: MissionCard): {path:string;poster:string;label:string;note:string};
export function missionMap(card: MissionCard, chapters: readonly {name:string}[]): {
  caption: string;
  stops: {name:string;x:number;y:number}[];
} | null;
export function campaignGroups<T extends MissionCard>(cards: readonly T[]): {own:T[];games:{slug:string;game:string;cards:T[]}[]};
export function campaignScores(players: readonly {name:string;team:string}[], et:boolean, totals:boolean, gameSlug?:string): {
  labels:string[];
  rows:{name:string;team:string;values:string[]}[];
};

export function planWithGroup(card:MissionCard): Promise<{schedule?:(string | null)[]} | null>;
