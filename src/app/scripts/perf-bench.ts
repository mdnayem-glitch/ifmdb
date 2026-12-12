/**
 * Zero-dependency HTTP latency & gzip compression benchmark.
 * Measures cold vs warm p50 / p95 / p99 latency, throughput, cache hit rate,
 * and gzip payload reduction on the hottest public endpoints.
 *
 * Usage:
 *   npx ts-node src/app/scripts/perf-bench.ts --base=http://localhost:8080 --requests=50 --concurrency=10
 */
import http from 'node:http';
import https from 'node:https';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...rest] = a.replace(/^--/, '').split('=');
    return [k, rest.join('=') || 'true'];
  }),
);

const BASE_URL = (args.base || `http://127.0.0.1:${process.env.PORT || 8080}`).replace(/\/$/, '');
const REQUESTS = Number(args.requests || 40);
const CONCURRENCY = Number(args.concurrency || 8);

const ENDPOINTS = [
  '/v1/api/banners?active=true',
  '/v1/api/categories',
  '/v1/api/homepage-categories?active=true',
  '/v1/api/general-settings',
  '/v1/api/section-settings',
  '/v1/api/movies?page=1&limit=10',
  '/v1/api/events?page=1&limit=10',
  '/v1/api/watch-videos?page=1&limit=10',
  '/v1/api/watch-videos/featured?limit=10',
  '/v1/api/popular-languages',
  '/v1/api/popular-geners',
];

function hit(urlStr: string): Promise<{
  ms: number;
  status: number;
  bytes: number;
  encoding: string;
  cache: string;
}> {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const url = new URL(urlStr);
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(
      url,
      { method: 'GET', headers: { 'Accept-Encoding': 'gzip, deflate' } },
      (res) => {
        let bytes = 0;
        res.on('data', (c) => {
          bytes += c.length;
        });
        res.on('end', () => {
          resolve({
            ms: performance.now() - t0,
            status: res.statusCode || 0,
            bytes,
            encoding: String(res.headers['content-encoding'] || 'none'),
            cache: String(res.headers['x-cache'] || '-'),
          });
        });
      },
    );
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error(`Timeout: ${urlStr}`)));
    req.end();
  });
}

function pct(sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx] || 0;
}

async function benchEndpoint(ep: string) {
  const fullUrl = `${BASE_URL}${ep}`;
  const cold = await hit(fullUrl);

  const latencies: number[] = [];
  let hits = 0;
  let bytes = cold.bytes;
  let encoding = cold.encoding;

  let issued = 0;
  const worker = async () => {
    while (issued < REQUESTS) {
      issued++;
      const r = await hit(fullUrl);
      latencies.push(r.ms);
      if (r.cache.startsWith('HIT')) hits++;
      bytes = r.bytes;
      encoding = r.encoding;
    }
  };

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  latencies.sort((a, b) => a - b);

  console.log(
    `${ep.padEnd(42)} | cold=${cold.ms.toFixed(1).padStart(6)}ms | p50=${pct(latencies, 50).toFixed(1).padStart(5)}ms | p95=${pct(latencies, 95).toFixed(1).padStart(5)}ms | p99=${pct(latencies, 99).toFixed(1).padStart(5)}ms | cache=${hits}/${REQUESTS} | ${(bytes / 1024).toFixed(1)}KB (${encoding})`,
  );
}

async function main() {
  console.log(
    `Benchmarking ${BASE_URL} (${REQUESTS} reqs/endpoint, concurrency=${CONCURRENCY})\n`,
  );
  for (const ep of ENDPOINTS) {
    try {
      await benchEndpoint(ep);
    } catch (err: any) {
      console.error(`${ep.padEnd(42)} | ERROR: ${err.message}`);
    }
  }
}

main();
