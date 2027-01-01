import type { ErrorHandler } from "hono";
import { RESPONSE_ALREADY_SENT } from "@hono/node-server/utils/response";
import type { HttpEnv } from "../utils/http.ts";
import { logFailure } from "../utils/failure-log.ts";
import { fail, prepareFileErrorResponse } from "../utils/response.ts";

// 不触发 getter；框架状态可沿有限原型链读取，其余字段只读自身数据属性。
function dataValue(value: unknown, key: string, inherited = false): unknown {
  try {
    if (
      value === null ||
      (typeof value !== "object" && typeof value !== "function")
    )
      return undefined;
    let current: object | null = value;
    for (
      let depth = 0;
      current !== null && depth < (inherited ? 8 : 1);
      depth++
    ) {
      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      if (descriptor)
        return "value" in descriptor ? descriptor.value : undefined;
      current = Object.getPrototypeOf(current);
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function errorStatus(error: unknown): number {
  for (const key of ["status", "statusCode"]) {
    // http-errors 将框架状态放在原型上；只沿有限原型链读取数据属性。
    const value = dataValue(error, key, true);
    if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 400 &&
      value <= 599
    )
      return value;
  }
  return 500;
}

export const requestError: ErrorHandler<HttpEnv> = (error, c) => {
  const res = c.env?.outgoing;
  const status = errorStatus(error);
  if (status >= 500 || res?.headersSent)
    logFailure("http.unhandled", error, c.get("requestId"));
  if (res?.headersSent || res?.destroyed) {
    // 不交回默认错误处理器，避免其输出原异常；已发送的内容不能改成 JSON。
    if (!res.destroyed) res.destroy();
    return RESPONSE_ALREADY_SENT;
  }
  if (res) prepareFileErrorResponse(res);
  c.header("Cache-Control", "no-store");
  // send 的范围错误携带总长度；只保留规范字段，不转发任意 error.headers。
  if (status === 416) {
    const range = dataValue(dataValue(error, "headers"), "Content-Range");
    if (
      typeof range === "string" &&
      range.length <= 40 &&
      /^bytes \*\/[0-9]+$/.test(range)
    )
      c.header("Content-Range", range);
  }
  const messages: Record<number, string> = {
    400: "请求格式无效",
    403: "请求资源不可访问",
    404: "请求资源不存在",
    405: "请求方法不支持",
    413: "请求正文过大",
    415: "请求内容格式不支持",
    416: "请求范围无效",
  };
  return fail(c, messages[status] ?? "请求处理失败，请稍后重试", 1, status);
};
