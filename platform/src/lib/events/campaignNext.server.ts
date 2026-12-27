import EventRsvp from "@/lib/models/EventRsvp";
import Notification from "@/lib/models/Notification";
import Party from "@/lib/models/Party";
import PlatformEvent from "@/lib/models/PlatformEvent";
import PlayAvailability from "@/lib/models/PlayAvailability";
import User from "@/lib/models/User";
import { commonAvailability } from "@/lib/friends/availability";
import { serializeAvailability } from "@/lib/friends/availabilityService";
import { createParty, joinParty } from "@/lib/playTogether/party";
import type { PartyPayload } from "@/lib/playTogether/types";
import { campaignPart, missions } from "../../../public/library-owned/campaignSamples.mjs";
import { campaignInvite, enterCampaign, type Failure } from "./campaignJoin.server";
import { coopPlan } from "./campaignCoop";
import { campaignTable } from "./campaignStore";
import { defaultEndsAt } from "./time";

export type NextChoice = "time" | "room" | "go";
export type CampaignNext = {
  id: string | null;
  mission: number;
  /** "Mission 2", "Race 2" or "Match 2". */
  title: string;
  name: string;
  one: string;
  /** Who can start the next one: this player alone, whoever is ready, or both sides. */
  mode: "solo" | "coop" | "versus";
  /** False while a mission runs, before its date, and once the campaign ends. */
  open: boolean;
  canInvite: boolean;
  others: string[];
  times: string[];
  hasUsualTimes: boolean;
  planned: { startsAt: string; mine: boolean } | null;
  room: { id: string; here: boolean; people: string[]; openedAt: string } | null;
};
export type UsualTime = { timezone: string; day: number; startMinute: number };

const fail = (error: string, status = 409): Failure => ({ error, status });
const HOUR = 3600_000;
const roomFilter = (id: string) => ({ "campaign.id": id, status: { $ne: "ended" } });

/** Whether a planned time still points at the mission the group is on. */
export async function missionStillAhead({ id, mission }: { id?: string | null; mission?: number | null }): Promise<boolean> {
  const doc = await (await campaignTable()).findOne({ _id: String(id) }, { projection: { "campaign.next": 1, "runner.ended": 1 } });
  return !!doc && !doc.runner?.ended && doc.campaign.next === mission;
}

async function member(id: string, userId: string) {
  const table = await campaignTable();
  let doc = await table.findOne({ _id: id });
  if (!doc?.runner) return null;
  if (!doc.campaign.players.some(p => p.id === userId)) {
    // A friend who came into the party room joins the campaign with it.
    if (!(await Party.exists({ ...roomFilter(id), "members.userId": userId }))) return null;
    const invite = await campaignInvite(id, doc.campaign.organizerId);
    if ("error" in invite) return invite;
    const joined = await enterCampaign(id, invite.path.split("join=")[1], userId);
    if ("error" in joined) return joined;
    doc = await table.findOne({ _id: id });
  }
  return doc!;
}

/** Up to three times when everyone who saved weekly play times is free, one a day. */
async function suggestedTimes(ids: string[], userId: string, now: number) {
  const open = await User.find({ _id: { $in: ids }, disabled: { $ne: true },
    ...(ids.length > 1 ? { $or: [{ _id: userId }, { "preferences.appearOffline": { $ne: true }, "preferences.hideActivityFromFriends": { $ne: true } }] } : {}),
  }).select("_id").lean();
  const records = await PlayAvailability.find({ userId: { $in: open.map(user => user._id) }, "weekly.0": { $exists: true } }).lean();
  const saved = records.map(record => ({ userId: String(record.userId), ...serializeAvailability(record), window: null }));
  const mine = saved.find(record => record.userId === userId);
  if (!saved.length) return { times: [], hasUsualTimes: false };
  const days = new Set<string>();
  const times: string[] = [];
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: (mine ?? saved[0]).timezone, dateStyle: "short" });
  for (const slot of commonAvailability(saved, now + HOUR)) {
    // Start on a half hour, and keep an hour to play.
    const start = Math.ceil(Date.parse(slot.startsAt) / (HOUR / 2)) * (HOUR / 2);
    const key = day.format(start);
    if (start + HOUR > Date.parse(slot.endsAt) || days.has(key)) continue;
    days.add(key);
    times.push(new Date(start).toISOString());
    if (times.length === 3) break;
  }
  return { times, hasUsualTimes: !!mine };
}

function plannedTime(id: string, mission: number) {
  return PlatformEvent.findOne({ "campaign.id": id, "campaign.mission": mission, status: { $nin: ["cancelled", "completed"] }, endsAt: { $gt: new Date() } });
}

