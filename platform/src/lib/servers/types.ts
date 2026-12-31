export type ServerLocation = {
  countryCode: string;
  region?: string;
  /** US state / admin code from GeoIP when available (e.g. CA). */
  regionCode?: string;
  /** WGS84 degrees from GeoIP when available. */
  lat?: number;
  lon?: number;
};

export type GameServer = {
  id: string;
  sourceType?: "playbound_hosted";
  communityServerId?: string;
  /** PlayBound Dedicated customer servers: their public page (/servers/[game]/[slug]). */
  pageUrl?: string;
  gameSlug?: string;
  gameTitle?: string;
  editionSlug?: string | null;
  name: string;
  host: string;
  port: number;
  players: number | null;
  maxPlayers: number | null;
  bots?: number | null;
  /** Facts supplied by a live directory or room, never inferred from the display name. */
  acceptingPlayers?: boolean;
  gameVersion?: string;
  /** The same room may advertise a second protocol, sometimes on another port. */
  alternateEndpoint?: { gameVersion: string; host: string; port: number };
  populationCheckedAt?: string;
  map: string | null;
  gameType: string | null;
  /**
   * Raw client-join key for the provider's mod/variant, when the provider
   * distinguishes one — e.g. OpenRA's "ra"/"cnc"/"d2k". Distinct from
   * `gameType`, which is a display label. Null when the provider has only
   * one variant or doesn't expose this.
   */
  mod?: string | null;
  location: ServerLocation | null;
  protected: boolean;
};

export type ServerListResult = {
  supported: boolean;
  servers: GameServer[];
  updatedAt: string;
  error?: string;
};

export interface ServerProvider {
  slug: string;
  fetchServers: () => Promise<GameServer[]>;
  /** The counter is the only upstream evidence. Failure must preserve the last snapshot. */
  countOnly?: boolean;
  fetchPlayerCount?: () => Promise<{ players: number; servers: number }>;
}

export const MAX_SERVERS = 100;
