import { PROFILE_PICTURES } from "../../public/library-owned/profilePictures.mjs";

const uploaded = /^\/api\/avatars\/[a-f0-9]{24}\?v=[a-f0-9-]{36}$/;
const crafted = new Set(PROFILE_PICTURES.map((picture) => `/avatars/${picture.id}.svg`));

/** The path of one of PlayBound's own pictures, or null for an unknown id. */
export function craftedPicture(id: unknown): string | null {
  const path = `/avatars/${id}.svg`;
  return typeof id === "string" && crafted.has(path) ? path : null;
}

/** True for a picture we serve ourselves: a screened upload or a crafted one. */
export function isProfilePicture(image: unknown): image is string {
  return typeof image === "string" && (crafted.has(image) || uploaded.test(image));
}

export const isUploadedPicture = (image: unknown): image is string =>
  typeof image === "string" && uploaded.test(image);

export function avatarUrl(image: unknown, id: string): string | null {
  return isProfilePicture(image) && (crafted.has(image) || image.startsWith(`/api/avatars/${id}?v=`)) ? image : null;
}
