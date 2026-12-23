import { canViewAdmin } from "@/lib/adminAccess";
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

export default async function AdminSubmissionsPage() {
  // Never prerendered — see the layout. Each segment prerenders
  // independently, so the layout's opt-out does not cover this page.
  await connection();
  const session = await getServerSession(authOptions);
  if (!canViewAdmin(session?.user?.role)) redirect("/");

  let items: {
    _id: { toString(): string };
    kind?: "game" | "edition" | "mod";
    baseGameSlug?: string;
    baseGameTitle?: string;
    title: string;
    website: string;
    githubRepo?: string | null;
    description: string;
    license?: string | null;
    contactEmail: string;
    submitterName?: string | null;
    status: "pending" | "approved" | "rejected";
    adminNotes?: string | null;
    createdAt: Date;
  }[] = [];

  try {
    await dbConnect();
    items = await GameSubmission.find().sort({ createdAt: -1 }).limit(100).lean();
  } catch (err) {
    console.error("Failed to load submissions:", err);
  }

  const pending = items.filter((i) => i.status === "pending");

  return (
    <div className="space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link href="/admin" className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Admin
        </Link>
        <h1 className="mt-2 flex items-center gap-2 text-3xl font-extrabold tracking-tight">
          <Inbox className="size-7 text-primary" /> Catalog submissions
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {pending.length} pending · {items.length} total
        </p>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No submissions yet.</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <article key={String(item._id)} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs capitalize">{item.kind ?? "game"}{item.baseGameSlug && ` · ${item.baseGameTitle ?? item.baseGameSlug}`}</p>
                  <h2 className="font-bold">{item.title}</h2>
                  <a
                    href={item.website}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    {item.website}
                  </a>
                </div>
                <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide">
                  {item.status}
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
                item={{
                  _id: String(item._id),
                  kind: item.kind,
                  baseGameSlug: item.baseGameSlug,
                  title: item.title,
                  website: item.website,
                  githubRepo: item.githubRepo,
                  description: item.description,
                  license: item.license,
                  contactEmail: item.contactEmail,
                  submitterName: item.submitterName,
                  status: item.status,
                  adminNotes: item.adminNotes,
                  createdAt: new Date(item.createdAt).toISOString(),
                }}
              />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
