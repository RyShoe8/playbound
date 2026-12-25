/**
 * One-off: remove the game and edition rooms the bot used to create.
 * Deleting a Discord channel deletes its messages for good, so it runs in steps
 * and `delete` only touches the ids it is given.
 *
 *   node retire-game-rooms.js plan              rooms to remove, with message counts
 *   node retire-game-rooms.js export            every message in those rooms, as JSON
 *   node retire-game-rooms.js delete < plan.json
 *
 * The public PlayBound invite was created in a game room, and deleting that room
 * would break the link on the site, in installed launchers and in sent emails. So
 * that room is kept and becomes #welcome, minus the bot's old game card.
 *
 * Run it in the bot container after the bot version without provisioning is
 * live; the older bot recreates the rooms. Uses the bot's own env.
 */
import { MongoClient } from "mongodb";
import { selectGameRooms } from "./gameRooms.js";

const { DISCORD_BOT_TOKEN: TOKEN, DISCORD_GUILD_ID: GUILD, MONGODB_URI } = process.env;
/** SITE_DISCORD_INVITE on the site and DISCORD_INVITE in the launcher. */
const PUBLIC_INVITE = "yc7WdxATar";
const mode = process.argv[2];
if (!["plan", "export", "delete"].includes(mode) || !TOKEN || !GUILD || !MONGODB_URI) {
  console.error("usage: node retire-game-rooms.js plan|export|delete (needs the bot's env)");
  process.exit(1);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(path, method = "GET", body) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const res = await fetch(`https://discord.com/api/v10${path}`, {
      method,
      headers: {
        authorization: `Bot ${TOKEN}`,
        "x-audit-log-reason": "PlayBound: game and edition rooms retired",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 429) {
      const wait = await res.json().catch(() => ({}));
      await sleep((Number(wait.retry_after) || 2) * 1000 + 250);
      continue;
    }
    if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status}`);
    return res.status === 204 ? null : res.json();
  }
  throw new Error(`${method} ${path}: still rate limited`);
}

async function allMessages(channelId) {
  const out = [];
  for (let before = ""; ; ) {
    const page = await api(`/channels/${channelId}/messages?limit=100${before ? `&before=${before}` : ""}`);
    out.push(...page);
    if (page.length < 100) return out;
    before = page[page.length - 1].id;
  }
}
/** Written by a person: not a bot, a webhook, or a join/pin notice. */
const byPerson = (m) => !m.author?.bot && !m.webhook_id && (m.type === 0 || m.type === 19);

const mongo = new MongoClient(MONGODB_URI);
await mongo.connect();
const games = mongo.db().collection("cataloggames");
const editions = mongo.db().collection("editions");

try {
  const channels = await api(`/guilds/${GUILD}/channels`);
  const invite = await api(`/invites/${PUBLIC_INVITE}`);
  if (!invite?.channel?.id) throw new Error("Could not find the room behind the public invite");
  const selected = selectGameRooms({
    channels,
    keepId: invite.channel.id,
    games: await games.find({}).project({ slug: 1, title: 1, "communityLinks.playboundDiscord.channelId": 1 }).toArray(),
    editions: await editions.find({}).project({ slug: 1, "playboundDiscord.channelId": 1 }).toArray(),
  });

  if (mode === "plan" || mode === "export") {
    const startedAt = new Date().toISOString();
    const rooms = [];
    for (const room of selected.rooms) {
      const messages = await allMessages(room.id);
      const people = messages.filter(byPerson);
      rooms.push({
        ...room,
        messages: messages.length,
        fromPeople: people.length,
        lastFromPeople: people[0]?.timestamp ?? null,
        ...(mode === "export"
          ? {
              transcript: messages.reverse().map((m) => ({
                at: m.timestamp,
                author: m.author?.username,
                bot: Boolean(m.author?.bot || m.webhook_id),
                text: m.content,
                embeds: m.embeds?.map((e) => e.title || e.url).filter(Boolean),
                attachments: m.attachments?.map((a) => a.url),
              })),
            }
          : {}),
      });
    }
    console.log(JSON.stringify({ startedAt, rooms, categories: selected.categories, voice: selected.voice, kept: selected.kept, leftAlone: selected.leftAlone }, null, 1));
  } else {
    let raw = "";
    for await (const chunk of process.stdin) raw += chunk;
    const plan = JSON.parse(raw);
    const since = new Date(plan.startedAt).getTime();
    if (!Array.isArray(plan.rooms) || !Number.isFinite(since)) throw new Error("stdin must be the output of plan or export");
    const current = new Map(selected.rooms.map((room) => [room.id, room]));
    const report = { deleted: [], skipped: [], movedVoice: [], categoriesDeleted: [], welcome: null };

    const inGameArea = selected.categories.some((c) => c.name === selected.kept?.category);
    if (inGameArea) {
      const id = selected.kept.id;
      const general = channels.find((c) => c.type === 0 && c.name === "general" && !selected.rooms.some((r) => r.id === c.id));
      if (!general) throw new Error("Could not find #general to put #welcome beside");
      await api(`/channels/${id}`, "PATCH", { name: "welcome", parent_id: general.parent_id, topic: "" });
      for (const m of await allMessages(id)) {
        if (m.author?.bot && m.embeds?.length) await api(`/channels/${id}/messages/${m.id}`, "DELETE");
      }
      await games.updateMany({ "communityLinks.playboundDiscord.channelId": id }, { $unset: { "communityLinks.playboundDiscord": "" } });
      await editions.updateMany({ "playboundDiscord.channelId": id }, { $unset: { playboundDiscord: "" } });
      report.welcome = selected.kept.name;
    }

    // A party in progress must not lose its category from under it.
    const parties = channels.find((c) => c.type === 4 && c.name === "PlayBound Parties");
    for (const voice of selected.voice) {
      if (!parties) break;
      await api(`/channels/${voice.id}`, "PATCH", { parent_id: parties.id });
      report.movedVoice.push(voice.name);
    }
    for (const { id, name } of plan.rooms) {
      if (!current.has(id)) {
        report.skipped.push({ name, why: "no longer a game room" });
        continue;
      }
      try {
        const latest = await api(`/channels/${id}/messages?limit=20`);
        if (latest.some((m) => byPerson(m) && new Date(m.timestamp).getTime() >= since)) {
          report.skipped.push({ name, why: "someone wrote here after the backup" });
          continue;
        }
        await api(`/channels/${id}`, "DELETE");
        await games.updateMany(
          { "communityLinks.playboundDiscord.channelId": id },
          { $unset: { "communityLinks.playboundDiscord": "" } }
        );
        await editions.updateMany({ "playboundDiscord.channelId": id }, { $unset: { playboundDiscord: "" } });
        report.deleted.push(name);
      } catch (err) {
        report.skipped.push({ name, why: String(err?.message || err) });
      }
      await sleep(400);
    }
    const after = await api(`/guilds/${GUILD}/channels`);
    for (const category of selected.categories) {
      if (after.some((c) => c.parent_id === category.id)) continue;
      await api(`/channels/${category.id}`, "DELETE");
      report.categoriesDeleted.push(category.name);
    }
    // Rooms that were already gone leave dead invites behind on the game page data.
    const alive = new Set(after.map((c) => c.id));
    const dead = (ids) => ids.filter((id) => id && !alive.has(id));
    const gameIds = dead(await games.distinct("communityLinks.playboundDiscord.channelId"));
    const editionIds = dead(await editions.distinct("playboundDiscord.channelId"));
    await games.updateMany({ "communityLinks.playboundDiscord.channelId": { $in: gameIds } }, { $unset: { "communityLinks.playboundDiscord": "" } });
    await editions.updateMany({ "playboundDiscord.channelId": { $in: editionIds } }, { $unset: { playboundDiscord: "" } });
    report.clearedDeadLinks = gameIds.length + editionIds.length;
    const stillWorks = await api(`/invites/${PUBLIC_INVITE}`);
    report.publicInviteOpens = stillWorks.channel?.name;
    console.log(JSON.stringify(report, null, 1));
  }
} finally {
  await mongo.close();
}