export async function campaignNext(id: string, userId: string, now = Date.now()): Promise<CampaignNext | Failure> {
  const doc = await member(id, userId);
  if (!doc) return fail("This campaign is for the players who started it.", 403);
  if ("error" in doc) return doc;
  const c = doc.campaign;
  const part = campaignPart(c.gameSlug);
  const chapter = c.chapters[c.next];
  const plan = coopPlan(c.gameSlug, c.template.key);
  const people = c.players.filter(p => !p.bot);
  const [event, planned, room, suggestions] = await Promise.all([
    PlatformEvent.findById(id).select("status").lean<{ status?: string }>(),
    plannedTime(id, c.next).select("startsAt organizerId").lean<{ startsAt: Date; organizerId: unknown }>(),
    Party.findOne(roomFilter(id)).sort({ createdAt: 1 }).select("members.userId createdAt").lean<{ _id: unknown; members: { userId: unknown }[]; createdAt: Date }>(),
    suggestedTimes(people.map(p => p.id), userId, now),
  ]);
  const inside = room?.members.map(m => String(m.userId)) ?? [];
  const names = new Map(people.map(p => [p.id, p.name]));
  return {
    id, mission: c.next, title: `${part.title} ${c.next + 1}`, name: chapter?.name ?? "", one: part.one,
    mode: people.length === 1 ? "solo" : plan ? "coop" : "versus",
    open: !!chapter && !doc.runner!.ended && !doc.runner!.mission && event?.status !== "cancelled" && Date.parse(chapter.startsAt) <= now,
    canInvite: !!plan && c.organizerId === userId && people.length < plan.size,
    others: people.filter(p => p.id !== userId).map(p => p.name),
    ...suggestions,
    planned: planned ? { startsAt: planned.startsAt.toISOString(), mine: String(planned.organizerId) === userId } : null,
    room: room ? { id: String(room._id), here: inside.includes(userId), people: inside.map(uid => names.get(uid) ?? "A friend"), openedAt: room.createdAt.toISOString() } : null,
  };
}

/** Remembers what each person picked after each mission, for the campaign results page. */
export async function recordChoice(id: string, userId: string, choice: NextChoice) {
  const table = await campaignTable();
  const doc = await table.findOne({ _id: id, "campaign.players.id": userId }, { projection: { "campaign.next": 1 } });
  if (doc) await table.updateOne({ _id: id }, { $set: { [`choices.${doc.campaign.next}.${userId}`]: choice } });
}

async function saveUsualTime(userId: string, usual: UsualTime) {
  const slot = { day: usual.day, startMinute: usual.startMinute, endMinute: Math.min(1440, usual.startMinute + 180) };
  const saved = await PlayAvailability.findOne({ userId }).select("weekly").lean<{ weekly?: unknown[] }>();
  if (saved?.weekly?.length) return;
  await PlayAvailability.updateOne({ userId }, { $set: { weekly: [slot], timezone: usual.timezone } }, { upsert: true });
}

function goodTime(startsAt: string, now: number) {
  const start = Date.parse(startsAt);
  return start > now + 5 * 60_000 && start < now + 60 * 24 * HOUR ? new Date(start) : null;
}
const badTime = () => fail("Pick a time between now and two months from now.", 400);

/** One planned time per mission. Picking again moves it and reminds everyone about the new one. */
export async function planMission(id: string, userId: string, startsAt: string, usual?: UsualTime, now = Date.now()): Promise<{ startsAt: string } | Failure> {
  const start = goodTime(startsAt, now);
  if (!start) return badTime();
  const next = await campaignNext(id, userId, now);
  if ("error" in next) return next;
  if (!next.open) return fail(`You can plan the next ${next.one} when this one is over.`);
  const { campaign: c } = (await (await campaignTable()).findOne({ _id: id }))!;
  const people = c.players.filter(p => !p.bot);
  const scheduleKey = `campaign:${id}:${c.next}`;
  const event = await PlatformEvent.findOneAndUpdate({ scheduleKey }, {
    $set: {
      startsAt: start, endsAt: defaultEndsAt(start), status: "registration_open", organizerId: userId, createdBy: userId,
      remindersSent: { h24: start.getTime() - now <= 24 * HOUR, h1: start.getTime() - now <= HOUR, start: false },
    },
    $setOnInsert: {
      scheduleKey, title: `${c.name}: ${next.title}`, eventType: "party", gameSlug: c.gameSlug, editionSlug: c.editionSlug,
      visibility: "unlisted", hostType: "community", publishedAt: new Date(now), campaign: { id, mission: c.next },
      maxParticipants: coopPlan(c.gameSlug, c.template.key)?.size ?? people.length,
    },
  }, { upsert: true, returnDocument: "after", runValidators: true });
  await Promise.all(people.map(p => EventRsvp.updateOne({ eventId: event!._id, userId: p.id }, { $set: { status: "going" } }, { upsert: true })));
  const name = people.find(p => p.id === userId)?.name || "Your teammate";
  const dedupeKey = `campaign-time:${id}:${c.next}:${start.getTime()}`;
  await Promise.all(people.filter(p => p.id !== userId).map(p => Notification.updateOne({ userId: p.id, dedupeKey }, { $setOnInsert: {
    userId: p.id, type: "event_reminder", title: `${name} picked a time for ${next.title}`,
    body: `Open ${c.name} to see when, or suggest another time.`, href: `/events/${id}`, meta: { eventId: String(event!._id) }, dedupeKey,
  } }, { upsert: true })));
  if (usual) await saveUsualTime(userId, usual);
  await recordChoice(id, userId, "time");
  return { startsAt: start.toISOString() };
}

