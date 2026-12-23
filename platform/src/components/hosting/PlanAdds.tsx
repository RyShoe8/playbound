import type { PublicHostingGame } from "@/lib/dedicatedHosting/publicTier";
import type { HostingGameArt } from "@/lib/dedicatedHosting/publicGameArt";
import { HostingGameTile } from "./HostingGameTile";

/** The games, or versions of a game, that set this plan apart. */
export function PlanAdds({ heading, text, games, art }: {
  heading: string;
  text: string;
  games: PublicHostingGame[];
  art: Record<string, HostingGameArt>;
}) {
  if (!games.length) return null;
  return (
    <section className="space-y-4">
      <div className="max-w-3xl">
        <h2 className="text-2xl font-bold">{heading}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{text}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {games.map((game) => <HostingGameTile key={game.gameSlug} game={game} art={art[game.gameSlug]} />)}
      </div>
    </section>
  );
}
