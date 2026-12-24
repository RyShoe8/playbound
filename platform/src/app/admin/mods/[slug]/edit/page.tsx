import { DraftSubmissionDetails } from "@/components/submissions/SubmittedDetails";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { listDevelopers } from "@/lib/developers";
import { listAllGames } from "@/lib/catalog";
import { getModAdmin } from "@/lib/mods";
import type { ModPayload } from "@/lib/modPayload";
import { ModEditorForm } from "@/components/admin/ModEditorForm";
import { normalizeModStatus } from "@/lib/catalogStatus";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: `Admin · Edit mod ${slug}` } satisfies Metadata;
}

export default async function AdminEditModPage({ params }: { params: Promise<{ slug: string }> }) {
  // Never prerendered — see the layout. Each segment prerenders
  // independently, so the layout's opt-out does not cover this page.
  await connection();
  const { slug } = await params;
  const [doc, games, developers] = await Promise.all([
    getModAdmin(slug), listAllGames(), listDevelopers(),
  ]);
  if (!doc) notFound();

  const initial: ModPayload = {
    slug: String(doc.slug),
    title: String(doc.title),
    tagline: String(doc.tagline),
    description: String(doc.description),
    baseGameSlug: String(doc.baseGameSlug),
    developerSlug: String(doc.developerSlug),
    developerName: doc.developerName ? String(doc.developerName) : null,
    sourceReviewStatus: doc.sourceReviewStatus === "unverified" ? "unverified" : null,
    sourceReviewNote: doc.sourceReviewNote ? String(doc.sourceReviewNote) : null,
    license: String(doc.license),
    releaseYear: Number(doc.releaseYear),
    sizeMB: Number(doc.sizeMB),
    website: String(doc.website),
    githubRepo: doc.githubRepo ? String(doc.githubRepo) : null,
    downloadKind: (doc.downloadKind as ModPayload["downloadKind"]) || "github-zip",
    assetPattern: doc.assetPattern ? String(doc.assetPattern) : null,
    directUrl: doc.directUrl ? String(doc.directUrl) : null,
    archiveSha256: doc.archiveSha256 ? String(doc.archiveSha256) : null,
    installRelativePath: String(doc.installRelativePath ?? "mods"),
    launchConfig: (doc.launchConfig as ModPayload["launchConfig"]) ?? null,
    platforms: Array.isArray(doc.platforms)
      ? (doc.platforms as ModPayload["platforms"])
      : [],
    autoUpdatePinned: doc.autoUpdatePinned !== false,
    art: doc.art as ModPayload["art"],
    coverImage: doc.coverImage ? String(doc.coverImage) : null,
    screenshots: (doc.screenshots as string[]) ?? [],
    published: Boolean(doc.published),
    status: normalizeModStatus(doc as { status?: unknown; published?: unknown }),
    managedBy: (doc.managedBy as ModPayload["managedBy"]) || "admin",
    ownerUserId: doc.ownerUserId ? String(doc.ownerUserId) : null,
    // Editorial depth — installSteps and faq are auto-derived on save, the
    // prose fields gate publishing.
    longDescription: doc.longDescription ? String(doc.longDescription) : undefined,
    whatItChanges: doc.whatItChanges ? String(doc.whatItChanges) : undefined,
    compatibility: doc.compatibility ? String(doc.compatibility) : undefined,
    installSteps: (doc.installSteps as ModPayload["installSteps"]) ?? [],
    faq: (doc.faq as ModPayload["faq"]) ?? [],
    classificationIds: Array.isArray(doc.classificationIds)
      ? doc.classificationIds.map((id: unknown) => String(id))
      : [],
  };

  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href={`/admin/games/${initial.baseGameSlug}/mods`}
          className="text-sm font-semibold text-muted-foreground hover:underline"
        >
          ← Mods for {initial.baseGameSlug}
        </Link>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Edit {initial.title}</h1>
        <p className="mt-1 text-muted-foreground">Published mods appear on the base game&apos;s Mods tab.</p>
      </div>
      <DraftSubmissionDetails draftId={String(doc._id)} />
      <ModEditorForm
        mode="edit"
        initial={initial}
        developers={developers.map((d) => ({ slug: d.slug, name: d.name }))}
        games={games.map((g) => ({ slug: g.slug, title: g.title }))}
      />
    </div>
  );
}
