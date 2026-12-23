export type MissionCard = {
  slug: string;
  key: string;
  title: string;
  game: string;
  label: string;
  story: string;
  chapters: number;
  sample: string;
  gameplay?: boolean;
};
export const missions: readonly MissionCard[];
export function recapSample(card: MissionCard): {path:string;label:string;note:string};
export function missionMap(card: MissionCard, chapters: readonly {name:string}[]): {
  caption: string;
  stops: {name:string;x:number;y:number}[];
} | null;
export function watchSample(card: MissionCard, trigger: HTMLElement): void;
