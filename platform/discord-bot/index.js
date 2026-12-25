/**
 * PlayBound Discord bot — run on Render (or similar) as a long-lived worker.
 *
 * Env:
 *   DISCORD_BOT_TOKEN
 *   DISCORD_GUILD_ID
 *   MONGODB_URI
 *   SITE_URL (default https://playbound.club)
 *   BOT_WEBHOOK_SECRET — shared with the Next app
 *   PORT — HTTP health + webhooks (default 8787)
 *
 * Discord Developer Portal: enable Message Content Intent (required to read
 * party/event text-channel messages for PlayBound chat).
 *
 * Channel layout: games and editions have no rooms of their own. The bot only
 * creates temporary party voice, temporary event rooms, #events and
 * #dedicated-server-support. The other rooms are made once by setup-server.js;
 * the bot finds #find-players and #new-games by name.
 */

import http from "node:http";
import {
  Client,
  GatewayIntentBits,
  ChannelType,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
} from "discord.js";
import { MongoClient } from "mongodb";
import { syncCards, syncEvents } from "./feed.js";
import { CANNOT_DM, forwardPings } from "./pings.js";
import { registerPlay, runPlay, suggestGames } from "./play.js";

const TOKEN = process.env.DISCORD_BOT_TOKEN;
const GUILD_ID = process.env.DISCORD_GUILD_ID;
const MONGODB_URI = process.env.MONGODB_URI;
const SITE_URL = (process.env.SITE_URL || "https://playbound.club").replace(/\/$/, "");
const WEBHOOK_SECRET = process.env.BOT_WEBHOOK_SECRET || "";
const PORT = Number(process.env.PORT || 8787);

if (!TOKEN || !GUILD_ID || !MONGODB_URI) {
  console.error("Missing DISCORD_BOT_TOKEN, DISCORD_GUILD_ID, or MONGODB_URI");
  process.exit(1);
}

const client = new Client({
  /*
   * Only what the bot uses. GuildMessages + MessageContent made Discord stream
   * the full text of every message in every channel to this process, which
   * nothing here reads (the only handler is interactionCreate) — likely most
   * of the 5 GB that exhausted Render's free bandwidth. Voice states stay:
   * moving party members into voice reads member.voice. Sending messages
   * needs no intent.
   */
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});
const mongo = new MongoClient(MONGODB_URI);
/*
 * After an Atlas reconfiguration the new primary can carry a lower electionId
 * than the one this long-lived client remembers. The driver then marks every
 * primary stale and the topology stays "ReplicaSetNoPrimary" for good: every
 * provision and announce failed with a 500 for days until a manual restart.
 * If no primary is seen for a few minutes, exit and let Docker's restart
 * policy bring the bot back with a fresh client.
 */
const NO_PRIMARY_EXIT_MS = 3 * 60_000;
let noPrimarySince = 0;
mongo.on("topologyDescriptionChanged", ({ newDescription }) => {
  if (newDescription.type !== "ReplicaSetNoPrimary") {
    noPrimarySince = 0;
    return;
  }
  if (!noPrimarySince) noPrimarySince = Date.now();
});
setInterval(() => {
  if (noPrimarySince && Date.now() - noPrimarySince > NO_PRIMARY_EXIT_MS) {
    console.error(`[mongo] no primary for ${Math.round((Date.now() - noPrimarySince) / 1000)}s; exiting for a fresh client`);
    process.exit(1);
  }
}, 30_000).unref();
let games;
/** When Discord says this host may talk to it again (epoch ms), or 0 when it is not blocking us. */
let discordBlockedUntil = 0;

/**
 * Matches platform mongoVisibleFilter for published games.
 * status: published, or legacy docs with no status and published: true.
 * A draft with leftover published:true is NOT treated as live.
 */
const PUBLISHED_GAME_FILTER = {
  $or: [
    { status: "published" },
    { status: { $exists: false }, published: true },
  ],
};

/** Party voice: `party-` + sanitized display name, Discord 100-char limit. */
function partyVoiceChannelName(raw, fallbackId) {
  const safe = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  const shortId = String(fallbackId || "").replace(/[^a-z0-9]/gi, "").slice(-6) || "voice";
  return `party-${safe && safe !== "party" ? safe : shortId}`.slice(0, 100);
}

function partyTextChannelName(raw, fallbackId) {
  const safe = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  const shortId = String(fallbackId || "").replace(/[^a-z0-9]/gi, "").slice(-6) || "chat";
  return `party-${safe && safe !== "party" ? safe : shortId}-chat`.slice(0, 100);
}

/** Titles made before Game Nights were retired can still carry the words. */
function eventTitle(raw) {
  return String(raw || "")
    .replace(/^[⚡📅🎮\s]+/u, "")
    .replace(/^Pop-Up\s*(Game\s*Night:\s*)?/i, "")
    .replace(/^Game\s*Night:\s*/i, "")
    .replace(/\s*Game\s*Night$/i, "")
    .trim() || "Event";
}

function eventVoiceChannelName(raw) {
  return `🔊 ${eventTitle(raw)}`.slice(0, 90);
}

function eventTextChannelName(raw) {
  const slugified = eventTitle(raw)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `💬-${slugified || "event"}`.slice(0, 90);
}

/** Category a temporary channel belongs under: the Event Rooms category. */
const EVENTS_CATEGORY_NAME = "Event Rooms";

/**
 * Event channels always live in the shared Event Rooms category.
 */
async function resolveEventCategoryId(guild, _gameSlug) {
  // If an existing category is called "EVENTS" or "Events", rename it to "Event Rooms" for seamless migration
  const existingOld = guild.channels.cache.find(
    (c) => c && c.type === ChannelType.GuildCategory && (c.name === "EVENTS" || c.name === "Events")
  );
  const existingNew = guild.channels.cache.find(
    (c) => c && c.type === ChannelType.GuildCategory && c.name === EVENTS_CATEGORY_NAME
  );
  if (!existingNew && existingOld) {
    try {
      await existingOld.setName(EVENTS_CATEGORY_NAME, "Migrate category name to Event Rooms");
      return existingOld.id;
    } catch (err) {
      console.warn("Could not rename existing Events category:", err?.message || err);
    }
  }
  const cat = await ensureCategory(guild, EVENTS_CATEGORY_NAME);
  return cat.id;
}

