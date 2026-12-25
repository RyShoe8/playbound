/**
 * The "Play together" panel on a game page: what PlayBound actually offers for
 * playing this game with other people, from the same wiring the status grid
 * reads (catalog integrations first, then the code registries). Nothing here
 * is a hand-written claim.
 */
import type { GameEnhancement } from "../launcherEnhancements";
import type { RegistryLookups } from "./status";

export type PlayTogetherItem = { key: string; title: string; detail: string };

export function playTogetherItems(slug: string, reg: RegistryLookups, opts: { maxPlayers?: number | null; partyLaunchable?: boolean } = {}): PlayTogetherItem[] {
  const items: PlayTogetherItem[] = [];
  const adapter = reg.adapter(slug);
  const players = opts.maxPlayers && opts.maxPlayers > 1 ? ` for up to ${opts.maxPlayers} players` : "";
  if (adapter.registered) {
    switch (adapter.adapterType) {
      case "playbound-native":
      case "direct-ip":
        items.push({ key: "connect", title: "Host or join with friends", detail: `PlayBound Connect links your games${players}, with no port forwarding.` });
        break;
      case "virtual-lan":
        items.push({ key: "lan", title: "LAN play over the internet", detail: `Connect puts everyone on one virtual LAN, so the game's LAN mode works online${players}.` });
        break;
      case "managed-server":
        items.push({ key: "managed", title: "Play on a server", detail: `Join a running server or start one${players}.` });
        break;
      case "official":
        items.push({ key: "official", title: "Official servers", detail: "Multiplayer runs on the game's own servers; PlayBound gets you installed and in." });
        break;
    }
  }
  if (opts.partyLaunchable ?? (adapter.registered && adapter.adapterType !== "official" && reg.inPartyList(slug))) {
    items.push({ key: "party", title: "Start a Party", detail: "Invite friends, everyone gets the same version and mods, and you launch together." });
  }
  if (reg.canUseCouch(slug)) {
    items.push({ key: "couch", title: "Couch play, online", detail: "Local and hotseat modes stream to friends through Connect, so they can join from their own PC." });
  }
  const server = reg.dedicatedServer(slug);
  if (server && !reg.pendingDedicated(slug)) {
    items.push({
      key: "server",
      title: "PlayBound-hosted server",
      detail: reg.savedWorlds(slug) ? "Run a PlayBound server that keeps your world between sessions." : "Run a PlayBound dedicated server your group can join any time.",
    });
  }
  if (reg.hasPlayerCounter(slug)) {
    items.push({ key: "players", title: "Live player counts", detail: "See how many people are playing right now before you jump in." });
  }
  return items;
}

/** Keep launcher details next to the matching play mode. Edition and platform
 * exceptions stay with the qualified enhancements. */
export function combinePlayDetails(items: PlayTogetherItem[], enhancements: GameEnhancement[], maxPlayers?: number | null) {
  const modes = items.map(item => ({ ...item }));
  const remaining = enhancements.filter(item => {
    if (item.editions?.length || item.platforms?.length) return true;
    const target = modes.find(mode =>
      (item.key === "party" && mode.key === "party") ||
      (item.key === "dedicated_servers" && mode.key === "managed") ||
      (item.key === "multiplayer_connect" && (mode.key === "connect" || mode.key === "lan"))
    );
    if (!target) return true;
    if (item.key === "party") {
      target.detail = "Everyone gets the same version and mods. " + item.detail;
    } else if (item.key === "multiplayer_connect") {
      target.detail = item.detail;
      if (maxPlayers && maxPlayers > 1) target.detail += ` Up to ${maxPlayers} players.`;
    } else {
      target.detail += " " + item.detail;
    }
    return false;
  });
  return { items: modes, enhancements: remaining };
}
