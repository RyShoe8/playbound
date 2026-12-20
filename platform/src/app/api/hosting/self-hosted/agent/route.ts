import { managementEnabled } from "@/lib/selfHosted/availability";
import { z } from "zod";
import dbConnect from "@/lib/db";
import { isIPv4 } from "node:net";
import {
  capabilities,
  claimCloud,
  LicensePaused,
  complete,
  poll,
  enroll,
  report,
} from "@/lib/selfHosted/registry";

const id = z.string().uuid();
const secret = z.string().regex(/^[0-9a-f]{64}$/);
const input = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("pair"),
    name: z.string().trim().min(1).max(64),
    identity: secret,
    recover: z.boolean().optional(),
  }),
  z.object({ op: z.literal("cloud"), id }).strict(),
  z.object({
    op: z.literal("poll"),
    id,
    capabilities: capabilities.optional(),
  }),
  z.object({
    op: z.literal("ack"),
    id,
    key: id,
    ok: z.boolean(),
    output: report.optional(),
  }),
]);
// Pairing token, machine credential and one-job lease are distinct bearer values.
export async function POST(req: Request) {
  if (!managementEnabled()) return new Response(null, { status: 404 });
  const token = req.headers
    .get("authorization")
    ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return new Response(null, { status: 401 });
  const data = input.safeParse(await req.json().catch(() => null));
  if (!data.success) return new Response(null, { status: 400 });
  const message = data.data;
  await dbConnect();
  try {
    const send = (value: unknown) =>
      Response.json(value, {
        headers: { "Cache-Control": "private, no-store" },
      });
    if (message.op === "cloud") {
      // Only accept the direct Vercel edge address, never a forwarded chain.
      const ip = req.headers.get("x-real-ip") || "";
      if (process.env.VERCEL !== "1" || !isIPv4(ip))
        return new Response(null, { status: 403 });
      return send({ id: await claimCloud(message.id, ip, token) });
    }
    // Closing enrollment blocks new reservations and tokens. Already issued
    // short-lived grants may finish without stranding a paid instance.
    if (message.op === "pair")
      return send({
        id: await enroll(
          token,
          message.identity,
          message.name,
          new Date(),
          message.recover,
        ),
      });
    const address = req.headers.get("x-real-ip") || "";
    if (message.op === "poll")
      return send({
        job: await poll(
          message.id,
          token,
          new Date(),
          message.capabilities,
          process.env.VERCEL === "1" && isIPv4(address) ? address : undefined,
        ),
      });
    await complete(
      message.id,
      message.key,
      token,
      message.ok,
      new Date(),
      message.output,
    );
    return send({ ok: true });
  } catch (error) {
    if (error instanceof LicensePaused)
      return new Response(null, {
        status: 503,
        headers: { "Retry-After": "30" },
      });
    return new Response(null, { status: 403 });
  }
}
