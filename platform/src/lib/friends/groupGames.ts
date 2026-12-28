import { baseInstalledFrom, editionNeedsBase, externalPrerequisite } from "@/lib/editionInstalled";
import { isAlternateEdition } from "@/lib/editionTypes";
import { listDiscoverableGames } from "@/lib/access/discover";
import { gameAccessTiers, tierFor } from "@/lib/access/tiers";
import { partyOwned, exclusiveLibrary } from "@/lib/multiPass/access";
import { membership } from "@/lib/multiPass/store";
import { canShowParty } from "@/lib/multiPass/partyAccess";
import Friend from "@/lib/models/Friend";
import User from "@/lib/models/User";
import LibraryEntry from "@/lib/models/LibraryEntry";
import PlayAvailability from "@/lib/models/PlayAvailability";
import { catalogParty, isPublicPartyEdition } from "@/lib/multiplayer/catalogParty";
import { partyEditionsForGames } from "@/lib/multiplayer/partyEditions.server";
import { editionSupportsPartyPlay } from "@/lib/multiplayer/support";
import { requiredPartyEditionSlug } from "@/lib/playTogether/partyEdition";
import { commonEditions } from "./commonEdition";
import { acceptsGame, defaultPlayPreferences, playPreferencesSchema } from "./playPreferences";
import type { LibraryEditionRow } from "@/lib/library/installedEditions";

// Only aggregate common builds leave this endpoint. No peer device, store,
// ownership, preference or presence data is returned to the caller.
export async function groupGames(actor: string, friends: string[]) {
  const ids = [actor, ...friends];
  if (new Set(ids).size !== ids.length) return null;
  const [links, visible, blocked] = await Promise.all([
    Friend.find({
      status: "accepted",
      $or: [
        { requesterId: actor, recipientId: { $in: friends } },
        { recipientId: actor, requesterId: { $in: friends } },
      ],
    })
      .select("requesterId recipientId")
      .lean(),
    User.countDocuments({
      _id: { $in: friends },
      disabled: { $ne: true },
      "preferences.appearOffline": { $ne: true },
      "preferences.hideActivityFromFriends": { $ne: true },
      "preferences.allowPlayInvites": { $ne: false },
    }),
    Friend.exists({ status: "blocked", requesterId: { $in: ids }, recipientId: { $in: ids } }),
  ]);
  const accepted = new Set(links.flatMap((f) => [String(f.requesterId), String(f.recipientId)]));
  if (blocked || visible !== friends.length || friends.some((id) => !accepted.has(id))) return null;
  const [installs, records] = await Promise.all([
    LibraryEntry.find({ userId: { $in: ids }, installed: true, platform: { $in: ["desktop", null] } })
      .select("gameSlug userId installed editionSlug installedEditions")
      .lean<(LibraryEditionRow & { userId: unknown; gameSlug: string })[]>(),
    PlayAvailability.find({ userId: { $in: ids } })
      .select("preferences")
      .lean(),
  ]);
  const library = new Map<string, Map<string, LibraryEditionRow>>();
  for (const row of installs) {
    const entries = library.get(row.gameSlug) || new Map<string, LibraryEditionRow>();
    entries.set(String(row.userId), row);
    library.set(row.gameSlug, entries);
  }
  if (![...library.values()].some((entries) => entries.size === ids.length)) return [];
  const preferences = records.map(
    (r) => playPreferencesSchema.safeParse(r.preferences).data || defaultPlayPreferences,
  );
  const games = (await listDiscoverableGames()).filter(
    (g) =>
      library.get(g.slug)?.size === ids.length &&
      (!g.maxPlayers || g.maxPlayers >= ids.length) &&
      preferences.every((p) =>
        acceptsGame(p, { slug: g.slug, genres: g.genres || [], title: g.title, free: false }),
      ),
  );
  if (!games.length) return [];
  const [editions, tiers, rights] = await Promise.all([
    partyEditionsForGames(games),
    gameAccessTiers(),
    Promise.all(
      ids.map(async (id) => {
        const [owned, pass] = await Promise.all([partyOwned(id), membership(id)]);
        return { owned, games: await exclusiveLibrary(id, pass.active) };
      }),
    ),
  ]);
  return games
    .flatMap((game) => {
      const tier = tierFor(tiers, game.slug);
      if (!rights.every((r) => canShowParty(game, tier, false, r))) return [];
      const publicEditions = (editions.get(game.slug) || []).filter(isPublicPartyEdition);
      const originals = publicEditions.filter((edition) => !isAlternateEdition(edition));
      const rows = ids.map((id) => library.get(game.slug)!.get(id)!);
      const builds = commonEditions(rows, requiredPartyEditionSlug(game.slug));
      // Multiplayer support may be declared on just one edition. An unrelated
      // build must neither qualify nor disqualify the one everyone installed.
      const build = builds.find((key) => {
        const original = key === "official";
        const edition = original ? originals[0] : publicEditions.find((e) => e.slug === key);
        if (!original && (!edition || !editionSupportsPartyPlay(edition))) return false;
        const party = catalogParty(game, original ? originals : [edition!]);
        if (!party.launchable || party.state === "couch") return false;
        if (!edition) return true;
        const prerequisite = externalPrerequisite(edition);
        if (prerequisite && !rights.every((r) => r.owned.includes(prerequisite))) return false;
        return (
          !editionNeedsBase(edition) ||
          rows.every((row) => baseInstalledFrom(row, ["official", "default", "base"]))
        );
      });
      if (!build) return [];
      const edition = build === "official" ? originals[0] : publicEditions.find((e) => e.slug === build);
      return [
        {
          slug: game.slug,
          title: game.title,
          editionSlug: build === "official" ? undefined : build,
          edition: edition?.name || "Official",
          cover: edition?.branding?.heroImage || game.coverImage || null,
        },
      ];
    })
    .sort((a, b) => a.title.localeCompare(b.title));
}
