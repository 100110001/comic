import { createHash, timingSafeEqual } from "node:crypto";
import type { Middleware } from "../utils/http.ts";
import { fail } from "../utils/response.ts";

export const maintenanceAuth: Middleware = async (c, next) => {
  c.header("Cache-Control", "no-store");
  const token = process.env.MAINTENANCE_TOKEN;
  if (!token || token.length < 32 || token.length > 256) {
    return fail(
      c,
      "维护功能未配置，请在服务端设置32至256字符的 MAINTENANCE_TOKEN",
      1,
      503,
    );
  }
  const header = c.req.header("authorization") ?? "";
  if (
    !header.startsWith("Bearer ") ||
    header.length > 263 ||
    !timingSafeEqual(
      createHash("sha256").update(header.slice(7)).digest(),
      createHash("sha256").update(token).digest(),
    )
  ) {
    return fail(c, "维护凭据无效", 1, 401);
  }
  const origin = c.req.header("origin");
  if (
    origin &&
    origin !== `${new URL(c.req.url).protocol}//${c.req.header("host")}`
  ) {
    return fail(c, "维护接口仅允许同源页面调用", 1, 403);
  }
  return next();
};
