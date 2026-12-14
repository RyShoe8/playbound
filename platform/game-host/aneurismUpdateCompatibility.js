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

export function validateAneurismUpdate(current, staged) {
  const before = readContract(current);
  const after = readContract(staged);
  for (const key of ["schemaVersion", "databaseSchemaVersion", "networkProtocolVersion", "directoryContractVersion", "releaseChannel"]) {
    const valid = key === "releaseChannel" ? typeof before[key] === "string" && before[key].length > 0 : Number.isInteger(before[key]);
    if (!valid || before[key] !== after[key]) {
      throw new Error(`ANEURISM ${key} changed or is missing. Verify map startup and save migration in staging before activation.`);
    }
  }
}
