import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { estimate, currentFit, licenses, optionSupport } from "./planner";
import { plans } from "../selfHosted/registry";
it("keeps pricing in sync with software entitlements", () => {
  expect(
    licenses.map((x) => ({
      machines: x.machines,
      monthly: Math.round(x.monthly * 100),
      yearly: x.annual * 100,
    })),
  ).toEqual(plans);
});
it("checks existing allocations, running rooms and scheduled downgrades", () => {
  const me = {
    subscription: {
      status: "active",
      slotCapacity: 16,
      allocatedSlots: 10,
      runningServers: 1,
    },
    games: [{ profileKey: "a", sizes: [4, 8] }],
  };
  expect(currentFit(me, [a], true)?.slots).toBe(4);
  expect(currentFit(me, [a, a], true)).toBeNull();
  expect(
    currentFit(
      {
        ...me,
        subscription: {
          ...me.subscription,
          scheduledChange: { targetSlots: 8 },
        },
      },
      [a],
      true,
    ),
  ).toBeNull();
  expect(
    currentFit(
      { ...me, subscription: { ...me.subscription, runningServers: 2 } },
      [a],
      true,
    ),
  ).toBeNull();
});
const sample = { cores: 1, ram: 2, players: 6 };
const data = {
  games: [
    { key: "a", sample },
    { key: "b:edition", sample },
  ],
  plans: [
    {
      tier: "basic",
      region: "a",
      label: "Dallas",
      packages: [4, 8, 12, 16, 24].map((slots) => ({
        slots,
        price: slots * 100,
      })),
      sizes: { a: [2, 3, 4, 5, 6, 7, 8], "b:edition": [4, 8] },
    },
  ],
};
const a = { key: "a", players: 4, count: 1 };
const b = { ...a, key: "b:edition" };
it("respects concurrent server limits separately from the slot budget", () => {
  expect(estimate(data, [a, b])?.arena).toMatchObject({
    slots: 12,
    slotsUsed: 8,
  });
  expect(estimate(data, [a, b], false)?.arena?.slots).toBe(4);
  expect(estimate(data, [{ ...a, count: 3 }])?.arena?.slots).toBe(24);
});
it("uses only current offers, permitted allocations and matching regions", () => {
  expect(estimate(data, [{ ...b, players: 5 }])?.arena?.slots).toBe(8);
  expect(estimate(data, [{ ...a, players: 9 }])?.arena).toBeUndefined();
  expect(estimate(data, [a], true, null, "other")?.arena).toBeUndefined();
  expect(estimate(data, [{ ...a, key: "b" }])).toBeNull();
  expect(estimate(data, [{ ...a, players: 0 }])).toBeNull();
});
it("reserves headroom and refuses to extrapolate above measured player loads", () => {
  const hw = { cores: 5, ram: 5 };
  expect(estimate(data, [a, b], true, hw)?.hardware?.fits).toEqual({
    copies: 1,
    limit: "memory",
  });
  expect(
    estimate(data, [{ ...a, players: 7 }], true, hw)?.hardware?.fits,
  ).toBeNull();
  expect(
    estimate({ ...data, games: [{ key: "a" }] }, [a])?.hardware,
  ).toBeUndefined();
});
it("says which hosting options can run a game", () => {
  const openra = { key: "openra:base", slug: "openra", title: "OpenRA", edition: "", name: "Base game" };
  const unknown = { ...openra, key: "nope:base", slug: "nope" };
  const offer = {
    games: [openra, unknown],
    plans: [
      { tier: "basic", packages: [{ slots: 4, price: 900 }], sizes: { "openra:base": [4, 8] } },
      { tier: "pro", packages: [{ slots: 4, price: 1300 }], sizes: { "openra:base": [8] } },
    ],
  };
  // Pro sells no package large enough for this game here.
  expect(optionSupport(offer, openra, "arena")).toBe("Arena Basic");
  expect(optionSupport(offer, openra, "forge")).toContain("Ubuntu");
  expect(optionSupport(offer, openra, "orbit")).toBe("Ubuntu");
  for (const option of ["arena", "forge", "orbit"]) expect(optionSupport(offer, unknown, option)).toBe("");
});
it("ships identical planner code and layout in Electron", () => {
  for (const file of [
    "planner.js",
    "plannerView.js",
    "machinePanel.js",
    "hostingPlan.js",
    "hostingFlow.js",
    "installText.js",
    "park.js",
    "rentalCredential.js",
    "panelShowcase.js",
    "serversPage.js",
    "hosting-planner.css",
    "hosting-flow.css",
    "servers-page.css",
  ]) {
    const css = file.endsWith(".css");
    expect(
      readFileSync(
        "../launcher/renderer/" + (css ? "" : "views/") + file,
        "utf8",
      ).replaceAll("\r", ""),
    ).toEqual(
      readFileSync(
        "src/" + (css ? "components/hosting/" : "lib/dedicatedHosting/") + file,
        "utf8",
      ).replaceAll("\r", ""),
    );
  }
});
