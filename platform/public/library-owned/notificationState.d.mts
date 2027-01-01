type Notice = {
  type: string;
  expiresAt?: string;
  meta?: { partyId?: string | null; actions?: string[]; expiresAt?: string; inviteStatus?: string };
};
export function closedInvite(item: Notice, now?: number): string;
export function canJoinParty(item: Notice): boolean;
