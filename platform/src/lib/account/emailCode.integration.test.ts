import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { POST } from "@/app/api/auth/sign-in-code/route";
import { signInWithCode } from "./emailCode";

let code = "";
const mail = vi.fn(async (_to: string, _subject: string, html: string) => { code = html.match(/>(\d{6})</)![1]; });
vi.mock("@/lib/db", () => ({ default: async () => { if (!mongoose.connection.db) throw Error("Missing temporary Mongo"); } }));
vi.mock("@/lib/mailer", async (original) => ({ ...(await original<object>()), sendMail: (...args: Parameters<typeof mail>) => mail(...args) }));
vi.mock("@/lib/friends/redeemInvites", () => ({ redeemFriendInvitesForEmail: async () => {} }));
vi.mock("@/lib/dedicatedHosting/admins", () => ({ redeemHostingAdminInvites: async () => {} }));

let mongo: MongoMemoryServer, ip = 0;
const users = () => mongoose.connection.db!.collection("users");
const ask = (email: string, from = "10.0.0." + ++ip) => POST(new Request("https://test.local/api/auth/sign-in-code", {
  method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": from }, body: JSON.stringify({ email }),
}));
const wrong = () => code === "000000" ? "000001" : "000000";

beforeAll(async () => {
  vi.stubEnv("NEXTAUTH_SECRET", "local-test");
  vi.stubEnv("RECAPTCHA_SECRET_KEY", "");
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri("email_code_test"));
}, 30000);
afterAll(async () => { vi.unstubAllEnvs(); await mongoose.disconnect(); await mongo?.stop(); });
beforeEach(async () => {
  mail.mockClear();
  code = "";
  await users().deleteMany({});
  await mongoose.connection.db!.collection("ratelimitbuckets").deleteMany({});
  await users().insertMany([
    { _id: new Types.ObjectId(), email: "google@example.com", username: "google", authProviders: ["google"], emailVerified: true, role: "user" },
    { _id: new Types.ObjectId(), email: "new@example.com", username: "new", password: "x", emailVerified: false, role: "user" },
    { _id: new Types.ObjectId(), email: "banned@example.com", username: "banned", disabled: true, emailVerified: true },
  ]);
});

it("signs in a Google account with an emailed code, once", async () => {
  expect((await ask(" Google@Example.com ")).status).toBe(200);
  expect(mail.mock.calls[0][0]).toBe("google@example.com");
  const saved = await users().findOne({ email: "google@example.com" });
  expect(JSON.stringify(saved)).not.toContain(code);
  await expect(signInWithCode("google@example.com", ` ${code.slice(0, 3)} ${code.slice(3)}`)).resolves.toMatchObject({ name: "google", role: "user" });
  await expect(signInWithCode("google@example.com", code)).rejects.toThrow("incorrect or has expired");
});

it("answers the same for unknown and disabled accounts and sends them nothing", async () => {
  const known = await (await ask("google@example.com")).json();
  mail.mockClear();
  for (const email of ["nobody@example.com", "banned@example.com"]) {
    const res = await ask(email);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(known);
  }
  expect(mail).not.toHaveBeenCalled();
});

it("stops after five guesses, even with the right code", async () => {
  await ask("google@example.com");
  await Promise.all(Array.from({ length: 5 }, () => expect(signInWithCode("google@example.com", wrong())).rejects.toThrow()));
  await expect(signInWithCode("google@example.com", code)).rejects.toThrow();
});

it("rejects expired, replaced, borrowed and malformed codes", async () => {
  await ask("google@example.com");
  const first = code;
  await expect(signInWithCode("new@example.com", first)).rejects.toThrow();
  for (const bad of [{ $gt: "" }, "", "12345", null]) await expect(signInWithCode("google@example.com", bad)).rejects.toThrow();
  do { await users().updateOne({ email: "google@example.com" }, { $unset: { x: 1 } }); await ask("google@example.com"); } while (code === first);
  await expect(signInWithCode("google@example.com", first)).rejects.toThrow();
  await users().updateOne({ email: "google@example.com" }, { $set: { signInCodeExpires: new Date(0) } });
  await expect(signInWithCode("google@example.com", code)).rejects.toThrow();
});

it("confirms a new account's email", async () => {
  await ask("new@example.com");
  await signInWithCode("new@example.com", code);
  expect((await users().findOne({ email: "new@example.com" }))?.emailVerified).toBe(true);
});

it("limits how many codes one address can be sent", async () => {
  for (let i = 0; i < 5; i++) expect((await ask("google@example.com")).status).toBe(200);
  expect((await ask("google@example.com")).status).toBe(429);
  expect(mail).toHaveBeenCalledTimes(5);
});
