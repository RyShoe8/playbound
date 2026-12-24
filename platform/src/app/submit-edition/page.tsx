import { GENRES } from "@/lib/gamePayload";
import { SubmitGameForm } from "@/components/SubmitGameForm";
import { listGames } from "@/lib/catalog";
import { pageMetadata } from "@/lib/seo";
import { FreeHostingNote } from "@/components/submissions/FreeHostingNote";

const description = "Suggest an edition of a game in the PlayBound catalog. Include its official link and explain how this release differs from the base game.";
export const metadata = pageMetadata({ title: "Submit an edition", description, path: "/submit-edition" });

export default async function Page({ searchParams }: { searchParams: Promise<{ game?: string | string[] }> }) {
  const games = (await listGames()).map(({ slug, title }) => ({ slug, title })).sort((a, b) => a.title.localeCompare(b.title));
  const { game } = await searchParams;
  // Only preselect a slug that is really in the list; anything else falls back to "Choose a game".
  const initialBaseGameSlug = typeof game === "string" && games.some((g) => g.slug === game) ? game : "";
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Submit an edition</h1>
      <p className="text-sm text-muted-foreground">{description}</p>
      <FreeHostingNote noun="edition" />
      <SubmitGameForm genreOptions={[...GENRES].sort()} kind="edition" games={games} initialBaseGameSlug={initialBaseGameSlug} />
    </div>
  );
}
