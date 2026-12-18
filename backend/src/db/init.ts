import mysql from "mysql2/promise";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { parsePort } from "../utils/config-input";
import { withImportLock } from "../utils/import-lock";
import { logFailure } from "../utils/failure-log";
import { localLog } from "../utils/local-log";
dotenv.config();

export async function init() {
  const database = process.env.DB_NAME ?? "comic";
  if (!database || database.length > 64 || database.includes("\0"))
    throw new Error("DB_NAME 必须为1到64个字符且不包含空字符");
  const identifier = mysql.escapeId(database, true);
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST ?? "localhost",
    port: parsePort(process.env.DB_PORT, "DB_PORT", 3306),
    user: process.env.DB_USER ?? "root",
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
  });

  await withImportLock(conn, async (checkConnection) => {
    const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf-8");
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS ${identifier} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await conn.query(`USE ${identifier}`);
    await conn.query(sql);

    for (const [column, definition] of [
      ["source_root", "VARCHAR(500) DEFAULT NULL"],
      ["deleted_at", "DATETIME DEFAULT NULL"],
    ]) {
      const [rows] = await conn.execute<mysql.RowDataPacket[]>(
        "SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'comics' AND COLUMN_NAME = ?",
        [column],
      );
      if (Number(rows[0]!.cnt) === 0) {
        await conn.query(
          `ALTER TABLE comics ADD COLUMN ${column} ${definition}`,
        );
      }
    }

    for (const [field, definition] of [
      ["revision", "INT UNSIGNED NOT NULL DEFAULT 0"],
      ["image_id", "INT UNSIGNED DEFAULT NULL"],
    ] as const) {
      const [progressColumns] = await conn.execute<mysql.RowDataPacket[]>(
        "SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'reading_progress' AND COLUMN_NAME = ?",
        [field],
      );
      if (Number(progressColumns[0]!.cnt) === 0) {
        await conn.query(
          `ALTER TABLE reading_progress ADD COLUMN ${field} ${definition}`,
        );
      }
    }

    const [authorColumns] = await conn.execute<mysql.RowDataPacket[]>(
      "SELECT COLLATION_NAME AS collation_name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'favorite_authors' AND COLUMN_NAME = 'author'",
    );
    if (authorColumns[0]?.collation_name !== "utf8mb4_bin") {
      await conn.query(
        "ALTER TABLE favorite_authors MODIFY COLUMN author VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL",
      );
    }

    // 对已存在的旧表补充新增的唯一约束（schema.sql 的 CREATE TABLE 只对全新库生效）
    await ensureUniqueKey(
      conn,
      "comics",
      "uq_comics_title_author",
      "title, author",
    );
    await ensureUniqueKey(
      conn,
      "chapters",
      "uq_chapters_comic_title",
      "comic_id, title",
    );
    await ensureUniqueKey(
      conn,
      "images",
      "uq_images_chapter_filename",
      "chapter_id, filename",
    );

    checkConnection();
    console.log("Database initialized successfully");
  });
}

async function ensureUniqueKey(
  conn: mysql.Connection,
  table: string,
  indexName: string,
  columns: string,
) {
  const [rows] = await conn.execute(
    "SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?",
    [table, indexName],
  );
  const exists = Number((rows as mysql.RowDataPacket[])[0]!.cnt) > 0;
  if (exists) return;

  await conn.query(
    `ALTER TABLE \`${table}\` ADD UNIQUE KEY \`${indexName}\` (${columns})`,
  );
  console.log(`Added unique key ${indexName} on ${table}`);
}

if (require.main === module) {
  if (process.argv.length > 2) {
    console.error("用法: db:init（不接受参数）");
    process.exitCode = 1;
  } else
    void init().catch(async (err) => {
      logFailure("db.initialize", err);
      try {
        console.error("数据库初始化失败，请核对数据库配置、连接权限及表结构");
      } catch {
        // 日志通道失败也必须保留失败退出状态。
      }
      await localLog.flush();
      process.exit(1);
    });
}
