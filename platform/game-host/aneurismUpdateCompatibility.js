import fs from "node:fs";
import path from "node:path";

const manifest = "aniv_server_Data/StreamingAssets/aneurism-build-manifest.json";

function readContract(directory) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(path.join(directory, manifest), "utf8"));
  } catch {
    throw new Error("ANEURISM dedicated server compatibility manifest is unreadable");
  }
  if (data?.gameId !== "aneurism-iv" || data.buildRole !== "community-dedicated") {
    throw new Error("ANEURISM package does not identify itself as the dedicated server");
  }
  return data;
}

// Steam 27651983 -> 27779049. Both nm_misery and nm_nightmare loaded
// protocol-28 saves, preserving realm/world identity and SQLite integrity.
// Do not infer compatibility for a different build, channel or schema.
function reviewedTransition(before, after) {
  return before.buildId === "24568" && before.applicationVersion === "21.1.0.0" &&
    before.vcsRevision === "1ad80662cf122a0d440337d6d55e219198df31f5" &&
    after.buildId === "25449" && after.applicationVersion === "22.0.0.2" &&
    after.vcsRevision === "50b45566cb1c180e8cb67a6feb4c3bb8ec2f24ce" &&
    before.networkProtocolVersion === 28 && after.networkProtocolVersion === 30 &&
    [before, after].every(build => build.schemaVersion === 2 &&
      build.databaseSchemaVersion === 19 && build.directoryContractVersion === 1 &&
      build.releaseChannel === "shared" && build.gamePort === 7777 &&
      build.platformGamePort === 27015 && build.platformQueryPort === 27016 &&
      build.publicUdpPortCount === 0);
}

export function validateAneurismUpdate(current, staged) {
  const before = readContract(current);
  const after = readContract(staged);
  for (const key of ["schemaVersion", "databaseSchemaVersion", "networkProtocolVersion", "directoryContractVersion", "releaseChannel"]) {
    if (key === "networkProtocolVersion" && reviewedTransition(before, after)) continue;
    const valid = key === "releaseChannel" ? typeof before[key] === "string" && before[key].length > 0 : Number.isInteger(before[key]);
    if (!valid || before[key] !== after[key]) {
      throw new Error(`ANEURISM ${key} changed or is missing. Verify map startup and save migration in staging before activation.`);
    }
  }
}
