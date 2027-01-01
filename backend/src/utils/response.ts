import type { HttpContext } from "./http.ts";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ServerResponse } from "node:http";

export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

export function ok<T>(
  c: HttpContext,
  data: T,
  extra?: Record<string, unknown>,
  message = "success",
): Response {
  const body: ApiResponse<T> = { ...extra, code: 0, message, data };
  c.set("cacheBody", body);
  return c.json(body);
}

export function fail(
  c: HttpContext,
  message: string,
  code = 1,
  status = 400,
): Response {
  const body: ApiResponse<null> = { code, message, data: null };
  return c.json(body, status as ContentfulStatusCode);
}

// 文件响应回退到 JSON 前，移除原文件的实体头和缓存策略。
export function prepareFileErrorResponse(res: ServerResponse) {
  for (const header of [
    "Content-Type",
    "Content-Length",
    "Content-Encoding",
    "Content-Range",
    "ETag",
    "Last-Modified",
    "Accept-Ranges",
    "Content-Disposition",
  ])
    res.removeHeader(header);
  res.setHeader("Cache-Control", "no-store");
}
