import { describe, it, expect } from "vitest";
import {
  isClientNetworkFailure,
  buildAutoBugDescription,
  pushMessageSample,
  autoBugFingerprint,
} from "./autoBugReport";

describe("save failure diagnostics", () => {
  it("shows the recipe and support reference while grouping repeated failures", () => {
    const input = { event: "error", source: "launcher" as const, code: "SAVE_UPLOAD_ENOSPC", message: "Save upload: ENOSPC", gameSlug: "game", editionSlug: "edition", phase: "saves_upload", stage: "archive", recipeHash: "1234567890abcdef", recipeSource: "catalog", operationId: "first" };
    const description = buildAutoBugDescription(input, input.message);
    expect(description).toContain("Save operation reference: first");
    expect(description).toContain("Save recipe: 1234567890abcdef (catalog)");
    expect(description).toContain("Save stage: archive");
    expect(autoBugFingerprint(input)).toBe(autoBugFingerprint({ ...input, operationId: "second" }));
  });
});

describe("client network failures are not catalog bugs", () => {
  it("recognises the launcher's own wording for a dead connection", () => {
    // Verbatim from a filed report: the launcher appends the game's website to
    // every download failure, so the text also accuses a mirror that was fine.
    expect(
      isClientNetworkFailure(
        "Download failed (EAI_AGAIN). Open https://www.g4g.it/2011/04/07/streets-of-rage-remake-v5-0-final-version/ if the mirror is down."
      )
    ).toBe(true);
    expect(isClientNetworkFailure("Download failed (ENETUNREACH)")).toBe(true);
    expect(isClientNetworkFailure("Download failed (ENETDOWN)")).toBe(true);
  });

  it("recognises a proxy or VPN refusing the launcher's update check", () => {
    // Verbatim from a LAUNCHER_UPDATE_FAILED report on 0.3.230.
    expect(isClientNetworkFailure("net::ERR_TUNNEL_CONNECTION_FAILED")).toBe(true);
    expect(isClientNetworkFailure("net::ERR_INTERNET_DISCONNECTED")).toBe(true);
    expect(isClientNetworkFailure("net::ERR_CERT_DATE_INVALID")).toBe(false);
  });

  it("still reports failures that are ours or upstream's", () => {
    expect(isClientNetworkFailure("Download failed (HTTP 404)")).toBe(false);
    expect(isClientNetworkFailure("No matching asset for TES3MP/TES3MP tes3mp-0.8.1-vr")).toBe(
      false
    );
    // One host's DNS record going away really is a mirror that died.
    expect(isClientNetworkFailure("Download failed (ENOTFOUND)")).toBe(false);
    expect(isClientNetworkFailure("checksum mismatch")).toBe(false);
  });

  it("never throws on a missing message", () => {
    expect(isClientNetworkFailure(null)).toBe(false);
    expect(isClientNetworkFailure(undefined)).toBe(false);
    expect(isClientNetworkFailure("")).toBe(false);
  });
});

describe("auto bug description intelligence", () => {
  it("groups stream failures by stage and code while retaining session diagnostics", () => {
    const base = {
      event: "remote_play_failed",
      source: "website" as const,
      code: "FIRST_FRAME_TIMEOUT",
      phase: "video",
      couchSessionId: "session-123",
      transport: "webrtc",
      connectionState: "connected",
      iceState: "completed",
    };
    expect(autoBugFingerprint({ ...base, message: "first machine" })).toBe(
      autoBugFingerprint({ ...base, message: "second machine" })
    );
    const description = buildAutoBugDescription(base, "No video frame arrived");
    expect(description).toContain("Couch session: session-123");
    expect(description).toContain("Transport: webrtc");
    expect(description).toContain("Connection: connected");
    expect(description).toContain("ICE: completed");
  });
  it("includes structured install and OpenMW fields", () => {
    const description = buildAutoBugDescription(
      {
        event: "install_failed",
        source: "launcher",
        code: "ASSET_NOT_FOUND",
        phase: "install",
        gameSlug: "morrowind",
        editionSlug: "openmw",
        gameTitle: "Morrowind",
        osVersion: "10.0.19045",
        architecture: "x64",
        repo: "OpenMW/openmw",
        assetPattern: "openmw-.*-win64\\.zip$",
        version: "openmw-0.51.0",
        httpStatus: null,
      },
      "No matching asset for OpenMW/openmw openmw-0.51.0"
    );
    expect(description).toContain("Edition: openmw");
    expect(description).toContain("Repo: OpenMW/openmw");
    expect(description).toContain("Asset pattern: openmw-.*-win64\\.zip$");
    expect(description).toContain("Version: openmw-0.51.0");
    expect(description).toContain("OS: 10.0.19045");
    expect(description).toContain("Arch: x64");
    expect(description).toContain("No matching asset for OpenMW/openmw openmw-0.51.0");
  });

  it("includes launch stderr and Morrowind data flags", () => {
    const description = buildAutoBugDescription(
      {
        event: "launch_failed",
        source: "launcher",
        code: "MORROWIND_DATA_MISSING",
        phase: "spawn",
        gameSlug: "morrowind",
        editionSlug: "tes3mp",
        exeBasename: "tes3mp.exe",
        exitCode: 1,
        morrowindDataFound: false,
        openmwCfgWritten: false,
        stderrTail: "No content file given (esm/esp). Aborting...",
      },
      "needs Morrowind game data"
    );
    expect(description).toContain("Exe: tes3mp.exe");
    expect(description).toContain("Exit code: 1");
    expect(description).toContain("Morrowind data found: false");
    expect(description).toContain("openmw.cfg written: false");
    expect(description).toContain("No content file given");
  });

  it("keeps distinct message samples newest-last and capped", () => {
    expect(pushMessageSample([], "a")).toEqual(["a"]);
    expect(pushMessageSample(["a"], "a")).toEqual(["a"]);
    expect(pushMessageSample(["a"], "b")).toEqual(["a", "b"]);
    expect(pushMessageSample(["a", "b", "c", "d", "e"], "f")).toEqual(["b", "c", "d", "e", "f"]);
  });

  it("fingerprints still include message hash", () => {
    const a = autoBugFingerprint({
      event: "launch_failed",
      source: "launcher",
      code: "EARLY_EXIT",
      gameSlug: "morrowind",
      editionSlug: "tes3mp",
      message: "one",
    });
    const b = autoBugFingerprint({
      event: "launch_failed",
      source: "launcher",
      code: "EARLY_EXIT",
      gameSlug: "morrowind",
      editionSlug: "tes3mp",
      message: "two",
    });
    expect(a).not.toEqual(b);
  });
});
