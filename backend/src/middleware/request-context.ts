import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

// 只使用服务端生成的 ID，避免客户端伪造关联信息或注入日志。
export const requestContext: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  res.locals.requestId = requestId;
  res.locals.requestPath = req.path.slice(0, 512);
  res.setHeader("X-Request-Id", requestId);
  next();
};
