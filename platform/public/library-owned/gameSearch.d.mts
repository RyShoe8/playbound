export function rankGames<T extends {title: string}>(games: readonly T[], query: string, options?: { titlesOnly?: boolean }): T[];
export function createGameSearch<T extends {title: string}>(games: readonly T[], options?: { titlesOnly?: boolean }): (query: string) => T[];
