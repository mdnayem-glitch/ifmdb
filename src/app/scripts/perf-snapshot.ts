/**
 * Golden Response Snapshot & Parity Diff Tool
 *
 * Captures JSON responses from read-only endpoints and diffs them before/after
 * changes to guarantee 100% identical response contracts.
 *
 * Usage:
 *   npx ts-node src/app/scripts/perf-snapshot.ts --mode=golden --base=http://localhost:8080
 *   npx ts-node src/app/scripts/perf-snapshot.ts --mode=compare --base=http://localhost:8080
 *   (optional: --token=<BearerJWT> to also snapshot authenticated GET endpoints)
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...rest] = a.replace(/^--/, '').split('=');
    return [k, rest.join('=') || 'true'];
  }),
);

const MODE = args.mode || 'compare';
const BASE_URL = (args.base || `http://127.0.0.1:${process.env.PORT || 8080}`).replace(/\/$/, '');
const TOKEN = args.token || process.env.PERF_TEST_TOKEN || '';
const OUT_DIR = path.resolve(process.cwd(), '.perf-snapshots');

const PUBLIC_ENDPOINTS = [
  '/v1/api/banners',
  '/v1/api/banners?active=true',
  '/v1/api/categories',
  '/v1/api/homepage-categories',
  '/v1/api/homepage-categories?active=true',
  '/v1/api/general-settings',
  '/v1/api/section-settings',
  '/v1/api/popular-languages',
  '/v1/api/popular-geners',
  '/v1/api/movies?page=1&limit=10',
  '/v1/api/movies/upcoming?page=1&limit=10',
  '/v1/api/movies/top-rated?page=1&limit=10',
  '/v1/api/movies/categories',
  '/v1/api/events?page=1&limit=10',
  '/v1/api/events/upcoming?page=1&limit=10',
  '/v1/api/events/best-this-week?page=1&limit=10',
  '/v1/api/events/home-banner?page=1&limit=10',
  '/v1/api/event-categories',
  '/v1/api/event-types/active',
  '/v1/api/event-participation-types/active',
  '/v1/api/watch-videos?page=1&limit=10',
  '/v1/api/watch-videos/featured?limit=10',
  '/v1/api/watch-videos/trending?limit=10',
  '/v1/api/watch-videos/recommended?limit=10',
  '/v1/api/watch-videos/categories',
  '/v1/api/blogs',
  '/v1/api/faqs',
  '/v1/api/onboarding',
  '/v1/api/advertisements',
  '/v1/api/subscription-plans',
  '/v1/api/about-us',
  '/v1/api/privacy-policy',
  '/v1/api/terms-condition',
  '/v1/api/cancellation-refund',
  '/v1/api/partner-terms',
  '/v1/api/contact-us',
  '/v1/api/help-support',
  '/v1/api/help-center',
];

const AUTH_ENDPOINTS = [
  '/v1/api/watchlist?page=1&limit=20',
  '/v1/api/watchlist/counts',
  '/v1/api/notifications?page=1&limit=10',
  '/v1/api/notifications/unread-count',
  '/v1/api/dashboard/stats',
  '/v1/api/wallet/stats',
];

function fetchJson(
  urlStr: string,
  headers: Record<string, string>,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(
      url,
      { method: 'GET', headers: { Accept: 'application/json', ...headers } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.setTimeout(15000, () => {
      req.destroy(new Error(`Timeout fetching ${urlStr}`));
    });
    req.end();
  });
}

function stableSortKeys(val: any): any {
  if (Array.isArray(val)) return val.map(stableSortKeys);
  if (val && typeof val === 'object') {
    const sorted: Record<string, any> = {};
    for (const key of Object.keys(val).sort()) {
      sorted[key] = stableSortKeys(val[key]);
    }
    return sorted;
  }
  return val;
}

function toSafeFilename(endpoint: string): string {
  return endpoint.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json';
}

async function main() {
  const endpoints = TOKEN
    ? [...PUBLIC_ENDPOINTS, ...AUTH_ENDPOINTS]
    : PUBLIC_ENDPOINTS;

  if (MODE === 'golden') {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    console.log(`Capturing ${endpoints.length} golden snapshots from ${BASE_URL}...`);
    for (const ep of endpoints) {
      const headers: Record<string, string> = TOKEN
        ? { Authorization: `Bearer ${TOKEN}` }
        : {};
      const res = await fetchJson(`${BASE_URL}${ep}`, headers);
      let parsed: any = res.body;
      try {
        parsed = stableSortKeys(JSON.parse(res.body));
      } catch {
        // Non-JSON response kept verbatim
      }
      const record = { endpoint: ep, status: res.status, body: parsed };
      fs.writeFileSync(
        path.join(OUT_DIR, toSafeFilename(ep)),
        JSON.stringify(record, null, 2),
      );
      console.log(`  [SAVED] ${res.status} ${ep}`);
    }
    console.log(`Golden snapshots written to ${OUT_DIR}`);
    return;
  }

  if (!fs.existsSync(OUT_DIR)) {
    console.error(`No golden snapshots found at ${OUT_DIR}. Run --mode=golden first.`);
    process.exit(1);
  }

  let matched = 0;
  let diffs = 0;

  console.log(`Comparing ${endpoints.length} endpoints against golden snapshots...`);
  for (const ep of endpoints) {
    const filePath = path.join(OUT_DIR, toSafeFilename(ep));
    if (!fs.existsSync(filePath)) continue;

    const golden = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const headers: Record<string, string> = TOKEN
      ? { Authorization: `Bearer ${TOKEN}` }
      : {};
    const res = await fetchJson(`${BASE_URL}${ep}`, headers);
    let parsed: any = res.body;
    try {
      parsed = stableSortKeys(JSON.parse(res.body));
    } catch {
      // Non-JSON
    }
    const current = { endpoint: ep, status: res.status, body: parsed };

    const goldenStr = JSON.stringify(golden, null, 2);
    const currentStr = JSON.stringify(current, null, 2);

    if (goldenStr === currentStr) {
      matched++;
      console.log(`  [PASS] ${res.status} ${ep}`);
    } else {
      diffs++;
      console.error(`  [DIFF] ${ep} (golden=${golden.status}, current=${current.status})`);
      fs.writeFileSync(
        path.join(OUT_DIR, `${toSafeFilename(ep)}.diff.actual.json`),
        currentStr,
      );
    }
  }

  console.log(`\nSummary: matched=${matched}, diffs=${diffs}`);
  process.exit(diffs > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
