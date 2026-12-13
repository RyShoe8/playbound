import assert from "node:assert/strict";
import { test } from "node:test";
globalThis.window = { playbound: {} };
const { buildCompletionTimesHtml } = await import("./views/detail.js");

test("older responses and games without applicable times leave no empty card", () => {
  for (const data of [undefined, null, {}, { rows: [] }]) assert.equal(buildCompletionTimesHtml(data), "");
});

test("renders the supplied edition scope and just the measured categories", () => {
  const html = buildCompletionTimesHtml({ scope: "Original campaign · <Game>",
    rows: [{ label: "Main story", duration: "19.5 h", reports: 38 }] });
  assert.match(html, /Original campaign · &lt;Game&gt;/);
  assert.match(html, /19.5 h/);
  assert.match(html, /38 player reports/);
  assert.doesNotMatch(html, /Completionist|side quests/);
});

test("shows low report counts without relying on a hover tooltip", () => {
  const html = buildCompletionTimesHtml({ rows: [
    { label: "Completionist", duration: "54 h", reports: 1, sample: "1 report" },
  ] });
  assert.match(html, /<small>1 report<\/small>/);
  assert.doesNotMatch(html, /Main story|side quests/);
});
