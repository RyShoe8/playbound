import { expect, it } from "vitest";
import { sealToken } from "./rentalToken";
import { validAnivEnvelope } from "../../../game-host/anivControl.js";
import { planForProfile } from "./planFit";
import { privateRuntimeFor } from "./privateRuntimes";

it("ANEURISM IV only accepts sealed room credentials on the private tier", () => {
  expect(planForProfile("aneurism-iv:base")).toBe("extreme");
  expect(privateRuntimeFor("aneurism-iv:base")).toBe("aneurism-iv");
  const room = "e".repeat(24), login = "76561198000000000:" + "B".repeat(32);
  const sealed = sealToken("aneurism-iv", room, login);
  expect(validAnivEnvelope(sealed)).toBe(true);
  expect(sealed).not.toContain(login);
  expect(sealToken("aneurism-iv",room,login)).not.toBe(sealed);
  for(const input of [null, "", "76561198000000000", "B".repeat(32), login+"1"]) {
    expect(sealToken("aneurism-iv", room, input)).toBeNull();
  }
});
