import { z } from "zod";
import type { HttpContext } from "../utils/http.ts";
import { apiOk } from "../utils/contract-response.ts";
import { fail } from "../utils/response.ts";
import { workCommand } from "../contracts/workbench.ts";
import { acceptFile, workspace } from "../services/workspace.ts";
import { ImportIssue } from "../services/import-source.ts";

async function read(c: HttpContext, type: string, max: number) {
  if (c.req.header("content-type") !== type)
    throw new ImportIssue("请求类型不支持");
  const reader = c.req.raw.body?.getReader();
  if (!reader) throw new ImportIssue("请求体为空");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) throw new ImportIssue("单次请求超过大小上限");
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, size);
}
function failure(c: HttpContext, e: unknown) {
  if (e instanceof ImportIssue) return fail(c, e.message, 1, 409);
  if (e instanceof SyntaxError || e instanceof z.ZodError)
    return fail(c, "清单或操作参数无效，请检查图片大小、名称和章节", 1, 400);
  return fail(c, "工作台操作未完成，请检查存储、权限与目录结构", 1, 500);
}
export async function workspaceController(c: HttpContext) {
  try {
    const bytes = await read(c, "application/json", 16 * 1024 * 1024);
    const input = workCommand.parse(JSON.parse(bytes.toString("utf8")));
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
      index = z.coerce.number().int().nonnegative().parse(c.req.param("index"));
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
