/**
 * Games whose own terms rule out paid hosting. PlayBound can still run party
 * rooms or support a player's own server, so nothing here is work left to do.
 * Remove an entry only with written permission from the rights holder.
 */
const barred = new Map<string, string>([
  ["knockout-city", "Velan's user agreement allows personal, non-commercial use only (https://knockoutcity.com/legal/user-agreement)."],
  ["unreal-tournament-2004", "The game's licence does not allow networking or renting it for commercial purposes."],
  ["urban-terror", "The Quake III SDK licence it ships with does not allow commercial use."],
  ["sven-co-op", "Its licence does not allow commercial use without the team's permission."],
  ["zombie-panic-source", "Its Source SDK and FMOD licences cover non-commercial use only."],
  ["mechwarrior-living-legends", "It runs under a non-profit BattleTech licence, as Sarna.net reports."],
]);

export const rentalBarredReason = (slug: string) => barred.get(slug) ?? null;