/**
 * Shared categories are reused by every event and game, so cleanup must never
 * delete one — only the per-event categories the old provisioning flow made.
 */
function isSharedCategoryName(name) {
  const n = String(name || "");
  return (
    n === EVENTS_CATEGORY_NAME ||
    n === "Event Rooms" ||
    n === "EVENTS" ||
    n === "Events" ||
    n.startsWith("GAME CHANNELS") ||
    n === "PlayBound Parties"
  );
}

async function ensurePartiesCategoryAtBottom(guild) {
  try {
    const channels = await guild.channels.fetch();
    const partiesCat = channels.find(
      (c) => c && c.type === ChannelType.GuildCategory && c.name === "PlayBound Parties"
    );
    if (!partiesCat) return;

    const categories = [...channels.values()].filter(
      (c) => c && c.type === ChannelType.GuildCategory
    );
    const maxPos = categories.length + 10;
    if (partiesCat.position < categories.length - 1) {
      await partiesCat.setPosition(maxPos).catch(() => {});
    }
  } catch (err) {
    console.warn("[parties] Failed to reposition PlayBound Parties to bottom:", err?.message || err);
  }
}

async function ensureCategory(guild, name) {
  const match = (c) => c && c.type === ChannelType.GuildCategory && c.name === name;
  const cached = guild.channels.cache.find(match);
  if (cached) {
    if (name !== "PlayBound Parties") void ensurePartiesCategoryAtBottom(guild);
    return cached;
  }
  const fetched = await guild.channels.fetch();
  const existing = fetched.find(match);
  if (existing) {
    if (name !== "PlayBound Parties") void ensurePartiesCategoryAtBottom(guild);
    return existing;
  }
  const created = await guild.channels.create({ name, type: ChannelType.GuildCategory });
  if (name === "PlayBound Parties") {
    const categories = [...guild.channels.cache.values()].filter(
      (c) => c && c.type === ChannelType.GuildCategory
    );
    await created.setPosition(categories.length + 10).catch(() => {});
  } else {
    void ensurePartiesCategoryAtBottom(guild);
  }
  return created;
}

/**
 * Ensure a text channel exists (by id, then by name under parent when provided).
 * Returns { channel, created }.
 */
async function ensureTextChannel(guild, {
  preferredId,
  name,
  parentId,
  topic,
  /** Extra channel ids that may be adopted (e.g. legacy flat #game-slug). */
  alsoAdoptIds = [],
}) {
  let channel = preferredId ? guild.channels.cache.get(preferredId) : null;
  let created = false;

  if (!channel || channel.type !== ChannelType.GuildText) {
    for (const id of alsoAdoptIds) {
      const hit = guild.channels.cache.get(id);
      if (hit && hit.type === ChannelType.GuildText) {
        channel = hit;
        break;
      }
    }
  }

  if (!channel || channel.type !== ChannelType.GuildText) {
    channel = guild.channels.cache.find(
      (c) =>
        c.type === ChannelType.GuildText &&
        c.name === name &&
        (parentId ? c.parentId === parentId : true)
    ) || null;
  }

  if (!channel) {
    channel = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: parentId || undefined,
      topic: topic || undefined,
    });
    created = true;
  } else {
    if (parentId && channel.parentId !== parentId) {
      await channel.setParent(parentId, { lockPermissions: false }).catch(() => {});
    }
    if (channel.name !== name) {
      await channel.setName(name).catch(() => {});
    }
    if (topic && channel.topic !== topic) {
      await channel.setTopic(topic).catch(() => {});
    }
  }

  return { channel, created };
}

async function inviteFor(channel) {
  return channel.createInvite({
    maxAge: 0,
    maxUses: 0,
    unique: false,
    reason: "PlayBound permanent game invite",
  });
}

async function postGameOfTheWeek() {
  const gotw = await games.findOne({
    ...PUBLISHED_GAME_FILTER,
    gameOfWeek: true,
  });
  if (!gotw) return;
  const guild = await client.guilds.fetch(GUILD_ID);
  const channel =
    guild.channels.cache.find((c) => c.name === "playbound-weekly") ||
    guild.channels.cache.find((c) => c.name === "announcements");
  if (!channel || !channel.isTextBased()) return;
  await channel.send(
    `**Game of the Week:** [${gotw.title}](${SITE_URL}/games/${gotw.slug})\n${gotw.tagline || ""}\nDiscussion: ${SITE_URL}/games/${gotw.slug}?tab=discussion`
  );
}

function isGameOrEventCategoryName(name) {
  const n = String(name || "");
  return (
    n.startsWith("GAME CHANNELS") ||
    n.startsWith("Event —") ||
    n.startsWith("PlayBound —") ||
    n === "Event Rooms" ||
    n === "EVENTS" ||
    n === "Events"
  );
}

/** A text room made by setup-server.js, or null. */
function findRoom(guild, name) {
  return guild.channels.cache.find((c) => c.type === ChannelType.GuildText && c.name === name) || null;
}

/** Server #general. */
async function findServerGeneral(guild) {
  const configured = process.env.DISCORD_GENERAL_CHANNEL_ID;
  if (configured) {
    const ch = await guild.channels.fetch(configured).catch(() => null);
    if (ch?.isTextBased()) return ch;
  }
  await guild.channels.fetch();
  const generals = [...guild.channels.cache.values()].filter(
    (c) => c.type === ChannelType.GuildText && c.name === "general"
  );
  const preferred = generals.find((c) => !isGameOrEventCategoryName(c.parent?.name));
  return preferred || generals[0] || null;
}

