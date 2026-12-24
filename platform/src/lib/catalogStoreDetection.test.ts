import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/db", () => ({ default: vi.fn() }));
import { toGame } from "./catalog";
import { checkInstallPlatforms } from "./integrations/installPlatforms";

const recipe = { kind: "external", enabled: true, url: "https://www.gog.com/", knownExePaths: [] };
const read = (slug: string, overrides = {}) =>
  toGame({ slug, title: slug, launcherInstall: { ...recipe, ...overrides } }).launcherInstall;

describe("store detection on external catalog records", () => {
  it("routes only the known Unknown Horizons installer through Wine and retains stored fixes", () => {
    const url = "https://github.com/unknown-horizons/unknown-horizons/releases/download/2019.1/Unknown-Horizons-2019.1.214-Setup-VC15-x86.exe";
    const settings = {kind:"direct-installer",url,fixes:{ configs:[{writer:"unknown-horizons-display"}] }};
    const launcherInstall = read("unknown-horizons", settings);
    expect(launcherInstall?.urlMac).toBe(url);
    const prefix = "%COMPAT_PREFIXES%/unknown-horizons/drive_c/Unknown-Horizons/unknown-horizons/run_uh.bat";
    expect(launcherInstall?.knownExePaths).toContain(prefix);
    const custom = read("unknown-horizons", {...settings, urlMac:url, knownExePaths:["custom",prefix],
      fixes:{ compatibility:{ linux:{ preferredRunners:["wine"] } } } });
    expect(custom?.knownExePaths).toEqual(["custom",prefix]);
    expect(custom?.fixes?.compatibility).toMatchObject({
      linux:{preferredRunners:["wine"]}, darwin:{preferredRunners:["crossover","wine"]},
    });
    const all = { preferredRunners:["wine"] };
    expect(read("unknown-horizons", {...settings,fixes:{compatibility:all}})?.fixes?.compatibility).toEqual(all);
    expect(launcherInstall?.fixes?.configs).toEqual(settings.fixes.configs);
    const route = checkInstallPlatforms({platforms:["macOS"],launcherInstall})[0];
    expect(route.detail).toContain("crossover / wine");
    expect(read("unknown-horizons", {...settings,url:"https://example.org/other.exe"})?.urlMac).toBeFalsy();
    expect(read("unknown-horizons", {...settings,urlMac:"https://example.org/native.dmg"})?.urlMac).toBe("https://example.org/native.dmg");
  });
  it("routes StarCraft on Linux without changing custom destinations or other titles", () => {
    const url = "https://download.battle.net/en-us/desktop";
    const launcherInstall = read("starcraft", {url});
    expect(launcherInstall).toMatchObject({url, urlLinux:"https://lutris.net/games/starcraft/"});
    expect(read("starcraft", {url, urlLinux:"https://example.org/custom"})?.urlLinux).toBe("https://example.org/custom");
    expect(read("starcraft")?.urlLinux).toBeFalsy();
    const check = (slug:string) => checkInstallPlatforms({slug, platforms:["linux"],launcherInstall})[0];
    expect(check("starcraft").detail).toContain("Lutris");
    expect(check("starcraft-ii").status).toBe("todo");
  });
  it("recognizes the separate NORCO Act One app and the Epic title without altering custom destinations", () => {
    const url = "https://www.gog.com/en/game/norco_act_one";
    expect(read("norco-act-one", { url })).toMatchObject({
      knownExePaths: expect.arrayContaining(["/Applications/NORCO Act One.app"]), registryTitles: ["NORCO Act One"],
    });
    expect(read("norco-act-one", { url: "https://www.gog.com/en/game/norco" })?.knownExePaths).toEqual([]);
    expect(read("hand-to-hand-wizardry", { url: "https://store.epicgames.com/p/hand-to-hand-wizardry-33dd53" })?.registryTitles).toEqual(["Hand To Hand Wizardry"]);
  });
  it("keeps the Marble Blast community handoff and recognizes both Gold executable names", () => {
    const url = "https://marbleblast.com/";
    expect(read("marble-blast", { url, knownExePaths: ["custom.exe"] })).toMatchObject({
      kind: "external", url, knownExePaths: ["custom.exe", "MarbleBlast.exe", "MarbleBlastGold.exe"],
    });
  });
  it("installs Roblox for the exact Volleyball Legends listing and preserves custom paths", () => {
    const url = "https://www.roblox.com/games/73956553001240/Volleyball-Legends";
    expect(read("volleyball-legends", { url })).toMatchObject({
      kind: "direct-installer", url: "https://setup.rbxcdn.com/RobloxPlayerInstaller.exe",
      exeHint: "RobloxPlayerBeta",
    });
    expect(read("volleyball-legends", { url, exeHint: "custom.exe" })?.kind).toBe("external");
    expect(read("volleyball-legends", { url: url + "-other" })?.kind).toBe("external");
  });
  it.each([
    ["thief-gold", "THIEF.EXE"],
    ["star-wars-knights-of-the-old-republic", "swkotor.exe"],
    ["star-wars-knights-of-the-old-republic-ii-the-sith-lords", "swkotor2.exe"],
  ])("recovers %s executable hints without changing the store", (slug, name) => {
    expect(read(slug)).toMatchObject({ url: recipe.url, knownExePaths: [name] });
    expect(read(slug, { knownExePaths: ["custom.exe"] })?.knownExePaths).toEqual(["custom.exe"]);
  });
  it.each([["ballisticng", "473770"], ["barotrauma", "602960"], ["factorio", "427520"], ["necesse", "1169040"]])(
    "adds the %s client manifest without changing the destination", (slug, steamAppId) => {
      expect(read(slug)).toMatchObject({ steamAppId, url: recipe.url });
      expect(read(slug, { steamAppId: "77" })?.steamAppId).toBe("77");
    });
  it.each(["all-walls-must-fall","core-keeper","defilade","descent","dont-starve-together","dr-langeskov-the-tiger-and-the-terribly-cursed-emerald-a-whirlwind-heist","fountains","loria","lovers-in-a-dangerous-spacetime","monday-night-combat","party-jousting","relic-hunters-zero-remix","starbound","stardew-valley","sudden-strike-2-gold","terraria","terror-of-hemasaurus","the-forgotten-city","ultimate-chicken-horse","umamusume-pretty-derby","verde-station","x-com-ufo-defense"])("provides a client manifest for %s", slug => {
    const game = toGame({ slug, title: slug, platforms: ["Windows"], launchMethods: ["install"] });
    expect(game.launcherInstall?.steamAppId).toMatch(/^\d+$/);
    if (slug === "relic-hunters-zero-remix" || slug === "lovers-in-a-dangerous-spacetime") {
      expect(game.launcherInstall?.url).toMatch(/gog/);
      expect(game.launcherInstall?.knownExePaths?.length).toBeGreaterThan(0);
      return;
    }
    expect(game.launcherInstall?.url).toContain("/app/" + game.launcherInstall?.steamAppId + "/");
  });
  it("respects platform boundaries, disabled installs and conflicting IDs", () => {
    const doc = { slug: "party-jousting", title: "Party Jousting", platforms: ["Windows"] };
    expect(toGame({ ...doc, platforms: ["macOS"] }).launcherInstall?.steamAppId).toBeFalsy();
    expect(toGame({ ...doc, steamAppId: "123" }).launcherInstall?.steamAppId).toBeFalsy();
    expect(toGame({ ...doc, launcherInstall: { enabled: false } }).launcherInstall?.enabled).toBeFalsy();
    expect(toGame({ ...doc, launchMethods: ["browser"] }).launcherInstall?.steamAppId).toBeFalsy();
  });
  it("keeps GOG purchase pages while detecting the Steam alternative", () => {
    const website = "https://www.gog.com/en/game/xcom_ufo_defense";
    expect(toGame({ slug: "x-com-ufo-defense", title: "X-COM", platforms: ["Windows"], website }).launcherInstall)
      .toMatchObject({ url: website, steamAppId: "7760" });
  });
  it.each(["cube-2-sauerbraten", "glest-and-glest-advanced-engine", "megaglest"])(
    "repairs only placeholder URLs for %s", slug => {
      const repaired = read(slug, { url: "https://example.com" });
      expect(repaired?.kind).toBe("direct-installer");
      expect(repaired?.fileName).toMatch(/\.exe$/);
      expect(read(slug)?.url).toBe(recipe.url);
    });
  it("limits SWOS detection to the purchased GOG game", () => {
    const url = "https://www.gog.com/en/game/sensible_world_of_soccer_9697";
    const swos = read("sensible-world-of-soccer", { url, knownExePaths: ["custom.exe"] });
    expect(swos?.url).toBe(url);
    expect(swos?.knownExePaths).toContain("custom.exe");
    expect(swos?.knownExePaths).toContain("C:\\GOG Games\\Sensible World of Soccer 96-97\\DOSBOX\\DOSBox.exe");
    expect(swos?.knownExePaths).not.toContain("DOSBox.exe");
    expect(read("sensible-world-of-soccer")?.knownExePaths).toEqual([]);
  });
  it("recognizes the original Diablo client and preserves custom paths", () => {
    expect(read("diablo-hellfire", { knownExePaths: ["custom.exe"] })).toMatchObject({
      url: recipe.url, knownExePaths: ["custom.exe", "Diablo.exe"]
    });
  });
  it("adds platform hints without dropping user-defined paths", () => {
    expect(read("vintage-story", { knownExePaths: ["custom.exe"] })?.knownExePaths)
      .toEqual(expect.arrayContaining(["custom.exe", "/Applications/Vintagestory.app", "~/.local/share/vintagestory/Vintagestory"]));
  });
  it("never borrows a PC app ID for mobile", () => {
    expect(read("warframe-mobile")?.steamAppId).toBeFalsy();
  });
});

