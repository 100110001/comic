import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";

const resultSchema = z
  .object({
    schemaVersion: z.literal(1),
    event: z.literal("comic_sync_result"),
    runId: z.uuid(),
    completedAt: z.string().refine((value) => {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))
        return false;
      const time = Date.parse(value);
      return Number.isFinite(time) && new Date(time).toISOString() === value;
    }),
    status: z.enum(["success", "failed"]),
    stage: z.enum([
      "validate",
      "connect",
      "lock",
      "scan",
      "missing-check",
      "import",
      "mark-missing",
      "save",
      "cache",
      "close",
    ]),
    scannedComics: z.int().nonnegative().nullable(),
    database: z.enum(["not-started", "partial-or-unknown", "completed"]),
    cache: z.enum(["not-started", "unknown", "cleared", "skipped"]),
    durationMs: z.int().nonnegative(),
    message: z.string().max(300).optional(),
    missingGuard: z
      .object({
        missingCount: z.int().nonnegative(),
        visibleBeforeImport: z.int().nonnegative(),
        maxCount: z.literal(10),
        maxPercent: z.literal(20),
        blocked: z.boolean(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type SyncResult = z.infer<typeof resultSchema>;
const OUTPUT = path.join(__dirname, "../../data/sync-history");
const MAX_BYTES = 4096;
const KEEP = 20;

function filename(record: SyncResult) {
  return `sync-${record.completedAt.replaceAll(":", "-")}_${record.runId}.json`;
}

async function directoryOnly(directory: string) {
  await fs.mkdir(directory, { recursive: true });
  const stat = await fs.lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw new Error("同步历史目录不是普通目录");
}

function missing(error: unknown) {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

async function prune(directory: string) {
  const records: string[] = [];
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !/^sync-[^/\\]+\.json$/.test(entry.name)) continue;
    const target = path.join(directory, entry.name);
    try {
      const stat = await fs.lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_BYTES)
        continue;
      const body = await fs.readFile(target);
      if (body.byteLength > MAX_BYTES) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(body.toString("utf8"));
      } catch {
        continue;
      }
      const result = resultSchema.safeParse(parsed);
      if (result.success && filename(result.data) === entry.name)
        records.push(entry.name);
    } catch (error) {
      // 其他进程可能已经清理同一条历史。
      if (!missing(error)) throw error;
    }
  }
  records.sort().reverse();
  for (const name of records.slice(KEEP)) {
    try {
      await fs.unlink(path.join(directory, name));
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
}

// 目录参数只供内部调用/隔离验证，不作为 CLI 输入。失败不得改变业务退出码。
export async function saveSyncHistory(record: SyncResult, directory = OUTPUT) {
  let temporary: string | undefined;
  try {
    const valid = resultSchema.parse(record);
    const body = `${JSON.stringify(valid)}\n`;
    if (Buffer.byteLength(body, "utf8") > MAX_BYTES)
      throw new Error("同步摘要过大");
    await directoryOnly(path.dirname(directory));
    await directoryOnly(directory);
    const candidate = path.join(directory, `.pending-${randomUUID()}.tmp`);
    const handle = await fs.open(candidate, "wx");
    temporary = candidate;
    try {
      await handle.writeFile(body, "utf8");
    } finally {
      await handle.close();
    }
    // 硬链接发布完整文件且拒绝覆盖同名记录；不支持时按历史写入失败处理。
    await fs.link(candidate, path.join(directory, filename(valid)));
    await fs.unlink(candidate);
    temporary = undefined;
    await prune(directory);
  } catch {
    try {
      console.warn(
        "同步历史写入或清理未完整完成；业务结果不变，请检查本地历史目录及磁盘状态",
      );
    } catch {
      // 警告输出故障也不能改变业务结果。
    }
  } finally {
    if (temporary) {
      try {
        await fs.unlink(temporary);
      } catch {
        // 只清理本次已成功创建的临时文件，残留不递归删除。
      }
    }
  }
}
