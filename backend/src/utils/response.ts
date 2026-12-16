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
