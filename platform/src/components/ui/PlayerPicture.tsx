import { isProfilePicture } from "@/lib/avatarUrl";

/** Fills a round slot with the player's picture, or their initial without one. */
export function PlayerPicture({ username, image }: { username: string; image?: string | null }) {
  return isProfilePicture(image)
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={image} alt={`Profile picture of ${username}`} className="size-full rounded-full object-cover" />
    : username.charAt(0).toUpperCase();
}