/** Server #events — dedicated channel for tournaments and campaigns. */
async function ensureEventsChannel(guild) {
  const configured = process.env.DISCORD_EVENTS_CHANNEL_ID;
  if (configured) {
    const ch = await guild.channels.fetch(configured).catch(() => null);
    if (ch?.isTextBased()) return ch;
  }
  await guild.channels.fetch();
  const allText = [...guild.channels.cache.values()].filter(
    (c) => c && c.type === ChannelType.GuildText
  );

  // 1. Exact match for "events"
  const exact = allText.filter((c) => c.name.toLowerCase() === "events");
  const preferredExact = exact.find((c) => !isGameOrEventCategoryName(c.parent?.name));
  if (preferredExact) return preferredExact;
  if (exact[0]) return exact[0];

  // 2. Fuzzy match for channels with "event" in name (e.g. 📅-events, game-events, event-announcements)
  const fuzzy = allText.filter(
    (c) =>
      c.name.toLowerCase().includes("event") &&
      !c.name.toLowerCase().includes("general") &&
      !isGameOrEventCategoryName(c.parent?.name)
  );
  if (fuzzy[0]) return fuzzy[0];

  try {
    return await guild.channels.create({
      name: "events",
      type: ChannelType.GuildText,
      reason: "PlayBound events announcement channel",
    });
  } catch (err) {
    console.warn("ensureEventsChannel create failed:", err?.message || err);
    return null;
  }
}

async function announceNewCatalogGame(payload) {
  const publication = payload.slug && payload.publicationAt
    ? new Date(payload.publicationAt)
    : null;
  const publicationFilter = publication && !Number.isNaN(publication.getTime())
    ? { slug: payload.slug, "discordAnnouncement.publishedAt": publication }
    : null;
  if (publicationFilter) {
    const game = await games.findOne(publicationFilter, { projection: { "discordAnnouncement.sentAt": 1 } });
    if (!game) throw new Error(`Announcement is not queued for ${payload.slug}`);
    if (game.discordAnnouncement?.sentAt) return;
  }
  const title = String(payload.title || "New game").slice(0, 256);
  const url = String(payload.url || `${SITE_URL}/games/${payload.slug || ""}`);
  const thatOneThing = String(payload.thatOneThing || payload.description || "")
    .replace(/https?:\/\/\S+/gi, "")
    .trim()
    .slice(0, 4000);
  const imageUrl = typeof payload.imageUrl === "string" && /^https?:\/\//i.test(payload.imageUrl)
    ? payload.imageUrl
    : null;

  const guild = await client.guilds.fetch(GUILD_ID);
  const channel = findRoom(guild, "new-games") || (await findServerGeneral(guild));
  if (!channel?.isTextBased()) {
    throw new Error("Could not find #new-games or #general");
  }

  const embed = new EmbedBuilder()
    .setColor(0x8b5cf6)
    .setTitle(title)
    .setURL(url)
    .setFooter({ text: "New on PlayBound" });
  if (thatOneThing) embed.setDescription(thatOneThing);
  if (imageUrl) embed.setImage(imageUrl);

  // Single embed only — no content string (avoids extra unfurls / link surfaces).
  await channel.send({ embeds: [embed] });
  if (publicationFilter) {
    await games.updateOne(
      { ...publicationFilter, "discordAnnouncement.sentAt": null },
      { $set: { "discordAnnouncement.sentAt": new Date() } }
    );
  }
}

const announcementsInFlight = new Map();

const commands = [
  new SlashCommandBuilder()
    .setName("game")
    .setDescription("Open a PlayBound game page")
    .addStringOption((o) => o.setName("slug").setDescription("Game slug").setRequired(true)),
  new SlashCommandBuilder()
    .setName("install")
    .setDescription("Open PlayBound install tab")
    .addStringOption((o) => o.setName("slug").setDescription("Game slug").setRequired(true)),
  new SlashCommandBuilder()
    .setName("servers")
    .setDescription("Open PlayBound servers for a game")
    .addStringOption((o) => o.setName("slug").setDescription("Game slug").setRequired(true)),
].map((c) => c.toJSON());

async function syncEventChannelsOnStartup(guild) {
  try {
    const channels = await guild.channels.fetch();
    const existingOld = channels.find(
      (c) => c && c.type === ChannelType.GuildCategory && c.name.toLowerCase() === "events"
    );
    const existingNew = channels.find(
      (c) => c && c.type === ChannelType.GuildCategory && c.name === EVENTS_CATEGORY_NAME
    );

    if (!existingNew && existingOld) {
      console.log(`[events] Renaming existing category "${existingOld.name}" -> "${EVENTS_CATEGORY_NAME}"`);
      await existingOld.setName(EVENTS_CATEGORY_NAME, "Migrate category name to Event Rooms");
    } else if (!existingNew && !existingOld) {
      console.log(`[events] Creating category "${EVENTS_CATEGORY_NAME}"`);
      await ensureCategory(guild, EVENTS_CATEGORY_NAME);
    }

    const eventsCh = await ensureEventsChannel(guild);
    if (eventsCh) {
      console.log(`[events] Found/ensured #${eventsCh.name} channel (id: ${eventsCh.id})`);
    }
  } catch (err) {
    console.warn("[events] Startup event channels sync warning:", err?.message || err);
  }
}

client.once("clientReady", async () => {
  console.log(`Logged in as ${client.user.tag}`);
  try {
    const rest = new REST({ version: "10" }).setToken(TOKEN);
    await rest.put(Routes.applicationGuildCommands(client.user.id, GUILD_ID), { body: commands });
    console.log(`Registered guild slash commands for ${GUILD_ID}`);
  } catch (err) {
    console.error(
      "Slash command registration failed (bot stays up for parties, events and announcements):",
      err?.rawError || err?.message || err
    );
    console.error(
      "Re-invite with both bot + applications.commands scopes, e.g.\n" +
        `https://discord.com/oauth2/authorize?client_id=${client.user.id}&permissions=268446720&scope=bot%20applications.commands&guild_id=${GUILD_ID}`
    );
  }

  try {
    await registerPlay(new REST({ version: "10" }).setToken(TOKEN), client.user.id);
    console.log("Registered /play for every server and account");
  } catch (err) {
    console.error("/play registration failed:", err?.rawError || err?.message || err);
  }

  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    if (guild) {
      await syncEventChannelsOnStartup(guild);
    }
  } catch (err) {
    console.warn("Startup event channels sync error:", err?.message || err);
  }

  repeat("feed", 60_000, syncFeed);
  repeat("games", 60 * 60_000, loadPlayGames);
  repeat("pings", 15_000, () => forwardPings({ db: mongo.db(), siteUrl: SITE_URL, send: sendDirect }));
});

