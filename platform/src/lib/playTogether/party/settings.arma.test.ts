import { beforeEach, expect, it, vi } from "vitest";

vi.mock("./guards", () => ({ loadPartyAsLeader: vi.fn(), partyReply: vi.fn(async doc => ({ party: doc.toObject(), status: 200 })) }));
vi.mock("./serialize", () => ({ attachConfigSync: vi.fn(async party => party), partyPayloadForDoc: vi.fn(), hashPartyPassword: vi.fn(), partyMemberIds: vi.fn() }));
vi.mock("./configSync", () => ({ checkConfigSync: vi.fn() }));
vi.mock("./connect", async importOriginal => {
  const original = await importOriginal<typeof import("./connect")>();
  return { ...original, provisionPartyConnectInBackground: vi.fn(), resetPartyConnectState: vi.fn() };
});
vi.mock("@/lib/playTogether/partyTelemetry", () => ({ trackPartyEvent: vi.fn() }));

import Party from "@/lib/models/Party";
import { loadPartyAsLeader } from "./guards";
import { attachConfigSync } from "./serialize";
import { setPartyPublicServer } from "./settings";

function party() {
  return {
    _id: "party-id", gameSlug: "arma-cold-war-assault-remastered", hostMode: "public", status: "forming",
    editionSlug: "fdfmod", modSlugs: [] as string[], members: [{ ready: true }],
    publicServer: { host: "192.0.2.10", port: 1985, mod: "fdf-mod-1.3" },
    save: vi.fn(async () => undefined),
    toObject() { return { editionSlug: this.editionSlug, modSlugs: this.modSlugs, publicServer: this.publicServer }; },
  };
}

beforeEach(() => vi.clearAllMocks());

it("switches the party's requirements with the public server and refreshes readiness", async () => {
  const doc = party();
  vi.mocked(loadPartyAsLeader).mockResolvedValue({ doc });
  const write=vi.spyOn(Party,"findOneAndUpdate").mockResolvedValue(doc);
  const changed={...doc,editionSlug:"official",modSlugs:["arma-cwr-mfcti"],members:[{ready:false}]};
  const read=vi.spyOn(Party,"findById").mockResolvedValue(changed);
  const result = await setPartyPublicServer("party-id", "leader", { host: "192.0.2.20", port: 1985, mod: "mfcti-1.16" });
  expect(write).toHaveBeenCalledWith(expect.objectContaining({"publicServer.host":"192.0.2.10"}),
    {$set:expect.objectContaining({"members.$[].ready":false,status:"forming",editionSlug:"official",modSlugs:["arma-cwr-mfcti"]})},
    {returnDocument:"before"});
  write.mockRestore();
  read.mockRestore();
  expect(result).toMatchObject({ status: 200, party: { editionSlug: "official", modSlugs: ["arma-cwr-mfcti"] } });
  expect(doc.save).not.toHaveBeenCalled();
  expect(attachConfigSync).toHaveBeenCalledWith(expect.anything(), "leader", { doc: expect.anything(), fresh: true });
});

it("preserves the old selection when the public server requires an unsupported pack", async () => {
  const doc = party();
  vi.mocked(loadPartyAsLeader).mockResolvedValue({ doc });
  const result = await setPartyPublicServer("party-id", "leader", { host: "192.0.2.20", port: 1985, mod: "not-approved" });
  expect(result).toMatchObject({ status: 400 });
  expect(doc.editionSlug).toBe("fdfmod");
  expect(doc.publicServer.host).toBe("192.0.2.10");
  expect(doc.members[0].ready).toBe(true);
  expect(doc.save).not.toHaveBeenCalled();
});
