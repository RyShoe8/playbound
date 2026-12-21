import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  requireAdminSession,
  requireAdminViewSession,
} from "@/lib/requireAdmin";
import { arenaAudit } from "@/lib/dedicatedHosting/arenaAudit";
import { pointer, revisions } from "@/lib/dedicatedHosting/arenaStore";
import { plans } from "@/lib/dedicatedHosting/arenaPolicy";
import { HOSTING_INVENTORY_TAG } from "@/lib/dedicatedHosting/inventory";

export async function GET() {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  return NextResponse.json((await arenaAudit()).view, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
const patch = z
  .object({
    token: z.string(),
    rollback: z.boolean().optional(),
    confirm: z.literal(true),
    confirmLostStarts: z.boolean().optional(),
    changes: z
      .array(
        z
          .object({
            key: z.string(),
            minimum: z.enum(plans).nullable(),
            availability: z.enum(["available", "existing", "disabled"]),
          })
          .strict(),
      )
      .max(500),
  })
  .strict();
const conflict = (error: string) =>
  NextResponse.json({ error }, { status: 409 });
export async function PUT(req: Request) {
  const { session, error } = await requireAdminSession();
  if (error) return error;
  const input = patch.safeParse(await req.json().catch(() => null));
  if (!input.success) return conflict("Review your changes first.");
  const { head, previous, view, original, tiers, rules, grants } =
    await arenaAudit();
  if (input.data.token !== view.token)
    return conflict(
      "The catalog or customer inventory changed. Reload before saving.",
    );
  if (view.conflicts.length || view.stale)
    return conflict(
      "Resolve audit conflicts and check VPS health before saving.",
    );
  if (!view.active && input.data.changes.length)
    return conflict("Review the migration separately.");
  if (
    new Set(input.data.changes.map((c) => c.key)).size !==
    input.data.changes.length
  )
    return conflict("Duplicate selection.");
  for (const change of input.data.changes) {
    const row = view.rows.find((r) => r.key === change.key);
    const rule = rules.find((r) => r.key === change.key);
    if (!row || !rule) return conflict("Unknown profile.");
    if (
      !change.minimum &&
      (change.availability !== "disabled" || row.protectedCount)
    )
      return conflict(
        "Keep saved servers on Existing servers only or disable them first.",
      );
    if (change.availability === "available" && !row.eligible)
      return conflict("Resolve readiness and publication first.");
    if (
      change.availability === "disabled" &&
      row.protectedCount &&
      !input.data.confirmLostStarts
    )
      return conflict("Confirm removal of saved server restart access.");
    Object.assign(rule, change);
  }
  const rollback = input.data.rollback;
  if (
    rollback &&
    (!view.rollback ||
      view.rollback.blocked.length ||
      input.data.changes.length)
  )
    return conflict(
      "Rollback would revoke current customer access or overwrite pending changes.",
    );
  const revision = randomUUID();
  const kept = grants.filter((g) =>
    rules.some((r) => r.key === g.key && r.availability !== "disabled"),
  );
  await revisions().insertOne({
    _id: revision,
    revision,
    previous: head?.revision ?? null,
    at: new Date(),
    editor: String(session?.user?.id),
    rules: rollback ? (previous?.rules ?? []) : rules,
    grants: rollback ? (previous?.grants ?? []) : kept,
    legacy: Boolean(rollback && (!previous || previous.legacy)),
    ...(!view.active ? { original, tiers, differences: view.differences } : {}),
  });
  try {
    const result = await pointer().updateOne(
      { _id: "active", revision: head?.revision ?? { $exists: false } },
      { $set: { revision } },
      { upsert: !head },
    );
    if (!result.modifiedCount && !result.upsertedCount)
      return conflict("Another admin saved first. Reload.");
  } catch (e) {
    if ((e as { code?: number }).code === 11000)
      return conflict("Another admin saved first. Reload.");
    throw e;
  }
  revalidateTag("hosting-tier", { expire: 0 });
  revalidateTag(HOSTING_INVENTORY_TAG, { expire: 0 });
  return NextResponse.json({ ok: true, revision });
}
