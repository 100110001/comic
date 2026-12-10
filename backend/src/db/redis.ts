import type { CacheAvailability } from "../contracts/monitor";
import Redis from "ioredis";
import { randomUUID } from "node:crypto";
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
let maintenancePauses = 0;
let cacheEpoch = 0;
export function disableProjectCache() {
  projectCacheDisabled = true;
}

/** fork成功后、发送写任务之前调用；只在worker确认退出后结束本次租约。 */
export function beginMaintenanceCache() {
  maintenancePauses++;
  cacheEpoch++;
  let completion: Promise<"invalidated" | "disabled"> | undefined;
  return () => (completion ??= finish());

  async function finish(): Promise<"invalidated" | "disabled"> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // 已有永久旁路不自动恢复，也不为挂起连接重复积压失效命令。
      if (projectCacheDisabled) return "disabled";
      await Promise.race([
        invalidateProjectCache(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("维护缓存收尾超时")), 3000);
        }),
      ]);
      return projectCacheDisabled || apiCacheDisabled
        ? "disabled"
        : "invalidated";
    } catch {
      projectCacheDisabled = true;
      return "disabled";
    } finally {
      clearTimeout(timer);
      maintenancePauses--;
    }
  }
}

export interface CacheEntry<T> {
  value: T | null;
  generation: string | null;
}

function dataKey(generation: string, key: string): string {
  return `${CACHE_PREFIX}${generation}:${key}`;
}

async function cacheVersions(keys: string[]): Promise<string[]> {
  let versions = await redis.mget(...keys);
  if (versions.some((version) => version === null)) {
    await Promise.all(
      keys.map((key, index) =>
        versions[index] === null
          ? redis.set(key, randomUUID(), "NX")
          : undefined,
      ),
    );
    // 使用并发初始化或失效的胜者，不假定本次 NX 成功。
    versions = await redis.mget(...keys);
  }
  if (versions.some((version) => version === null))
    throw new Error("缓存版本不可用");
  return versions as string[];
}

export async function cacheGet<T>(key: string): Promise<CacheEntry<T>> {
  const epoch = cacheEpoch;
  if (projectCacheDisabled || maintenancePauses)
    return { value: null, generation: null };
  try {
    const [generation] = await cacheVersions([CACHE_GENERATION_KEY]);
    const val = await redis.get(dataKey(generation!, key));
    if (projectCacheDisabled || maintenancePauses || epoch !== cacheEpoch)
      return { value: null, generation: null };
    return {
      value: val ? (JSON.parse(val) as T) : null,
      generation: generation!,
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
  if (generation == null || projectCacheDisabled || maintenancePauses) return;

  try {
    await redis.set(dataKey(generation, key), JSON.stringify(value), "EX", ttl);
  } catch {
    // Redis 缓存不可用时继续返回业务结果。
  }
}

export async function invalidateProjectCache(): Promise<string> {
  try {
    const generation = randomUUID();
    await redis.set(CACHE_GENERATION_KEY, generation);
    return generation;
  } catch (error) {
    // 连接可读也不能证明整体失效成功；本实例直到重启都不能重用旧数据。
    projectCacheDisabled = true;
    throw error;
  }
}

let apiCacheDisabled = false;
/** 只反映连接与本进程旁路策略，不主动探测 Redis。 */
export function cacheAvailability(): {
  chapter: CacheAvailability;
  api: CacheAvailability;
} {
  const state = (disabled: boolean) =>
    disabled
      ? "disabled"
      : maintenancePauses
        ? "paused"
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
  const epoch = cacheEpoch;
  if (projectCacheDisabled || apiCacheDisabled || maintenancePauses)
    return { value: null, generation: null };
  try {
    const versions = await cacheVersions([
      CACHE_GENERATION_KEY,
      ...groups.map(revisionKey),
    ]);
    const generation = JSON.stringify(versions);
    const value = await redis.get(dataKey(generation, key));
    // 失效失败可能发生在上述读取期间，不能再返回旧缓存。
    if (
      projectCacheDisabled ||
      apiCacheDisabled ||
      maintenancePauses ||
      epoch !== cacheEpoch
    )
      return { value: null, generation: null };
    return { value: value ? (JSON.parse(value) as T) : null, generation };
  } catch {
    return { value: null, generation: null };
  }
}

export async function invalidateApiCache(groups: string[]): Promise<void> {
  try {
    await Promise.all(
      groups.map((group) => redis.set(revisionKey(group), randomUUID())),
    );
  } catch {
    // 业务修改已经提交，禁止该进程在 Redis 恢复后继续读取旧缓存。
    apiCacheDisabled = true;
  }
}
