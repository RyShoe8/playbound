import { describe, it, expect } from "vitest";
import {
  activeSection,
  childrenFor,
  gameSlugFromPath,
  inSection,
  links,
} from "./AdminNav";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * The admin nav is only reachable behind auth, so its behaviour is asserted
 * here rather than by clicking through it.
 *
 * The shape that matters: one stable top row of sections, and a second row
 * carrying only the current section's children. Children leaking into the top
 * row is the regression this guards — that is what it did before.
 */

/** What the top row renders for a route. */
function topRow(pathname: string) {
  return links.map((item) => ({
    label: item.label,
    active: inSection(pathname, item),
  }));
}

/** What the second row renders, or null when there is no subnav. */
function subRow(pathname: string) {
  const section = activeSection(pathname, gameSlugFromPath(pathname));
  if (!section) return null;
  return {
    section: section.item.label,
    children: section.children.map((c) => ({
      label: c.label,
      href: c.href,
      active: c.match(pathname),
    })),
  };
}

describe("admin nav structure", () => {
  it("does not prefetch every dynamic admin destination", () => {
    const source = readFileSync(path.join(process.cwd(), "src", "components", "shell", "AdminNav.tsx"), "utf8");
    expect(source).toContain('<Link href={href} prefetch={false}');
  });

  it("has six sections in the top row", () => {
    expect(links.map((l) => l.label)).toEqual(["Inbox", "Catalog", "Play", "Content", "Commerce", "Ops"]);
  });

  it("keeps the top row identical on every route", () => {
    // A section opening must not add, remove or reorder top-row entries.
    const baseline = topRow("/admin/users").map((i) => i.label);
    for (const path of [
      "/admin",
      "/admin/inbox",
      "/admin/games",
      "/admin/games/mods",
      "/admin/collections",
      "/admin/ops",
      "/admin/feedback",
      "/admin/bugs",
      "/admin/download-mirrors",
      "/admin/games/openra/edit",
      "/admin/ecommerce",
      "/admin/gear",
      "/admin/connect/game-servers",
      "/admin/hosting",
      "/admin/blog",
    ]) {
      expect(topRow(path).map((i) => i.label), `for ${path}`).toEqual(baseline);
    }
  });

  it("keeps the review queue in Catalog and highlights only the current tool", () => {
    const row = subRow("/admin/catalog-evidence");
    expect(row?.section).toBe("Catalog");
    expect(row?.children.filter(child => child.active).map(child => child.label)).toEqual(["Catalog evidence"]);
  });

  it("puts reference data and the integration grid under Catalog", () => {
    expect(subRow("/admin/games")).toMatchObject({
      section: "Catalog",
      children: [
        { label: "Mods" },
        { label: "Editions" },
        { label: "Catalog evidence", href: "/admin/catalog-evidence", active: false },
        { label: "Add Games" },
        { label: "Integration Status" },
        { label: "Control Profiles" },
        { label: "Flight Devices" },
        { label: "Developers" },
        { label: "Collections" },
        { label: "Mod Classifications" },
        { label: "Discord" },
      ],
    });
  });

  it("puts every queue waiting on a person under Inbox", () => {
    expect(subRow("/admin/inbox")).toMatchObject({
      section: "Inbox",
      children: [
        { label: "Overview", href: "/admin/inbox" },
        { label: "Bugs", href: "/admin/bugs" },
        { label: "Versions", href: "/admin/version-issues" },
        { label: "Submissions", href: "/admin/submissions" },
        { label: "Feedback", href: "/admin/feedback" },
        { label: "Editorial Reviews", href: "/admin/editorial-reviews" },
      ],
    });
  });

  it("puts parties, servers, hosting, streaming and events under Play", () => {
    expect(subRow("/admin/connect/game-servers")).toMatchObject({
      section: "Play",
      children: [
        { label: "Parties", href: "/admin/connect/parties" },
        { label: "Game Servers", href: "/admin/connect/game-servers" },
        { label: "Multi Pass", href: "/admin/multi-pass" },
        { label: "Hosting", href: "/admin/hosting" },
        { label: "Streaming", href: "/admin/connect/streaming" },
        { label: "Events", href: "/admin/events" },
      ],
    });
  });

  it("puts stores, offers, discounts, gear and hardware under Commerce", () => {
    expect(subRow("/admin/ecommerce")?.children.map((c) => c.label)).toEqual([
      "Overview", "Stores", "Free Offers", "Store Discounts", "Gear", "Hardware",
    ]);
  });

  it("puts the dashboard, analytics, users and tooling under Ops", () => {
    expect(subRow("/admin")?.children.map((c) => c.href)).toEqual([
      "/admin", "/admin/analytics", "/admin/ops", "/admin/users", "/admin/access-audit", "/admin/download-mirrors", "/admin/cloud-save-storage",
    ]);
  });
});

