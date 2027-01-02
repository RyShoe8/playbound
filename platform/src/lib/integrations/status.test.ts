import audit from "../events/campaignAudit.json";
import { toEdition } from "../editions";
import { describe, expect, it } from "vitest";
import type { Edition } from "@/lib/editionTypes";
import type { Game } from "@/lib/data/types";
import { computeGameIntegrations, type RegistryLookups } from "./status";
import { withSaveDefaults } from "../catalogSaveDefaults";
import { withInputGuide } from "../controls/inputGuides";
import { launcherEditionControls } from "../controls/editionGuide";
import { getMultiplayerAdapter } from "../multiplayer/adapters";

const none: RegistryLookups = {
  adapter: () => ({ registered: false, adapterType: "official" }),
  inPartyList: () => false,
  canUseCouch: () => false,
  dedicatedServer: () => null,
  pendingDedicated: () => null,
  savedWorlds: () => false,
  hasPlayerCounter: () => false,
};

function game(over: Partial<Game> = {}): Game {
  return {
    slug: "demo",
    title: "Demo",
    tagline: "A demo",
    description: "Demo game",
    developerSlug: "dev",
    genres: ["Action"],
    tags: [],
    license: "Freeware",
    releaseYear: 2020,
    sizeMB: 100,
    platforms: ["Windows"],
    features: ["Singleplayer"],
    launchMethods: ["install"],
    browserPlayable: false,
    steamDeck: false,
    website: "https://example.com",
    gameOfWeek: false,
    hiddenGem: false,
    art: {} as Game["art"],
    systemRequirements: { min: "", recommended: "" },
    launcherInstall: { enabled: true, kind: "direct-zip", url: "https://x/win.zip" },
    ...over,
  } as Game;
}

