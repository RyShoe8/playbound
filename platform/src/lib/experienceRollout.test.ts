import { afterEach, expect, it, vi } from "vitest";
import { experienceRollout } from "./experienceRollout";

afterEach(() => {
  vi.unstubAllEnvs();
});

it("can pause each part of the rollout independently", () => {
  const switches = {
    plans: "PLAYBOUND_PARTY_PLANS",
    calls: "PLAYBOUND_PARTY_CALLS",
    wideArt: "PLAYBOUND_WIDE_ART",
    groupGames: "PLAYBOUND_GROUP_GAMES",
    sessionSummary: "PLAYBOUND_SESSION_SUMMARY",
  };
  for (const key of Object.values(switches)) vi.stubEnv(key, undefined);
  const enabled = { plans: true, calls: true, wideArt: true, groupGames: true, sessionSummary: true };
  expect(experienceRollout()).toEqual(enabled);
  for (const [feature, key] of Object.entries(switches)) {
    vi.stubEnv(key, "0");
    expect(experienceRollout()).toEqual({ ...enabled, [feature]: false });
    vi.stubEnv(key, "1");
  }
});
