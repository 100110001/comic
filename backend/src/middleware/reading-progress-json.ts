import type { Middleware } from "../utils/http.ts";
import { fail } from "../utils/response.ts";

// Node 24 的 reviver 提供原始数字文本，保留指数写法让字段校验明确拒绝。
const fields = new Set([
  "chapterId",
  "pageNumber",
  "imageId",
  "expectedRevision",
]);
function preserveExponent(
  key: string,
  value: unknown,
  context?: { source?: string },
) {
  if (
    fields.has(key) &&
    typeof value === "number" &&
    context?.source &&
    /[eE]/.test(context.source)
  )
    return context.source;
  return value;
}

const maxBytes = 100 * 1024;

export const parseBody: Middleware = async (c, next) => {
  // 上传及清单在路由鉴权之后单独限量读取。
  if (
    c.req.method === "POST" &&
    /^\/api\/admin\/maintenance\/(workspace|uploads\/[^/]+\/[^/]+)\/?$/.test(
      c.req.path,
    )
  )
    return next();
  const stream = c.req.raw.body;
  if (!stream) return next();

  // 无长度的 DELETE 也可能带空流。直接限量读取，避免用 Node 适配器对象重建 Request。
  const tooLarge = () => fail(c, "请求正文过大", 1, 413);
  if (Number(c.req.header("content-length")) > maxBytes) return tooLarge();
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) return tooLarge();
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const [mediaType, ...parameters] = (c.req.header("content-type") ?? "").split(
    ";",
  );
  const type = mediaType.trim().toLowerCase();
  if (
    type !== "application/json" &&
    type !== "application/x-www-form-urlencoded"
  )
    return next();
  if (type === "application/json") {
    for (const parameter of parameters) {
      const value = parameter.trim();
      if (
        /^charset\s*=/i.test(value) &&
        !/^charset\s*=\s*(?:utf-?8|"utf-?8")$/i.test(value)
      )
        return fail(c, "JSON 正文仅支持 UTF-8 编码", 1, 415);
    }
    const bytes = Buffer.concat(chunks, size);
    try {
      // 普通 text() 会替换非法字节，可能把错误的作者名写入收藏。
      const body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      const progress =
        c.req.method === "PUT" &&
        /^\/api\/comics\/[^/]+\/progress\/?$/.test(c.req.path);
      const parsed: unknown =
        body.length === 0
          ? {}
          : JSON.parse(body, progress ? preserveExponent : undefined);
      if (parsed === null || typeof parsed !== "object")
        return fail(c, "请求正文格式无效");
      c.set("body", parsed);
    } catch {
      return fail(c, "请求正文格式无效");
    }
  } else {
    const text = new TextDecoder().decode(Buffer.concat(chunks, size));
    const params = new URLSearchParams(text);
    const input: Record<string, string | string[]> = Object.create(null);
    for (const [key, value] of params) {
      const prev = input[key];
      if (Array.isArray(prev)) prev.push(value);
      else input[key] = prev === undefined ? value : [prev, value];
    }
    c.set("body", input);
  }
  return next();
};
