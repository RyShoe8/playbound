import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { parseCatalogIntegrations } from "@/lib/integrations/catalogConfig";
import { refreshCatalogIntegrations } from "@/lib/integrations/overlayLoader";
import { getMultiplayerAdapter } from "@/lib/multiplayer/adapters";
import { catalogParty } from "@/lib/multiplayer/catalogParty";
import { toGame } from "@/lib/catalog";
import { listEditionsForGame } from "@/lib/editions";
import { canUseCouch, canSelfHost } from "@/lib/multiplayer/hostModes";
import { getPartyHostableGame } from "@/lib/gameHost/catalog";
import { isPendingDedicatedGame } from "@/lib/dedicatedHosting/pendingGames";
import { supportsSavedWorlds } from "@/lib/savedWorldGames";
import { hasServerProvider } from "@/lib/servers/registry";
import { IntegrationsEditor } from "@/components/admin/integrations/IntegrationsEditor";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: `Admin · Multiplayer ${slug}` } satisfies Metadata;
}

export default async function AdminGameMultiplayerPage({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  await dbConnect();
  await refreshCatalogIntegrations();
  const doc = await CatalogGame.findOne({ slug }).lean();
  if (!doc) notFound();
  const game = toGame(doc as Record<string, unknown>);
  const party = catalogParty(game, await listEditionsForGame(game, { includeInactive: false }));

  const adapter = getMultiplayerAdapter(slug);
  const hosted = getPartyHostableGame(slug);
  const effective: Array<[string, string]> = [
    ["Adapter", `${adapter.adapterType} (${adapter.tier})`],
    ["Start Party", (party.launchable ? "Yes · " : "No · ") + party.detail],
    ["Configured host modes", party.modes.join(", ") || "None"],
    ["Client can host", canSelfHost(slug) ? "Yes" : "No"],
    ["Couch streaming", canUseCouch(slug) ? "Yes" : "No"],
    ["LAN over Connect", adapter.adapterType === "virtual-lan" ? "Yes" : "No"],
    ["PlayBound server", hosted ? `${hosted.protocol.toUpperCase()} ${hosted.defaultPort}–${hosted.portEnd}` : isPendingDedicatedGame(slug) ? "Pending" : "No"],
    ["Saved worlds", supportsSavedWorlds(slug) ? "Yes" : "No"],
    ["Player counter", hasServerProvider(slug) ? "Yes" : "No"],
  ];

  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{doc.title} · Multiplayer</h1>
        <p className="mt-1 text-muted-foreground">
          How Connect plays this game. The catalog block below wins over the code registries; leave it empty to keep the
          code defaults. VPS server recipes still live in game-host/.
        </p>
      </div>
      <section className="space-y-2">
        <h2 className="text-lg font-bold">In effect now</h2>
        <dl className="grid gap-x-6 gap-y-1 rounded-xl border border-border p-4 text-sm sm:grid-cols-[12rem_1fr]">
          {effective.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-semibold">{k}</dt>
              <dd className="text-muted-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-bold">Catalog integrations</h2>
        <p className="text-xs text-muted-foreground">Schema: src/lib/integrations/catalogConfig.ts</p>
        <IntegrationsEditor slug={doc.slug} initial={parseCatalogIntegrations(doc.integrations)} />
      </section>
    </div>
  );
}
