/** Operator opt-in only. Hunter credentials must never cross a cleartext host connection. */
export function frontierEnabled() {
  if (process.env.PLAYBOUND_FRONTIER_RENTALS !== "1") return false;
  try {
    const url = new URL(process.env.GAME_HOST_URL?.trim() ?? "");
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
