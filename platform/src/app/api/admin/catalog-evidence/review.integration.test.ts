import { afterAll, beforeAll, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { POST, GET } from "./route";
import { answersFor, guideInventory } from "@/lib/publicFacts/store";
import { observeRelease } from "@/lib/publicFacts/releases";
import ReleaseObservation from "@/lib/models/ReleaseObservation";
import CatalogEvidence from "@/lib/models/CatalogEvidence";
import type { Game } from "@/lib/data/types";

const state = vi.hoisted(() => ({ user: "author", game: { slug: "review-example", status: "published",
  launcherInstall: { detectedVersion: "1" } } }));
vi.mock("@/lib/db", () => ({ default: async () => undefined }));
vi.mock("@/lib/catalog", () => ({ getGame: async () => state.game }));
vi.mock("@/lib/mods", () => ({ getMod: async () => undefined }));
vi.mock("@/lib/editions", () => ({ listPublicEditionsForGame: async () => [] }));
vi.mock("@/lib/requireAdmin", () => ({
  requireAdminSession: async () => ({session:{user:{id:state.user}}}),
  requireAdminViewSession: async () => ({session:{user:{id:state.user}}}),
}));
vi.mock("next/cache", () => ({revalidatePath:vi.fn(),revalidateTag:vi.fn()}));
let mongo: MongoMemoryServer;
beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  vi.stubEnv("MONGODB_URI",mongo.getUri());
  vi.stubEnv("PLAYBOUND_RELEASE_TRACKING",state.game.slug);
  vi.stubEnv("PLAYBOUND_ANSWER_GAMES",state.game.slug);
  await mongoose.connect(mongo.getUri(),{dbName:"review-test"});
  await Promise.all([CatalogEvidence.createIndexes(),ReleaseObservation.createIndexes()]);
},120000);
afterAll(async () => { await mongoose.disconnect(); await mongo?.stop(); vi.unstubAllEnvs(); });

const game = state.game as Game;
const scope = { game:game.slug, target:game.slug, entity:"game", platform:"All", topic:"fixes" } as const;
const url = "https://example.org/api/admin/catalog-evidence";
const post = (data: object) => POST(new Request(url,{method:"POST",headers:{"content-type":"application/json"},
  body:JSON.stringify({scope,...data})}));
it("keeps only changes from successful probes and ignores retries", async () => {
  for (const version of ["1","1","2","2","1"]) await observeRelease(scope,{status:"ok",detectedVersion:version});
  await observeRelease(scope,{status:"broken",detectedVersion:"3"});
  const row = await ReleaseObservation.findOne({game:game.slug}).lean();
  expect(row?.changes.map(c=>c.version)).toEqual(["1","2","1"]);
});
it("publishes a single revision, flags drift, then retracts it without changing the parent", async () => {
  const draft = { action:"submit", revision:0, input:{ observed:new Date().toISOString().slice(0,10),
    expires:new Date(Date.now()+7*86400000).toISOString().slice(0,10), version:"",
    guide:true, answer:"Use the settings menu.",limitations:"Display only.",kind:"documented",
    details:["Open settings","Choose display","Set resolution"],source:"https://example.org/manual",sourceLabel:"Manual" } };
  const concurrent = await Promise.all([post(draft),post(draft)]);
  expect(concurrent.map(r=>r.status).sort()).toEqual([200,409]);
  expect(await answersFor({game},true)).toHaveLength(0);
  const approve = {action:"approve",revision:1,reason:"Verified against the manual."};
  expect((await post(approve)).status).toBe(409);
  state.user = "reviewer";
  expect((await post(approve)).status).toBe(200);
  expect(await guideInventory([game])).toHaveLength(1);
  const [answer] = await answersFor({game},true);
  expect(answer.answer).toBe(draft.input.answer);
  expect(answer).not.toHaveProperty("context");
  state.game.launcherInstall.detectedVersion = "2";
  expect(await answersFor({game},true)).toHaveLength(0);
  expect(await guideInventory([game])).toHaveLength(0);
  const queue = await (await GET(new Request(url+"?queue=attention"))).json();
  expect(queue.rows[0].issue).toContain("changed");
  expect((await post({action:"retract",revision:2,reason:"New build"})).status).toBe(200);
  const saved = await CatalogEvidence.findOne().lean();
  expect(saved?.history.map(h=>h.action)).toEqual(["submit","approve","retract"]);
  expect(saved?.live).toBeUndefined();
});
