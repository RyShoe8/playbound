import { expect, it, vi } from "vitest";
import { probeDirectUrl } from "./catalogVersionProbe";
import { withAutoHealGame } from "./healBrokenInstall";

vi.mock("./catalogVersionProbe", () => ({ probeDirectUrl: vi.fn() }));
vi.mock("./discoverInstall", () => ({ findDirectInstaller: vi.fn() }));

const broken = { status: "broken" as const, detectedVersion: null };
const install = { kind: "direct-zip", url: "http://mrboom.mumble.info/" };
const url = "https://github.com/Javanaise/mrboom-libretro/releases/download/5.2/MrBoom-win64-5.2.zip";

it("repairs the retired host with the Windows executable archive", async () => {
  vi.mocked(probeDirectUrl).mockResolvedValueOnce({status:"ok", detectedVersion:"5.2"});
  expect(await withAutoHealGame(broken, install)).toMatchObject({
    status:"updated", patch:{kind:"direct-zip", url, fileName:"MrBoom-win64-5.2.zip", versionLabel:"5.2"},
  });
  expect(probeDirectUrl).toHaveBeenCalledWith(url, "5.2");
});

it.each(["skipped", "broken"] as const)("leaves the recipe alone when the Windows check is %s", async status => {
  vi.mocked(probeDirectUrl).mockResolvedValueOnce({status, detectedVersion:null});
  expect(await withAutoHealGame(broken, install)).toBe(broken);
});

it("does not override disabled installs or similar domains", async () => {
  vi.mocked(probeDirectUrl).mockClear();
  for (const change of [{enabled:false}, {url:"https://mrboom.mumble.info.example.org/"}]) {
    expect(await withAutoHealGame(broken, {...install, ...change})).toBe(broken);
  }
  expect(probeDirectUrl).not.toHaveBeenCalled();
});

it("does not replace an itch.io upload with a GitHub archive", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    expect(await withAutoHealGame(broken, {
      kind: "itch-zip", repo: "example/game", url: "https://example.itch.io/game",
    })).toBe(broken);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
