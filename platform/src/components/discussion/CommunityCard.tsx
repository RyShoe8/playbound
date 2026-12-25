import Link from "next/link";
import type { GameCommunityLinks } from "@/lib/data/types";
import { TelemetryAnchor } from "@/components/TelemetryAnchor";
import { SITE_DISCORD_INVITE } from "@/lib/site";
import { withOutboundUtm } from "@/lib/utm";

export function CommunityCard({
  gameSlug,
  gameTitle,
  communityLinks,
  compact,
}: {
  gameSlug: string;
  gameTitle: string;
  communityLinks?: GameCommunityLinks | null;
  compact?: boolean;
}) {
  const official = communityLinks?.officialDiscord;
  const showOfficial = official?.verified && official.inviteUrl;
  const officialHref = showOfficial
    ? withOutboundUtm(official!.inviteUrl, {
        campaign: "discord_official",
        content: gameSlug,
      })
    : null;
  /* One server for every game: games and editions have no rooms of their own. */
  const playboundHref = withOutboundUtm(SITE_DISCORD_INVITE, {
    campaign: "discord_playbound",
    content: gameSlug,
  });

  return (
    <div
      className={
        compact
          ? "flex flex-wrap gap-2"
          : "space-y-3 rounded-xl border border-border bg-card p-4"
      }
    >
      {!compact && (
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Community
        </p>
      )}

      {officialHref ? (
        <TelemetryAnchor
          href={officialHref}
          target="_blank"
          rel="noopener noreferrer"
          event="discord_clicked"
          properties={{ source: "official", gameSlug }}
          className={
            compact
              ? "rounded-full border border-border bg-secondary px-3 py-1.5 text-xs font-bold hover:bg-secondary/70"
              : "block rounded-lg border border-border bg-secondary/40 p-3 transition-colors hover:border-primary/40"
          }
        >
          {compact ? (
            "Official Discord ↗"
          ) : (
            <>
              <p className="font-semibold">Official Discord</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Talk directly with the {official!.serverName || gameTitle} community.
              </p>
              <p className="mt-2 text-sm font-semibold text-primary">Join Official Discord ↗</p>
            </>
          )}
        </TelemetryAnchor>
      ) : !compact ? (
        <div className="rounded-lg border border-dashed border-border p-3 text-sm">
          <p className="font-semibold">Official Discord</p>
          <p className="mt-1 text-muted-foreground">
            No verified official Discord has been submitted.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Developers can contact PlayBound to verify an official community link.
          </p>
        </div>
      ) : null}

      <TelemetryAnchor
          href={playboundHref}
          target="_blank"
          rel="noopener noreferrer"
          event="discord_clicked"
          properties={{ source: "playbound", gameSlug }}
          className={
            compact
              ? "rounded-full border border-border bg-secondary px-3 py-1.5 text-xs font-bold hover:bg-secondary/70"
              : "block rounded-lg border border-border bg-secondary/40 p-3 transition-colors hover:border-primary/40"
          }
        >
          {compact ? (
            "PlayBound Discord ↗"
          ) : (
            <>
              <p className="font-semibold">PlayBound Discord</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Meet other PlayBound players and find someone to play {gameTitle} with.
              </p>
              <p className="mt-2 text-sm font-semibold text-primary">Join PlayBound Discord ↗</p>
            </>
          )}
      </TelemetryAnchor>

      {!compact && (
        <p className="text-xs text-muted-foreground">
          Solved this in Discord?{" "}
          <Link
            href={`/games/${gameSlug}?tab=discussion`}
            className="font-semibold text-primary hover:underline"
          >
            Post the fix here
          </Link>{" "}
          so the next player can find it.
        </p>
      )}
    </div>
  );
}
