import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { Readable } from "node:stream";
import { z } from "zod";
import {
  assertPrivateFile,
  databasePath,
  isReadOnly,
  backupStorage,
  verifyIntegrity,
  openStorage,
} from "../../db/storage.ts";
import { acquireLocalMaintenanceLock } from "../../utils/local-maintenance-lock.ts";
import type {
  DatabaseInput,
  DatabaseResult,
} from "../../contracts/database.ts";

function directory(create = false) {
  const source = databasePath();
  const dir = path.join(
    path.dirname(source),
    "." + path.basename(source) + ".snapshots",
  );
  assertPrivateFile(dir);
  if (create && !fs.existsSync(dir)) fs.mkdirSync(dir, { mode: 0o700 });
  if (fs.existsSync(dir)) {
    const st = fs.lstatSync(dir);
    if (!st.isDirectory() || st.isSymbolicLink()) throw Error("备份目录无效");
  }
  return dir;
}
function filename(id: string) {
  return path.join(directory(), z.uuid().parse(id) + ".db");
}
function describe(id: string) {
  const file = filename(id);
  const stat = fs.lstatSync(file, { bigint: true });
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1n ||
    ["-wal", "-journal"].some(
      (s) => fs.existsSync(file + s) && fs.statSync(file + s).size > 0,
    )
  )
    throw Error("备份文件状态异常");
  const stamp = createHash("sha256")
    .update(
      [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":"),
    )
    .digest("hex");
  return {
    id,
    stamp,
    bytes: Number(stat.size),
    createdAt: stat.mtime.toISOString(),
  };
}
function match(target: { id: string; stamp: string }) {
  if (describe(target.id).stamp !== target.stamp) throw Error("备份已变化");
  return filename(target.id);
}

export async function databaseTask(
  command: DatabaseInput["command"],
): Promise<DatabaseResult> {
  const release = acquireLocalMaintenanceLock();
  try {
    const source = databasePath(),
      readOnly = isReadOnly();
    if (
      readOnly &&
      (command.action === "delete" || command.action === "backup")
    )
      throw Error("只读模式");
    const db = openStorage(source, true).sqlite;
    let sqlite: string,
      schema: number,
      ok = true,
      message = "已刷新";
    try {
      sqlite = String(db.prepare("SELECT sqlite_version() AS v").get()!.v);
      schema = Number(
        db.prepare("SELECT count(*) AS n FROM __drizzle_migrations").get()!.n,
      );
      if (command.action === "check") {
        verifyIntegrity(db);
        message = "当前数据库完整性与外键检查通过";
      }
    } finally {
      db.close();
    }
    if (command.action === "backup") {
      directory(true);
      const id = randomUUID();
      await backupStorage(source, filename(id));
      message = "已创建并校验 " + id + ".db";
    } else if (command.action === "verify") {
      const file = match(command.target);
      try {
        const snap = openStorage(file, true, false, true).sqlite;
        try {
          verifyIntegrity(snap);
        } finally {
          snap.close();
        }
        message = command.target.id + " 完整性与外键检查通过";
      } catch {
        ok = false;
        message = command.target.id + " 校验失败，请保留原库，改用其他快照";
      }
    } else if (command.action === "delete") {
      for (const target of command.targets) match(target);
      let removed = 0;
      for (const target of command.targets) {
        try {
          fs.unlinkSync(match(target));
          removed++;
        } catch {
          ok = false;
          break;
        }
      }
      message =
        "已删除 " +
        removed +
        " / " +
        command.targets.length +
        " 份备份" +
        (ok ? "" : "，剩余未删除，请重新核对");
    }
    const dir = directory();
    const files = fs.existsSync(dir)
      ? fs
          .readdirSync(dir)
          .flatMap((name) => {
            if (
              !name.endsWith(".db") ||
              !z.uuid().safeParse(name.slice(0, -3)).success
            )
              return [];
            try {
              return [describe(name.slice(0, -3))];
            } catch {
              return [];
            }
          })
          .sort(
            (a, b) =>
              b.createdAt.localeCompare(a.createdAt) ||
              a.id.localeCompare(b.id),
          )
      : [];
    const page =
      command.action === "list"
        ? Math.min(command.page, Math.max(1, Math.ceil(files.length / 25)))
        : 1;
    return {
      sqlite,
      schema,
      bytes: fs.statSync(source).size,
      readOnly,
      ok,
      message,
      action: command.action,
      total: files.length,
      page,
      files: files.slice((page - 1) * 25, page * 25),
    };
  } finally {
    release();
  }
}
export function downloadSnapshot(id: string, stamp: string): Response {
  const file = match({ id, stamp });
  const fd = fs.openSync(file, "r");
  try {
    const stat = fs.fstatSync(fd, { bigint: true });
    const current = fs.lstatSync(file, { bigint: true });
    if (
      stat.ino !== current.ino ||
      stat.dev !== current.dev ||
      describe(id).stamp !== stamp
    )
      throw Error("备份变化");
    const stream = fs.createReadStream(file, { fd, autoClose: true });
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(stat.size),
        "Content-Disposition": 'attachment; filename="comic-' + id + '.db"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    fs.closeSync(fd);
    throw error;
  }
}
