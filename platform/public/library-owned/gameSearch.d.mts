export function rankGames<T extends {title: string}>(games: readonly T[], query: string, options?: { titlesOnly?: boolean }): T[];
