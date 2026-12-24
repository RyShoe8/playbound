import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const mocks = vi.hoisted(() => ({ mail: vi.fn(), denied: false }));
vi.mock("./db", () => ({ default: async () => mongoose }));
vi.mock("./mailer", () => ({ sendMail: mocks.mail }));
vi.mock("./requireAdmin", () => ({
  requireAdminSession: async () => ({ error: mocks.denied ? new Response(null, { status: 403 }) : null }),
}));
vi.mock("next-auth/next", () => ({ getServerSession: async () => null }));
vi.mock("./catalog", () => ({
  getGame: (slug: string) => CatalogGame.findOne({ slug, status: "published" }).lean(),
}));
vi.mock("./auth", () => ({ authOptions: {} }));
vi.mock("./library", () => ({ userFromLauncherBearer: vi.fn() }));

import { POST } from "@/app/api/game-submissions/route";
import { PATCH } from "@/app/api/game-submissions/[id]/route";
import { emptyGameDraft } from "./gamePayload";
import { availableSubmissionDrafts, claimSubmissionDraft } from "./submissionClaim";
import { canEditAssignedItem, canEditGame } from "./developerAccess";
import CatalogGame from "./models/CatalogGame";
import Edition from "./models/Edition";
import CatalogMod from "./models/CatalogMod";
import GameSubmission from "./models/GameSubmission";
import Notification from "./models/Notification";
import User from "./models/User";

let mongo: MongoMemoryReplSet;
const models = [CatalogGame, Edition, CatalogMod, GameSubmission, Notification, User];
const contactEmail = "author@example.test";
const author = new mongoose.Types.ObjectId();
const project = {
  title: "New Adventure", website: "https://example.test", contactEmail, submittedBy: author,
  description: "A new cooperative puzzle game.", githubRepo: "team/adventure",
};
const base = { ...emptyGameDraft(), title: "Base", slug: "base", tagline: "Base", description: "Base game", status: "published", published: true };

beforeAll(async () => {
  vi.stubEnv("BREVO_API_KEY", "mocked");
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: "review_test" });
  await Promise.all(models.map(model => model.init()));
}, 60_000);
afterAll(async () => {
  vi.unstubAllEnvs();
  await mongoose.disconnect();
  await mongo?.stop();
});
beforeEach(async () => {
  mocks.mail.mockReset();
  mocks.denied = false;
  await Promise.all(models.map(model => model.deleteMany({})));
  await User.create({ password: "test-only", _id: author, username: "creator", email: contactEmail, emailVerified: true });
});

function decide(id: string, decision: string, extra = {}) {
  return PATCH(new Request("https://example.test", {
    method: "PATCH", body: JSON.stringify({ decision, ...extra }),
  }), { params: Promise.resolve({ id }) });
}

const details = {
  gameUrl: "https://store.example.test/adventure",
  genres: ["Adventure", "Puzzle"],
  features: ["Multiplayer", "Dedicated Servers", "Couch Co-Op", "Split-Screen Co-op", "Controller Support"],
};

function submit(fields: Record<string, unknown>) {
  return POST(new Request("https://example.test/api/game-submissions", {
    method: "POST", body: JSON.stringify({ ...project, ...details, ...fields }),
  }));
}

