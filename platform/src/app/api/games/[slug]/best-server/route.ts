import { pulseSource } from "@/lib/servers/pulseSource";
import { NextResponse } from "next/server";
import { listServersForGame } from "@/lib/servers/registry";
import { pickBestServer, type ViewerLocation } from "@/lib/servers/pickBestServer";
import { eligiblePulseServers, publicChoice, pulseShortlist } from "@/lib/servers/pulseCandidates";
import { pulseEditionsFor, supportsPulseSelection } from "@/lib/servers/pulseCoverage";
import { listEditionsForGame } from "@/lib/editions";
import { getGame } from "@/lib/catalog";

/**
 * GET /api/games/[slug]/best-server — the server "Join Multiplayer" would join.
 *
 * Deliberately computed per click rather than per library render. Deciding
 * this for every game on a library page would fan out to every provider in the
 * catalog on every page load, which is the cost the Ops work spent a session
 * removing. The button's *presence* is driven by the cached activity snapshot;
 * this route is what runs when someone actually asks to join.
 *
 * Returns `server: null` rather than a bad server when nothing qualifies — the
 * caller shows "no good server right now" instead of dropping the player into
 * an empty or distant one. See pickBestServer for what qualifies.
 */

function parseCoord(value: string | null): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Viewer position from Vercel's edge headers — no browser permission prompt. */
function viewerFrom(req: Request): ViewerLocation {
  const lat = parseCoord(req.headers.get("x-vercel-ip-latitude"));
  const lon = parseCoord(req.headers.get("x-vercel-ip-longitude"));
  if (lat == null || lon == null) return null;
  return { lat, lon };
}

/**
 * Whether the catalog gives this game a command-line join.
 *
 * Read from the editions rather than from a list kept here, so it cannot drift
 * from what the launcher is actually told to run. The launcher additionally
 * owns connect syntax for some slugs in services/connectArgs.js, which this
 * cannot see — so a `false` here means "the catalog does not describe a join",
 * not "no join exists anywhere". Being conservative is the right direction:
 * the web hides a button it is unsure about rather than promising a join it
 * cannot deliver.
 */
async function catalogDescribesDirectJoin(slug: string, selected: string | null): Promise<boolean> {
  try {
    const game = await getGame(slug, { includeTesting: true });
    if (!game) return false;
    const editions = await listEditionsForGame(game);
    return editions.some((edition) => {
      if (selected ? edition.slug !== selected : !edition.isDefault && edition.slug !== "official") return false;
      const config = (
        edition.installConfig as { playbound_installer?: { connectArgs?: unknown } } | undefined
      )?.playbound_installer;
      return Array.isArray(config?.connectArgs) && config.connectArgs.length > 0;
    });
  } catch (err) {
    console.error(`[best-server] edition read failed for ${slug}:`, err);
    return false;
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug: rawSlug } = await params;
  const slug = String(rawSlug || "").trim();
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
    return NextResponse.json({ error: "Invalid game" }, { status: 400 });
  }

  try {
    const query = new URL(req.url).searchParams;
    const edition = query.get("edition");
    if (edition && !/^[a-z0-9][a-z0-9-]*$/.test(edition)) {
      return NextResponse.json({ error: "Invalid edition" }, { status: 400 });
    }
    const version = query.get("version") || "";
    const automatic = supportsPulseSelection(slug, edition);
    if (!automatic && pulseEditionsFor(slug).length) {
      return NextResponse.json({ server: null, canDirectJoin: false, reason: "unsupported" });
    }
    const [result, canDirectJoin] = await Promise.all([
      automatic ? pulseSource(slug, edition) : listServersForGame(slug),
      // Reviewed Pulse adapters also have built-in launcher join arguments.
      automatic ? true : catalogDescribesDirectJoin(slug, edition),
    ]);
    if (!result.supported) {
      return NextResponse.json({ server: null, canDirectJoin, reason: "unsupported" });
    }
    // Filter the legacy fallback too. A timeout must never send someone to
    // an in-progress OpenRA match or an ET placeholder.
    const servers = automatic
      ? eligiblePulseServers(slug, edition, result, Date.now(), /^release-\d{8}$/.test(version) ? version : undefined)
      : result.servers;
    const viewer = viewerFrom(req);
    const best = pickBestServer(servers, viewer);
    const extra = automatic && query.get("pulse") === "1"
      ? { candidates: pulseShortlist(servers, viewer, best?.server.id) }
      : {};
    if (!best) {
      // A hosted room may have a region but no coordinates. Let the actual
      // gaming device time eligible hosts without guessing an address here.
      if (automatic && servers.length && query.get("handoff") === "launcher") {
        const target = new URLSearchParams({ autoPick: "1" });
        if (edition) target.set("edition", edition);
        return NextResponse.json({ canDirectJoin, server: null, joinUrl: `playbound://join/${slug}?${target}` });
      }
      // Distinguish "nobody is playing" from "we could not judge the servers",
      // because the two need different words in the UI.
      const reason = servers.length === 0 ? "no-servers" : "none-suitable";
      return NextResponse.json({ server: null, canDirectJoin, reason, ...extra });
    }

    const { server } = best;
    const joinUrl =
      `playbound://join/${encodeURIComponent(slug)}` +
      `?host=${encodeURIComponent(server.host)}` +
      `&port=${encodeURIComponent(String(server.port))}` +
      `&name=${encodeURIComponent(server.name || "")}` +
      (edition ? `&edition=${encodeURIComponent(edition)}` : "") +
      (automatic && server.mod ? `&gameMod=${encodeURIComponent(server.mod)}` : "") +
      (automatic ? "&autoPick=1" : "");

    return NextResponse.json({
      canDirectJoin,
      server: publicChoice(server, best.latencyMs),
      ...extra,
      joinUrl,
    });
  } catch (err) {
    console.error(`[best-server] ${slug}:`, err);
    return NextResponse.json({ error: "Could not read servers" }, { status: 500 });
  }
}
