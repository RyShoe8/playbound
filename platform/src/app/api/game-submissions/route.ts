import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { getGame } from "@/lib/catalog";
import dbConnect from "@/lib/db";
import GameSubmission from "@/lib/models/GameSubmission";
import { CONTACT_EMAIL } from "@/lib/contact";
import { canViewAdmin } from "@/lib/adminAccess";
import { sendMail } from "@/lib/mailer";
import { escapeHtml } from "@/lib/newsletterEmail";
import { GENRES } from "@/lib/gamePayload";
import { featureLabels, submissionFeatures, submissionUrlLabels } from "@/lib/submissionFields";

const projectUrl = z.string().trim().max(500).url().regex(/^https?:\/\//i, "Enter an HTTP or HTTPS project link")
  .refine(value => {
    const parsed = URL.parse(value);
    return !!parsed && !parsed.username && !parsed.password;
  }, "Use a project link without embedded credentials.");
const unique = (values: string[]) => new Set(values).size === values.length;

const submitSchema = z.object({
  kind: z.enum(["game", "mod", "edition"]).default("game"),
  baseGameSlug: z.string().trim().max(200).optional(),
  title: z.string().trim().min(2).max(120),
  gameUrl: projectUrl,
  website: z.union([projectUrl, z.literal("")]).optional(),
  genres: z.array(z.enum(GENRES)).max(2, "Choose up to two genres.").refine(unique, "Choose different genres.").default([]),
  features: z.array(z.enum(submissionFeatures)).max(submissionFeatures.length).refine(unique, "Choose each feature once.").default([]),
  githubRepo: z.string().trim().max(200).optional().or(z.literal("")),
  description: z.string().trim().min(20).max(4000),
  license: z.string().trim().max(120).optional().or(z.literal("")),
  contactEmail: z.string().trim().email(),
  submitterName: z.string().trim().max(80).optional().or(z.literal("")),
});

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!canViewAdmin(session?.user?.role)) {
    return NextResponse.json({ error: "Admin only" }, { status: 403 });
  }

  await dbConnect();
  const items = await GameSubmission.find().sort({ createdAt: -1 }).limit(100).lean();
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const body = await req.json();
    const data = submitSchema.parse(body);

    await dbConnect();

    const baseGame = data.kind !== "game" && data.baseGameSlug ? await getGame(data.baseGameSlug) : undefined;
    if (data.kind !== "game" && !baseGame) {
      return NextResponse.json({ error: "Choose a published base game." }, { status: 400 });
    }
    const submission = await GameSubmission.create({
      kind: data.kind,
      baseGameSlug: baseGame?.slug,
      baseGameTitle: baseGame?.title,
      title: data.title,
      gameUrl: data.gameUrl,
      website: data.website || data.gameUrl,
      genres: data.genres,
      features: data.features,
      githubRepo: data.githubRepo || null,
      description: data.description,
      license: data.license || null,
      contactEmail: data.contactEmail.toLowerCase(),
      submitterName: data.submitterName || session?.user?.username || null,
      submittedBy: session?.user?.id || null,
      status: "pending",
    });

    try {
      await sendMail(
        CONTACT_EMAIL,
        `New ${data.kind} submission: ${data.title}`,
        `<p><strong>${escapeHtml(data.title)}</strong> was submitted as a ${data.kind}${baseGame ? ` for ${escapeHtml(baseGame.title)}` : ""}.</p>
           <p>${submissionUrlLabels[data.kind]} · ${escapeHtml(data.gameUrl)}</p>
           ${data.website && data.website !== data.gameUrl ? `<p>Official website · ${escapeHtml(data.website)}</p>` : ""}
           ${data.genres.length ? `<p>Genres · ${data.genres.join(", ")}</p>` : ""}
           ${data.features.length ? `<p>Features · ${data.features.map(feature => featureLabels[feature]).join(", ")}</p>` : ""}
           <p>From: ${escapeHtml(data.contactEmail)}</p>
           <p>${escapeHtml(data.description.slice(0, 500))}</p>
           <p>Review in Admin → Submissions.</p>`,
        { replyTo: data.contactEmail }
      );
    } catch (err) {
      console.error("Failed to email the team about a game submission:", err);
    }

    return NextResponse.json({ success: true, id: submission._id }, { status: 201 });
  } catch (error) {
    // Let Next's own control-flow errors through — see unstable_rethrow.
    unstable_rethrow(error);
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    console.error("Game submission error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
