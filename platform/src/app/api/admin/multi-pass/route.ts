import { plans } from "@/lib/multiPass/plans";
import { billingMode, preparePrices, readiness } from "@/lib/multiPass/setup";
import { z } from "zod";
import { requireAdminSession } from "@/lib/requireAdmin";
import {
  Activity,
  Passes,
  Settings,
  Purchases,
  benefits,
  config,
  largest,
  seatMap,
} from "@/lib/multiPass/store";
import { record } from "@/lib/multiPass/billing";
import User from "@/lib/models/User";
import Party from "@/lib/models/Party";
import CatalogGame from "@/lib/models/CatalogGame";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { getPlatformLimits, LIVE_STATUSES } from "@/lib/entitlements/pool";

export async function GET(req: Request) {
  const { error } = await requireAdminSession();
  if (error) return error;
  if (new URL(req.url).searchParams.has("checks"))
    return Response.json(await readiness(new URL(req.url).origin), {
      headers: { "Cache-Control": "private, no-store" },
    });
  const slug = new URL(req.url).searchParams.get("packages");
  if (slug !== null) {
    if (!/^[a-z0-9][a-z0-9_-]{0,149}$/.test(slug))
      return Response.json({ error: "Invalid game" }, { status: 400 });
    const { gamesFor } = await import("@/lib/catalog");
    const [game] = await gamesFor([slug], { includeUnpublished: true });
    if (!game?.multiPassExclusive)
      return Response.json({ error: "Exclusive unavailable" }, { status: 404 });
    const { listEditionsForGame } = await import("@/lib/editions");
    const { packageReport } = await import("@/lib/multiPass/packages");
    return Response.json(
      await packageReport(game, await listEditionsForGame(game)),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
  const q = new URL(req.url).searchParams.get("q")?.trim().toLowerCase();
  const user = q
    ? await User.findOne({ usernameNormalized: q }).select("username")
    : null;
  const id = user ? String(user._id) : undefined;
  const since = new Date(Date.now() - 30 * 86400000);
  const [cfg, stats, rows, events, games, parties, limits] = await Promise.all([
    config(),
    Passes.aggregate([
      {
        $group: {
          _id: { status: "$status", seats: "$seats" },
          n: { $sum: 1 },
          active: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$status", "active"] },
                    { $gt: ["$periodEnd", new Date()] },
                  ],
                },
                1,
                0,
              ],
            },
          },
          joined: { $sum: { $cond: [{ $gte: ["$startedAt", since] }, 1, 0] } },
          canceled: { $sum: { $cond: [{ $gte: ["$endedAt", since] }, 1, 0] } },
          initial: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $lt: ["$startedAt", since] },
                    { $ne: [{ $ifNull: ["$startedAt", null] }, null] },
                    {
                      $or: [
                        { $eq: [{ $ifNull: ["$endedAt", null] }, null] },
                        { $gte: ["$endedAt", since] },
                      ],
                    },
                  ],
                },
                1,
                0,
              ],
            },
          },
          churn: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $lt: ["$startedAt", since] },
                    { $ne: [{ $ifNull: ["$startedAt", null] }, null] },
                    { $gte: ["$endedAt", since] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
    Passes.find(
      q
        ? { _id: id || "-" }
        : {
            $or: [
              { subscriptionId: { $exists: true } },
              { grantUntil: { $gt: new Date() } },
            ],
          },
    )
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean(),
    Activity.find(q ? { userId: id || "-" } : {})
      .sort({ at: -1 })
      .limit(40)
      .lean(),
    CatalogGame.find({ multiPassExclusive: true })
      .select("slug title status")
      .lean(),
    Party.find({ status: { $in: LIVE_STATUSES } })
      .select("members subscriptionSlots")
      .lean(),
    getPlatformLimits(),
  ]);
  const members = parties.map(
    (p) =>
      p.members.map((m: { userId: unknown }) => String(m.userId)) as string[],
  );
  const [names, passes, installs] = await Promise.all([
    User.find({
      _id: {
        $in: [
          ...rows.map((r) => r._id),
          ...events
            .flatMap((e) => [e.userId, e.actor])
            .filter((i) => i && /^[a-f0-9]{24}$/i.test(i)),
        ],
      },
    })
      .select("username")
      .lean(),
    seatMap(members.flat()),
    LibraryEntry.countDocuments({
      gameSlug: { $in: games.map((g) => g.slug) },
      installed: true,
    }),
  ]);
  const byId = new Map(names.map((n) => [String(n._id), n.username]));
  const used = members.reduce(
    (n, ids, i) =>
      n +
      Math.min(
        largest(ids, passes),
        Math.max(
          0,
          ids.length -
            (parties[i].subscriptionSlots || limits.maxFreePartySize),
        ),
      ),
    0,
  );
  const plans = cfg.plans.map((p) => ({
    ...p,
    disabled: false,
    count: stats
      .filter((s) => s._id.seats === p.seats)
      .reduce((n, s) => n + s.active, 0),
  }));
  const mrr = plans.reduce((n, p) => n + p.count * p.cents, 0);
  const sum = (key: string) => stats.reduce((n, s) => n + s[key], 0);
  const settings = await Settings.findById("site");
  return Response.json(
    {
      mode: billingMode(),
      enabled: !!settings?.enabled,
      enrollment: cfg.enabled,
      disabled: settings?.disabled ?? [],
      graceDays: cfg.graceDays,
      plans,
      stats: {
        active: sum("active"),
        mrr,
        arr: mrr * 12,
        joined: sum("joined"),
        canceled: sum("canceled"),
        failed: stats
          .filter((s) =>
            ["unpaid", "past_due", "invalid"].includes(s._id.status),
          )
          .reduce((n, s) => n + s.n, 0),
        churn: sum("initial")
          ? Math.round((1000 * sum("churn")) / sum("initial")) / 10
          : 0,
        used,
        installs,
      },
      games,
      matched: user?.username,
      rows: rows.map((row) => ({
        ...benefits(row),
        username: byId.get(row._id),
        subscription: row.subscriptionId,
      })),
      events: events.map((e) => ({
        at: e.at,
        actor: byId.get(e.actor || "") || e.actor,
        user: byId.get(e.userId || "") || e.userId,
        action: e.action,
        detail: e.detail,
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
const seats = z.literal(plans.map((p) => p.seats));
const username = z.string().trim().min(1).max(80);
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare"), mode: z.enum(["test", "live"]) }),
  z.object({
    action: z.literal("grant"),
    username,
    seats,
    days: z.number().int().min(1).max(3650),
  }),
  z.object({ action: z.literal("revoke"), username }),
  z.object({
    action: z.literal("ownership"),
    username,
    slug: z.string().min(1),
    reference: z.string().trim().min(1).max(100),
  }),
  z.object({
    action: z.literal("settings"),
    enabled: z.boolean(),
    disabled: z.array(seats),
    graceDays: z.number().int().min(0).max(30),
    prices: z.array(z.string().regex(/^(price_[a-zA-Z0-9]+)?$/)).length(plans.length),
  }),
]);
export async function POST(req: Request) {
  const { session, error } = await requireAdminSession();
  if (error) return error;
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return Response.json({}, { status: 403 });
  const parsed = body.safeParse(await req.json().catch(() => null));
  const bad = () =>
    Response.json(
      { error: "Check the username, tier and price IDs." },
      { status: 400 },
    );
  if (!parsed.success) return bad();
  const b = parsed.data,
    actor = session!.user.id;
  if (b.action === "prepare") {
    if (b.mode !== billingMode()) return bad();
    const before = await Settings.findById("site");
    if (before?.enabled) return bad();
    const current = await config();
    try {
      const prices = await preparePrices(current);
      const values = Object.fromEntries(
        current.plans.map((p, i) => [String(p.seats), prices[i]]),
      );
      const retired = new Map(current.retired ?? []);
      for (const [i, p] of current.plans.entries()) {
        if (p.price && p.price !== prices[i]) retired.set(p.price, p.seats);
      }
      // Do not overwrite settings edited while Stripe was responding.
      if (before) {
        const result = await Settings.updateOne(
          {
            _id: "site",
            enabled: { $ne: true },
            prices: before.prices ?? null,
          },
          { $set: { prices: values, retired } },
        );
        if (!result.matchedCount) return bad();
      } else
        await Settings.create({ _id: "site", enabled: false, prices: values });
      await record("site", "prepare", JSON.stringify(values), actor);
    } catch {
      return Response.json(
        {
          error:
            "Check the existing Stripe prices and product permissions. Retry to reuse any created prices.",
        },
        { status: 409 },
      );
    }
  } else if (b.action === "settings") {
    const current = await config();
    const prices = b.prices.filter(Boolean);
    if (new Set(prices).size !== prices.length) return bad();
    const retired = new Map(current.retired ?? []);
    for (const p of current.plans) if (p.price) retired.set(p.price, p.seats);
    for (const [i, price] of b.prices.entries())
      if (
        price &&
        retired.has(price) &&
        retired.get(price) !== current.plans[i].seats
      )
        return bad();
    await Settings.updateOne(
      { _id: "site" },
      {
        $set: {
          enabled: b.enabled,
          disabled: b.disabled,
          graceDays: b.graceDays,
          retired,
          prices: Object.fromEntries(
            current.plans.map((p, i) => [String(p.seats), b.prices[i]]),
          ),
        },
      },
      { upsert: true },
    );
    await record("site", "settings", JSON.stringify(b), actor);
  } else {
    const user = await User.findOne({
      usernameNormalized: b.username.toLowerCase(),
      disabled: { $ne: true },
    });
    if (!user) return bad();
    const userId = String(user._id);
    if (b.action === "ownership") {
      if (
        !(await CatalogGame.exists({ slug: b.slug, multiPassExclusive: true }))
      )
        return bad();
      await Purchases.updateOne(
        { userId, slug: b.slug },
        { $setOnInsert: { reference: b.reference } },
        { upsert: true },
      );
    } else {
      await Passes.updateOne(
        { _id: userId },
        b.action === "grant"
          ? {
              $set: {
                grantSeats: b.seats,
                grantUntil: new Date(Date.now() + b.days * 86400000),
              },
            }
          : { $unset: { grantSeats: 1, grantUntil: 1 } },
        { upsert: b.action === "grant" },
      );
    }
    await record(
      userId,
      b.action,
      b.action === "grant"
        ? b.seats + " seats for " + b.days + " days"
        : b.action === "ownership"
          ? b.slug
          : "Complimentary access",
      actor,
    );
  }
  return Response.json({ ok: true });
}
