/**
 * Upstream packages are sometimes replaced in place: the same URL starts
 * serving a newer, differently sized file (Wing Commander RTX, Dec 10 2026).
 * An artifact row describes one exact file, so archiving the new bytes under
 * the old row would mislabel them, and the old bytes can no longer be fetched.
 * These helpers detect that before a multi-GB transfer starts and name the
 * row the current file belongs to.
 */

export type SourceRevision = { sizeBytes: number; lastModified: string | null };

/** Current byte length of a public source, or null when it cannot be told. */
export async function probeSourceRevision(
  url: string,
  request: typeof fetch = fetch
): Promise<SourceRevision | null> {
  try {
    const res = await request(url, {
      method: "GET",
      headers: { Range: "bytes=0-0" },
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
    const lastModified = res.headers.get("last-modified");
    const range = (res.headers.get("content-range") || "").match(/^bytes\s+\d+-\d+\/(\d+)$/i);
    // Never read a full-length body: a server that ignores Range sends the whole file.
    await res.body?.cancel().catch(() => {});
    if (res.status === 206 && range) return { sizeBytes: Number(range[1]), lastModified };
    if (res.status === 200) {
      const length = Number(res.headers.get("content-length"));
      if (Number.isSafeInteger(length) && length > 0) return { sizeBytes: length, lastModified };
    }
    return null;
  } catch {
    return null;
  }
}

/** A version label for the current file: its upload date, like the launcher's dated releases. */
export function revisionVersion(lastModified: string | null, now = new Date()): string {
  const parsed = lastModified ? new Date(lastModified) : null;
  const date = parsed && Number.isFinite(parsed.getTime()) ? parsed : now;
  return date.toISOString().slice(0, 10);
}

/**
 * The id the launcher would report for the same package at a new version.
 * Launcher edition ids are `slug--edition--version--file`; other rows get the
 * version appended so they can never collide with the original.
 */
export function revisionArtifactId(artifactId: string, oldVersion: string | null | undefined, newVersion: string): string {
  const old = String(oldVersion || "").trim();
  if (old && artifactId.includes(`--${old}--`)) return artifactId.replace(`--${old}--`, `--${newVersion}--`);
  if (old && artifactId.includes(`/${old}/`)) return artifactId.replace(`/${old}/`, `/${newVersion}/`);
  return `${artifactId}--${newVersion}`;
}
