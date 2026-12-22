import { describe, expect, it } from "vitest";
import { capabilities } from "../selfHosted/registry";
import { machineUsage } from "./machinePanel.js";

const GB = 1073741824;
const report = { system: "ubuntu", games: ["openarena"], rooms: 10, cores: 8, idleCores: 6, free: 30 * GB, availableMB: 4096 } as const;

describe("machine usage", () => {
  it("shows how much of each total is in use", () => {
    const caps = capabilities.parse({ ...report, diskTotal: 120 * GB, totalMB: 16384 });
    expect(machineUsage(caps)).toEqual([
      { label: "Disk", used: 0.75, text: "90.0 of 120 GB used" },
      { label: "Memory", used: 0.75, text: "12.0 of 16.0 GB used" },
      { label: "CPU", used: 0.25, text: "25% of 8 cores in use" },
    ]);
  });

  it("keeps free amounts for agents that don't report totals or CPU use", () => {
    expect(machineUsage(capabilities.parse({ ...report, idleCores: undefined }))).toEqual([
      { label: "Disk", used: null, text: "30.0 GB free" },
      { label: "Memory", used: null, text: "4.0 GB free" },
      { label: "CPU", used: null, text: "8 cores" },
    ]);
    expect(machineUsage({ free: GB })).toEqual([{ label: "Disk", used: null, text: "1.0 GB free" }]);
  });

  it("stays within 0 and 100% when readings disagree", () => {
    const rows = machineUsage({ ...report, idleCores: 9, diskTotal: 20 * GB, totalMB: 2048 });
    expect(rows.map((row) => row?.used)).toEqual([0, 0, 0]);
  });
});
