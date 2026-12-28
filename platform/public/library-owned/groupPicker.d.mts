type Game = { slug: string; title: string; editionSlug?: string; edition: string; cover?: string | null };
type Party = { id: string; selection?: string; gameSlug?: string; editionSlug?: string };
export function groupPicker(
  friends: { id: string; username: string }[],
  api: {
    planner: import("./partyChoice.mjs").Planner;
    openPlan: (id: string) => void;
    find: (friends: string[]) => Promise<{ games: Game[] }>;
    party: (game: Game) => Promise<Party>;
    invite: (
      party: Party,
      ids: string[],
    ) => Promise<{ results: Array<{ status: number; alreadyMember?: boolean }> }>;
  },
): HTMLDetailsElement & { setTime: (when: number, freeIds?: string[]) => void };
