import { expect, it, vi } from "vitest";
import { hasGameFrame } from "./SiteChrome";

vi.mock("@/components/new/NewSiteShell", () => ({ NewSiteShell: () => null }));

it.each(["/games/openra", "/games/openra/editions/official"])("frames %s", (path) => {
  expect(hasGameFrame(path)).toBe(true);
});

it.each(["/", "/games", "/games/openra/mods", "/games/openra/editions", "/admin/games/openra"])("leaves %s unframed", (path) => {
  expect(hasGameFrame(path)).toBe(false);
});
