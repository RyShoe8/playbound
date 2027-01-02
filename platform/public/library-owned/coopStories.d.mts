export type CoopStory = {
  key: string;
  slug: "battle-for-wesnoth" | "freedoom" | "mindustry" | "hurry-curry";
  title: string;
  seats: number;
  story: string;
  author: string;
  version: string;
  url: string;
  capture: string;
  requires: string[];
  chapters: {name:string;scene:string;goal:string}[];
};
export const coopStories: readonly CoopStory[];
