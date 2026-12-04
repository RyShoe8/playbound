import test from "node:test";
import assert from "node:assert/strict";
import { buildPartyVersionGapsHtml } from "./partyVersionGaps.js";

const sync = (members) => ({ hostUsername: "Ryan", members: [{ userId: "h", isHost: true, versionGaps: [] }, ...members] });

test("nothing to say when versions match, or from an older server", () => {
  assert.equal(buildPartyVersionGapsHtml(sync([{ userId: "a", username: "A" }]), "a"), "");
  assert.equal(buildPartyVersionGapsHtml(null, "a"), "");
});

test("offers to update a mod you are behind on", () => {
  const html = buildPartyVersionGapsHtml(
    sync([{ userId: "a", username: "A", versionGaps: [{ kind: "mod", slug: "big-mod", theirs: "1.0", host: "1.1", behind: true }] }]),
    "a",
    { mod: () => "Big Mod" }
  );
  assert.match(html, /You/);
  assert.match(html, /Big Mod 1\.0 \(host 1\.1\)/);
  assert.match(html, /data-mods="big-mod"/);
});

test("points at the game page for an older build, with no button", () => {
  const html = buildPartyVersionGapsHtml(
    sync([{ userId: "a", username: "A", versionGaps: [{ kind: "edition", slug: null, theirs: "1.18.3", host: "1.18.4", behind: true }] }]),
    "a"
  );
  assert.match(html, /Update the game from its page to match Ryan/);
  assert.doesNotMatch(html, /party-version-update/);
});

test("other members get a line but no button, and text is escaped", () => {
  const html = buildPartyVersionGapsHtml(
    sync([{ userId: "b", username: "<b>", versionGaps: [{ kind: "mod", slug: "m", theirs: "2", host: "1", behind: false }] }]),
    "a"
  );
  assert.match(html, /&lt;b&gt;/);
  assert.doesNotMatch(html, /party-version-update/);
});
