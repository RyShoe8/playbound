import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import type { CatalogModPublic } from "@/lib/mods";
import { checkedDate, comparison, editionForMod, factsEnabled, modFacts, platformFacts, technicalFacts } from "@/lib/publicFacts";
import { gameOptions, editionOptions, modOptions } from "@/lib/publicFacts/readiness";
import { GameDecision, EditionDecision, ModDecision } from "./DecisionPanel";
import { modOverview } from "@/lib/modOverview";
import { pcCheckHtml } from "../../../public/library-owned/pcCheck.mjs";
import { InstallHealthNotice } from "../InstallHealthNotice";

const save = { path: "%APPDATA%/Example/Saves", verified: "internal check notes" };
const game = {
  slug: "example", title: "Example", platforms: ["Windows", "Linux"],
  launcherInstall: { enabled: true, fixes: { saves: { win32: save } } },
} as Game;
const edition = {
  gameSlug: game.slug, name: "Community", slug: "community", status: "active", visibility: "public",
  installMethod: "playbound_installer", type: "community", installConfig: { playbound_installer: { requiresBaseDir: true } },
} as Edition;
const base = { ...edition, virtual: true, name: "Official", slug: "official", type: "official", installConfig: {} } as Edition;
const mod = { title: "Map pack", slug: "maps", baseGameSlug: game.slug, editionSlug: "community" } as CatalogModPublic;

