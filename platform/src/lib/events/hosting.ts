import { loadServerInventory } from "@/lib/gameHost/catalogSnapshot";
import { supportsMultiplayer } from "@/lib/multiplayer/support";
import { normalizeStatus } from "@/lib/catalogStatus";
import CommunityHostingConfig from "@/lib/models/CommunityHostingConfig";
import CapacityReservation from "@/lib/models/CapacityReservation";
import AutomatedEventConfig from "@/lib/models/AutomatedEventConfig";
import CommunityServer from "../models/CommunityServer";
import {
  managedRoomSettings,
  reserveEvent,
  getEffectiveEnvelope,
} from "@/lib/communityHosting/reconcile";
import { rentalPlayerLimit } from "@/lib/gameHost/playerLimits";

export type EventOption = {
  slug: string;
  editionSlug: string | null;
  name: string;
  title: string;
  key: string;
  hosted: boolean;
  reason: string;
  max: number;
  region: string;
};
export async function eventInventory() {
  const { games, rows, editionMap, region, profiles } =
    await loadServerInventory();
  const config = await CommunityHostingConfig.findOne({ key: "global" }).lean();
  const enabled =
    config?.enabled && config.node?.enabled && !config.node?.draining;
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const profilesByKey = new Map(profiles.map(p => [p.key, p]));
  const choices: EventOption[] = [];
  for (const game of games) {
    if (
      normalizeStatus(game) !== "published" ||
      game.playboundSupported === false ||
      !supportsMultiplayer(game)
    )
      continue;
    const add = (editionSlug: string | null, name: string) => {
      const key = game.slug + ":" + (editionSlug || "base"),
        row = byKey.get(key);
      const hosted = Boolean(row?.eventHosting && enabled);
      const reason = !row
        ? "Event only"
        : !row.ready
          ? row.reason
          : !row.verified
            ? "Run a VPS startup test"
            : !enabled
              ? "Community hosting paused"
              : !hosted
                ? "Event hosting not enabled"
                : "Dedicated ready";
      const slots = hosted && row?.recipe ? managedRoomSettings(row.recipe, config ?? {}, {
        maxPlayersOverride: profilesByKey.get(key)?.maxPlayersOverride, gameMaxPlayers: game.maxPlayers,
      }) : undefined;
      choices.push({
        key,
        slug: game.slug,
        title: game.title,
        editionSlug,
        name,
        hosted,
        reason,
        region,
        max: slots?.maxPlayers ?? Math.min(
          config?.maxPlayersPerServer ?? 16,
          rentalPlayerLimit(key, game.maxPlayers),
        ),
      });
    };
    add(null, "Base game");
    for (const ed of editionMap.values()) {
      if (
        ed.gameSlug !== game.slug ||
        ed.status !== "active" ||
        ed.visibility !== "public" ||
        ("suppressesSeed" in ed && ed.suppressesSeed) ||
        ["official", "base"].includes(ed.slug) ||
        ("multiplayer" in ed && ed.multiplayer === false)
      )
        continue;
      add(ed.slug, ed.name || ed.slug);
    }
  }
  choices.sort(
    (a, b) =>
      a.title.localeCompare(b.title) ||
      Number(!!a.editionSlug) - Number(!!b.editionSlug) ||
      a.name.localeCompare(b.name),
  );
  return { choices, profiles, region, config, games };
}
export async function reservationCheck(
  inventory: Awaited<ReturnType<typeof eventInventory>>,
  settings?: { warmupHours: number; graceHours: number },
) {
  const { profiles, config, region } = inventory;
  const schedule =
    settings ??
    (
      await AutomatedEventConfig.findOne({ key: "global" })
        .select("nightly")
        .lean()
    )?.nightly;
  const pending = await CapacityReservation.find({
    regionKey: region,
    state: { $in: ["active", "planned"] },
    protectedUntil: { $gt: new Date() },
  })
    .select("profileKey eventId warmupAt protectedUntil cpuCores ramBytes")
    .lean();
  // Also account for earlier selections in this preview or cron batch.
  const planned = pending.map(
    ({
      eventId,
      profileKey,
      cpuCores,
      ramBytes,
      warmupAt,
      protectedUntil,
    }) => ({
      eventId: String(eventId),
      profileKey,
      cpuCores,
      ramBytes,
      warmupAt,
      protectedUntil,
    }),
  );
  return (
    key: string,
    start: Date,
    end: Date,
    exclude?: string,
    remember = false,
  ) => {
    const profile = profiles.find((p) => p.key === key);
    if (!profile || !config?.budget) return "Hosting profile unavailable";
    const warmupAt = new Date(+start - (schedule?.warmupHours ?? 4) * 3600000);
    const protectedUntil = new Date(
      +end + (schedule?.graceHours ?? 1) * 3600000,
    );
    const overlap = planned.filter(
      (p) =>
        String(p.eventId) !== exclude &&
        p.warmupAt < protectedUntil &&
        p.protectedUntil > warmupAt,
    );
    if (overlap.some((p) => p.profileKey.split(":")[0] === key.split(":")[0]))
      return "Another event has reserved this game";
    const env = getEffectiveEnvelope(profile.envelope, profile.gameSlug);
    for (const t of [
      warmupAt,
      ...overlap.map((r) => r.warmupAt).filter((d) => d > warmupAt),
    ]) {
      const active = overlap.filter(
        (r) => r.warmupAt <= t && r.protectedUntil > t,
      );
      if (
        active.reduce((v, r) => v + r.cpuCores, env.cpuCores) >
          config.budget.cpuCores ||
        active.reduce((v, r) => v + r.ramBytes, env.ramBytes) >
          config.budget.ramBytes
      )
        return "Not enough event hosting capacity";
    }
    if (remember)
      planned.push({
        eventId: "preview",
        profileKey: key,
        warmupAt,
        protectedUntil,
        cpuCores: env.cpuCores,
        ramBytes: env.ramBytes,
      });
    return null;
  };
}
export async function eventProblem(
  event: {
    gameSlug?: string | null;
    editionSlug?: string | null;
    hostingMode?: string | null;
    startsAt: string | Date;
    endsAt?: string | Date | null;
    maxParticipants?: number | null;
  },
  id?: string,
) {
  if (!event.gameSlug)
    return event.hostingMode === "hosted" || event.editionSlug
      ? "Select a multiplayer game"
      : null;
  const inv = await eventInventory();
  const option = inv.choices.find(
    (c) =>
      c.slug === event.gameSlug &&
      c.editionSlug === (event.editionSlug || null),
  );
  if (!option)
    return "Select a published multiplayer game and a visible edition";
  if (event.hostingMode !== "hosted") return null;
  if (!option.hosted) return option.reason;
  if (event.maxParticipants && event.maxParticipants > option.max)
    return "This server supports up to " + option.max + " players";
  const start = new Date(event.startsAt),
    end = event.endsAt ? new Date(event.endsAt) : new Date(+start + 7200000);
  if (!(+end > +start)) return "Check the event time";
  return (await reservationCheck(inv))(option.key, start, end, id);
}

