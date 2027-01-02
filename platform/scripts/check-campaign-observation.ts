import { inspectObservation } from "../src/lib/events/campaignObservationReview";
import { readPrivateFile } from "./campaign-files";

try {
  const args = process.argv.slice(2);
  if (args.length !== 3) throw Error();
  const [game, edition, file] = args;
  const text = new TextDecoder("utf-8", { fatal: true }).decode(readPrivateFile(file, 1024 * 1024));
  console.log(JSON.stringify(inspectObservation(game, edition, text)));
} catch {
  // Never echo filenames, raw logs or decoder errors in terminal history.
  console.error("Check the game, edition and observer output. Supply exactly one complete UTF-8 observation with no other console lines.");
  process.exitCode = 1;
}
