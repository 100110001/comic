import { db } from "../db/knex";
import { compareChapterTitle } from "../utils/chapterSort";
import { clearCache } from "./clear-cache";
import mysql from "mysql2";
import { config } from "../config";
import { withImportLock } from "../utils/import-lock";
import { logFailure } from "../utils/failure-log";
import { localLog } from "../utils/local-log";

async function main() {
  let poolCloseFailed = false;
  let poolCloseError: unknown;
  try {
    if (process.argv.length > 2) {
      process.exitCode = 1;
      console.error("用法: comics:fix-chapter-order（不接受参数）");
      return;
    }
    const connection = mysql.createConnection({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.name,
      charset: "utf8mb4",
    });
    await withImportLock(connection.promise(), async (checkConnection) => {
      // Knex 只使用这条持锁连接，不为各次查询从池中另取连接。
      const query = (table: string) => {
        checkConnection();
        return db(table).connection(connection);
      };
      const comics = await query("comics").select("id", "cover_path");

      let comicsFixed = 0;
      let chaptersFixed = 0;

      for (const comic of comics) {
        const chapters = await query("chapters")
          .select("id", "title", "sort_order")
          .where({ comic_id: comic.id });

        const sorted = [...chapters].sort((a, b) =>
          compareChapterTitle(a.title, b.title),
        );

        for (let i = 0; i < sorted.length; i++) {
          const chapter = sorted[i]!;
          if (chapter.sort_order !== i) {
            await query("chapters")
              .where({ id: chapter.id })
              .update({ sort_order: i });
            chaptersFixed++;
          }
        }

        const firstChapter = sorted[0];
        if (firstChapter) {
          const firstImage = await query("images")
            .select("path")
            .where({ chapter_id: firstChapter.id })
            .orderBy("page_number")
            .first();

          if (firstImage && firstImage.path !== comic.cover_path) {
            await query("comics")
              .where({ id: comic.id })
              .update({ cover_path: firstImage.path });
            comicsFixed++;
          }
        }
      }

      checkConnection();
      console.log(
        `修复完成: ${chaptersFixed} 个章节的排序, ${comicsFixed} 个漫画的封面`,
      );
      await clearCache(true);
    });
  } finally {
    try {
      await db.destroy();
    } catch (error) {
      poolCloseFailed = true;
      poolCloseError = error;
    }
  }
  // 修复失败优先；仅修复成功时报告池的收尾失败。
  if (poolCloseFailed) throw poolCloseError;
}

main().catch(async (err) => {
  process.exitCode = 1;
  logFailure("maintenance.fix-chapter-order", err);
  try {
    console.error("章节排序修复失败，请核对数据库连接、维护锁及访问权限");
  } catch {
    // 日志输出失败不能改变失败退出状态。
  }
  await localLog.flush();
  process.exit(1);
});
