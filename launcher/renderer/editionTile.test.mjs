import assert from "node:assert/strict";
import test from "node:test";
import { prependEditionTile } from "./editionTile.js";

function container() {
  const children = [];
  return {
    children,
    querySelector: () => children[0],
    prepend: image => children.unshift(image),
    ownerDocument: {
      createElement(tag) {
        assert.equal(tag, "img");
        const image = new globalThis.EventTarget();
        image.remove = () => children.splice(children.indexOf(image), 1);
        return image;
      },
    },
  };
}

test("a release tile never substitutes the cover, logo or gallery", () => {
  const parent = container();
  prependEditionTile(parent, { linkedArt: { poster: "poster.jpg", logo: "logo.png" } });
  prependEditionTile(parent, undefined);
  assert.equal(parent.children.length, 0);
});

for (const compact of [false, true]) {
  test("renders a single " + (compact ? "library" : "heading") + " tile and removes it on error", () => {
    const parent = container();
    const edition = { [compact ? "name" : "editionName"]: "Inferno", linkedArt: { tile: "https://example.com/edition.png" } };
    prependEditionTile(parent, edition, compact);
    prependEditionTile(parent, edition, compact);
    assert.equal(parent.children.length, 1);
    const [image] = parent.children;
    assert.equal(image.alt, "Inferno cover art");
    assert.equal(image.src, edition.linkedArt.tile);
    assert.equal(image.loading, "lazy");
    assert.deepEqual([image.width, image.height], compact ? [28, 42] : [64, 96]);
    image.dispatchEvent(new Event("error"));
    assert.equal(parent.children.length, 0);
  });
}
