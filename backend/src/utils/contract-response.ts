import type { HttpContext } from "./http.ts";
import type { ApiEndpoints } from "../contracts/api.ts";
import { ok } from "./response.ts";

// 仅根地址显示中文提示，业务接口保持原有成功消息。
export function apiOk<K extends keyof ApiEndpoints>(
  key: K,
  c: HttpContext,
  data: NoInfer<ApiEndpoints[K]["data"]>,
  ...extra: [ApiEndpoints[K]["extra"]] extends [never]
    ? []
    : [NoInfer<ApiEndpoints[K]["extra"]>]
): Response {
  return ok(
    c,
    data,
    { ...extra[0] },
    key === "GET /" ? "服务运行正常" : undefined,
  );
}

export function apiDownload(
  _key: Extract<keyof ApiEndpoints, "GET /api/admin/maintenance/backups/:id">,
  response: Response,
): Response {
  if (response.headers.get("content-type") !== "application/octet-stream")
    throw Error("快照必须以附件返回");
  return response;
}
