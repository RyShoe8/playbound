import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/catalog", () => ({ getGame: vi.fn() }));
vi.mock("@/lib/editions", () => ({ listEditionsForGame: vi.fn() }));
vi.mock("@/lib/mods", () => ({ listMods: vi.fn() }));

import { getGame } from "@/lib/catalog";
import { listEditionsForGame } from "@/lib/editions";
import { listMods } from "@/lib/mods";
import { availableCwrContent, CWR_GAME } from "./armaCwrContent";

beforeEach(() => vi.resetAllMocks());

it("does not expose content when the base game is unavailable to the viewer", async () => {
  vi.mocked(getGame).mockResolvedValue(undefined);
  expect(await availableCwrContent(false)).toEqual([]);
  expect(getGame).toHaveBeenCalledWith(CWR_GAME, { includeTesting: false });
  expect(listMods).not.toHaveBeenCalled();
});

it("offers only active approved content and preserves the caller's testing access", async () => {
  vi.mocked(getGame).mockResolvedValue({ slug: CWR_GAME } as never);
  vi.mocked(listEditionsForGame).mockResolvedValue([
    { slug: "fdfmod", name: "FDFMOD", visibility: "public", status: "active" },
    { slug: "csla-ii", name: "CSLA", visibility: "hidden", status: "active" },
    { slug: "csla-ii", name: "CSLA old", visibility: "public", status: "deprecated" },
    { slug: "csla-ii", name: "CSLA future", visibility: "public", status: "coming_soon" },
    { slug: "unapproved", name: "Unapproved", visibility: "public", status: "active" },
  ] as never);
  vi.mocked(listMods).mockResolvedValue([
    { slug: "arma-cwr-mfcti", title: "MFCTI" },
    { slug: "dried-blood", title: "Dried Blood" },
  ] as never);
  expect((await availableCwrContent(true)).map(option => option.key)).toEqual(["official", "fdfmod", "arma-cwr-mfcti"]);
  expect(listEditionsForGame).toHaveBeenCalledWith({ slug: CWR_GAME }, { includeInactive: false });
  expect(listMods).toHaveBeenCalledWith({ baseGameSlug: CWR_GAME, includeTesting: true, view: "card" });
});
