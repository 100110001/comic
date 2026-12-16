import { apiOk } from "../utils/contract-response";
import type { Request, Response } from "express";
import { fail } from "../utils/response";
import { databaseReady } from "../services/readiness";
import { dashboardSnapshot } from "../services/system";
import { name, version, minimumSupportedVersion } from "../../package.json";

export function serviceInfoController(_req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  apiOk("GET /", res, { name, version });
}

export function healthController(_req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  apiOk("GET /api/health", res, {
    status: "ok",
    version,
    minimumSupportedVersion,
  });
}

export async function readyController(_req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  if (await databaseReady()) apiOk("GET /api/ready", res, { status: "ready" });
  else fail(res, "数据库暂不可用，服务尚未就绪", 503, 503);
}

export async function dashboardController(_req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  apiOk("GET /api/admin/dashboard", res, await dashboardSnapshot());
}
