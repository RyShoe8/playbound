/**
 * Steam trailers keep their sound in a separate HLS audio rendition. The light
 * hls.js build has no alternate-audio support, so it played them silently.
 * Guard against the launcher going back to a build without it.
 *
 * Run: node renderer/hlsVideo.test.mjs
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("launcher loads an hls.js build with alternate audio support", () => {
  const source = readFileSync(new URL("./hlsVideo.js", import.meta.url), "utf8");
  const match = source.match(/import\("(\.\/vendor\/[^"]+)"\)/);
  assert.ok(match, "hlsVideo.js should import a vendored hls.js build");
  assert.doesNotMatch(match[1], /light/);
  const bundle = readFileSync(new URL(match[1], import.meta.url), "utf8");
  assert.match(bundle, /\bAudioStreamController\b/);
  assert.match(bundle, /\bAudioTrackController\b/);
  assert.doesNotMatch(bundle, /audioStreamController: undefined/);
});