describe("computeGameIntegrations", () => {
  it.each([
    ["samurai-shodown-iv-amakusas-revenge", "samurai_shodown_iv_amakusas_revenge", "samsho4"],
    ["the-last-blade-2", "the_last_blade_2", "lastbld2"],
  ])("limits %s backups to explicit Windows arcade selection", (slug, page, driver) => {
    const launcherInstall = { enabled: true, kind: "external" as const, url: "https://www.gog.com/en/game/" + page };
    const check = (over: Partial<Game> = {}, editions: Edition[] = []) =>
      computeGameIntegrations({ game: game({ slug, launcherInstall, ...over }), editions, modCount: 0 }, none).systems.cloudSaves;
    expect(check()).toMatchObject({ status: "live", source: "Managed RetroArch / Locate" });
    expect(check().detail).toContain(driver + ".zip");
    expect(check().detail).toContain("Native GOG save and in-game loading unverified");
    for (const override of [
      { platforms: ["Linux"] }, { launcherInstall: undefined },
      { launcherInstall: { ...launcherInstall, enabled: false } },
      { launcherInstall: { ...launcherInstall, url: "https://example.org/other" } },
      { launcherInstall: { ...launcherInstall, fixes: { saves: false as const } } },
    ]) expect(check(override).status).not.toBe("live");
    expect(check({}, [{ slug: "alternate", name: "Another client", status: "active" } as Edition]).status).not.toBe("live");
  });

  it("shows tracked VR controls without claiming conventional gamepad support", () => {
    const g = withInputGuide(game({slug:"snapshot-vr", hasControllerSupport:false}));
    const check = computeGameIntegrations({ game:g, editions:[], modCount:0 }, none);
    expect(check.systems.controls).toMatchObject({status:"live",detail:expect.stringContaining("vr")});
    expect(g.hasControllerSupport).toBe(false);
    expect(g.controls?.schemes.map(s => s.scheme)).toEqual(["vr"]);
    expect(g.controls?.schemes[0].bindings.some(b => b.action.includes("Vault"))).toBe(true);
    const disabled = game({slug:"snapshot-vr",controls:{schemes:[{scheme:"vr", supported:false, bindings:[]}]}});
    expect(withInputGuide(disabled)).toBe(disabled);
  });
  it("counts 1942 scores only for the reviewed disk", () => {
    const check = (uploadId: string) => {
      const launcherInstall = withSaveDefaults("1942", {enabled:true, kind:"itch-zip",
        url:"https://retrodnagames.itch.io/amiga-1942", uploadId, versionLabel:"1.0.4", fileName:"1942_release_v1.0.4.adf"});
      const g = game({slug:"1942", launcherInstall, platforms:["Windows","macOS","Linux"]});
      return computeGameIntegrations({game:g, editions:[], modCount:0},none).systems.cloudSaves;
    };
    expect(check("20487995")).toMatchObject({status:"live", detail:expect.stringContaining("high scores only")});
    expect(check("20487994").status).toBe("todo");
  });
  it("explains disabled parties without treating them as operational", () => {
    const g = { ...game({slug:"dune-2000"}), integrations: {
      party:{enabled:false}, multiplayer:{adapterType:"official" as const, notes:"Use separate lobbies."},
    }};
    const r = computeGameIntegrations({ game:g, editions:[], modCount:0 }, none);
    expect(r.systems.party).toMatchObject({status:"blocked",detail:expect.stringContaining("separate lobbies")});
  });

  it.each(["caesar-iv","cossacks-anthology","pixreveal","world-of-sea-battle","steel-legions","eden-daoc-net-fight-for-your-realm","grand-prix-racing-online-a-free-online-f1-manager-game","tribes-games","super-nova-strike","mekorama","top-eleven-be-a-football-manager"])("shows input guidance for %s without inventing pad support", slug => {
    const touch = ["super-nova-strike","mekorama","top-eleven-be-a-football-manager"].includes(slug);
    const g = withInputGuide(game({slug,controls:{schemes:[{
      scheme:touch?"touch":"keyboard",supported:true,bindings:[{action:"Select",input:touch?"Tap":"Click"}],
    }],unlistedControllerSource:"https://store.test/game"}}));
    const r = computeGameIntegrations({game:g,editions:[],modCount:0},none);
    expect(g.hasControllerSupport).toBeUndefined();
    expect(r.systems.controls).toMatchObject({status:"live",detail:expect.stringContaining(touch?"touch":"manual")});
  });
  it("reviews online, dedicated, edition and direct IP games without inferring results from player counts", () => {
    const check = (features: string[], reg = none, editions: Edition[] = []) =>
      computeGameIntegrations({ game: game({ features }), editions, modCount: 0 }, reg).systems.campaigns;
    expect(check(["Online multiplayer"], { ...none, hasPlayerCounter: () => true })).toMatchObject({ status: "todo", detail: expect.stringContaining("Online") });
    expect(check([], { ...none, adapter: () => ({ registered: true, adapterType: "direct-ip" }) }).detail).toContain("Direct IP");
    expect(check(["Dedicated server"]).detail).toContain("Dedicated");
    const edition = { slug: "net", gameSlug: "demo", tags: ["Online co-op"] } as Edition;
    expect(check([], none, [edition]).status).toBe("todo");
    expect(check([], none, [{ ...edition, status: "archived" }]).status).toBe("na");
    expect(check(["Split-screen multiplayer"], { ...none, canUseCouch: () => true }).status).toBe("na");
  });

  it.each(["old-school-rally", "super-woden-rally-edge"])("keeps %s race results open without inventing a network lobby", slug => {
    const local = { ...game({ slug, features: ["Split-screen multiplayer"] }),
      integrations: { originalMultiplayer: "local" as const, couch: { mode: "local" as const } } };
    const reg = { ...none, canUseCouch: () => true, adapter: () => ({ registered: true, adapterType: "official" as const }) };
    const check = (editions: Edition[]) => computeGameIntegrations({game: local, editions, modCount: 0}, reg).systems.campaigns;
    expect(check([])).toMatchObject({ status: "todo", detail: expect.stringContaining("Shared screen") });
    expect(check([]).detail).not.toContain("Online");
    expect(check([{ gameSlug: slug, slug: "net", tags: ["Online co-op"] } as Edition]).detail).toContain("Online");
  });
  it.each([
    ["hoop-land", "steam://run/2453660"],
    ["old-school-rally", "https://store.steampowered.com/app/2824660/Old_School_Rally/"],
    ["super-woden-rally-edge", "https://store.steampowered.com/app/3218630/Super_Woden_Rally_Edge/"],
    ["openseek", "https://mirror.playbound.club/launcher-packages/games/openseek/1792139330283-openseek-shareware-2654965-win64.zip"],
  ])("scopes the %s shared-input finding to the reviewed release and route", (slug, url) => {
    const local = { ...game({ slug, features: ["Split-screen multiplayer"],
      launcherInstall: { enabled: true, kind: url.endsWith(".zip") ? "direct-zip" : "external", url } }),
      integrations: { originalMultiplayer: "local" as const, couch: { mode: "local" as const } } };
    const reg = { ...none, canUseCouch: () => true, adapter: () => ({ registered: true, adapterType: "official" as const }) };
    const input = {game: local, editions: [], modCount: 0};
    const report = computeGameIntegrations(input, reg);
    expect(report.systems.campaigns).toMatchObject({status: "na", detail: expect.stringContaining("Unsupported · Shared screen")});
    expect(report.campaignReview?.level).toBe("Unsupported");
    for (const change of [
      { game: {...local, features: ["Online co-op"]} },
      { game: {...local, launcherInstall: {...local.launcherInstall!, url: "https://example.com/new.zip"}} },
      { editions: [{ gameSlug: slug, slug: "new" } as Edition] },
      { hasServerOption: true },
    ]) {
      const next = computeGameIntegrations({...input, ...change}, reg);
      expect(next.systems.campaigns.status).toBe("todo");
      expect(next.campaignReview).toBeUndefined();
    }
    const result = {status: "live", source: "Server", detail: "accepted match"} as const;
    const verified = computeGameIntegrations({...input, campaign: result}, reg);
    expect(verified.systems.campaigns).toEqual(result);
    expect(verified.campaignReview?.level).toBe("Verified");
  });

  it("distinguishes a Pirates keyboard guide from a verified native controller or local save", () => {
    const pirate = withInputGuide(game({ slug: "pirates-online-classic", features: ["MMO"],
      launcherInstall: { enabled: true, kind: "direct-zip", url: "https://example.com/launcher.zip" } }));
    const report = computeGameIntegrations({ game: pirate, editions: [], modCount: 0 }, none);
    expect(report.systems.cloudSaves).toMatchObject({ status: "na", detail: expect.stringContaining("account or server") });
    expect(report.systems.controls.detail).toContain("manual remapping");
    expect(pirate.hasControllerSupport).toBeUndefined();
  });
  it("recognizes server-side RoR characters and soundtrack credits without implying a download", () => {
    const report = computeGameIntegrations({
      game: game({slug: "return-of-reckoning", features: ["Multiplayer"], soundtrack: {
        composers: ["Brad Derrick"], summary: null, links: [], includedWithGame: null, includedNote: null,
      }}), editions: [], modCount: 0,
    }, none);
    expect(report.systems.cloudSaves.status).toBe("na");
    expect(report.systems.cloudSaves.detail).toContain("account or server");
    expect(report.systems.soundtrack.status).toBe("live");
    expect(report.systems.soundtrack.detail).toContain("without a listening link");
    expect(computeGameIntegrations({ game: game(), editions: [], modCount: 0 }, none).systems.soundtrack.status).toBe("na");
  });
  it("flags an empty store edition even with a working base game",()=>{
    const alt={name:"Alt",slug:"alt",installMethod:"steam",installConfig:{}} as Edition;
    const report=computeGameIntegrations({game:game({}),editions:[alt],modCount:0},none);
    expect(report.artworkReview).toContain("Alt · banner");
    expect(report.systems.editions).toMatchObject({status:"todo",detail:expect.stringContaining("Check install for Alt")});
    expect(report.experience).toContainEqual(expect.objectContaining({label:"Launch preparation",status:"review",detail:expect.stringContaining("Alt")}));
  });

  it("counts affected editions once, including the selected default, and identifies missing platforms", () => {
    const active = {
      id: "a", slug: "classic", name: "Classic", status: "active", visibility: "public",
      verified: true, verificationLevel: "playbound_verified", gameSlug: "demo",
      isDefault: true, platforms: ["Windows", "macOS"], installMethod: "official_download",
      installConfig: { official_download: { url: "https://example.org/client.exe" } },
    } as Edition;
    const check = (editions: Edition[]) => computeGameIntegrations({ game: game(), editions, modCount: 0 }, none);
    const ready = { ...active, platforms: ["Windows"] } as Edition;
    const second = { ...ready, id: "b", name: "Online", slug: "online", isDefault: false, visibility: "unlisted" } as Edition;
    const complete = check([ready, second]);
    expect(complete.systems.editions.status).toBe("live");
    expect(check([active]).editionIssues).toEqual([{ id: "a", name: "Classic", gaps: ["Classic (macos)"], pending: false }]);
    const report = check([{ ...active, verified: false }, { ...second, verified: false }]);
    expect(report.editionIssues).toHaveLength(2);
    expect(report.systems.editions.detail).toContain("2 of 2 to review");
    expect(report.systems.editions.detail).toContain("2 awaiting verification");
    expect(report.done).toBe(complete.done - 1);
    expect(check([{ ...ready, verified: false }]).systems.editions.status).toBe("todo");
    expect(check([{ ...ready, verified: false }]).experience).toContainEqual(
      expect.objectContaining({label:"Download queue",status:"configured"}));
  });

  it("excludes the base, hidden and future editions from player readiness and respects pipeline failures", () => {
    const draft = { gameSlug: "demo", name: "Alt", slug: "alt", status: "active", visibility: "public",
      installMethod: "steam", installConfig: {}, verified: false } as Edition;
    const editions: Edition[] = [
      { ...draft, virtual: true }, { ...draft, slug: "official" }, { ...draft, visibility: "hidden" },
      { ...draft, status: "coming_soon" }, { ...draft, status: "archived" }, { ...draft, status: "deprecated" },
      { ...draft, gameSlug: "other" },
    ];
    const report = computeGameIntegrations({game:game(), editions, modCount:0}, none);
    expect(report.systems.editions.status).toBe("na");
    expect(report.editionIssues).toEqual([]);
    const failed = computeGameIntegrations({game:{...game(),integrations:{status:{
      editions:{status:"failed",detail:"Edition import failed"},
    }}}, editions:[draft], modCount:0}, none);
    expect(failed.systems.editions).toMatchObject({status:"failed",source:"pipeline"});
    expect(failed.editionIssues).toHaveLength(1);
  });
  it("reviews every launcher feature without awarding a gameplay test", () => {
    const report = computeGameIntegrations({game:game({coverImage:undefined,screenshots:[],steamAppId:"123"}),editions:[],modCount:0},none);
    expect(report.experience).toHaveLength(15);
    expect(report.experience).toContainEqual(expect.objectContaining({label:"Launch artwork",status:"review"}));
    expect(report.experience).toContainEqual(expect.objectContaining({label:"Party launch",status:"na"}));
    expect(report.systems.tested.detail).toContain("No session confirmed");
    const web=computeGameIntegrations({game:game({platforms:["Web"],browserPlayable:true}),editions:[],modCount:0},none);
    expect(web.experience?.filter(x=>x.status!=="na").map(x=>x.label)).toEqual(["Library details"]);
  });
  it("reports Pulse coverage without adding a scored system or a review requirement", () => {
    const report = (over: Partial<Game>) => computeGameIntegrations({ game: game(over), editions: [], modCount: 0 }, none);
    const pulse = (over: Partial<Game>) => report(over).experience?.find(item => item.label === "PlayBound Pulse");
    expect(pulse({})).toMatchObject({ status: "configured", detail: expect.stringContaining("Windows") });
    expect(pulse({})?.detail).not.toContain("Play Online");
    expect(pulse({ slug: "openarena" })?.detail).toContain("compare response times");
    expect(pulse({ launchMethods: ["browser"], browserPlayable: true })?.status).toBe("na");
    expect(report({}).systems).not.toHaveProperty("pulse");
  });
  it.each([["marathon-2","direct-ip"],["beyond-all-reason","official"],["risk-of-rain-2","official"],["zero-k","official"]] as const)("keeps %s party-only and respects explicit hosting evidence",(slug,adapterType)=>{
    const input={game:game({slug,tags:["Dedicated Servers"]}),editions:[],modCount:0};
    const registry={...none,adapter:()=>({registered:true,adapterType})};
    const status=(over:Partial<RegistryLookups>)=>computeGameIntegrations(input,{...registry,...over}).systems.dedicatedServer.status;
    expect(status({})).toBe("na");
    expect(status({pendingDedicated:()=>"Verification pending"})).toBe("blocked");
    expect(status({dedicatedServer:()=>({title:"Test",port:4567,protocol:"udp"})})).toBe("live");
    expect(status({dedicatedServer:()=>({title:"Test",port:4567,protocol:"udp",protectedPorts:false})})).toBe("blocked");
  });
  it("reviews Zero-K separately when a managed route appears and keeps its replay review open", () => {
    const input = { game: game({ slug: "zero-k", tags: ["Dedicated Servers", "Online"] }), editions: [], modCount: 0 };
    const check = (registered: boolean, hasServerOption = false, optionalLan = false) => computeGameIntegrations(
      { ...input, hasServerOption },
      { ...none, adapter: () => ({ registered, adapterType: "official", optionalLan }) },
    ).systems;
    expect(check(true).dedicatedServer.status).toBe("na");
    expect(check(true).campaigns.status).toBe("todo");
    expect(check(false).dedicatedServer.status).toBe("todo");
    expect(check(true, true).dedicatedServer.status).toBe("todo");
    expect(check(true, false, true).dedicatedServer.status).toBe("todo");
  });
  it("labels internal counts honestly and requires a working install", () => {
    const counter = (over: Partial<Game>) => computeGameIntegrations({
      game: game({slug:"frontline-zero", status:"draft", features:["Multiplayer"], ...over}),
      editions:[], modCount:0,
    },none).systems.playerCounter;
    expect(counter({}).detail).toContain("Admin-only");
    expect(counter({launcherInstall:undefined,website:undefined}).status).toBe("todo");
  });

  it("offers check-ins for the published PDoD revival without counting patcher launches", () => {
    const counter = (status: "draft" | "published") => computeGameIntegrations({
      game: game({ status, slug: "pokemon-dawn-of-darkness", features: ["Multiplayer"] }),
      editions: [], modCount: 0,
    }, none).systems.playerCounter;
    expect(counter("published").status).toBe("live");
    expect(JSON.stringify(counter("published"))).toContain("Voluntary");
    expect(counter("draft").status).toBe("todo");
  });

  it("limits hosted-only counters to supported room queries", () => {
    const reg = { ...none, dedicatedServer: () => ({ title: "Hosted", port: 1234, protocol: "udp" }) };
    const counter = (slug: string) => computeGameIntegrations({
      game: game({ slug, features: ["Multiplayer"] }), editions: [], modCount: 0,
    }, reg).systems.playerCounter;
    expect(counter("assaultcube").status).toBe("live");
    expect(counter("demo").status).toBe("todo");
  });

  it("separates keyboard documentation, native gamepads and live mappings", () => {
    const keyboard = { scheme: "keyboard" as const, supported: true, bindings: [{ action: "Jump", input: "Space" }] };
    const pad = { scheme: "controller" as const, supported: true, bindings: [{ action: "Jump", input: "A" }] };
    const check = (bindings: typeof pad.bindings, sourceLabel = "", base = false) =>
      computeGameIntegrations({ game: game({ hasControllerSupport: true,
        controls: { schemes: [keyboard, { ...pad, bindings, sourceLabel }] } }),
        editions: [], modCount: 0, controlProfiles: { base, editionSlugs: [] } }, none).systems.controls.status;
    expect(check([])).toBe("todo");
    expect(check([{ action: "Jump", input: " " }])).toBe("todo");
    expect(check(pad.bindings)).toBe("live");
    expect(check(pad.bindings, "PlayBound Controls")).toBe("todo");
    expect(check(pad.bindings, "PlayBound Controls", true)).toBe("live");
  });

  it("requires a usable base profile and documented bindings before crediting mapped controls", () => {
    const mapped = { base: true, editionSlugs: [] };
    const input = { game: game({ controls: { schemes: [{ scheme: "keyboard", supported: true, bindings: [{ action: "Jump", input: "Space" }] }] } }), editions: [], modCount: 0 };
    const check = (base: boolean) => computeGameIntegrations({
      ...input, controlProfiles: { base, editionSlugs: ["other"] },
    }, none).systems.controls;
    expect(check(false).status).toBe("todo");
    const originalOnly = { base: false, editionSlugs: ["official"] };
    expect(computeGameIntegrations({ ...input, controlProfiles: originalOnly }, none).systems.controls.status).toBe("live");
    const other = { slug: "other", name: "Different engine", hasControllerSupport: true } as Edition;
    expect(computeGameIntegrations({ ...input, editions: [other], controlProfiles: originalOnly }, none).systems.controls.status).toBe("todo");
    expect(check(true)).toMatchObject({ status: "live", source: "ControlProfile" });
    expect(computeGameIntegrations({ ...input, game: game(), controlProfiles: mapped }, none).systems.controls.status).toBe("todo");
  });

  it("keeps unlisted inputs separate from unsupported and tested layouts", () => {
    const controls = { unlistedControllerSource: "https://example.com/listing", schemes: [] };
    const check = (over: Partial<Game>) => computeGameIntegrations({
      game: game({ controls, ...over }), editions: [], modCount: 0,
    }, none).systems.controls;
    expect(check({})).toMatchObject({ status: "blocked", source: controls.unlistedControllerSource });
    expect(check({ hasControllerSupport: true }).status).toBe("todo");
    const documented = { ...controls, schemes: [{ scheme: "touch" as const, supported: true, bindings: [{ action: "Move", input: "Tap" }] }] };
    expect(check({ controls: documented }).status).toBe("blocked");
    expect(check({ controls: documented, hasControllerSupport: false }).status).toBe("live");
  });

  it("limits the session checkpoint finding to the inspected VFS upload", () => {
    const check = (uploadId: string, editions: Edition[] = []) => computeGameIntegrations({
      game: game({ slug: "hand-to-hand-wizardry", launcherInstall: {
        enabled: true, kind: "itch-zip", url: "https://vfs-gdpg.itch.io/hand-to-hand-wizardry", uploadId,
      } }), editions, modCount: 0,
    }, none).systems;
    expect(check("21108051").cloudSaves.status).toBe("na");
    expect(check("21108051").install.status).toBe("live");
    expect(check("21108052").cloudSaves.status).toBe("todo");
    expect(check("21108051", [{slug:"epic"} as Edition]).cloudSaves.status).toBe("todo");
  });

  it("distinguishes the Gradius source tree from a future playable package", () => {
    const review = (kind: "external" | "direct-zip") => computeGameIntegrations({
      game: game({ slug: "gradius", launcherInstall: { enabled: true, kind, url: "https://github.com/luisfae/GradiusRemake" } }),
      editions: [], modCount: 0,
    }, none);
    expect(review("external").systems.media).toMatchObject({ status: "na", notOffered: expect.stringContaining("captures") });
    expect(review("external").systems.install).toMatchObject({ status: "na", notOffered: expect.stringContaining("Windows build") });
    expect(review("direct-zip").systems.install.status).toBe("live");
    expect(review("direct-zip").systems.media.status).toBe("todo");
  });

  it("marks multiplayer systems not applicable for a single-player game", () => {
    const r = computeGameIntegrations({ game: game(), editions: [], modCount: 0 }, none);
    for (const s of ["multiplayer", "party", "lan", "couch", "dedicatedServer", "serverBots", "campaigns"] as const) {
      expect(r.systems[s].status).toBe("na");
    }
    expect(r.systems.install.status).toBe("live");
    expect(r.total).toBe(21);
  });

  it("requires bot review for new server recipes and recognizes Reborn independently", () => {
    const input = { game: game(), editions: [], modCount: 0 };
    const report = (recipeSlug: string) => computeGameIntegrations(input, { ...none, dedicatedServer: () => ({ recipeSlug, title: "Game", port: 1234, protocol: "udp" }) }).systems.serverBots;
    expect(report("unreviewed").status).toBe("todo");
    expect(report("battlefield-1943-reborn").status).toBe("live");
    expect(report("battlefield-1942-anthology").detail).toContain("Co-op");
    expect(report("factorio").status).toBe("na");
    expect(report("monster-hunter-frontier").status).toBe("na");
    expect(report("mechwarrior-living-legends").status).toBe("na");
    expect(report("star-wars-jedi-knight-jedi-academy")).toMatchObject({status: "todo", detail: expect.stringContaining("bot_minplayers")});
    expect(report("s-t-a-l-k-e-r-call-of-pripyat").status).toBe("todo");
  });

  it("separates launch together from missing adapter work", () => {
    const r = computeGameIntegrations({ game: game({ features: ["Multiplayer"] }), editions: [], modCount: 0 }, none);
    expect(r.systems.multiplayer.status).toBe("todo");
    expect(r.systems.party.status).toBe("live");
    expect(r.partyCheck?.state).toBe("together");
    const missing = computeGameIntegrations({ game: game({ features: ["Multiplayer"], launcherInstall: undefined }), editions: [], modCount: 0 }, none);
    expect(missing.systems.party.status).toBe("todo");
  });

  it("keeps a pipeline failure visible without changing actual party eligibility", () => {
    const g = { ...game({ features: ["Multiplayer"] }), integrations: {
      status: { party: { status: "failed" as const, detail: "Previous pipeline failed" } },
    } };
    const r = computeGameIntegrations({ game: g, editions: [], modCount: 0 }, none);
    expect(r.systems.party).toMatchObject({ status: "live", detail: expect.stringContaining("Previous pipeline failed") });
    expect(r.partyCheck?.launchable).toBe(true);
  });

  it("reads party, LAN, server and counter wiring from the registries", () => {
    const reg: RegistryLookups = {
      ...none,
      adapter: () => ({ registered: true, adapterType: "virtual-lan" }),
      inPartyList: () => true,
      dedicatedServer: () => ({ title: "Demo", port: 1234, protocol: "udp" }),
      hasPlayerCounter: () => true,
    };
    const r = computeGameIntegrations({ game: game({ features: ["Multiplayer"] }), editions: [], modCount: 2 }, reg);
    expect(r.systems.multiplayer.status).toBe("live");
    expect(r.systems.party.status).toBe("live");
    expect(r.systems.lan.status).toBe("live");
    expect(r.systems.dedicatedServer.detail).toMatch(/UDP 1234/);
    expect(r.systems.playerCounter.status).toBe("live");
    expect(r.systems.mods.status).toBe("live");
  });

  it("reports a pending server as blocked with its reason", () => {
    const reg = { ...none, pendingDedicated: () => "Needs a licensed install" };
    const r = computeGameIntegrations({ game: game({ features: ["Multiplayer"] }), editions: [], modCount: 0 }, reg);
    expect(r.systems.dedicatedServer).toMatchObject({ status: "blocked", detail: "Needs a licensed install" });
  });

  it("asks for a Steam counter when the game has a Steam app ID", () => {
    const r = computeGameIntegrations({ game: game({ steamAppId: "211600" }), editions: [], modCount: 0 }, none);
    expect(r.systems.playerCounter.status).toBe("todo");
  });

  it("rolls the per-platform install check into the install system", () => {
    const r = computeGameIntegrations({ game: game({ platforms: ["Windows", "Linux"] }), editions: [], modCount: 0 }, none);
    expect(r.systems.install.status).toBe("failed");
    expect(r.installPlatforms.find((p) => p.platform === "linux")?.status).toBe("failed");
  });

  it("offers couch when tags say local multiplayer", () => {
    const r = computeGameIntegrations({ game: game({ tags: ["Split-screen"] }), editions: [], modCount: 0 }, none);
    expect(r.systems.couch.status).toBe("todo");
  });
});

