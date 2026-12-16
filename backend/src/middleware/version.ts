import type { RequestHandler } from "express";
import { clientCompatibility } from "../utils/backend-version";
import { fail } from "../utils/response";

export const versionCheck: RequestHandler = (req, res, next) => {
  // 健康探测与直接展示的图片不依赖业务请求头。
  if (/^\/(health|ready|super-resolution\/files\/[^/]+)\/?$/i.test(req.path))
    return next();
  let message;
  try {
    message = clientCompatibility(
      req.get("X-Comic-Version"),
      req.get("X-Comic-Minimum-Version"),
    );
  } catch {
    res.setHeader("Cache-Control", "no-store");
    return fail(res, "客户端版本声明无效", 400, 400);
  }
  if (message) {
    res.setHeader("Cache-Control", "no-store");
    return fail(res, message, 412, 412);
  }
  next();
};
