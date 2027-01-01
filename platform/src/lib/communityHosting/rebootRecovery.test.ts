import { describe, expect, it } from "vitest";
import { lostOnReboot, REBOOT_NOTICE, rebootEvent, recoveryOrder } from "./rebootRecovery";

describe("community host boot recovery", () => {
  it("only treats an explicit boot change as a host interruption", () => {
    expect(lostOnReboot({status: "failed", error: REBOOT_NOTICE})).toBe(true);
    for (const status of ["pending", "recovering", "running", "stopped"] as const) {
      expect(lostOnReboot({status, error: REBOOT_NOTICE})).toBe(false);
    }
    expect(lostOnReboot(undefined)).toBe(false);
    for (const error of [undefined, "Runtime exited unexpectedly",
      "Managed runtime was no longer running when the game-host agent restarted",
      REBOOT_NOTICE + " and startup failed"]) {
      expect(lostOnReboot({status: "failed", error})).toBe(false);
    }
  });

  it("summarizes an interrupted host once and skips healthy hosts", () => {
    const keys = Array.from({length: 13}, (_, i) => "game-" + i + ":base");
    expect(rebootEvent("us", new Set())).toBeNull();
    expect(rebootEvent("us", new Set([...keys, keys[0]]))).toMatchObject({
      event: "community_server_host_reboot",
      properties: {regionKey: "us", interruptedRooms: 13, profiles: [...keys].sort().join(", ")},
    });
  });

  it("prioritizes interrupted profiles, keeping normal order and cooldowns", () => {
    const candidates = ["a", "b", "c", "d", "e", "f"].map(key => ({key}));
    const interrupted = new Set(["e", "c", "b"]);
    expect(candidates.sort(recoveryOrder(interrupted, k => k === "b" || k === "d"))
      .map(c => c.key)).toEqual(["c", "e", "a", "f", "b", "d"]);
  });
});
