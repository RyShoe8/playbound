import { readFileSync } from "node:fs";
import { measure } from "../src/lib/publicFacts/metrics";

const [file, game, end] = process.argv.slice(2);
try {
  const events = readFileSync(file, "utf8").trim().split(/\r?\n/).map(line => JSON.parse(line));
  console.log(JSON.stringify(measure(events, game, end), null, 2));
} catch {
  console.error("Invalid private input. Expected a normalized JSONL file, game slug and exclusive UTC end date.");
  process.exitCode = 1;
}
