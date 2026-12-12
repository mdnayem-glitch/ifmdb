import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { LRUCache } from 'lru-cache';
import config from '../config';
import { invalidateRefCache } from '../utils/refCache';
import { invalidateDashboardCache } from '../modules/dashboard/dashboard.controller';
import { userInterface } from './userInterface';

export interface CachedEntry {
  statusCode: number;
  body: string;
  etag: string;
  contentType: string;
  tags: string[];
}

/**
 * Pluggable cache store interface so Redis can be swapped in later without
 * touching any route or controller.
 */
export interface CacheStore {
  get(key: string): CachedEntry | undefined;
  set(key: string, value: CachedEntry, ttlMs: number): void;
  delete(key: string): void;
  invalidateTag(tag: string): void;
  clear(): void;
}

class InMemoryLruCacheStore implements CacheStore {
  private readonly lru: LRUCache<string, CachedEntry>;
  private readonly tagIndex = new Map<string, Set<string>>();

  constructor() {
    this.lru = new LRUCache<string, CachedEntry>({
      max: Number(process.env.RESPONSE_CACHE_MAX_ITEMS || 2000),
      maxSize: Number(process.env.RESPONSE_CACHE_MAX_BYTES || 50 * 1024 * 1024), // 50 MB
      sizeCalculation: (entry) => Buffer.byteLength(entry.body, 'utf8') + 256,
      dispose: (entry, key) => {
        for (const tag of entry.tags) {
          const set = this.tagIndex.get(tag);
          if (set) {
            set.delete(key);
            if (set.size === 0) this.tagIndex.delete(tag);
          }
        }
      },
    });
  }

  get(key: string): CachedEntry | undefined {
    return this.lru.get(key);
  }

  set(key: string, value: CachedEntry, ttlMs: number): void {
    this.lru.set(key, value, { ttl: ttlMs });
    for (const tag of value.tags) {
      let set = this.tagIndex.get(tag);
      if (!set) {
        set = new Set<string>();
        this.tagIndex.set(tag, set);
      }
      set.add(key);
    }
  }

  delete(key: string): void {
    this.lru.delete(key);
  }

  invalidateTag(tag: string): void {
    const keys = this.tagIndex.get(tag);
    if (!keys) return;
    // Copy keys because dispose mutates the set
    for (const key of Array.from(keys)) {
      this.lru.delete(key);
    }
    this.tagIndex.delete(tag);
  }

  clear(): void {
    this.lru.clear();
    this.tagIndex.clear();
  }
}

export const responseCacheStore: CacheStore = new InMemoryLruCacheStore();

const PRIVILEGED_ROLES = new Set([
  'admin',
  'vendor',
  'admin-staff',
  'staff',
  'manager',
  'support',
]);

const computeWeakEtag = (body: string): string => {
  const hash = crypto
    .createHash('sha1')
    .update(body)
    .digest('base64url')
    .slice(0, 16);
  return `W/"${body.length.toString(16)}-${hash}"`;
};

export interface CacheGetOptions {
  /** Cache TTL in seconds */
  ttlSec: number;
  /** Invalidation tags associated with this route */
  tags: string[];
  /**
   * When true, requests from admin/vendor/staff users bypass the cache so
   * panel views always see inactive/draft/vendor-specific records live.
   * Anonymous users and normal customers (role='user') share the public cache.
   */
  bypassPrivileged?: boolean;
  /** Optional browser/CDN max-age in seconds (defaults to min(ttlSec, 15)) */
  browserMaxAgeSec?: number;
}

/**
 * Caches successful (HTTP 200) GET JSON responses verbatim (identical payload,
 * status code, and fields). Adds weak ETag + Cache-Control headers.
 * Toggleable at runtime via CACHE_ENABLED=false.
 */
