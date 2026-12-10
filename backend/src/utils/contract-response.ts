import type { Response } from "express";
import type { ApiEndpoints } from "../contracts/api";
import { ok } from "./response";

// key只参与编译约束，不改变HTTP正文；必需的分页/删除清单不可漏传。
export function apiOk<K extends keyof ApiEndpoints>(
  _key: K,
  res: Response,
  data: NoInfer<ApiEndpoints[K]["data"]>,
  ...extra: [ApiEndpoints[K]["extra"]] extends [never]
    ? []
    : [NoInfer<ApiEndpoints[K]["extra"]>]
) {
  ok(res, data, { ...extra[0] });
}
