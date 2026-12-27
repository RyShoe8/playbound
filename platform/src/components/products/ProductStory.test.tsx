import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import ControlsPage from "@/app/controls/page";
import { PartyDemo } from "./PartyDemo";
import PulsePage from "@/app/pulse/page";
import LauncherPage from "@/app/launcher/page";

vi.mock("next/cache", async importOriginal => ({ ...await importOriginal<typeof import("next/cache")>(), cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/catalog", () => ({ listGames: async () => [] }));
vi.mock("@/lib/catalogFeatures", () => ({ catalogFeatures: async () => ({
  installable: [{ title: "Sample", slug: "sample" }],
  enhancements: [{ key: "cloud_saves", title: "Cloud saves", pitch: "Backup", count: 1,
    examples: [{ slug: "sample", title: "Sample" }] }],
}) }));
vi.mock("@/components/LauncherHeroDownload", () => ({ LauncherHeroDownload: () => null }));

it("lets visitors preview the party and controller without launching a game", () => {
  expect(renderToStaticMarkup(<PartyDemo/>)).toContain("2 of 3 ready");
  expect(renderToStaticMarkup(<ControlsPage/>)).toContain("Try A");
});

it("keeps the launcher film on demand and links game-specific setup and installation", async () => {
  const html = renderToStaticMarkup(await LauncherPage());
  expect(html).toContain('preload="none"');
  expect(html).toContain('/products/launcher.mp4');
  expect(html).toContain('id="enhancements"');
  expect(html).toContain('href="/games/sample#playbound-enhancements"');
  expect(html).toContain('href="playbound://install/sample"');
});

it("labels Pulse as an example and never connects to a game", () => {
  const html = renderToStaticMarkup(<PulsePage/>);
  expect(html).toContain("Illustrative data");
  expect(html).toContain("Preview");
  expect(html).toContain("26 ms");
  expect(html).not.toContain("playbound://");
});
