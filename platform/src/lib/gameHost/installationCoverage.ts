import { DEDICATED_ONLY_GAMES, HOSTABLE_GAMES, HOSTABLE_SLUG_ALIASES } from "./catalog";
import { PENDING_DEDICATED_GAMES, pendingEditions, pendingRuntimeEditions as runtimeEditions } from "../dedicatedHosting/pendingGames";
import { PARTY_ONLY_GAMES } from "./partyOnlyGames";
import { INSTALLATION_UPDATE_KEYS } from "./installationKeys";
import type { InstallationCoverageRow, InstallationUpdateSnapshot } from "./installationTypes";

type Gap = Pick<InstallationCoverageRow, "category" | "reason">;
const ARCHIVE: Gap = { category: "archive", reason: "Needs a verified archive handler, installation baseline and save-preserving staged update/rollback." };
const GAPS: Record<string, Gap> = {
  openspades: {category:"private-runtime", reason:"Enroll the reviewed Piqueserver tree with matching Python 3.12 libraries after an update."},
  "unreal-tournament": {category:"private-runtime", reason:"Keep the UT99 server patch and its map data together. Repin the reviewed Linux tree after upgrades."},
  "star-wars-jedi-knight-ii": { category:"private-runtime", reason:"Manual updates. Verify the JK2MV dedicated release with all four licensed Outcast packs and both client protocols before replacing the shared master." },
  "battlefield-1943-reborn": { category: "private-runtime", reason: "Review the Reborn Linux package and matching client version before upgrading. Keep licensed Xbox files private on each host." },
  "quake-ii-original": { category: "private-runtime", reason: "Manual updates: the original Quake II client protocol and licensed GOG PAK assets must remain paired with the reviewed Yamagi server. Replace the server only after a matching client join test and a rollback copy." },
  "monster-hunter-frontier": { category: "private-runtime", reason: "Pin Erupe, schema and quest data together and verify database recovery before promotion." },
  "renegade-x": { category: "private-runtime", reason: "Verify the Totem Arts manifest, Wine Mono and DirectX dependencies before promoting a new read-only server package." },
  firestorm: { category: "private-runtime", reason: "Pin and stage a new Totem Arts server release together with Wine Mono, and match it to the current client version, before promoting it." },
  "mechwarrior-living-legends": { category: "private-runtime", reason: "Party hosting uses the installed 0.20.2 runtime. Two private rooms passed concurrent queries and port reuse. Verify public routing, an isolated customer runtime and commercial permission before rentals." },
  ...Object.fromEntries(Object.keys(PARTY_ONLY_GAMES).map(slug => [slug, { category: "private-runtime", reason: "Party hosting only. Manual updates: match the client version players install, then repeat the two-room startup test before replacing the server files." } satisfies Gap])),
  "arma-3": { category: "private-runtime", reason: "Update the Linux dedicated tool 233780 with an authorized Steam account. Verify mission archives, executable permissions and the Rogly profile before promotion." },
  "arma-cold-war-assault-remastered": { category: "private-runtime", reason: "Manual updates: the licensed Remastered engine and retail assets must be updated together from the owner's GOG/Steam installation. Verify the client protocol and each selected mod before replacing the server. No anonymous retail download or automatic mod upgrade is configured." },
  "vintage-story": ARCHIVE,
  "deus-ex-goty-edition": { category: "custom-build", reason: "Needs a Wine/HX package handler that preserves the game assets and PlayBound co-op integration." },
  "sonic-robo-blast-2-kart": { category: "custom-build", reason: "Built from the official STJr/Kart-Public v1.6 source with the v1.6 Linux assets; players must run the same v1.6 release, so a new version needs a rebuild and a matching client update." },
  "goldeneye-source": { category: "private-runtime", reason: "Needs coordinated Source SDK base and GoldenEye mod updates, including private runtime refresh and retained settings." },
  "soldier-of-fortune-platinum-edition": { category: "private-runtime", reason: "The openMERC engine can be updated only with a reviewed compatibility and rollback plan; preserve each server's private licensed PAK files and writable state." },
};
const EDITIONS: InstallationCoverageRow[] = [
  { id: "openra:combined-arms", name: "OpenRA · Combined Arms", category: "edition", installationKey: "combined-arms", reason: "Separate official Combined Arms package; verify agent deployment, installation and compatibility before queueing its update." },
  { id: "openra:ra2", name: "OpenRA · Romanov's Vengeance (Red Alert 2)", category: "edition", installationKey: "romanovs-vengeance", reason: "Uses the separate Romanov's Vengeance rv engine/mod distribution." },
  { id: "openra:tiberian-dawn-hd", name: "OpenRA · Tiberian Dawn HD", category: "edition", installationKey: "tiberian-dawn-hd", reason: "Uses its own HD engine package, not the stock Tiberian Dawn engine." },
  { id: "openra:crystallized-nexus", name: "OpenRA · Crystallized Nexus", category: "edition", installationKey: "crystallized-nexus", reason: "Uses the cn package matching the catalog's pinned playtest; newer game packages require client compatibility review." },
  { id: "team-fortress-2:open-fortress", name: "Team Fortress 2 · Open Fortress", category: "edition", installationKey: "open-fortress", reason: "Uses its separate reviewed Source SDK/Open Fortress package." },
];