/** Before a two-sided campaign starts there is no mission to plan, only a time to look for an opponent. */
export async function planSearch(gameSlug: string, userId: string, startsAt: string, usual?: UsualTime, now = Date.now(), key?: string): Promise<{ eventId: string; startsAt: string } | Failure> {
  const start = goodTime(startsAt, now);
  if (!start) return badTime();
  const card = missions.find(m => m.slug === gameSlug && (key ? m.key === key : !m.library));
  if (!card) return fail("Unknown campaign.", 404);
  const event = await PlatformEvent.findOneAndUpdate({ scheduleKey: `campaign-search:${userId}:${key ?? gameSlug}` }, {
    $set: {
      startsAt: start, endsAt: defaultEndsAt(start), status: "registration_open",
      remindersSent: { h24: start.getTime() - now <= 24 * HOUR, h1: start.getTime() - now <= HOUR, start: false },
    },
    $setOnInsert: {
      title: `${card.title}: first ${campaignPart(gameSlug).one}`, eventType: "party", gameSlug, organizerId: userId, createdBy: userId,
      visibility: "unlisted", hostType: "community", publishedAt: new Date(now), campaign: { id: null, mission: 0, ...(key ? { key } : {}) },
    },
  }, { upsert: true, returnDocument: "after", runValidators: true });
  await EventRsvp.updateOne({ eventId: event!._id, userId }, { $set: { status: "going" } }, { upsert: true });
  if (usual) await saveUsualTime(userId, usual);
  return { eventId: String(event!._id), startsAt: start.toISOString() };
}

type Room = { party: PartyPayload } | Failure;
const roomOf = (result: Awaited<ReturnType<typeof joinParty>> | Awaited<ReturnType<typeof createParty>>): Room =>
  "error" in result ? fail(result.error, result.status) : { party: result.party };

/** Opens the campaign's party room, or walks into the one that is already open. */
export async function openRoom(id: string, userId: string, now = Date.now()): Promise<Room> {
  const next = await campaignNext(id, userId, now);
  if ("error" in next) return next;
  const { campaign: c } = (await (await campaignTable()).findOne({ _id: id }))!;
  if (next.room) {
    const joined = roomOf(await joinParty(next.room.id, userId));
    if (!("error" in joined)) await recordChoice(id, userId, "room");
    return joined;
  }
  if (!next.open) return fail(`You can open the party room when this ${next.one} is over.`);
  const made = await makeRoom(c.gameSlug, userId, id, coopPlan(c.gameSlug, c.template.key)?.size ?? Math.max(2, c.players.filter(p => !p.bot).length), `${c.name}: ${next.title}`);
  if ("error" in made) return made;
  await recordChoice(id, userId, "room");
  const people = c.players.filter(p => !p.bot);
  const name = people.find(p => p.id === userId)?.name || "Your teammate";
  const dedupeKey = `campaign-room:${id}:${c.next}`;
  await Promise.all(people.filter(p => p.id !== userId).map(p => Notification.updateOne({ userId: p.id, dedupeKey }, { $setOnInsert: {
    userId: p.id, type: "event_starting", title: `${name} is ready for ${next.title}`,
    body: `Join the ${c.name} party room.`, href: `/events/${id}`, dedupeKey,
  } }, { upsert: true })));
  // Two people can press the button together. Everyone ends up in the first room.
  const first = await Party.findOne(roomFilter(id)).sort({ createdAt: 1, _id: 1 }).select("_id").lean<{ _id: unknown }>();
  return first && String(first._id) !== made.party.id ? roomOf(await joinParty(String(first._id), userId)) : made;
}

export async function openSearchRoom(gameSlug: string, userId: string, key?: string): Promise<Room> {
  const card = missions.find(m => m.slug === gameSlug && (key ? m.key === key : !m.library));
  if (!card) return fail("Unknown campaign.", 404);
  return makeRoom(gameSlug, userId, null, coopPlan(gameSlug, key)?.size ?? 2, card.title, key);
}

async function makeRoom(gameSlug: string, userId: string, id: string | null, maxSize: number, name: string, key?: string): Promise<Room> {
  const leading = await Party.findOne({ leaderId: userId, status: { $ne: "ended" } }).select("gameSlug campaign status").lean<{ _id: unknown; gameSlug?: string; status: string; campaign?: { id?: string | null } }>();
  if (leading) {
    // Keep the group someone already leads for this game. Never repurpose another one.
    if (leading.gameSlug !== gameSlug || !["forming", "ready"].includes(leading.status) || (leading.campaign?.id && leading.campaign.id !== id))
      return fail("You’re leading another party. Leave it first, then open this room.");
    await Party.updateOne({ _id: leading._id }, { $set: { campaign: { id, ...(key ? { key } : {}) }, lastActivity: new Date() } });
    return roomOf(await joinParty(String(leading._id), userId));
  }
  return roomOf(await createParty({ userId, gameSlug, campaign: { id, ...(key ? { key } : {}) }, maxSize, name: name.slice(0, 60), visibility: "friends" }));
}
