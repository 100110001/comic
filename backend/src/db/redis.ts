import Redis from "ioredis";
import { config } from "../config";

export const redis = new Redis({
  host: config.redis.host,
  port: config.redis.port,
  lazyConnect: true,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 0,
  // 只限制有待回复命令时连续无入站数据的等待，不是每条命令的总时限。
  socketTimeout: 5_000,
  retryStrategy: () => null, // 不重试
});

redis.on("error", () => {}); // 静默，启动时统一打印

const TTL = 60 * 60 * 24; // 24h
const CACHE_PREFIX = "comic:";
const CACHE_GENERATION_KEY = `${CACHE_PREFIX}generation`;
let projectCacheDisabled = false;

export interface CacheEntry<T> {
  value: T | null;
  generation: string | null;
}

function dataKey(generation: string, key: string): string {
  return `${CACHE_PREFIX}${generation}:${key}`;
}

export async function cacheGet<T>(key: string): Promise<CacheEntry<T>> {
  if (projectCacheDisabled) return { value: null, generation: null };
  try {
    const generation = (await redis.get(CACHE_GENERATION_KEY)) ?? "0";
    const val = await redis.get(dataKey(generation, key));
    if (projectCacheDisabled) return { value: null, generation: null };
    return {
      value: val ? (JSON.parse(val) as T) : null,
      generation,
    };
  } catch {
    return { value: null, generation: null };
  }
}

export async function cacheSet(
  key: string,
  value: unknown,
  generation: string | null,
  ttl = TTL,
): Promise<void> {
  if (generation == null || projectCacheDisabled) return;

  try {
    await redis.set(dataKey(generation, key), JSON.stringify(value), "EX", ttl);
  } catch {
    // Redis 缓存不可用时继续返回业务结果。
  }
}

export async function invalidateProjectCache(): Promise<number> {
  try {
    return await redis.incr(CACHE_GENERATION_KEY);
  } catch (error) {
    // 连接可读也不能证明整体失效成功；本实例直到重启都不能重用旧数据。
    projectCacheDisabled = true;
    throw error;
  }
}

let apiCacheDisabled = false;
/** 只反映连接与本进程旁路策略，不主动探测 Redis。 */
export function cacheAvailability() {
  const state = (disabled: boolean) =>
    disabled
      ? "disabled"
      : redis.status === "ready"
        ? "enabled"
        : "unavailable";
  return {
    chapter: state(projectCacheDisabled),
    api: state(projectCacheDisabled || apiCacheDisabled),
  };
}
const revisionKey = (group: string) => `${CACHE_PREFIX}revision:${group}`;

export async function apiCacheGet<T>(
  key: string,
  groups: string[],
): Promise<CacheEntry<T>> {
  if (projectCacheDisabled || apiCacheDisabled)
    return { value: null, generation: null };
  try {
    const versions = await redis.mget(
      CACHE_GENERATION_KEY,
      ...groups.map(revisionKey),
    );
    const generation = JSON.stringify(
      versions.map((version) => version ?? "0"),
    );
    const value = await redis.get(dataKey(generation, key));
    // 失效失败可能发生在上述读取期间，不能再返回旧缓存。
    if (projectCacheDisabled || apiCacheDisabled)
      return { value: null, generation: null };
    return { value: value ? (JSON.parse(value) as T) : null, generation };
  } catch {
    return { value: null, generation: null };
  }
}

export async function invalidateApiCache(groups: string[]): Promise<void> {
  try {
    await Promise.all(groups.map((group) => redis.incr(revisionKey(group))));
  } catch {
    // 业务修改已经提交，禁止该进程在 Redis 恢复后继续读取旧缓存。
    apiCacheDisabled = true;
  }
}
