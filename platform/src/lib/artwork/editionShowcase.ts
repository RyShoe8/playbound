import records from "./editionShowcases.json";
import type { MediaSource } from "./selection";

type ReviewedScene = {
  id: string;
  title: string;
  product: string;
  cover: string;
  wordmark?: string;
  image: string;
  index?: number;
  reference?: boolean;
  original?: string[];
  source?: string;
  author?: string;
};
const scenes: Readonly<Record<string, ReviewedScene>> = records;
type Context = { id?: string; status?: string; visibility?: string };

export type EditionShowcase = {
  image: string;
  landscape?: string;
  wordmark?: string;
  reference?: boolean;
  source?: string;
  author?: string;
};

function match(src: MediaSource, ctx: Context) {
  const row = src.build && scenes[src.build];
  if (!row || ctx.id !== row.id || ctx.status !== "active" || ctx.visibility !== "public" ||
      row.title !== src.title || row.product !== (src.product || "") || row.cover !== (src.cover || "")) return;
  return row;
}

// Only extend an unchanged editor gallery. Never write into cached arrays, add
// a second copy on re-projection, or turn a parent reference into a screenshot.
export function additionalStill(src: MediaSource, ctx: Context): MediaSource | undefined {
  const row = match(src, ctx);
  const shots = src.shots ?? [];
  if (!row?.source || row.reference || !row.original || row.original.length !== shots.length ||
      !row.original.every((url, i) => url === shots[i]) || shots.includes(row.image)) return;
  return { ...src, shots: [...shots, row.image] };
}

// Select only a frame that survived the current projection. An existing logo
// takes priority over PlayBound lettering. Neither affects the library card.
export function editionShowcase(src: MediaSource, ctx: Context, parentShots?: string[]): EditionShowcase | undefined {
  const row = match(src, ctx);
  if (!row) return;
  const shots = row.reference ? parentShots : src.shots;
  const index = row.original?.length ?? row.index;
  if (index == null || shots?.[index] !== row.image ||
      (row.reference && src.shots?.length) ||
      (row.original && (shots.length !== index + 1 || !row.original.every((url, i) => shots[i] === url)))) return;
  return {
    image: row.image,
    ...(!src.logo && row.wordmark && { wordmark: "/media/wordmarks/" + row.wordmark }),
    ...(row.reference && { reference: true }),
    ...(row.source && { source: row.source }),
    ...(row.author && { author: row.author }),
  };
}
