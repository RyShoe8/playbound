/**
 * Creates the rooms of the PlayBound Discord strategy, once.
 *
 *   node setup-server.js          shows what it would do
 *   node setup-server.js apply    does it
 *
 * Not part of bot startup on purpose: a room someone deletes stays deleted. Safe
 * to run again, because rooms are found by name and existing ones are left alone.
 */
import { ChannelType, Client, GatewayIntentBits, PermissionFlagsBits } from "discord.js";

const apply = process.argv[2] === "apply";
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
await client.login(process.env.DISCORD_BOT_TOKEN);
if (!client.isReady()) await new Promise((resolve) => client.once("clientReady", resolve));

try {
  const guild = await client.guilds.fetch(process.env.DISCORD_GUILD_ID);
  const channels = await guild.channels.fetch();
  const me = await guild.members.fetchMe();
  const named = (name, ...types) => channels.find((c) => c && c.name.toLowerCase() === name && types.includes(c.type));
  const parent = named("general", ChannelType.GuildText)?.parentId || undefined;
  const readOnly = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads] },
    { id: me.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ReadMessageHistory] },
  ];
  const helpType = guild.features.includes("COMMUNITY") ? ChannelType.GuildForum : ChannelType.GuildText;
  const rooms = [
    { name: "find-players", type: ChannelType.GuildText, topic: "Open parties and people looking to play right now. Press Join to get in.", permissionOverwrites: readOnly },
    { name: "new-games", type: ChannelType.GuildText, topic: "Games as they are added to PlayBound.", permissionOverwrites: readOnly },
    { name: "help", type: helpType, topic: "Questions and bugs. Start one thread for each." },
    { name: "Lounge", type: ChannelType.GuildVoice },
  ];
  const report = {
    apply,
    community: guild.features.includes("COMMUNITY"),
    missingPermissions: Object.entries({
      ManageChannels: PermissionFlagsBits.ManageChannels, ManageMessages: PermissionFlagsBits.ManageMessages,
      ManageRoles: PermissionFlagsBits.ManageRoles, CreateEvents: PermissionFlagsBits.CreateEvents,
      ManageEvents: PermissionFlagsBits.ManageEvents, EmbedLinks: PermissionFlagsBits.EmbedLinks,
    }).filter(([, bit]) => !me.permissions.has(bit)).map(([name]) => name),
    kept: [], created: [], renamed: [], welcome: "kept",
  };
  for (const room of rooms) {
    if (named(room.name.toLowerCase(), ChannelType.GuildText, ChannelType.GuildForum, ChannelType.GuildVoice)) {
      report.kept.push(room.name);
      continue;
    }
    // The server already has one always-open voice room. Give it the new name instead of adding another.
    const lobby = room.name === "Lounge" && named("lobby", ChannelType.GuildVoice);
    if (lobby) {
      if (apply) await lobby.setName("Lounge", "PlayBound Discord strategy");
      report.renamed.push("Lobby to Lounge");
      continue;
    }
    if (apply) await guild.channels.create({ ...room, parent, reason: "PlayBound Discord strategy" });
    report.created.push(room.name);
  }

  const welcome = named("welcome", ChannelType.GuildText);
  if (!welcome) report.welcome = "no #welcome room";
  else if (![...(await welcome.messages.fetch({ limit: 50 })).values()].some((m) => m.author.id === client.user.id)) {
    if (apply) {
      await welcome.send({
        embeds: [{
          color: 0x8b5cf6, title: "Welcome to PlayBound",
          description: "Pick a game, start a party and play. PlayBound handles the installs, mods and servers.\n\nLook in #find-players to see who wants to play right now, or say hi in #general.",
        }],
        components: [{ type: 1, components: [{ type: 2, style: 5, label: "Get PlayBound", url: `${(process.env.SITE_URL || "https://playbound.club").replace(/\/$/, "")}/launcher` }] }],
      });
    }
    report.welcome = "message posted";
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  await client.destroy();
}
