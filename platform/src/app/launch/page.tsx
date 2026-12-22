import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { isIP } from "node:net";
import { getEditionBySlug } from "@/lib/editions";
import { getGame } from "@/lib/catalog";
import { pageMetadata } from "@/lib/seo";
import { LaunchGatewayClient } from "@/components/launch/LaunchGatewayClient";

type Props = {
  searchParams: Promise<{
    game?: string;
    slug?: string;
    edition?: string;
    host?: string;
    port?: string;
    name?: string;
    eventId?: string;
    action?: "join" | "install" | "play";
  }>;
};

function serverHost(value?: string) {
  if (!value || value.length > 253) return null;
  const raw = value.startsWith("[") && value.endsWith("]") ? value.slice(1,-1) : value;
  if (isIP(raw)) return raw;
  return !/^[\d.]+$/.test(value) && value.split(".").every(part =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)) ? value : null;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const gameSlug = sp.game || sp.slug || "game";
  const game = await getGame(gameSlug);
  const title = game?.title || gameSlug;

  return pageMetadata({
    title: `Launch ${title} — 1-Click Join`,
    description: `1-Click launch and auto-join PlayBound match server for ${title}.`,
    path: "/launch",
    noIndex: true, // Internal handoff route
  });
}

export default async function LaunchPage({ searchParams }: Props) {
  // Per-request by nature: live data, the signed-in viewer, or both.
  // Reads the database before it reads anything request-scoped, which
  // Cache Components will not allow during a prerender.
  await connection();
  const sp = await searchParams;
  const gameSlug = sp.game || sp.slug;
  if (!gameSlug) {
    notFound();
  }

  if (typeof gameSlug !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(gameSlug) ||
      (sp.eventId && (typeof sp.eventId !== "string" || !/^[a-z0-9_-]{1,120}$/i.test(sp.eventId))) ||
      (sp.edition && (typeof sp.edition !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(sp.edition))) ||
      (sp.host && typeof sp.host !== "string") || (sp.name && typeof sp.name !== "string")) notFound();
  const game = await getGame(gameSlug);
  if (!game) notFound();
  const selected = sp.edition && sp.edition !== "official" ? await getEditionBySlug(game, sp.edition) : null;
  if (sp.edition && sp.edition !== "official" && !selected) notFound();
  const gameTitle = game.title || gameSlug;
  const coverImage = game?.coverImage || null;
  const portNum = sp.port && typeof sp.port === "string" && /^\d{1,5}$/.test(sp.port) ? Number(sp.port) : null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <LaunchGatewayClient
        key={[gameSlug,selected?.slug,sp.host,portNum,sp.action].join(":")}
        gameSlug={gameSlug}
        gameTitle={gameTitle}
        coverImage={coverImage}
        host={serverHost(sp.host)}
        port={portNum && portNum <= 65535 ? portNum : null}
        serverName={sp.name || null}
        editionSlug={selected?.slug || null}
        editionName={selected?.name || null}
        eventId={sp.eventId || null}
        action={sp.host || sp.port ? "join" : sp.action || "play"}
      />
    </div>
  );
}