describe("catalog integrations", () => {
  it("lets a pipeline failure override a computed status", () => {
    const g = { ...game(), integrations: { status: { install: { status: "failed" as const, detail: "Download 404 on 2026-12-09" } } } };
    const r = computeGameIntegrations({ game: g, editions: [], modCount: 0 }, none);
    expect(r.systems.install).toMatchObject({ status: "failed", detail: "Download 404 on 2026-12-09", source: "pipeline" });
  });

  it("labels systems configured in the catalog", () => {
    const reg = { ...none, hasPlayerCounter: () => true };
    const g = { ...game(), integrations: { playerCounter: { provider: "steam-concurrent" as const, appId: 1 } } };
    const r = computeGameIntegrations({ game: g, editions: [], modCount: 0 }, reg);
    expect(r.systems.playerCounter.source).toBe("catalog integrations");
  });
});

it("keeps provider-managed progress distinct from launcher backups and unreviewed games", () => {
  const check = (slug:string) => computeGameIntegrations({game:game({slug}),editions:[],modCount:0},none).systems.cloudSaves;
  expect(check("albion-online").status).toBe("na");
  expect(check("8bit-killer").status).toBe("na");
  expect(check("demo").status).toBe("todo");
  expect(check("tyr")).toMatchObject({status: "na", detail: expect.stringContaining("SLVR")});
  expect(check("tyr-mod").status).toBe("todo");
  for (const slug of ["castlevania-revamped", "norco-act-one", "gemrb", "openciv3",
    "marble-blast", "dont-starve-together", "veloren", "unfortunate-spacemen",
    "wings-of-dawn", "shock-troopers", "earth-2140-trilogy"]) {
    expect(check(slug).status).toBe("todo");
    expect(check(slug).detail).not.toEqual(check("demo").detail);
  }
});

