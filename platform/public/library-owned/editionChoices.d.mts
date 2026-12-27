export interface EditionChoice {
  base: string;
  alternate: string;
  label: string;
  detail: string;
  platforms: string[];
  target: string;
}
export function editionChoices(editions: readonly unknown[], selected: string, os?: string): EditionChoice[];
