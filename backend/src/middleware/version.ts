import type { Middleware } from "../utils/http.ts";
import { clientCompatibility } from "../utils/backend-version.ts";
import { fail } from "../utils/response.ts";

export const versionCheck: Middleware = async (c, next) => {
  // 健康探测与直接展示的图片不依赖业务请求头。
  if (/^\/api\/(health|ready)\/?$/i.test(c.req.path)) return next();
  let message;
  try {
    message = clientCompatibility(
      c.req.header("X-Comic-Version"),
      c.req.header("X-Comic-Minimum-Version"),
    );
  } catch {
    c.header("Cache-Control", "no-store");
    return fail(c, "客户端版本声明无效", 400, 400);
  }
  if (message) {
    c.header("Cache-Control", "no-store");
    return fail(c, message, 412, 412);
  }
  return next();
};
