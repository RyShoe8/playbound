import { afterEach, expect, it, vi } from "vitest";
import { eventUsesPartyVoice } from "./mediaConfig";

afterEach(() => {
  vi.unstubAllEnvs();
});
it("migrates party and tournament voice only with distinct configured credentials", () => {
  vi.stubEnv("NUCLEAS_MEDIA_KEY", "a".repeat(43));
  vi.stubEnv("NUCLEAS_MEDIA_CALLBACK_KEY", "a".repeat(43));
  expect(eventUsesPartyVoice("party")).toBe(false);
  vi.stubEnv("NUCLEAS_MEDIA_CALLBACK_KEY", "b".repeat(43));
  expect(eventUsesPartyVoice("party")).toBe(true);
  expect(eventUsesPartyVoice("tournament")).toBe(true);
  expect(eventUsesPartyVoice("campaign")).toBe(false);
});
