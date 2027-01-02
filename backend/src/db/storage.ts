import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync, backup } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { connectDrizzle } from "./drizzle.ts";
import { readMigrationFiles } from "drizzle-orm/migrator";
import * as schema from "./schema.ts";
import { compactLibrary } from "./image-paths.ts";
import { observeDatabase } from "../telemetry.ts";
import { acquireLocalMaintenanceLock } from "../utils/local-maintenance-lock.ts";

const migrationsFolder = path.resolve(import.meta.dirname, "../../drizzle");

export function databasePath() {
  return path.resolve(
    process.env.COMIC_DB_PATH?.trim() ||
      path.join(import.meta.dirname, "../../data/comic.db"),
  );
}
export function isReadOnly() {
  const flag = process.env.COMIC_DB_READ_ONLY ?? "0";
  if (!["0", "1"].includes(flag))
    throw new Error("COMIC_DB_READ_ONLY 只能为 0 或 1");
  return flag === "1";
}
export function assertPrivateFile(file: string) {
  if (/^[/\\]{2}/.test(file)) throw new Error("SQLite 仅支持本机磁盘");
  function resolved(p: string): string {
    if (fs.existsSync(p)) return fs.realpathSync(p);
    if (path.dirname(p) === p) throw new Error("无法解析存储目录");
    return path.join(resolved(path.dirname(p)), path.basename(p));
  }
  function inside(base: string, target: string) {
    const rel = path.relative(base, target);
    return (
      !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + path.sep)
    );
  }
  const scan = path.resolve(import.meta.dirname, "../../data/scan.json");
  if (!path.relative(resolved(scan), resolved(file)))
    throw new Error("数据库和备份不能占用扫描快照路径");
  if (!process.env.COMIC_ROOT) return;
  const root = path.resolve(process.env.COMIC_ROOT);
  if (
    inside(root, file) ||
    (fs.existsSync(root) && inside(resolved(root), resolved(file)))
  )
    throw new Error("数据库和备份不能位于漫画目录中");
}
function checkVersion(sqlite: DatabaseSync, upgrading = false) {
  const migrations = readMigrationFiles({ migrationsFolder });
  const rows = sqlite
    .prepare("SELECT hash,created_at FROM __drizzle_migrations ORDER BY id")
    .all() as { hash: string; created_at: number }[];
  if (
    !rows.length ||
    (!upgrading && rows.length !== migrations.length) ||
    rows.some(
      (r, i) =>
        migrations[i]?.hash !== r.hash ||
        migrations[i]?.folderMillis !== r.created_at,
    )
  )
    throw new Error("数据库版本不匹配，请检查迁移文件并先备份");
}

