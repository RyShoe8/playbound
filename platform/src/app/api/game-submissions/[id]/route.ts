import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireAdminSession } from "@/lib/requireAdmin";
import { decideSubmission, retryDecisionEmail, ReviewError, reviewSchema } from "@/lib/submissionReview";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { error } = await requireAdminSession();
    if (error) return error;
    const { id } = await params;
    if (!/^[a-f0-9]{24}$/i.test(id)) return NextResponse.json({ error: "Invalid submission." }, { status: 400 });
    const body = await req.json().catch(() => null);
    if (body?.decision === "retry-email") return NextResponse.json(await retryDecisionEmail(id));
    return NextResponse.json(await decideSubmission(id, reviewSchema.parse(body)));
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ReviewError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0].message }, { status: 400 });
    }
    if ((error as { code?: number })?.code === 11000) {
      return NextResponse.json({ error: "That address is taken. Choose another slug or approve as an edition." }, { status: 409 });
    }
    console.error("Submission review failed", error);
    return NextResponse.json({ error: "Could not confirm the decision. Refresh before trying again." }, { status: 500 });
  }
}
