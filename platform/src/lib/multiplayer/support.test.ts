import { describe, it, expect } from "vitest";
import { supportsMultiplayer, supportsOnlineMultiplayer, supportsLauncherParty, hasServerLaunchMethod, editionSupportsPartyPlay } from "./support";
import { games } from "@/lib/data/games";

it("requires a Source mod recipe and a multiplayer adapter for an external installer", () => {
  const launcherInstall = { enabled: true, kind: "external", url: "https://prefortress.com/download/" };
  const game = { slug: "pre-fortress-2", features: ["Multiplayer"], launcherInstall };
  const configured = { ...launcherInstall, fixes: { sourceSdk2013Mod: "pf2" } };
  expect(supportsLauncherParty(game)).toBe(false);
  expect(supportsLauncherParty({ ...game, launcherInstall: configured })).toBe(true);
  expect(supportsLauncherParty({ ...game, slug: "other-mod", launcherInstall: configured })).toBe(false);
  expect(supportsLauncherParty({ ...game, launcherInstall: { ...configured, url: "file:///setup" } })).toBe(false);
  expect(supportsLauncherParty({ ...game, launcherInstall: { ...configured, fixes: { sourceSdk2013Mod: "../pf2" } } })).toBe(false);
});

describe("supportsMultiplayer", () => {
  it("counts the play modes that used to be missed", () => {
    // Each of these was multiplayer to some call sites and not others before
    // the rules were consolidated.
    for (const marker of [
      "Co-op",
      "Cooperative",
      "Hotseat",
      "Hot Seat",
      "LAN support",
      "Split-Screen",
      "Split Screen",
      "splitscreen",
      "Team Play",
      "Cross-Play",
      "Dedicated Servers",
      "MMO",
      "MMORPG",
      "PvP",
      "Deathmatch",
      "Multiplayer",
      "Multi-Player",
    ]) {
      expect(supportsMultiplayer({ tags: [marker] }), `${marker} should count`).toBe(true);
    }
  });

  it("reads tags as well as features", () => {
    // Hotseat, LAN and split-screen are not in gamePayload.FEATURES at all, so
    // a features-only rule would miss exactly what this exists to catch.
    expect(supportsMultiplayer({ features: [], tags: ["Hotseat"] })).toBe(true);
    expect(supportsMultiplayer({ features: ["Co-op"], tags: [] })).toBe(true);
  });

  it("treats a server browser as multiplayer whatever the features say", () => {
    expect(supportsMultiplayer({ features: ["Singleplayer"], launchMethods: ["server"] })).toBe(true);
    expect(hasServerLaunchMethod({ launchMethods: ["server"] })).toBe(true);
    expect(hasServerLaunchMethod({ launchMethods: ["install"] })).toBe(false);
  });

  it("does not fire on words that merely contain a marker", () => {
    /*
     * The reason the markers are anchored patterns rather than substrings. A
     * bare "lan" matches all of these, and every one is a plausible tag.
     */
    for (const innocent of ["Island", "Planet", "Highlander", "Milan", "Atlantis", "Plane"]) {
      expect(supportsMultiplayer({ tags: [innocent] }), `${innocent} must not count`).toBe(false);
    }
  });

  it("says no for a singleplayer game", () => {
    expect(supportsMultiplayer({ features: ["Singleplayer"], tags: ["Story Rich", "Roguelike"] })).toBe(
      false
    );
    expect(supportsMultiplayer({})).toBe(false);
    expect(supportsMultiplayer(null)).toBe(false);
  });

  it("lets an explicit flag overrule the markers in both directions", () => {
    // How a curator says "no" about a game whose tags read as yes.
    expect(supportsMultiplayer({ multiplayer: false, tags: ["Co-op"] })).toBe(false);
    expect(supportsMultiplayer({ multiplayer: true, tags: ["Story Rich"] })).toBe(true);
  });
});

describe("supportsOnlineMultiplayer", () => {
  it("offers parties for online games without claiming couch-only play is online", () => {
    expect(supportsOnlineMultiplayer({ features: ["Multiplayer"] })).toBe(true);
    expect(supportsOnlineMultiplayer({ features: ["Dedicated Servers"] })).toBe(true);
    expect(supportsOnlineMultiplayer({ features: ["Co-op"] })).toBe(true);
    expect(supportsOnlineMultiplayer({ features: ["Couch Co-Op", "Co-op"] })).toBe(false);
    expect(supportsOnlineMultiplayer({ features: ["Hotseat"] })).toBe(false);
    expect(supportsOnlineMultiplayer({ multiplayer: false, features: ["Multiplayer"] })).toBe(false);
  });
});

