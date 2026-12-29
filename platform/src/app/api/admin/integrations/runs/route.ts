import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminSession, requireAdminViewSession } from "@/lib/requireAdmin";
import { firstZodErrorMessage } from "@/lib/zodError";
import { RunError, cancelRun, listRuns, queueRunForGame, queueRunFromUrl } from "@/lib/integrations/runs.server";

/** Game integrator runs: list, queue (by URL or for a game) and cancel. */
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), urls: z.array(z.string().trim().url().max(500)).min(1).max(20) }),
  z.object({ action: z.literal("run"), slug: z.string().trim().min(1).max(120) }),
  z.object({ action: z.literal("cancel"), id: z.string().regex(/^[a-f\d]{24}$/i) }),
]);

export async function GET(req: Request) {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  const slug = new URL(req.url).searchParams.get("slug") ?? undefined;
  return NextResponse.json({ runs: await listRuns({ slug, limit: slug ? 10 : 100 }) });
}

export async function POST(req: Request) {
  try {
    const { session, error } = await requireAdminSession();
    if (error) return error;
    const by = session?.user?.id ? String(session.user.id) : null;
    const input = actionSchema.parse(await req.json());
    if (input.action === "cancel") {
      const run = await cancelRun(input.id);
      return run ? NextResponse.json({ run }) : NextResponse.json({ error: "Run is not active" }, { status: 409 });
    }
    if (input.action === "run") return NextResponse.json({ run: await queueRunForGame(input.slug, by) }, { status: 201 });
    const results: { url: string; run?: unknown; error?: string; reviewSlug?: string }[] = [];
    for (const url of [...new Set(input.urls)]) {
      try {
        results.push({ url, run: await queueRunFromUrl(url, by) });
      } catch (err) {
        if (err instanceof RunError && err.reviewSlug) {
          results.push({ url, reviewSlug: err.reviewSlug });
          continue;
        }
        results.push({ url, error: err instanceof Error ? err.message : "Could not queue" });
      }
    }
    return NextResponse.json({ results }, { status: 201 });
  } catch (err) {
    if (err instanceof z.ZodError) return NextResponse.json({ error: firstZodErrorMessage(err) }, { status: 400 });
    if (err instanceof RunError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("Integration run request failed:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
