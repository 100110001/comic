import { createHash, timingSafeEqual } from "node:crypto";
import type { Middleware, HttpContext } from "../utils/http.ts";
import { findImportScope } from "../services/import-picker.ts";
import { fail } from "../utils/response.ts";

// 本机选择必须来自同源浏览器和回环连接。不能用代理声明的客户端地址代替 TCP 对端。
function desktopOrigin(c: HttpContext) {
  const address = c.env?.incoming?.socket?.remoteAddress;
  const host = c.req.header("host") ?? "";
  if (
    !address ||
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address) ||
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) ||
    c.req.header("sec-fetch-site") !== "same-origin" ||
    c.req.header("forwarded") ||
    c.req.header("x-forwarded-for") ||
    c.req.header("x-real-ip")
  )
    return;
  const origin = new URL(c.req.url).protocol + "//" + host;
  if (c.req.method !== "GET" || c.req.header("origin")) {
    if (c.req.header("origin") !== origin) return;
  }
  return origin;
}

export const pickerAuth: Middleware = async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (!desktopOrigin(c))
    return fail(
      c,
      "请在后端电脑上通过 localhost 或 127.0.0.1 打开管理页选择目录",
      1,
      403,
    );
  if (process.env.MAINTENANCE_TOKEN) return adminAuth(c, next);
  return next();
};

export const maintenanceAuth: Middleware = async (c, next) => {
  c.header("Cache-Control", "no-store");
  const header = c.req.header("authorization") ?? "";
  if (header.startsWith("Bearer local-import-")) {
    const scope = findImportScope(header, desktopOrigin(c) ?? "");
    if (scope) {
      c.set("importScope", scope);
      return next();
    }
    if (!process.env.MAINTENANCE_TOKEN?.startsWith("local-import-"))
      return fail(c, "本机导入授权已失效，请重新选择目录", 1, 401);
  }
  return adminAuth(c, next);
};

const adminAuth: Middleware = async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  const token = process.env.MAINTENANCE_TOKEN;
  if (!token || token.length < 32 || token.length > 256) {
    return fail(
      c,
      "维护功能未配置，请在服务端设置32至256字符的 MAINTENANCE_TOKEN",
      1,
      503,
    );
  }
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
export const workspaceAuth: Middleware = async (c, next) => {
  c.header("Cache-Control", "no-store");
  if (process.env.MAINTENANCE_TOKEN) return adminAuth(c, next);
  if (!desktopOrigin(c) || c.req.header("x-comic-workbench") !== "1")
    return fail(c, "请在本机同源页面操作，远程访问需配置维护凭据", 1, 403);
  return next();
};
