export type StoryBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "list"; items: { label?: string; text: string }[] };
export function catalogStory(text?: string, summaries?: Array<string | null | undefined>, title?: string):
  { intro: StoryBlock[]; more: StoryBlock[] };
