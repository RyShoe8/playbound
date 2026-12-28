type Party = { gameSlug?: string | null; editionSlug?: string | null; importedSlug?: string | null };
export function assertPartyChoice(party: Party, game?: string, edition?: string, imported?: string): void;
export function planKey(at: number, game?: string, edition?: string, imported?: string): string;
