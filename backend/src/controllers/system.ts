import type { Request, Response } from "express";
import { fail, ok } from "../utils/response";
import { databaseReady } from "../services/readiness";
import { dashboardSnapshot } from "../services/system";

export function healthController(_req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  ok(res, { status: "ok" });
}

export async function readyController(_req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  if (await databaseReady()) ok(res, { status: "ready" });
  else fail(res, "数据库暂不可用，服务尚未就绪", 503, 503);
}

export async function dashboardController(_req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  ok(res, await dashboardSnapshot());
}
