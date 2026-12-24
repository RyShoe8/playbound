import { expect, it } from "vitest";
import { activeDestination, phoneDestination, phoneLinks } from "./previewLinks";

it("keeps friends and party links under Friends on phones", () => {
  expect(phoneLinks.map(([, label]) => label)).toEqual(["Home", "Games", "Friends", "Library"]);
  expect(["/friends", "/party/abc", "/multiplayer", "/games/mindustry", "/"].map(phoneDestination))
    .toEqual(["/friends", "/friends", "/multiplayer", "/discover", "/"]);
  expect(activeDestination("/friends")).toBe("/multiplayer");
});