describe("supportsLauncherParty", () => {
  const installable = { enabled: true, kind: "github-zip" };

  it.each(["https://store.steampowered.com/app/4656000/BOMBANANA/", "https://store.steampowered.com/app/2393770"])(
    "recognizes a Steam acquisition link as a detectable install: %s", (url) => {
      expect(supportsLauncherParty({ features: ["Multiplayer"], launcherInstall: { enabled: true, kind: "external", url } })).toBe(true);
    },
  );

  it("does not mistake an unrelated website or a disabled recipe for a Steam install", () => {
    for (const url of ["https://example.com/?next=https://store.steampowered.com/app/123", "https://store.steampowered.com.example.com/app/123", "https://store.steampowered.com/news/"]) {
      expect(supportsLauncherParty({ features: ["Multiplayer"], launcherInstall: { enabled: true, kind: "external", url } })).toBe(false);
    }
    expect(supportsLauncherParty({ features: ["Multiplayer"], launcherInstall: { enabled: false, kind: "external", url: "https://store.steampowered.com/app/123" } })).toBe(false);
  });

  it.each(["blastlane-racers", "bang-average-football", "ballisticng"])(
    "lets a located purchased copy of %s use its declared couch mode", (slug) => {
      expect(supportsLauncherParty({ slug, features: ["Couch Co-Op"], launcherInstall: { enabled: true, kind: "external", url: "https://www.gog.com/en/game/ballisticng" } })).toBe(true);
    },
  );

  it("needs multiplayer and an installable recipe", () => {
    expect(supportsLauncherParty({ tags: ["Co-op"], launcherInstall: installable })).toBe(true);
  });

  it("excludes a browser game even though it is genuinely multiplayer", () => {
    // The launcher never starts the process, so there is nothing for a party
    // to coordinate and party health for it would measure nothing.
    const browserMmo = { tags: ["MMO"], launcherInstall: { enabled: true, kind: "external" } };
    expect(supportsMultiplayer(browserMmo)).toBe(true);
    expect(supportsLauncherParty(browserMmo)).toBe(false);
  });

  it("includes owned GOG ROMs that PlayBound launches through RetroArch netplay", () => {
    for (const slug of ["baseball-stars-2", "soccer-brawl", "super-sidekicks"]) {
      const game = games.find((entry) => entry.slug === slug);
      expect(game, slug).toBeDefined();
      expect(supportsLauncherParty(game), slug).toBe(true);
    }
    expect(supportsLauncherParty({
      features: ["Multiplayer"],
      launcherInstall: { enabled: true, kind: "external", url: "goggalaxy://openGameView/123" },
    })).toBe(false);
  });

  it("allows a located GOG F.E.A.R. Platinum copy into LAN parties", () => {
    const game = {
      slug: "f-e-a-r-platinum",
      features: ["Multiplayer", "LAN Support"],
      launcherInstall: {
        enabled: true,
        kind: "external",
        url: "https://www.gog.com/en/game/fear_platinum",
        knownExePaths: ["FEAR.exe"],
      },
    };
    expect(supportsLauncherParty(game)).toBe(true);
    expect(supportsLauncherParty({ ...game, launcherInstall: { ...game.launcherInstall, knownExePaths: [] } })).toBe(false);
  });

  it("excludes a singleplayer game and a disabled recipe", () => {
    expect(supportsLauncherParty({ tags: ["Story Rich"], launcherInstall: installable })).toBe(false);
    expect(
      supportsLauncherParty({ tags: ["Co-op"], launcherInstall: { enabled: false, kind: "github-zip" } })
    ).toBe(false);
    expect(supportsLauncherParty({ tags: ["Co-op"] })).toBe(false);
  });

  it("is never broader than supportsMultiplayer", () => {
    const cases = [
      { tags: ["Co-op"], launcherInstall: installable },
      { tags: ["MMO"], launcherInstall: { enabled: true, kind: "external" } },
      { tags: ["Story Rich"], launcherInstall: installable },
      { launchMethods: ["server"], launcherInstall: installable },
      {},
    ];
    for (const c of cases) {
      if (supportsLauncherParty(c)) expect(supportsMultiplayer(c)).toBe(true);
    }
  });

  it("offers a guided lobby set up in the catalog once the client can be found", () => {
    const game = {
      slug: "catalog-only-lobby",
      features: ["Online multiplayer"],
      launcherInstall: { enabled: true, kind: "external" as const, url: "https://example.com/download" },
      integrations: {
        party: { enabled: true },
        multiplayer: { adapterType: "official" as const, client: { inGameSteps: ["Join the same server"] } },
      },
    } as Parameters<typeof supportsLauncherParty>[0] & object;
    expect(supportsLauncherParty(game)).toBe(false);
    const found = { ...game, launcherInstall: { ...game.launcherInstall!, knownExePaths: ["C:\\Games\\lobby.exe"] } };
    expect(supportsLauncherParty(found)).toBe(true);
    expect(supportsLauncherParty({ ...found, integrations: { ...found.integrations, party: { enabled: false } } })).toBe(false);
  });
});

describe("editionSupportsPartyPlay", () => {
  it("keeps networked party editions", () => {
    expect(
      editionSupportsPartyPlay({
        name: "Freedoom + Zandronum (Multiplayer & Default)",
        features: ["Multiplayer", "Co-op", "Deathmatch"],
      })
    ).toBe(true);
  });

  it("excludes SP ports that only list Deathmatch", () => {
    // GZDoom Freedoom edition: deathmatch as a mode, not PlayBound party netcode.
    expect(
      editionSupportsPartyPlay({
        name: "Freedoom + GZDoom (Singleplayer)",
        features: ["Singleplayer", "Deathmatch", "Mod Support"],
      })
    ).toBe(false);
    expect(
      editionSupportsPartyPlay({
        name: "Freedoom + DSDA-Doom (Speedrunning)",
        features: ["Singleplayer", "Demo Recording", "Speedrunning"],
      })
    ).toBe(false);
  });
});

