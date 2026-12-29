import { expect, it } from "vitest";
import type { Edition } from "@/lib/editionTypes";
import { editionReview } from "./experience";

const core = {
  name: "Mr. Boom", slug: "retroarch", status: "active", visibility: "public",
  installMethod: "playbound_installer",
  installConfig: { playbound_installer: { kind: "direct-zip", url: "https://example.org/win.zip" } },
} as Edition;

it("checks managed cores before standalone packages, only for the active public edition", () => {
  const gaps = (edition: Edition, parent = "mrboom") => editionReview([edition], ["macOS", "Linux"], parent).gaps;
  expect(gaps(core)).toEqual([]);
  expect(gaps(core, "other")).toHaveLength(2);
  expect(gaps({...core, slug: "other"})).toHaveLength(2);
  expect(gaps({...core, visibility: "unlisted"})).toHaveLength(2);
  expect(gaps({...core, installConfig: {playbound_installer: {enabled: false}}} as Edition)).toHaveLength(2);
});

it.each([
  ["steam://run/3545060", true],
  ["steam://install/563560", true],
  ["steam://url/CommunityFilePage/1125571106", true],
  ["https://runelite.net/", true],
  ["steam://uninstall/3545060", false],
  ["steam://run/0", false],
  ["steam://run/3545060//args", false],
  ["steam://url/CommunityFilePage/foo", false],
  ["steam://install/123?extra", false],
  ["file:///tmp/game", false],
] as const)("checks external edition target %s", (url, valid) => {
  const edition = { ...core, installMethod: "external_installer", installConfig: { external_installer: {url} } } as Edition;
  expect(editionReview([edition], ["Windows"]).gaps.length).toBe(valid ? 0 : 1);
});
