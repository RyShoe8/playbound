import type { PictureChange } from "../../public/library-owned/picturePicker.mjs";

/** The body /api/auth/profile expects for a choice made in the picture chooser. */
export function pictureForm(change: PictureChange): FormData {
  const body = new FormData();
  if ("preset" in change) body.set("preset", change.preset);
  else if ("remove" in change) body.set("removePicture", "1");
  else {
    body.set("picture", change.file);
    body.set("position", String(change.position));
  }
  return body;
}
