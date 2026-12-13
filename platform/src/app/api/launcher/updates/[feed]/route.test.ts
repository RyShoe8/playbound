import { describe, expect, it, vi } from "vitest";
import { GET } from "./route";

vi.mock("@/lib/launcherDownloadResolve", () => ({
  publicFeeds: {"latest.yml":"windows","latest-mac.yml":"macos","latest-linux.yml":"linux"},
  publicRelease: async (os: string) => ({
    filename: os === "windows" ? "PlayBound-Setup-1.2.3.exe" : os === "macos" ? "PlayBound-macOS-1.2.3.dmg" : "PlayBound-Linux-1.2.3.AppImage",
    version:"1.2.3", sizeBytes:42, sha512:"hash", createdAt:new Date(0),
  }),
}));
describe("launcher update feeds", () => {
  it.each(["admin.yml"])('%s resolves without a database connection', async (feed) => {
    const response = await GET(new Request(`https://playbound.club/api/launcher/updates/${feed}`), {
      params: Promise.resolve({ feed }),
    });

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      `https://mt8u2b96lweefbpb.public.blob.vercel-storage.com/launcher/${feed}`
    );
  });
  it.each(["latest.yml", "latest-mac.yml", "latest-linux.yml"])("points %s at the exact public installer", async feed => {
    const res = await GET(new Request("https://playbound.club"), {params:Promise.resolve({feed})});
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/url: https:\/\/playbound\.club\/api\/launcher\/download\/PlayBound-/);
  });
});