it("preserves manual paths alongside publisher-specific app locations", () => {
  expect(read("starcraft", { knownExePaths: ["StarCraft.exe"] })?.knownExePaths)
    .toEqual(["StarCraft.exe", "/Applications/StarCraft/x86_64/StarCraft.app"]);
  expect(read("bfme-arena")?.knownExePaths)
    .toContain("%APPDATA%\\BFME Competetive Arena\\BfmeFoundationProject_OnlineArena.exe");
});

it("sends exact game clients independently of installer and store hints", async () => {
  const { toLauncherCatalogEntry } = await import("./launcherInstall");
  const entry = (slug: string) => toLauncherCatalogEntry({
    slug, title: slug, tagline: slug, sizeMB: 0, art: { from: "#000", to: "#fff" },
    launcherInstall: { ...recipe, kind: "external", exeHint: "setup.exe" }
  });
  expect(entry("battlefield-1942-anthology")?.gameplayClients).toEqual(["BF1942.exe"]);
  expect(entry("unknown")?.gameplayClients).toBeUndefined();
  const last = (url: string) => toLauncherCatalogEntry({
    slug: "last-resort", title: "Last Resort", tagline: "", sizeMB: 10, art: {from:"#000",to:"#fff"},
    launcherInstall: {kind:"external", enabled:true, url},
  });
  expect(last("https://www.gog.com/en/game/last_resort").gogPresenceId).toBe("2012333384");
  expect(last("https://www.gog.com/en/game/other").gogPresenceId).toBeUndefined();
});