it("flags the Cosmic Platformer test row for deletion without passing its placeholder installer", () => {
  const website = "https://example.com/cosmic-platformer";
  const placeholder = game({ slug: "cosmic-platformer", website, status: "watchlist", githubRepo: "example/cosmic-platformer",
    launcherInstall: { enabled: true, kind: "external", url: website } });
  const report = computeGameIntegrations({ game: placeholder, editions: [], modCount: 0 }, none);
  expect(report.systems.install).toMatchObject({ status: "failed", detail: expect.stringContaining("Review for deletion") });
});

it("documents Sport Animals gameplay without advertising a native or automatic controller layout", () => {
  const original = game({ slug: "sport-animals", controls: {
    schemes: [], unlistedControllerSource: "https://store.steampowered.com/app/3950190/",
  } });
  const guided = withInputGuide(original);
  const controls = computeGameIntegrations({ game: guided, editions: [], modCount: 0 }, none).systems.controls;
  expect(controls.status).toBe("live");
  expect(controls.detail).toContain("manual remapping");
  expect(guided.hasControllerSupport).toBeUndefined();
  expect(guided.controls?.schemes.map(s => s.scheme)).toEqual(["keyboard"]);
  expect(guided.controls?.schemes[0].bindings.map(b => b.input)).toEqual([
    "W / A / S / D", "Mouse", "Left mouse button", "Left Shift", "Space", "E", "Tab", "Esc", "R",
  ]);
  expect(guided.controls?.manualLayout).toContainEqual({ input: "LT", action: "Dash (Left Shift)" });
  expect(withInputGuide(guided)).toBe(guided);
});

it("counts Gangsters through its matching GOG task and keeps its mouse layout manual", () => {
  const original = game({
    slug: "gangsters-organized-crime",
    launcherInstall: { enabled: true, kind: "external", url: "https://www.gog.com/en/game/gangsters_organized_crime", knownExePaths: ["Gangster.exe"] },
    controls: { schemes: [{ scheme: "keyboard", supported: true, bindings: [{ action: "Select", input: "Click" }] }],
      unlistedControllerSource: "https://www.gog.com/en/game/gangsters_organized_crime" },
  });
  const guided = withInputGuide(original);
  const report = computeGameIntegrations({ game: guided, editions: [], modCount: 0 }, none).systems;
  expect(report.playerCounter).toMatchObject({ status: "live", source: "Presence / GOG play task" });
  expect(report.controls.status).toBe("live");
  expect(guided.controls?.manualLayout?.map(b => b.input)).toEqual(["Right stick", "RT", "LT"]);
  expect(guided.hasControllerSupport).not.toBe(true);
  expect(guided.controls?.schemes).toEqual(original.controls?.schemes);
});

it("restricts the PlayBound-only count to trackable multiplayer installs", () => {
  const g = game({ features: ["Multiplayer"] });
  const counter = (over: Partial<Game>) => computeGameIntegrations({
    game: { ...g, ...over }, editions: [], modCount: 0,
  }, none).systems.playerCounter;
  const launcherInstall = { ...g.launcherInstall!, exeHint: "game.exe" };
  expect(counter({ launcherInstall }).detail).toContain("PlayBound launcher only");
  expect(counter({ launcherInstall: { ...launcherInstall, enabled: false } }).status).toBe("todo");
  expect(counter({ launcherInstall, steamAppId: "123" }).status).toBe("todo");
  expect(counter({}).status).toBe("todo");
});

it("does not turn an editorial review date into gameplay evidence", () => {
  const qualityBar = { genuinelyFree: true, finished: true, highQuality: true,
    standsAlone: true, activelyMaintained: false, lastVerified: "2026-12-16", verdict: "Editorial review" };
  const check = (activelyMaintained: boolean) => computeGameIntegrations({
    game: game({ qualityBar: { ...qualityBar, activelyMaintained } }), editions: [], modCount: 0,
  }, none).systems.tested;
  expect(check(false).detail).toContain("No session confirmed");
  expect(check(true)).toEqual(check(false));
  expect(check(true).detail).not.toContain(qualityBar.lastVerified);
});

it("requires a configured Windows edition for publisher-only clients", () => {
  const check = (editions: Edition[]) => computeGameIntegrations({
    game: game({ slug: "valorant", features: ["Multiplayer"], launcherInstall: undefined }), editions, modCount: 0,
  }, none).systems.playerCounter.status;
  const riot = { name: "Riot", installMethod: "official_download",
    installConfig: { official_download: { url: "https://playvalorant.com/install.exe" } } } as Edition;
  expect(check([riot])).toBe("live");
  expect(check([])).toBe("todo");
  expect(check([{ ...riot, status: "archived" }])).toBe("todo");
});

it("limits the session-only Glest result to the original 3.2.2 Windows installer", () => {
  const slug = "glest-and-glest-advanced-engine";
  const classic = {
    enabled: true, kind: "direct-installer" as const, exeHint: "glest.exe",
    url: "https://sourceforge.net/projects/glest/files/glest%20installer%20win32/3.2.2/glest_3.2.2.exe/download",
  };
  const check = (changes: Partial<Game> = {}, editions: Edition[] = []) =>
    computeGameIntegrations({game:game({slug, launcherInstall:classic, ...changes}), editions, modCount:0},none).systems.cloudSaves;
  expect(check()).toMatchObject({status:"na", detail:expect.stringContaining("Classic Glest 3.2.2")});
  expect(check({launcherInstall:{...classic,url:"https://example.org/gae.exe"}}).status).toBe("todo");
  expect(check({platforms:["Windows","Linux"]}).status).toBe("todo");
  expect(check({}, [{slug:"gae",isDefault:true} as Edition]).status).toBe("todo");
});

