"use strict";

const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BYTES = 4_000_000;
// The site checks a photo for up to 40 seconds before it answers.
const PHOTO_TIMEOUT_MS = 60_000;

/** Turns a choice from the picture window into the site's profile update form. */
function pictureForm(change) {
  const form = new FormData();
  if (typeof change?.preset === "string" && /^[a-z0-9-]{1,40}$/.test(change.preset)) {
    form.set("preset", change.preset);
  } else if (change?.remove === true) {
    form.set("removePicture", "1");
  } else if (change?.bytes instanceof Uint8Array && TYPES.has(change.type)
      && change.bytes.byteLength > 0 && change.bytes.byteLength <= MAX_BYTES) {
    const position = Math.round(Number(change.position));
    form.set("picture", new Blob([change.bytes], { type: change.type }), "picture");
    form.set("position", String(position >= 0 && position <= 100 ? position : 50));
  } else return null;
  return form;
}

async function saveProfilePicture(change, { url, headers, send, resolve }) {
  const body = pictureForm(change);
  if (!body) return { error: "Choose a JPEG, PNG or WebP up to 4 MB." };
  try {
    const response = await send(url, { method: "PATCH", headers, body }, body.has("picture") ? PHOTO_TIMEOUT_MS : 15_000);
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      return { error: data?.error || "Couldn’t save your picture. Try again." };
    }
    return { image: resolve(data.image) };
  } catch {
    return { error: "Couldn’t reach PlayBound. Try again." };
  }
}

module.exports = { pictureForm, saveProfilePicture };
