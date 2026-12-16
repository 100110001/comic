import type { Response } from "express";
import type { ApiEndpoints } from "../contracts/api";
import { ok } from "./response";

// 仅根地址显示中文提示，业务接口保持原有成功消息。
export function apiOk<K extends keyof ApiEndpoints>(
  key: K,
  res: Response,
  data: NoInfer<ApiEndpoints[K]["data"]>,
  ...extra: [ApiEndpoints[K]["extra"]] extends [never]
    ? []
    : [NoInfer<ApiEndpoints[K]["extra"]>]
) {
  ok(res, data, { ...extra[0] }, key === "GET /" ? "服务运行正常" : undefined);
}
