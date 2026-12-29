import { linkEvidence } from "@/lib/artwork/linked";
import { NextResponse } from "next/server";
import { requireAdminViewSession } from "@/lib/requireAdmin";
import dbConnect from "@/lib/db";
import CatalogGame from "@/lib/models/CatalogGame";
import EditionModel from "@/lib/models/Edition";
import { normalizeStatus } from "@/lib/catalogStatus";
import { toGame } from "@/lib/catalog";
import { listedEditionsFromStored, mergeStoredAndSeedEditions, toEdition } from "@/lib/editions";
import { isAlternateEdition, type Edition } from "@/lib/editionTypes";
import type { ArtworkRow } from "@/lib/admin/artwork";

const headers = { "Cache-Control": "private, no-store" };
type Media = { heroImage?: string | null; screenshots?: string[] };
type StoredEdition = {
  suppressesSeed?: boolean;
  _id: unknown;
  gameSlug: string;
  slug: string;
  name: string;
  status: string;
  visibility: string;
  branding?: Media;
};
type StoredGame = {
  slug: string;
  title: string;
  coverImage?: string;
  screenshots?: string[];
  status?: string;
  published?: boolean;
  installCount?: number;
};
const image = (url?: string | null) => url?.trim() || null;
const shot = (urls?: string[]) => image(urls?.find((url) => url?.trim()));
const publicBuild = (e: Edition) => e.status === "active" && e.visibility === "public";

// Keep database references separate from the runtime projections. In
// particular a synthesized Official build is never an approved custom upload.
export async function GET() {
  const { error } = await requireAdminViewSession();
  if (error) return error;
  try {
    await dbConnect();
    const [docs, stored] = await Promise.all([
      CatalogGame.find()
        .select(
          "slug title status published coverImage screenshots installCount launcherInstall website launchMethods installSteps browserPlayable platforms steamAppId githubRepo mediaLayout",
        )
        .sort({ installCount: -1, slug: 1 })
        .lean<StoredGame[]>(),
      EditionModel.find()
        .select(
          "gameSlug slug name status visibility branding.heroImage branding.screenshots branding.logo links.github links.website installConfig.steam.appId mediaLayout suppressesSeed type isDefault sortOrder",
        )
        .sort({ sortOrder: 1, name: 1 })
        .lean<StoredEdition[]>(),
    ]);
    const games = docs.map((d) => toGame(d));
    // Use the same fresh documents for both views. Cached edition snapshots
    // can predate a change the editor has just made.
    const grouped = new Map<string, StoredEdition[]>();
    for (const e of stored) {
      const list = grouped.get(e.gameSlug) || [];
      list.push(e);
      grouped.set(e.gameSlug, list);
    }
    const byId = new Map(stored.filter((e) => !e.suppressesSeed).map((e) => [String(e._id), e]));
    const rows: ArtworkRow[] = [];
    for (const [index, game] of games.entries()) {
      const doc = docs[index];
      const status = normalizeStatus(doc);
      const published = status === "published";
      const entries = grouped.get(game.slug) || [];
      const merged = mergeStoredAndSeedEditions(
        game.slug,
        entries.filter((e) => !e.suppressesSeed).map(toEdition),
        new Set(entries.map((e) => e.slug)),
      );
      const live = listedEditionsFromStored(game, merged, { includeInactive: false }).filter(publicBuild);
      const base = live.find((e) => !isAlternateEdition(e));
      const baseArt = image(base?.branding?.heroImage) || shot(base?.branding?.screenshots);
      const cover = image(game.coverImage);
      const first = shot(game.screenshots);
      const common = { gameSlug: game.slug, installs: doc.installCount || 0 };
      const editor = "/admin/games/" + encodeURIComponent(game.slug);
      const linked = published ? linkEvidence(game.slug, undefined, game.linkedArt) : undefined;
      const wide = game.linkedArt?.wide || baseArt || first || cover;
      rows.push({
        ...common,
        kind: "Game",
        title: game.title,
        status,
        public: published,
        editor: editor + "/edit",
        storedCover: image(doc.coverImage),
        firstShot: shot(doc.screenshots),
        linked,
        cover: game.linkedArt?.poster || cover,
        wide,
        source: game.linkedArt?.wide
          ? "Linked art"
          : !wide
            ? "Missing"
            : baseArt && !base?.virtual
              ? base?.id.startsWith("seed:")
                ? "Catalog fallback"
                : "Edition art"
              : wide === shot(doc.screenshots)
                ? "Screenshot"
                : wide === image(doc.coverImage)
                  ? "Game cover"
                  : "Catalog fallback",
      });
      for (const edition of live) {
        const actual = byId.get(edition.id);
        byId.delete(edition.id);
        const kind = edition.virtual ? "Virtual edition" : actual ? "Edition" : "Fallback edition";
        const hero = image(edition.branding.heroImage);
        const screenshot = shot(edition.branding.screenshots);
        const own = !edition.virtual && (hero || screenshot);
        const buildLink = published ? linkEvidence(game.slug, edition.slug, edition.linkedArt) : undefined;
        const selected = edition.linkedArt?.wide || (edition.virtual ? wide : own || first || cover);
        rows.push({
          ...common,
          kind,
          editionSlug: edition.slug,
          title: game.title + " · " + edition.name,
          public: published,
          status: published ? edition.status : status,
          editor: editor + "/editions" + (actual ? "/" + edition.id + "/edit" : ""),
          storedCover: image(actual?.branding?.heroImage),
          firstShot: shot(actual?.branding?.screenshots),
          linked: buildLink,
          cover: edition.linkedArt?.poster || hero || cover,
          wide: selected,
          // Editors may deliberately reuse a parent URL. Keep explicit
          // references distinct from the fallback used by an empty field.
          source: edition.linkedArt?.wide
            ? isAlternateEdition(edition)
              ? "Linked art"
              : "Inherited"
            : !selected
              ? "Missing"
              : !own
                ? "Inherited"
                : !actual
                  ? "Catalog fallback"
                  : hero
                    ? "Edition art"
                    : "Screenshot",
        });
      }
    }
    // Keep non-public rows visible for separate review, never in published totals.
    for (const e of byId.values()) {
      const hero = image(e.branding?.heroImage),
        first = shot(e.branding?.screenshots);
      rows.push({
        gameSlug: e.gameSlug,
        editionSlug: e.slug,
        title: e.gameSlug + " · " + e.name,
        kind: "Edition",
        public: false,
        status: e.visibility + " · " + e.status,
        editor: "/admin/games/" + encodeURIComponent(e.gameSlug) + "/editions/" + String(e._id) + "/edit",
        storedCover: hero,
        firstShot: first,
        cover: hero,
        wide: hero || first,
        installs: 0,
        source: hero ? "Edition art" : first ? "Screenshot" : "Missing",
      });
    }
    return NextResponse.json({ rows, asOf: new Date().toISOString() }, { headers });
  } catch {
    return NextResponse.json(
      { error: "Artwork inventory unavailable. Refresh to retry." },
      { status: 503, headers },
    );
  }
}
