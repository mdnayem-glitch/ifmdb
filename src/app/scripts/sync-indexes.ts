/**
 * Online, additive index builder for MongoDB Atlas (Flex & Dedicated).
 * Imports all app models and runs `createIndexes()` (never drops existing indexes).
 *
 * Usage:
 *   npm run db:sync-indexes
 *   # or: npx ts-node src/app/scripts/sync-indexes.ts
 */
import dns from 'node:dns';
import mongoose from 'mongoose';
import config from '../config';
// Importing routes registers every Mongoose model in the application
import '../routes';

dns.setServers(['8.8.8.8', '1.1.1.1']);

async function syncIndexes() {
  if (!config.database_url) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }

  await mongoose.connect(config.database_url, {
    autoIndex: false,
    serverSelectionTimeoutMS: 10000,
  });
  console.log('Connected to MongoDB');

  const modelNames = mongoose.modelNames().sort();
  console.log(`Ensuring indexes for ${modelNames.length} models...`);

  let ok = 0;
  let failed = 0;

  for (const name of modelNames) {
    const model = mongoose.model(name);
    try {
      await model.createIndexes();
      const idx = await model.collection.indexes();
      console.log(`  [OK] ${name} (${model.collection.collectionName}): ${idx.length} indexes`);
      ok++;
    } catch (err: any) {
      console.error(`  [ERR] ${name}: ${err.message}`);
      failed++;
    }
  }

  // Report database storage vs Atlas Flex 5 GB limit
  try {
    const stats = await mongoose.connection.db!.stats();
    const toMB = (b: number) => (b / (1024 * 1024)).toFixed(2);
    console.log('\nStorage summary:');
    console.log(`  Data size : ${toMB(stats.dataSize)} MB`);
    console.log(`  Index size: ${toMB(stats.indexSize)} MB`);
    console.log(`  Total     : ${toMB(stats.dataSize + stats.indexSize)} MB / 5120 MB (Atlas Flex limit)`);
  } catch {
    // Some restricted Atlas roles cannot run dbStats
  }

  await mongoose.disconnect();
  console.log(`\nDone. ok=${ok}, failed=${failed}`);
  process.exit(failed > 0 ? 1 : 0);
}

syncIndexes().catch((err) => {
  console.error(err);
  process.exit(1);
});
