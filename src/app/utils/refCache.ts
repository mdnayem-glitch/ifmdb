import mongoose from 'mongoose';
import config from '../config';

/**
 * Lightweight 60s in-memory lookup cache for small, frequently populated
 * taxonomy/section collections (SectionDivider, SectionTitle, PopularGeners,
 * PopularLanguage, MovieCategory, WatchVideoCategory).
 *
 * Eliminates 4-5 redundant MongoDB roundtrips per list request on `/movies`
 * and `/watch-videos` while producing byte-identical populated JSON objects.
 */

const REF_CACHE_TTL_MS = Number(process.env.REF_CACHE_TTL_MS || 60_000);

interface RefCacheEntry {
  byId: Map<string, Record<string, any>>;
  expiresAt: number;
}

const caches = new Map<string, RefCacheEntry>();
const inflight = new Map<string, Promise<Map<string, Record<string, any>>>>();

export const invalidateRefCache = (modelName?: string): void => {
  if (!modelName) {
    caches.clear();
    return;
  }
  for (const key of Array.from(caches.keys())) {
    if (key === modelName || key.startsWith(`${modelName}:`)) {
      caches.delete(key);
    }
  }
};

export const getRefMap = async (
  modelName: string,
  projection?: string,
): Promise<Map<string, Record<string, any>>> => {
  const cacheKey = projection ? `${modelName}:${projection}` : modelName;
  const now = Date.now();

  if (config.cache_enabled) {
    const hit = caches.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return hit.byId;
    }
  }

  const pending = inflight.get(cacheKey);
  if (pending) return pending;

  const loadPromise = (async () => {
    try {
      if (!mongoose.modelNames().includes(modelName)) {
        return new Map<string, Record<string, any>>();
      }
      const Model = mongoose.model(modelName);
      let q = Model.find({});
      if (projection) {
        q = q.select(projection);
      }
      const docs = (await q.lean({ defaults: true })) as Record<string, any>[];
      const byId = new Map<string, Record<string, any>>();
      for (const doc of docs) {
        byId.set(String(doc._id), doc);
      }
      if (config.cache_enabled) {
        caches.set(cacheKey, { byId, expiresAt: Date.now() + REF_CACHE_TTL_MS });
      }
      return byId;
    } finally {
      inflight.delete(cacheKey);
    }
  })();

  inflight.set(cacheKey, loadPromise);
  return loadPromise;
};

export interface CachedPopulateSpec {
  path: string;
  model: string;
  select?: string;
  isArray?: boolean;
}

/**
 * Populates one or more plain objects using cached ref maps in parallel.
 * Matches Mongoose `.populate()` semantics identically:
 *  - single refs: replaced with cloned doc, or `null` if ObjectId not found
 *  - array refs: replaced with array of cloned found docs in original order
 */
export const populateWithRefCache = async (
  docs: any,
  specs: CachedPopulateSpec[],
): Promise<any> => {
  const list = Array.isArray(docs) ? docs : docs ? [docs] : [];
  if (list.length === 0) return docs;

  // Determine which specs actually have at least one ObjectId to populate
  const neededSpecs = specs.filter((spec) =>
    list.some((doc) => {
      const val = doc?.[spec.path];
      if (!val) return false;
      if (spec.isArray) return Array.isArray(val) && val.length > 0;
      return typeof val !== 'object' || val instanceof mongoose.Types.ObjectId;
    }),
  );

  if (neededSpecs.length === 0) return docs;

  const maps = await Promise.all(
    neededSpecs.map((spec) => getRefMap(spec.model, spec.select)),
  );

  for (let s = 0; s < neededSpecs.length; s++) {
    const spec = neededSpecs[s];
    const map = maps[s];

    for (let i = 0; i < list.length; i++) {
      const doc = list[i];
      if (!doc || typeof doc !== 'object') continue;
      const val = doc[spec.path];
      if (val === undefined || val === null) continue;

      if (spec.isArray) {
        if (Array.isArray(val)) {
          const resolved: Record<string, any>[] = [];
          for (let j = 0; j < val.length; j++) {
            const item = val[j];
            if (!item) continue;
            if (typeof item === 'object' && !(item instanceof mongoose.Types.ObjectId) && item._id) {
              resolved.push(item);
              continue;
            }
            const found = map.get(String(item));
            if (found) resolved.push({ ...found });
          }
          doc[spec.path] = resolved;
        }
      } else {
        if (typeof val === 'object' && !(val instanceof mongoose.Types.ObjectId) && val._id) {
          continue; // already populated
        }
        const found = map.get(String(val));
        doc[spec.path] = found ? { ...found } : null;
      }
    }
  }

  return docs;
};
