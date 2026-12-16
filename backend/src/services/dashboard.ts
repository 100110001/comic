import type { Dashboard } from "../contracts/monitor";
import { db } from "../db/knex";
import { cacheAvailability, redis } from "../db/redis";

async function librarySnapshot(): Promise<
  Dashboard["infrastructure"]["library"]
> {
  try {
    const rows = await db
      .raw(
        "SELECT (SELECT COUNT(*) FROM comics WHERE deleted_at IS NULL) AS comics, (SELECT COUNT(*) FROM chapters ch JOIN comics c ON c.id = ch.comic_id WHERE c.deleted_at IS NULL) AS chapters, (SELECT COUNT(*) FROM images i JOIN chapters ch ON ch.id = i.chapter_id JOIN comics c ON c.id = ch.comic_id WHERE c.deleted_at IS NULL) AS images",
      )
      .timeout(2500);
    const row = rows[0][0];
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
// 单次探测超时后保留底层在途任务，避免故障时反复占用连接。
let libraryWork: ReturnType<typeof librarySnapshot> | undefined;
async function bounded<T>(work: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), 3000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function sample(): Promise<Dashboard["infrastructure"]> {
  libraryWork ??= librarySnapshot().finally(() => {
    libraryWork = undefined;
  });
  const library = await bounded(libraryWork, {
    status: "unavailable",
    comics: null,
    chapters: null,
    images: null,
  });
  return {
    sampledAt: new Date().toISOString(),
    library,
    redis: redis.status === "ready" ? "ready" : "unavailable",
    redisCache: cacheAvailability(),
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
