import { expect, it } from "vitest";
import { fitsGroup, pickHistory, pickReason } from "../../public/library-owned/discoveryPick.mjs";
import { toDiscoverListingGame } from "./discoverListing";
import { games } from "./data/games";

const rows = Array.from({ length: 10 }, (_, i) => ({ slug: "g" + i, title: "Game " + i }));

it("uses only known party routes and confirmed player limits", () => {
  const game = { partyLaunchable: true, maxPlayers: 4 };
  expect(fitsGroup(game, 4)).toBe(true);
  expect(fitsGroup(game, 5)).toBe(false);
  expect(fitsGroup({ ...game, partyLaunchable: false }, 2)).toBe(false);
  for (const maxPlayers of [0, undefined, null, NaN, 3.5, Infinity]) {
    expect(fitsGroup({ ...game, maxPlayers }, 2)).toBe(false);
  }
  const listed = toDiscoverListingGame({
    ...games[0],
    ...game,
    features: ["Controller"],
    hasControllerSupport: false,
  });
  expect(fitsGroup(listed, 4)).toBe(true);
  expect(listed.hasControllerSupport).toBe(false);
  expect(pickReason({ ...game, multiPassExclusive: true }, { groupSize: 4, access: "FREE" })).toBe(
    "Fits 4 players · MultiPass exclusive",
  );
});

it("rotates through distinct visible results, honoring rank without changing the sort", () => {
  const picker = pickHistory(() => 0.9999);
  picker.update([...rows, ...rows], "team");
  expect(picker.count).toBe(10);
  expect(picker.current()).toBeUndefined();
  const choices = [];
  for (let i = 0; i < 10; i++) {
    picker.next();
    choices.push(picker.current()?.slug);
  }
  expect(choices[0]).toBe("g5");
  expect(new Set(choices)).toHaveLength(10);
  expect(rows.map((r) => r.slug)).toEqual(Array.from({ length: 10 }, (_, i) => "g" + i));
  picker.next();
  expect(picker.current()?.slug).not.toBe(choices.at(-1));
  picker.undo();
  expect(picker.current()?.slug).toBe(choices.at(-1));
});

it("replaces stale rows and never restores a hidden build on Undo or a changed query", () => {
  const picker = pickHistory(() => 0);
  picker.update(rows, "all");
  picker.next();
  picker.next();
  picker.next();
  picker.update([rows[0], { ...rows[2], title: "Updated" }], "all");
  expect(picker.current()?.title).toBe("Updated");
  picker.undo();
  expect(picker.current()?.slug).toBe("g0");
  picker.update(rows.slice(1), "all");
  expect(picker.current()).toBeUndefined();
  expect(picker.canUndo).toBe(false);
  picker.next();
  picker.update(rows, "controller");
  expect(picker.current()).toBeUndefined();
});

it("keeps edition identities distinct and excludes pending, testing and malformed destinations", () => {
  const edition = (name: string) => ({
    slug: "demo/editions/" + name,
    title: name,
    parentGameSlug: "demo",
    editionSlug: name,
  });
  const picker = pickHistory(() => 0);
  const valid = [edition("blue"), edition("green")];
  const blocked = [
    { ...rows[0], pending: true },
    { ...rows[1], status: "draft" },
    { ...rows[2], testing: true },
    { ...rows[3], slug: "../other" },
    { ...edition("pink"), editionSlug: "red" },
  ];
  picker.update([...blocked, ...valid], "builds");
  expect(picker.count).toBe(2);
  picker.next();
  expect(picker.current()).toBe(valid[0]);
  picker.next();
  expect(picker.current()).toBe(valid[1]);
  picker.update(blocked, "builds");
  picker.next();
  expect(picker.current()).toBeUndefined();
});
