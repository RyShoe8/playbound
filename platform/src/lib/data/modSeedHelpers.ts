import type { GameFaq, InstallStep } from "./types";

export type ModSeed = {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  baseGameSlug: string;
  developerSlug: string;
  license: string;
  releaseYear: number;
  sizeMB: number;
  website: string;
  githubRepo?: string | null;
  downloadKind: "github-zip" | "direct-zip" | "external";
  assetPattern?: string | null;
  directUrl?: string | null;
  /** A checksum-pinned archive containing an installer, rather than files to overlay. */
  installerFile?: string;
  archiveSha256?: string;
  installRelativePath: string;
  art?: { from: string; to: string; icon: string };
  coverImage?: string;
  screenshots?: string[];
  videos?: string[];
  published: boolean;
  managedBy: "admin" | "developer";
  longDescription?: string;
  whatItChanges?: string;
  compatibility?: string;
  /** Empty/omit = all OSes. Windows / macOS / Linux only. */
  platforms?: ("Windows" | "macOS" | "Linux")[];
  installSteps?: InstallStep[];
  faq?: GameFaq[];
  /**
   * When the mod joined the catalog (ISO time). Seed mods have no database
   * createdAt, so without this they sort as the oldest mods and never reach
   * "Newest Mods" on the home pages. Set it on every new seed batch.
   */
  addedAt?: string;
};

/** Preserve the supplied project copy. Padding is not editorial readiness. */
function modCopy(opts: {
  title: string;
  baseTitle: string;
  summary: string;
  changes: string;
  installHint?: string;
}): { longDescription: string; whatItChanges: string } {
  const longDescription = [...new Set([opts.summary.trim(), opts.changes.trim()])].filter(Boolean).join("\n\n");
  return { longDescription, whatItChanges: opts.changes };
}

export function ghMod(
  partial: Omit<ModSeed, "published" | "managedBy" | "longDescription" | "whatItChanges"> & {
    summary: string;
    changes: string;
    baseTitle: string;
    installHint?: string;
  }
): ModSeed {
  const { summary, changes, baseTitle, installHint, ...rest } = partial;
  const editorial = modCopy({
    title: rest.title,
    baseTitle,
    summary,
    changes,
    installHint,
  });
  return {
    ...rest,
    published: true,
    managedBy: "admin",
    ...editorial,
  };
}