it("reports the classic Quake II server only when the Original edition is present", () => {
  const slug = "quake-ii-enhanced";
  const check = (editions: Edition[]) => computeGameIntegrations({
    game: game({slug, tags:["Dedicated Servers"]}), editions, modCount:0,
  }, {...none, dedicatedServer: (gameSlug, edition) => gameSlug === slug && edition === "original"
    ? {title:"Quake II Original",protocol:"udp",port:27981} : null}).systems.dedicatedServer;
  const original = {gameSlug:slug,slug:"original"} as Edition;
  expect(check([original]).detail).toContain("Original edition only on UDP 27981");
  expect(check([{...original,status:"archived"}])).toHaveProperty("status","todo");
  expect(check([{...original,slug:"quake-ii-rtx"}])).toHaveProperty("status","todo");
});

it("keeps real hosting gaps visible and separates service-only worlds", () => {
  const check = (slug: string, pending = false) => computeGameIntegrations({
    game: game({ slug, tags: ["Dedicated Servers"] }), editions: [], modCount: 0,
  }, { ...none, adapter: () => ({ registered: true, adapterType: "official" }),
    pendingDedicated: () => pending ? "Needs testing" : null }).systems.dedicatedServer.status;
  expect(check("hawken-hawkening")).toBe("na");
  expect(check("hawken-hawkening", true)).toBe("blocked");
  expect(check("planetside-2")).toBe("na");
  expect(check("planetside-2", true)).toBe("blocked");
  expect(check("openspades")).toBe("todo");
  for (const slug of ["final-fantasy-xi", "dragons-dogma-online", "star-wars-galaxies"]) {
    expect(check(slug)).toBe("na");
    expect(check(slug, true)).toBe("blocked");
    expect(computeGameIntegrations({ game: game({ slug, tags: ["Dedicated Servers"] }), editions: [], modCount: 0 }, none).systems.dedicatedServer.status).toBe("todo");
  }
  expect(check("starcraft")).toBe("todo");
  expect(computeGameIntegrations({ game: game({ slug: "starcraft", tags: ["Dedicated Servers"] }), editions: [], modCount: 0 },
    { ...none, adapter: () => ({ registered: true, adapterType: "direct-ip" }) }).systems.dedicatedServer.status).toBe("na");
});

it("tracks the ECWolf client for solo sessions, without counting retail Steam launches", () => {
  const counter = computeGameIntegrations({
    game: game({ slug: "wolfenstein", steamAppId: "2270", launcherInstall: {
      kind: "direct-zip", enabled: true, url: "https://maniacsvault.net/ecwolf/files/ecwolf/1.x/ecwolf-1.4.2_x64.zip", exeHint: "ecwolf"
    } }), editions: [], modCount: 0
  }, none).systems.playerCounter;
  expect(counter.detail).toContain("PlayBound launcher only");
});

it("reports client presence only for reviewed Windows routes without claiming occupancy", () => {
  const check = (slug: string, exeHint: string) => computeGameIntegrations({
    game: game({ slug, features: ["Multiplayer"], launcherInstall: {
      kind: "external", enabled: true, url: "https://www.gog.com/", exeHint,
    } }), editions: [], modCount: 0
  }, { ...none, dedicatedServer: () => ({ title: "Hosted", port: 1234, protocol: "udp" }) }).systems.playerCounter;
  expect(check("vintage-story", "Vintagestory.exe").detail).toContain("No server occupancy");
  expect(check("vintage-story", "").status).toBe("todo");
  expect(check("unknown", "Game.exe").status).toBe("todo");
});

describe("catalog check-ins", () => {
  it.each(["published", "ready", "testing", "draft", "watchlist", "playtest"] as const)("keeps %s participation scoped and voluntary", status => {
    const g = { ...game({slug:"mechwarrior-3", features:["Multiplayer"], launcherInstall:{kind:"external",enabled:true,url:"https://store.test/mech3",knownExePaths:["Mech3.exe"]}}), status };
    const counter = computeGameIntegrations({game:g, editions:[], modCount:0}, none).systems.playerCounter;
    expect(counter.status).toBe("live");
    expect(counter.detail).toMatch(/voluntary/i);
    if (["draft","watchlist","playtest"].includes(status)) expect(counter.detail).toContain("Admin-only");
    if (["ready","testing"].includes(status)) expect(counter.detail).toContain("Private tester");
  });
});

it("keeps Arma 3's partial gamepad setup alongside keyboard controls", () => {
  const base = game({ slug: "arma-3", hasControllerSupport: true });
  const guided = withInputGuide(base);
  expect(guided.hasControllerSupport).toBe(true);
  expect(guided.controls?.schemes.find(s => s.scheme === "keyboard")?.bindings.length).toBeGreaterThan(3);
  expect(guided.controls?.schemes.find(s => s.scheme === "controller")).toMatchObject({
    supported: true, layout: "Suggested layout", notes: expect.stringContaining("Partial controller support"),
  });
  expect(computeGameIntegrations({ game: guided, editions: [], modCount: 0 }, none).systems.controls.status).toBe("live");
  expect(withInputGuide({ ...base, hasControllerSupport: false }).hasControllerSupport).toBe(false);
});

it.each(["dune-2000", "empire-total-war", "might-and-magic-7-for-blood-and-honor", "project-reality-bf2",
  "graalonline", "steel-and-rubble-line-of-contact", "total-annihilation-commander-pack"])("%s pairs its desktop defaults with a manual layout", slug => {
  const guided = withInputGuide(game({ slug }));
  const keyboard = guided.controls?.schemes.find(s => s.scheme === "keyboard");
  expect(keyboard?.sourceUrl).toMatch(/^https:/);
  expect(keyboard?.bindings.length).toBeGreaterThan(3);
  expect(guided.controls?.manualLayout?.length).toBe(keyboard?.bindings.length);
  expect(guided.hasControllerSupport).not.toBe(true);
  const result = computeGameIntegrations({ game: guided, editions: [], modCount: 0 }, none);
  expect(result.systems.controls).toMatchObject({ status: "live", detail: expect.stringContaining("manual remapping") });
});

it.each(["formula-max", "offroad-recomp", "zeldamon"])("%s uses published gamepad controls with existing overrides preserved", slug => {
  const base = game({ slug });
  expect(withInputGuide(base).controls?.schemes[0]).toMatchObject({ scheme: "controller", layout: "Default layout" });
  const blocked = { ...base, hasControllerSupport: false };
  expect(withInputGuide(blocked)).toBe(blocked);
});

it("checks desktop ports of a console game separately from its console store link", () => {
  const g = game({platforms:["PlayStation"], launcherInstall:{enabled:true,kind:"external",
    url:"https://www.playstation.com/",knownExePaths:["launcher.exe"]}});
  const port = {gameSlug:g.slug, name:"Severed Chains", slug:"severed-chains", type:"community",
    status:"active", visibility:"public", verified:false, platforms:["Windows","macOS","Linux"],
    installMethod:"external_installer", installConfig:{external_installer:{url:"https://legendofdragoon.org/projects/severed-chains/"}}} as Edition;
  const check = (ed:Partial<Edition>) => computeGameIntegrations({game:g, editions:[{...port,...ed}], modCount:0},none);
  const report = check({});
  expect(report.systems.basics.status).toBe("live");
  expect(report.installPlatforms.map(p=>p.platform)).toEqual(["windows","macos","linux"]);
  expect(report.installPlatforms.every(p=>p.status==="todo" && p.detail.includes("Severed Chains"))).toBe(true);
  expect(report.systems.editions.status).toBe("todo");
  for (const alt of [{virtual:true},{status:"archived"},{visibility:"hidden"},{gameSlug:"other"}] as Partial<Edition>[]) {
    expect(check(alt).installPlatforms).toEqual([]);
  }
  expect(check({installConfig:{}}).installPlatforms.every(p=>p.status!=="live")).toBe(true);
});

it("requires a safe publisher URL for each claimed desktop platform", () => {
  const g = game({platforms:["Windows","Linux"]});
  const check = (linux:string) => {
    const ed = toEdition({gameSlug:g.slug,name:"Gaijin Direct Launcher Edition",slug:"gaijin-client",type:"official",
      status:"active",visibility:"public",verified:true,platforms:g.platforms,installMethod:"official_download",
      installConfig:{official_download:{url:"https://warthunder.com",platformUrls:{linux}}}});
    return computeGameIntegrations({game:g,editions:[ed],modCount:0},none);
  };
  expect(check("https://yupmaster.gaijinent.com/launcher/current.php?id=UpdaterLinux64").systems.editions.status).toBe("live");
  for (const invalid of ["","https://example.org/setup.exe","https://x@y.test","file:///tmp/x"]) {
    expect(check(invalid).systems.editions.status).toBe("todo");
    expect(check(invalid).installPlatforms[1].status).not.toBe("live");
  }
});

