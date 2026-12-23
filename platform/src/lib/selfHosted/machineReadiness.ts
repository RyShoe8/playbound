import { machineGames, catalogId } from "../dedicatedHosting/hostGames";
import type { ServerOption } from "../gameHost/catalogSnapshot";
import { forgeEnrollment, orbitEnrollment } from "./availability";
import builds from "./machineBuilds.json";
import checks from "./machineChecks.json";
import windowsTrials from "./windowsTrials.json";

type Result = "passed" | "failed" | "missing" | "untested";
type Evidence = Record<string, {
  run: string;
  date: string;
  digest: string;
  results: Record<string, Result>;
}>;
type Inventory = (key: string) => Pick<ServerOption, "recipe" | "published" | "reason" | "verified">;

const windowsChecks: Partial<Record<keyof typeof machineGames, {check: string}>> = windowsTrials;

export function machineSetup(spec: (typeof machineGames)[keyof typeof machineGames]) {
  const ubuntu = "requiresData" in spec ? "Owner files" : "ubuntuBundle" in spec ? "Installer" : "managed" in spec
    ? ("access" in spec && Array.isArray(spec.access) && spec.access.length ? "Prepared host" : "No public port") : "Installer";
  const windows = "windows" in spec && spec.windows ? "Installer"
    : "windowsPrepared" in spec && spec.windowsPrepared ? ("requiresData" in spec || "ownerFolder" in spec ? "Owner files" : "Trial") : "Unavailable";
  return {ubuntu, windows} as const;
}

// A test on an Arena VPS, a clean agent install and an external cloud
// connection prove different things. This read model grants no access.
export function machineReadiness(describe: Inventory, evidence: Evidence = checks) {
  const images = ["ubuntu-24.04", "windows-2022", "windows-2025"];
  const runs = images.map(image => {
    const record = evidence[image];
    const digest = image.startsWith("windows") ? builds.windows : builds.ubuntu;
    return {
      image, run: record?.run, date: record?.date,
      stale: Boolean(record && record.digest !== digest),
    };
  });
  const rows = Object.entries(machineGames).map(([id, spec]) => {
    const option = catalogId(id);
    const key = option.includes(":") ? option : option + ":base";
    const row = describe(key);
    const recipe = "recipe" in spec ? spec.recipe : id.split(":")[0];
    const mapped = row.recipe === recipe && row.reason !== "Profile mapping mismatch";
    const setup = machineSetup(spec);
    const ubuntu = setup.ubuntu;
    const windows = "ownerFolder" in spec && !(builds.windowsImports as string[]).includes(id)
      ? "Release required" : setup.windows;
    const tests = runs.map(({image,stale}) => {
      const applicable = image.startsWith("windows") ? windows === "Installer" :
        ubuntu === "Installer" || ubuntu === "Owner files";
      if (!applicable) return null;
      if (stale) return "stale";
      return evidence[image]?.results[id] ?? "untested";
    });
    return {
      id, key, title: spec.title, recipe, mapped, ubuntu, windows, tests,
      ...(windows === "Unavailable" ? { windowsCheck: windowsChecks[id as keyof typeof machineGames]?.check } : {}),
      published: row.published,
      arena: !mapped ? "Check mapping" : row.verified ? "Startup verified"
        : row.reason === "Ready" ? "Startup test required" : row.reason,
    };
  }).sort((a,b) => a.title.localeCompare(b.title));
  return {
    rows, runs, windowsSigned: builds.windowsSigned,
    forge: forgeEnrollment(), orbit: orbitEnrollment(),
  };
}
export type MachineReadiness = ReturnType<typeof machineReadiness>;
