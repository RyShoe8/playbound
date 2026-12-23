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
export function watchSample(card: MissionCard, trigger: HTMLElement): void;
