/**
 * Read-only query plan & index audit script.
 * Runs explain('executionStats') on hot API queries to verify IXSCAN vs COLLSCAN,
 * reports index sizes, and flags potentially redundant single-field boolean indexes.
 *
 * Usage:
 *   npm run db:audit-indexes
 */
import dns from 'node:dns';
import mongoose from 'mongoose';
import config from '../config';
import '../routes';

import Movie from '../modules/movies/movies.model';
import Event from '../modules/events/events.model';
import { WatchVideo } from '../modules/watch-videos/watch-videos.model';
import { Banner } from '../modules/banner/banner.model';
import { Category } from '../modules/category/category.model';
import { HomepageCategory } from '../modules/homepage-category/homepage-category.model';
import { User } from '../modules/auth/auth.model';
import { WalletTransaction } from '../modules/wallet/wallet.model';
import { SectionDivider, SectionTitle } from '../modules/section-settings/section-settings.model';

dns.setServers(['8.8.8.8', '1.1.1.1']);

function extractPlanSummary(explain: any) {
  const plan = explain.queryPlanner?.winningPlan || {};
  const stats = explain.executionStats || {};

  const stages: string[] = [];
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.stage) stages.push(node.stage);
    if (node.inputStage) walk(node.inputStage);
    if (Array.isArray(node.inputStages)) node.inputStages.forEach(walk);
  };
  walk(plan);

  return {
    stages: stages.join(' <- '),
    isCollScan: stages.includes('COLLSCAN'),
    executionTimeMillis: stats.executionTimeMillis ?? -1,
    totalDocsExamined: stats.totalDocsExamined ?? -1,
    totalKeysExamined: stats.totalKeysExamined ?? -1,
    nReturned: stats.nReturned ?? -1,
  };
}

async function auditIndexes() {
  if (!config.database_url) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }

  await mongoose.connect(config.database_url, {
    autoIndex: false,
    serverSelectionTimeoutMS: 10000,
  });

  const checks: Array<{ name: string; query: () => Promise<any> }> = [
    {
      name: 'GET /banners (active)',
      query: () =>
        Banner.find({ isDeleted: false, isActive: true })
          .sort({ order: 1, createdAt: -1 })
          .explain('executionStats'),
    },
    {
      name: 'GET /categories',
      query: () =>
        Category.find({ isDeleted: false })
          .sort({ createdAt: -1 })
          .explain('executionStats'),
    },
    {
      name: 'GET /homepage-categories (active)',
      query: () =>
        HomepageCategory.find({ isDeleted: false, isActive: true })
          .sort({ order: 1, createdAt: -1 })
          .explain('executionStats'),
    },
    {
      name: 'GET /movies (public list)',
      query: () =>
        Movie.find({ isActive: true })
          .sort({ releaseDate: -1 })
          .limit(10)
          .explain('executionStats'),
    },
    {
      name: 'GET /events (public list)',
      query: () =>
        Event.find({ isActive: true })
          .sort({ startDate: 1 })
          .limit(10)
          .explain('executionStats'),
    },
    {
      name: 'GET /watch-videos (public list)',
      query: () =>
        WatchVideo.find({ isActive: true })
          .sort({ createdAt: -1 })
          .limit(10)
          .explain('executionStats'),
    },
    {
      name: 'GET /watch-videos/featured',
      query: () =>
        WatchVideo.find({ isActive: true, status: 'published', isFeatured: true })
          .sort({ viewCount: -1 })
          .limit(10)
          .explain('executionStats'),
    },
    {
      name: 'GET /section-settings (dividers)',
      query: () =>
        SectionDivider.find({ isActive: true })
          .sort({ order: 1 })
          .explain('executionStats'),
    },
    {
      name: 'GET /section-settings (titles)',
      query: () =>
        SectionTitle.find({ isActive: true })
          .sort({ parentDivider: 1, order: 1 })
          .explain('executionStats'),
    },
    {
      name: 'AUTH phone lookup',
      query: () => User.findOne({ phone: '+910000000000' }).explain('executionStats'),
    },
    {
      name: 'DASHBOARD wallet platform fees',
      query: () =>
        WalletTransaction.find({ type: 'platform_fee', status: 'completed' })
          .sort({ createdAt: -1 })
          .limit(10)
          .explain('executionStats'),
    },
  ];

  console.log('\n=== Hot Query Execution Plan Audit ===');
  let collScans = 0;
  for (const check of checks) {
    try {
      const explain = await check.query();
      const s = extractPlanSummary(explain);
      if (s.isCollScan) collScans++;
      console.log(
        `${s.isCollScan ? '[COLLSCAN]' : '[IXSCAN]  '} ${check.name} | ${s.executionTimeMillis}ms | keys=${s.totalKeysExamined} docs=${s.totalDocsExamined} ret=${s.nReturned} | ${s.stages}`,
      );
    } catch (err: any) {
      console.error(`[ERROR]    ${check.name}: ${err.message}`);
    }
  }

  console.log('\n=== Candidate Redundant Single-Field Indexes (Review Before Dropping) ===');
  for (const name of mongoose.modelNames().sort()) {
    const model = mongoose.model(name);
    try {
      const idxs = await model.collection.indexes();
      const keys = idxs.map((i) => Object.keys(i.key));
      for (const idx of idxs) {
        const fields = Object.keys(idx.key);
        if (fields.length === 1 && fields[0] !== '_id' && !idx.unique) {
          const coveredBy = idxs.find(
            (other) =>
              other.name !== idx.name &&
              Object.keys(other.key).length > 1 &&
              Object.keys(other.key)[0] === fields[0] &&
              other.key[fields[0]] === idx.key[fields[0]],
          );
          if (coveredBy) {
            console.log(
              `  ${model.collection.collectionName}: "${idx.name}" ${JSON.stringify(idx.key)} is a prefix of "${coveredBy.name}" ${JSON.stringify(coveredBy.key)}`,
            );
          }
        }
      }
      void keys;
    } catch {
      // Collection may not exist yet
    }
  }

  await mongoose.disconnect();
  console.log(`\nAudit complete. COLLSCAN count = ${collScans}`);
  process.exit(0);
}

auditIndexes().catch((err) => {
  console.error(err);
  process.exit(1);
});
