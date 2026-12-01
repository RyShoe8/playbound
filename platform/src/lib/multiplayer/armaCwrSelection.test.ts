import { expect, it } from "vitest";
import { launcherJoinUrl } from "@/lib/launcher";
import { armaCwrJoinContent, armaCwrServerSelection } from "./armaCwrSelection";

it("web party joins carry the selected ARMA content, including an explicit base game", () => {
  for (const [edition, mods, expected] of [
    ["official", [], "official"], ["fdfmod", [], "fdf-mod-1.3"], ["csla-ii", [], "csla-2.2"],
    ["official", ["arma-cwr-mfcti"], "arma-cwr-mfcti"],
  ] as Array<[string,string[],string]>) {
    const url = new URL(launcherJoinUrl("arma-cold-war-assault-remastered", "127.0.0.1", 1985, "Party", armaCwrJoinContent(edition,mods)));
    expect(url.searchParams.get("gameMod")).toBe(expected);
  }
});

it("public servers select the required edition and mods instead of the leader's previous choice", () => {
  expect(armaCwrServerSelection("fdf-mod-1.3")).toEqual({ editionSlug: "fdfmod", modSlugs: [] });
  expect(armaCwrServerSelection("csla-2.2")).toEqual({ editionSlug: "csla-ii", modSlugs: [] });
  expect(armaCwrServerSelection("mfcti-1.16")).toEqual({ editionSlug: "official", modSlugs: ["arma-cwr-mfcti"] });
  expect(armaCwrServerSelection("ffur-85-2008;mfcti-1.16")).toEqual({ editionSlug: "official", modSlugs: ["arma-cwr-ffur", "arma-cwr-mfcti"] });
  expect(armaCwrServerSelection(null)).toEqual({ editionSlug: "official", modSlugs: [] });
  for (const content of ["unknown-mod", "constructor", "__proto__", "fdf-mod-1.3;csla-2.2", "fdf-mod-1.3;mfcti-1.16", "playbound-aa-1.25p2-ww4;playbound-ww4-2.5-cwr"]) {
    expect(() => armaCwrServerSelection(content)).toThrow();
  }
});
