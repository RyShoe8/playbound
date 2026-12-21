import { it, expect, vi, afterEach } from "vitest";
import { S3Client } from "@aws-sdk/client-s3";
import { packageKey, packageTargets, inspectPackage } from "./packages";
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
it("uses advertised desktop platforms and skips unpublished or synthetic editions", () => {
  const game = {
    slug: "game",
    platforms: ["Windows", "macOS", "Android"],
    launcherInstall: { enabled: true, kind: "direct-zip" as const },
  };
  const ed = {
    slug: "classic",
    virtual: false,
    visibility: "public" as const,
    status: "active" as const,
    installMethod: "manual" as const,
    installConfig: {},
    platforms: ["Linux"],
  };
  const rows = packageTargets(game, [
    ed,
    { ...ed, virtual: true },
    { ...ed, visibility: "hidden" },
    { ...ed, status: "archived" },
  ]);
  expect(rows.map((r) => r.key)).toEqual([
    "exclusive/game/base/win32.zip",
    "exclusive/game/base/darwin.zip",
    "exclusive/game/classic/linux.zip",
  ]);
  expect(rows[0].issue).toBeUndefined();
  expect(rows[2].issue).toContain("ZIP");
  expect(packageKey("game", "../secret", "win32")).toBeNull();
  expect(packageKey("game", "base", "constructor")).toBeNull();
});
it("distinguishes missing, inaccessible, truncated and usable objects without returning credentials", async () => {
  const client = new S3Client({ region: "us-east-1" });
  const send = vi
    .spyOn(
      client as unknown as { send: () => Promise<{ ContentLength: number }> },
      "send",
    )
    .mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } })
    .mockRejectedValueOnce({ $metadata: { httpStatusCode: 403 } })
    .mockResolvedValueOnce({ ContentLength: 0 })
    .mockResolvedValueOnce({ ContentLength: 321 });
  const check = () => inspectPackage(client, "exclusive/game/base/linux.zip");
  vi.stubEnv("MULTI_PASS_BUCKET", "");
  expect((await check()).status).toContain("not configured");
  expect(send).not.toHaveBeenCalled();
  vi.stubEnv("MULTI_PASS_BUCKET", "test-bucket");
  expect((await check()).status).toBe("Missing file");
  expect((await check()).status).toContain("access denied");
  expect((await check()).status).toContain("incomplete");
  expect(await check()).toEqual({ status: "Available", bytes: 321 });
  client.destroy();
});