it.each([
  ["next-gen-chess","https://ngchess.com"],
  ["property-rush","https://playboardit.com/play/highroad"],
  ["pixreveal","https://pixreveal.com"],
  ["pokemon-redstone","https://pokemon-redstone.pages.dev/"],
  ["zeldamon","https://zeldamon.pages.dev/"],
  ["vidrip-party","https://vidrip.app/party/?s=playbound"],
])("restricts the %s campaign exclusion to the reviewed online release", (slug,url)=>{
  const recipe = {enabled:true,kind:"external" as const,url};
  const g = game({slug,website:url,platforms:["Web"],browserPlayable:true,launchMethods:["browser"],
    features:["Multiplayer"],tags:["Online"],launcherInstall:recipe});
  const input = {game:g, editions:[], modCount:0};
  const report = computeGameIntegrations(input,none);
  expect(report.systems.campaigns.status).toBe("na");
  expect(report.campaignReview).toMatchObject({level:"Unsupported",scoring:"none"});
  for (const launcherInstall of [undefined, {...recipe,enabled:false}, {...recipe,url:"https://old.test/download.exe"}]) {
    expect(computeGameIntegrations({...input,game:{...g,launcherInstall}},none).systems.campaigns.status).toBe("na");
  }
  for(const change of [
    {game:{...g,website:url+"/updated"}},
    {game:{...g,launchMethods:["browser","install"] as Game["launchMethods"],launcherInstall:{...recipe,enabled:false}}},
    {game:{...g,tags:["Online","LAN"]}},
    {editions:[{gameSlug:slug,slug:"port"} as Edition]},
    {hasServerOption:true},
  ]) {
    const next = computeGameIntegrations({...input,...change},none);
    expect(next.systems.campaigns.status).toBe("todo");
    expect(next.campaignReview).toBeUndefined();
  }
  const campaign = {status:"live",source:"Trusted host",detail:"accepted match"} as const;
  expect(computeGameIntegrations({...input,campaign},none).campaignReview?.level).toBe("Verified");
});

it("checks the hidden EverQuest Live installer alongside both verified community clients", () => {
  const slug = "everquest";
  const { clients, steps, url, hiddenOfficial } = audit[slug].reviewedParty;
  const live = {
    gameSlug: slug, slug: "official", name: "EverQuest Live", serverName: "EverQuest Live",
    type: "official", status: "active", visibility: "hidden", isDefault: true, verified: true,
    installMethod: "playbound_installer", installConfig: hiddenOfficial.config,
  } as Edition;
  const others = Object.entries(clients).map(([name, client]) => ({
    gameSlug: slug, slug: name, name, status: "active", visibility: "public", verified: true,
    installMethod: client.method, installConfig: client.config,
  } as Edition));
  const check = (editions: Edition[], platforms = ["Windows"]) => computeGameIntegrations({
    game: game({ slug, tags: ["Online"], features: ["Multiplayer"], platforms, launchMethods: ["install"],
      launcherInstall: { enabled: true, kind: "direct-installer", url } }), editions, modCount: 0,
  }, { ...none, adapter: () => ({ registered: true, adapterType: "official", partySteps: steps }) }).systems.campaigns.status;
  expect(check([live, ...others])).toBe("na");
  expect(check([live, ...others], ["Windows", "Linux"])).toBe("todo");
  expect(check([live, live, ...others])).toBe("todo");
  expect(check([live, others[0]])).toBe("todo");
  const installer = hiddenOfficial.config.playbound_installer;
  for (const change of [{ serverName: "Other" }, { isDefault: false }, { verified: false }, { slug: "other" },
    { installConfig: { playbound_installer: { ...installer, url: url + "?other" } } },
    { installConfig: { playbound_installer: { ...installer, launchArgs: ["--custom"] } } },
  ]) expect(check([{ ...live, ...change } as Edition, ...others])).toBe("todo");
});

it.each(["everquest","old-school-runescape"] as const)("requires every reviewed %s client before excluding social-only party joins", slug => {
  const {clients, steps, kind, url, ...rest} = audit[slug].reviewedParty;
  const editions = Object.entries(clients).map(([name, client]) => ({
    gameSlug: slug, slug: name, name, platforms: client.platforms,
    features: ["Multiplayer"], status: "active", visibility: "public", verified: true,
    installMethod: client.method, installConfig: client.config,
  } as Edition));
  const g = game({slug, tags:["Online"], features:["Multiplayer"], launchMethods:["install"],
    launcherInstall:{enabled:true,kind:"direct-installer",url,...("urlMac" in rest && {urlMac:rest.urlMac})}});
  expect(g.launcherInstall?.kind).toBe(kind);
  const info = { registered:true, adapterType:"official" as const, partySteps:getMultiplayerAdapter(slug).client?.inGameSteps };
  expect(info.partySteps).toEqual(steps);
  const reg = { ...none, adapter:()=>info };
  const check = (rows: Edition[]) => computeGameIntegrations({ game:g, editions:rows, modCount:0 },reg).systems.campaigns;
  expect(check([...editions].reverse())).toMatchObject({status:"na",detail:expect.stringContaining("Unsupported")});
  const inherited = editions.map(ed => ({ ...ed, platforms: undefined }));
  const inheritedStatus = (platforms: string[]) => computeGameIntegrations({
    game:{ ...g, platforms }, editions:inherited, modCount:0,
  },reg).systems.campaigns.status;
  const platforms = editions[0].platforms!;
  expect(inheritedStatus(platforms)).toBe("na");
  expect(inheritedStatus([...platforms, "Linux"])).toBe("todo");
  expect(inheritedStatus([])).toBe("todo");
  const [first,...others] = editions;
  for (const change of [{installConfig:{}},{verified:false},{visibility:"hidden"},{platforms:["Other"]},
    {features:["Multiplayer","Dedicated Servers"]}]) {
    expect(check([{...first,...change} as Edition,...others]).status).toBe("todo");
  }
  expect(check(others).status).toBe("todo");
  expect(check([...editions,{...first,slug:"another-client"}]).status).toBe("todo");
  expect(check([]).status).toBe("todo");
});

it.each([
  "arcane-merchant", "bigboard-games", "cityrt", "once-human",
  "path-of-exile", "ryzom", "tinywind", "where-winds-meet",
  "albion-online", "eve-online", "guild-wars-2", "lord-of-the-rings-online",
  "world-of-sea-battle", "city-of-heroes-homecoming", "star-wars-the-old-republic", "mesozoic-dawn",
  "return-of-reckoning", "star-trek-online",
] as const)("limits the %s result assessment to the exact party and release", slug => {
  const {steps, data, finding, ...release} = audit[slug].reviewedParty;
  const browser = release.kind === "browser";
  const g = game({slug, tags:["Online"], features:["Multiplayer"], website:release.url,
    launchMethods:browser ? ["browser"] : ["install"], browserPlayable:browser,
    launcherInstall:browser ? undefined : {enabled:true,...release} as Game["launcherInstall"]});
  const {client,adapterType} = getMultiplayerAdapter(slug);
  // Mesozoic Dawn gets its instructions from the catalog. The previous
  // one-line guide must not pass the reviewed invitation flow.
  const partySteps = slug === "mesozoic-dawn" ? steps : client?.inGameSteps;
  if (slug !== "mesozoic-dawn") expect(partySteps).toEqual(steps);
  const info = {registered:true,adapterType,partySteps};
  const reg = {...none,adapter:()=>info};
  const input = {game:g,editions:[],modCount:0};
  const result = computeGameIntegrations(input,reg);
  expect(result.campaignReview).toMatchObject({level:"Unsupported",scoring:"none",data,finding});
  expect(result.systems.campaigns.status).toBe("na");
  for(const update of [{partySteps:["Enter tournament"]},{partySteps:["Pick the same server in the server list"]},{optionalLan:true},{registered:false}]) {
    expect(computeGameIntegrations(input,{...reg,adapter:()=>({...info,...update})}).systems.campaigns.status).toBe("todo");
  }
  const changes: Partial<Game>[] = browser ? [{website:release.url+"/new"}] : [
    {launcherInstall:{...g.launcherInstall!,enabled:false}},
    {launcherInstall:{...g.launcherInstall!,urlMac:"https://example.com/new"}},
    {launcherInstall:{...g.launcherInstall!,url:"https://example.com/new"}},
  ];
  for (const change of [
    ...changes.map(update=>({game:{...g,...update}})), {hasServerOption:true},
    {editions:[{gameSlug:slug,slug:"port"} as Edition]},
  ]) {
    expect(computeGameIntegrations({...input,...change},reg).systems.campaigns.status).toBe("todo");
  }
  const campaign = {status:"live",source:"Trusted host",detail:"accepted match"} as const;
  expect(computeGameIntegrations({...input,campaign},reg).campaignReview?.level).toBe("Verified");
});

