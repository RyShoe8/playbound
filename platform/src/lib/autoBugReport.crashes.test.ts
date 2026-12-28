import { expect, it, vi } from "vitest";
import { maybeUpsertAutoBugFromTelemetry } from "./autoBugReport";
import { parseLauncherDiagnostics } from "./telemetry/server/launcherDiagnostics";

const mocks = vi.hoisted(() => ({ create: vi.fn(), findOne: vi.fn() }));
vi.mock("@/lib/db", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/lib/models/BugReport", () => ({ default: mocks }));

it("shows bounded crash context in Admin and groups by the failing call rather than session data", async () => {
  const properties = {
    source: "launcher", code: "SPAWN_UNKNOWN", message: "Could not start Helper.exe (UNKNOWN)",
    exeBasename: "Helper.exe", phase: "unhandledRejection", platform: "windows", launcherVersion: "0.3.317",
    crashId: crypto.randomUUID(),
  };
  for (const [frame, uptimeSec] of [["main.js:200:5", 4], ["main.js:200:5", 30], ["main.js:300:7", 30]]) {
    await maybeUpsertAutoBugFromTelemetry({ event: "error", properties: {
      ...properties, crashId: crypto.randomUUID(), diagnostics: {
        frames: [frame], errno: -4094, syscall: "spawn", activity: ["1s ago  launcher_ready"],
        uptimeSec, node: "20.18.0", electron: "33.4.11", packaged: true, rssMB: 80, freeMB: 900,
      },
    } });
  }
  const [first, same, other] = mocks.create.mock.calls.map(call => call[0]);
  expect(first.title).toBe("[error] Helper.exe · SPAWN_UNKNOWN");
  for (const detail of ["unhandledRejection", "main.js:200:5", "-4094", "launcher_ready",
    "Electron 33.4.11", "Node 20.18.0", "4s", "80 MB", "900 MB", "Incident:"]) {
    expect(first.description).toContain(detail);
  }
  expect(first.fingerprint).toEqual(same.fingerprint);
  expect(first.fingerprint).not.toEqual(other.fingerprint);
});

it("rejects unexpected paths and command strings in untrusted diagnostics", () => {
  expect(parseLauncherDiagnostics({
    frames: ["C:\\Users\\Alice\\app.asar\\main.js:1:2"], activity: ["0s ago  run --password secret"],
    stack: "Private stack", cwd: "Private folder", env: { password: "secret" },
  })).toEqual({ frames: [], activity: [] });
  expect(parseLauncherDiagnostics("not a diagnostic object")).toBeUndefined();
});
