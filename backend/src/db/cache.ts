import { KeyvCacheableMemory } from "@cacheable/memory";
import { Keyv } from "keyv";
import { createHash } from "node:crypto";
import type { CacheAvailability } from "../contracts/monitor.ts";
import { bumpGeneration, getStorage } from "./storage.ts";

// 按原始 JSON 字节计，最多 64 MB。缓存键固定长度，内存容器与字符串开销另计。
const LIMIT = 32;
const MAX_BYTES = 2_000_000;
const store = new KeyvCacheableMemory({ lruSize: LIMIT, useClone: false });
const cache = new Keyv<string>({
  store,
  throwOnErrors: true,
  serialization: false,
});

const revisions = new Map<string, number>();
let nextRevision = 0;
let apiEpoch = 0;
let unavailable = false;
let projectCacheDisabled = false;
let maintenancePauses = 0;
let cacheEpoch = 0;
export function disableProjectCache() {
  projectCacheDisabled = true;
}

/** fork成功后、发送写任务之前调用；只在worker确认退出后结束本次租约。 */
export function beginMaintenanceCache(scope: "project" | "memory" = "project") {
  maintenancePauses++;
  cacheEpoch++;
  let completion: Promise<"invalidated" | "disabled"> | undefined;
  return () => (completion ??= finish());

  async function finish(): Promise<"invalidated" | "disabled"> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // 已有永久旁路不自动恢复。
      if (projectCacheDisabled) return "disabled";
      await Promise.race([
        // 手动清理仅由持锁的工作进程更新持久代际，主进程已在暂停时更换本地代际。
        scope === "memory" ? cache.clear() : invalidateProjectCache(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("维护缓存收尾超时")), 3000);
        }),
      ]);
      return projectCacheDisabled ? "disabled" : "invalidated";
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

// 维护任务同事务修改 generation。前后两次检查捕获其他进程在异步读取期间的提交。
// 只读快照也可读取代际，查不到时不能退回默认值或继续回填。
function version(groups?: string[]) {
  const { sqlite } = getStorage();
  const row = sqlite
    .prepare("SELECT identity,generation FROM library_state WHERE id=1")
    .get() as { identity: string; generation: number } | undefined;
  if (!row?.identity || !Number.isSafeInteger(row.generation))
    throw new Error("缓存代际不可用");
  return JSON.stringify([
    row.identity,
    row.generation,
    cacheEpoch,
    groups
      ? [apiEpoch, ...groups.map((group) => [group, revisions.get(group) ?? 0])]
      : null,
  ]);
}

function dataKey(generation: string, key: string) {
  return createHash("sha256")
    .update(generation)
    .update("\0")
    .update(key)
    .digest("hex");
}

export async function cacheGet<T>(
  key: string,
  groups?: string[],
): Promise<CacheEntry<T>> {
  const bypass = { value: null, generation: null };
  if (projectCacheDisabled || maintenancePauses) return bypass;
  try {
    const generation = version(groups);
    const raw = await cache.get(dataKey(generation, key));
    if (
      projectCacheDisabled ||
      maintenancePauses ||
      generation !== version(groups)
    )
      return bypass;
    const value = raw === undefined ? null : (JSON.parse(raw) as T);
    unavailable = false;
    return { value, generation };
  } catch {
    unavailable = true;
    return bypass;
  }
}

export function apiCacheGet<T>(
  key: string,
  groups: string[],
): Promise<CacheEntry<T>> {
  return cacheGet<T>(key, groups);
}

export async function cacheSet(
  key: string,
  value: unknown,
  generation: string | null,
  ttl = 86400,
): Promise<void> {
  if (
    generation === null ||
    projectCacheDisabled ||
    maintenancePauses ||
    ttl <= 0
  )
    return;
  try {
    const raw = JSON.stringify(value);
    if (Buffer.byteLength(raw) > MAX_BYTES) return;
    // 使用查询开始时的版本。即使晚写回，也只能进入已过期的命名空间。
    await cache.set(dataKey(generation, key), raw, ttl * 1000);
  } catch {
    unavailable = true;
  }
}

export async function invalidateApiCache(groups: string[]): Promise<void> {
  for (const group of groups) {
    // 详情组随漫画数增长。轮换整个 API 空间后才可复用初始版本。
    if (revisions.size >= 256) {
      revisions.clear();
      apiEpoch++;
    }
    revisions.set(group, ++nextRevision);
  }
}

export async function invalidateProjectCache(): Promise<string> {
  try {
    const { sqlite } = getStorage();
    bumpGeneration(sqlite);
    cacheEpoch++;
    revisions.clear();
    const generation = version();
    await cache.clear();
    return generation;
  } catch (error) {
    disableProjectCache();
    throw error;
  }
}

export function cacheAvailability(): {
  chapter: CacheAvailability;
  api: CacheAvailability;
} {
  const state = projectCacheDisabled
    ? "disabled"
    : maintenancePauses
      ? "paused"
      : unavailable
        ? "unavailable"
        : "enabled";
  return { chapter: state, api: state };
}

export function cacheUsage() {
  return { entries: store.store.size, limit: LIMIT, maxEntryBytes: MAX_BYTES };
}

export async function closeCache() {
  disableProjectCache();
  await cache.clear();
  await cache.disconnect();
}