describe("submission form", () => {
  it.each(["game", "playtest"])("preserves distinct links and copies the selected genres and features into a %s", async decision => {
    const res = await submit({});
    expect(res.status).toBe(201);
    const { id } = await res.json();
    const saved = await GameSubmission.findById(id).lean();
    expect(saved).toMatchObject({ ...details, website: project.website, submittedBy: null });
    expect(mocks.mail.mock.calls[0][2]).toContain("Online multiplayer");
    expect(mocks.mail.mock.calls[0][2]).toContain(details.gameUrl);
    expect((await decide(id, decision)).status).toBe(200);
    expect(await CatalogGame.findOne({ submissionId: id }).lean()).toMatchObject({
      genres: details.genres, features: details.features, hasControllerSupport: true, website: project.website,
    });
  });

  it.each(["mod", "edition"])("requires a published base game and keeps the %s separate", async kind => {
    expect((await submit({ kind })).status).toBe(400);
    expect((await submit({ kind, baseGameSlug: "missing" })).status).toBe(400);
    await CatalogGame.create(base);
    const result = await submit({ kind, baseGameSlug: "base", website: "", baseGameTitle: "Wrong" });
    expect(result.status).toBe(201);
    const { id } = await result.json();
    expect(await GameSubmission.findById(id).lean()).toMatchObject({
      ...details, baseGameTitle: "Base", baseGameSlug: "base", website: details.gameUrl,
    });
    expect((await decide(id, kind)).status).toBe(200);
    const draft = kind === "edition" ? await Edition.findOne() : await CatalogMod.findOne();
    expect(await GameSubmission.countDocuments({ draftId: draft._id, gameUrl: details.gameUrl })).toBe(1);
    if (kind === "edition") expect(draft.features).toEqual(details.features);
    expect(await CatalogGame.findOne({ slug: "base" }).lean()).toMatchObject({ genres: [], features: [] });
  });

  it("rejects invalid links, unknown or repeated features, and invalid genre selections", async () => {
    for (const fields of [
      { gameUrl: "" }, { gameUrl: "javascript:alert(1)" }, { website: "file:///tmp/game" },
      { gameUrl: "https://name:pass@example.test/game" }, { genres: ["Strategy", "Puzzle", "RPG"] },
      { genres: ["Puzzle", "Puzzle"] }, { genres: ["Anything"] },
      { features: ["PlayBound Controller Support"] }, { features: ["Multiplayer", "Multiplayer"] },
    ]) expect((await submit(fields)).status).toBe(400);
    expect(await GameSubmission.countDocuments()).toBe(0);
    expect(mocks.mail).not.toHaveBeenCalled();
  });

  it("accepts a game link without an extra website or optional selections", async () => {
    const response = await submit({ website: undefined, genres: [], features: [] });
    expect(response.status).toBe(201);
    expect(await GameSubmission.findOne().lean()).toMatchObject({ website: details.gameUrl, genres: [], features: [] });
  });
});

