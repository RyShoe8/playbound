import { plans } from "@/lib/multiPass/plans";
import { multiPassPublic } from "@/lib/multiPass/visibility";
import { z } from "zod";
import { getFriendsUserId } from "@/lib/friendsAuth";
import { subscriberBadges } from "@/lib/multiPass/subscriberBadges";
import { config, membership } from "@/lib/multiPass/store";
import {
  exclusiveLibrary,
  mayPlay,
  privatePackage,
} from "@/lib/multiPass/access";
import { manage } from "@/lib/multiPass/billing";
import { getPlatformLimits } from "@/lib/entitlements/pool";
import User from "@/lib/models/User";
import CatalogGame from "@/lib/models/CatalogGame";
import { getGame } from "@/lib/catalog";
import { listEditionsForGame } from "@/lib/editions";
import dbConnect from "@/lib/db";
type Context = { params: Promise<{ action: string }> };
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET(req: Request, { params }: Context) {
  const { action } = await params;
  if (!multiPassPublic && action !== "access" && action !== "download")
    return json({ error: "Not found" }, 404);
  if (action === "plans") {
    const [cfg, limits] = await Promise.all([config(), getPlatformLimits()]);
    return json({
      base: limits.maxFreePartySize,
      plans: cfg.plans.map(({ seats, cents, available }) => ({
        seats,
        cents,
        available,
      })),
    });
  }
  const id = await getFriendsUserId(req);
  if (action === "me") {
    const pass = await membership(id);
    return json({
      ...pass,
      signedIn: !!id,
      games: await exclusiveLibrary(id, pass.active),
    });
  }
  if (action === "access" || action === "download") {
    const q = new URL(req.url).searchParams;
    const slug = q.get("game") || "";
    if (!/^[a-z0-9][a-z0-9_-]{0,149}$/.test(slug))
      return json({ error: "Invalid game" }, 400);
    await dbConnect();
    const game = await CatalogGame.findOne({
      slug,
      multiPassExclusive: true,
      status: "published",
    }).select("_id");
    if (!game) return json({ error: "Exclusive unavailable" }, 404);
    if (!(await mayPlay(id, slug)))
      return json(
        { error: "This game isn’t available on your account." },
        403,
      );
    if (action === "access") return json({ allowed: true });
    const edition = q.get("edition") || "base";
    if (edition !== "base") {
      const base = await getGame(slug);
      if (
        !base ||
        !(await listEditionsForGame(base)).some(
          (e) =>
            e.slug === edition &&
            e.visibility === "public" &&
            e.status === "active",
        )
      )
        return json({ error: "Edition unavailable" }, 404);
    }
    const url = await privatePackage(
      slug,
      edition,
      q.get("platform") || "win32",
    );
    return url ? json({ url }) : json({ error: "Package unavailable" }, 503);
  }
  return json({ error: "Not found" }, 404);
}
export async function POST(req: Request, { params }: Context) {
  const { action } = await params;
  if (!multiPassPublic) return json({ error: "Not found" }, 404);
  const origin = new URL(req.url).origin;
  if (req.headers.get("origin") !== origin)
    return json({ error: "Invalid origin" }, 403);
  const body = await req.json().catch(() => null);
  if (action === "badges") {
    const names = z
      .array(z.string().min(1).max(80))
      .max(100)
      .safeParse(body?.names);
    if (!names.success) return json({ error: "Invalid names" }, 400);
    await dbConnect();
    const users = await User.find({
      usernameNormalized: { $in: names.data.map((n) => n.toLowerCase()) },
      disabled: { $ne: true },
    })
      .select("usernameNormalized")
      .lean();
    const badges = await subscriberBadges(users);
    return json({
      badges,
      // Older launchers expect a list of Multi Pass holders.
      names: badges.filter(row => row.products.includes("multiPass")).map(row => row.name),
    });
  }
  const id = await getFriendsUserId(req);
  if (!id) return json({ error: "Sign in required" }, 401);
  if (
    !["checkout", "change", "cancel", "reactivate", "portal", "sync"].includes(
      action,
    )
  )
    return json({ error: "Not found" }, 404);
  const data = z
    .object({
      seats: z.literal(plans.map((p) => p.seats)).optional(),
    })
    .strict()
    .safeParse(body);
  if (!data.success) return json({ error: "Invalid selection" }, 400);
  try {
    return json(await manage(id, action, data.data.seats ?? 0, origin));
  } catch {
    return json(
      {
        error:
          "We couldn’t complete that membership request. Refresh your account and try again.",
      },
      409,
    );
  }
}