describe("admin nav active state", () => {
  it("lights the section in the top row and the page in the second", () => {
    const lit = (path: string) => ({
      top: topRow(path).filter((i) => i.active).map((i) => i.label),
      sub: (subRow(path)?.children ?? []).filter((c) => c.active).map((c) => c.label),
    });

    expect(lit("/admin")).toEqual({ top: ["Ops"], sub: ["Dashboard"] });
    expect(lit("/admin/bugs")).toEqual({ top: ["Inbox"], sub: ["Bugs"] });
    expect(lit("/admin/feedback")).toEqual({ top: ["Inbox"], sub: ["Feedback"] });
    expect(lit("/admin/users")).toEqual({ top: ["Ops"], sub: ["Users"] });
    expect(lit("/admin/collections")).toEqual({ top: ["Catalog"], sub: ["Collections"] });
    expect(lit("/admin/games")).toEqual({ top: ["Catalog"], sub: [] });
    expect(lit("/admin/free-offers")).toEqual({ top: ["Commerce"], sub: ["Free Offers"] });
    expect(lit("/admin/gear/new")).toEqual({ top: ["Commerce"], sub: ["Gear"] });
    expect(lit("/admin/events")).toEqual({ top: ["Play"], sub: ["Events"] });
    expect(lit("/admin/pb-games/hyperdisc/mixtapes")).toEqual({ top: ["Content"], sub: ["HyperDisc"] });
  });

  it("lights exactly one top-row section per route", () => {
    for (const path of [
      "/admin",
      "/admin/inbox",
      "/admin/games",
      "/admin/games/mods",
      "/admin/collections",
      "/admin/ops",
      "/admin/feedback",
      "/admin/bugs",
      "/admin/version-issues",
      "/admin/download-mirrors",
      "/admin/users",
      "/admin/ecommerce",
      "/admin/free-offers",
      "/admin/hosting",
      "/admin/weekly",
      "/admin/games/openra/status",
    ]) {
      expect(topRow(path).filter((i) => i.active), `for ${path}`).toHaveLength(1);
    }
  });

  it("treats the old /admin/mods address as being on Mods", () => {
    const row = subRow("/admin/mods");
    expect(row?.section).toBe("Catalog");
    expect(row?.children.filter((c) => c.active).map((c) => c.label)).toEqual(["Mods"]);
  });

  it("shows the game workspace tabs inside a game", () => {
    const row = subRow("/admin/games/openra/editorial");
    expect(row?.children.map((c) => [c.label, c.href])).toEqual([
      ["All Games", "/admin/games"],
      ["Status", "/admin/games/openra/status"],
      ["Details", "/admin/games/openra/edit"],
      ["Editorial", "/admin/games/openra/editorial"],
      ["Install & launch", "/admin/games/openra/install"],
      ["Multiplayer", "/admin/games/openra/multiplayer"],
      ["Editions", "/admin/games/openra/editions"],
      ["Mods", "/admin/games/openra/mods"],
    ]);
    expect(row?.children.filter((c) => c.active).map((c) => c.label)).toEqual(["Editorial"]);
    expect(subRow("/admin/games/openra/editions/new")?.children.filter((c) => c.active).map((c) => c.label)).toEqual(["Editions"]);
  });

  it("does not mistake a nav route for a game slug", () => {
    expect(gameSlugFromPath("/admin/games/mods")).toBeNull();
    expect(gameSlugFromPath("/admin/games/editions")).toBeNull();
    expect(gameSlugFromPath("/admin/games/mod-classifications")).toBeNull();
    expect(gameSlugFromPath("/admin/games/integrations")).toBeNull();
    expect(gameSlugFromPath("/admin/games/discord")).toBeNull();
    expect(gameSlugFromPath("/admin/games/new")).toBeNull();
    expect(gameSlugFromPath("/admin/games/openra/edit")).toBe("openra");
  });

  it("does not let the dashboard claim every admin route", () => {
    expect(inSection("/admin/games", links.find((l) => l.label === "Ops")!)).toBe(false);
    expect(childrenFor(links[0], null).length).toBeGreaterThan(0);
  });
});
