import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./guards", () => ({ loadPartyAsLeader: vi.fn(), partyReply: vi.fn(async doc => ({ party: doc.toObject(), status: 200 })) }));
vi.mock("@/lib/multiplayer/armaCwrContent", () => ({ CWR_GAME: "arma-cold-war-assault-remastered", availableCwrContent: vi.fn() }));
vi.mock("@/lib/gameHost/provision", () => ({ releasePartyHost: vi.fn() }));
vi.mock("@/lib/virtualLan/provision", () => ({ releasePartyLan: vi.fn() }));
vi.mock("./connect", () => ({ resetPartyConnectState: vi.fn() }));
vi.mock("./serialize", () => ({ attachConfigSync: vi.fn(async party => party) }));

import { loadPartyAsLeader } from "./guards";
import { availableCwrContent } from "@/lib/multiplayer/armaCwrContent";
import { releasePartyHost } from "@/lib/gameHost/provision";
import { releasePartyLan } from "@/lib/virtualLan/provision";
import { resetPartyConnectState } from "./connect";
import { setPartyArmaContent } from "./armaContent";

function party() {
  return { gameSlug: "arma-cold-war-assault-remastered", hostMode: "dedicated", status: "playing", editionSlug: "official", modSlugs: [] as string[],
    hosted: { roomId: "old-room" }, members: [{ ready: true }], selfHostControl: { desiredRevision: 4 },
    save: vi.fn(async () => undefined), toObject() { return { editionSlug: this.editionSlug, modSlugs: this.modSlugs }; } };
}
describe("ARMA party content changes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(availableCwrContent).mockResolvedValue([
      { key: "official", label: "Base", editionSlug: "official", modSlugs: [] },
      { key: "arma-cwr-mfcti", label: "MFCTI", editionSlug: "official", modSlugs: ["arma-cwr-mfcti"] },
    ]);
  });
  it("rejects nonleaders before loading content or stopping a server", async () => {
    vi.mocked(loadPartyAsLeader).mockResolvedValue({ error: "Only the leader", status: 403 });
    expect(await setPartyArmaContent("p", "member", "official", false)).toMatchObject({ status: 403 });
    expect(availableCwrContent).not.toHaveBeenCalled();
    expect(releasePartyHost).not.toHaveBeenCalled();
  });
  it("does not change a public server or accept unavailable content", async () => {
    const doc = party();
    vi.mocked(loadPartyAsLeader).mockResolvedValue({ doc });
    expect(await setPartyArmaContent("p", "leader", "not-approved", false)).toMatchObject({ status: 400 });
    doc.hostMode = "public";
    expect(await setPartyArmaContent("p", "leader", "arma-cwr-mfcti", false)).toMatchObject({ status: 400 });
    expect(doc.save).not.toHaveBeenCalled();
    expect(releasePartyHost).not.toHaveBeenCalled();
  });
  it("replaces the selected pack, releases old resources and requires fresh readiness", async () => {
    const doc = party();
    doc.modSlugs = ["arma-cwr-amazing-animation"];
    vi.mocked(loadPartyAsLeader).mockResolvedValue({ doc });
    expect(await setPartyArmaContent("p", "leader", "arma-cwr-mfcti", true)).toMatchObject({ status: 200 });
    expect(availableCwrContent).toHaveBeenCalledWith(true);
    expect(doc.modSlugs).toEqual(["arma-cwr-mfcti"]);
    expect(doc.status).toBe("forming");
    expect(doc.members[0].ready).toBe(false);
    expect(doc.selfHostControl.desiredRevision).toBe(5);
    expect(releasePartyHost).toHaveBeenCalledWith(doc);
    expect(releasePartyLan).toHaveBeenCalledWith(doc);
    expect(resetPartyConnectState).toHaveBeenCalledWith(doc);
    expect(doc.save).toHaveBeenCalledOnce();
  });
  it("does not restart an unchanged session", async () => {
    const doc = party();
    vi.mocked(loadPartyAsLeader).mockResolvedValue({ doc });
    await setPartyArmaContent("p", "leader", "official", true);
    expect(releasePartyHost).not.toHaveBeenCalled();
    expect(doc.save).not.toHaveBeenCalled();
  });
});
