type Party = { gameSlug?: string | null; editionSlug?: string | null; importedSlug?: string | null };
export function assertPartyChoice(party: Party, game?: string, edition?: string, imported?: string): void;
export function planKey(at: number, game?: string, edition?: string, imported?: string): string;

export type PlanChoice = { gameSlug?: string; editionSlug?: string; title?: string; imported?: string };
export type Draft = {
  id: string;
  sent: Set<string>;
  details: {
    title: string;
    gameSlug: string | null;
    editionSlug: string | null;
    startsAt: string;
    endsAt: string;
  };
};
export type Planner = {
  plan: (at: number, choice?: PlanChoice, group?: string[]) => Promise<Draft>;
  invite: (draft: Draft, friendId: string) => Promise<void>;
};
export function partyPlanner(
  create: (data: object) => Promise<{ event: unknown }>,
  send: (data: object) => Promise<unknown>,
): Planner;
export type NextParty = {
  id: string;
  title: string;
  gameSlug?: string | null;
  editionSlug?: string | null;
  startsAt: string;
  endsAt: string;
};
export function partyHighlight(
  active: {
    id: string;
    status: string;
    name?: string | null;
    gameTitle?: string | null;
    editionSlug?: string | null;
    configSync?: { editionName?: string | null } | null;
    readiness?: { headline: string } | null;
  } | null,
  plan: NextParty | null | undefined,
  now: number,
): {
  kind: "party" | "plan";
  id: string;
  label: string;
  title: string;
  detail: string;
  action: string;
} | null;

export function partyBlocker(files: {
  hasGame?: boolean; hasEdition?: boolean; missingMods?: readonly unknown[]; versionGaps?: readonly unknown[];
} | undefined, edition?: string | null): string;
