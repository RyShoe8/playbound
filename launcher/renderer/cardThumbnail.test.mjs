import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("./shared.js", import.meta.url), "utf8");
const code = source.slice(source.indexOf("const RESIZABLE_IMAGE_HOSTS ="),
  source.indexOf("\n}", source.indexOf("export function resizedImageUrl")) + 2);
const thumbnail = Function("state", code.replace("export function", "function") + ";return resizedImageUrl")({});
const wide = "https://media.moddb.com/images/mods/1/1/1/header.jpg";

test("server approval only applies to the exact wide image", () => {
  const art = { wide, cardThumbnail: true };
  const result = new URL(thumbnail(wide, 640, art));
  assert.equal(result.pathname, "/_next/image");
  assert.equal(result.searchParams.get("url"), wide);
  assert.equal(result.searchParams.get("w"), "640");
  assert.equal(thumbnail(wide + "?other", 640, art), wide + "?other");
});

test("fixed card paths stay on PlayBound and are bound to the exact wide URL", () => {
  const cardPath = "/media/cards/0123456789abcdefabcd.webp";
  const art = { wide, cardThumbnail: false, cardPath };
  assert.equal(thumbnail(wide, 640, art), "https://playbound.club" + cardPath);
  assert.equal(thumbnail(wide + "?new", 640, art), wide + "?new");
  for (const path of ["//example.org/img", "/api/me", cardPath + "?other", cardPath + "/../other"]) {
    assert.equal(thumbnail(wide, 640, { ...art, cardPath: path }), wide);
  }
});

test("old feeds retain legacy fallbacks and a server veto is respected", () => {
  assert.equal(thumbnail(wide), wide);
  const steam = "https://shared.akamai.steamstatic.com/test.jpg";
  assert.notEqual(thumbnail(steam), steam);
  assert.equal(thumbnail(steam, 640, { wide: steam, cardThumbnail: false }), steam);
});
