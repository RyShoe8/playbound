import { describe, expect, it } from "vitest";
import { helpHtml, showcaseHtml, supportedGames } from "./panelShowcase";
import { panelControls } from "./panelControls";
import { rentalCredential } from "./rentalCredential";
import { editionName, planState, serverStatus } from "./serversPage";

const plan = { slotCapacity: 16, allocatedSlots: 4, runningServers: 1, source: "stripe", status: "active" };
const packages = [{ slots: 8 }, { slots: 16 }, { slots: 24 }];

describe("My Servers plan rules", () => {
  it("counts free slots against a scheduled downgrade", () => {
    expect(planState({ subscription: plan, packages })).toMatchObject({ free: 12, most: 2, cancel: true });
    expect(planState({ subscription: { ...plan, scheduledChange: { targetSlots: 8 } }, packages })).toMatchObject({ free: 4, most: 1, sizes: [] });
  });
  it("offers other sizes only while billing is settled", () => {
    const sizes = (sub: object, more = {}) => planState({ subscription: { ...plan, ...sub }, packages, ...more }).sizes.map((p: { slots: number }) => p.slots);
    expect(sizes({})).toEqual([8, 24]);
    expect(sizes({ cancelAtPeriodEnd: true })).toEqual([]);
    expect(sizes({ status: "past_due" })).toEqual([]);
    expect(sizes({}, { pendingUpgradeSlots: 24 })).toEqual([]);
    expect(planState({ subscription: { ...plan, source: "manual" }, packages })).toMatchObject({ sizes: [], cancel: false });
  });
  it("stops new servers at the saved limit", () => {
    expect(planState({ subscription: plan, limits: { maxSavedServers: 1 }, servers: [{}] }).full).toBe(true);
  });
  it("names statuses and editions", () => {
    expect(serverStatus({ online: true, runtimeState: "pending" })[0]).toBe("Starting");
    expect(serverStatus({ online: false, runtimeState: "failed" })[0]).toBe("Start failed");
    expect(editionName({ gameTitle: "Doom", editionTitle: "Doom — Classic" })).toBe("Classic");
    expect(editionName({ gameTitle: "Doom", editionSlug: null })).toBe("Base game");
  });
  it("asks for a credential only where a game needs one", () => {
    expect(rentalCredential("xonotic")).toBe("");
    expect(rentalCredential("unfortunate-spacemen")).toContain("408900");
  });
});

describe("control panel showcase", () => {
  const game = (key: string, slug: string, panel: string[]) => ({ key, slug, title: slug + " <b>", name: "Base game", edition: "", genres: [], panel });
  const data = {
    games: [game("a:base", "a", ["maps", "players"]), game("a:two", "a", ["maps"]), game("b:base", "b", ["world"]), game("c:base", "c", ["maps"])],
    plans: [{ tier: "basic", region: "x", label: "X", packages: [{ slots: 8, price: 900 }], sizes: { "a:base": [2], "a:two": [2], "b:base": [2] } }],
  };
  it("lists only games on sale and only controls every edition has", () => {
    expect(supportedGames(data).map((g) => [g.slug, g.controls])).toEqual([["a", ["maps"]], ["b", ["world"]]]);
    const html = showcaseHtml(data, { icon: () => "", video: { src: "/v.mp4", poster: "/v.jpg" } });
    expect(html).toContain("All 2 games");
    expect(html).not.toContain("a <b>");
  });
  it("takes each game's controls from its server profile", () => {
    expect(panelControls("xonotic")).toEqual(expect.arrayContaining(["maps", "players", "live"]));
    expect(panelControls("valheim")).toEqual(["world"]);
  });
  it("leaves the My Servers link out on My Servers", () => {
    expect(helpHtml({ discord: "/d" })).not.toContain("My Servers");
  });
});
