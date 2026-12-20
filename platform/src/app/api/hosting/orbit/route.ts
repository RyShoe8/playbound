import { createHash, randomUUID } from "node:crypto";
import Journal from "@/lib/models/OrbitJournal";
import { z } from "zod";
import dbConnect from "@/lib/db";
import { getFriendsUserId } from "@/lib/friendsAuth";
import {
  managementEnabled,
  orbitEnrollment,
} from "@/lib/selfHosted/availability";
import { list } from "@/lib/selfHosted/registry";

// Keep the recovery journal independent of seats and subscription expiry.
// No credentials, provider responses, startup scripts or free-form logs.
const id = z.string().uuid();
const name = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,253}$/);
const entry = z
  .object({
    id,
    region: z.enum([
      "us-east-1",
      "us-east-2",
      "us-west-2",
      "eu-west-2",
      "eu-central-1",
      "ap-southeast-2",
    ]),
    os: z.enum(["windows", "ubuntu"]),
    zone: name,
    account: z.string().regex(/^\d{12}$/),
    image: name,
    name,
    ip: z.ipv4().optional(),
    address: z.ipv4().optional(),
    arn: z.string().max(400).startsWith("arn:aws:lightsail:").optional(),
    plan: z
      .object({
        id: name.optional(),
        ram: z.number().positive(),
        cpu: z.number().positive().optional(),
        ssd: z.number().positive().optional(),
        usd: z.number().positive().optional(),
      })
      .strict(),
    stage: z.enum([
      "Checking existing machine",
      "Waiting for the PlayBound agent",
      "connected",
      "Awaiting AWS confirmation",
      "Deletion submitted. Awaiting confirmation from AWS.",
    ]),
    imported: z.literal(true).optional(),
    requested: z.number().int().positive().optional(),
    bound: z.literal(true).optional(),
    deleting: z.literal(true).optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.zone.startsWith(d.region) &&
      (d.imported
        ? d.os === "ubuntu" &&
          !!d.address &&
          !!d.arn &&
          !d.deleting &&
          !d.name.startsWith("pb-")
        : d.name === "pb-" + d.id && !!d.ip && !!d.plan.id && !!d.plan.usd),
  );
const input = z.discriminatedUnion("op", [
  z.object({ op: z.literal("inventory") }).strict(),
  z
    .object({
      op: z.literal("save"),
      scope: z.string(),
      revision: id.nullable(),
      entry,
    })
    .strict(),
  z
    .object({ op: z.literal("complete"), scope: z.string(), revision: id, id })
    .strict(),
]);
const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function POST(req: Request) {
  if (!managementEnabled())
    return reply({ error: "Management unavailable." }, 404);
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return reply({ error: "JSON required." }, 415);
  const owner = await getFriendsUserId(req);
  if (!owner) return reply({ error: "Sign in to manage Orbit." }, 401);
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return reply({ error: "Invalid deployment record." }, 400);
  await dbConnect();
  const scope = createHash("sha256")
    .update("orbit:" + owner)
    .digest("hex");
  const body = parsed.data;
  const conflict = () =>
    reply({ error: "Deployment changed. Reopen Orbit to refresh." }, 409);
  if (body.op === "inventory") {
    const entries = await Journal.find({ owner })
      .select("revision entry -_id")
      .sort({ createdAt: -1 })
      .lean();
    const seats = orbitEnrollment()
      ? await list(owner).catch(() => null)
      : null;
    return reply({
      scope,
      entries,
      available:
        !!seats && seats.limit > seats.machines.length && entries.length < 20,
    });
  }
  if (scope !== body.scope) return conflict();
  if (body.op === "complete") {
    const deleted = await Journal.deleteOne({
      owner,
      _id: body.id,
      revision: body.revision,
    });
    return deleted.deletedCount ? reply({ ok: true }) : conflict();
  }
  const d = body.entry,
    revision = randomUUID();
  if (!body.revision) {
    const account = await list(owner).catch(() => null);
    if (
      !account?.machines.some(
        (m) => m.id === d.id && m.cloud === d.os && !m.pairedAt,
      ) ||
      (await Journal.countDocuments({ owner })) >= 20
    )
      return conflict();
    try {
      await Journal.create({ _id: d.id, owner, entry: d, revision });
    } catch {
      return conflict();
    }
  } else {
    const old = await Journal.findOne({
      _id: d.id,
      owner,
      revision: body.revision,
    }).lean();
    if (!old) return conflict();
    for (const key of [
      "region",
      "zone",
      "os",
      "account",
      "image",
      "name",
      "ip",
      "plan",
      "imported",
      "address",
      "arn",
      "requested",
      "bound",
      "deleting",
    ] as const) {
      if (
        old.entry[key] !== undefined &&
        JSON.stringify(old.entry[key]) !== JSON.stringify(d[key])
      )
        return conflict();
    }
    if (!old.entry.imported && d.imported) return conflict();
    const result = await Journal.updateOne(
      { _id: d.id, owner, revision: body.revision },
      { $set: { entry: d, revision } },
    );
    if (!result.modifiedCount) return conflict();
  }
  return reply({ revision });
}
