export const tournamentGuide: {
  title: string;
  intro: string;
  steps: readonly [string,string][];
  sizes: readonly number[];
};
export function mountBracketDemo(host:HTMLElement): (size:number)=>void;
