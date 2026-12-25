/**
 * Keeps #find-players and Discord's event calendar in step with the site.
 *
 * The site decides what may be shown (GET /api/discord/sync). This compares
 * that with what is already posted and changes only the difference. Nothing is
 * stored: a card is recognised by its link, an event by its location, so a
 * restart picks up where it left off.
 */
const COLOR = 0x8b5cf6;
/** Discord's numbers, written out so the site's tests can load this file without discord.js. */
const SCHEDULED = 1;
const GUILD_ONLY = 2;
const EXTERNAL = 3;

/** The message for one card. */
export function cardMessage(card) {
  return {
    embeds: [{
      color: COLOR,
      title: String(card.title).slice(0, 256),
      description: String(card.text).slice(0, 1000),
      ...(card.imageUrl ? { thumbnail: { url: card.imageUrl } } : {}),
    }],
    components: [{ type: 1, components: [{ type: 2, style: 5, label: card.button, url: card.url }] }],
    allowedMentions: { parse: [] },
  };
}

/** What a posted card says, or null for any other message. */
export function postedCard(message) {
  const button = message.components?.[0]?.components?.[0];
  const embed = message.embeds?.[0];
  if (!button?.url || !embed) return null;
  return { url: button.url, title: embed.title || "", text: embed.description || "", button: button.label || "" };
}

/** The smallest set of posts, edits and removals that makes the channel show `cards`. */
export function planCards(cards, posted) {
  const left = new Map();
  const remove = [];
  for (const { id, card } of posted) {
    if (!card || left.has(card.url)) remove.push(id);
    else left.set(card.url, { id, card });
  }
  const post = [];
  const edit = [];
  for (const card of cards) {
    const old = left.get(card.url);
    left.delete(card.url);
    if (!old) post.push(card);
    else if (["title", "text", "button"].some((field) => old.card[field] !== card[field])) edit.push({ id: old.id, card });
  }
  for (const { id } of left.values()) remove.push(id);
  return { post, edit, remove };
}

export async function syncCards(channel, me, cards) {
  const messages = await channel.messages.fetch({ limit: 100 });
  const mine = [...messages.values()].filter((message) => message.author.id === me)
    .map((message) => ({ id: message.id, card: postedCard({
      components: message.components.map((row) => row.toJSON()),
      embeds: message.embeds.map((embed) => embed.toJSON()),
    }) }));
  const plan = planCards(cards, mine);
  for (const id of plan.remove) await channel.messages.delete(id);
  for (const { id, card } of plan.edit) await channel.messages.edit(id, cardMessage(card));
  for (const card of plan.post) await channel.send(cardMessage(card));
  return plan;
}

// Trimmed because Discord trims what it stores, and the two are compared.
const wanted = (event) => ({
  name: String(event.title).slice(0, 100).trim(),
  description: String(event.description || "").slice(0, 1000).trim(),
  startsAt: Date.parse(event.startsAt),
  endsAt: Date.parse(event.endsAt),
  location: event.url,
});

/** Only events this bot made, still waiting to start, are ever changed or removed. */
export function planEvents(events, existing, now = Date.now()) {
  const left = new Map(existing.map((event) => [event.location, event]));
  const create = [];
  const update = [];
  for (const event of events.map(wanted)) {
    const old = left.get(event.location);
    left.delete(event.location);
    if (!old) create.push(event);
    else if (!old.active && ["name", "description", "startsAt", "endsAt"].some((field) => old[field] !== event[field])) update.push({ id: old.id, event });
  }
  // The site stops listing an event once it starts. Discord starts and ends it by itself.
  const remove = [...left.values()].filter((event) => !event.active && event.startsAt > now).map((event) => event.id);
  return { create, update, remove };
}

export async function syncEvents(guild, me, siteUrl, events) {
  const existing = [...(await guild.scheduledEvents.fetch()).values()]
    .filter((event) => event.creatorId === me && event.entityMetadata?.location?.startsWith(`${siteUrl}/events/`))
    .map((event) => ({
      id: event.id, location: event.entityMetadata.location, name: event.name, description: event.description || "",
      startsAt: event.scheduledStartTimestamp, endsAt: event.scheduledEndTimestamp,
      active: event.status !== SCHEDULED,
    }));
  const plan = planEvents(events, existing);
  const fields = (event) => ({
    name: event.name, description: event.description || undefined,
    scheduledStartTime: new Date(event.startsAt), scheduledEndTime: new Date(event.endsAt),
  });
  for (const id of plan.remove) await guild.scheduledEvents.delete(id);
  for (const { id, event } of plan.update) await guild.scheduledEvents.edit(id, { ...fields(event), description: event.description });
  for (const event of plan.create) {
    await guild.scheduledEvents.create({
      ...fields(event), privacyLevel: GUILD_ONLY,
      entityType: EXTERNAL, entityMetadata: { location: event.location },
      reason: "PlayBound event",
    });
  }
  return plan;
}