describe("public catalog facts", () => {
  it("explains how to meet up and which save files to copy without exposing launcher templates", () => {
    const example = { ...game, slug:"ark-survival-evolved", launcherInstall:{
      kind:"external", enabled:true, fixes:{saves:{win32:{verified:"internal check notes",path:{directory:{ancestor:"{exeDir}",marker:"Binaries/Win64/ShooterGame.exe",child:"Saved/SavedArksLocal"},
        files:["*.ark","*.arkprofile","*.arktribe"]}}}}
    }} as Game;
    const html=renderToStaticMarkup(<GameDecision game={example} editions={[]} />);
    expect(html).toContain("Join ARK");
    expect(html).toContain("Unofficial");
    expect(html).toContain("Saved → SavedArksLocal");
    expect(html).toContain("files ending in .ark, .arkprofile");
    expect(html).not.toMatch(/Party presence|\{exeDir\}|\*\.ark|Listed download/);
  });

  it("automatically shows useful facts in production and withdraws sparse panels", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PLAYBOUND_FACT_GAMES", undefined);
    try {
      expect(factsEnabled(game.slug)).toBe(true);
      const sparse = { slug: game.slug, title: game.title, platforms: ["Windows"] } as Game;
      expect(renderToStaticMarkup(<GameDecision game={sparse} editions={[]} />)).toBe("");
      expect(gameOptions({ ...sparse, sizeMB: 30 }, []).ready).toBe(true);
      expect(gameOptions({ ...sparse, sizeMB: 0 }, []).ready).toBe(false);
      expect(gameOptions(game, []).ready).toBe(true);
      expect(editionOptions(sparse, { ...edition, installConfig: {}, installMethod: undefined } as unknown as Edition, []).ready).toBe(false);
      expect(editionOptions(sparse, edition, []).ready).toBe(true);
      vi.stubEnv("PLAYBOUND_FACT_GAMES", "");
      expect(factsEnabled(game.slug)).toBe(false);
    } finally { vi.unstubAllEnvs(); }
  });

  it("withholds placeholder-only mods and distinguishes listed platforms from tested support", () => {
    const sparse = { ...mod, editionSlug: null, downloadKind: "external" as const, sizeMB: 0 };
    expect(modOptions(sparse).ready).toBe(false);
    expect(modOptions({ ...sparse, compatibility: "Unknown" }).ready).toBe(false);
    expect(modOptions({ ...sparse, compatibility: "Requires the original files" }).ready).toBe(true);
    const scoped = { ...mod, platforms: ["Linux" as const] };
    expect(modOptions(scoped, game).rows.flat()).not.toContain("Where you can use both");
    const result = modOptions(scoped, game, { ...edition, platforms: ["Windows"] });
    expect(JSON.stringify(result)).toContain("couldn’t find a platform they have in common");
    expect(JSON.stringify(result)).toContain("Install the original game first.");
    expect(JSON.stringify(modOptions({ ...sparse, sourceReviewStatus: "unverified", sizeMB: 45 }))).not.toContain("45 MB");
  });

  it("links public edition manuals without leaking credentials or signed links", () => {
    const reference = (wiki: string) => editionOptions(game, { ...edition, links: { ...edition.links, wiki } }, []).reference;
    expect(reference("https://example.org/manual.pdf?t=173")?.label).toContain("PDF");
    for (const url of ["javascript:void(0)", "https://a:b@example.org/", "https://example.org/?token=secret"])
      expect(reference(url)).toBeUndefined();
  });

  it("assigns all surfaces in a family together", () => {
    expect(factsEnabled("example", "one, example")).toBe(true);
    expect(factsEnabled("exam", "example")).toBe(false);
    expect(factsEnabled("example", "")).toBe(false);
    expect(factsEnabled("example", "*")).toBe(true);
  });

  it("omits sparse comparison tables, duplicate destinations and hidden choices", () => {
    expect(comparison(game, [base, base, { ...edition, visibility: "unlisted" },
      { ...edition, status: "archived" }, { ...edition, gameSlug: "other" }])).toBeUndefined();
    expect(comparison(game, [base, edition])?.choices.map(c => c.href)).toEqual([
      "/games/example", "/games/example/editions/community",
    ]);
  });

  it("does not link an invalid, hidden or retired mod target", () => {
    expect(editionForMod(mod, game, [{ ...edition, visibility: "hidden" }])).toBeUndefined();
    expect(editionForMod(mod, game, [{ ...edition, status: "deprecated" }])).toBeUndefined();
    expect(editionForMod({ ...mod, baseGameSlug: "other" }, game, [edition])).toBeUndefined();
  });

  it("resolves per-OS opt-outs, edition key replacement and external launch paths", () => {
    expect(platformFacts({ saves: { default: save, linux: false } }, game.platforms).saves.map(s => s.system)).toEqual(["Windows"]);
    expect(technicalFacts(game, { ...edition, installMethod: "browser" }).saves).toEqual([]);
    expect(technicalFacts(game, { ...edition, installConfig: {
      playbound_installer: { ...edition.installConfig.playbound_installer!, fixes: { saves: { linux: false } } },
    } }).saves).toEqual([]);
    expect(technicalFacts(game, { ...edition, platforms: ["Linux"] }).saves).toEqual([]);
  });

  it("does not leak machine paths, dynamic selectors or traversal", () => {
    for (const path of ["C:/Users/Private/save", "/home/user/game", "{installDir}/../secret", "%APPDATA%/a?token=x",
      ["{installDir}/ok", "/home/user"], { parents: "%APPDATA%", child: "saves" }]) {
      expect(platformFacts({ saves: { ...save, path } }, game.platforms).saves).toEqual([]);
    }
  });

  it("reports filtered files and account selection without exposing selectors", () => {
    const saves = (path: unknown) => platformFacts({ saves: { ...save, path } } as Parameters<typeof platformFacts>[0], ["Windows"]).saves;
    expect(saves({ directory: save.path, files: ["*.sav","players/*.dat"] })[0].included).toEqual(["*.sav","players/*.dat"]);
    expect(saves({ directory: save.path, files: ["../secret"] })[0].included).toBeUndefined();
    const account = saves({ directory: { requires: "steam-account-root", path: "sensitive" }, files: ["*.sav"] });
    expect(account[0].selection).toContain("Steam account");
    expect(JSON.stringify(account)).not.toContain("sensitive");
    expect(saves({ directory: { requires: "picked-world" } })[0].selection).toContain("picker");
  });

  it("describes graphics and runner preferences only for matching systems", () => {
    const facts = platformFacts({
      graphics: { win32: { wrapper: "dgvoodoo", api: "directdraw", arch: "x86" } },
      compatibility: { linux: { preferredRunners: ["proton", "wine"] } },
    }, ["Linux"]);
    expect(facts.setup).toEqual([{ system: "Linux", detail: "To run the game, try Proton, then Wine." }]);
  });

  it("expires version checks and withholds held releases", () => {
    const now = Date.parse("2026-01-05T00:00:00Z");
    expect(checkedDate("updated", "2026-01-01", now)).toBe("2026-01-01");
    for (const date of ["2025-12-31", "2026-01-06", "invalid"]) expect(checkedDate("ok", date, now)).toBeUndefined();
    expect(checkedDate("skipped", "2026-01-05", now)).toBeUndefined();
    const held = modFacts({ ...mod, sourceReviewStatus: "unverified", detectedVersion: "private-build",
      versionCheckStatus: "ok", lastVersionCheckAt: "2026-01-04" }, now);
    expect(JSON.stringify(held)).not.toContain("private-build");
  });

  it("keeps download checks distinct from gameplay and suppresses raw diagnostics", () => {
    const html = (status: string) => renderToStaticMarkup(<InstallHealthNotice game={{ ...game,
      launcherInstall: { ...game.launcherInstall!, versionCheckStatus: status, lastVersionCheckAt: new Date(), versionCheckNote: "secret" } }} />);
    expect(html("ok")).toContain("We checked the download link on");
    expect(html("ok")).not.toContain("Verified working");
    expect(html("broken")).not.toContain("secret");
  });

  it("server renders linkable answers, safe paths and semantic comparisons", () => {
    const html = renderToStaticMarkup(<GameDecision game={game} editions={[base, edition]} />);
    expect(html).toContain('id="edition-comparison"');
    expect(html).toContain('scope="col"');
    expect(html).toContain('scope="row"');
    expect(html).toContain("Press Windows + R");
    expect(html).toContain("Example → Saves");
    expect(html).not.toContain(save.verified);
    expect(html).toContain("Install the original game first.");
    expect(html).toContain("/standards#catalog-evidence");
  });

  it("keeps the game, edition and mod linked", () => {
    const page = renderToStaticMarkup(<EditionDecision game={game} edition={edition} siblings={[base]} />);
    expect(page).toContain("/games/example#edition-comparison");
    const pack = { ...mod, hardwareRequirements: { additional: { ramMB: 4096 } } };
    const html = renderToStaticMarkup(<ModDecision game={game} editions={[edition]} mod={pack} />);
    const overview = modOverview(game, pack, edition)!;
    expect(overview.editionSlug).toBe("community");
    expect(overview.modSlugs).toEqual(["maps"]);
    expect(pcCheckHtml(overview.listing)).toContain("4 GB");
    expect(html).not.toContain("4 GB");
    expect(html).toContain("/games/example/editions/community");
    expect(html).toContain("We haven’t confirmed which versions");
  });
});
