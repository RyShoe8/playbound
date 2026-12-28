import {
  managementEnabled,
  forgeEnrollment,
  orbitEnrollment,
} from "@/lib/selfHosted/availability";
import { createHash } from "node:crypto";
import { isIPv4 } from "node:net";
import { z } from "zod";
import dbConnect from "@/lib/db";
import { latestCopy, startCopy, worldCopiesEnabled } from "@/lib/selfHosted/worldCopies";
import { getFriendsUserId } from "@/lib/friendsAuth";
import {
  issue,
  reserveCloud,
  bindCloud,
  disconnect,
  list,
  enqueue,
  operation,
  readJob,
} from "@/lib/selfHosted/registry";

const id = z.string().uuid();
const input = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list") }),
  z
    .object({
      op: z.literal("guestRequest"),
      party: z.string().regex(/^[0-9a-f]{24}$/),
      accessId: id,
      share: z.boolean(),
    })
    .strict(),
  z
    .object({
      op: z.literal("guestReview"),
      id,
      port: z.number().int().min(1).max(65535),
    })
    .strict(),
  z.object({ op: z.literal("cloudContext") }).strict(),
  z
    .object({
      op: z.literal("reserveCloud"),
      id,
      os: z.enum(["ubuntu", "windows"]),
    })
    .strict(),
  z
    .object({
      op: z.literal("bindCloud"),
      id,
      ip: z.string().refine((ip) => isIPv4(ip)),
    })
    .strict(),
  z.object({ op: z.literal("setupDownload") }).strict(),
  z.object({ op: z.literal("issue") }),
  z.object({ op: z.literal("disconnect"), id }),
  z.object({ op: z.literal("releaseCloud"), id, scope: z.string() }).strict(),
  z.object({ op: z.literal("enqueue"), id, action: operation, key: id }),
  z.object({ op: z.literal("result"), id, key: id }),
  z.object({ op: z.literal("worldCopy") }).strict(),
  z
    .object({
      op: z.literal("copyWorld"),
      game: z.string().max(80),
      from: id,
      fromRoom: z.number().int().min(1).max(10),
      to: id,
      toRoom: z.number().int().min(1).max(10),
    })
    .strict(),
  z.object({ op: z.literal("mods"), words: z.string().trim().max(60) }).strict(),
]);
export async function POST(req: Request) {
  if (!managementEnabled()) return new Response(null, { status: 404 });
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin)
    return new Response(null, { status: 403 });
  if (!req.headers.get("content-type")?.startsWith("application/json"))
    return new Response(null, { status: 415 });
  const owner = await getFriendsUserId(req);
  if (!owner)
    return Response.json(
      { error: "Sign in to manage machines." },
      { status: 401 },
    );
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Invalid machine request." },
      { status: 400 },
    );
  const respond = (value: unknown) =>
    Response.json(value, { headers: { "Cache-Control": "private, no-store" } });
  const x = parsed.data;
  await dbConnect();
  try {
    switch (x.op) {
      case "guestRequest":
      case "guestReview": {
        if (
          process.env.SELF_HOSTED_LIGHTSAIL !== "1" ||
          process.env.VERCEL !== "1"
        )
          return new Response(null, { status: 404 });
        const { guestRequest, guestReview } = await import(
          "@/lib/selfHosted/guestAccess"
        );
        if (x.op === "guestReview")
          return respond(await guestReview(owner, x.id, x.port));
        const ip = req.headers.get("x-real-ip") ?? "";
        if (x.share && !isIPv4(ip))
          return respond({
            error: "Use an IPv4 connection to request access.",
          });
        return respond(
          await guestRequest(owner, x.party, x.accessId, x.share ? ip : null),
        );
      }
      case "list":
        return respond({
          ...(await list(owner)),
          ...(worldCopiesEnabled() ? { worldCopy: await latestCopy(owner) } : {}),
          forgeEnrollment: forgeEnrollment(),
          orbitEnrollment: orbitEnrollment(),
        });
      case "cloudContext": {
        if (
          process.env.SELF_HOSTED_LIGHTSAIL !== "1" ||
          process.env.VERCEL !== "1"
        )
          return new Response(null, { status: 404 });
        const ip = req.headers.get("x-real-ip") || "";
        if (!isIPv4(ip))
          return Response.json(
            { error: "An IPv4 connection is required for this private test." },
            { status: 409 },
          );
        return respond({ ...(await list(owner)), ip });
      }
      case "reserveCloud":
      case "bindCloud":
        if (x.op === "reserveCloud" && !orbitEnrollment())
          return new Response(null, { status: 404 });
        if (x.op === "reserveCloud") await reserveCloud(owner, x.id, x.os);
        else await bindCloud(owner, x.id, x.ip);
        return respond({ ok: true });
      case "setupDownload": {
        if (!forgeEnrollment()) return new Response(null, { status: 404 });
        const account = await list(owner);
        if (account.machines.length >= account.limit)
          return new Response(null, { status: 409 });
        const { setupDownload } = await import(
          "@/lib/selfHosted/ubuntuDownload"
        );
        return respond(setupDownload());
      }
      case "issue":
        if (!forgeEnrollment()) return new Response(null, { status: 404 });
        return respond({ token: await issue(owner), expiresIn: 300 });
      case "releaseCloud":
        if (
          x.scope !==
          createHash("sha256")
            .update("orbit:" + owner)
            .digest("hex")
        )
          return new Response(null, { status: 403 });
        await disconnect(owner, x.id, true);
        return respond({ ok: true });
      case "disconnect":
        await disconnect(owner, x.id);
        return respond({ ok: true });
      case "enqueue": {
        const job = await enqueue(owner, x.id, x.action, x.key);
        return respond({ key: job.key, state: job.state });
      }
      case "copyWorld": {
        const { game, from, fromRoom, to, toRoom } = x;
        return respond({ copy: await startCopy(owner, { game, from, fromRoom, to, toRoom }) });
      }
      case "worldCopy":
        return respond({ copy: await latestCopy(owner) });
      case "mods": {
        await list(owner); // Only people with a machine plan can use the search.
        const { searchMods } = await import("@/lib/selfHosted/modLibrary");
        return respond({ found: await searchMods(x.words) });
      }
      case "result":
        return respond(await readJob(owner, x.id, x.key));
    }
  } catch {
    return Response.json(
      { error: "Check your access, machine limit and connection." },
      { status: 409 },
    );
  }
}
