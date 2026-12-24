import { DraftSubmissionDetails } from "@/components/submissions/SubmittedDetails";
import {DedicatedReadiness} from "@/components/admin/DedicatedReadiness";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import type { GameEditorFocus } from "@/lib/admin/gameWorkspace";
import { listDevelopers } from "@/lib/developers";
import { getGame } from "@/lib/catalog";
import { gameAccessTiers } from "@/lib/access/tiers";
import type { GamePayload } from "@/lib/gamePayload";
import { toPayloadLauncherInstall, toPayloadCommunityLinks, toPayloadAccess } from "@/lib/gamePayload";
import { GameEditorForm } from "@/components/admin/GameEditorForm";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { normalizeStatus } from "@/lib/catalogStatus";

const HEADINGS: Record<GameEditorFocus, string> = {
  details: "Details",
  editorial: "Editorial",
  install: "Install & launch",
};

/** One workspace tab of the game editor. Every field stays in the form and saves together. */
export async function GameEditorPage({ slug, focus }: { slug: string; focus: GameEditorFocus }) {
  // Never prerendered — see the layout.
  await connection();
  // Connect before the parallel reads: bufferCommands is off, so the bare
  // CatalogGame.find below threw on a cold instance whenever it started
  // before the connection the findOne branch was still opening.
  await dbConnect();
  const [game, doc, developers, allGames, catalogTiers] = await Promise.all([
    getGame(slug, { includeUnpublished: true }),
    CatalogGame.findOne({ slug }).lean().catch(() => null),
    listDevelopers(),
    CatalogGame.find({}).select("slug title access.priceType").sort({ title: 1 }).lean(),
    gameAccessTiers(),
  ]);

  if (!game) notFound();

  let published = true;
  let status: GamePayload["status"] = "published";
  let submissionId: string | null = null;
  let managedBy: "admin" | "developer" = "admin";
  let ownerUserId: string | null = null;
  let serverLobbyAuth: GamePayload["serverLobbyAuth"] = null;

  if (doc) {
    status = normalizeStatus(doc as { status?: unknown; published?: unknown });
    published = status === "published";
    submissionId = doc.submissionId ? String(doc.submissionId) : null;
    managedBy = (doc.managedBy as "admin" | "developer") || "admin";
    ownerUserId = doc.ownerUserId ? String(doc.ownerUserId) : null;
    const auth = doc.serverLobbyAuth as
      | { username?: string | null; password?: string | null }
      | null
      | undefined;
    if (auth?.username || auth?.password) {
      serverLobbyAuth = {
        username: auth.username ?? null,
        password: auth.password ?? null,
      };
    }
  }

  // The public catalog adds fallback layouts. Never seed a write form with
  // calculated bindings, source labels or filtered feature lists.
  const guide = game.controls?.guideMode ? game.controls : null;
  if (guide && !doc) throw new Error("Unable to load stored control data for editing");
  const initial: GamePayload & { controls?: typeof game.controls } = {
    ...game,
    ...(guide && doc ? {
      controls: doc.controls as typeof game.controls,
      features: doc.features?.length ? [...doc.features] : game.features,
    } : {}),
    // Optional on Game (older documents predate it), required on the payload.
    aliases: game.aliases ?? [],
    maxPlayers: game.maxPlayers ?? null,
    complete: Boolean(game.complete),
    multiPassExclusive: Boolean(game.multiPassExclusive),
    masterCopy: Boolean(game.masterCopy),
    steamAppId: game.steamAppId ?? null,
    androidStoreUrl: game.androidStoreUrl ?? null,
    iosStoreUrl: game.iosStoreUrl ?? null,
    githubRepo: game.githubRepo ?? null,
    coverImage: game.coverImage ?? null,
    screenshots: game.screenshots ?? [],
    videos: game.videos ?? [],
    launcherInstall: toPayloadLauncherInstall(game.launcherInstall),
    serverLobbyAuth,
    communityLinks: toPayloadCommunityLinks(game.communityLinks),
    developerName: null,
    published,
    status,
    submissionId,
    managedBy,
    ownerUserId,
    qualityBar: game.qualityBar ?? null,
    longDescription: game.longDescription,
    whyWePickedIt: game.whyWePickedIt,
    thatOneThing: game.thatOneThing,
    installSteps: game.installSteps ?? [],
    firstPlaySteps: game.firstPlaySteps ?? [],
    multiplayerGamingSteps: game.multiplayerGamingSteps ?? [],
    faq: game.faq ?? [],
    bestFor: game.bestFor ?? [],
    notFor: game.notFor ?? [],
    comparableTo: game.comparableTo ?? [],
    soundtrack: game.soundtrack ?? null,
    access: toPayloadAccess(game.access),
  };

  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">{game.title} · {HEADINGS[focus]}</h1>
        <p className="mt-1 text-muted-foreground">
          Published goes live for everyone; Testing is admin-only on the site and launcher.
        </p>
      </div>
      {focus==="install"&&<DedicatedReadiness slug={slug}/>}
      {guide && focus === "install" && (
        <details className="rounded-lg border border-border p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Player guide · {guide.guideMode}</summary>
          <p className="mt-2">This read-only guide includes PlayBound suggestions. The controls editor below shows the saved catalog record. Your saved button assignments take precedence.</p>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(guide, null, 2)}</pre>
        </details>
      )}
      {doc?.submissionId && <DraftSubmissionDetails draftId={String(doc._id)} />}
      <GameEditorForm
        mode="edit"
        initial={initial}
        developers={developers.map((d) => ({ slug: d.slug, name: d.name }))}
        catalogGames={allGames.map((g) => ({
          slug: g.slug,
          title: g.title,
          priceType: g.access?.priceType,
        }))}
        catalogTiers={catalogTiers}
        focus={focus}
      />
    </div>
  );
}
