import { config } from "../config.ts";
import { createHash } from "node:crypto";
import type { HttpContext, Middleware } from "../utils/http.ts";
import { apiCacheGet, cacheSet } from "../db/cache.ts";

/** 仅缓存显式接入的稳定查询，身份与依赖组共同隔离响应。 */
export function cacheResponse(
  identity: (c: HttpContext) => unknown | null,
  dependencies: (c: HttpContext) => string[],
): Middleware {
  return async (c, next) => {
    if (c.req.method !== "GET") return next();
    const id = identity(c);
    if (id === null) return next();
    const groups = dependencies(c);
    const key =
      "api-v2:" +
      createHash("sha256")
        .update(JSON.stringify([config.library, id, groups]))
        .digest("hex");
    const cached = await apiCacheGet<unknown>(key, groups);
    c.set(
      "cacheOutcome",
      cached.generation === null
        ? "unavailable"
        : cached.value === null
          ? "miss"
          : "hit",
    );
    if (cached.value !== null) return c.json(cached.value);
    await next();
    const body = c.get("cacheBody");
    if (
      cached.generation !== null &&
      c.res.status === 200 &&
      body !== undefined &&
      Buffer.byteLength(JSON.stringify(body)) <= 2_000_000
    ) {
      // 保留查询开始时的版本，使失效之前在途查询的晚回填只能进入旧命名空间。
      void cacheSet(key, body, cached.generation, 60);
    }
  };
}
