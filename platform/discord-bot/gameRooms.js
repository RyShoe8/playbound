/**
 * Which channels are game or edition rooms. Kept free of I/O so it can be tested.
 * `keepId` is the room the public PlayBound invite opens; deleting it would kill
 * that link everywhere, so it is returned as `kept`, never as a room to remove.
 */
const CATEGORY = 4;
const TEXT = 0;
const VOICE = 2;
const PROTECTED = new Set(["general", "events", "announcements", "playbound-weekly", "dedicated-server-support", "rules", "welcome"]);
const norm = (value) => String(value || "").trim().toLowerCase();
const channelName = (slug) => norm(slug).replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 90);

export function selectGameRooms({ channels, games, editions, keepId = "" }) {
  const storedIds = new Set(
    [...games.map((g) => g.communityLinks?.playboundDiscord?.channelId), ...editions.map((e) => e.playboundDiscord?.channelId)].filter(Boolean)
  );
  // openmw and re-volt are the bot's short names for Morrowind and Re-Volt RVGL.
  const roomNames = new Set([...games, ...editions].map((row) => channelName(row.slug)).concat("openmw", "re-volt"));
  const titles = new Set(games.map((g) => norm(String(g.title || "").trim().slice(0, 100))));
  // The bot gave every room it made a topic linking to its game page, which still
  // identifies rooms whose edition has since been renamed or removed.
  const isGameRoom = (c) =>
    storedIds.has(c.id) || roomNames.has(c.name) || /https?:\/\/\S+\/games\//.test(c.topic || "");
  const isBucket = (c) => /^GAME CHANNELS/i.test(c.name);
  const reserved = (name) => /^playbound|^event/i.test(name.trim());
  const namesById = new Map(channels.map(channel => [channel.id, channel.name]));
  const gameParents = new Set(channels.filter(isGameRoom).map(channel => channel.parent_id));
  const categories = channels.filter(
    (c) =>
      c.type === CATEGORY &&
      (isBucket(c) ||
        (!reserved(c.name) &&
          titles.has(norm(c.name)) &&
          gameParents.has(c.id)))
  );
  const gameCategory = new Map(categories.map((c) => [c.id, c]));

  const rooms = [];
  const voice = [];
  const leftAlone = [];
  let kept = null;
  for (const c of channels) {
    if (c.type === CATEGORY) continue;
    const parent = gameCategory.get(c.parent_id);
    const row = { id: c.id, name: c.name, category: namesById.get(c.parent_id) ?? null };
    if (c.id === keepId) kept = row;
    else if (parent && c.type === VOICE) voice.push(row);
    else if (c.type === TEXT && !PROTECTED.has(c.name) && (storedIds.has(c.id) || (parent && (isBucket(parent) || isGameRoom(c))))) rooms.push(row);
    else leftAlone.push(row);
  }
  return { rooms, voice, leftAlone, kept, categories: categories.map(({ id, name }) => ({ id, name })) };
}
