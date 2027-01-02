import type { Dashboard } from "../contracts/monitor.ts";
import { getStorage, isReadOnly } from "../db/storage.ts";
import { cacheAvailability, cacheUsage } from "../db/cache.ts";

async function librarySnapshot(): Promise<
  Dashboard["infrastructure"]["library"]
> {
  try {
    const started = performance.now();
    const row = getStorage()
      .sqlite.prepare(
        "SELECT (SELECT COUNT(*) FROM comics WHERE deleted_at IS NULL) AS comics, (SELECT COUNT(*) FROM chapters ch JOIN comics c ON c.id = ch.comic_id WHERE c.deleted_at IS NULL) AS chapters, (SELECT COUNT(*) FROM images i JOIN chapters ch ON ch.id = i.chapter_id JOIN comics c ON c.id = ch.comic_id WHERE c.deleted_at IS NULL) AS images",
      )
      .get() as { comics: number; chapters: number; images: number };
    // 同步统计结束后复核耗时，超过预算的结果不作为可用快照。
    if (performance.now() - started >= 3000) throw new Error("统计超时");
    return {
      status: "ready",
      comics: Number(row.comics),
      chapters: Number(row.chapters),
      images: Number(row.images),
    };
  } catch {
    return {
      status: "unavailable",
      comics: null,
      chapters: null,
      images: null,
    };
  }
}
async function sample(): Promise<Dashboard["infrastructure"]> {
  const library = await librarySnapshot();
  return {
    sampledAt: new Date().toISOString(),
    library,
    storage: { engine: "sqlite", readOnly: isReadOnly() },
    cache: {
      lastClear,
      engine: "keyv",
      ...cacheUsage(),
      ...cacheAvailability(),
    },
    redis: "unavailable",
    redisCache: { chapter: "unavailable", api: "unavailable" },
  };
}
let pending: ReturnType<typeof sample> | undefined;
let expires = 0;
export function infrastructureSnapshot() {
  if (!pending || Date.now() >= expires) {
    expires = Infinity;
    pending = sample().finally(() => {
      expires = Date.now() + 15000;
    });
  }
  return pending;
}

type LastClear = NonNullable<Dashboard["infrastructure"]["cache"]["lastClear"]>;
let lastClear: LastClear | null = null;
export function recordClear(at: string, status: LastClear["status"]) {
  lastClear = { at, status };
  pending = undefined;
}
