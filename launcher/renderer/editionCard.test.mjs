import test from "node:test";
import assert from "node:assert/strict";
import { cardImage, editionCardHtml, fitEditionImage } from "./editionCard.js";

test("fits panoramic campaign titles and logos without shrinking gameplay", () => {
  const img = { style: {}, naturalWidth: 1070, naturalHeight: 300 };
  fitEditionImage(img, false);
  assert.equal(img.style.objectFit, "contain");
  const shot = { style: {}, naturalWidth: 1920, naturalHeight: 1080 };
  fitEditionImage(shot, false);
  assert.deepEqual(shot.style, {});
  fitEditionImage(shot, true);
  assert.equal(shot.style.objectFit, "scale-down");
});

test("an edition row shows only what differs from the original game", () => {
  const html = editionCardHtml(
    { editionName: "Combined <Arms>", editionType: "community", verificationLevel: "community_verified", version: "v1.08", features: ["Online Multiplayer", "Four factions"] },
    { game: { features: ["online multiplayer"], coverImage: "cover.webp" }, needsBase: true },
  );
  assert.match(html, /Combined &lt;Arms&gt;/);
  assert.match(html, /cover\.webp/);
  assert.match(html, /Version 1\.08/);
  assert.match(html, /<li>Four factions<\/li>/);
  assert.doesNotMatch(html, /Online Multiplayer/i);
  assert.match(html, /Needs the original game/);
});

test("an unchecked verification flag overrides a certification tier, except for deprecation", () => {
  const draft = { editionName: "Example", verified: false, verificationLevel: "community_verified" };
  assert.match(editionCardHtml(draft), /Unverified/);
  assert.doesNotMatch(editionCardHtml(draft), /Community Verified/);
  assert.match(editionCardHtml({ ...draft, verificationLevel: "deprecated" }), /Deprecated/);
});

test("missing details leave no empty rows", () => {
  const html = editionCardHtml({ editionName: "Plain" });
  assert.doesNotMatch(html, /edition-about|game-features|edition-note|edition-game|Version|undefined/);
});

test("uses only a resized edition-specific link for a build card", () => {
  const base = { coverImage: "original.webp", linkedArt: {wide:"https://images.gog-statics.com/wrong.png"} };
  const ed = {editionName:"Mod",linkedArt:{wide:"https://shared.fastly.steamstatic.com/blue.jpg"}};
  assert.match(editionCardHtml(ed,{game:base}), /_next\/image.*blue.jpg/);
  assert.match(editionCardHtml({...ed,linkedArt:undefined},{game:base}), /src="original.webp"/);
});

test("an unavailable edition cover can fall back to its own unoptimized project artwork", () => {
  const cover = "https://project.example/cover.jpg";
  const wide = "https://project.example/scene.webp";
  const parent = { linkedArt: { wide: "https://parent.example/parent.webp" } };
  assert.deepEqual(cardImage({ coverImage: cover, linkedArt: { wide } }, parent), { src: cover, fallback: wide });
  assert.equal(cardImage({ linkedArt: { wide } }, parent).src, wide);
  assert.equal(cardImage({ coverImage: cover }, parent).fallback, undefined);
  assert.deepEqual(cardImage({ coverImage: cover, linkedArt: { wide, logo: "logo.png" } }),
    { src: "logo.png", fallback: cover });
});
