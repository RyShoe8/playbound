import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Run real package tools after the parallel Node suite. Keeping these checks
// out of test workers avoids competing subprocess deadlines on busy runners.
if (process.platform === "linux") {
  for (const name of ["nativePackageBoundary.test.py", "reviewedComponentArchive.test.py"]) {
    console.log(`Linux boundary suite: ${name}`);
    const result = spawnSync("/usr/bin/python3", [fileURLToPath(new URL(name, import.meta.url)), "--verbose"], {
      stdio: "inherit",
      timeout: 90_000,
    });
    if (result.error || result.signal || result.status !== 0) {
      console.error(`${name} failed: ${result.error?.message || result.signal || `exit ${result.status}`}`);
      process.exit(result.status || 1);
    }
  }
}
