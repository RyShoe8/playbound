import { NextResponse } from "next/server";
import { getGame } from "@/lib/catalog";
import { requestIncludesTesting } from "@/lib/requestIncludesTesting";
import { hasServerProvider, isSingleMasterGame, listServersForGame } from "@/lib/servers/registry";
import { loadDedicatedServerSlugs } from "@/lib/servers/dedicatedGames";
import { partyServerList } from "@/lib/servers/pulseCandidates";
import { ensureCatalogIntegrations } from "@/lib/integrations/overlayLoader";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const includeTesting = await requestIncludesTesting(req);
  const game = await getGame(slug, { includeTesting });
  if (!game) {
    return NextResponse.json({ error: "Game not found" }, { status: 404 });
  }

  await ensureCatalogIntegrations();
  const markedServer = game.launchMethods.includes("server");
  const hasProvider = hasServerProvider(slug);
  const dedicated = (await loadDedicatedServerSlugs([game])).has(slug);
  if (!markedServer && !hasProvider && !dedicated) {
    return NextResponse.json({
      supported: false,
      servers: [],
      updatedAt: new Date().toISOString(),
      multiplayer: false,
    });
  }

  const listed = await listServersForGame(slug);
  const result = dedicated
    ? {
        ...listed,
        // A dedicated game with nothing running is an empty list, not an unsupported one.
        supported: true,
        updatedAt: listed.supported ? listed.updatedAt : new Date().toISOString(),
        // A single global lobby is not a server to pick; hosted rooms are.
        servers: isSingleMasterGame(slug)
          ? listed.servers.filter((s) => s.sourceType === "playbound_hosted")
          : listed.servers,
      }
    : listed;
  const edition = new URL(req.url).searchParams.get("partyEdition");
  return NextResponse.json(
    { ...result, servers: partyServerList(slug, edition, result.servers), multiplayer: true },
    {
      headers: {
        "Cache-Control": includeTesting
          ? "private, no-store"
          : "public, s-maxage=30, stale-while-revalidate=60",
        Vary: "Cookie, Authorization",
      },
    }
  );
}
