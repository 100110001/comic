import { z } from "zod";
import type { HttpContext } from "../utils/http.ts";
import { apiOk } from "../utils/contract-response.ts";
import { fail } from "../utils/response.ts";
import { workCommand } from "../contracts/workbench.ts";
import { acceptFile, workspace } from "../services/workspace.ts";
import { ImportIssue } from "../services/import-source.ts";

class BodyLimit extends Error {}
class MediaError extends Error {}
async function read(c: HttpContext, type: string, max: number) {
  if (c.req.header("content-type") !== type) throw new MediaError();
  const reader = c.req.raw.body?.getReader();
  if (!reader) throw new ImportIssue("请求体为空");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) throw new BodyLimit();
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}
function failure(c: HttpContext, e: unknown) {
  if (e instanceof BodyLimit) return fail(c, "单次请求超过大小上限", 1, 413);
  if (e instanceof MediaError) return fail(c, "请求类型不支持", 1, 415);
  if (e instanceof ImportIssue) return fail(c, e.message, 1, 409);
  if (e instanceof SyntaxError || e instanceof z.ZodError)
    return fail(c, "清单或操作参数无效，请检查图片大小、名称和章节", 1, 400);
  return fail(c, "工作台操作未完成，请检查存储、权限与目录结构", 1, 500);
}
export async function workspaceController(c: HttpContext) {
  try {
    const bytes = await read(c, "application/json", 16 * 1024 * 1024);
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return fail(c, "请求正文格式无效");
    }
    const input = workCommand.parse(JSON.parse(text));
    return apiOk(
      "POST /api/admin/maintenance/workspace",
      c,
      await workspace(input),
    );
  } catch (e) {
    return failure(c, e);
  }
}
export async function uploadController(c: HttpContext) {
  try {
    const id = z.uuid().parse(c.req.param("id")),
      index = z
        .string()
        .regex(/^(0|[1-9][0-9]{0,8})$/)
        .transform(Number)
        .parse(c.req.param("index"));
    const data = await read(c, "application/octet-stream", 64 * 1024 * 1024);
    return apiOk(
      "POST /api/admin/maintenance/uploads/:id/:index",
      c,
      acceptFile(id, index, data),
    );
  } catch (e) {
    return failure(c, e);
  }
}
