import { expect, it } from "vitest";
import { checkServerFiles, serverFileProfile } from "./localServerFiles";

const profiles = [
  ["dayz", "DayZServer", 3],
  ["freelancer", "EXE/FLServer.exe", 3],
  ["quake-iii-arena", "baseq3/pak8.pk3", 9],
  ["return-to-castle-wolfenstein", "main/mp_pakmaps6.pk3", 14],
  ["star-wars-jedi-knight-jedi-academy", "base/assets3.pk3", 4],
  ["star-wars-dark-forces-remaster", "DarkForcesCoop.exe", 2],
  ["starbound", "linux/starbound_server", 2],
  ["stardew-valley", "Stardew Valley.dll", 2],
  ["staxel", "bin/Staxel.Server.exe", 1],
  ["swat-4-gold-edition", "Content/System/Swat4DedicatedServer.exe", 2],
] as const;

it.each(profiles)("checks only known paths under a single %s root", async (slug, required, count) => {
  const profile = serverFileProfile(slug)!;
  const files = new Map<string, Blob>();
  const headers = { linux: [127,69,76,70], windows: [77,90], pk3: [80,75,3,4], data: [1] };
  for (const {path, kind} of profile.needs) {
    expect(path).not.toMatch(/(^\/|\.\.|:)/);
    files.set(path, new Blob([Uint8Array.from(headers[kind]), new Uint8Array(96)]));
  }
  expect(files.size).toBe(count);
  const read = async (path: string) => files.get(path) ?? null;
  expect(await checkServerFiles(profile, read)).toEqual({ missing: [], invalid: [] });
  files.delete(required);
  expect((await checkServerFiles(profile, read)).missing).toEqual([required]);
  files.set(required, new Blob([]));
  expect((await checkServerFiles(profile, read)).invalid).toEqual([required]);
});

it("rejects Outcast instead of treating its extra pack as Academy content", async () => {
  const profile = serverFileProfile("star-wars-jedi-knight-jedi-academy")!;
  const pack = new Blob([new Uint8Array([80,75,3,4]), new Uint8Array(96)]);
  const row = await checkServerFiles(profile, async path => /assets[0125]\.pk3$/.test(path) ? pack : null);
  expect(row.missing).toEqual(["base/assets3.pk3"]);
});

it("rejects HTML download pages and never substitutes an unrelated profile", async () => {
  expect(serverFileProfile("constructor")).toBeUndefined();
  const page = new Blob(["<html>".repeat(50)]);
  const row = await checkServerFiles(serverFileProfile("staxel")!, async () => page);
  expect(row.invalid).toEqual(["bin/Staxel.Server.exe"]);
});

it.each([["dayz", "DayZServer_x64.exe"], ["starbound", "win64/starbound_server.exe"]])(
  "keeps Windows and Linux %s servers distinct", (slug, binary) => {
    const win = serverFileProfile(slug, "windows")!;
    expect(win.needs).toContainEqual({ kind: "windows", path: binary });
    expect(win.needs.some(file => file.kind === "linux")).toBe(false);
    expect(serverFileProfile(slug)!.needs.some(file => file.kind === "linux")).toBe(true);
  });

it("propagates denied access instead of reporting files missing", async () => {
  await expect(checkServerFiles(serverFileProfile("dayz")!, async () => {
    throw new Error("denied");
  })).rejects.toThrow("denied");
});
