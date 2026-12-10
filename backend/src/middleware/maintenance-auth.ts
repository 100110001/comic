import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { fail } from "../utils/response";

export const maintenanceAuth: RequestHandler = (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  const token = process.env.MAINTENANCE_TOKEN;
  if (!token || token.length < 32 || token.length > 256) {
    fail(
      res,
      "维护功能未配置，请在服务端设置32至256字符的 MAINTENANCE_TOKEN",
      1,
      503,
    );
    return;
  }
  const header = req.get("authorization") ?? "";
  if (
    !header.startsWith("Bearer ") ||
    header.length > 263 ||
    !timingSafeEqual(
      createHash("sha256").update(header.slice(7)).digest(),
      createHash("sha256").update(token).digest(),
    )
  ) {
    fail(res, "维护凭据无效", 1, 401);
    return;
  }
  const origin = req.get("origin");
  if (origin && origin !== `${req.protocol}://${req.get("host")}`) {
    fail(res, "维护接口仅允许同源页面调用", 1, 403);
    return;
  }
  next();
};