it.each(["apex-legends","marvel-rivals","omega-strikers","quake-champions","enlisted","strikers-club"] as const)(
  "reviews only the exact %s invitation and reopens a playable match route", slug => {
    const review = audit[slug].reviewedParty;
    const base = { enabled:true, kind:review.kind, url:review.url,
      ...("steamAppId" in review && { steamAppId:review.steamAppId }) } as NonNullable<Game["launcherInstall"]>;
    const g = game({ slug, platforms:review.platforms, tags:["Online"], features:["Multiplayer"],
      launchMethods:["install"], launcherInstall:base });
    const steps = getMultiplayerAdapter(slug).client?.inGameSteps;
    const reg = { ...none, adapter:() => ({ registered:true, adapterType:"official" as const, partySteps:steps }) };
    const input = { game:g, editions:[] as Edition[], modCount:0 };
    const assessed = computeGameIntegrations(input,reg);
    expect(steps).toEqual(review.steps);
    expect(assessed.systems.campaigns.status).toBe("na");
    expect(assessed.campaignReview).toMatchObject({data:review.data,scoring:"none",level:"Unsupported"});
    const alias = {gameSlug:slug,slug:"qc-steam",status:"active",type:"official",visibility:"hidden",
      verified:true,isDefault:true,installMethod:"official_download",installConfig:{official_download:{url:review.url}}} as Edition;
    const check = (...editions:Edition[]) => computeGameIntegrations({...input,editions},reg).systems.campaigns.status;
    expect(check(alias)).toBe(slug==="quake-champions" ? "na" : "todo");
    expect(check(alias,alias)).toBe("todo");
    if (slug === "strikers-club") {
      const old = { ...alias, slug: "strikers-club-steam", installMethod: "steam" as const,
        installConfig: { steam: { appId: "1952920" } }, features: ["Dedicated Servers"] };
      const pro = { ...old, slug: "strikers-club-pro", isDefault: false, type: "enhanced" as const };
      expect(check(old, pro)).toBe("na");
      expect(check({ ...old, verified: false })).toBe("todo");
      expect(check({ ...old, installConfig: {steam: { appId: "999" }} })).toBe("todo");
      expect(check({ ...old, serverName: "Tournament" })).toBe("todo");
      expect(check({ ...old, installConfig: { ...old.installConfig, official_download: { url: review.url } } })).toBe("todo");
      expect(check({ ...old, visibility: "public" })).toBe("todo");
      expect(check(old, { ...old, slug: "new-league" })).toBe("todo");
      expect(computeGameIntegrations({ ...input, editions: [old], hasServerOption: true }, reg)
        .systems.campaigns.status).toBe("todo");
    }
    for (const update of [
      {slug:"private"}, {visibility:"public"}, {isDefault:false}, {verified:false}, {platforms:["Android"]},
      {serverName:"League"}, {installConfig:{steam:{appId:"611500"}}},
      {installConfig:{official_download:{url:review.url},steam:{appId:"123"}}},
      ...[{url:review.url+"beta"}, {fileName:"mod.exe"}, {platformUrls:{linux:"another"}}]
        .map(value=>({installConfig:{official_download:{url:review.url,...value}}})),
    ]) expect(check({...alias,...update} as Edition)).toBe("todo");
    for (const changed of [
      { game:{...g,platforms:[...g.platforms!,"Android"]} }, { hasServerOption:true },
      { editions:[{gameSlug:slug,slug:"private-match"} as Edition] },
      { game:{...g,integrations:{party:{enabled:false}}} },
      ...[{launchArgs:["--tournament"]},{steamAppId:"42"},{urlLinux:"https://example.org/game"},
        {url:base.url+"/new"},{enabled:false}].map(update=>({game:{...g,launcherInstall:{...base,...update}}})),
    ]) expect(computeGameIntegrations({...input,...changed},reg).systems.campaigns.status).toBe("todo");
    expect(computeGameIntegrations(input,{ ...reg, adapter:()=>({...reg.adapter(), partySteps:["Enter code"]}) })
      .systems.campaigns.status).toBe("todo");
    const accepted = {status:"live",source:"Server",detail:"accepted match"} as const;
    expect(computeGameIntegrations({...input,campaign:accepted},reg).campaignReview?.level).toBe("Verified");
  });

it("covers only the two reviewed War Thunder squad clients, never a new server or changed package", () => {
  const slug = "war-thunder";
  const reviewed = audit[slug].reviewedParty;
  const g = game({ slug, platforms:reviewed.platforms, tags:["Online"], features:["Multiplayer"],
    launchMethods:["install"], launcherInstall:{enabled:true,kind:"external",url:reviewed.url} });
  const steps = getMultiplayerAdapter(slug).client?.inGameSteps;
  expect(steps).toEqual(reviewed.steps);
  const registry = {...none,adapter:()=>({registered:true,adapterType:"official" as const,partySteps:steps})};
  const clients = Object.entries(reviewed.clients).map(([key, value]) => ({
    slug:key, gameSlug:slug, platforms:value.platforms, installMethod:value.method,
    installConfig:value.config, verified:true, status:"active", visibility:"public",
  } as Edition));
  const run = (editions:Edition[], hasServerOption=false) =>
    computeGameIntegrations({game:g, editions, modCount:0, hasServerOption}, registry).systems.campaigns.status;
  expect(run([...clients].reverse())).toBe("na");
  expect(run(clients, true)).toBe("todo");
  expect(run([])).toBe("todo");
  expect(run(clients.slice(1))).toBe("todo");
  expect(run([...clients, clients[0]])).toBe("todo");
  for (const changed of [{verified:false}, {platforms:["Windows"]}, {installConfig:{steam:{appId:"22"}}}]) {
    expect(run([{...clients[0],...changed}, ...clients.slice(1)])).toBe("todo");
  }
});

it.each([
  ["dystopia","17580"], ["pirates-vikings-and-knights-ii","17570"],
  ["pre-fortress-2","3555120"], ["zombie-panic","3825360"],
  ["cs2d","666220"], ["soldat","638490"], ["nova-life-amboise","885570"],
])("reviews only the match client of %s for save applicability", (slug,steamAppId) => {
  const g = game({slug,steamAppId,features:["Multiplayer"],launcherInstall:{enabled:true,kind:"external",
    steamAppId,url:"https://store.steampowered.com/app/"+steamAppId+"/"}});
  const input = {game:g,editions:[],modCount:0};
  expect(computeGameIntegrations(input,none).systems.cloudSaves.status).toBe("na");
  for (const change of [
    {game:{...g,steamAppId:"1234"}},
    {game:{...g,launcherInstall:{...g.launcherInstall!,steamAppId:"1234"}}},
    {editions:[{gameSlug:slug,slug:"campaign"} as Edition]},
  ]) expect(computeGameIntegrations({...input,...change},none).systems.cloudSaves.status).toBe("todo");
});

it("distinguishes the Fishing Planet friends room from entry in a scored competition", () => {
  const slug = "fishing-planet";
  const recipe = {enabled:true,kind:"external" as const,url:"https://store.steampowered.com/app/380600/"};
  const g = game({slug,features:["Multiplayer"],tags:["Online"],launcherInstall:recipe});
  const {client,adapterType} = getMultiplayerAdapter(slug);
  const info = {registered:true,adapterType,partySteps:client?.inGameSteps};
  const check = (adapter = info, base = g) => computeGameIntegrations(
    {game:base,editions:[],modCount:0},{...none,adapter:()=>adapter});
  expect(check().systems.campaigns.status).toBe("na");
  expect(check().campaignReview?.data).toBe("Friends Only waterway");
  expect(check({...info,partySteps:["Enter a competition"]}).systems.campaigns.status).toBe("todo");
  expect(check({...info,partySteps:undefined}).systems.campaigns.status).toBe("todo");
  expect(check({...info,registered:false}).systems.campaigns.status).toBe("todo");
  for (const change of [{enabled:false},{url:"https://example.com"},{urlLinux:"https://example.com/other"}]) {
    expect(check(info,{...g,launcherInstall:{...recipe,...change}}).systems.campaigns.status).toBe("todo");
  }
});

it("distinguishes a hidden copy of the official installer from another playable release", () => {
  const slug = "world-of-sea-battle";
  const {steps, url} = audit[slug].reviewedParty;
  const fileName = "WorldOfSeaBattle-Setup.exe";
  const base = game({slug,platforms:["Windows"],features:["Multiplayer"],tags:["Online"],
    launcherInstall:{enabled:true,kind:"direct-installer",url,fileName}});
  const reg = {...none, adapter:()=>({registered:true,adapterType:"official" as const,partySteps:steps})};
  const mirror = {gameSlug:slug,slug:"official",status:"active",type:"official",visibility:"hidden",isDefault:true,
    installMethod:"official_download",installConfig:{official_download:{url,fileName}}} as Edition;
  const check = (editions: Edition[], g = base) =>
    computeGameIntegrations({game:g,editions,modCount:0},reg).systems.campaigns;
  expect(check([mirror])).toEqual(check([]));
  expect(check([mirror])).toMatchObject({status:"na",source:expect.stringContaining("Technical review")});
  const other = url + "?edition=other";
  for (const change of [
    {slug:"alternative"}, {visibility:"public"}, {isDefault:false}, {status:"testing"}, {type:"community"},
    {serverName:"Season 2"}, {platforms:["macos"]}, {installMethod:"playbound_installer"},
    {installConfig:{}}, {installConfig:{official_download:{url:other}}},
    {installConfig:{official_download:{url,fileName:"alternate.exe"}}},
    {installConfig:{official_download:{url,platformUrls:{linux:other}}}},
    {installConfig:{official_download:{url},steam:{appId:"123"}}},
  ]) expect(check([{...mirror,...change} as Edition]).status).toBe("todo");
  expect(check([mirror,{...mirror,slug:"other"}]).status).toBe("todo");
  for (const change of [{launchArgs:["--realm"]}, {urlMac:other}, {url:other}]) {
    expect(check([mirror],{...base,launcherInstall:{...base.launcherInstall!,...change}}).status).toBe("todo");
  }
});

