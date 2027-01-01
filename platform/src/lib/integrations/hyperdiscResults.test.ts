import { expect, it } from "vitest";
import { hyperdiscResultSummary } from "./hyperdiscResults";

it("separates matching ranked reports from disputed, incomplete and invalid pairs without identifying players", () => {
  const match = { host: "host-id", client: "guest-id" };
  const result = { winner: match.host, checksum: "-1110098" };
  const pair = (change = {}) => ({ ...match, reports: { [match.host]: result, [match.client]: { ...result, ...change } } });
  const summary = hyperdiscResultSummary([
    pair(), pair({ checksum: "0" }), pair({ winner: match.client }),
    { ...pair(), client: match.host }, { ...pair(), reports: { [match.host]: result } },
    {}, pair({ checksum: undefined }),
  ]);
  expect(summary).toContain("agreed on winner and checksum in 1");
  expect(summary).toContain("Waiting for reports in 2");
  expect(summary).toContain("Conflicting or invalid in 4");
  expect(summary).not.toMatch(/host-id|guest-id|1110098/);
  expect(hyperdiscResultSummary([])).toContain("No unexpired");
  expect(hyperdiscResultSummary(null)).toContain("unavailable");
});
