import { renderToStaticMarkup } from "react-dom/server";
import { usePathname } from "next/navigation";
import { expect, it, vi } from "vitest";
import { SiteChrome } from "./SiteChrome";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));
vi.mock("@/components/new/NewSiteShell", () => ({ NewSiteShell: () => <nav>PlayBound</nav> }));

it.each(["/", "/discover", "/games/openra", "/games/openra/editions/official", "/games/openra/mods", "/mods/openra-mod"])("uses the shared site navigation on %s", (path) => {
  vi.mocked(usePathname).mockReturnValue(path);
  expect(renderToStaticMarkup(<SiteChrome />)).toBe("<nav>PlayBound</nav>");
});

it.each(["/admin", "/admin/games/openra"])("leaves navigation to the admin workspace on %s", (path) => {
  vi.mocked(usePathname).mockReturnValue(path);
  expect(renderToStaticMarkup(<SiteChrome />)).toBe("");
});
