import { createRequire } from "node:module";
import { expect, it } from "vitest";
import { launcherJoinUrl, launcherPlayUrl } from "../launcher";

const {createDeepLinks} = createRequire(import.meta.url)("../../../../launcher/services/deepLinks.js");
const {parseDeepLink} = createDeepLinks("playbound");

it("keeps the party receipt on the trip from a web button to the desktop launcher", () => {
  const party = "0123456789abcdef01234567";
  const play = launcherPlayUrl("openra","ra",party);
  const join = launcherJoinUrl("openra","127.0.0.1",1234,"Co-op & friends","ra","ra",party);
  for (const url of [play,join]) {
    expect(parseDeepLink(url)).toMatchObject({slug:"openra",editionSlug:"ra",receiptPartyId:party});
    expect(parseDeepLink(url)).not.toHaveProperty("partyId");
  }
  expect(parseDeepLink(launcherPlayUrl("openra"))).not.toHaveProperty("receiptPartyId");
  expect(parseDeepLink(launcherJoinUrl("openra","127.0.0.1",1234))).not.toHaveProperty("receiptPartyId");
});
