import { inspectObservation } from "../src/lib/events/campaignObservationReview";
import { observationPlans } from "../src/lib/events/campaignObservations";
import { readPrivateFile } from "./campaign-files";

try {
  const args = process.argv.slice(2);
  if (args.length !== 3) throw Error();
  const [game, edition, file] = args;
  const plan = observationPlans.get(game);
  if (!plan || plan.edition !== edition) throw Error();
  const bytes = readPrivateFile(file, (plan.replay ? 64 : 1) * 1024 * 1024);
  console.log(JSON.stringify(inspectObservation(game, edition, bytes)));
} catch {
  // Never echo filenames, raw logs or decoder errors in terminal history.
  console.error("Check the game, edition and input file. Use one complete observation or a supported server replay.");
  process.exitCode = 1;
}