// Catalog entries that need a distinct hosting runtime. Keep these visible
// to operators even on nodes which have no corresponding update handler.
const awaitingRuntime: InstallationCoverageRow[] = [
  { id: "star-wars-dark-forces-remaster:co-op-edition", name: "Star Wars: Dark Forces Remaster · Co-op Edition", category: "review",
    reason: pendingEditions.get("star-wars-dark-forces-remaster:co-op-edition")! },
  { id: "arma-3:cold-war-rearmed-iii", name: "Arma 3 · Cold War Rearmed III", category: "review",
    reason: pendingEditions.get("arma-3:cold-war-rearmed-iii")! },
  { id: "minecraft:java", name: "Minecraft · Java Edition", category: "review",
    reason: "Minecraft 26.4.1 passed private startup, status, save and restore on Java 25 with a copy of a 26.4 world. Rollback used the original 26.4 backup. Earlier tests covered separate room identities and ports and recovery across agent restart. Two private workers passed allocation, exhaustion and restart checks. Production worker routing and hosting terms remain unverified. Daily discovery monitors Mojang releases for compatibility review." },
  { id: "minecraft:bedrock", name: "Minecraft · Bedrock Edition", category: "review",
    reason: "Official Bedrock Linux 1.26.70.3 passed private signaling, console player count, clean shutdown, world backup, restore and restart. Approved for private staging. Two simultaneous staging rooms used distinct UIDs and ports and independently restored and reopened their worlds. Two concurrent managed rooms retained their processes, console player counts and graceful stop after an agent restart. Verify production routing, outbound access, the player allowlist and hosting terms before customer enrollment." },
  { id: "grand-theft-auto-v:fivem", name: "Grand Theft Auto V · FiveM", category: "review",
    reason: pendingEditions.get("grand-theft-auto-v:fivem")! },
  { id: "ark-survival-ascended", name: "ARK: Survival Ascended", category: "review",
    reason: "The official Ascended Windows server started The Island in private Wine staging and initialized Steam and EOS. World recovery testing exhausted the 8100 MiB staging limit. Verify recovery with more memory, client join, customer isolation and commercial hosting authorization before rentals." },
  { id: "enshrouded", name: "Enshrouded", category: "review",
    reason: "The official Windows server depot installed and validated in private staging. The private Wine runtime reached its running state and answered a Steam query with the configured four slots. The Windows console shutdown saved world0.ksd and exited cleanly twice. The restored world matched its backup and answered a new query. Customer isolation and a matching client join still need verification." },
];

const normalize = (slug: string) => Object.hasOwn(runtimeEditions, slug) ? runtimeEditions[slug] : Object.hasOwn(HOSTABLE_SLUG_ALIASES, slug) ? HOSTABLE_SLUG_ALIASES[slug] : slug === "deus-ex" ? "deus-ex-goty-edition" : slug === "open-fortress" ? "team-fortress-2" : slug;
const title = (slug: string) => slug === "aneurism-iv" ? "ANEURISM IV" : slug.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

/** Read-only operational inventory. It never changes catalog content or eligibility. */
export function buildInstallationCoverage(snapshot: InstallationUpdateSnapshot): InstallationCoverageRow[] {
  const games = { ...HOSTABLE_GAMES, ...DEDICATED_ONLY_GAMES };
  const pending = new Map<string, typeof PENDING_DEDICATED_GAMES[number]>(PENDING_DEDICATED_GAMES.map(g => [g.gameSlug, g]));
  const slugs = new Set([...Object.keys(games), ...INSTALLATION_UPDATE_KEYS, ...(snapshot.gameSlugs || []), ...snapshot.targets.map((target) => target.key), ...pending.keys()].map(normalize));
  const keys = new Set<string>(INSTALLATION_UPDATE_KEYS);
  const editionKeys = new Set(EDITIONS.map(edition => edition.installationKey));
  return [...slugs].filter((slug) => !editionKeys.has(slug) && !awaitingRuntime.some((row) => row.id === slug)).map((slug): InstallationCoverageRow => {
    const key = slug === "deus-ex-goty-edition" ? "deus-ex" : slug === "medal-of-honor-allied-assault" ? "openmohaa" : slug;
    const target = snapshot.targets.find((entry) => entry.key === key);
    const candidate = pending.get(slug);
    const name = (Object.hasOwn(games, slug) ? games[slug].title : undefined) || target?.name || candidate?.title || title(slug);
    if (candidate && !target && !Object.hasOwn(GAPS, slug))
      return { id: slug, name, category: "review", reason: candidate.requirement };
    if (keys.has(key) && target) return { id: slug, name, category: "supported", installationKey: key, reason: target.blockedReason || (target.installed ? "Coordinated update and rollback handler available." : "Handler available; installation missing, modified or incomplete. Verify the installation before queueing an update.") };
    if (keys.has(key)) return { id: slug, name, category: "review", reason: "The current agent does not expose this update handler. Check agent deployment before queueing an update." };
    return { id: slug, name, ...(Object.hasOwn(GAPS, slug) ? GAPS[slug] : { category: "review", reason: "No reviewed update handler is declared for this recipe. Review its distribution, runtime dependencies, saves and rollback before enabling updates." }) };
  }).concat(awaitingRuntime.map(row => {
    if (row.id !== "minecraft:java") return row;
    const target = snapshot.targets.find(entry => entry.key === "minecraft-java");
    return target ? { ...row, installationKey: target.key, category: "supported" as const } : row;
  }), EDITIONS.map((edition): InstallationCoverageRow => {
    const target = snapshot.targets.find(row => row.key === edition.installationKey);
    return target ? { ...edition, category: "supported", reason: target.blockedReason || (target.installed ? "Separate matching engine/mod update and rollback handler available." : "Handler available; verify this edition's missing or modified package before updating.") }
      : { ...edition, category: "review", installationKey: undefined, reason: "The current agent does not expose this edition's separate handler. Deploy and verify its matching distribution first." };
  })).sort((left, right) => left.name.localeCompare(right.name));
}

export function withInstallationCoverage(snapshot: InstallationUpdateSnapshot) {
  return { ...snapshot, coverage: buildInstallationCoverage(snapshot) };
}
