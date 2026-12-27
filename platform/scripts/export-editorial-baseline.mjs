// Read-only catalog snapshot for the December editorial expansion.
// Deliberately excludes user data, credentials, installation URLs and private settings.
import mongoose from 'mongoose';
import { mkdir, writeFile } from 'node:fs/promises';

if (process.env.GITHUB_ACTIONS !== 'true') throw new Error('Run in the catalog audit workflow.');
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required.');
try {
  await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, maxPoolSize: 2 });
  const db = mongoose.connection.db;
  const games = await db.collection('cataloggames').find({ $or: [
    { status: { $in: ['published', 'ready', 'testing'] } },
    { status: { $exists: false }, published: true },
  ] }, { projection: { _id: 0, slug: 1, title: 1, status: 1, published: 1,
    description: 1, longDescription: 1, website: 1, githubRepo: 1,
    thatOneThing: 1, whyWePickedIt: 1, bestFor: 1, notFor: 1,
    tagline: 1, genres: 1, tags: 1, features: 1, multiplayer: 1, maxPlayers: 1, releaseYear: 1 } }).sort({ slug: 1 }).toArray();
  const editions = await db.collection('editions').find({ gameSlug: { $in: games.map(g => g.slug) } },
    { projection: { _id: 0, slug: 1, gameSlug: 1, name: 1, title: 1, status: 1, visibility: 1,
      type: 1, description: 1, longDescription: 1, links: 1, sourceUrl: 1,
      shortDescription: 1, whyWePickedIt: 1, bestFor: 1, notFor: 1, features: 1, tags: 1, isDefault: 1, installMethod: 1, releaseYear: 1 } }).sort({ gameSlug: 1, slug: 1 }).toArray();
  await mkdir('../docs/catalog-reviews', { recursive: true });
  // Capture public-facing fields for the hosting wave's compare-and-set guards.
  const slugs = 'minecraft palworld valheim rust ark-survival-evolved ark-survival-ascended project-zomboid dayz enshrouded 7-days-to-die grand-theft-auto-v-legacy satisfactory'.split(' ');
  const common = { _id: 0, slug: 1, status: 1, platforms: 1, hasControllerSupport: 1,
    longDescription: 1, whyWePickedIt: 1, bestFor: 1, notFor: 1, firstPlaySteps: 1, multiplayerGamingSteps: 1 };
  const hosting = await db.collection('cataloggames').find({ slug: { $in: slugs }, status: 'testing' },
    { projection: { ...common, controls: 1, installSteps: 1, steamAppId: 1,
      'launcherInstall.kind': 1, 'launcherInstall.enabled': 1, 'launcherInstall.steamAppId': 1 } }).sort({slug: 1}).toArray();
  const variants = await db.collection('editions').find({ gameSlug: { $in: ['minecraft','grand-theft-auto-v-legacy'] } },
    { projection: { ...common, gameSlug: 1, installMethod: 1, isStandalone: 1, developerName: 1 } }).sort({gameSlug: 1, slug: 1}).toArray();
  for (const row of [...hosting, ...variants]) {
    for (const field of ['firstPlaySteps', 'multiplayerGamingSteps', 'installSteps']) {
      if (row[field]?.some(step => step.command && !/^steam:\/\/(?:install|run)\/\d+$/.test(step.command))) {
        delete row[field];
      }
    }
  }
  // Named games whose next catalog wave needs their stored editorial fields.
  // Drafts are listed by slug only, so unannounced games never reach this public file.
  const reviewSlugs = ['parking-garage-rally-circuit'];
  const review = await db.collection('cataloggames').find({ slug: { $in: reviewSlugs } },
    { projection: { _id: 0, slug: 1, status: 1, tagline: 1, description: 1, verdictHighlight: 1, qualityBar: 1,
      longDescription: 1, whyWePickedIt: 1, thatOneThing: 1, bestFor: 1, notFor: 1, comparableTo: 1, soundtrack: 1,
      installSteps: 1, firstPlaySteps: 1, multiplayerGamingSteps: 1, faq: 1 } }).sort({ slug: 1 }).toArray();
  // How often each tag is used by games that are not public. Totals only, because
  // draft names must never reach this public file.
  const listed = games.map(g => g.slug);
  const tagTotals = (collection, match) => db.collection(collection).aggregate([
    { $match: match }, { $unwind: '$tags' },
    { $group: { _id: '$tags', count: { $sum: 1 } } }, { $sort: { _id: 1 } },
  ]).toArray().then(rows => Object.fromEntries(rows.map(row => [row._id, row.count])));
  const unlistedTags = {
    games: await tagTotals('cataloggames', { slug: { $nin: listed } }),
    editions: await tagTotals('editions', { gameSlug: { $nin: listed } }),
  };
  // Mods carry classifications instead of tags; every one is listed with its mod count.
  const usage = new Map((await db.collection('catalogmods').aggregate([
    { $unwind: '$classificationIds' }, { $group: { _id: '$classificationIds', count: { $sum: 1 } } },
  ]).toArray()).map(row => [String(row._id), row.count]));
  const modClassifications = (await db.collection('modclassifications').find({},
    { projection: { name: 1, slug: 1 } }).sort({ slug: 1 }).toArray())
    .map(row => ({ name: row.name, slug: row.slug, modCount: usage.get(String(row._id)) ?? 0 }));
  await writeFile('../docs/catalog-reviews/tag-usage.json',
    JSON.stringify({ capturedAt: new Date().toISOString(), unlistedTags, modClassifications }, null, 2) + '\n');
  await writeFile('../docs/catalog-reviews/editorial-review.json', JSON.stringify(review, null, 2) + '\n');
  await writeFile('../docs/catalog-reviews/hosting-editorial.json', JSON.stringify({hosting, variants}, null, 2) + '\n');
  await writeFile('../docs/catalog-reviews/editorial-baseline-20261204.json',
    JSON.stringify({ capturedAt: new Date().toISOString(), games, editions }, null, 2) + '\n');
  console.log(`Read ${games.length} games and ${editions.length} stored editions; no database writes.`);
} finally {
  await mongoose.disconnect();
}
