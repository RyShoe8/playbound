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
    thatOneThing: 1, whyWePickedIt: 1, bestFor: 1, notFor: 1 } }).sort({ slug: 1 }).toArray();
  const editions = await db.collection('editions').find({ gameSlug: { $in: games.map(g => g.slug) } },
    { projection: { _id: 0, slug: 1, gameSlug: 1, name: 1, title: 1, status: 1, visibility: 1,
      type: 1, description: 1, longDescription: 1, links: 1, sourceUrl: 1 } }).sort({ gameSlug: 1, slug: 1 }).toArray();
  await mkdir('../docs/catalog-reviews', { recursive: true });
  await writeFile('../docs/catalog-reviews/editorial-baseline-20261204.json',
    JSON.stringify({ capturedAt: new Date().toISOString(), games, editions }, null, 2) + '\n');
  console.log(`Read ${games.length} games and ${editions.length} stored editions; no database writes.`);
} finally {
  await mongoose.disconnect();
}
