import type { Response } from "express";

export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

export function ok<T>(
  res: Response,
  data: T,
  extra?: Record<string, unknown>,
  message = "success",
) {
  const body: ApiResponse<T> = { ...extra, code: 0, message, data };
  res.json(body);
}

export function fail(res: Response, message: string, code = 1, status = 400) {
  const body: ApiResponse<null> = { code, message, data: null };
  res.status(status).json(body);
}

// 文件响应回退到 JSON 前，移除原文件的实体头和缓存策略。
export function prepareFileErrorResponse(res: Response) {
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