export async function syncEventBooking(event: {
  _id: unknown;
  gameSlug?: string | null;
  editionSlug?: string | null;
  hostingMode?: string | null;
  startsAt: Date;
  endsAt?: Date | null;
  status: string;
}) {
  if (
    event.hostingMode === "event" ||
    ["draft", "cancelled", "completed"].includes(event.status)
  ) {
    const previous = await CapacityReservation.findOneAndUpdate(
      {
        sourceKey: "event:" + String(event._id),
        state: { $in: ["planned", "active", "missed"] },
      },
      { $set: { state: "released", decisionReason: "EVENT_RELEASED" } },
      { returnDocument: "before" },
    );
    if (previous?.communityServerId)
      await CommunityServer.updateOne(
        { _id: previous.communityServerId, linkedEventId: event._id },
        { $set: { linkedEventId: null, protectedUntil: null } },
      );
    return;
  }
  if (event.hostingMode !== "hosted") return;
  const inventory = await eventInventory();
  const selected = inventory.choices.find(
    (c) =>
      c.slug === event.gameSlug &&
      c.editionSlug === (event.editionSlug || null),
  );
  const profile = inventory.profiles.find((p) => p.key === selected?.key);
  if (!selected?.hosted || !profile) return;
  const schedule = (
    await AutomatedEventConfig.findOne({ key: "global" })
      .select("nightly")
      .lean()
  )?.nightly;
  await reserveEvent(
    event,
    profile,
    inventory.region,
    schedule?.warmupHours ?? 4,
    schedule?.graceHours ?? 1,
  );
}
