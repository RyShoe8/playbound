type Games = {
  gameSlug?: string | null;
  additionalGames?: ReadonlyArray<{ gameSlug: string }> | null;
};

export function includesValorant(event: Games) {
  return event.gameSlug === "valorant" ||
    Boolean(event.additionalGames?.some(game => game.gameSlug === "valorant"));
}

export const VALORANT_TEAM_SIZE = 5;
export const VALORANT_MIN_TEAMS = 4;
const minimumPlayers = VALORANT_MIN_TEAMS * VALORANT_TEAM_SIZE;
export const valorantRequirement =
  `VALORANT requires at least ${VALORANT_MIN_TEAMS} full teams of ${VALORANT_TEAM_SIZE} (${minimumPlayers} players).`;

export function valorantSetupProblem(teamSize: number, capacity?: number | null) {
  if (teamSize !== VALORANT_TEAM_SIZE) return valorantRequirement;
  if (capacity != null && capacity < minimumPlayers) return valorantRequirement;
  return null;
}
