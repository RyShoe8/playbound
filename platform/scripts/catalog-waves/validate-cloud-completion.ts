/** Offline validation only. Never opens a database or applies a wave. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWave, validateWaveValues } from "../insert-catalog-wave";
import { launchFixesSchema } from "../../src/lib/launchFixes";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function omit(value: unknown, key: string) {
  const copy = { ...object(value) };
  delete copy[key];
  return copy;
}
async function main() {
  const names = process.argv.slice(2);
  if (!names.length) throw new Error("Provide reviewed cloud-save wave filenames");
  let total = 0;
  const recipeProblems: string[] = [];
  for (const name of names) {
    if (!/^cloud-(?:completion|testing-ready|followup)-[A-Za-z][A-Za-z0-9.-]*\.json$/.test(name)) throw new Error("Expected a cloud-save wave filename");
    const wave = parseWave(JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")));
    for (const operation of wave.operations) {
      assert.deepEqual(Object.keys(operation.expected), Object.keys(operation.set));
      assert.equal(Object.keys(operation.set).length, 1, operation.key);
      const field = Object.keys(operation.set)[0];
      assert.ok(["launcherInstall.fixes", "installConfig.playbound_installer.fixes", "installConfig"].includes(field), field);
      let before: unknown = operation.expected[field], after: unknown = operation.set[field];
      if (field === "installConfig") {
        assert.deepEqual(omit(before, "playbound_installer"), omit(after, "playbound_installer"), operation.key);
        before = object(before).playbound_installer;
        after = object(after).playbound_installer;
        assert.deepEqual(omit(before, "fixes"), omit(after, "fixes"), operation.key);
        before = object(before).fixes;
        after = object(after).fixes;
      }
      assert.deepEqual(omit(before, "saves"), omit(after, "saves"), `${operation.key}: unrelated fixes changed`);
      const validated = launchFixesSchema.safeParse(after);
      if (!validated.success) recipeProblems.push(`${operation.key}: ${JSON.stringify(validated.error.issues)}`);
    }
    await validateWaveValues(wave);
    total += wave.operations.length;
    console.log(`${name}: ${wave.operations.length} exact-field operations checked`);
  }
  if (recipeProblems.length) throw new Error(`Invalid save recipes:\n${recipeProblems.join("\n")}`);
  console.log(`${total} operations validated; no database access`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
