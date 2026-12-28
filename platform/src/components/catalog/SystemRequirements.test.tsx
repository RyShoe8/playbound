import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";
import { SystemRequirements } from "./SystemRequirements";

vi.mock("@/components/hardware/GameHardwareCompatibility", () => ({
  GameHardwareCompatibility: ({ editionSlug }: { editionSlug?: string }) => <div data-device={editionSlug || "game"} />,
}));

const game = {
  slug: "example", title: "Example",
  systemRequirements: { min: "2 GB RAM · 1 GB storage", recommended: "4 GB RAM" },
  hardwareRequirements: { min: { ramMB: 2048, storageMB: 1024, gpuText: "OpenGL" } },
} as Game;

it("keeps a single set of specs with one device check and source disclosure", () => {
  const html = renderToStaticMarkup(<SystemRequirements game={game} showDetails />);
  expect(html.match(/System requirements/g)).toHaveLength(1);
  expect(html.match(/data-device=/g)).toHaveLength(1);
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
  expect(html).toContain('data-device="modded"');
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
