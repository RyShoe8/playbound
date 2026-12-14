"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { runInNewContext } = require("node:vm");
const { test } = require("node:test");

const source = readFileSync(join(__dirname, "daggerfallBaseChoice.js"), "utf8")
  .replace('import { showBrandedChoice } from "./installPrompt.js";', "")
  .replace("export function promptDaggerfallBaseChoice", "function promptDaggerfallBaseChoice");

function harness(answer) {
  const specs = [];
  const showBrandedChoice = async (spec) => { specs.push(spec); return answer; };
  const context = { showBrandedChoice, Promise };
  runInNewContext(`${source}\nglobalThis.prompt = promptDaggerfallBaseChoice;`, context);
  return { specs, prompt: context.prompt };
}

test("Daggerfall dependency choice uses the shared branded choice sheet", async () => {
  const ui = harness("base-first");
  assert.equal(await ui.prompt("Daggerfall Online"), "base-first");
  const spec = ui.specs[0];
  assert.equal(spec.title, "Daggerfall Online needs Daggerfall");
  assert.equal(spec.choices.map((c) => c.id).join(","), "base-first,edition-only");
  assert.equal(spec.choices[0].featured, true);
});

test("the edition name is passed as text for the sheet to escape", async () => {
  const ui = harness("cancel");
  assert.equal(await ui.prompt("Daggerfall <Online>"), "cancel");
  assert.match(ui.specs[0].title, /Daggerfall <Online>/);
});
