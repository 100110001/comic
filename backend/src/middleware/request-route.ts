import type { RequestHandler } from "express";

/** 放在每条路由的首个处理器：缓存命中、校验失败也保留同一注册模板。 */
export function captureRequestRoute(prefix: string): RequestHandler {
  return (req, res, next) => {
    const route: unknown = req.route?.path;
    // prefix 由路由模块提供固定挂载路径，不使用含请求值的 baseUrl。
    res.locals.requestRoute =
      typeof route === "string"
        ? prefix + (route === "/" ? "" : route)
        : undefined;
    next();
  };
}