/** Runs a job now and then `everyMs` after it finishes. The same failure is logged once, not every minute. */
function repeat(name, everyMs, job) {
  let lastError = "";
  const run = async () => {
    try {
      await job();
      if (lastError) console.log(`[${name}] working again`);
      lastError = "";
    } catch (err) {
      const message = String(err?.message || err);
      if (message !== lastError) console.warn(`[${name}]`, message);
      lastError = message;
    }
    setTimeout(run, everyMs);
  };
  void run();
}

async function askSite(path) {
  const res = await fetch(`${SITE_URL}${path}`, {
    headers: { authorization: `Bearer ${WEBHOOK_SECRET}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`${path} returned ${res.status}`);
  return res.json();
}

/** Any failure to reach the site leaves Discord as it is. */
async function syncFeed() {
  const { cards, events } = await askSite("/api/discord/sync");
  const guild = await client.guilds.fetch(GUILD_ID);
  const problems = [];
  const channel = findRoom(guild, "find-players");
  if (channel) await syncCards(channel, client.user.id, cards).catch((err) => problems.push(`#find-players: ${err?.message || err}`));
  await syncEvents(guild, client.user.id, SITE_URL, events).catch((err) => problems.push(`calendar: ${err?.message || err}`));
  if (problems.length) throw new Error(problems.join("; "));
}

let playGames = [];
async function loadPlayGames() {
  playGames = (await askSite("/api/discord/games")).games;
}

async function sendDirect(discordId, message) {
  const user = await client.users.fetch(String(discordId));
  return user.send(message);
}

client.on("error", (err) => {
  console.error("Discord client error:", err?.message || err);
});

client.on("interactionCreate", async (interaction) => {
  if (interaction.commandName === "play") {
    try {
      if (interaction.isAutocomplete()) await suggestGames(interaction, playGames);
      else if (interaction.isChatInputCommand()) {
        await runPlay(interaction, { games: playGames, db: mongo.db(), homeGuildId: GUILD_ID, siteUrl: SITE_URL });
      }
    } catch (err) {
      console.warn("[play]", err?.message || err);
    }
    return;
  }
  if (!interaction.isChatInputCommand()) return;
  const slug = interaction.options.getString("slug", true).toLowerCase();
  const game = await games.findOne({
    slug,
    ...PUBLISHED_GAME_FILTER,
  });
  if (!game) {
    await interaction.reply({ content: `No published game \`${slug}\` on PlayBound.`, ephemeral: true });
    return;
  }
  let path = `/games/${slug}`;
  if (interaction.commandName === "install") path += "/install";
  if (interaction.commandName === "servers") path = `/servers?game=${encodeURIComponent(slug)}`;
  await interaction.reply(`${game.title}: ${SITE_URL}${path}`);
});

function unauthorized(res) {
  res.writeHead(401);
  res.end("Unauthorized");
}

function requireSecret(req, res) {
  const auth = req.headers.authorization || "";
  if (!WEBHOOK_SECRET || auth !== `Bearer ${WEBHOOK_SECRET}`) {
    unauthorized(res);
    return false;
  }
  return true;
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
        ok: true,
        ready: Boolean(games) && client.isReady(),
        discordBlockedUntil: discordBlockedUntil > Date.now() ? new Date(discordBlockedUntil).toISOString() : null,
      }));
    return;
  }

  /*
   * What /health cannot say: whether Discord is actually reachable from here.
   *
   * A process can be deployed, running and answering /health while every Discord
   * call hangs — a dropped gateway, or the host's shared IP rate-limited at
   * Discord's edge — and the symptom upstream is only "provisioning timed out".
   * This times one real REST round trip and reports the gateway state, so the
   * two cases can be told apart without opening the host's dashboard. Public and
   * read-only: it exposes no ids, names or secrets.
   */
  if (req.method === "GET" && req.url === "/health/discord") {
    const started = Date.now();
    let rest = "ok";
    if (discordBlockedUntil > Date.now()) {
      // Do not spend a request on a host Discord is already limiting.
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, rest: "blocked", blockedUntil: new Date(discordBlockedUntil).toISOString(), gatewayReady: false }));
      return;
    }
    try {
      await Promise.race([
        client.guilds.fetch(GUILD_ID),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000)),
      ]);
    } catch (err) {
      rest = err?.message === "timeout" ? "timeout" : "error";
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        ok: rest === "ok" && client.isReady(),
        gatewayReady: client.isReady(),
        gatewayPingMs: client.ws?.ping ?? null,
        rest,
        restMs: Date.now() - started,
      })
    );
    return;
  }

  // Everything below needs Mongo and Discord. Say so plainly while startup is still running.
  if (!games || !client.isReady()) {
    const blocked = discordBlockedUntil > Date.now();
    res.writeHead(503, { "content-type": "application/json", "retry-after": blocked ? "600" : "10" });
    res.end(
      JSON.stringify({
        error: blocked
          ? `Discord is rate limiting this host until ${new Date(discordBlockedUntil).toISOString()}`
          : "Bot is still starting",
      })
    );
    return;
  }

  // One permanent room for Dedicated support. An invite targets this channel,
  // so Discord opens the conversation rather than dropping visitors in #general.
  if (req.method === "POST" && req.url === "/hosting-support") {
    if (!requireSecret(req, res)) return;
    try {
      const guild = await client.guilds.fetch(GUILD_ID);
      await guild.channels.fetch();
      const { channel } = await ensureTextChannel(guild, {
        name: "dedicated-server-support",
        topic: "Help with PlayBound Dedicated servers, setup, and billing. Please don't post passwords or account secrets.",
      });
      const invite = await inviteFor(channel);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ inviteUrl: invite.url, channelId: channel.id }));
    } catch (err) {
      console.error("hosting-support", err);
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Dedicated support room is temporarily unavailable" }));
    }
    return;
  }

  // The first message to someone who just turned pings on. It also proves we can reach them.
  if (req.method === "POST" && req.url === "/pings/start") {
    if (!requireSecret(req, res)) return;
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { discordId } = JSON.parse(body || "{}");
      if (!/^\d{15,25}$/.test(String(discordId))) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "discordId required" }));
        return;
      }
      await sendDirect(discordId, {
        content: "You’re set. PlayBound will message you here when someone is ready to play with you or your event is about to start. Turn it off any time in your PlayBound profile.",
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true }));
    } catch (err) {
      const blocked = err?.code === CANNOT_DM;
      if (!blocked) console.error("pings/start", err?.message || err);
      res.writeHead(blocked ? 409 : 500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: blocked ? "cannot_dm" : "Could not send the message" }));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/provision") {
    if (!requireSecret(req, res)) return;
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { action } = JSON.parse(body || "{}");
      if (action === "gotw") {
        await postGameOfTheWeek();
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ success: true }));
        return;
      }
      res.writeHead(410, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Games and editions no longer have Discord rooms" }));
    } catch (err) {
      console.error(err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/announce-game") {
    if (!requireSecret(req, res)) return;
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const payload = JSON.parse(body || "{}");
      if (!payload.title && !payload.slug) {
        res.writeHead(400);
        res.end("title or slug required");
        return;
      }
      const key = payload.slug && payload.publicationAt
        ? `${payload.slug}:${payload.publicationAt}`
        : null;
      if (key && announcementsInFlight.has(key)) {
        await announcementsInFlight.get(key);
      } else {
        const send = announceNewCatalogGame(payload);
        if (key) announcementsInFlight.set(key, send);
        try {
          await send;
        } finally {
          if (key) announcementsInFlight.delete(key);
        }
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true }));
    } catch (err) {
      console.error("announce-game", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  // Temporary event voice (+ optional text) for campaigns and tournaments.
  if (req.method === "POST" && req.url === "/events/voice") {
    if (!requireSecret(req, res)) return;
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { eventId, title, gameSlug, announceEventsChannel } = JSON.parse(body || "{}");
      const guild = await client.guilds.fetch(GUILD_ID);
      // No dedicated category per event any more: an event with no game sits
      // in the shared Events category, and one with a game sits in that game's
      // area, the same way party channels are placed.
      const categoryId = await resolveEventCategoryId(guild, gameSlug);
      // Names include the event id, making this endpoint idempotent: if the
      // caller timed out after Discord created a channel, a retry reuses it
      // instead of leaving duplicate rooms behind.
      await guild.channels.fetch();
      const voiceName = eventVoiceChannelName(title);
      const textName = eventTextChannelName(title);
      let voice = guild.channels.cache.find(
        (channel) => channel.type === ChannelType.GuildVoice && channel.name === voiceName
      );
      let text = guild.channels.cache.find(
        (channel) => channel.type === ChannelType.GuildText && channel.name === textName
      );
      let createdVoice = false;
      let createdText = false;
      if (!voice) {
        voice = await guild.channels.create({
          name: voiceName,
          type: ChannelType.GuildVoice,
          parent: categoryId,
          reason: `PlayBound event voice ${eventId || ""}`,
        });
        createdVoice = true;
      }
      if (!text) {
        text = await guild.channels.create({
          name: textName,
          type: ChannelType.GuildText,
          parent: categoryId,
          reason: `PlayBound event text ${eventId || ""}`,
        });
        createdText = true;
      }
      const invite = await voice.createInvite({
        maxAge: 0,
        maxUses: 0,
        reason: "PlayBound event invite",
      });
      /*
       * Only announce when rooms were just created. Retries and concurrent
       * provision callers reuse channels by name — posting again caused the
       * same gathering message to land two or three times in chat and #events.
       */
      const roomsCreated = createdVoice || createdText;
      if (roomsCreated) {
        await text.send({
          content: `**${title || "PlayBound Event"}** is gathering here.\nJoin voice: ${invite.url}\nEvent page: ${SITE_URL}/events/${eventId || ""}`,
        });

        // Planner-driven pop-ups already announce via /events/announce; skip #events.
        const postToEventsChannel = announceEventsChannel !== false;
        if (postToEventsChannel) {
          try {
            const eventsChannel = await ensureEventsChannel(guild);
            if (eventsChannel?.isTextBased()) {
              const eventUrl = `${SITE_URL}/events/${eventId || ""}`;
              let coverImage = null;
              if (gameSlug && games) {
                try {
                  const g = await games.findOne({ slug: String(gameSlug).trim() });
                  if (g?.coverImage) coverImage = g.coverImage;
                } catch {}
              }
              const embed = new EmbedBuilder()
                .setColor(0x3b82f6)
                .setTitle(`🎮 ${title || "PlayBound Event"}`)
                .setURL(eventUrl)
                .setDescription(
                  `An event room is now open!\n\n` +
                  `🔊 **Voice Room:** ${invite.url}\n` +
                  `💬 **Chat Room:** <#${text.id}>\n\n` +
                  `🎟️ **[Join Event & Details](${eventUrl})**`
                )
                .setFooter({ text: "PlayBound Event Planner" })
                .setTimestamp();

              if (coverImage) {
                embed.setThumbnail(coverImage.startsWith("http") ? coverImage : `${SITE_URL}${coverImage}`);
              }

              await eventsChannel.send({
                content: `**${title || "PlayBound Event"}** is gathering now in <#${text.id}>!`,
                embeds: [embed],
              });
            }
          } catch (postErr) {
            console.warn("Failed to post event to #events channel:", postErr?.message || postErr);
          }
        }
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          success: true,
          inviteUrl: invite.url,
          voiceChannelId: voice.id,
          textChannelId: text.id,
          categoryId,
          roomsCreated,
        })
      );
    } catch (err) {
      console.error("events/voice", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  // Post event announcement directly to the server #events channel
  if (req.method === "POST" && (req.url === "/events/announce" || req.url === "/events/webhook")) {
    if (!requireSecret(req, res)) return;
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const payload = JSON.parse(body || "{}");
      const guild = await client.guilds.fetch(GUILD_ID);
      const eventsChannel = await ensureEventsChannel(guild);
      if (!eventsChannel?.isTextBased()) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Could not find or create #events channel" }));
        return;
      }

      const sendOptions = {};
      if (payload.content) sendOptions.content = payload.content;
      if (Array.isArray(payload.embeds) && payload.embeds.length > 0) {
        sendOptions.embeds = payload.embeds;
      } else if (payload.embed) {
        sendOptions.embeds = [payload.embed];
      } else if (payload.title) {
        const embed = new EmbedBuilder()
          .setColor(0x3b82f6)
          .setTitle(String(payload.title).slice(0, 256))
          .setURL(payload.url || (payload.eventId ? `${SITE_URL}/events/${payload.eventId}` : `${SITE_URL}/events`))
          .setDescription(String(payload.description || "A community event is scheduled!").slice(0, 4000))
          .setFooter({ text: "PlayBound Event Planner" })
          .setTimestamp();
        if (payload.imageUrl || payload.coverImage) {
          const img = payload.imageUrl || payload.coverImage;
          embed.setThumbnail(img.startsWith("http") ? img : `${SITE_URL}${img}`);
        }
        sendOptions.embeds = [embed];
      }

      if (Array.isArray(payload.components) && payload.components.length > 0) {
        sendOptions.components = payload.components;
      }

      if (!sendOptions.content && (!sendOptions.embeds || sendOptions.embeds.length === 0)) {
        sendOptions.content = `**${payload.title || "PlayBound Event"}** has been scheduled!`;
      }

      const msg = await eventsChannel.send(sendOptions);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true, messageId: msg.id, channelId: eventsChannel.id }));
    } catch (err) {
      console.error("events/announce", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/events/voice/cleanup") {
    if (!requireSecret(req, res)) return;
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { voiceChannelId, textChannelId, categoryId } = JSON.parse(body || "{}");
      const guild = await client.guilds.fetch(GUILD_ID);
      for (const id of [voiceChannelId, textChannelId]) {
        if (!id) continue;
        try {
          const ch = await guild.channels.fetch(id);
          if (ch) await ch.delete("PlayBound event cleanup");
        } catch (err) {
          console.warn("cleanup channel", id, err?.message || err);
        }
      }
      /*
       * Events now share the Events category and game categories with
       * everything else, so deleting the recorded category would take other
       * events' channels with it. Only the per-event categories the old flow
       * created are removed, and only once they are empty.
       */
      if (categoryId) {
        try {
          const cat = await guild.channels.fetch(String(categoryId));
          const stillUsed = cat?.children?.cache?.size > 0;
          if (cat && !stillUsed && !isSharedCategoryName(cat.name)) {
            await cat.delete("PlayBound event cleanup");
          }
        } catch (err) {
          console.warn("cleanup category", categoryId, err?.message || err);
        }
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true }));
    } catch (err) {
      console.error("events/voice/cleanup", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  // Renaming an event renames its channels, the same way a party rename does.
  if (req.method === "POST" && req.url === "/events/voice/rename") {
    if (!requireSecret(req, res)) return;
    if (!client.isReady()) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Discord bot not ready" }));
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { eventId, title, voiceChannelId, textChannelId } = JSON.parse(body || "{}");
      if (!voiceChannelId && !textChannelId) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "voiceChannelId or textChannelId required" }));
        return;
      }
      const guild = await client.guilds.fetch(GUILD_ID);
      const renamed = {};
      if (voiceChannelId) {
        const voice = await guild.channels.fetch(String(voiceChannelId)).catch(() => null);
        if (voice?.type === ChannelType.GuildVoice) {
          renamed.voice = eventVoiceChannelName(title);
          await voice.setName(renamed.voice, "PlayBound event rename");
        }
      }
      if (textChannelId) {
        const text = await guild.channels.fetch(String(textChannelId)).catch(() => null);
        if (text?.type === ChannelType.GuildText) {
          renamed.text = eventTextChannelName(title);
          await text.setName(renamed.text, "PlayBound event rename");
        }
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true, ...renamed }));
    } catch (err) {
      console.error("events/voice/rename", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  // Puts an event's channels back in Event Rooms if they were moved.
  if (req.method === "POST" && req.url === "/events/voice/place") {
    if (!requireSecret(req, res)) return;
    if (!client.isReady()) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Discord bot not ready" }));
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { gameSlug, voiceChannelId, textChannelId } = JSON.parse(body || "{}");
      if (!voiceChannelId && !textChannelId) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "voiceChannelId or textChannelId required" }));
        return;
      }
      const guild = await client.guilds.fetch(GUILD_ID);
      const categoryId = await resolveEventCategoryId(guild, gameSlug);
      for (const id of [voiceChannelId, textChannelId]) {
        if (!id) continue;
        const ch = await guild.channels.fetch(String(id)).catch(() => null);
        if (!ch || ch.parentId === categoryId) continue;
        await ch.setParent(categoryId, { reason: "PlayBound event rooms stay together" });
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true, categoryId }));
    } catch (err) {
      console.error("events/voice/place", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  // ── Phase 4: Temporary party voice channels ──────────────────────────
  if (req.method === "POST" && req.url === "/parties/voice") {
    if (!requireSecret(req, res)) return;
    if (!client.isReady()) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Discord bot not ready" }));
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const {
        partyId,
        gameSlug,
        name,
        existingVoiceChannelId,
      } = JSON.parse(body || "{}");
      const guild = await client.guilds.fetch(GUILD_ID);
      const category = await ensureCategory(guild, "PlayBound Parties");

      const reuse = async (id, type) => {
        if (!id) return null;
        const ch = await guild.channels.fetch(String(id)).catch(() => null);
        return ch && ch.type === type ? ch : null;
      };

      const voice =
        (await reuse(existingVoiceChannelId, ChannelType.GuildVoice)) ||
        (await guild.channels.create({
          name: partyVoiceChannelName(name || gameSlug, partyId),
          type: ChannelType.GuildVoice,
          parent: category.id,
          reason: `PlayBound party voice ${partyId || ""}`,
        }));

      /*
       * Guarantee the party can actually talk.
       *
       * The channel inherits its permissions from the PlayBound Parties
       * category, and nothing here ever set any — so if @everyone is denied
       * Speak at guild or category level, every member lands in the channel
       * muted. That is what was happening: people could Connect fine and
       * arrived unable to say anything.
       *
       * Granting Speak on the channel itself overrides the inherited deny for
       * this channel only, which is the narrowest place to put it. A party
       * voice room where nobody may speak has no purpose, so this is the one
       * permission worth asserting rather than inheriting.
       *
       * Applied after the reuse branch as well, so channels created before
       * this are repaired rather than staying silently broken. Non-fatal: if
       * the bot lacks Manage Roles the room is still usable by anyone the
       * server does allow to speak, and a warning is better than no channel.
       */
      try {
        await voice.permissionOverwrites.edit(
          guild.roles.everyone,
          { Speak: true },
          { reason: "PlayBound party voice — members must be able to speak" }
        );
      } catch (err) {
        console.warn("party voice speak overwrite", err?.message || err);
      }

      const invite = await voice.createInvite({
        maxAge: 0,
        maxUses: 0,
        reason: "PlayBound party invite",
      });

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          success: true,
          inviteUrl: invite.url,
          voiceChannelId: voice.id,
          categoryId: category.id,
        })
      );
    } catch (err) {
      console.error("parties/voice", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/parties/voice/move") {
    if (!requireSecret(req, res)) return;
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { voiceChannelId, discordUserIds } = JSON.parse(body || "{}");
      const ids = Array.isArray(discordUserIds) ? discordUserIds.map(String) : [];
      if (!voiceChannelId || ids.length === 0) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "voiceChannelId and discordUserIds required" }));
        return;
      }
      const guild = await client.guilds.fetch(GUILD_ID);
      const channel = await guild.channels.fetch(String(voiceChannelId));
      if (!channel || channel.type !== ChannelType.GuildVoice) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Voice channel not found" }));
        return;
      }
      /*
       * Three outcomes, not two.
       *
       * This counted only members it actually relocated, so somebody already
       * sitting in the party's channel came back as moved:0 — the same answer
       * as "could not move them". The caller reads that as failure and sends a
       * Discord invite to a person who is already in the room.
       *
       * Not in voice at all is the genuinely different case: Discord will not
       * pull a member into a channel they are not connected to, so an invite
       * really is the only way to reach them. Separating the three lets the
       * caller tell "you are already here" from "here is how to get here".
       */
      let moved = 0;
      let alreadyThere = 0;
      let notInVoice = 0;
      for (const id of ids) {
        try {
          const member = await guild.members.fetch(id);
          const currentId = member.voice?.channelId || null;
          if (!currentId) {
            notInVoice += 1;
            continue;
          }
          if (currentId === channel.id) {
            alreadyThere += 1;
            continue;
          }
          await member.voice.setChannel(channel.id, "PlayBound party voice");
          moved += 1;
        } catch (err) {
          console.warn("party voice move", id, err?.message || err);
        }
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({ success: true, moved, alreadyThere, notInVoice, guildId: GUILD_ID })
      );
    } catch (err) {
      console.error("parties/voice/move", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/parties/voice/rename") {
    if (!requireSecret(req, res)) return;
    if (!client.isReady()) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Discord bot not ready" }));
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { voiceChannelId, name } = JSON.parse(body || "{}");
      if (!voiceChannelId) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "voiceChannelId required" }));
        return;
      }
      const guild = await client.guilds.fetch(GUILD_ID);
      const channel = await guild.channels.fetch(String(voiceChannelId));
      if (!channel || channel.type !== ChannelType.GuildVoice) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Voice channel not found" }));
        return;
      }
      const nextName = partyVoiceChannelName(name, voiceChannelId);
      await channel.setName(nextName, "PlayBound party rename");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true, name: nextName }));
    } catch (err) {
      console.error("parties/voice/rename", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/parties/voice/place") {
    if (!requireSecret(req, res)) return;
    if (!client.isReady()) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Discord bot not ready" }));
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { voiceChannelId } = JSON.parse(body || "{}");
      if (!voiceChannelId) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "voiceChannelId required" }));
        return;
      }
      const guild = await client.guilds.fetch(GUILD_ID);
      const voice = await guild.channels.fetch(String(voiceChannelId));
      if (!voice || voice.type !== ChannelType.GuildVoice) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Voice channel not found" }));
        return;
      }
      // Parties stay together: there is no per-game area to move them into.
      const { id: categoryId } = await ensureCategory(guild, "PlayBound Parties");
      if (voice.parentId !== categoryId) {
        await voice.setParent(categoryId, { reason: "PlayBound party voice" });
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true, categoryId }));
    } catch (err) {
      console.error("parties/voice/place", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/parties/voice/cleanup") {
    if (!requireSecret(req, res)) return;
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { voiceChannelId } = JSON.parse(body || "{}");
      if (voiceChannelId) {
        const guild = await client.guilds.fetch(GUILD_ID);
        try {
          const ch = await guild.channels.fetch(String(voiceChannelId));
          if (ch) await ch.delete("PlayBound party cleanup");
        } catch (err) {
          console.warn("party cleanup channel", voiceChannelId, err?.message || err);
        }
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ success: true }));
    } catch (err) {
      console.error("parties/voice/cleanup", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/parties/chat/send") {
    if (!requireSecret(req, res)) return;
    if (!client.isReady()) {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Discord bot not ready" }));
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { textChannelId, username, avatarUrl, content } = JSON.parse(body || "{}");
      const textBody = String(content || "").trim().slice(0, 500);
      if (!textChannelId || !textBody) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "textChannelId and content required" }));
        return;
      }
      const guild = await client.guilds.fetch(GUILD_ID);
      const text = await guild.channels.fetch(String(textChannelId));
      if (!text || text.type !== ChannelType.GuildText) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Text channel not found" }));
        return;
      }
      const hooks = await text.fetchWebhooks();
      let webhook = hooks.find((w) => w.owner?.id === client.user.id);
      if (!webhook) {
        webhook = await text.createWebhook({
          name: "PlayBound",
          reason: "PlayBound party chat",
        });
      }
      const sent = await webhook.send({
        username: String(username || "Player").slice(0, 80),
        avatarURL: typeof avatarUrl === "string" && avatarUrl.startsWith("http") ? avatarUrl : undefined,
        content: textBody,
        allowedMentions: { parse: [] },
      });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          success: true,
          message: {
            id: sent.id,
            content: sent.content || textBody,
            username: sent.author?.username || username || "Player",
            avatarUrl: sent.author?.displayAvatarURL?.({ size: 64 }) || avatarUrl || null,
            createdAt: sent.createdAt?.toISOString?.() || new Date().toISOString(),
            bot: true,
          },
        })
      );
    } catch (err) {
      console.error("parties/chat/send", err);
      res.writeHead(500);
      res.end(String(err?.message || err));
    }
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

