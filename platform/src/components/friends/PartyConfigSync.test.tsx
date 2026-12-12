import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ConfigSyncMember } from "@/lib/playTogether/types";
import { PartyConfigSync } from "./PartyConfigSync";

const { store } = vi.hoisted(() => ({ store: { activeParty: null as unknown, fetchParties: () => {}, setEdition: () => {} } }));
vi.mock("@/stores/partyStore", () => ({ usePartyStore: (select: (s: typeof store) => unknown) => select(store) }));
vi.mock("@/lib/telemetry", () => ({ telemetry: { track: () => {} } }));
vi.mock("./PartyHostInstallPicker", () => ({ PartyHostInstallPicker: () => null }));

describe("party version warnings", () => {
  function render(gaps: ConfigSyncMember["versionGaps"], allInSync = true, viewer = "guest") {
    store.activeParty = { id: "party", configSync: {
      allInSync, hostUserId: "host", hostUsername: "Host", referenceSource: "host", editionSlug: null, modSlugs: [],
      members: [
        { userId: "host", username: "Host", isHost: true, hasGame: true, hasEdition: true, missingMods: [] },
        { userId: "guest", username: "Guest", isHost: false, hasGame: allInSync, hasEdition: true, missingMods: [], versionGaps: gaps },
      ],
    } };
    return renderToStaticMarkup(<PartyConfigSync partyId="party" gameSlug="game" currentUserId={viewer} />);
  }
  it("shows mismatched builds even when all required files are present", () => {
    const html = render([{ kind: "mod", slug: "mod", theirs: "1.0", host: "2.0", behind: true }]);
    expect(html).toContain("Different versions");
    expect(html).toContain("playbound://install-mod/mod");
    expect(html).not.toContain("Everyone has the right version");
  });
  it("keeps version warnings visible alongside missing installations", () => {
    const html = render([{ kind: "edition", slug: null, theirs: "1", host: "2", behind: true }], false);
    expect(html).toContain("Different versions");
    expect(html).toContain("Not everyone can play yet");
    expect(html).toContain("/games/game");
  });
  it("handles ahead and unordered builds without offering an incorrect downgrade", () => {
    expect(render([{ kind: "mod", slug: "mod", theirs: "3", host: "2", behind: false }])).toContain("The host may need to update");
    const html = render([{ kind: "mod", slug: "mod", theirs: "2-beta", host: "2", behind: null }]);
    expect(html).toContain("Compare builds with the host");
    expect(html).not.toContain("install-mod");
  });
  it("removes warnings when a refreshed payload matches and offers no action for another member", () => {
    expect(render([])).not.toContain("Different versions");
    expect(render(undefined)).not.toContain("Different versions");
    expect(render([{ kind: "mod", slug: "<mod>", theirs: "1", host: "2", behind: true }], true, "other")).not.toContain("install-mod");
  });
});