describe("the call sites that used to disagree", () => {
  it("gives the party picker and the join check the same answer", () => {
    /*
     * PartyView filtered with the launcherInstall rule while joinCapability
     * gated with the playTogether one, so a game with a server browser and no
     * multiplayer feature was offered in the picker and then refused on join.
     * Both now resolve through this module, so one call answers for both.
     */
    const serverBrowserOnly = { features: ["Singleplayer"], tags: [], launchMethods: ["server"] };
    expect(supportsMultiplayer(serverBrowserOnly)).toBe(true);

    // And the discover filter's old substring rule said false for this one.
    const coopOnly = { features: ["Co-op"], tags: [], launchMethods: [] };
    expect(supportsMultiplayer(coopOnly)).toBe(true);
  });
});

describe("edition-driven party games", () => {
  it("allows actual HTTPS browser builds without treating store pages as games", () => {
    const game = { slug: "battle-drones", features: ["Multiplayer"], browserPlayable: true, website: "https://battledrones.io/" };
    expect(supportsLauncherParty(game)).toBe(true);
    expect(supportsLauncherParty({ ...game, features: ["Singleplayer"] })).toBe(false);
    expect(supportsLauncherParty({ ...game, browserPlayable: false })).toBe(false);
    expect(supportsLauncherParty({ ...game, website: "javascript:alert(1)" })).toBe(false);
    expect(supportsLauncherParty({ ...game, website: "https://user:pass@example.com" })).toBe(false);
    expect(supportsLauncherParty({ ...game, launcherInstall: { enabled: true, kind: "external", url: "https://battledrones.io/play" } })).toBe(true);
  });
  it("offers Resident Evil parties only when a multiplayer edition is present", () => {
    const game = { slug: "resident-evil", multiplayer: false, features: ["Singleplayer"],
      launcherInstall: { enabled: true, kind: "external", url: "https://www.gog.com/en/game/resident_evil" } };
    expect(supportsLauncherParty(game)).toBe(false);
    expect(supportsLauncherParty({ ...game, editions: [{ features: ["Singleplayer"] }] })).toBe(false);
    expect(supportsLauncherParty({ ...game, editions: [{ features: ["Multiplayer", "Co-op"] }] })).toBe(true);
  });
  it("lets Daggerfall's networked edition put the base game in a party", () => {
    const game = { slug: "daggerfall", isMultiplayer: false, features: ["Singleplayer"], editions: [{ features: ["Singleplayer"] }, { features: ["Online Multiplayer"] }] };
    expect(supportsMultiplayer(game as never)).toBe(true);
    expect(supportsOnlineMultiplayer(game as never)).toBe(true);
    expect(supportsMultiplayer({ ...game, editions: [{ features: ["Singleplayer"] }] } as never)).toBe(false);
  });
});

describe("Project Celeste", () => {
  it("is a launcher party game with official-server join steps", async () => {
    const { MULTIPLAYER_ADAPTERS } = await import("./adapters");
    const game = {
      slug: "project-celeste", isMultiplayer: true, features: [],
      launcherInstall: { enabled: true, kind: "github-installer" },
    };
    expect(supportsLauncherParty(game)).toBe(true);
    const adapter = MULTIPLAYER_ADAPTERS["project-celeste"];
    expect(adapter.adapterType).toBe("official");
    expect(adapter.client?.inGameSteps?.length).toBeGreaterThanOrEqual(2);
  });
});

it("includes dedicated games even when a stale catalog flag says singleplayer", () => {
  for (const slug of ["renegade-x", "rust", "xonotic", "unfortunate-spacemen"]) {
    const game = { slug, multiplayer: false, features: ["Singleplayer"] };
    expect(supportsMultiplayer(game), slug).toBe(true);
    expect(supportsOnlineMultiplayer(game), slug).toBe(true);
    expect(supportsLauncherParty({ ...game, launcherInstall: { enabled: true, kind: "steam" } }), slug).toBe(true);
    expect(supportsLauncherParty(game), slug).toBe(false);
  }
});

it("requires the corresponding edition for an edition-only dedicated profile", () => {
  const game = { slug: "rollercoaster-tycoon", multiplayer: false };
  expect(supportsMultiplayer(game)).toBe(false);
  expect(supportsMultiplayer({ ...game, editions: [{ slug: "openrct2" }] })).toBe(true);
});

it.each(["arcane-merchant", "supertux"])("checks reviewed routes for %s after explicit multiplayer answers", slug => {
  expect(supportsMultiplayer({slug})).toBe(true);
  expect(supportsMultiplayer({slug, multiplayer:false})).toBe(false);
  expect(supportsMultiplayer({slug, features:["Singleplayer"]})).toBe(false);
  expect(supportsMultiplayer({slug, features:["Singleplayer", "Co-op"]})).toBe(true);
});
