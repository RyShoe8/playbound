export function cardInfo(item: {
  title: string;
  kind?: string;
  about?: string | null;
  parent?: string | null;
  year?: number | null;
  platforms?: readonly string[] | null;
  genres?: readonly string[] | null;
  features?: readonly string[] | null;
  playing?: number | null;
  maxPlayers?: number | null;
  details?: (string | null | undefined | false)[];
}): string;
export function sectionInfo(key: string): string | undefined;
export function mountCardInfo(): () => void;
