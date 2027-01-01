import { isReadOnly } from "../db/storage.ts";
import { fail } from "../utils/response.ts";
import type { Middleware } from "../utils/http.ts";

// 在路由匹配与维护鉴权之后执行，避免误触写入、启动维护任务或打开宿主机目录。
export const requireWritable: Middleware = async (c, next) => {
  if (!isReadOnly()) return next();
  c.header("Cache-Control", "no-store");
  return fail(c, "服务处于只读验收模式", 503, 503);
};
