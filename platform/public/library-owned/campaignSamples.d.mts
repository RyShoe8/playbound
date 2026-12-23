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
};
export const missions: readonly MissionCard[];
export const campaignProgress: string;
export function campaignFacts(card: MissionCard): [string,string][];
export function savedCampaignLabel(row: {name:string;next:number;total:number}): string;
export function recapSample(card: MissionCard): {path:string;poster:string;label:string;note:string};
export function missionMap(card: MissionCard, chapters: readonly {name:string}[]): {
  caption: string;
  stops: {name:string;x:number;y:number}[];
} | null;
export function campaignScores(players: readonly {name:string;team:string}[], et:boolean, totals:boolean, gameSlug?:string): {
  labels:string[];
  rows:{name:string;team:string;values:string[]}[];
};

export function planWithGroup(card:MissionCard): Promise<{schedule?:(string | null)[]} | null>;
