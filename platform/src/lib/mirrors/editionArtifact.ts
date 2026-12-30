export type PackageRow = {
  artifactId: string;
  artifactType?: string | null;
  gameSlug?: string | null;
  relativePath?: string | null;
  version?: string | null;
  filename?: string | null;
};

const segment = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const safeFile = (name: string) => typeof name === "string" &&
  !/[\\/%?#\x00-\x1f]/.test(name) && !/^\.{1,2}$/.test(name);

// Recognize the family even if the rest of an older telemetry row is
// incomplete. Missing metadata must not switch the lookup to the base game.
export function isEditionRow(row: PackageRow) {
  if (row.artifactType === "edition") return true;
  if (row.artifactType && row.artifactType !== "game") return false;
  const [game, slug, release] = row.artifactId.split("--");
  return !!game && game === row.gameSlug && !!slug && slug !== "official" && !!release;
}

// Launcher telemetry predating edition registration reports these as games.
// Extra download IDs contain a numbered filename, but telemetry sends the
// original basename. Never split the slug or filename on single hyphens.
export function launcherEdition(row: PackageRow) {
  const { artifactId, gameSlug, filename, version } = row;
  if (row.artifactType && !["edition", "game"].includes(row.artifactType)) return;
  if (!gameSlug || !segment.test(gameSlug) || !filename || !safeFile(filename)) return;
  const [game, slug, release, ...rest] = artifactId.split("--");
  if (game !== gameSlug || !slug || slug === "official" || !segment.test(slug) || !release || !safeFile(release)) return;
  const extra = /^extra-([1-9]\d*)$/.exec(release);
  const index = extra ? Number(extra[1]) : 0;
  if (!Number.isSafeInteger(index) || rest.join("--") !== (index ? index + "-" + filename : filename)) return;
  if (!index && version && version !== "unknown" && version !== release) return;
  return { slug, index, release };
}

export function editionForArtifact(row: PackageRow) {
  if (row.gameSlug && row.artifactId.startsWith(row.gameSlug + "--")) return launcherEdition(row)?.slug;
  if (row.artifactType !== "edition" || !row.gameSlug) return;
  const path = row.relativePath?.split("/") ?? [];
  // A legacy games/<game>/editions/<version>/<file> has no edition identity.
  const candidate = path[0] === "games" && path[1] === row.gameSlug && path[2] === "editions" && path.length === 6
    ? path[3]
    : path[0] === "launcher-packages" && path[1] === "editions" && path[2] === row.gameSlug && path.length === 5
      ? path[3] : undefined;
  if (candidate && segment.test(candidate)) return candidate;
}

type Package = { url?: string; fileName?: string; checksumMd5?: string };
type Recipe = Package & {
  versionLabel?: string;
  overlayUrl?: string;
  overlayFileName?: string;
  extraOverlays?: Package[];
};

/** Resolve against the current database recipe, including a specific patch. */
export function editionPackage(row: PackageRow, config: unknown) {
  if (!editionForArtifact(row)) return;
  const id = launcherEdition(row);
  if (!config || typeof config !== "object" || !row.filename || !safeFile(row.filename)) return;
  const stored = config as Recipe & { playbound_installer?: Recipe };
  const recipe = stored.playbound_installer ?? stored;
  const version = id && !id.index ? id.release : row.version;
  if (recipe.versionLabel && recipe.versionLabel !== version) return;
  const part = id?.index
    ? recipe.extraOverlays?.[id.index - 1]
    : recipe.overlayUrl
      ? { url: recipe.overlayUrl, fileName: recipe.overlayFileName, checksumMd5: recipe.checksumMd5 }
      : recipe;
  if (!part?.url || typeof part.url !== "string" || !part.url.startsWith("https://")) return;
  try {
    const url = new URL(part.url);
    if (url.username || url.password || url.protocol !== "https:") return;
    const name = part.fileName || decodeURIComponent(url.pathname.split("/").pop() || "");
    if (row.filename !== name) return;
    return { url: part.url, checksumMd5: part.checksumMd5 };
  } catch {
    return;
  }
}
