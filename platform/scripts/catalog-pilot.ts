import { readFileSync } from "node:fs";
import { freeze, evaluate } from "../src/lib/publicFacts/pilot";

const [baseline, observation] = process.argv.slice(2);
const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const plan = freeze(read(baseline));
console.log(JSON.stringify(observation ? evaluate(plan, read(observation)) : plan, null, 2));