/*
 * Startup, in the order that makes failures visible.
 *
 * The listener used to open only after the Mongo connection and the Discord login
 * had both finished. If either hung — an Atlas allow-list that does not include the
 * host, a gateway that never answers — nothing was ever logged and the port never
 * opened, so the host saw an unhealthy deploy and restarted the process again and
 * again with no reason on screen. Now the port opens first, every stage is logged
 * with its timing, each slow step has a deadline, and a failure says what failed.
 */
const startedAt = Date.now();
const stage = (message) => console.log(`[startup +${((Date.now() - startedAt) / 1000).toFixed(1)}s] ${message}`);
const within = (promise, ms, what) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`${what} did not finish within ${ms / 1000}s`)), ms)
    ),
  ]);

process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason instanceof Error ? reason.stack || reason.message : reason);
});
client.on("shardDisconnect", (event, id) => console.warn(`[gateway] shard ${id} disconnected (code ${event?.code})`));
client.on("shardError", (err, id) => console.warn(`[gateway] shard ${id} error: ${err?.message || err}`));
client.rest.on("rateLimited", (info) =>
  console.warn(`[rest] rate limited on ${info?.method} ${info?.route}: retry in ${info?.timeToReset}ms (global=${Boolean(info?.global)})`)
);

/**
 * Two plain HTTPS requests before logging in, so a login that hangs can be told
 * apart: the public gateway endpoint answers without a token (is Discord reachable
 * from this host at all?), and /gateway/bot with the token reports the status,
 * any rate-limit or block, and how many logins are left in the current window.
 */
