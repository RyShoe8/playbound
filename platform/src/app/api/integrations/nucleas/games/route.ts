import { z } from "zod";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import { verifyRoundupRequest } from "@/lib/nucleasRoundup";
import { mongoVisibleFilter } from "@/lib/catalogStatus";
import { listAllEditionsForGame } from "@/lib/editions";
import { listMods } from "@/lib/mods";
import { SITE_URL } from "@/lib/site";
import { loadIntegrationReport } from "@/lib/integrations/report.server";
import { INTEGRATION_SYSTEMS, INTEGRATION_SYSTEM_LABELS } from "@/lib/integrations/types";
import {
  PIPELINE_FIELDS,
  applyInputSchema,
  completeInputSchema,
  createInputSchema,
} from "@/lib/integrations/pipeline";
import {
  RunError,
  applyToRun,
  claimNextRun,
  completeRun,
  createGameForRun,
  heartbeatRun,
  markServerReady,
} from "@/lib/integrations/runs.server";

/**
 * The Nucleas Game integrator's door into PlayBound. Same signing as the
 * roundup endpoint (x-nucleas-timestamp / x-nucleas-signature over
 * `timestamp.METHOD.path?query.body`, NUCLEAS_ROUNDUP_SECRET).
 *
 *   POST ?op=claim                 take the oldest queued run (lease + id)
 *   GET  ?op=context&slug=…        the game, its editions/mods, status report, voice examples
 *   POST ?op=create                create the draft when the run has no game yet
 *   POST ?op=apply                 write step results (allowlisted fields, wiring, step status)
 *   POST ?op=heartbeat             keep the lease while a long step runs
 *   POST ?op=complete              finish; the game moves to testing, never published
 *   POST ?op=server_ready          a server recipe merged: clear the pending note (not on published games)
 */
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

type Doc = Record<string, unknown>;

const EXAMPLE_FIELDS =
  "slug title tagline description longDescription whyWePickedIt thatOneThing bestFor notFor faq qualityBar.verdict";

/** Published games with full editorial, newest first: the voice the pipeline writes in. */
async function editorialExamples(limit = 3) {
  const docs = await CatalogGame.find({
    $and: [mongoVisibleFilter(), { longDescription: { $nin: [null, ""] } }, { whyWePickedIt: { $nin: [null, ""] } }],
  })
    .select(EXAMPLE_FIELDS)
    .sort({ adminUpdatedAt: -1 })
    .limit(limit)
    .lean<Doc[]>();
  return docs.map((d) => ({
    slug: d.slug,
    title: d.title,
    tagline: d.tagline,
    description: d.description,
    longDescription: d.longDescription,
    whyWePickedIt: d.whyWePickedIt,
    thatOneThing: d.thatOneThing ?? null,
    bestFor: d.bestFor ?? [],
    notFor: d.notFor ?? [],
    faq: d.faq ?? [],
    verdict: (d.qualityBar as { verdict?: string } | undefined)?.verdict ?? "",
  }));
}

async function context(slug: string) {
  await dbConnect();
  const game = await CatalogGame.findOne({ slug })
    .select("-reviews -evidence -sourceMaterial")
    .lean<Doc>();
  if (!game) return null;
  const [editions, mods, report, examples] = await Promise.all([
    listAllEditionsForGame(slug),
    listMods({ baseGameSlug: slug, includeUnpublished: true, includeTesting: true }),
    loadIntegrationReport(slug),
    editorialExamples(),
  ]);
  const { _id, __v, ...rest } = game;
  void __v;
  return {
    game: { id: String(_id), url: `${SITE_URL}/games/${slug}`, ...rest },
    editions: editions.map((e) => ({ slug: e.slug, name: e.name, type: e.type, status: e.status, website: e.links?.website ?? null })),
    mods: mods.map((m) => ({ slug: m.slug, title: m.title, status: (m as { status?: string }).status ?? null })),
    report,
    examples,
    contract: {
      fields: PIPELINE_FIELDS,
      systems: INTEGRATION_SYSTEMS.map((key) => ({ key, label: INTEGRATION_SYSTEM_LABELS[key] })),
      rules: [
        "Never publish: a finished run moves the game to testing.",
        "Published games refuse every write.",
        "Write only facts you can point to; put the source in each step's evidence.",
        "Editions and mods are suggested as candidates; the admin creates them.",
        "Default to zero editions. Suggest one only with evidence of a distinct playable experience and explain how it launches. Keep the original release, browser link, store offers, mirrors and platform variants on the base game. Check existing editions first.",
      ],
    },
  };
}

async function handle(req: Request) {
  const secret = process.env.NUCLEAS_ROUNDUP_SECRET;
  if (!secret) return json({ error: "Integration is not configured" }, 503);
  const rawBody = await req.text();
  if (!verifyRoundupRequest(req, rawBody, secret)) return json({ error: "Unauthorized" }, 401);
  const op = new URL(req.url).searchParams.get("op") ?? "";
  try {
    if (req.method === "GET") {
      if (op !== "context") return json({ error: "Unknown operation" }, 400);
      const slug = z.string().trim().min(1).max(120).parse(new URL(req.url).searchParams.get("slug"));
      const found = await context(slug);
      return found ? json({ version: 1, ...found }) : json({ error: "Game not found" }, 404);
    }
    const body = rawBody ? JSON.parse(rawBody) : {};
    switch (op) {
      case "claim": {
        const claimed = await claimNextRun();
        return json({ version: 1, run: claimed?.run ?? null, leaseId: claimed?.leaseId ?? null });
      }
      case "create":
        return json({ version: 1, ...(await createGameForRun(createInputSchema.parse(body))) }, 201);
      case "apply":
        return json({ version: 1, ...(await applyToRun(applyInputSchema.parse(body))) });
      case "heartbeat": {
        const input = z
          .object({ leaseId: z.string().min(8).max(80), message: z.string().trim().min(1).max(1000), costMicros: z.number().int().min(0) })
          .strict()
          .parse(body);
        return json({ version: 1, ...(await heartbeatRun(input.leaseId, input.message, input.costMicros)) });
      }
      case "server_ready": {
        const input = z.object({ slug: z.string().trim().min(1).max(120), evidence: z.string().trim().url().max(500) }).strict().parse(body);
        return json({ version: 1, ...(await markServerReady(input.slug, input.evidence)) });
      }
      case "complete":
        return json({ version: 1, ...(await completeRun(completeInputSchema.parse(body))) });
      default:
        return json({ error: "Unknown operation" }, 400);
    }
  } catch (error) {
    if (error instanceof RunError) return json({ error: error.message }, error.status);
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      return json({ error: `Invalid request: ${issue?.path.join(".") || "body"} ${issue?.message ?? ""}`.trim() }, 400);
    }
    if (error instanceof SyntaxError) return json({ error: "Invalid JSON" }, 400);
    console.error("[nucleas-games] request failed", error);
    return json({ error: "Game integration request failed" }, 500);
  }
}

export const GET = handle;
export const POST = handle;
