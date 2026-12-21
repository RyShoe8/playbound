import {
  S3Client,
  HeadObjectCommand,
  GetObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Game } from "@/lib/data/types";
import type { Edition } from "@/lib/editionTypes";

const platforms = {
  win32: "Windows",
  darwin: "macOS",
  linux: "Linux",
} as const;
const slugPattern = /^[a-z0-9][a-z0-9_-]{0,149}$/;
export function packageKey(slug: string, edition: string, platform: string) {
  if (
    !slugPattern.test(slug) ||
    !slugPattern.test(edition) ||
    !Object.hasOwn(platforms, platform)
  )
    return null;
  return `exclusive/${slug}/${edition}/${platform}.zip`;
}
function storage() {
  return new S3Client({
    region: process.env.MULTI_PASS_REGION || "us-east-1",
    maxAttempts: 2,
  });
}
export async function inspectPackage(client: S3Client, key: string | null) {
  const bucket = process.env.MULTI_PASS_BUCKET;
  if (!key) return { status: "Invalid package path" };
  if (!bucket) return { status: "Bucket not configured" };
  try {
    const result = await client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key }),
      { abortSignal: AbortSignal.timeout(5000) },
    );
    if (!result.ContentLength || result.ContentLength < 22)
      return { status: "Empty or incomplete file" };
    return { status: "Available", bytes: result.ContentLength };
  } catch (err) {
    const code = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata
      ?.httpStatusCode;
    return {
      status:
        code === 404
          ? "Missing file"
          : code === 403
            ? "Missing file or access denied"
            : "Storage check failed",
    };
  }
}
export async function privatePackage(
  slug: string,
  edition: string,
  platform: string,
) {
  const key = packageKey(slug, edition, platform);
  if (!key || !process.env.MULTI_PASS_BUCKET) return null;
  const client = storage();
  try {
    if (!(await inspectPackage(client, key)).bytes) return null;
    return await getSignedUrl(
      client,
      new GetObjectCommand({ Bucket: process.env.MULTI_PASS_BUCKET, Key: key }),
      { expiresIn: 300 },
    );
  } finally {
    client.destroy();
  }
}
type Target = {
  edition: string;
  platform: string;
  key: string | null;
  issue?: string;
};
export function packageTargets(
  game: Pick<Game, "slug" | "platforms" | "launcherInstall">,
  editions: Pick<
    Edition,
    | "slug"
    | "virtual"
    | "visibility"
    | "status"
    | "platforms"
    | "installMethod"
    | "installConfig"
  >[],
) {
  const targets: Target[] = [];
  function add(edition: string, names: string[], valid: boolean) {
    const os = Object.entries(platforms).filter(([id, label]) =>
      names.some((n) => [label.toLowerCase(), id].includes(n.toLowerCase())),
    );
    if (!os.length)
      targets.push({
        edition,
        platform: "Desktop",
        key: null,
        issue: "No desktop platform selected",
      });
    for (const [id, label] of os)
      targets.push({
        edition,
        platform: label,
        key: packageKey(game.slug, edition, id),
        issue: valid ? undefined : "Configure a direct ZIP installer",
      });
  }
  add(
    "base",
    game.platforms || [],
    !!game.launcherInstall?.enabled &&
      game.launcherInstall.kind === "direct-zip",
  );
  for (const e of editions) {
    if (
      e.virtual ||
      e.status !== "active" ||
      e.visibility !== "public" ||
      e.slug === "base"
    )
      continue;
    add(
      e.slug,
      e.platforms?.length ? e.platforms : game.platforms || [],
      e.installMethod === "playbound_installer" &&
        e.installConfig.playbound_installer?.kind === "direct-zip",
    );
  }
  return targets;
}
export async function packageReport(game: Game, editions: Edition[]) {
  const targets = packageTargets(game, editions);
  const client = storage();
  const rows = [];
  try {
    for (let i = 0; i < targets.length; i += 6) {
      rows.push(
        ...(await Promise.all(
          targets
            .slice(i, i + 6)
            .map(async (t) => ({
              ...t,
              ...(await inspectPackage(client, t.key)),
            })),
        )),
      );
    }
    return rows;
  } finally {
    client.destroy();
  }
}
