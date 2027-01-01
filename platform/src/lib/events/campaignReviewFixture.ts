import { expect } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runCampaignCheck } from "../../../scripts/campaign-review";
import { capturePlan, captureArguments } from "./campaignFilePlans";
import type { Binding } from "./campaignReaders";

type Reservation = Binding & { game: string; edition: string; serverPublicKey?: string };

// Run the same offline import as the CLI against the existing native-format
// examples. No operator's files or remote accounts are used.
export async function checkRecordingFiles(b: Reservation, args: string[], expected: Record<string, unknown> = {}) {
  const root = mkdtempSync(join(tmpdir(), "pb-command-"));
  try {
    const file = join(root, "reservation.json");
    const save = (changes: Partial<Reservation>) => writeFileSync(file, JSON.stringify({ ...b, ...changes }));
    const capture = () => runCampaignCheck([file, "--capture", ...args]);
    save({});
    const plan = capturePlan(b.game)!;
    expect(plan).toBeDefined();
    expect(await runCampaignCheck([file, "--preflight"])).toMatchObject({
      arguments: captureArguments(plan), game: b.game, edition: b.edition, stored: false,
    });
    const result = await capture();
    expect(result).toMatchObject({ mode: "review only", game: b.game, edition: b.edition, stored: false, ...expected });
    await expect(runCampaignCheck([file, "--capture", ...args.slice(0, -1)])).rejects.toThrow("Expected --capture");
    save({ edition: "unrelated" });
    await expect(capture()).rejects.toThrow("Expected edition");
    save({ roster: [b.roster[0], b.roster[0]] });
    await expect(capture()).rejects.toThrow("different player");
    // Keep the same seat count and sides, but replace one distinct account.
    // Duplicate checks alone would still accept a substitution.
    const account = b.roster[0].account;
    const other = [..."9876543210abcdef"].map(c => account.slice(0, -1) + c)
      .find(value => b.roster.every(p => p.account !== value));
    if (!other) throw Error("The sample needs a distinct substitute");
    save({ roster: [{ ...b.roster[0], account: other }, ...b.roster.slice(1)] });
    await expect(capture()).rejects.toThrow();
    const opponent = b.roster.find(p => p.team !== b.roster[0].team);
    if (opponent && !["sonic-robo-blast-2-kart", "librecorsa"].includes(b.game)) {
      // The account set is unchanged. A switch across teams must still fail.
      save({ roster: b.roster.map(p => ({ ...p, account: p === opponent ? account :
        p.account === account ? opponent.account : p.account })) });
      await expect(capture(), b.game).rejects.toThrow();
    }
    const preflight = () => runCampaignCheck([file, "--preflight"]);
    save({ roster: b.roster.map(p => ({ ...p, bot: true })) });
    await expect(preflight()).rejects.toThrow("human seats");
    await expect(capture()).rejects.toThrow("human seats");
    if (plan.prepare) {
      await expect(runCampaignCheck([file, "--prepare-"+plan.prepare, root])).rejects.toThrow("human seats");
    }
    if (plan.prepare) {
      save({ map: "invalid map!" });
      await expect(preflight()).rejects.toThrow();
    }
    if (b.game === "hypersomnia") {
      save({ serverPublicKey: undefined });
      await expect(preflight()).rejects.toThrow("public key");
    }
    save({ endedBy: b.startedAfter });
    await expect(capture()).rejects.toThrow("reservation window");
    return result;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export async function checkRecordingSample(game: string, binding: Binding & { serverPublicKey?: string },
  parts: unknown[], expected: Record<string, unknown>, edition = "official") {
  const root = mkdtempSync(join(tmpdir(), "pb-rehearsal-"));
  try {
    const paths = parts.map((part, i) => {
      const path = join(root, "part-" + i);
      writeFileSync(path, typeof part === "string" || part instanceof Uint8Array ? part : JSON.stringify(part));
      return path;
    });
    return await checkRecordingFiles({ ...binding, game, edition }, paths, expected);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