describe("submission decisions", () => {
  it.each(["game", "playtest"])("creates a private %s and assigns the submitting account", async decision => {
    const item = await GameSubmission.create({ ...project, contactEmail: "contact@example.test" });
    const response = await decide(item.id, decision, { adminNotes: "Internal only" });
    expect(response.status).toBe(200);
    const draft = await CatalogGame.findOne({ submissionId: item._id }).lean();
    expect(draft).toMatchObject({
      status: decision === "playtest" ? "playtest" : "draft", published: false, managedBy: "developer",
      title: project.title, ownerUserId: author, githubRepo: project.githubRepo,
    });
    expect(await canEditGame({ id: String(author) }, draft!)).toBe(true);
    expect(await Notification.findOne({ userId: author }).lean()).toMatchObject({ href: "/developer/games/new-adventure/edit" });
    const html = mocks.mail.mock.calls[0][2];
    expect(html).toContain("/developer/games/new-adventure/edit");
    expect(html).not.toContain("Internal only");
    if (decision === "playtest") expect(html).toMatch(/Playtest.*demo or still in development/);
    expect(await response.json()).toMatchObject({ editor: "/admin/games/new-adventure/edit", emailStatus: "sent" });
  });

  it("requires a published parent and scopes ownership to one hidden edition", async () => {
    const item = await GameSubmission.create(project);
    const parent = await CatalogGame.create({ ...base, published: false, status: "draft" });
    const approve = () => decide(item.id, "edition", { baseGameSlug: "base" });
    expect((await approve()).status).toBe(400);
    expect((await GameSubmission.findById(item.id))?.status).toBe("pending");
    await CatalogGame.updateOne({ _id: parent._id }, { $set: { published: true, status: "published" } });
    expect((await decide(item.id, "edition", { baseGameSlug: "base", slug: "official" })).status).toBe(400);
    expect((await approve()).status).toBe(200);
    const edition = await Edition.findOne({ gameSlug: "base" });
    expect(edition).toMatchObject({ ownerUserId: author, visibility: "hidden", verified: false, isDefault: false, name: project.title });
    expect(canEditAssignedItem({ id: String(author) }, edition)).toBe(true);
    expect(await canEditGame({ id: String(author) }, await CatalogGame.findById(parent._id).orFail())).toBe(false);
    expect(mocks.mail.mock.calls[0][2]).toContain(`/developer/editions/${edition.id}/edit`);
    expect(await CatalogGame.countDocuments()).toBe(1);
  });

  it("never shadows a built-in edition with a hidden draft", async () => {
    await CatalogGame.create({ ...base, slug: "quake-ii-enhanced" });
    const item = await GameSubmission.create(project);
    const response = await decide(item.id, "edition", { baseGameSlug: "quake-ii-enhanced", slug: "original" });
    expect(response.status).toBe(400);
    expect(await Edition.countDocuments()).toBe(0);
    expect(mocks.mail).not.toHaveBeenCalled();
  });

  it("rejects once, keeps notes private, and retries failed email without a duplicate notice", async () => {
    const item = await GameSubmission.create({ ...project, title: "<New Adventure>" });
    mocks.mail.mockRejectedValueOnce(new Error("offline"));
    const response = await decide(item.id, "reject", { adminNotes: "Internal only" });
    expect(await response.json()).toMatchObject({ emailStatus: "failed" });
    const [to, , html, options] = mocks.mail.mock.calls[0];
    expect(to).toBe(contactEmail);
    expect(html).toContain("three months");
    expect(html).toContain("happy to answer");
    expect(html).not.toMatch(/Internal only|<New Adventure>/);
    expect(options.replyTo).toBeTruthy();
    expect((await decide(item.id, "retry-email")).status).toBe(200);
    expect((await decide(item.id, "retry-email")).status).toBe(409);
    expect((await decide(item.id, "game")).status).toBe(409);
    expect(mocks.mail).toHaveBeenCalledTimes(2);
    expect(await Notification.countDocuments()).toBe(1);
    expect(await CatalogGame.countDocuments()).toBe(0);
  });

  it("only allows the verified guest email to claim an unowned draft once", async () => {
    const email = "guest@example.test";
    const item = await GameSubmission.create({ ...project, submittedBy: null, contactEmail: email });
    expect((await decide(item.id, "game")).status).toBe(200);
    expect(mocks.mail.mock.calls[0][2]).toContain("Claim your page");
    expect(await claimSubmissionDraft(String(author), item.id)).toBeNull();
    const guest = await User.create({ password: "test-only", email, username: "guest", emailVerified: false });
    expect(await claimSubmissionDraft(guest.id, item.id)).toBeNull();
    await User.updateOne({ _id: guest.id }, { $set: { emailVerified: true } });
    expect(await availableSubmissionDrafts(guest.id)).toHaveLength(1);
    expect(await claimSubmissionDraft(guest.id, item.id)).toBe("/developer/games/new-adventure/edit");
    expect(await claimSubmissionDraft(guest.id, item.id)).toBeNull();
    expect(await CatalogGame.countDocuments({ ownerUserId: guest._id })).toBe(1);
  });

  it("matches an existing verified guest account without changing its role", async () => {
    const item = await GameSubmission.create({ ...project, submittedBy: null });
    expect((await decide(item.id, "playtest")).status).toBe(200);
    expect(await CatalogGame.countDocuments({ ownerUserId: author, status: "playtest" })).toBe(1);
    expect(await User.findById(author).lean()).toMatchObject({ role: "user" });
    expect(await availableSubmissionDrafts(String(author))).toHaveLength(0);
  });

  it("keeps mod submissions as private mods", async () => {
    await CatalogGame.create(base);
    const item = await GameSubmission.create({ ...project, kind: "mod", baseGameSlug: "base" });
    expect((await decide(item.id, "mod")).status).toBe(200);
    expect(await CatalogMod.findOne().lean()).toMatchObject({ published: false, baseGameSlug: "base", ownerUserId: author });
  });

  it("rolls back a taken slug and refuses non-admin and conflicting decisions", async () => {
    await CatalogGame.create(base);
    const item = await GameSubmission.create(project);
    mocks.denied = true;
    expect((await decide(item.id, "game")).status).toBe(403);
    mocks.denied = false;
    expect((await decide(item.id, "game", { slug: "base" })).status).toBe(409);
    expect(mocks.mail).not.toHaveBeenCalled();
    const responses = await Promise.all([decide(item.id, "game"), decide(item.id, "playtest")]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    expect(await CatalogGame.countDocuments({ submissionId: item._id })).toBe(1);
    expect(await Notification.countDocuments()).toBe(1);
    expect(mocks.mail).toHaveBeenCalledOnce();
  });
});