export const cachePublicGet = (options: CacheGetOptions) => {
  const ttlMs = options.ttlSec * 1000;
  const browserMaxAge =
    options.browserMaxAgeSec ?? Math.min(options.ttlSec, 15);
  const swr = Math.min(options.ttlSec * 2, 120);

  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' || !config.cache_enabled) {
      return next();
    }

    // Never cache explicit vendor panel query flag
    if (req.query.vendorOnly === 'true') {
      return next();
    }

    const user = (req as userInterface).user;
    if (options.bypassPrivileged && user && PRIVILEGED_ROLES.has(user.role)) {
      res.setHeader('X-Cache', 'BYPASS');
      return next();
    }

    // Canonical cache key (method + exact URL including query string)
    const cacheKey = `GET:${req.originalUrl}`;
    const hasAuthHeader = Boolean(req.headers.authorization);
    const cacheControl = hasAuthHeader
      ? 'private, max-age=0, must-revalidate'
      : `public, max-age=${browserMaxAge}, stale-while-revalidate=${swr}`;

    const cached = responseCacheStore.get(cacheKey);
    if (cached) {
      res.setHeader('ETag', cached.etag);
      res.setHeader('Cache-Control', cacheControl);

      const ifNoneMatch = req.headers['if-none-match'];
      if (ifNoneMatch && ifNoneMatch === cached.etag) {
        res.setHeader('X-Cache', 'HIT-304');
        res.status(304).end();
        return;
      }

      res.setHeader('X-Cache', 'HIT');
      res.setHeader('Content-Type', cached.contentType);
      res.status(cached.statusCode).send(cached.body);
      return;
    }

    // Intercept res.json so we serialize once and store the exact string
    const origJson = res.json.bind(res);
    const origSend = res.send.bind(res);

    res.json = function cachedJson(body: any) {
      if (res.statusCode === 200) {
        const jsonStr = JSON.stringify(body);
        const etag = computeWeakEtag(jsonStr);
        const contentType = 'application/json; charset=utf-8';

        responseCacheStore.set(
          cacheKey,
          {
            statusCode: 200,
            body: jsonStr,
            etag,
            contentType,
            tags: options.tags,
          },
          ttlMs,
        );

        res.setHeader('ETag', etag);
        res.setHeader('Cache-Control', cacheControl);
        res.setHeader('X-Cache', 'MISS');
        res.setHeader('Content-Type', contentType);
        return origSend(jsonStr);
      }
      return origJson(body);
    };

    next();
  };
};

export interface InvalidateOptions {
  tags: string[];
  refModels?: string[];
  invalidateDashboard?: boolean;
}

/**
 * Automatically invalidates tagged response caches (and optional ref/dashboard
 * caches) after any successful mutating request (POST/PUT/PATCH/DELETE).
 */
export const invalidateOnWrite = (options: InvalidateOptions) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (
      req.method === 'GET' ||
      req.method === 'HEAD' ||
      req.method === 'OPTIONS'
    ) {
      return next();
    }

    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        for (const tag of options.tags) {
          responseCacheStore.invalidateTag(tag);
        }
        if (options.refModels) {
          for (const model of options.refModels) {
            invalidateRefCache(model);
          }
        }
        if (options.invalidateDashboard) {
          invalidateDashboardCache();
        }
      }
    });

    next();
  };
};

/**
 * Convenience helper combining response caching for GET and tag invalidation
 * for non-GET on pure public CRUD routers.
 */
export const cachePublicRouter = (
  cacheOpts: CacheGetOptions,
  invalidateOpts?: Partial<InvalidateOptions>,
) => {
  const getMw = cachePublicGet(cacheOpts);
  const writeMw = invalidateOnWrite({
    tags: invalidateOpts?.tags ?? cacheOpts.tags,
    refModels: invalidateOpts?.refModels,
    invalidateDashboard: invalidateOpts?.invalidateDashboard,
  });

  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET') {
      return getMw(req, res, next);
    }
    return writeMw(req, res, next);
  };
};
