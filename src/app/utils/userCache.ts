import { LRUCache } from 'lru-cache';
import mongoose from 'mongoose';
import config from '../config';

const AUTH_CACHE_TTL_MS = Number(process.env.AUTH_CACHE_TTL_MS || 30_000);
const AUTH_CACHE_MAX = Number(process.env.AUTH_CACHE_MAX || 5000);

const authUserCache = new LRUCache<string, Record<string, any>>({
  max: AUTH_CACHE_MAX,
  ttl: AUTH_CACHE_TTL_MS,
});

export const invalidateAuthUserCache = (
  userId?: string | mongoose.Types.ObjectId | null,
): void => {
  if (!userId) return;
  authUserCache.delete(String(userId));
};

export const clearAuthUserCache = (): void => {
  authUserCache.clear();
};

export const getCachedAuthUser = async (
  userId: string,
  loader: () => Promise<Record<string, any> | null>,
): Promise<Record<string, any> | null> => {
  if (!userId || !mongoose.isValidObjectId(userId)) return null;

  if (!config.auth_cache_enabled) {
    const fresh = await loader();
    return fresh ? { ...fresh, id: String(fresh._id) } : null;
  }

  const key = String(userId);
  const cached = authUserCache.get(key);
  if (cached) {
    // Return shallow copy so per-request property edits cannot mutate cache
    return { ...cached };
  }

  const loaded = await loader();
  if (!loaded) return null;

  const entry = { ...loaded, id: String(loaded._id) };
  authUserCache.set(key, entry);
  return { ...entry };
};
