import dbConnect from "@/lib/db";
import TelemetryEvent from "@/lib/models/TelemetryEvent";
import User from "@/lib/models/User";
import { formatEventName } from "@/lib/telemetry/eventLabels";
import { zonedDaysAgo } from "./zonedTime";
import { formatValue, type Period } from "./analyticsReport";

export const journeyKinds = {
  Pages: ["page_view", "game_viewed", "guide_viewed", "server_viewed", "catalog_detail_selected"],
  Account: ["signup", "login", "logout", "launcher_connected", "launcher_install"],
  Installs: ["install_clicked", "edition_install_clicked", "official_download_clicked", "game_download_clicked", "game_installed", "edition_installed", "mod_installed", "edition_uninstalled"],
  Gameplay: ["game_started", "game_finished", "edition_launched", "game_ended", "launch_failed"],
  Community: ["party_created", "party_joined", "party_left", "party_ended", "friend_request_accepted", "discussion_created", "discussion_reply", "server_join_clicked"],
};
const events = Object.values(journeyKinds).flat();
const objectId = /^[a-f\d]{24}$/i;
const limits = { maxTimeMS: 5000 };
type Person = { _id: unknown; username: string; createdAt?: Date };
type Receipt = { _id: unknown; event: string; createdAt: Date; url?: string; browser?: string; properties?: Record<string, unknown> };

// Keep only known public paths. Never render private IDs, URL parameters,
// page titles, messages, tokens or the raw telemetry payload in the timeline.
export function journeyPath(raw: unknown) {
  if (typeof raw !== "string" || !raw) return "";
  try {
    const url = new URL(raw, "https://playbound.club");
    if (!["playbound.club", "www.playbound.club", "localhost"].includes(url.hostname)) return "External link";
    const [, root, slug, section, edition] = url.pathname.split("/");
    if (!root) return "Home";
    if (!/^[a-z-]{1,40}$/.test(root)) return "Other page";
    if (!["games", "mods", "editions", "developers", "guides"].includes(root) || !slug || !/^[a-z0-9-]{1,100}$/.test(slug))
      return "/" + root;
    return "/" + root + "/" + slug + (section === "editions" && edition && /^[a-z0-9-]{1,100}$/.test(edition) ? "/editions/" + edition : "");
  } catch { return ""; }
}

function present(row: Receipt) {
  const props = row.properties ?? {};
  const slug = [props.gameSlug, props.editionSlug, props.modSlug].filter(
    (s): s is string => typeof s === "string" && /^[a-z0-9_-]{1,100}$/i.test(s));
  const detail = row.event === "page_view" ? journeyPath(props.path ?? row.url) : slug.join(" · ");
  const duration = typeof props.durationMs === "number" && props.durationMs > 0 && props.incomplete !== true
    && ["game_finished", "game_ended"].includes(row.event) ? formatValue(props.durationMs / 60000, { unit: "minutes" }) : "";
  const launcher = row.browser === "Launcher" || props.source === "launcher" || props.installMethod === "launcher" ||
    ["launcher_connected", "launcher_install", "edition_installed", "edition_launched", "game_ended"].includes(row.event);
  const label = row.event === "game_installed" ? (props.installMethod === "manual_claim" ? "Manual install claim" : "Library update") : formatEventName(row.event);
  return { at: row.createdAt, label, detail: [detail, duration].filter(Boolean).join(" · "), launcher };
}

export async function findPeople(query: string) {
  await dbConnect();
  const prefix = query.trim().toLowerCase().slice(0, 50).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rows = await User.find(prefix ? { usernameNormalized: { $regex: "^" + prefix } } : {})
    .select("username createdAt").sort(prefix ? { usernameNormalized: 1 } : { _id: -1 }).limit(12).setOptions(limits).lean<Person[]>();
  return rows.map(row => ({ id: String(row._id), name: row.username }));
}

export async function loadPerson(id: string, days: Period, tz: string, end: Date, window: "current" | "previous" | "today", kind?: string, cursor?: string) {
  if (!objectId.test(id)) return null;
  await dbConnect();
  const person = await User.findById(id).select("username createdAt").setOptions(limits).lean<Person>();
  if (!person) return null;
  const split = zonedDaysAgo(days, end, tz), start = zonedDaysAgo(2*days, end, tz);
  const match = { userId: String(person._id), isBot: { $ne: true },
    $nor: [{ event: { $in: ["game_started", "game_finished"] }, "properties.platform": "launcher" }] };
  const filter = kind && Object.hasOwn(journeyKinds, kind) ? journeyKinds[kind as keyof typeof journeyKinds] : events;
  const parts = typeof cursor === "string" ? /^(\d{13})-([a-f\d]{24})$/.exec(cursor) : null;
  const before = parts && new Date(Number(parts[1]));
  const limit = 50;
  const createdAt = window === "today" ? { $gte: end, $lt: new Date() }
    : window === "previous" ? { $gte: start, $lt: split } : { $gte: split, $lt: end };
  const [totals, rows] = await Promise.all([
    TelemetryEvent.aggregate<{ _id: { event: string; current: boolean }; count: number }>([
      { $match: { ...match, createdAt: { $gte: start, $lt: end }, event: { $in: events } } },
      { $group: { _id: { event: "$event", current: { $gte: ["$createdAt", split] } }, count: { $sum: 1 } } },
    ]).option(limits),
    TelemetryEvent.find({ ...match, createdAt,
      event: { $in: filter },
      ...(before && parts ? { $or: [{ createdAt: { $lt: before } }, { createdAt: before, _id: { $lt: parts[2] } }] } : {}) })
      .select("event createdAt browser url properties.path properties.gameSlug properties.modSlug properties.editionSlug properties.durationMs properties.incomplete properties.source properties.installMethod")
      .sort({ createdAt: -1, _id: -1 }).limit(limit+1).setOptions(limits).lean<Receipt[]>(),
  ]);
  const last = rows[limit-1];
  const counts = Object.entries(journeyKinds).map(([label, names]) => {
    const sum = (current: boolean) => totals.reduce((n,r) => n + (r._id.current === current && names.includes(r._id.event) ? r.count : 0),0);
    return { label, current: sum(true), previous: sum(false) };
  });
  return { name: person.username, joined: person.createdAt, counts, rows: rows.slice(0,limit).map(present),
    next: rows.length > limit ? last.createdAt.getTime() + "-" + String(last._id) : null };
}
