/**
 * /play — works in any server, group chat or direct message, because people can
 * add the app to their own account. It posts a Play button: the first person to
 * press it opens the party on the site and everyone after that joins it.
 */
import { randomBytes } from "node:crypto";

const SERVER_INSTALL = 0;
const USER_INSTALL = 1;

export const playCommand = {
  name: "play",
  description: "Start a PlayBound party that anyone here can join",
  integration_types: [SERVER_INSTALL, USER_INSTALL],
  // Servers, the bot's own messages, and other direct messages and group chats.
  contexts: [0, 1, 2],
  options: [{ type: 3, name: "game", description: "What do you want to play?", required: true, autocomplete: true }],
};

const plain = (text) => String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Best matches first: exact, then starts with, then contains. */
export function findGames(games, typed, limit = 25) {
  const query = plain(typed);
  const rank = (game) => {
    const title = plain(game.title);
    if (game.slug === typed || title === query) return 0;
    if (title.startsWith(query)) return 1;
    return title.includes(query) || game.slug.replaceAll("-", " ").includes(query) ? 2 : 3;
  };
  return games.map((game) => [rank(game), game]).filter(([r]) => r < 3)
    .sort((a, b) => a[0] - b[0] || a[1].title.localeCompare(b[1].title)).slice(0, limit).map(([, game]) => game);
}

export async function suggestGames(interaction, games) {
  await interaction.respond(findGames(games, interaction.options.getFocused())
    .map((game) => ({ name: game.title.slice(0, 100), value: game.slug.slice(0, 100) })));
}

export async function runPlay(interaction, { games, db, homeGuildId, siteUrl }) {
  const typed = interaction.options.getString("game", true);
  const [game] = findGames(games, typed, 1);
  if (!game) {
    await interaction.reply({ content: "We couldn’t find that game. Start typing and pick one from the list.", flags: 64 });
    return;
  }
  const code = randomBytes(12).toString("base64url");
  await db.collection("discordplays").insertOne({
    _id: code, gameSlug: game.slug, home: interaction.guildId === homeGuildId, partyId: null, createdAt: new Date(),
  });
  await interaction.reply({
    embeds: [{ color: 0x8b5cf6, title: `Play ${game.title}`, description: "Press Play to join the party. The link works for 24 hours." }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: "Play", url: `${siteUrl}/play/${code}` }] }],
    allowedMentions: { parse: [] },
  });
}

/** Registers /play everywhere and lets people add the app to their own account. */
export async function registerPlay(rest, applicationId) {
  const app = await rest.get("/applications/@me");
  const config = app.integration_types_config || {};
  // Sent whole because Discord replaces the setting. Server installs keep what they have.
  if (!config[USER_INSTALL]) {
    await rest.patch("/applications/@me", { body: { integration_types_config: {
      ...config,
      [USER_INSTALL]: { oauth2_install_params: { scopes: ["applications.commands"], permissions: "0" } },
    } } });
  }
  await rest.post(`/applications/${applicationId}/commands`, { body: playCommand });
}