async function probeDiscord() {
  /** Seconds Cloudflare has told this host to wait, from the larger of the two probes. */
  let blockedForSeconds = 0;
  const probe = async (label, url, headers) => {
    const began = Date.now();
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
      const body = await res.text();
      const interesting = ["retry-after", "x-ratelimit-global", "x-ratelimit-scope", "cf-ray", "server"]
        .map((name) => (res.headers.get(name) ? `${name}=${res.headers.get(name)}` : null))
        .filter(Boolean)
        .join(" ");
      let detail = "";
      try {
        const parsed = JSON.parse(body);
        if (parsed.session_start_limit) {
          const s = parsed.session_start_limit;
          detail = ` session_start_limit remaining=${s.remaining}/${s.total} resets_in_ms=${s.reset_after}`;
        } else if (!res.ok) {
          detail = ` body=${body.slice(0, 160)}`;
        }
      } catch {
        if (!res.ok) detail = ` body=${body.replace(/\s+/g, " ").slice(0, 160)}`;
      }
      stage(`probe ${label}: HTTP ${res.status} in ${Date.now() - began}ms ${interesting}${detail}`);
      // A 429 whose body is HTML comes from Cloudflare in front of Discord: the whole
      // host is being limited, not one route, and retrying only prolongs the wait.
      if (res.status === 429) {
        const wait = Number(res.headers.get("retry-after"));
        if (Number.isFinite(wait) && wait > blockedForSeconds) blockedForSeconds = wait;
      }
    } catch (err) {
      stage(`probe ${label}: FAILED after ${Date.now() - began}ms (${err?.name === "TimeoutError" ? "no answer within 10s" : err?.message || err})`);
    }
  };
  await probe("discord.com/api/v10/gateway", "https://discord.com/api/v10/gateway", {});
  // A Cloudflare block on the unauthenticated endpoint applies to this host;
  // making a second request with the bot token cannot help and may extend it.
  if (!(blockedForSeconds > 0)) {
    await probe("discord.com/api/v10/gateway/bot", "https://discord.com/api/v10/gateway/bot", {
      authorization: `Bot ${TOKEN}`,
    });
  }
  return blockedForSeconds;
}

