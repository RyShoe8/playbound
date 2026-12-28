import { pcCheckHtml, pcListing } from "../../../public/library-owned/pcCheck.mjs";
import { evaluateCompatibility } from "@/lib/hardware/compatibility";
import { checkDisplay } from "@/lib/hardware/display";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import type { CatalogModPublic } from "@/lib/mods";
import { modOverview } from "@/lib/modOverview";
import { GameSoundtrack } from "../GameSoundtrack";
import { SystemRequirements, PerformancePanel } from "./SystemRequirements";

vi.mock("next-auth/react", () => ({useSession: () => ({ status: "loading" })}));
vi.mock("@/lib/telemetry", () => ({useTelemetry: () => ({ track: vi.fn() })}));

const game = {
  slug: "example", title: "Example",
  systemRequirements: { min: "2 GB RAM · 1 GB storage", recommended: "4 GB RAM" },
  hardwareRequirements: { min: { ramMB: 2048, storageMB: 1024, gpuText: "OpenGL" } },
} as Game;

it("keeps a single set of specs with one device check and source disclosure", () => {
  const html = renderToStaticMarkup(<SystemRequirements game={game} showDetails />);
  expect(html.match(/Will this game run/g)).toHaveLength(1);
  expect(html.match(/id="system-requirements"/g)).toHaveLength(1);
  expect(html).toContain("2 GB RAM · 1 GB storage · OpenGL");
  expect(html).not.toMatch(/2048 MB|1024 MB/);
  expect(html).toContain("Where these numbers come from");
});

it("uses edition text first and credits inherited values individually", () => {
  const edition = { slug: "modded", requirements: { min: "3 GB RAM" } } as Edition;
  const html = renderToStaticMarkup(<SystemRequirements game={game} edition={edition} showDetails={false} />);
  expect(html).toContain("3 GB RAM");
  expect(html).toContain("4 GB RAM");
  expect(html).not.toContain("2 GB RAM");
  expect(html.match(/Base game requirements from Example/g)).toHaveLength(1);
  expect(html).toContain("Will this game run?");
});

it("does not import hardware targets from an unrelated listing game", () => {
  const edition = {
    slug: "conversion", installMethod: "external_installer",
    installConfig: { external_installer: { requiredGameSlug: "another-engine" } },
    requirements: { min: "OpenGL 3.1 or newer" }, hardwareRequirements: { min: { gpuText: "OpenGL 3.1" } },
  } as Edition;
  const html = renderToStaticMarkup(<SystemRequirements game={game} edition={edition} showDetails />);
  expect(html).toContain("OpenGL 3.1 or newer");
  expect(html).not.toMatch(/GB RAM|storage|free space|Base game requirements|Recommended/);
});

it("does not append conflicting device estimates to an authored requirement", () => {
  const html = renderToStaticMarkup(<SystemRequirements showDetails game={{ ...game,
    systemRequirements: { min: "Windows · 500 MB RAM · ~300 MB disk", recommended: "" },
    hardwareRequirements: { min: { ramMB: 512, storageMB: 300, cpuText: "Any dual-core" } },
  }} />);
  expect(html).toContain("Windows · 500 MB RAM · ~300 MB disk · Any dual-core");
  expect(html).not.toMatch(/512 MB|300 MB storage/);
});

it("reports the missing graphics check once without repeating measured requirements", () => {
  const listing = pcListing({
    min: "Windows 10, 1.8 GHz CPU, 2 GB RAM, DirectX 9.0c compatible graphics and 4 GB free.",
    recommended: "Recommended specifications have not been published.",
  }, null, [["Minimum", "1.8 GHz · 2 GB RAM · 3.9 GB of free space · dx9"]]);
  const result = evaluateCompatibility({
    osFamily: "windows", ramMB: 16316, storageMB: 14214,
    gpuDisplay: "NVIDIA GeForce GTX 1650", cpuDisplay: "Intel Core i3-10100F",
  }, {min: {os: ["windows"], storageMB: 4000, ramMB: 2048, apis: ["dx9"]}});
  const html = pcCheckHtml(listing, checkDisplay(result));
  expect(html.match(/Meets minimum/g)).toHaveLength(2);
  expect(html).toContain("DirectX 9 support hasn’t been verified on this PC.");
  expect(html).toContain("DirectX 9.0c compatible graphics");
  expect(html).toContain("Windows 10");
  expect(html).toContain("1.8 GHz CPU");
  expect(html).toContain("GTX 1650");
  expect(html).toContain("13.88 GB");
  expect(html).not.toMatch(/dx9|Recommended|4 GB free|Need More Intel|2 GB RAM|of free space/i);
  const plain = pcCheckHtml(listing);
  expect(plain).toContain("4 GB free");
  expect(plain).not.toMatch(/3.9 GB|dx9|Recommended/i);
});

it("escapes authored specs and driver names and retains real warnings", () => {
  const listing = pcListing({min: "<script>run()</script>, 8 GB RAM, SSD required"});
  const result = evaluateCompatibility({gpuDisplay: '<img src=x onerror="alert()">', ramMB: 2048},
    {min: {ramMB: 8192}});
  const html = pcCheckHtml(listing, checkDisplay(result));
  expect(html).not.toMatch(/<img|<script/);
  expect(html).toContain("&lt;img");
  expect(html).toContain("SSD required");
  expect(html).toContain("6 GB short");
  expect(html).toContain("Below minimum");
});

const pack = { slug: "map-pack", title: "Map pack", baseGameSlug: game.slug } as CatalogModPublic;
const score = { composers: ["Example Composer"], links: [], summary: null, includedWithGame: null, includedNote: null };

it("labels the parent game's PC result and score when a mod supplies neither", () => {
  const overview = modOverview({ ...game, soundtrack: score }, pack)!;
  const html = renderToStaticMarkup(<>
    <PerformancePanel gameSlug={game.slug} {...overview} />
    <GameSoundtrack {...overview.soundtrack!} />
  </>);
  expect(html).toContain("Checks Example only");
  expect(html).toContain("Base game · Example");
  expect(html).toContain("Example Composer");
  expect(overview.modSlugs).toBeUndefined();
  expect(modOverview(game, pack)?.soundtrack).toBeNull();
});

it("prefers an edition score and avoids substituting an unrelated game", () => {
  const scoped = { ...pack, editionSlug: "conversion" };
  const parent = { ...game, soundtrack: score };
  const edition = { slug: "conversion", name: "Conversion", installMethod: "external_installer",
    installConfig: { external_installer: { requiredGameSlug: "another-game" } } } as Edition;
  expect(modOverview(parent, scoped)).toBeNull();
  expect(modOverview(parent, scoped, edition)?.soundtrack).toBeNull();
  expect(modOverview(parent, scoped, { ...edition, soundtrack: score })?.soundtrack)
    .toMatchObject({ title: "Conversion", source: "Edition" });
});

it("keeps the game storage floor when the mod raises RAM over a text-only game", () => {
  const overview = modOverview({ ...game, hardwareRequirements: undefined }, {
    ...pack, hardwareRequirements: { additional: { ramMB: 8192 } }
  })!;
  const html = renderToStaticMarkup(<PerformancePanel gameSlug={game.slug} {...overview} />);
  expect(html).toContain("8 GB RAM");
  expect(html).not.toContain("2 GB RAM");
  expect(html).toContain("1 GB of free space");
});
