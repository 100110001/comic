import { routePath } from "hono/route";
import type { Middleware } from "../utils/http.ts";

// 只记实际注册模板，不用请求值拼接路由。
export const captureRoute: Middleware = async (c, next) => {
  c.set("requestRoute", routePath(c));
  return next();
};
