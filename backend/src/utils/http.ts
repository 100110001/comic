import type { Context, MiddlewareHandler } from "hono";
import type { HttpBindings } from "@hono/node-server";
import type { ComicListOptions } from "../services/comics.ts";
import type { ImportScope } from "../services/import-picker.ts";

export type HttpEnv = {
  Bindings: HttpBindings;
  Variables: {
    requestId: string;
    requestRoute?: string;
    cacheOutcome?: "hit" | "miss" | "unavailable";
    comicList: ComicListOptions;
    body: unknown;
    importScope?: ImportScope;
    cacheBody?: unknown;
  };
};

export type HttpContext = Context<HttpEnv>;
export type Middleware = MiddlewareHandler<HttpEnv>;
export const requestPathLimit = 512;

// 单值参数保留字符串，重复项保留数组，由各接口原有校验规则拒绝。
export function queryValues(c: HttpContext) {
  return Object.fromEntries(
    Object.entries(c.req.queries()).map(([key, values]) => [
      key,
      values?.length === 1 ? values[0] : values,
    ]),
  );
}

export function encodedPath(c: HttpContext) {
  const raw = c.env?.incoming?.url;
  return raw?.startsWith("/")
    ? raw.split("?", 1)[0]
    : new URL(c.req.url).pathname;
}