export function verifyIntegrity(sqlite: DatabaseSync) {
  if (
    sqlite.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok" ||
    sqlite.prepare("PRAGMA foreign_key_check").get()
  )
    throw new Error("SQLite 完整性检查失败");
}
export function openStorage(
  file: string,
  readOnly: boolean,
  initialize = false,
  immutableSnapshot = false,
): Storage {
  file = path.resolve(file);
  assertPrivateFile(file);
  if (initialize && readOnly) throw new Error("只读模式禁止初始化");
  // 用 SQLite 的打开模式保证运行期永不隐式建库，路径中的 ?、# 等由 URL 编码。
  const url = pathToFileURL(file);
  url.searchParams.set("mode", readOnly ? "ro" : initialize ? "rwc" : "rw");
  if (immutableSnapshot && readOnly) url.searchParams.set("immutable", "1");
  const sqlite = new DatabaseSync(url.href, {
    readOnly,
    enableForeignKeyConstraints: true,
    timeout: 250,
  });
  try {
    const version = String(
      sqlite.prepare("SELECT sqlite_version() AS version").get()?.version,
    );
    const [major, minor, patch] = version.split(".").map(Number);
    if (major * 1000000 + minor * 1000 + patch < 3051003)
      throw new Error("需要 SQLite 3.51.3 或更高版本");
    // 每条记录按种子和 ID 独立计算排序值，分页不会重置随机序列。
    sqlite.function("comic_rank", { deterministic: true }, (id, seed) => {
      if (typeof id !== "number" || typeof seed !== "number")
        throw new TypeError("排序参数必须为数字");
      let x =
        (id ^ Math.imul(seed, 0x9e3779b1) ^ Math.floor(seed / 4294967296)) | 0;
      x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
      x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
      return (x ^ (x >>> 16)) >>> 0;
    });
    observeDatabase(sqlite);
    const { db, dialect, session } = connectDrizzle(sqlite);
    if (initialize) {
      if (
        sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type='table'").get()
      )
        checkVersion(sqlite, true);
      const upgradePaths =
        sqlite
          .prepare("SELECT 1 FROM sqlite_master WHERE name='images'")
          .get() &&
        !sqlite
          .prepare(
            "SELECT 1 FROM pragma_table_info('chapters') WHERE name='image_dir'",
          )
          .get();
      dialect.migrate(readMigrationFiles({ migrationsFolder }), session, {
        migrationsFolder,
      });
      if (upgradePaths) {
        compactLibrary(sqlite);
        sqlite.exec("VACUUM");
      }
      db.insert(schema.libraryState)
        .values({ id: 1, identity: randomUUID() })
        .onConflictDoNothing()
        .run();
    }
    checkVersion(sqlite);
    if (!db.select().from(schema.libraryState).get()?.identity)
      throw new Error("书库身份缺失");
    for (const table of [
      "comics",
      "images",
      "image_paths",
      "chapters",
      "reading_progress",
      "favorites",
      "favorite_authors",
    ])
      sqlite.prepare("SELECT 1 FROM " + table + " LIMIT 0").get();
    if (!readOnly) {
      if (
        sqlite.prepare("PRAGMA journal_mode=WAL").get()?.journal_mode !== "wal"
      )
        throw new Error("无法启用 WAL");
      sqlite.exec("PRAGMA synchronous=FULL");
    }
    return { sqlite, db, readOnly };
  } catch (e) {
    sqlite.close();
    throw e;
  }
}

export interface Storage {
  sqlite: DatabaseSync;
  db: ReturnType<typeof connectDrizzle>["db"];
  readOnly: boolean;
}
let current: Storage | undefined;
export function getStorage(): Storage {
  return (current ??= openStorage(databasePath(), isReadOnly()));
}
export function closeStorage() {
  current?.sqlite.close();
  current = undefined;
}
export function bumpGeneration(sqlite: DatabaseSync) {
  const result = sqlite
    .prepare("UPDATE library_state SET generation=generation+1 WHERE id=1")
    .run();
  if (result.changes !== 1) throw new Error("书库状态缺失");
}

export function initializeStorage(file = databasePath()) {
  if (isReadOnly()) throw new Error("只读模式禁止初始化");
  const release = acquireLocalMaintenanceLock();
  try {
    assertPrivateFile(path.resolve(file));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const { sqlite } = openStorage(file, false, true);
    try {
      verifyIntegrity(sqlite);
    } finally {
      sqlite.close();
    }
  } finally {
    release();
  }
}

// 在同目录生成独立文件。硬链接只允许发布到不存在的目标，避免检查后再覆盖。
export async function createSnapshotFile(
  target: string,
  build: (temp: string) => Promise<void>,
) {
  const dest = path.resolve(target);
  assertPrivateFile(dest);
  const suffixes = ["", "-wal", "-shm", "-journal"];
  if (suffixes.some((s) => fs.existsSync(dest + s)))
    throw new Error("目标或伴随文件已存在");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const temp = dest + ".tmp-" + randomUUID();
  try {
    await build(temp);
    const verify = openStorage(temp, true);
    try {
      verifyIntegrity(verify.sqlite);
    } finally {
      verify.sqlite.close();
    }
    if (fs.existsSync(temp + "-wal") && fs.statSync(temp + "-wal").size > 0)
      throw new Error("快照仍有未合并的 WAL");
    fs.linkSync(temp, dest);
  } finally {
    for (const s of suffixes) fs.rmSync(temp + s, { force: true });
  }
}
export async function backupStorage(source: string, target: string) {
  const { sqlite } = openStorage(source, true);
  try {
    await createSnapshotFile(target, async (temp) => {
      await backup(sqlite, temp);
    });
  } finally {
    sqlite.close();
  }
}
