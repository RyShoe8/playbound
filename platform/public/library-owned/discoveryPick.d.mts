type Result = { slug: string; title: string; parentGameTitle?: string; editionSlug?: string };
export const groupSizes: readonly number[];
export function fitsGroup(
  game: { partyLaunchable?: boolean; maxPlayers?: number | null },
  size: number,
): boolean;
export function pickHistory<T extends Result>(
  random?: () => number,
): {
  update(list: readonly T[], key: string): void;
  next(): void;
  undo(): void;
  reset(): void;
  current(): T | undefined;
  readonly count: number;
  readonly canUndo: boolean;
};
export function mountDiscoveryPick<T extends Result>(
  root: HTMLElement,
  options: {
    open(row: T): void;
    reason(row: T): string;
    art(row: T): (string | null | undefined)[];
  },
): { update(rows: readonly T[], key: string): void; destroy(): void };

export function pickReason(
  row: {
    genres?: string[];
    multiPassExclusive?: boolean;
    partyLaunchable?: boolean;
    maxPlayers?: number | null;
  },
  context: {
    groupSize?: number;
    controller?: boolean;
    playing?: number;
    access?: string;
    local?: boolean;
  },
): string;
