import review from "../../../game-host/communityBots.json";

const fill = new Map(Object.entries(review.fill));
const mode = new Map(Object.entries(review.mode));
const none = new Set(review.none);

export function serverBots(recipe: string) {
  const detail = fill.get(recipe);
  if (detail) return { kind: "fill", detail } as const;
  const limited = mode.get(recipe);
  if (limited) return { kind: "mode", detail: limited } as const;
  if (none.has(recipe)) return { kind: "none", detail: "No automatic player bots in this server recipe." } as const;

  // https://steamcommunity.com/app/489940/discussions/0/3432326055086314919/
  if (recipe === "battalion-legacy") {
    return { kind: "review", detail: "Start with NumBots=0 and FillEmptySlotsWithBots=False. Restart with fill enabled and compare both team rosters against MaxPlayersPerTeam. Verify a human replaces a bot and the team refills after they leave. A console acknowledgement alone can be misleading." } as const;
  }
  // https://store.steampowered.com/app/1527890/Dysterra/
  if (recipe === "dysterra") {
    return { kind: "review", detail: "On the Windows server, record occupancy before and after a player enters a robot or mercenary encounter. Check whether the server can put AI in a vacant player slot and return it to a joining human. Exclude enemies from player counts." } as const;
  }
  // https://steamcommunity.com/app/655780/allnews/
  if (recipe === "project-5-sightseer") {
    return { kind: "review", detail: "Check P5SServer for an AI player option. Compare the roster before and after visiting an NPC outpost. Verify that an arriving human can take an AI player’s slot. NPC outposts alone do not count." } as const;
  }
  // https://steamcommunity.com/games/dystopia/announcements?l=english
  if (recipe === "dystopia") {
    return { kind: "review", detail: "On dys_detonate, check bot_quota and bot_status with a human connected. Verify the reserved human slot, then rotate to a map outside bot_allowed_maps and confirm the bots leave. Check empty-server behavior separately." } as const;
  }
  // https://github.com/AgitationSkeleton/prefortress2-nextbot
  if (recipe === "pre-fortress-2") {
    return { kind: "review", detail: "Check the stock PF2 server first. A puppet in a player slot does not prove it can play. Test the optional NextBot plugin separately for flag captures, human joins and accurate player counts." } as const;
  }
  if (recipe === "pirates-vikings-and-knights-ii") {
    return { kind: "review", detail: "Test bot_quota on the dedicated build. Check the Pirates, Vikings and Knights separately as players join and leave. Compare the visible player count with the connected humans." } as const;
  }

  // https://www.cs2d.com/help.php?cmd=bot_autofill
  if (recipe === "cs2d") {
    return { kind: "review", detail: "Fixed bot counts passed on de_dust2 with 6 and 10 slots. Native bot_autofill ignores bot_count and bot_keepfreeslots is an on/off switch. Test a human joining and leaving before enabling automatic fill." } as const;
  }
  // https://wiki.soldat.pl/index.php/In-game_Commands
  if (recipe === "soldat") {
    return { kind: "review", detail: "Fixed team bots passed with 6 and 10 slots. REFRESHX now counts them separately from humans. Check that joining players can replace bots and that the team refills when they leave." } as const;
  }
  if (recipe === "broke-protocol") {
    return { kind: "review", detail: "Compare the connected player count with and without city NPCs. Verify a supported mode can replace an AI player with a joining human before offering slot fill." } as const;
  }
  if (recipe === "nova-life-amboise") {
    return { kind: "review", detail: "Check the stock role-play server for AI that occupies and releases a player connection. Exclude shop NPCs and third-party plugins from the test." } as const;
  }

  // iortcw MP/code/game/g_bot.c checks minimum players per team.
  if (recipe === "return-to-castle-wolfenstein") {
    return { kind: "review", detail: "Test bot_enable and bot_minplayers on a map with navigation data. Check both teams, a human taking a bot slot and human-only counts." } as const;
  }
  if (recipe === "no-love-lost") {
    return { kind: "review", detail: "Check whether Steam tool 2833050 can fill crew seats with bots. Compare the Steam player count before and after a human joins a raid. Wildlife should never count toward occupied seats." } as const;
  }
  // OpenJK exposes bot_minplayers in codemp/game/g_bot.c. This is a
  // pending runtime, so do not advertise the fill switch before a live test.
  if (recipe === "star-wars-jedi-knight-jedi-academy") {
    return { kind: "review", detail: "OpenJK supports bot_minplayers. Test a bot-enabled map, duel exclusion and human-only counts with licensed Jedi Academy assets." } as const;
  }
  if (recipe === "s-t-a-l-k-e-r-call-of-pripyat" || recipe === "s-t-a-l-k-e-r-shadow-of-chernobyl") {
    return { kind: "review", detail: "Check the original multiplayer server for this exact patch. Single-player NPCs and third-party bot mods do not establish automatic slot fill." } as const;
  }
  return { kind: "review", detail: "Check native bot fill, supported modes and human player counts." } as const;
}
