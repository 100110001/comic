import { randomUUID } from "node:crypto";
import { styleText } from "node:util";
import {
  encodedPath,
  requestPathLimit,
  type Middleware,
} from "../utils/http.ts";
import { localLog } from "../utils/local-log.ts";

function terminalPath(path: string, truncated: boolean) {
  // 截断可能留下不完整的 UTF-8 字符，最多回退一个字符的 11 个编码位置。
  for (let trim = 0; trim <= (truncated ? 11 : 0); trim++) {
    try {
      // 保留路径分隔符的原编码，文件名中的 +、# 等按字面显示。
      const text = decodeURIComponent(
        path.slice(0, path.length - trim).replace(/%2f/gi, "%252F"),
      );
      return (
        text.replace(
          /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu,
          encodeURIComponent,
        ) + (truncated ? "…" : "")
      );
    } catch {
      // 路径自身非法时保留原编码，不影响请求。
    }
  }
  return path + (truncated ? "…" : "");
}

// 在跨域预检和正文读取之前创建，只记录不含查询串的原始路径。
export const requestContext: Middleware = async (c, next) => {
  const requestId = randomUUID();
  c.set("requestId", requestId);
  c.header("X-Request-Id", requestId);
  const res = c.env?.outgoing;
  if (res) {
    // 提前建立 Node 响应头表，完成事件中才能读取适配器写入的 Content-Length。
    res.setHeader("X-Request-Id", requestId);
    const started = performance.now();
    const path = encodedPath(c);
    const pathname = path.slice(0, requestPathLimit);
    // 保留原访问日志的响应头耗时，完整传输耗时由请求面板单独统计。
    let headerMs = "-";
    res.writeHead = new Proxy(res.writeHead, {
      apply(writeHead, target, args) {
        headerMs = (performance.now() - started).toFixed(3);
        return Reflect.apply(writeHead, target, args);
      },
    });
    const finish = () => {
      res.off("finish", finish);
      res.off("close", finish);
      const status = res.headersSent ? res.statusCode : "-";
      const now = new Date();
      const line = `[${now.toISOString()}] ${requestId} ${c.req.method} ${JSON.stringify(pathname)} ${status} ${headerMs} ms`;
      localLog.write("access", line);
      try {
        const display = terminalPath(pathname, path.length > requestPathLimit);
        const code = styleText(
          status === "-" || status >= 400 ? "red" : "green",
          String(status),
        );
        const duration = `${headerMs} ms`;
        const timing =
          Number(headerMs) >= 1000 ? styleText("yellow", duration) : duration;
        process.stdout.write(
          `[${now.toTimeString().slice(0, 8)}] ${requestId.slice(0, 8)} ${c.req.method} ${JSON.stringify(display)} ${code} ${timing}\n`,
        );
      } catch {
        /* 日志失败不影响请求 */
      }
    };
    res.once("finish", finish);
    res.once("close", finish);
  }
  return next();
};
