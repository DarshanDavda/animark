import { Redis } from "@upstash/redis";

// Two layers: Redis (Upstash) when configured and healthy, in-memory always.
// The memory layer also keeps expired entries so we can serve them stale when
// AniList is down (see getOrSet's `stale` fallback).

const MAX_MEMORY_ENTRIES = 500;
const REDIS_RETRY_AFTER_MS = 30_000;

const memory = new Map(); // key -> { value, expiresAt }

let redis = null;
let redisDownUntil = 0;

const url = process.env.UPSTASH_REDIS_URL;
const token = process.env.UPSTASH_REDIS_TOKEN;
if (url && token) {
  redis = new Redis({ url, token, retry: false });
  console.log("Cache: Upstash Redis configured, in-memory fallback enabled");
} else {
  console.log("Cache: Redis not configured, using in-memory cache only");
}

function redisUsable() {
  return redis && Date.now() >= redisDownUntil;
}

function markRedisDown(err) {
  if (Date.now() >= redisDownUntil) {
    console.warn(`Cache: Redis error (${err.message}); using memory for ${REDIS_RETRY_AFTER_MS / 1000}s`);
  }
  redisDownUntil = Date.now() + REDIS_RETRY_AFTER_MS;
}

function memorySet(key, value, ttlSeconds) {
  memory.delete(key); // re-insert so the oldest entry is first
  memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
  if (memory.size > MAX_MEMORY_ENTRIES) {
    memory.delete(memory.keys().next().value);
  }
}

async function readFresh(key) {
  if (redisUsable()) {
    try {
      const hit = await redis.get(key);
      if (hit !== null && hit !== undefined) return hit;
    } catch (err) {
      markRedisDown(err);
    }
  }
  const entry = memory.get(key);
  if (entry && entry.expiresAt > Date.now()) return entry.value;
  return undefined;
}

async function write(key, value, ttlSeconds) {
  memorySet(key, value, ttlSeconds);
  if (redisUsable()) {
    try {
      await redis.set(key, value, { ex: ttlSeconds });
    } catch (err) {
      markRedisDown(err);
    }
  }
}

/**
 * Return the cached value for `key`, or run `fetcher`, cache its result for
 * `ttlSeconds` and return it. If `fetcher` throws and an expired copy exists in
 * memory, that stale copy is returned instead of failing.
 */
export async function getOrSet(key, ttlSeconds, fetcher) {
  const fresh = await readFresh(key);
  if (fresh !== undefined) return fresh;

  try {
    const value = await fetcher();
    await write(key, value, ttlSeconds);
    return value;
  } catch (err) {
    const stale = memory.get(key);
    if (stale && err.status !== 404) {
      console.warn(`Cache: serving stale "${key}" because the upstream request failed (${err.message})`);
      return stale.value;
    }
    throw err;
  }
}
