// Only the edition's own release tile belongs beside its name. Keep the
// existing artwork for the widescreen library face and full media viewer.
export function prependEditionTile(parent, edition, compact = false) {
  const src = edition?.linkedArt?.tile;
  if (!parent || !src || parent.querySelector(".edition-tile")) return;
  const image = parent.ownerDocument.createElement("img");
  image.className = "edition-tile";
  image.alt = `${edition.editionName || edition.name || "Edition"} cover art`;
  image.width = compact ? 28 : 64;
  image.height = compact ? 42 : 96;
  image.loading = "lazy";
  image.addEventListener("error", () => image.remove(), { once: true });
  image.src = src;
  parent.prepend(image);
}