it("recognizes a duplicate hidden browser destination while keeping alternate editions under review", () => {
  const slug = "pixreveal", website = "https://pixreveal.com";
  const base = game({slug,website,platforms:["Web"],browserPlayable:true,launchMethods:["browser"],
    features:["Multiplayer"],tags:["Online"]});
  const mirror = {gameSlug:slug,slug:"browser",status:"active",type:"official",visibility:"hidden",isDefault:true,
    installMethod:"browser",installConfig:{browser:{playUrl:website}}} as Edition;
  const check = (...editions:Edition[]) => computeGameIntegrations({game:base,editions,modCount:0},none).systems.campaigns;
  expect(check(mirror)).toEqual(check());
  for (const change of [
    {visibility:"unlisted"}, {visibility:"public"}, {isDefault:false}, {type:"community"}, {installMethod:"playbound_installer"},
    {installConfig:{}}, {installConfig:{browser:{playUrl:website+"/other"}}},
  ] as Partial<Edition>[]) {
    expect(check({...mirror,...change}).status).toBe("todo");
  }
  expect(check(mirror,{...mirror,slug:"other",isDefault:false}).status).toBe("todo");
});

it("covers the reviewed openMERC builds without claiming gamepad support for the original",()=>{
  const slug="soldier-of-fortune-platinum-edition";
  const base=game({slug,hasControllerSupport:false,controls:{schemes:[{
    scheme:"keyboard",supported:true,bindings:[{action:"Use",input:"E"}],
  }]}});
  const port=toEdition({gameSlug:slug,slug:"openmerc",name:"openMERC",type:"community",status:"active",
    visibility:"public",platforms:["Windows"],hasControllerSupport:true,installMethod:"playbound_installer",
    installConfig:{playbound_installer:{repo:"sidreshot/openMERC",kind:"locate-then-zip",versionLabel:"openMERC 0.2.2"}}});
  const check = (over:Partial<Edition>)=>computeGameIntegrations({game:base,modCount:0,editions:[{...port,...over}]},none).systems.controls;
  expect(check({})).toMatchObject({status:"live",detail:expect.stringContaining("Manual controller setup")});
  expect(launcherEditionControls(slug,port)?.schemes[0]).toMatchObject({
    layout:"Manual layout", bindings:expect.arrayContaining([{action:"Fire · Left mouse", input:"RT"}]),
  });
  expect(launcherEditionControls(slug,{...port,detectedVersion:"v0.2.6"})?.schemes[0].bindings).toContainEqual({action:"Fire",input:"RT"});
  expect(launcherEditionControls(slug,{...port,detectedVersion:"v0.2.7"})).toBeUndefined();
  expect(launcherEditionControls("another-game",port)).toBeUndefined();
  expect(launcherEditionControls(slug,{...port,virtual:true})).toBeUndefined();
  expect(check({detectedVersion:"v0.2.6"}).detail).toContain("Standard Buttons");
  expect(check({detectedVersion:"v0.2.7"}).status).toBe("todo");
  const inherited={...port,platforms:[],detectedVersion:"openMERC v0.2.6"};
  expect(launcherEditionControls(slug,inherited,["Windows"])?.guideMode).toBe("native");
  expect(launcherEditionControls(slug,inherited,["Linux"])).toBeUndefined();
  expect(launcherEditionControls(slug,{...inherited,platforms:["Linux"]},["Windows"])).toBeUndefined();
  expect(launcherEditionControls(slug,{...inherited,detectedVersion:"0.2.6-beta"},["Windows"])).toBeUndefined();
  expect(check({slug:"other"}).status).toBe("todo");
  expect(check({installConfig:{}}).status).toBe("todo");
  expect(base.hasControllerSupport).toBe(false);
});

it("does not offer network campaigns or LAN parties for the single-player OpenCiv3 Dutch 2 release",()=>{
  const g=game({slug:"openciv3",tags:["4X","Turn-Based","Sandbox"],features:["Mod Support","Singleplayer","PlayBound Controller Support"]});
  const report=computeGameIntegrations({game:g,editions:[],modCount:0},none);
  expect(report.systems.campaigns.status).toBe("na");
  expect(report.systems.party.status).toBe("na");
  expect(computeGameIntegrations({game:{...g,features:["LAN Support"]},editions:[],modCount:0},none).systems.campaigns.status).toBe("todo");
});

it.each(["wolfenstein","opentyrian-2000"] as const)("limits the %s result exclusion to the checked LAN builds",slug=>{
  const recipe = {enabled:true,kind:"direct-zip" as const,...audit[slug].lanPackageOnly};
  const g = game({slug,features:["Multiplayer","LAN Support"],tags:[],launcherInstall:recipe});
  const input = {game:g, editions:[], modCount:0};
  const report = computeGameIntegrations(input,none);
  expect(report.systems.campaigns.status).toBe("na");
  expect(report.campaignReview?.level).toBe("Unsupported");
  for (const field of ["url","urlMac","urlLinux","urlWinArm64","urlMacX64","urlLinuxArm64"]) {
    const launcherInstall = {...recipe,[field]:"https://new.test/package.zip"};
    expect(computeGameIntegrations({...input,game:{...g,launcherInstall}},none).systems.campaigns.status).toBe("todo");
  }
  for (const change of [
    {game:{...g,tags:["Online"]}},
    {editions:[{gameSlug:slug,slug:"port"} as Edition]},
    {hasServerOption:true},
  ]) {
    expect(computeGameIntegrations({...input,...change},none).campaignReview).toBeUndefined();
  }
  const campaign = {status:"live",source:"Trusted host",detail:"accepted match"} as const;
  expect(computeGameIntegrations({...input,campaign},none).campaignReview?.level).toBe("Verified");
});

it("offers the SCP desktop layout without claiming native support or replacing custom controls",()=>{
  const base=game({slug:"scp-containment-breach",hasControllerSupport:undefined,features:["Singleplayer"],
    controls:{unlistedControllerSource:"https://www.scpcbgame.com/",schemes:[]}});
  const status = (g:Game) => computeGameIntegrations({game:g,editions:[],modCount:0},none).systems.controls;
  expect(status(base).status).toBe("blocked");
  const guided=withInputGuide(base);
  expect(status(guided)).toMatchObject({status:"live",source:"controls / manualLayout"});
  expect(guided.controls?.manualLayout).toContainEqual({input:"LB",action:"Blink (Space)"});
  expect(guided.controls?.schemes[0].bindings).toContainEqual({input:"Left Shift",action:"Sprint"});
  expect(guided.hasControllerSupport).toBeUndefined();
  expect(guided.controls?.schemes.some(s=>s.scheme==="controller")).toBe(false);
  expect(withInputGuide({...base,slug:"scp-labrat"}).controls?.manualLayout).toBeUndefined();
});

it("holds an announced game's open checks until its release date, then reopens them", () => {
  const input = { game: game({ slug: "witchbrook", features: ["Multiplayer"], controls: undefined }), editions: [], modCount: 0 };
  const before = computeGameIntegrations(input, none, "2027-01-27").systems;
  for (const system of ["cloudSaves", "controls", "campaigns"] as const) {
    expect(before[system]).toMatchObject({ status: "na", notOffered: expect.stringContaining("January 28, 2027") });
  }
  const after = computeGameIntegrations(input, none, "2027-01-28").systems;
  for (const system of ["cloudSaves", "controls", "campaigns"] as const) expect(after[system].status).toBe("todo");
});

it("counts launcher sessions for a game whose PlayBound rooms are private", () => {
  const dedicated = { ...none, dedicatedServer: () => ({ title: "Cube 2", port: 29250, protocol: "udp" }) };
  const counter = (slug: string) => computeGameIntegrations({ game: game({ slug, features: ["Multiplayer"],
    launcherInstall: { enabled: true, kind: "direct-zip", url: "https://x/win.zip", exeHint: "game.exe" } }), editions: [], modCount: 0 }, dedicated).systems.playerCounter;
  expect(counter("cube-2-sauerbraten").detail).toContain("PlayBound launcher only");
  expect(counter("assaultcube").detail).toContain("public PlayBound rooms only");
});