/**
 * Sit out a rate limit instead of restarting into it.
 *
 * Exiting made the host restart the process every couple of minutes, and each
 * restart asked Discord twice more. Waiting in-process keeps the web port open and the logs quiet,
 * and asks again only when the block is due to end.
 */
async function waitForDiscord() {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const seconds = await probeDiscord();
    if (!(seconds > 0)) {
      discordBlockedUntil = 0;
      return;
    }
    discordBlockedUntil = Date.now() + seconds * 1000;
    stage(`Discord is rate limiting this host for ${Math.round(seconds / 60)} more minutes (until ${new Date(discordBlockedUntil).toISOString()}); waiting, not retrying`);
    // Sleep in chunks so the log shows it is alive, then ask again just after the stated end.
    const until = discordBlockedUntil + 10_000 + Math.floor(Math.random() * 20_000);
    while (Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(10 * 60_000, until - Date.now())));
      if (Date.now() < until) stage(`still waiting for Discord's rate limit (${Math.round((until - Date.now()) / 60000)} min left)`);
    }
  }
  throw new Error("Discord kept rate limiting this host; giving up so the host restarts it");
}

server.listen(PORT, () => stage(`Webhook listening on :${PORT} (finishing startup)`));

try {
  stage("connecting to MongoDB");
  await within(mongo.connect(), 30_000, "MongoDB connect");
  games = mongo.db().collection("cataloggames");
  stage("MongoDB connected");
  await waitForDiscord();
  stage("logging in to Discord");
  // discord.js narrates its own login (gateway fetch, websocket connect, identify)
  // through "debug"; until the bot is ready that is exactly what a stuck login needs.
  const narrate = (message) => {
    if (!client.isReady()) console.log(`[discord.js] ${String(message).replace(TOKEN, "[token]").slice(0, 300)}`);
  };
  client.on("debug", narrate);
  await within(client.login(TOKEN), 60_000, "Discord login");
  stage("Discord login accepted");
} catch (err) {
  console.error(`[startup] FAILED: ${err?.message || err}`);
  // Give the log line time to flush, then let the host restart with the reason on screen.
  setTimeout(() => process.exit(1), 2000);
}
