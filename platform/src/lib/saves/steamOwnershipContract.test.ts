import { beforeEach, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { storageEditionFor } = require("../../../../launcher/services/steamAccountSaves");

const {table}=vi.hoisted(()=>({table:{
  findOne:vi.fn(async()=>({version:1})),updateOne:vi.fn(async()=>({modifiedCount:1}))
}}));
vi.mock("@/lib/db",()=>({default:vi.fn()}));
vi.mock("mongoose",()=>({default:{connection:{collection:()=>table}}}));
vi.mock("@/lib/multiPass/store",()=>({membership:vi.fn(async()=>({active:false}))}));
vi.mock("@/lib/auth",()=>({authOptions:{}}));
vi.mock("@/lib/library", () => ({ userFromLauncherBearer: vi.fn(async () => ({ _id: "synthetic-user" })) }));
vi.mock("@/lib/saves/storage", async importOriginal => {
  const actual = await importOriginal<typeof import("./storage")>();
  return { ...actual, saveStorageConfigured: () => true,
    listRemoteSnapshots: vi.fn(async () => []), presignUpload: vi.fn(async () => "https://storage.invalid/upload"),
    accountFiles:vi.fn(async()=>[]),deleteSnapshot: vi.fn(), usedBytesForUser: vi.fn(async () => 0),
    presignDownload: vi.fn(async () => "https://storage.invalid/download"), statSnapshot: vi.fn(async () => ({ bytes: 1 })) };
});
import { GET, POST } from "../../app/api/launcher/saves/[slug]/[edition]/route";
import { GET as download } from "../../app/api/launcher/saves/[slug]/[edition]/download/route";
import { saveKey, assertSaveKey, listRemoteSnapshots, presignUpload, presignDownload, deleteSnapshot } from "./storage";

beforeEach(() => vi.clearAllMocks());
const owner = (accountId: string) => ({ provider: "steam", appId: "632360", accountId });
const scope = (edition: string, accountId: string) => storageEditionFor(edition, owner(accountId));

it("owner/edition scopes fit the real server route and storage contracts without catalog lookup", async () => {
  const scopes = [scope("official", "1"), scope("official", "2"), scope("alloyed-collective", "1"), scope("x".repeat(100), "4294967295")];
  expect(new Set(scopes).size).toBe(scopes.length);
  for (const edition of scopes) {
    expect(edition).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
    const params = Promise.resolve({ slug: "risk-of-rain-2", edition });
    const response = await POST(new Request("https://app.invalid/saves", { headers:{authorization:"Bearer mock"},method: "POST", body: JSON.stringify({ snapshotId: "synthetic-snapshot", bytes: 100 }) }), { params });
    expect(response.status).toBe(200);
    const expected = saveKey({ userId: "synthetic-user", gameSlug: "risk-of-rain-2", editionSlug: edition, snapshotId: "synthetic-snapshot" });
    expect(() => assertSaveKey(expected)).not.toThrow();
    expect((await response.json()).key).toBe(expected);
    expect(presignUpload).toHaveBeenLastCalledWith(expected, 100);
  }
  expect(deleteSnapshot).not.toHaveBeenCalled();
});

it("list, download and pruning stay inside the requested account+edition namespace", async () => {
  const edition = scope("official", "1");
  const params = Promise.resolve({ slug: "risk-of-rain-2", edition });
  const expectedScope = { userId: "synthetic-user", gameSlug: "risk-of-rain-2", editionSlug: edition };
  await GET(new Request("https://app.invalid/saves",{headers:{authorization:"Bearer mock"}}), { params });
  expect(listRemoteSnapshots).toHaveBeenLastCalledWith(expectedScope);
  const key = saveKey({ ...expectedScope, snapshotId: "old" });
  vi.mocked(listRemoteSnapshots).mockResolvedValueOnce([
    { key: key.replace("old.zip", "new.zip"), snapshotId: "new", bytes: 1, uploadedAt: "2026-01-02" },
    { key, snapshotId: "old", bytes: 1, uploadedAt: "2026-01-01" },
  ]);
  await POST(new Request("https://app.invalid/saves", { headers:{authorization:"Bearer mock"},method: "POST", body: JSON.stringify({ snapshotId: "next", bytes: 10 }) }), { params });
  expect(deleteSnapshot).toHaveBeenCalledExactlyOnceWith(key);
  await download(new Request("https://app.invalid/saves/download?snapshot=old"), { params });
  expect(presignDownload).toHaveBeenLastCalledWith(key);
  expect(key).not.toContain(`/${scope("official", "2")}/`);
  expect(key).not.toContain(`/${scope("alloyed-collective", "1")}/`);
  expect(storageEditionFor("official", null)).toBe("official");
});
