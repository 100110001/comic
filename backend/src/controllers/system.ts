import { apiOk } from "../utils/contract-response.ts";
import { type HttpContext } from "../utils/http.ts";
import { fail } from "../utils/response.ts";
import { databaseReady } from "../services/readiness.ts";
import { dashboardSnapshot } from "../services/system.ts";
import manifest from "../../package.json" with { type: "json" };
const { name, version, minimumSupportedVersion } = manifest;

export function serviceInfoController(c: HttpContext) {
  c.header("Cache-Control", "no-store");
  return apiOk("GET /", c, { name, version });
}

export function healthController(c: HttpContext) {
  c.header("Cache-Control", "no-store");
  return apiOk("GET /api/health", c, {
    status: "ok",
    version,
    minimumSupportedVersion,
  });
}

export async function readyController(c: HttpContext) {
  c.header("Cache-Control", "no-store");
  if (await databaseReady())
    return apiOk("GET /api/ready", c, { status: "ready" });
  return fail(c, "数据库暂不可用，服务尚未就绪", 503, 503);
}

export async function dashboardController(c: HttpContext) {
  c.header("Cache-Control", "no-store");
  return apiOk("GET /api/admin/dashboard", c, await dashboardSnapshot());
}
