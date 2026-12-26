import { SubmittedDetails } from "@/components/submissions/SubmittedDetails";
import type { SubmittedDetails as Details } from "@/lib/submissionFields";
import CatalogGame from "@/lib/models/CatalogGame";
import { slugifyTitle } from "@/lib/gamePayload";
import { mongoVisibleFilter } from "@/lib/catalogStatus";
import { draftEditor, type DraftRef } from "@/lib/submissionDecision";
import { canViewAdmin, canWriteAdmin } from "@/lib/adminAccess";
import Link from "next/link";
import { connection } from "next/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { ArrowLeft, Inbox } from "@/components/icons";
import { authOptions } from "@/lib/auth";
import dbConnect from "@/lib/db";
import GameSubmission from "@/lib/models/GameSubmission";
import { SubmissionActions } from "@/components/SubmissionActions";
import { LocalTime } from "@/components/LocalTime";

export const metadata: Metadata = { title: "Game Submissions" };

export default async function AdminSubmissionsPage({ searchParams }: {
  searchParams: Promise<{ view?: string }>;
}) {
  // Never prerendered — see the layout. Each segment prerenders
  // independently, so the layout's opt-out does not cover this page.
  await connection();
  const session = await getServerSession(authOptions);
  if (!canViewAdmin(session?.user?.role)) redirect("/");

  const writable = canWriteAdmin(session?.user?.role);
  const history = (await searchParams).view === "history";
  let games: { slug: string; title: string }[] = [];
  let items: (DraftRef & Details & {
    submittedBy?: unknown;
    ownerUserId?: unknown;
    parentTitle?: string;
    emailStatus?: string;
    emailAttemptAt?: Date;
    _id: { toString(): string };
    baseGameSlug?: string;
    baseGameTitle?: string;
    title: string;
    githubRepo?: string | null;
    description: string;
    license?: string | null;
    contactEmail: string;
    submitterName?: string | null;
    status: "pending" | "approved" | "rejected";
    adminNotes?: string | null;
    createdAt: Date;
  })[] = [];

  try {
    await dbConnect();
    items = history
      ? await GameSubmission.find({ status: { $in: ["approved", "rejected"] } }).sort({ decidedAt: -1, _id: -1 }).limit(100).lean<typeof items>()
      : await GameSubmission.find({ status: "pending" }).sort({ createdAt: 1, _id: 1 }).lean<typeof items>();
    if (writable && !history && items.length) {
      games = await CatalogGame.find(mongoVisibleFilter()).sort({ title: 1 }).select("slug title -_id").lean<typeof games>();
    }
  } catch (err) {
    console.error("Failed to load submissions:", err);
    return <p role="alert">Couldn’t load submissions. Please refresh to try again.</p>;
  }

  const retryBefore = new Date().getTime() - 300_000;

  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link href="/admin" className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Admin
        </Link>
        <h1 className="mt-2 flex items-center gap-2 text-3xl font-extrabold tracking-tight">
          <Inbox className="size-7 text-primary" /> Catalog submissions
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted-foreground">{history ? `Recently reviewed (${items.length})` : `${items.length} pending`}</span>
          <Link className="font-semibold text-primary hover:underline" href={history ? "/admin/submissions" : "/admin/submissions?view=history"}>
            {history ? "Back to pending" : "Review history"}
          </Link>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{history ? "No reviewed submissions yet." : "No submissions waiting for review."}</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <article key={String(item._id)} className="min-w-0 break-words rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs capitalize">{item.kind ?? "game"}{item.baseGameSlug && ` · ${item.baseGameTitle ?? item.baseGameSlug}`}</p>
                  <h2 className="font-bold">{item.title}</h2>
                  <SubmittedDetails item={item} />
                </div>
                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide">
                  {item.status}{item.status === "approved" && item.decision ? ` · ${item.decision}${item.parentTitle ? " · " + item.parentTitle : ""}` : ""}
                </span>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{item.description}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                {item.submitterName ?? "Anonymous"} · {item.contactEmail}
                {item.license ? ` · ${item.license}` : ""}
                {item.githubRepo ? ` · ${item.githubRepo}` : ""}
                {" · "}
                <LocalTime value={new Date(item.createdAt).toISOString()} />
              </p>
              <SubmissionActions
                writable={writable}
                games={item.status === "pending" ? games : []}
                item={{
                  id: String(item._id),
                  kind: item.kind || "game",
                  baseGameSlug: item.baseGameSlug,
                  slug: slugifyTitle(item.title).replace(/-$/, ""),
                  contactEmail: item.contactEmail,
                  signedIn: !!item.submittedBy,
                  status: item.status,
                  decision: item.decision,
                  adminNotes: item.adminNotes,
                  editor: draftEditor(item, true),
                  awaitingClaim: !!item.draftId && !item.ownerUserId,
                  emailStatus: item.emailStatus,
                  canRetry: !!item.emailAttemptAt && item.emailAttemptAt.getTime() < retryBefore,
                }}
              />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
